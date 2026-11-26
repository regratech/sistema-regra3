// @vitest-environment node
// Cardápios (parte 1, Task 4): os repositórios do gerador no Supabase. O banco não entra: o cliente é trocado por um
// falso em memória que guarda as linhas de cada tabela e os objetos do bucket, entende os filtros usados
// (eq/is/not/order/range/single/maybeSingle) e anota cada pedido, para conferir o filtro do dono.
//
// O falso imita o que importa do banco: o índice único parcial de cardapio_documento (um id por dono fora da
// lixeira), que o upsert do PostgREST não alcança; o `unique nulls not distinct (empresa_id, chave)` de
// cardapio_config; a chave primária de cardapio_foto; e a regra do Storage (o objeto só sobe com a linha da foto
// gravada antes). A RLS não é imitada: o falso devolve tudo, como o banco devolve ao admin.
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Linha = Record<string, unknown>;
type Filtro = { tipo: 'eq' | 'is' | 'not'; coluna: string; valor: unknown };
type Pedido = { tabela: string; operacao: string; filtros: Filtro[]; dados: Linha[] };

const banco = vi.hoisted(() => ({
  tabelas: {} as Record<string, Linha[]>,
  objetos: new Map<string, { bytes: Uint8Array; tipo: string }>(),
  pedidos: [] as Pedido[],
  storage: [] as { bucket: string; operacao: string; args: unknown[] }[],
  sequencia: 0,
  /** O próximo upload falha com este erro (para o teste de desfazer a linha da foto). */
  falhaNoUpload: null as unknown,
  /** O próximo delete de tabela falha com este erro. */
  falhaNoDelete: null as unknown,
  falhaNoDeleteVisto: null as unknown,
}));

vi.mock('@/integrations/supabase/client', () => {
  const copia = <T>(v: T): T => structuredClone(v);
  const UNICOS: Record<string, (l: Linha) => string | null> = {
    cardapio_documento: (l) => (l.na_lixeira_em == null ? `${l.empresa_id ?? '∅'}|${l.cardapio_id}` : null),
    cardapio_config: (l) => `${l.empresa_id ?? '∅'}|${l.chave}`,
    cardapio_foto: (l) => String(l.arquivo),
  };
  const CONFLITOS_VALIDOS: Record<string, string> = { cardapio_config: 'empresa_id,chave' };
  const duplicado = (tabela: string, linhas: Linha[]) => {
    const chaveDe = UNICOS[tabela];
    if (!chaveDe) return false;
    const vistas = new Set<string>();
    for (const l of linhas) {
      const k = chaveDe(l);
      if (k === null) continue;
      if (vistas.has(k)) return true;
      vistas.add(k);
    }
    return false;
  };
  const ERRO_UNICO = { code: '23505', message: 'duplicate key value violates unique constraint' };
  const comPadroes = (tabela: string, l: Linha): Linha => {
    if (tabela === 'cardapio_documento') {
      return { chave: `00000000-0000-4000-8000-${String(++banco.sequencia).padStart(12, '0')}`, publicado: false, na_lixeira_em: null, ...l };
    }
    return { ...l };
  };
  // `doc->>chave` (o campo do jsonb, como texto) ou a coluna.
  const valorDe = (l: Linha, coluna: string): unknown => {
    const [col, campo] = coluna.split('->>');
    if (campo === undefined) return l[col];
    const v = (l[col] as Linha | null | undefined)?.[campo];
    return v == null ? null : String(v);
  };
  const confere = (l: Linha, f: Filtro) => {
    if (f.tipo === 'eq') return valorDe(l, f.coluna) === f.valor;
    if (f.tipo === 'is') return (l[f.coluna] ?? null) === f.valor;
    return (l[f.coluna] ?? null) !== f.valor; // not(coluna, 'is', null)
  };

  function consulta(tabela: string) {
    const pedido: Pedido = { tabela, operacao: '', filtros: [], dados: [] };
    banco.pedidos.push(pedido);
    let devolve = false;
    let modo: 'lista' | 'single' | 'maybeSingle' = 'lista';
    let ordem: { coluna: string; asc: boolean }[] = [];
    let faixa: [number, number] | null = null;
    let patch: Linha = {};
    let conflito: string | undefined;

    const executar = (): { data: unknown; error: unknown } => {
      const linhas = (banco.tabelas[tabela] ??= []);
      const alvo = () => linhas.filter((l) => pedido.filtros.every((f) => confere(l, f)));
      let resultado: Linha[] = [];
      if (pedido.operacao === 'select') {
        resultado = alvo();
      } else if (pedido.operacao === 'insert') {
        const novas = pedido.dados.map((l) => comPadroes(tabela, l));
        if (tabela === 'cardapio_documento' && novas.some((l) => (l.doc as Linha)?.id !== l.cardapio_id)) {
          return { data: null, error: { code: '23514', message: 'cardapio_documento_id_check' } };
        }
        if (duplicado(tabela, [...linhas, ...novas])) return { data: null, error: ERRO_UNICO };
        linhas.push(...novas);
        resultado = novas;
      } else if (pedido.operacao === 'update') {
        const afetadas = alvo();
        const depois = linhas.map((l) => (afetadas.includes(l) ? { ...l, ...patch } : l));
        if (duplicado(tabela, depois)) return { data: null, error: ERRO_UNICO };
        afetadas.forEach((l) => Object.assign(l, patch));
        resultado = afetadas;
      } else if (pedido.operacao === 'upsert') {
        if (!conflito || CONFLITOS_VALIDOS[tabela] !== conflito) {
          return { data: null, error: { code: '42P10', message: 'there is no unique or exclusion constraint matching the ON CONFLICT specification' } };
        }
        const colunas = conflito.split(',');
        for (const nova of pedido.dados) {
          const existente = linhas.find((l) => colunas.every((c) => (l[c] ?? null) === (nova[c] ?? null)));
          if (existente) Object.assign(existente, nova);
          else linhas.push(comPadroes(tabela, nova));
        }
        resultado = pedido.dados;
      } else if (pedido.operacao === 'delete') {
        if (banco.falhaNoDelete) {
          banco.falhaNoDeleteVisto = banco.falhaNoDelete;
          banco.falhaNoDelete = null;
          return { data: null, error: banco.falhaNoDeleteVisto };
        }
        resultado = alvo();
        banco.tabelas[tabela] = linhas.filter((l) => !resultado.includes(l));
      }
      for (const { coluna, asc } of [...ordem].reverse()) {
        resultado = [...resultado].sort((a, b) => String(a[coluna] ?? '').localeCompare(String(b[coluna] ?? '')) * (asc ? 1 : -1));
      }
      if (faixa) resultado = resultado.slice(faixa[0], faixa[1] + 1);
      const saida = copia(resultado);
      if (modo === 'single') {
        return saida.length === 1 ? { data: saida[0], error: null } : { data: null, error: { code: 'PGRST116', message: 'not one row' } };
      }
      if (modo === 'maybeSingle') {
        return saida.length <= 1 ? { data: saida[0] ?? null, error: null } : { data: null, error: { code: 'PGRST116', message: 'many rows' } };
      }
      return { data: pedido.operacao === 'select' || devolve ? saida : null, error: null };
    };

    const q = {
      select: () => {
        if (pedido.operacao) devolve = true;
        else pedido.operacao = 'select';
        return q;
      },
      insert: (dados: Linha | Linha[]) => {
        pedido.operacao = 'insert';
        pedido.dados = copia(Array.isArray(dados) ? dados : [dados]);
        return q;
      },
      update: (dados: Linha) => {
        pedido.operacao = 'update';
        patch = copia(dados);
        pedido.dados = [patch];
        return q;
      },
      upsert: (dados: Linha | Linha[], opcoes?: { onConflict?: string }) => {
        pedido.operacao = 'upsert';
        pedido.dados = copia(Array.isArray(dados) ? dados : [dados]);
        conflito = opcoes?.onConflict;
        return q;
      },
      delete: () => {
        pedido.operacao = 'delete';
        return q;
      },
      eq: (coluna: string, valor: unknown) => {
        pedido.filtros.push({ tipo: 'eq', coluna, valor });
        return q;
      },
      is: (coluna: string, valor: unknown) => {
        pedido.filtros.push({ tipo: 'is', coluna, valor });
        return q;
      },
      not: (coluna: string, operador: string, valor: unknown) => {
        if (operador !== 'is' || valor !== null) throw new Error(`falso: not(${coluna}, ${operador}) não imitado`);
        pedido.filtros.push({ tipo: 'not', coluna, valor });
        return q;
      },
      order: (coluna: string, opcoes?: { ascending?: boolean }) => {
        ordem.push({ coluna, asc: opcoes?.ascending !== false });
        return q;
      },
      range: (de: number, ate: number) => {
        faixa = [de, ate];
        return q;
      },
      single: () => {
        modo = 'single';
        return q;
      },
      maybeSingle: () => {
        modo = 'maybeSingle';
        return q;
      },
      then: (ok: (v: unknown) => unknown, erro?: (e: unknown) => unknown) => Promise.resolve().then(executar).then(ok, erro),
    };
    ordem = [];
    return q;
  }

  const storage = {
    from: (bucket: string) => ({
      upload: async (nome: string, corpo: Blob, opcoes?: { contentType?: string }) => {
        banco.storage.push({ bucket, operacao: 'upload', args: [nome, opcoes] });
        if (banco.falhaNoUpload) {
          const erro = banco.falhaNoUpload;
          banco.falhaNoUpload = null;
          return { data: null, error: erro };
        }
        // A política do bucket: só sobe o objeto cuja linha de cardapio_foto já foi gravada.
        if (!(banco.tabelas.cardapio_foto ?? []).some((l) => l.arquivo === nome)) {
          return { data: null, error: { statusCode: '403', message: 'new row violates row-level security policy' } };
        }
        if (banco.objetos.has(nome)) return { data: null, error: { statusCode: '409', message: 'The resource already exists' } };
        banco.objetos.set(nome, { bytes: new Uint8Array(await corpo.arrayBuffer()), tipo: opcoes?.contentType ?? corpo.type });
        return { data: { path: nome }, error: null };
      },
      download: async (nome: string) => {
        banco.storage.push({ bucket, operacao: 'download', args: [nome] });
        const objeto = banco.objetos.get(nome);
        if (!objeto) return { data: null, error: { statusCode: '404', message: 'Object not found' } };
        return { data: new Blob([objeto.bytes], { type: objeto.tipo }), error: null };
      },
      remove: async (nomes: string[]) => {
        // Anota se a linha da foto ainda existia: o objeto sai ANTES da linha.
        const comLinha = nomes.map((n) => (banco.tabelas.cardapio_foto ?? []).some((l) => l.arquivo === n));
        banco.storage.push({ bucket, operacao: 'remove', args: [nomes, { comLinha }] });
        nomes.forEach((n) => banco.objetos.delete(n));
        return { data: [], error: null };
      },
      createSignedUrls: async (nomes: string[], segundos: number) => {
        banco.storage.push({ bucket, operacao: 'createSignedUrls', args: [nomes, segundos] });
        return { data: nomes.map((n) => ({ path: n, signedUrl: `https://assinada.test/${n}?t=${segundos}`, error: null })), error: null };
      },
    }),
  };
  const db = () => ({ from: (tabela: string) => consulta(tabela) });
  return { db, supabase: { storage }, cal: db };
});

import { CATALOGO_MINI } from '@/cardapios/testes/catalogo-mini';
import { criarApp } from '@/cardapios/servidor/app';
import { BIBLIOTECA_DE_ADICIONAIS_INICIAL } from '@/cardapios/nucleo/adicionais';
import { criarCardapio } from '@/cardapios/nucleo/criar-cardapio';
import { BIBLIOTECA_VAZIA } from '@/cardapios/nucleo/formatos';
import { BIBLIOTECA_DE_ITENS_VAZIA } from '@/cardapios/nucleo/itens-proprios';
import { PERFIL_DO_BUFFET_VAZIO } from '@/cardapios/nucleo/meu-buffet';
import { cardapioSchema, type Cardapio } from '@/cardapios/nucleo/modelo';
import { BIBLIOTECA_DE_PALETAS_VAZIA } from '@/cardapios/nucleo/paletas-salvas';
import { BIBLIOTECA_DE_PASTAS_VAZIA } from '@/cardapios/nucleo/pastas';
import { BIBLIOTECA_DE_SERVICOS_VAZIA } from '@/cardapios/nucleo/servicos-proprios';
import { validar } from '@/cardapios/nucleo/validacao';
import { ArquivoInvalido } from '@/cardapios/servidor/repositorios';
import { repositoriosNoSupabase, resolverUrlsDasFotos } from '@/cardapios/dados/repositorios-supabase';

const AGORA = '2026-11-26T12:00:00.000Z';
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const GIF = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0]);

const cardapio = (id: string, nome = 'Almoço da empresa'): Cardapio =>
  criarCardapio({ id, nome, agora: AGORA, convidados: 100 }, CATALOGO_MINI.regras);

const linhaDoc = (empresa_id: string | null, doc: Linha, extra: Linha = {}): Linha => ({
  chave: `ffffffff-0000-4000-8000-${String(++banco.sequencia).padStart(12, '0')}`,
  empresa_id,
  cardapio_id: doc.id,
  doc,
  publicado: false,
  na_lixeira_em: null,
  ...extra,
});

const documentos = () => banco.tabelas.cardapio_documento ?? [];

beforeEach(() => {
  banco.tabelas = {};
  banco.objetos = new Map();
  banco.pedidos = [];
  banco.storage = [];
  banco.sequencia = 0;
  banco.falhaNoUpload = null;
  banco.falhaNoDelete = null;
  banco.falhaNoDeleteVisto = null;
});

describe('cardápios no Supabase', () => {
  it('listar traz os do dono fora da lixeira; o documento quebrado vai para problemas, com o texto do gerador', async () => {
    const quebrado = { id: 'quebrado', nome: 'Sem o resto' };
    banco.tabelas.cardapio_documento = [
      linhaDoc('emp1', cardapio('b-bom', 'Bom B') as unknown as Linha),
      linhaDoc('emp1', quebrado),
      linhaDoc('emp1', cardapio('a-bom', 'Bom A') as unknown as Linha),
      linhaDoc('emp1', cardapio('na-lixeira') as unknown as Linha, { na_lixeira_em: AGORA }),
      linhaDoc('emp2', cardapio('de-outro') as unknown as Linha),
      linhaDoc(null, cardapio('da-regra3') as unknown as Linha, { publicado: true }),
    ];
    const lista = await repositoriosNoSupabase('emp1').cardapios.listar();
    expect(lista.cardapios.map((c) => c.id)).toEqual(['a-bom', 'b-bom']);
    const invalido = validar(cardapioSchema, quebrado);
    expect(invalido.ok).toBe(false);
    expect(lista.problemas).toEqual([`O cardápio quebrado.json está inválido: ${invalido.ok === false ? invalido.erro : ''}`]);
  });

  it('listar lê em páginas até acabar (o banco devolve no máximo mil por pedido)', async () => {
    banco.tabelas.cardapio_documento = Array.from({ length: 1001 }, (_, i) =>
      linhaDoc('emp1', cardapio(`c-${String(i).padStart(4, '0')}`) as unknown as Linha),
    );
    const lista = await repositoriosNoSupabase('emp1').cardapios.listar();
    expect(lista.cardapios).toHaveLength(1001);
    expect(banco.pedidos.filter((p) => p.operacao === 'select')).toHaveLength(2);
  });

  it('obter devolve o do dono, null para o de outro dono, e o quebrado dá ArquivoInvalido', async () => {
    banco.tabelas.cardapio_documento = [
      linhaDoc('emp1', cardapio('meu') as unknown as Linha),
      linhaDoc('emp2', cardapio('alheio') as unknown as Linha),
      linhaDoc('emp1', { id: 'quebrado' }),
    ];
    const { cardapios } = repositoriosNoSupabase('emp1');
    expect((await cardapios.obter('meu'))?.id).toBe('meu');
    expect(await cardapios.obter('alheio')).toBeNull();
    expect(await cardapios.obter('id com espaço')).toBeNull();
    await expect(cardapios.obter('quebrado')).rejects.toThrow(ArquivoInvalido);
    await expect(cardapios.obter('quebrado')).rejects.toThrow(/^O cardápio quebrado\.json está inválido: /);
  });

  it('gravar insere na primeira vez e depois atualiza a mesma linha (o índice parcial não aceita upsert)', async () => {
    const { cardapios } = repositoriosNoSupabase('emp1');
    await cardapios.gravar(cardapio('c1'));
    await cardapios.gravar({ ...cardapio('c1'), nome: 'Trocado' });
    expect(documentos()).toHaveLength(1);
    expect(documentos()[0]).toMatchObject({ empresa_id: 'emp1', cardapio_id: 'c1', na_lixeira_em: null });
    expect((documentos()[0].doc as Cardapio).nome).toBe('Trocado');
    expect(banco.pedidos.some((p) => p.operacao === 'upsert')).toBe(false);
    await expect(cardapios.gravar(cardapio('id inválido'))).rejects.toThrow('id de cardápio inválido: id inválido');
  });

  it('gravar não mexe no mesmo id de outro dono nem no da lixeira', async () => {
    banco.tabelas.cardapio_documento = [
      linhaDoc('emp2', cardapio('c1', 'Do outro') as unknown as Linha),
      linhaDoc('emp1', cardapio('c1', 'Na lixeira') as unknown as Linha, { na_lixeira_em: AGORA }),
    ];
    await repositoriosNoSupabase('emp1').cardapios.gravar(cardapio('c1', 'Novo'));
    expect(documentos().map((l) => (l.doc as Cardapio).nome)).toEqual(['Do outro', 'Na lixeira', 'Novo']);
  });

  it('gravar depois de obter só grava na versão lida; se outra janela mudou ou apagou, dá 409 e nunca insere', async () => {
    const janela1 = repositoriosNoSupabase('emp1').cardapios;
    const janela2 = repositoriosNoSupabase('emp1').cardapios;
    await janela1.gravar(cardapio('c1'));

    const lido = (await janela1.obter('c1'))!;
    await janela2.gravar({ ...lido, nome: 'Da outra janela', atualizadoEm: '2026-11-26T13:00:00.000Z' });
    await expect(janela1.gravar({ ...lido, nome: 'Por cima' })).rejects.toMatchObject({
      status: 409,
      message: 'Este cardápio foi mudado em outra aba ou janela. Recarregue a página para continuar.',
    });
    expect((documentos()[0].doc as Cardapio).nome).toBe('Da outra janela');

    const deNovo = (await janela1.obter('c1'))!;
    await janela2.arquivar('c1');
    await expect(janela1.gravar({ ...deNovo, nome: 'Depois de apagado' })).rejects.toMatchObject({ status: 409 });
    expect(documentos()).toHaveLength(1);
    expect(documentos()[0].na_lixeira_em).not.toBeNull();
    expect(await janela2.obter('c1')).toBeNull();
  });

  it('obter que não acha (arquivado em outra janela) não esquece a versão lida: o gravar seguinte dá 409 e não insere', async () => {
    const janela1 = repositoriosNoSupabase('emp1').cardapios;
    const janela2 = repositoriosNoSupabase('emp1').cardapios;
    await janela1.gravar(cardapio('c1'));
    const lido = (await janela1.obter('c1'))!;
    await janela2.arquivar('c1');
    expect(await janela1.obter('c1')).toBeNull();
    await expect(janela1.gravar({ ...lido, nome: 'Ressuscitado' })).rejects.toMatchObject({ status: 409 });
    expect(documentos()).toHaveLength(1);
    expect(documentos()[0].na_lixeira_em).not.toBeNull();
  });

  it('arquivar marca na_lixeira_em; a lixeira lista, restaura e apaga de vez', async () => {
    const { cardapios } = repositoriosNoSupabase('emp1');
    await cardapios.gravar(cardapio('c1'));
    expect(await cardapios.arquivar('c1')).toBe(true);
    expect(await cardapios.arquivar('c1')).toBe(false);
    expect(await cardapios.arquivar('não existe')).toBe(false);
    expect(documentos()[0].na_lixeira_em).toEqual(expect.any(String));
    expect((await cardapios.listar()).cardapios).toEqual([]);

    const lixeira = await cardapios.listarLixeira();
    expect(lixeira).toHaveLength(1);
    expect(lixeira[0].cardapio.id).toBe('c1');
    expect(lixeira[0].apagadoEm).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);

    expect(await cardapios.restaurar(lixeira[0].chave)).toBe('ok');
    expect((await cardapios.listar()).cardapios.map((c) => c.id)).toEqual(['c1']);
    expect(await cardapios.listarLixeira()).toEqual([]);

    await cardapios.arquivar('c1');
    const [guardado] = await cardapios.listarLixeira();
    expect(await cardapios.apagarDeVez(guardado.chave)).toBe(true);
    expect(await cardapios.apagarDeVez(guardado.chave)).toBe(false);
    expect(documentos()).toEqual([]);
  });

  it('restaurar com o id já na lista dá jaExiste e não duplica; chave desconhecida dá naoExiste', async () => {
    const { cardapios } = repositoriosNoSupabase('emp1');
    await cardapios.gravar(cardapio('c1', 'Antigo'));
    await cardapios.arquivar('c1');
    await cardapios.gravar(cardapio('c1', 'Novo'));
    const [guardado] = await cardapios.listarLixeira();
    expect(await cardapios.restaurar(guardado.chave)).toBe('jaExiste');
    expect(documentos().filter((l) => l.na_lixeira_em == null)).toHaveLength(1);
    expect((await cardapios.obter('c1'))?.nome).toBe('Novo');
    expect(await cardapios.restaurar('00000000-0000-4000-8000-999999999999')).toBe('naoExiste');
    expect(await cardapios.restaurar('não é uuid')).toBe('naoExiste');
    expect(await cardapios.apagarDeVez('não é uuid')).toBe(false);
  });

  it('a lixeira de um dono não alcança a de outro', async () => {
    banco.tabelas.cardapio_documento = [linhaDoc('emp2', cardapio('c1') as unknown as Linha, { na_lixeira_em: AGORA })];
    const chave = String(documentos()[0].chave);
    const { cardapios } = repositoriosNoSupabase('emp1');
    expect(await cardapios.listarLixeira()).toEqual([]);
    expect(await cardapios.restaurar(chave)).toBe('naoExiste');
    expect(await cardapios.apagarDeVez(chave)).toBe(false);
    expect(documentos()).toHaveLength(1);
  });
});

describe('configurações no Supabase', () => {
  it('sem linha, cada uma devolve o valor vazio ou inicial do núcleo', async () => {
    const r = repositoriosNoSupabase('emp1');
    expect(await r.buffet!.obter()).toEqual(PERFIL_DO_BUFFET_VAZIO);
    expect(await r.adicionais!.obter()).toEqual(BIBLIOTECA_DE_ADICIONAIS_INICIAL);
    expect(await r.servicos!.obter()).toEqual(BIBLIOTECA_DE_SERVICOS_VAZIA);
    expect(await r.formatos.obter()).toEqual(BIBLIOTECA_VAZIA);
    expect(await r.itens.obter()).toEqual(BIBLIOTECA_DE_ITENS_VAZIA);
    expect(await r.pastas.obter()).toEqual(BIBLIOTECA_DE_PASTAS_VAZIA);
    expect(await r.paletas.obter()).toEqual(BIBLIOTECA_DE_PALETAS_VAZIA);
  });

  it('o valor inicial devolvido é uma cópia (mexer nele não muda o do núcleo)', async () => {
    const adicionais = await repositoriosNoSupabase('emp1').adicionais!.obter();
    expect(adicionais).not.toBe(BIBLIOTECA_DE_ADICIONAIS_INICIAL);
  });

  it('gravar faz upsert da linha (dono, chave) e obter lê de volta só a do dono', async () => {
    const perfil = { ...PERFIL_DO_BUFFET_VAZIO, nome: 'Buffet Um' };
    await repositoriosNoSupabase('emp1').buffet!.gravar(perfil);
    await repositoriosNoSupabase('emp1').buffet!.gravar({ ...perfil, nome: 'Buffet Um Trocado' });
    await repositoriosNoSupabase(null).buffet!.gravar({ ...perfil, nome: 'Regra 3' });
    expect(banco.tabelas.cardapio_config).toHaveLength(2);
    expect((await repositoriosNoSupabase('emp1').buffet!.obter()).nome).toBe('Buffet Um Trocado');
    expect((await repositoriosNoSupabase(null).buffet!.obter()).nome).toBe('Regra 3');
    expect(await repositoriosNoSupabase('emp2').buffet!.obter()).toEqual(PERFIL_DO_BUFFET_VAZIO);
  });

  it('a linha fora do esquema dá ArquivoInvalido com o texto do gerador', async () => {
    banco.tabelas.cardapio_config = [{ empresa_id: 'emp1', chave: 'pastas', doc: { pastas: 'não é lista' } }];
    await expect(repositoriosNoSupabase('emp1').pastas.obter()).rejects.toThrow(ArquivoInvalido);
    await expect(repositoriosNoSupabase('emp1').pastas.obter()).rejects.toThrow(/^O arquivo pastas\.json está inválido: /);
  });
});

describe('imagens no Supabase', () => {
  it('salvar grava a linha de cardapio_foto antes e depois sobe o objeto; obter devolve os bytes', async () => {
    const { imagens } = repositoriosNoSupabase('emp1');
    const nome = await imagens.salvar(PNG, 'png');
    expect(nome).toMatch(/^[0-9a-f-]{36}\.png$/);
    expect(banco.tabelas.cardapio_foto).toEqual([{ arquivo: nome, empresa_id: 'emp1' }]);
    expect(banco.storage.map((s) => [s.bucket, s.operacao])).toEqual([['cardapios', 'upload']]);
    expect(banco.objetos.get(nome)?.tipo).toBe('image/png');
    expect(await imagens.obter(nome)).toEqual({ bytes: PNG, tipo: 'image/png' });
  });

  it('obter recusa nome fora da regra e a foto de outro dono', async () => {
    const nome = await repositoriosNoSupabase('emp2').imagens.salvar(PNG, 'png');
    const { imagens } = repositoriosNoSupabase('emp1');
    expect(await imagens.obter(nome)).toBeNull();
    expect(await imagens.obter('../segredo.png')).toBeNull();
    expect(banco.storage.filter((s) => s.operacao === 'download')).toEqual([]);
  });

  it('se o objeto não sobe, tira o objeto e depois a linha da foto, e o erro do upload sobe', async () => {
    const { imagens } = repositoriosNoSupabase('emp1');
    const falha = { statusCode: '500', message: 'a rede caiu no meio' };
    banco.falhaNoUpload = falha;
    await expect(imagens.salvar(PNG, 'png')).rejects.toBe(falha);
    expect(banco.tabelas.cardapio_foto).toEqual([]);
    const remocao = banco.storage.find((s) => s.operacao === 'remove');
    expect(remocao?.bucket).toBe('cardapios');
    expect(remocao?.args[0]).toEqual([expect.stringMatching(/^[0-9a-f-]{36}.png$/)]);
    expect(remocao?.args[1]).toEqual({ comLinha: [true] });
  });

  it('se nem a linha da foto sai, o erro dela é registrado e o do upload sobe', async () => {
    const { imagens } = repositoriosNoSupabase('emp1');
    const falha = { statusCode: '500', message: 'a rede caiu no meio' };
    banco.falhaNoUpload = falha;
    banco.falhaNoDelete = { code: '42501', message: 'sem permissão' };
    const registro = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(imagens.salvar(PNG, 'png')).rejects.toBe(falha);
    expect(banco.falhaNoDeleteVisto).not.toBeNull();
    expect(registro).toHaveBeenCalledWith(expect.any(String), banco.falhaNoDeleteVisto);
    registro.mockRestore();
  });

  it('resolverUrlsDasFotos assina por 2 horas no bucket cardapios', async () => {
    const a = '00000000-0000-4000-8000-000000000001.png';
    const b = '00000000-0000-4000-8000-000000000002.jpg';
    const urls = await resolverUrlsDasFotos([a, b, a]);
    expect(urls).toEqual(new Map([[a, `https://assinada.test/${a}?t=7200`], [b, `https://assinada.test/${b}?t=7200`]]));
    expect(banco.storage).toEqual([{ bucket: 'cardapios', operacao: 'createSignedUrls', args: [[a, b], 7200] }]);
    expect(await resolverUrlsDasFotos([])).toEqual(new Map());
    expect(banco.storage).toHaveLength(1);
  });
});

describe('filtro do dono em todo pedido', () => {
  async function usarTudo(dono: string | null) {
    const r = repositoriosNoSupabase(dono);
    await r.cardapios.listar();
    await r.cardapios.gravar(cardapio('c1'));
    await r.cardapios.gravar(cardapio('c1'));
    await r.cardapios.obter('c1');
    await r.cardapios.arquivar('c1');
    await r.cardapios.gravar(cardapio('c1'));
    const [guardado] = await r.cardapios.listarLixeira();
    await r.cardapios.restaurar(guardado.chave);
    await r.cardapios.apagarDeVez(guardado.chave);
    for (const repo of [r.formatos, r.itens, r.pastas, r.paletas, r.buffet!, r.servicos!, r.adicionais!]) {
      const valor = await repo.obter();
      await (repo.gravar as (v: unknown) => Promise<void>)(valor);
      await repo.obter();
    }
    const nome = await r.imagens.salvar(PNG, 'png');
    await r.imagens.obter(nome);
  }

  const doDono = (dono: string | null) => (p: Pedido) => {
    if (p.operacao === 'insert' || p.operacao === 'upsert') return p.dados.every((l) => l.empresa_id === dono);
    return p.filtros.some((f) => f.coluna === 'empresa_id' && f.tipo === (dono === null ? 'is' : 'eq') && f.valor === dono);
  };

  it("repositoriosNoSupabase('emp1') nunca faz pedido sem eq('empresa_id', 'emp1')", async () => {
    await usarTudo('emp1');
    expect(banco.pedidos.length).toBeGreaterThan(20);
    expect(banco.pedidos.filter((p) => !doDono('emp1')(p))).toEqual([]);
    expect(banco.pedidos.some((p) => p.filtros.some((f) => f.tipo === 'is' && f.coluna === 'empresa_id'))).toBe(false);
  });

  it("repositoriosNoSupabase(null) sempre usa is('empresa_id', null)", async () => {
    await usarTudo(null);
    expect(banco.pedidos.filter((p) => !doDono(null)(p))).toEqual([]);
    expect(banco.pedidos.some((p) => p.filtros.some((f) => f.tipo === 'eq' && f.coluna === 'empresa_id'))).toBe(false);
  });
});

describe('o app do gerador com os repositórios do Supabase', () => {
  const novoApp = () => {
    let relogio = 0;
    let ids = 0;
    return criarApp({
      catalogo: CATALOGO_MINI,
      ...repositoriosNoSupabase('emp1'),
      agora: () => `2026-11-26T12:00:${String(relogio++).padStart(2, '0')}.000Z`,
      novoId: () => `cardapio-${++ids}`,
    });
  };
  const enviar = (metodo: string, corpo: unknown, cabecalhos: Record<string, string> = {}) => ({
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...cabecalhos },
    body: JSON.stringify(corpo),
  });

  it('dois PUT com a mesma X-Versao-Base (duas janelas): o segundo recebe 409 e não grava por cima', async () => {
    const janela1 = novoApp();
    const criado = (await (await janela1.request('/api/cardapios', enviar('POST', { nome: 'Almoço', convidados: 100 }))).json()) as Cardapio;
    const janela2 = novoApp();
    const base = { 'X-Versao-Base': criado.atualizadoEm };

    const primeiro = await janela1.request(`/api/cardapios/${criado.id}`, enviar('PUT', { ...criado, nome: 'Da janela 1' }, base));
    expect(primeiro.status).toBe(200);
    const segundo = await janela2.request(`/api/cardapios/${criado.id}`, enviar('PUT', { ...criado, nome: 'Da janela 2' }, base));
    expect(segundo.status).toBe(409);
    expect(await segundo.json()).toEqual({ erro: 'Este cardápio foi mudado em outra aba ou janela. Recarregue a página para continuar.' });
    expect(documentos()).toHaveLength(1);
    expect((documentos()[0].doc as Cardapio).nome).toBe('Da janela 1');
  });

  it('dois PUT ao mesmo tempo com a mesma base (duas janelas): um grava, o outro recebe 409', async () => {
    const janela1 = novoApp();
    const criado = (await (await janela1.request('/api/cardapios', enviar('POST', { nome: 'Almoço', convidados: 100 }))).json()) as Cardapio;
    const janela2 = novoApp();
    const base = { 'X-Versao-Base': criado.atualizadoEm };
    const respostas = await Promise.all([
      janela1.request(`/api/cardapios/${criado.id}`, enviar('PUT', { ...criado, nome: 'Da janela 1' }, base)),
      janela2.request(`/api/cardapios/${criado.id}`, enviar('PUT', { ...criado, nome: 'Da janela 2' }, base)),
    ]);
    expect(respostas.map((r) => r.status).sort()).toEqual([200, 409]);
    const ganhou = respostas.find((r) => r.status === 200)!;
    const perdeu = respostas.find((r) => r.status === 409)!;
    expect(await perdeu.json()).toEqual({ erro: 'Este cardápio foi mudado em outra aba ou janela. Recarregue a página para continuar.' });
    const gravado = (await ganhou.json()) as Cardapio;
    expect(documentos()).toHaveLength(1);
    expect(documentos()[0].doc).toEqual(gravado);
  });

  it('a mesma janela, duas vezes com a mesma base: o segundo também recebe 409', async () => {
    const app = novoApp();
    const criado = (await (await app.request('/api/cardapios', enviar('POST', { nome: 'Almoço', convidados: 100 }))).json()) as Cardapio;
    const base = { 'X-Versao-Base': criado.atualizadoEm };
    expect((await app.request(`/api/cardapios/${criado.id}`, enviar('PUT', criado, base))).status).toBe(200);
    expect((await app.request(`/api/cardapios/${criado.id}`, enviar('PUT', criado, base))).status).toBe(409);
  });

  it('restaurar da lixeira com o id na lista: 409 com a mensagem do gerador', async () => {
    const app = novoApp();
    const { cardapios } = repositoriosNoSupabase('emp1');
    await cardapios.gravar(cardapio('c1'));
    await cardapios.arquivar('c1');
    await cardapios.gravar(cardapio('c1'));
    const { itens } = (await (await app.request('/api/lixeira')).json()) as { itens: { chave: string }[] };
    const resposta = await app.request(`/api/lixeira/${itens[0].chave}/restaurar`, { method: 'POST' });
    expect(resposta.status).toBe(409);
    expect(await resposta.json()).toEqual({ erro: 'Já existe um cardápio com este registro na lista; ele não foi restaurado' });
  });

  it('POST /api/uploads com um .gif recebe 400 e nada é gravado', async () => {
    const corpo = new FormData();
    corpo.append('arquivo', new File([GIF], 'foto.gif', { type: 'image/gif' }));
    const resposta = await novoApp().request('/api/uploads', { method: 'POST', body: corpo });
    expect(resposta.status).toBe(400);
    expect(await resposta.json()).toEqual({ erro: 'Envie uma imagem PNG, JPG ou WEBP' });
    expect(banco.tabelas.cardapio_foto ?? []).toEqual([]);
    expect(banco.storage).toEqual([]);
  });

  it('POST /api/uploads com um PNG grava e GET devolve a imagem', async () => {
    const app = novoApp();
    const corpo = new FormData();
    corpo.append('arquivo', new File([PNG], 'foto.png', { type: 'image/png' }));
    const resposta = await app.request('/api/uploads', { method: 'POST', body: corpo });
    expect(resposta.status).toBe(201);
    const { arquivo } = (await resposta.json()) as { arquivo: string };
    const imagem = await app.request(`/api/uploads/${arquivo}`);
    expect(imagem.status).toBe(200);
    expect(imagem.headers.get('Content-Type')).toBe('image/png');
    expect(new Uint8Array(await imagem.arrayBuffer())).toEqual(PNG);
  });

  it('GET /api/cardapios lista e aponta o quebrado em problemas', async () => {
    banco.tabelas.cardapio_documento = [linhaDoc('emp1', cardapio('c1') as unknown as Linha), linhaDoc('emp1', { id: 'quebrado' })];
    const corpo = (await (await novoApp().request('/api/cardapios')).json()) as { cardapios: { id: string }[]; problemas: string[] };
    expect(corpo.cardapios.map((c) => c.id)).toEqual(['c1']);
    expect(corpo.problemas).toHaveLength(1);
    expect(corpo.problemas[0]).toMatch(/^O cardápio quebrado\.json está inválido: /);
  });
});

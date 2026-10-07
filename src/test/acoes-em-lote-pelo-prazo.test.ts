// As ações que nascem em LOTE e a ordem de entrega (parte 4, 06/10/2026).
//
// "Por padrão deixa sempre na ordem do mais recente para o mais distante as
// ações, mesmo quando ele cria um ou quando um adm cria." Além da ação nova
// de uma por vez (telas), há três portas que criam ações em lote:
//   - publicar um evento sugerido e semear o calendário de um buffet novo
//     (publishSuggestedEvent, seedIfEmpty): as ações iam sem `category_order`
//     nem `sort_order`, e a ordem ficava por conta do `created_at` igual de
//     todas. Agora nascem com a etapa na ordem do modelo (1, 2, 3) e a ação na
//     ordem dentro da etapa (10, 20, 30);
//   - "Aplicar ações padrão" na operação (aplicarPadraoDoTipo): as que faltavam
//     recebiam números depois do último da operação e caíam no fim da etapa
//     delas. Agora cada uma entra na etapa DELA pelo prazo, sem tirar as
//     etapas do lugar; etapa nova vai para o fim. A exceção é a etapa ordenada
//     pelo cabeçalho de outra coluna (a marca em ordem_propria, com a coluna
//     contada como a tela conta), onde a nova vai para o fim da etapa. A vaga
//     que esbarra numa ação que a pessoa não pode mudar para ali, sem inserir.
// O banco aqui é de mentira: confere-se o que o código pede a ele.
import { describe, it, expect, vi, beforeEach } from 'vitest';

type Filtro = [string, string, unknown];
type Chamada = { tabela: string; acao: 'select' | 'insert' | 'update' | 'delete'; valores?: unknown; filtros: Filtro[] };
type Resposta = { data: unknown; error: unknown };

const banco = vi.hoisted(() => ({
  chamadas: [] as Chamada[],
  responder: (_c: Chamada): Resposta => ({ data: [], error: null }),
}));

vi.mock('@/integrations/supabase/client', () => {
  const consulta = (tabela: string) => {
    const c: Chamada = { tabela, acao: 'select', filtros: [] };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const q: any = {
      select: () => q,
      insert: (v: unknown) => { c.acao = 'insert'; c.valores = v; return q; },
      update: (v: unknown) => { c.acao = 'update'; c.valores = v; return q; },
      delete: () => { c.acao = 'delete'; return q; },
      eq: (coluna: string, valor: unknown) => { c.filtros.push(['eq', coluna, valor]); return q; },
      in: (coluna: string, valor: unknown) => { c.filtros.push(['in', coluna, valor]); return q; },
      order: () => q,
      limit: () => q,
      single: () => q,
      maybeSingle: () => q,
      then: (ok: (r: Resposta) => unknown, falha?: (e: unknown) => unknown) => {
        banco.chamadas.push(c);
        return Promise.resolve(banco.responder(c)).then(ok, falha);
      },
    };
    return q;
  };
  const cliente = { from: consulta, rpc: vi.fn(async () => ({ data: null, error: null })) };
  return { supabase: cliente, cal: () => cliente, db: () => cliente, urlDaTelaDeSenha: () => '' };
});

import { cal } from '@/integrations/supabase/client';
import { posicoesDoPacote, publishSuggestedEvent, seedIfEmpty, type DbSuggestedEvent } from '@/lib/supabase-store';
import {
  aplicarPadraoDoTipo, encaixarPadraoNaOperacao, SEM_PERMISSAO_PARA_ABRIR_A_VAGA, type EncaixeDoPadrao,
} from '@/lib/operacoes-store';
import { estaNaOrdemDeEntrega } from '@/lib/acoes-ordem';

const filtro = (c: Chamada, coluna: string) => c.filtros.find((f) => f[1] === coluna)?.[2];
const gravacoes = (tabela: string, acao: Chamada['acao']) =>
  banco.chamadas.filter((c) => c.tabela === tabela && c.acao === acao);

beforeEach(() => {
  banco.chamadas = [];
  banco.responder = () => ({ data: [], error: null });
  vi.mocked(cal().rpc).mockClear();
});

// ── Evento que nasce do modelo ────────────────────────────────────────────

describe('posicoesDoPacote', () => {
  it('etapa na ordem em que aparece no modelo, ação de 10 em 10 dentro da etapa', () => {
    const pack = [
      { category_key: 'Comercial' }, { category_key: 'Comercial' },
      { category_key: 'Produção' }, { category_key: 'Comercial' }, { category_key: 'Pós-venda' },
    ];
    // O modelo intercalado (como dois do banco estão) não separa a etapa: a
    // terceira de Comercial continua em Comercial, depois das outras duas.
    expect(posicoesDoPacote(pack)).toEqual([
      { category_order: 1, sort_order: 10 }, { category_order: 1, sort_order: 20 },
      { category_order: 2, sort_order: 10 }, { category_order: 1, sort_order: 30 },
      { category_order: 3, sort_order: 10 },
    ]);
  });

  it('pacote vazio não tem posição nenhuma', () => {
    expect(posicoesDoPacote([])).toEqual([]);
  });
});

const NATAL: DbSuggestedEvent = {
  id: 's-natal', name: 'Natal', event_date: '2026-12-25', sales_potential: 'Alto',
  event_category: 'datas', event_subcategory: 'Principais', suggestion: null, visible: true, created_at: '',
};

// As ações próprias do Natal, na ordem do modelo (que já é a de entrega).
const ACOES_DO_NATAL = [
  { id: 'a1', suggested_event_id: 's-natal', category_key: 'Criação', what_to_do: 'Aprovar a arte', days_to_delivery: 40, sort_order: 1, editable: true },
  { id: 'a2', suggested_event_id: 's-natal', category_key: 'Criação', what_to_do: 'Montar o cardápio', days_to_delivery: 20, sort_order: 2, editable: true },
  { id: 'a3', suggested_event_id: 's-natal', category_key: 'Divulgação', what_to_do: 'Postar no Instagram', days_to_delivery: 10, sort_order: 3, editable: false },
];

/** O que cada ação inserida em `actions` levou de posição, na ordem do insert. */
const posicoesInseridas = () =>
  gravacoes('actions', 'insert').flatMap((c) => c.valores as Array<Record<string, unknown>>)
    .map((a) => [a.event_id, a.what_to_do, a.category_order, a.sort_order]);

describe('publicar um evento sugerido', () => {
  it('as ações nascem com a etapa e a posição do modelo em todos os calendários', async () => {
    banco.responder = (c) => {
      if (c.tabela === 'profiles') return { data: [{ user_id: 'buffet-1' }, { user_id: 'buffet-2' }], error: null };
      if (c.tabela === 'suggested_event_actions') return { data: ACOES_DO_NATAL, error: null };
      if (c.tabela === 'events' && c.acao === 'insert') {
        return { data: (c.valores as Array<{ user_id: string }>).map((e) => ({ ...e, id: `ev-${e.user_id}` })), error: null };
      }
      return { data: [], error: null };
    };
    expect(await publishSuggestedEvent(NATAL)).toBe(2);
    expect(posicoesInseridas()).toEqual([
      ['ev-buffet-1', 'Aprovar a arte', 1, 10], ['ev-buffet-1', 'Montar o cardápio', 1, 20],
      ['ev-buffet-1', 'Postar no Instagram', 2, 10],
      ['ev-buffet-2', 'Aprovar a arte', 1, 10], ['ev-buffet-2', 'Montar o cardápio', 1, 20],
      ['ev-buffet-2', 'Postar no Instagram', 2, 10],
    ]);
  });
});

describe('semear o calendário de um buffet novo', () => {
  it('cada evento recebe o pacote com a etapa e a posição do modelo', async () => {
    banco.responder = (c) => {
      if (c.tabela === 'suggested_events') return { data: [NATAL], error: null };
      if (c.tabela === 'events' && c.acao === 'insert') {
        return { data: (c.valores as Array<Record<string, unknown>>).map((e, i) => ({ ...e, id: `ev-${i}` })), error: null };
      }
      // Sem ações próprias: vale o pacote da categoria, na ordem do modelo.
      if (c.tabela === 'suggested_event_actions') return { data: [], error: null };
      if (c.tabela === 'action_templates') {
        return {
          data: [
            { category_key: 'Comercial', what_to_do: 'Fechar a data', days_to_delivery: 50, sort_order: 1 },
            { category_key: 'Comercial', what_to_do: 'Confirmar o sinal', days_to_delivery: 20, sort_order: 2 },
            { category_key: 'Pós-venda', what_to_do: 'Pesquisa de satisfação', days_to_delivery: -5, sort_order: 3 },
          ],
          error: null,
        };
      }
      return { data: [], error: null };
    };
    expect(await seedIfEmpty('buffet-novo')).toBe(true);
    expect(posicoesInseridas()).toEqual([
      ['ev-0', 'Fechar a data', 1, 10], ['ev-0', 'Confirmar o sinal', 1, 20],
      ['ev-0', 'Pesquisa de satisfação', 2, 10],
    ]);
  });
});

// ── "Aplicar ações padrão" na operação ────────────────────────────────────

type Atual = { id: string; bloco: string; sort_order: number; days_to_delivery: number | null; created_at?: string };
type Nova = { bloco: string; what_to_do: string; days_to_delivery: number | null };
const atual = (id: string, bloco: string, sort_order: number, dias: number | null): Atual =>
  ({ id, bloco, sort_order, days_to_delivery: dias });
const nova = (what_to_do: string, bloco: string, dias: number | null): Nova => ({ what_to_do, bloco, days_to_delivery: dias });

/**
 * A operação como a tela mostra depois do encaixe: etapas pela menor
 * `sort_order`, ações por `sort_order` dentro da etapa (o desempate é a
 * criação, e as novas são as mais recentes).
 */
function naTela(atuais: Atual[], r: EncaixeDoPadrao<Nova>) {
  const numero = new Map(r.renumerar.map((u) => [u.id, u.sort_order]));
  const linhas = [
    ...atuais.map((a, i) => ({ nome: a.id, bloco: a.bloco, n: numero.get(a.id) ?? a.sort_order, dias: a.days_to_delivery, k: i })),
    ...r.novas.map((x, i) => ({ nome: x.item.what_to_do, bloco: x.item.bloco, n: x.sort_order, dias: x.item.days_to_delivery, k: 1000 + i })),
  ].sort((a, b) => a.n - b.n || a.k - b.k);
  const etapas = new Map<string, typeof linhas>();
  linhas.forEach((l) => (etapas.get(l.bloco) ?? etapas.set(l.bloco, []).get(l.bloco)!).push(l));
  return [...etapas.entries()].map(([bloco, ls]) => ({ bloco, nomes: ls.map((l) => l.nome), dias: ls.map((l) => l.dias) }));
}

describe('encaixarPadraoNaOperacao', () => {
  // A operação criada do tipo copia o número do modelo: 1, 2, 3, sem buraco.
  const operacao = [
    atual('fechar', 'Comercial', 1, 50), atual('sinal', 'Comercial', 2, 20),
    atual('montagem', 'Dia do evento', 3, 0),
  ];

  it('a que falta entra na etapa dela pelo prazo, e não no fim da etapa', () => {
    const r = encaixarPadraoNaOperacao(operacao, [nova('contrato', 'Comercial', 30)]);
    expect(naTela(operacao, r)).toEqual([
      { bloco: 'Comercial', nomes: ['fechar', 'contrato', 'sinal'], dias: [50, 30, 20] },
      { bloco: 'Dia do evento', nomes: ['montagem'], dias: [0] },
    ]);
    // Sem buraco: a de baixo anda o mínimo, e só ela.
    expect(r.novas[0].sort_order).toBe(2);
    expect(r.renumerar).toEqual([{ id: 'sinal', sort_order: 3 }]);
  });

  it('com buraco entre as vizinhas, a nova cabe nele e ninguém mais muda', () => {
    const deDez = [atual('fechar', 'Comercial', 10, 50), atual('sinal', 'Comercial', 20, 20), atual('montagem', 'Dia do evento', 30, 0)];
    const r = encaixarPadraoNaOperacao(deDez, [nova('contrato', 'Comercial', 30)]);
    expect(r.novas[0].sort_order).toBe(15);
    expect(r.renumerar).toEqual([]);
  });

  it('no topo da etapa a nova fica com o menor número dela: a etapa não sai do lugar', () => {
    const r = encaixarPadraoNaOperacao(operacao, [nova('reservar', 'Comercial', 60)]);
    expect(r.novas[0].sort_order).toBe(1);
    // De baixo para cima, a ordem de gravar: se cair no meio, nada sai de ordem.
    expect(r.renumerar).toEqual([{ id: 'sinal', sort_order: 3 }, { id: 'fechar', sort_order: 2 }]);
    expect(naTela(operacao, r).map((e) => e.bloco)).toEqual(['Comercial', 'Dia do evento']);
    expect(naTela(operacao, r)[0].nomes).toEqual(['reservar', 'fechar', 'sinal']);
  });

  it('no fim da etapa a nova fica um passo depois da última, sem mexer em ninguém', () => {
    const r = encaixarPadraoNaOperacao(operacao, [nova('lembrar', 'Comercial', 5)]);
    expect(r.novas[0].sort_order).toBe(12);
    expect(r.renumerar).toEqual([]);
    expect(naTela(operacao, r)).toEqual([
      { bloco: 'Comercial', nomes: ['fechar', 'sinal', 'lembrar'], dias: [50, 20, 5] },
      { bloco: 'Dia do evento', nomes: ['montagem'], dias: [0] },
    ]);
  });

  it('a etapa fora de ordem (o caso do dono, 45, 45, 50, 20) recebe a de 30 depois da de 50', () => {
    const fora = [
      atual('contrato', 'Comercial', 1, 45), atual('teste', 'Comercial', 2, 45),
      atual('acao-teste', 'Comercial', 3, 50), atual('teste-2', 'Comercial', 4, 20),
      atual('montagem', 'Dia do evento', 5, 0),
    ];
    const r = encaixarPadraoNaOperacao(fora, [nova('degustação', 'Comercial', 30)]);
    expect(naTela(fora, r)[0]).toEqual({
      bloco: 'Comercial', nomes: ['contrato', 'teste', 'acao-teste', 'degustação', 'teste-2'], dias: [45, 45, 50, 30, 20],
    });
    expect(naTela(fora, r)[1].bloco).toBe('Dia do evento');
  });

  it('a etapa ordenada por outra coluna (a exceção) recebe a nova no fim dela', () => {
    const r = encaixarPadraoNaOperacao(operacao, [nova('reservar', 'Comercial', 60)], (b) => b === 'Comercial');
    expect(naTela(operacao, r)[0].nomes).toEqual(['fechar', 'sinal', 'reservar']);
    expect(r.renumerar).toEqual([]);
    // A exceção é da etapa: na outra a nova continua entrando pelo prazo.
    const r2 = encaixarPadraoNaOperacao(operacao, [nova('ensaio', 'Dia do evento', 2)], (b) => b === 'Comercial');
    expect(naTela(operacao, r2)[1].nomes).toEqual(['ensaio', 'montagem']);
  });

  it('etapa que a operação não tem vai para o fim, na ordem do modelo, depois inclusive do que andou', () => {
    const r = encaixarPadraoNaOperacao(operacao, [
      nova('pesquisa', 'Pós-venda', -5), nova('agradecer', 'Pós-venda', -2), nova('reservar', 'Comercial', 60),
    ]);
    const tela = naTela(operacao, r);
    expect(tela.map((e) => e.bloco)).toEqual(['Comercial', 'Dia do evento', 'Pós-venda']);
    // A ordem do modelo, mesmo com -5 antes de -2: é o que a operação nova do tipo copiaria.
    expect(tela[2].nomes).toEqual(['pesquisa', 'agradecer']);
    const maiorDasOutras = Math.max(3, ...r.renumerar.map((u) => u.sort_order));
    expect(Math.min(...r.novas.filter((x) => x.item.bloco === 'Pós-venda').map((x) => x.sort_order))).toBeGreaterThan(maiorDasOutras);
  });

  it('várias na mesma etapa: ela fica em ordem de entrega, sem número repetido e sem trocar as etapas', () => {
    const r = encaixarPadraoNaOperacao(operacao, [
      nova('n30', 'Comercial', 30), nova('n60', 'Comercial', 60), nova('sem', 'Comercial', null),
      nova('n20', 'Comercial', 20), nova('n-3', 'Comercial', -3),
    ]);
    const tela = naTela(operacao, r);
    expect(tela.map((e) => e.bloco)).toEqual(['Comercial', 'Dia do evento']);
    expect(tela[0].dias).toEqual([60, 50, 30, 20, 20, -3, null]);
    expect(estaNaOrdemDeEntrega(tela[0].dias)).toBe(true);
    const numerosDaEtapa = [
      ...operacao.filter((a) => a.bloco === 'Comercial').map((a) => r.renumerar.find((u) => u.id === a.id)?.sort_order ?? a.sort_order),
      ...r.novas.map((x) => x.sort_order),
    ];
    expect(new Set(numerosDaEtapa).size).toBe(numerosDaEtapa.length);
  });

  it('número repetido na etapa se desfaz na ordem em que estava', () => {
    const repetido = [atual('a', 'Comercial', 5, 50), atual('b', 'Comercial', 5, 20), atual('m', 'Dia do evento', 9, 0)];
    const r = encaixarPadraoNaOperacao(repetido, [nova('n', 'Comercial', 30)]);
    expect(naTela(repetido, r)[0].nomes).toEqual(['a', 'n', 'b']);
    expect(r.novas[0].sort_order).toBe(6);
    expect(r.renumerar).toEqual([{ id: 'b', sort_order: 7 }]);
  });
});

describe('aplicarPadraoDoTipo (o botão "Aplicar ações padrão")', () => {
  const OPERACAO = { id: 'op-1', user_id: 'buffet-1', tipo_key: 'social', event_date: '2026-12-10', cliente_id: null };
  const PACOTE = [
    { id: 't1', tipo_key: 'social', bloco: 'Comercial', what_to_do: 'Fechar a data', days_to_delivery: 50, sort_order: 1, editable: true, hideable: true },
    { id: 't2', tipo_key: 'social', bloco: 'Comercial', what_to_do: 'Enviar contrato', days_to_delivery: 30, sort_order: 2, editable: true, hideable: true },
    { id: 't3', tipo_key: 'social', bloco: 'Comercial', what_to_do: 'Confirmar o sinal', days_to_delivery: 20, sort_order: 3, editable: false, hideable: true },
    { id: 't4', tipo_key: 'social', bloco: 'Dia do evento', what_to_do: 'Montagem', days_to_delivery: 0, sort_order: 4, editable: true, hideable: true },
  ];
  // A operação tem tudo, menos "Enviar contrato" (30 dias).
  const ACOES = [
    { id: 'x1', operacao_id: 'op-1', bloco: 'Comercial', what_to_do: 'Fechar a data', days_to_delivery: 50, sort_order: 1, created_at: '1', responsavel_usuario_id: null },
    { id: 'x3', operacao_id: 'op-1', bloco: 'Comercial', what_to_do: 'Confirmar o sinal', days_to_delivery: 20, sort_order: 2, created_at: '2', responsavel_usuario_id: null },
    { id: 'x4', operacao_id: 'op-1', bloco: 'Dia do evento', what_to_do: 'Montagem', days_to_delivery: 0, sort_order: 3, created_at: '3', responsavel_usuario_id: null },
  ];

  /** Uma linha de `acao_colunas` como o banco devolve. */
  const coluna = (id: string, extra: Record<string, unknown> = {}) => ({
    id, label: id, tipo: 'texto', opcoes: [], escopo: 'operacao', etapas: [], sort_order: 0, active: true,
    sistema: false, chave: null, suggested_event_id: null, operacao_tipo_key: null, pacote_categoria: null,
    pacote_subcategoria: null, evento_id: null, todas_etapas: false, ...extra,
  });
  const COLUNAS = [
    coluna('col-data', { sistema: true, chave: 'data', escopo: 'ambos' }),
    coluna('col-dias', { sistema: true, chave: 'dias', escopo: 'ambos' }),
    coluna('col-texto', { sistema: true, chave: 'what_to_do', escopo: 'ambos' }),
    coluna('col-extra', { etapas: ['Comercial', 'Dia do evento'] }),
  ];

  /**
   * `negadas`: as ações que a pessoa não pode mudar. O RLS não dá erro nelas:
   * o update passa e não devolve linha nenhuma, como o PostgREST faz.
   */
  function montarBanco(
    marcas: Array<{ bloco: string; coluna: string | null; direcao: string | null }>,
    {
      colunas = COLUNAS as unknown[], acoes = ACOES as unknown[], pacote = PACOTE as unknown[], negadas = [] as string[],
    } = {},
  ) {
    banco.responder = (c) => {
      if (c.tabela === 'operacoes') return { data: OPERACAO, error: null };
      if (c.tabela === 'operacao_tipos') {
        return { data: [{ key: 'social', label: 'Social', pacote_categoria: null, pacote_subcategoria: null }], error: null };
      }
      if (c.tabela === 'operacao_templates') return { data: pacote, error: null };
      if (c.tabela === 'operacao_acoes' && c.acao === 'select') return { data: acoes, error: null };
      if (c.tabela === 'operacao_acoes' && c.acao === 'update') {
        const id = filtro(c, 'id') as string;
        return { data: negadas.includes(id) ? [] : [{ id }], error: null };
      }
      if (c.tabela === 'ordem_propria') return { data: marcas, error: null };
      if (c.tabela === 'acao_colunas') return { data: colunas, error: null };
      return { data: null, error: null };
    };
  }

  const inseridas = () => gravacoes('operacao_acoes', 'insert').flatMap((c) => c.valores as Array<Record<string, unknown>>);
  const renumeradas = () => gravacoes('operacao_acoes', 'update')
    .map((c) => ({ id: filtro(c, 'id'), sort_order: (c.valores as { sort_order: number }).sort_order }));

  it('sem marca: a que falta entra na etapa dela pelo prazo, abrindo a vaga antes de inserir', async () => {
    montarBanco([]);
    expect(await aplicarPadraoDoTipo('op-1')).toBe(1);
    expect(renumeradas()).toEqual([{ id: 'x3', sort_order: 3 }]);
    expect(inseridas()).toEqual([expect.objectContaining({
      operacao_id: 'op-1', user_id: 'buffet-1', bloco: 'Comercial', what_to_do: 'Enviar contrato',
      days_to_delivery: 30, delivery_date: '2026-11-10', sort_order: 2, is_user_created: false, hidden: false,
    })]);
    // A vaga abre antes: a ação nova nunca fica com o número de outra.
    const ordem = banco.chamadas.filter((c) => c.tabela === 'operacao_acoes' && c.acao !== 'select').map((c) => c.acao);
    expect(ordem).toEqual(['update', 'insert']);
    // Nada disso marca a etapa: não passa pela RPC de ordenar (a única que
    // grava a marca) nem escreve em ordem_propria.
    expect(cal().rpc).not.toHaveBeenCalledWith('ordenar_bloco_operacao', expect.anything());
    expect(banco.chamadas.filter((c) => c.tabela === 'ordem_propria' && c.acao !== 'select')).toEqual([]);
  });

  it('marca do arrastar ou do diálogo (sem coluna) não é exceção: entra pelo prazo', async () => {
    montarBanco([{ bloco: 'Comercial', coluna: null, direcao: null }]);
    await aplicarPadraoDoTipo('op-1');
    expect(inseridas()[0]).toMatchObject({ sort_order: 2 });
    // Sem coluna em marca nenhuma, nem precisa ler as colunas.
    expect(banco.chamadas.some((c) => c.tabela === 'acao_colunas')).toBe(false);
  });

  it('marca na coluna de data ou de dias crescente é a própria ordem de entrega: entra pelo prazo', async () => {
    montarBanco([{ bloco: 'Comercial', coluna: 'col-data', direcao: 'asc' }]);
    await aplicarPadraoDoTipo('op-1');
    expect(inseridas()[0]).toMatchObject({ sort_order: 2 });
  });

  it('marca em outra coluna (a exceção): a nova vai para o fim da etapa, sem renumerar ninguém', async () => {
    montarBanco([{ bloco: 'Comercial', coluna: 'col-texto', direcao: 'asc' }]);
    await aplicarPadraoDoTipo('op-1');
    expect(renumeradas()).toEqual([]);
    expect(inseridas()[0]).toMatchObject({ bloco: 'Comercial', sort_order: 12 });
  });

  it('marca na entrega ao contrário também é exceção', async () => {
    montarBanco([{ bloco: 'Comercial', coluna: 'col-dias', direcao: 'desc' }]);
    await aplicarPadraoDoTipo('op-1');
    expect(inseridas()[0]).toMatchObject({ sort_order: 12 });
  });

  it('marca em outra etapa não pesa nesta', async () => {
    montarBanco([{ bloco: 'Dia do evento', coluna: 'col-extra', direcao: 'asc' }]);
    await aplicarPadraoDoTipo('op-1');
    expect(inseridas()[0]).toMatchObject({ sort_order: 2 });
  });

  it('nada a aplicar: não grava nada', async () => {
    montarBanco([]);
    const completas = [...ACOES, { ...ACOES[0], id: 'x2', what_to_do: 'Enviar contrato', days_to_delivery: 30, sort_order: 4 }];
    banco.responder = ((antes) => (c: Chamada) =>
      (c.tabela === 'operacao_acoes' && c.acao === 'select' ? { data: completas, error: null } : antes(c)))(banco.responder);
    expect(await aplicarPadraoDoTipo('op-1')).toBe(0);
    expect(gravacoes('operacao_acoes', 'insert')).toEqual([]);
    expect(gravacoes('operacao_acoes', 'update')).toEqual([]);
  });

  // A coluna da marca só conta como a tela a conta (ordenacaoDaEtapa): ativa,
  // do tipo e marcada na etapa. Coluna que a tela não mostra ali não tem seta,
  // e a ação nova da tela entra pelo prazo: a do botão também.
  describe('a coluna da marca vale como na tela', () => {
    it('coluna desativada depois de ordenar: entra pelo prazo', async () => {
      montarBanco([{ bloco: 'Comercial', coluna: 'col-off', direcao: 'asc' }], {
        colunas: [...COLUNAS, coluna('col-off', { etapas: ['Comercial'], active: false })],
      });
      await aplicarPadraoDoTipo('op-1');
      expect(inseridas()[0]).toMatchObject({ sort_order: 2 });
    });

    it('coluna que o admin tirou da etapa: entra pelo prazo', async () => {
      montarBanco([{ bloco: 'Comercial', coluna: 'col-fora', direcao: 'asc' }], {
        colunas: [...COLUNAS, coluna('col-fora', { etapas: ['Dia do evento'] })],
      });
      await aplicarPadraoDoTipo('op-1');
      expect(inseridas()[0]).toMatchObject({ sort_order: 2 });
    });

    it('coluna de outro tipo de operação: entra pelo prazo', async () => {
      montarBanco([{ bloco: 'Comercial', coluna: 'col-outro', direcao: 'asc' }], {
        colunas: [...COLUNAS, coluna('col-outro', { etapas: ['Comercial'], operacao_tipo_key: 'corporativo' })],
      });
      await aplicarPadraoDoTipo('op-1');
      expect(inseridas()[0]).toMatchObject({ sort_order: 2 });
    });

    it('coluna deste tipo marcada na etapa: é a exceção, vai para o fim', async () => {
      montarBanco([{ bloco: 'Comercial', coluna: 'col-tipo', direcao: 'asc' }], {
        colunas: [...COLUNAS, coluna('col-tipo', { etapas: ['Comercial'], operacao_tipo_key: 'social' })],
      });
      await aplicarPadraoDoTipo('op-1');
      expect(inseridas()[0]).toMatchObject({ sort_order: 12 });
    });
  });

  // O caso do editor: só muda as ações em que é o responsável, e o RLS não
  // dá erro nas outras. A, B e C em 1, 2, 3 e a que falta (60 dias) no topo:
  // a vaga grava C 4, B 3, A 2, de baixo para cima.
  describe('ação que a pessoa não pode mudar', () => {
    const acoes = [
      { id: 'A', operacao_id: 'op-1', bloco: 'Comercial', what_to_do: 'Fechar a data', days_to_delivery: 50, sort_order: 1, created_at: '1' },
      { id: 'B', operacao_id: 'op-1', bloco: 'Comercial', what_to_do: 'Enviar contrato', days_to_delivery: 30, sort_order: 2, created_at: '1' },
      { id: 'C', operacao_id: 'op-1', bloco: 'Comercial', what_to_do: 'Confirmar o sinal', days_to_delivery: 20, sort_order: 3, created_at: '1' },
      { id: 'M', operacao_id: 'op-1', bloco: 'Dia do evento', what_to_do: 'Montagem', days_to_delivery: 0, sort_order: 4, created_at: '1' },
    ];
    const pacote = [
      { id: 't0', tipo_key: 'social', bloco: 'Comercial', what_to_do: 'Reservar o salão', days_to_delivery: 60, sort_order: 0, editable: true, hideable: true },
      ...PACOTE,
    ];
    /** O número de cada ação depois das gravações que o banco aceitou. */
    const numerosDepois = (negadas: string[]) => {
      const aceitas = new Map(renumeradas().filter((u) => !negadas.includes(u.id as string)).map((u) => [u.id, u.sort_order]));
      return acoes.filter((a) => a.bloco === 'Comercial').map((a) => [a.id, aceitas.get(a.id) ?? a.sort_order]);
    };

    it('com permissão: abre a vaga inteira e insere no topo', async () => {
      montarBanco([], { acoes, pacote });
      expect(await aplicarPadraoDoTipo('op-1')).toBe(1);
      expect(renumeradas()).toEqual([{ id: 'C', sort_order: 4 }, { id: 'B', sort_order: 3 }, { id: 'A', sort_order: 2 }]);
      expect(inseridas()[0]).toMatchObject({ what_to_do: 'Reservar o salão', sort_order: 1 });
    });

    it('a primeira que não muda para tudo: nada é inserido e nada mais é gravado', async () => {
      montarBanco([], { acoes, pacote, negadas: ['C'] });
      await expect(aplicarPadraoDoTipo('op-1')).rejects.toThrow(SEM_PERMISSAO_PARA_ABRIR_A_VAGA);
      expect(renumeradas()).toEqual([{ id: 'C', sort_order: 4 }]);
      expect(gravacoes('operacao_acoes', 'insert')).toEqual([]);
    });

    it('parar no meio deixa a etapa na ordem de antes, sem número repetido', async () => {
      // C é do editor (sobe para 4), B não é: parar ali deixa A 1, B 2, C 4,
      // a mesma ordem com um buraco.
      montarBanco([], { acoes, pacote, negadas: ['B'] });
      await expect(aplicarPadraoDoTipo('op-1')).rejects.toThrow(SEM_PERMISSAO_PARA_ABRIR_A_VAGA);
      // A nem chega a ser pedida.
      expect(renumeradas().map((u) => u.id)).toEqual(['C', 'B']);
      expect(gravacoes('operacao_acoes', 'insert')).toEqual([]);
      const depois = numerosDepois(['B']);
      expect(depois).toEqual([['A', 1], ['B', 2], ['C', 4]]);
      const numeros = depois.map(([, n]) => n as number);
      expect(numeros).toEqual([...numeros].sort((x, y) => x - y));
      expect(new Set(numeros).size).toBe(numeros.length);
    });

    it('o mesmo vale no caso do achado (A e C de outra pessoa, B do editor)', async () => {
      montarBanco([], { acoes, pacote, negadas: ['A', 'C'] });
      await expect(aplicarPadraoDoTipo('op-1')).rejects.toThrow(SEM_PERMISSAO_PARA_ABRIR_A_VAGA);
      // Para já na C: B não sobe para 3 e a etapa não fica com B e C em 3.
      expect(renumeradas()).toEqual([{ id: 'C', sort_order: 4 }]);
      expect(numerosDepois(['A', 'C'])).toEqual([['A', 1], ['B', 2], ['C', 3]]);
    });
  });
});

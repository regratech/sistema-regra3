// @vitest-environment node
// Cardápios (parte 1, Task 6): o carregador dos dados do gerador. Roda o script contra um mini `dados/` (fixture) e
// confere o SQL e a pasta de fotos que ele escreve. Nada vai para banco nenhum.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { bibliotecaDeAdicionaisSchema } from '@/cardapios/nucleo/adicionais';
import { bibliotecaDeFormatosSchema } from '@/cardapios/nucleo/formatos';
import { bibliotecaDeItensSchema } from '@/cardapios/nucleo/itens-proprios';
import { perfilDoBuffetSchema } from '@/cardapios/nucleo/meu-buffet';
import { cardapioSchema } from '@/cardapios/nucleo/modelo';
import { bibliotecaDePaletasSchema } from '@/cardapios/nucleo/paletas-salvas';
import { bibliotecaDePastasSchema } from '@/cardapios/nucleo/pastas';
import { bibliotecaDeServicosSchema } from '@/cardapios/nucleo/servicos-proprios';

const FIXTURE = join(__dirname, 'fixtures', 'gerador-dados');
const REAL = 'C:\\Users\\regra\\Downloads\\gerador-cardapios\\dados';
const SCRIPT = join(__dirname, '..', '..', 'scripts', 'gerar-carga-cardapios.mjs');
const FOTO = '6692b348-077c-4587-82fb-cd55c1639306.png';

const ESQUEMAS: Record<string, z.ZodTypeAny> = {
  formatos: bibliotecaDeFormatosSchema,
  itens: bibliotecaDeItensSchema,
  pastas: bibliotecaDePastasSchema,
  buffet: perfilDoBuffetSchema,
  servicos: bibliotecaDeServicosSchema,
  adicionais: bibliotecaDeAdicionaisSchema,
  paletas: bibliotecaDePaletasSchema,
};

function gerar(dados: string, saida: string) {
  execFileSync(process.execPath, [SCRIPT, dados, saida], { stdio: 'pipe' });
  return readFileSync(join(saida, 'carga.sql'), 'utf8');
}

/** Lê de volta os inserts do SQL: o JSON de cada linha e o resto dos valores, sem interpretar mais nada. */
function lerSql(sql: string) {
  const documentos = [
    ...sql.matchAll(
      /insert into public\.cardapio_documento[^$]*?values \('([^']+)', null, '([^']+)', \$cardapio\$([\s\S]*?)\$cardapio\$, (true|false), (null|now\(\)|'[^']*')\)/g,
    ),
  ].map((m) => ({ chave: m[1]!, cardapioId: m[2]!, doc: JSON.parse(m[3]!), publicado: m[4]!, lixeira: m[5]! }));
  const configs = [
    ...sql.matchAll(/insert into public\.cardapio_config[^$]*?values \(null, '(\w+)', \$cardapio\$([\s\S]*?)\$cardapio\$\)/g),
  ].map((m) => ({ chave: m[1]!, doc: JSON.parse(m[2]!) }));
  const fotos = [...sql.matchAll(/insert into public\.cardapio_foto[^$]*?values \('([^']+)', null\)/g)].map((m) => m[1]!);
  return { documentos, configs, fotos };
}

let tmp: string;
beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'carga-cardapios-'));
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('carregador dos dados do gerador (fixture)', () => {
  let dados: string;
  let saida: string;
  let sql: string;
  beforeAll(() => {
    dados = join(tmp, 'dados');
    cpSync(FIXTURE, dados, { recursive: true });
    writeFileSync(join(dados, 'servidor.log'), 'CONTEUDO-EXCLUIDO-LOG\n'); // *.log é ignorado pelo git: criado aqui
    saida = join(tmp, 'saida');
    sql = gerar(dados, saida);
  });

  it('gera 3 documentos (1 na lixeira), 2 configurações e 1 foto, e copia a foto', () => {
    const lido = lerSql(sql);
    expect(lido.documentos).toHaveLength(3);
    const lixeira = lido.documentos.filter((d) => d.lixeira !== 'null');
    expect(lixeira).toHaveLength(1);
    expect(lixeira[0]!.lixeira).toBe("'2026-10-05T12:53:55.133Z'");
    expect(lido.configs.map((c) => c.chave).sort()).toEqual(['buffet', 'pastas']);
    expect(lido.fotos).toEqual([FOTO]);
    expect(readdirSync(join(saida, 'fotos'))).toEqual([FOTO]);
    expect(readFileSync(join(saida, 'fotos', FOTO)).equals(readFileSync(join(FIXTURE, 'uploads', FOTO)))).toBe(true);
  });

  it('todo doc passa no esquema do núcleo, lido de volta do SQL, e cardapio_id = doc.id', () => {
    const lido = lerSql(sql);
    for (const d of lido.documentos) {
      expect(cardapioSchema.safeParse(d.doc).success).toBe(true);
      expect(d.cardapioId).toBe(d.doc.id);
    }
    for (const c of lido.configs) expect(ESQUEMAS[c.chave]!.safeParse(c.doc).success).toBe(true);
  });

  it('é reexecutável, nada é publicado e o dono é a Regra 3 (empresa_id nulo)', () => {
    expect(sql).toContain('on conflict do nothing');
    expect(sql).toContain('on conflict (chave) do nothing');
    expect(sql).toContain('on conflict (empresa_id, chave) do nothing');
    expect(sql).toContain('on conflict (arquivo) do nothing');
    expect(lerSql(sql).documentos.every((d) => d.publicado === 'false')).toBe(true);
    expect(sql).toContain('rodar só no dia da troca (parte 4), depois de parar de usar o gerador');
    expect(sql).toContain('cardapio_foto');
  });

  it('o conteúdo do JSON é idêntico ao do arquivo', () => {
    const arquivo = readFileSync(join(FIXTURE, 'buffet.json'), 'utf8');
    expect(sql).toContain(`$cardapio$${arquivo}$cardapio$`);
  });

  it('rodar duas vezes dá saída idêntica, byte a byte', () => {
    const outra = join(tmp, 'saida2');
    expect(gerar(dados, outra)).toBe(sql);
    expect(readFileSync(join(outra, 'fotos', FOTO)).equals(readFileSync(join(saida, 'fotos', FOTO)))).toBe(true);
  });

  it('não carrega *.log, adicionais.antes-das-ilhas-*.json nem catalogo/', () => {
    for (const marcador of ['CONTEUDO-EXCLUIDO-LOG', 'CONTEUDO-EXCLUIDO-ILHAS', 'CONTEUDO-EXCLUIDO-CATALOGO']) {
      expect(sql).not.toContain(marcador);
    }
    expect(sql).toContain('-- PROBLEMAS (não carregados): 0');
    expect(lerSql(sql).configs.map((c) => c.chave)).not.toContain('adicionais');
    expect(existsSync(join(saida, 'servidor.log'))).toBe(false);
  });
});

describe('arquivos ruins não derrubam a carga', () => {
  const ID_VIVO = '23451325-598d-4624-8e3f-af5c17ae40dd';
  const LIXEIRA_BOA = 'e187599a-a9e4-4baf-959f-a6ed3388e5a7-2026-10-05T12-53-55-133Z.json';

  function montar(nome: string) {
    const dados = join(tmp, nome, 'dados');
    cpSync(FIXTURE, dados, { recursive: true });
    return dados;
  }

  it('lista cada arquivo ruim no topo do SQL, sem o conteúdo, e carrega o resto', () => {
    const dados = montar('ruins');
    const vivo = readFileSync(join(dados, 'cardapios', `${ID_VIVO}.json`), 'utf8');
    const com = (id: string, trecho: string) => vivo.replace(ID_VIVO, id).replace('"nome": "', `"nome": "${trecho}`);
    writeFileSync(join(dados, 'cardapios', 'quebrado.json'), '{ nao e json');
    writeFileSync(join(dados, 'cardapios', 'sem-id.json'), '{"nome":"SEGREDO-SEM-ID"}');
    writeFileSync(join(dados, 'cardapios', 'lista.json'), '["SEGREDO-LISTA"]');
    writeFileSync(join(dados, 'cardapios', 'colisao.json'), com('outro-id', 'SEGREDO$cardapio$'));
    writeFileSync(join(dados, 'cardapios', 'nulo.json'), com('id-nulo', 'SEGREDO\\u0000'));
    writeFileSync(join(dados, 'formatos.json'), '[]');
    writeFileSync(join(dados, 'itens.json'), 'quebrado');
    writeFileSync(join(dados, 'uploads', 'foto ruim!.png'), 'x');
    const sql = gerar(dados, join(tmp, 'ruins', 'saida')); // código de saída 0: senão execFileSync lançaria
    const topo = sql.split('\n').slice(0, 12).join('\n');
    expect(topo).toContain('-- PROBLEMAS (não carregados): 8');
    for (const arquivo of [
      'cardapios/quebrado.json',
      'cardapios/sem-id.json',
      'cardapios/lista.json',
      'cardapios/colisao.json',
      'cardapios/nulo.json',
      'formatos.json',
      'itens.json',
      'uploads/foto ruim!.png',
    ]) {
      expect(topo).toContain(`-- ${arquivo}: `);
    }
    expect(topo).toContain('-- Confira e corrija estes arquivos ANTES de rodar a carga; eles não entram.');
    expect(sql).not.toContain('SEGREDO');
    const lido = lerSql(sql);
    expect(lido.documentos).toHaveLength(3);
    expect(lido.configs.map((c) => c.chave).sort()).toEqual(['buffet', 'pastas']);
    expect(lido.fotos).toEqual([FOTO]);
  });

  it('a lixeira sem data no nome usa now()', () => {
    const dados = montar('sem-data');
    const pasta = join(dados, 'cardapios', '.arquivados');
    renameSync(join(pasta, LIXEIRA_BOA), join(pasta, 'e187599a-a9e4-4baf-959f-a6ed3388e5a7.json'));
    const sql = gerar(dados, join(tmp, 'sem-data', 'saida'));
    expect(lerSql(sql).documentos.filter((d) => d.lixeira === 'now()')).toHaveLength(1);
    expect(sql).toContain('sem data no nome do arquivo recebe now()');
  });

  it('limpa fotos velhas da pasta de saída e falha de verdade se a pasta de dados não existe', () => {
    const dados = montar('limpeza');
    const saida = join(tmp, 'limpeza', 'saida');
    mkdirSync(join(saida, 'fotos'), { recursive: true });
    writeFileSync(join(saida, 'fotos', 'velha.png'), 'x');
    gerar(dados, saida);
    expect(readdirSync(join(saida, 'fotos'))).toEqual([FOTO]);
    expect(() => gerar(join(tmp, 'nao-existe'), join(tmp, 'x'))).toThrow();
  });
});

describe('proteções do carregador', () => {
  function falha(dados: string, saida: string): string {
    try {
      execFileSync(process.execPath, [SCRIPT, dados, saida], { stdio: 'pipe' });
    } catch (e) {
      const erro = e as { status: number; stderr: Buffer };
      expect(erro.status).not.toBe(0);
      return erro.stderr.toString();
    }
    throw new Error('o script deveria ter falhado');
  }

  function dadosComFoto(nome: string) {
    const dados = join(tmp, nome, 'dados');
    cpSync(FIXTURE, dados, { recursive: true });
    return dados;
  }

  it.each([
    ['a pasta de saída é a própria pasta de dados', (d: string) => d],
    ['a pasta de saída está dentro da de dados', (d: string) => join(d, 'saida')],
    ['a pasta de saída é a de dados escrita com ..', (d: string) => join(d, 'cardapios', '..')],
    ['a pasta fotos/ da saída é a de dados ou a contém (saída = pai de dados, dados = fotos)', null],
  ])('recusa e não apaga nada quando %s', (_titulo, saidaDe) => {
    const raiz = join(tmp, `recusa-${_titulo.length}`);
    const dados = saidaDe ? dadosComFoto(`recusa-${_titulo.length}`) : join(raiz, 'fotos');
    if (!saidaDe) cpSync(FIXTURE, dados, { recursive: true });
    const saida = saidaDe ? saidaDe(dados) : raiz;
    const antes = readdirSync(dados, { recursive: true }).sort();
    expect(falha(dados, saida)).toContain('não pode ser a pasta de dados do gerador');
    expect(readdirSync(dados, { recursive: true }).sort()).toEqual(antes);
    expect(existsSync(join(saida, 'carga.sql'))).toBe(false);
  });

  it('um id repetido entre cardápios vivos vai para PROBLEMAS (fica o primeiro por nome de arquivo, aqui 0-antes.json) e a contagem só tem o emitido', () => {
    const dados = dadosComFoto('repetido');
    const vivo = readdirSync(join(dados, 'cardapios')).find((n) => n.endsWith('.json'))!;
    const id = JSON.parse(readFileSync(join(dados, 'cardapios', vivo), 'utf8')).id as string;
    const texto = readFileSync(join(dados, 'cardapios', vivo), 'utf8');
    writeFileSync(join(dados, 'cardapios', '0-antes.json'), texto);
    writeFileSync(join(dados, 'cardapios', 'zz-depois.json'), texto);
    const sql = gerar(dados, join(tmp, 'repetido', 'saida'));
    expect(sql).toContain('-- PROBLEMAS (não carregados): 2');
    expect(sql).toContain(`-- cardapios/${vivo}: id repetido: ${id}`);
    expect(sql).toContain(`-- cardapios/zz-depois.json: id repetido: ${id}`);
    expect(sql).not.toContain('-- cardapios/0-antes.json:');
    const lido = lerSql(sql);
    expect(lido.documentos.filter((d) => d.lixeira === 'null' && d.cardapioId === id)).toHaveLength(1);
    expect(lido.documentos).toHaveLength(3);
    expect(sql).toContain('3 linhas (2 vivas, 1 na lixeira)');
  });
});

describe.skipIf(!existsSync(REAL))('dados reais do gerador (só leitura)', () => {
  // O gerador segue em uso até a parte 4: as contagens esperadas saem da listagem da pasta na hora do teste, com os
  // mesmos filtros do script (só leitura; nada é escrito na pasta do gerador).
  const arquivos = (pasta: string) =>
    existsSync(pasta) ? readdirSync(pasta, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name) : [];
  const vivos = arquivos(join(REAL, 'cardapios')).filter((n) => n.endsWith('.json'));
  const lixeira = arquivos(join(REAL, 'cardapios', '.arquivados'))
    .filter((n) => n.endsWith('.json'))
    .filter((n) => /^[A-Za-z0-9_-]{1,120}$/.test(n.slice(0, -'.json'.length)));
  const configs = Object.keys(ESQUEMAS).filter((k) => existsSync(join(REAL, `${k}.json`)));
  const fotos = arquivos(join(REAL, 'uploads')).filter((n) => !n.startsWith('.') && /^[A-Za-z0-9_-]+(.[A-Za-z0-9_-]+)*$/.test(n));

  it('todos os cardápios, a lixeira, as configurações e as fotos da pasta saem, todos válidos', () => {
    const saida = mkdtempSync(join(tmp, 'real-'));
    const sql = gerar(REAL, saida);
    expect(sql).toContain('-- PROBLEMAS (não carregados): 0');
    const lido = lerSql(sql);
    expect(lido.documentos).toHaveLength(vivos.length + lixeira.length);
    expect(lido.documentos.filter((d) => d.lixeira !== 'null')).toHaveLength(lixeira.length);
    for (const d of lido.documentos) expect(cardapioSchema.safeParse(d.doc).success).toBe(true);
    expect(lido.configs.map((c) => c.chave).sort()).toEqual([...configs].sort());
    for (const c of lido.configs) expect(ESQUEMAS[c.chave]!.safeParse(c.doc).success).toBe(true);
    expect(lido.fotos).toHaveLength(fotos.length);
    expect(readdirSync(join(saida, 'fotos')).sort()).toEqual([...fotos].sort());
  });
});

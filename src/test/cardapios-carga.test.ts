// @vitest-environment node
// Cardápios (parte 1, Task 6): o carregador dos dados do gerador. Roda o script contra um mini `dados/` (fixture) e
// confere o SQL e a pasta de fotos que ele escreve. Nada vai para banco nenhum.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
    writeFileSync(join(dados, 'servidor.log'), 'log do gerador\n'); // *.log é ignorado pelo git: criado aqui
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
    expect(sql).not.toContain('log do gerador');
    expect(sql).not.toContain('antes-das-ilhas');
    expect(lerSql(sql).configs.map((c) => c.chave)).not.toContain('adicionais');
    expect(existsSync(join(saida, 'servidor.log'))).toBe(false);
  });
});

describe.skipIf(!existsSync(REAL))('dados reais do gerador (só leitura)', () => {
  it('4 cardápios, 3 na lixeira, 7 configurações e 5 fotos, todos válidos', () => {
    const saida = mkdtempSync(join(tmp, 'real-'));
    const lido = lerSql(gerar(REAL, saida));
    expect(lido.documentos).toHaveLength(7);
    expect(lido.documentos.filter((d) => d.lixeira !== 'null')).toHaveLength(3);
    for (const d of lido.documentos) expect(cardapioSchema.safeParse(d.doc).success).toBe(true);
    expect(lido.configs.map((c) => c.chave).sort()).toEqual([
      'adicionais', 'buffet', 'formatos', 'itens', 'paletas', 'pastas', 'servicos',
    ]);
    for (const c of lido.configs) expect(ESQUEMAS[c.chave]!.safeParse(c.doc).success).toBe(true);
    expect(lido.fotos).toHaveLength(5);
    expect(readdirSync(join(saida, 'fotos'))).toHaveLength(5);
  });
});

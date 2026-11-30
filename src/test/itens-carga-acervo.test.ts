// Cadastro de itens (27/11/2026): a carga dos materiais do Meu Buffet na biblioteca do Acervo.
// O JSON revisado vira a migração por um gerador; aqui se confere o JSON, a
// migração gravada (igual ao que o gerador produz) e o ROLLBACK. Não toca em banco.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');
const NOME = '20261127121000_cadastro_acervo_meubuffet.sql';
const carga = JSON.parse(ler('supabase/cargas/acervo-meubuffet.json')) as {
  fonte: string;
  extraido_em: string;
  itens: { nome: string; subcategoria: string; preco_compra: number | null; fator_locacao_pct: number; medidas: string | null; volume_l: number | null }[];
};
const sql = ler(`supabase/migrations/${NOME}`);
const rollback = ler(`supabase/migrations/ROLLBACK-${NOME}`);
const gerado = (flag = '--stdout') =>
  execFileSync('node', ['scripts/gerar-carga-acervo.mjs', flag], { encoding: 'utf8' }).replace(/\r\n/g, '\n');
const chave = (i: { nome: string; subcategoria: string }) => `${i.nome.trim().toLowerCase()}|${i.subcategoria}`;
const semComentarios = (t: string) => t.split('\n').filter((l) => !l.startsWith('--')).join('\n');

describe('o JSON do acervo do Meu Buffet', () => {
  it('tem 121 materiais, 7 sem preço, todos com fator 12 e sem par nome + subcategoria repetido', () => {
    expect(carga.fonte).toBe('Meu Buffet');
    expect(carga.itens).toHaveLength(121);
    expect(carga.itens.filter((i) => i.preco_compra === null)).toHaveLength(7);
    for (const i of carga.itens) {
      expect(i.nome.trim()).not.toBe('');
      expect(i.subcategoria.trim()).not.toBe('');
      expect(i.fator_locacao_pct).toBe(12);
      if (i.preco_compra !== null) expect(i.preco_compra).toBeGreaterThan(0);
      if (i.volume_l !== null) expect(i.volume_l).toBeGreaterThan(0);
    }
    const chaves = carga.itens.map(chave);
    expect(new Set(chaves).size).toBe(chaves.length);
  });

  it('traz "Bandeja redonda de inox" em duas subcategorias', () => {
    const subs = carga.itens.filter((i) => i.nome === 'Bandeja redonda de inox').map((i) => i.subcategoria);
    expect(subs).toHaveLength(2);
    expect(new Set(subs).size).toBe(2);
  });
});

describe('a migração do acervo do Meu Buffet', () => {
  it('é exatamente o que o gerador produz', () => {
    expect(gerado()).toBe(sql);
  });

  it('tem uma linha em values por material e só acrescenta pelo nome e a subcategoria', () => {
    const linhas = sql.split('\n').filter((l) => /^\('/.test(l));
    expect(linhas).toHaveLength(carga.itens.length);
    expect(sql).toContain("'Meu Buffet'");
    expect(sql).toContain('where not exists');
    expect(sql).toContain("set local lock_timeout = '5s';");
    expect(sql).toContain("to_regclass('public.cad_acervo')");
    expect(sql).toContain('Aplicar o arquivo inteiro numa transação só');
    const corpo = semComentarios(sql);
    expect(corpo).toMatch(/i\.empresa_id is null/);
    expect(corpo).toMatch(/lower\(btrim\(i\.nome\)\) = lower\(btrim\(d\.nome\)\)/);
    expect(corpo).toMatch(/i\.subcategoria = d\.subcategoria/);
    expect(corpo).not.toMatch(/\b(update|delete|drop|alter)\b/i);
  });

  it('insere só em colunas que existem em cad_acervo, deixando foto, cor, material, diâmetro e quantidade de fora', () => {
    const tabela = ler('supabase/migrations/20261127120000_cadastro_acervo.sql');
    const m = /insert into public\.cad_acervo\s*\(([^)]*)\)/.exec(semComentarios(sql));
    expect(m).not.toBeNull();
    const colunas = m![1].split(',').map((c) => c.trim());
    for (const c of colunas) expect(tabela).toMatch(new RegExp(`^\\s+${c}\\s`, 'm'));
    for (const c of ['foto_caminho', 'cor', 'material', 'diametro_cm', 'quantidade']) expect(colunas).not.toContain(c);
    expect(colunas).toEqual(expect.arrayContaining(['empresa_id', 'nome', 'subcategoria', 'preco_compra', 'fator_locacao_pct', 'medidas', 'volume_l', 'preco_base_fonte', 'preco_base_data']));
  });

  it('marca a fonte e a data só nos materiais com preço, e o fator é sempre 12', () => {
    const corpo = semComentarios(sql);
    expect(corpo).toMatch(/case when d\.preco is null then null else 'Meu Buffet' end/);
    expect(corpo).toMatch(/case when d\.preco is null then null else '2026-11-26'::date end/);
    const linhas = corpo.split('\n').filter((l) => /^\('/.test(l));
    expect(linhas.filter((l) => /', null, 12, /.test(l))).toHaveLength(7);
    expect(linhas.filter((l) => /, 12, /.test(l))).toHaveLength(121);
  });

  it('traz as conferências em comentário (121 linhas, 7 sem preço, 0 com fator diferente de 12)', () => {
    expect(sql).toMatch(/^-- select count\(\*\) from public\.cad_acervo .*-- 121$/m);
    expect(sql).toMatch(/^-- select count\(\*\) from public\.cad_acervo .*preco_compra is null.*-- 7$/m);
    expect(sql).toMatch(/^-- select count\(\*\) from public\.cad_acervo .*fator_locacao_pct <> 12.*-- 0$/m);
    expect(sql).not.toMatch(/^select count/m);
  });

  it('escapa aspas simples', () => {
    expect(sql).not.toMatch(/[^']'[^',)\s:;]*'[^',)\s:;]*'/);
  });
});

describe('o ROLLBACK do acervo do Meu Buffet', () => {
  it('é exatamente o que o gerador produz', () => {
    expect(gerado('--stdout-rollback')).toBe(rollback);
    expect(rollback).toContain('Aplicar o arquivo inteiro numa transação só');
  });

  it('apaga da biblioteca os pares nome + subcategoria da carga, com o aviso', () => {
    expect(rollback).toContain('APAGA DADO');
    expect(rollback).toContain("set local lock_timeout = '5s';");
    const corpo = semComentarios(rollback);
    expect(corpo).toContain('empresa_id is null');
    expect(corpo).toContain('lower(btrim(');
    expect(corpo).not.toContain('preco_base_fonte');
    for (const i of carga.itens) {
      expect(corpo).toContain(`('${i.nome.replace(/'/g, "''")}', '${i.subcategoria.replace(/'/g, "''")}')`);
    }
    expect(corpo.split('\n').filter((l) => /^\('/.test(l))).toHaveLength(carga.itens.length);
    expect(corpo).not.toMatch(/^select /m);
  });
});

// Cadastro de itens (24/11/2026): a carga dos suprimentos do Meu Buffet.
// O JSON revisado vira a migração por um gerador; aqui se confere o JSON, a
// migração gravada (igual ao que o gerador produz) e o ROLLBACK. Não toca em banco.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { chaveDeBusca } from '@/itens/dominio/itens';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');
const NOME = '20261124122000_cadastro_suprimentos_meubuffet.sql';
const carga = JSON.parse(ler('supabase/cargas/suprimentos-meubuffet.json')) as {
  fonte: string;
  extraido_em: string;
  itens: { nome: string; subcategoria: string; unidade: string; preco_embalagem: number | null; quantidade_embalagem: number; observacoes: string | null }[];
  fora_desta_carga: { itens: string[] };
};
const sql = ler(`supabase/migrations/${NOME}`);
const rollback = ler(`supabase/migrations/ROLLBACK-${NOME}`);
const gerado = (flag = '--stdout') =>
  execFileSync('node', ['scripts/gerar-carga-suprimentos.mjs', flag], { encoding: 'utf8' }).replace(/\r\n/g, '\n');

describe('o JSON dos suprimentos do Meu Buffet', () => {
  it('tem itens com subcategoria válida, quantidade maior que zero e sem nome repetido', () => {
    expect(carga.fonte).toBe('Meu Buffet');
    expect(carga.itens).toHaveLength(13);
    for (const i of carga.itens) {
      expect(['Descartáveis', 'Escritório', 'Higiene', 'Limpeza']).toContain(i.subcategoria);
      expect(['g', 'kg', 'ml', 'L', 'und']).toContain(i.unidade);
      expect(i.quantidade_embalagem).toBeGreaterThan(0);
      if (i.preco_embalagem !== null) expect(i.preco_embalagem).toBeGreaterThan(0);
    }
    const chaves = carga.itens.map((i) => chaveDeBusca(i.nome));
    expect(new Set(chaves).size).toBe(chaves.length);
  });
});

describe('a migração dos suprimentos', () => {
  it('é exatamente o que o gerador produz', () => {
    expect(gerado()).toBe(sql);
  });

  it('tem uma linha em values por item e só acrescenta pelo nome', () => {
    const linhas = sql.split('\n').filter((l) => /^\('/.test(l));
    expect(linhas).toHaveLength(carga.itens.length);
    expect(sql).toContain("'Meu Buffet'");
    expect(sql).toContain('where not exists');
    expect(sql).toContain("set local lock_timeout = '5s';");
    expect(sql).toContain("to_regclass('public.cad_item')");
    expect(sql).toContain("'suprimento'");
    // A conferência é comentário: não roda sozinha.
    expect(sql).toMatch(/^-- select count\(\*\) from public\.cad_item/m);
    expect(sql).not.toMatch(/^select count/m);
  });

  it('não leva os itens que ficaram de fora (só os cita no cabeçalho)', () => {
    const semComentarios = sql.split('\n').filter((l) => !l.startsWith('--')).join('\n');
    for (const nome of carga.fora_desta_carga.itens) expect(semComentarios).not.toContain(nome);
  });

  it('escapa aspas simples', () => {
    expect(sql).toContain("Quantidade deduzida do preço por unidade no Meu Buffet.");
    expect(sql).not.toMatch(/[^']'[^',)\s:;]*'[^',)\s:;]*'/); // sem aspa solta no meio de um texto
  });
});

describe('o ROLLBACK dos suprimentos', () => {
  it('é exatamente o que o gerador produz', () => {
    expect(gerado('--stdout-rollback')).toBe(rollback);
  });

  it('apaga os suprimentos da biblioteca pelos nomes da carga, mesmo com a fonte trocada, com o aviso', () => {
    expect(rollback).toContain('APAGA DADO');
    expect(rollback).toContain("set local lock_timeout = '5s';");
    expect(rollback).toContain("empresa_id is null and tipo = 'suprimento'");
    expect(rollback).toContain('lower(btrim(');
    const semComentarios = rollback.split('\n').filter((l) => !l.startsWith('--')).join('\n');
    expect(semComentarios).not.toContain('preco_base_fonte');
    for (const i of carga.itens) expect(semComentarios).toContain(`'${i.nome.replace(/'/g, "''")}'`);
    expect(semComentarios).not.toMatch(/^select /m);
  });
});

// Abas do menu (01/12/2026): o contrato da migração da tabela `menu_aba`.
// Lê o SQL como texto e confere que as regras combinadas estão lá; não toca em banco.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');
const NOME = '20261201120000_menu_abas.sql';
const sql = ler(`supabase/migrations/${NOME}`);
const rollback = ler(`supabase/migrations/ROLLBACK-${NOME}`);
const normal = (s: string) => s.replace(/\s+/g, ' ');
const semComentario = (s: string) => s.replace(/--[^\n]*/g, '');
const exec = semComentario(sql);
const tudo = normal(exec);
const trecho = (de: string, ate: string, em: string = sql) => {
  const i = em.indexOf(de);
  const f = em.indexOf(ate, i + de.length);
  expect(i, de).toBeGreaterThan(-1);
  expect(f, ate).toBeGreaterThan(i);
  return em.slice(i, f);
};
const politica = (nome: string) => normal(trecho(`create policy ${nome} on public.menu_aba`, ';', exec));

describe('a migração das abas do menu', () => {
  it('cria a tabela uma só vez, com trava de espera e o aviso de rodar numa transação só', () => {
    expect(sql).toContain('create table if not exists public.menu_aba (');
    expect(sql).toContain("set local lock_timeout = '5s';");
    expect(sql).toContain('do $pre$');
    const cabecalho = sql.slice(0, sql.indexOf('set local lock_timeout'));
    expect(normal(cabecalho)).toContain('arquivo inteiro numa transação só');
  });

  it('confere os pré-requisitos antes de criar', () => {
    const pre = trecho('do $pre$', '$pre$;');
    expect(pre).toContain('private.e_admin()');
  });

  it('a tabela tem exatamente as colunas combinadas', () => {
    const corpo = semComentario(trecho('public.menu_aba (', '\n);\n'));
    const nomes = [...corpo.matchAll(/\n {2}([a-z_]+)\s/g)].map((m) => m[1]).filter((n) => n !== 'constraint');
    expect(nomes.sort()).toEqual(['atualizado_em', 'atualizado_por', 'href', 'ligada']);
    expect(tudo).toContain('href text primary key');
    expect(tudo).toContain("check (href like '/%')");
    expect(tudo).toContain('ligada boolean not null,');
    expect(tudo).toContain('atualizado_em timestamptz not null default now()');
    expect(tudo).toContain('atualizado_por uuid default auth.uid()');
  });

  it('não grava linha nenhuma: os padrões moram no código', () => {
    expect(exec).not.toMatch(/insert\s+into/i);
  });

  it('liga a RLS: lê quem está logado, escreve só o admin (insert, update e delete)', () => {
    expect(tudo).toContain('alter table public.menu_aba enable row level security');
    expect(tudo).toContain('grant select, insert, update, delete on public.menu_aba to authenticated');
    expect(tudo).toContain('revoke all on public.menu_aba from anon');
    expect(politica('menu_aba_leitura')).toContain('for select to authenticated using (true)');
    const ins = politica('menu_aba_insert');
    expect(ins).toContain('for insert to authenticated');
    expect(ins).toContain('with check (private.e_admin())');
    const upd = politica('menu_aba_update');
    expect(upd).toContain('for update to authenticated');
    expect(upd).toContain('using (private.e_admin())');
    expect(upd).toContain('with check (private.e_admin())');
    const del = politica('menu_aba_delete');
    expect(del).toContain('for delete to authenticated');
    expect(del).toContain('using (private.e_admin())');
  });

  it('admin é private.e_admin(), nunca "sem empresa"', () => {
    expect(exec).not.toMatch(/empresa/i);
  });

  it('o gatilho de insert e update acerta atualizado_em e atualizado_por', () => {
    const fn = normal(trecho('create or replace function private.menu_aba_toca()', '$$;', exec) + '$$;');
    expect(fn).toContain('new.atualizado_em := now()');
    expect(fn).toContain('new.atualizado_por := auth.uid()');
    expect(tudo).toContain('before insert or update on public.menu_aba for each row execute function private.menu_aba_toca()');
    expect(tudo).toContain('revoke execute on function private.menu_aba_toca() from public, anon, authenticated');
  });

  it('avisa o PostgREST', () => {
    expect(tudo).toContain("notify pgrst, 'reload schema'");
  });
});

describe('o ROLLBACK das abas do menu', () => {
  it('derruba a tabela e a função, avisando que apaga as escolhas do admin', () => {
    const r = normal(semComentario(rollback));
    expect(rollback).toContain('APAGA DADO');
    expect(r).toContain("set local lock_timeout = '5s';");
    expect(r).toContain('drop table if exists public.menu_aba');
    expect(r).toContain('drop function if exists private.menu_aba_toca()');
    expect(r).toContain("notify pgrst, 'reload schema'");
  });
});

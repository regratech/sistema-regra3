// Acervo de materiais (27/11/2026): o contrato da migração da tabela do acervo e do espaço das fotos.
// Lê o SQL como texto e confere que as regras combinadas estão lá; não toca em banco.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');
const NOME = '20261127120000_cadastro_acervo.sql';
const sql = ler(`supabase/migrations/${NOME}`);
const rollback = ler(`supabase/migrations/ROLLBACK-${NOME}`);
const normal = (s: string) => s.replace(/\s+/g, ' ');
// O SQL que roda, sem os comentários (as conferências à mão ficam de fora).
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
// Uma política de storage.objects inteira, do create ao ';'.
const politica = (nome: string) => normal(trecho(`create policy ${nome} on storage.objects`, ';', exec));

describe('a migração do acervo', () => {
  it('cria a tabela uma só vez, com trava de espera e o aviso de rodar numa transação só', () => {
    expect(sql).toContain('create table if not exists public.cad_acervo (');
    expect(sql).toContain("set local lock_timeout = '5s';");
    expect(sql).toContain('do $pre$');
    const cabecalho = sql.slice(0, sql.indexOf('set local lock_timeout'));
    expect(normal(cabecalho)).toContain('arquivo inteiro numa transação só');
  });

  it('confere os pré-requisitos antes de criar', () => {
    const pre = trecho('do $pre$', '$pre$;');
    for (const p of [
      'private.empresa_produtos()', 'private.pode_editar_crm()', 'private.e_admin()',
      'public.crm_touch()', 'calendario.tem_funcionalidade(text)', 'storage.foldername(text)',
      "to_regclass('storage.buckets')", "to_regclass('storage.objects')",
    ]) expect(pre, p).toContain(p);
  });

  it('cad_acervo tem exatamente as colunas do tipo ItemDeAcervo', () => {
    const colunas = [
      'id', 'empresa_id', 'nome', 'subcategoria', 'preco_compra', 'fator_locacao_pct', 'cor', 'material', 'medidas',
      'diametro_cm', 'volume_l', 'quantidade', 'foto_caminho', 'preco_base_fonte', 'preco_base_data', 'observacoes',
      'ativo', 'versao', 'origem_id', 'origem_versao', 'criado_em', 'atualizado_em',
    ];
    const corpo = semComentario(trecho('public.cad_acervo (', '\n);\n'));
    for (const c of colunas) expect(corpo, c).toMatch(new RegExp(`\\n  ${c}\\s`));
    // nenhuma coluna a mais (as linhas de constraint não contam)
    const nomes = [...corpo.matchAll(/\n {2}([a-z_]+)\s/g)].map((m) => m[1]).filter((n) => n !== 'constraint');
    expect(nomes.sort()).toEqual([...colunas].sort());
    expect(tudo).toContain('empresa_id uuid references public.empresa(id) on delete restrict');
    expect(tudo).toContain('nome text not null');
    expect(tudo).toContain('subcategoria text not null');
    expect(tudo).toContain('preco_compra numeric,');
    expect(tudo).toContain('fator_locacao_pct numeric not null');
    expect(tudo).toContain('ativo boolean not null default true');
    expect(tudo).toContain('versao integer not null default 1');
    expect(tudo).toContain('origem_id uuid references public.cad_acervo(id) on delete set null');
    expect(tudo).toContain('preco_base_data date');
  });

  it('as regras de valor ficam no banco', () => {
    for (const c of [
      "btrim(nome) <> ''",
      "btrim(subcategoria) <> ''",
      'preco_compra is null or preco_compra > 0',
      'fator_locacao_pct > 0',
      'diametro_cm is null or diametro_cm > 0',
      'volume_l is null or volume_l > 0',
      'quantidade is null or quantidade >= 0',
    ]) expect(tudo, c).toContain(c);
  });

  it('a lista tem índice por empresa, subcategoria e nome, e as cópias por origem', () => {
    expect(tudo).toContain('on public.cad_acervo (empresa_id, subcategoria, nome)');
    expect(tudo).toContain('on public.cad_acervo (origem_id) where origem_id is not null');
  });

  it('o material não muda de dono, nem pelo admin', () => {
    const fn = normal(trecho('function private.cad_acervo_dono_confere()', 'create trigger'));
    expect(fn).toContain('new.empresa_id is distinct from old.empresa_id');
    expect(fn).toContain("'O material não muda de dono.'");
    expect(sql).toMatch(/create trigger trg_cad_acervo_dono_confere before update on public\.cad_acervo\s+for each row/);
    expect(tudo).toContain('revoke execute on function private.cad_acervo_dono_confere() from public, anon, authenticated');
  });

  it('o gatilho de versão sobe só na biblioteca e só em campo copiável', () => {
    expect(sql).toContain('create or replace function private.cad_acervo_versao()');
    const fn = normal(trecho('function private.cad_acervo_versao()', 'create trigger trg_cad_acervo_versao'));
    expect(fn).toContain('new.empresa_id is null');
    expect(fn).toContain('new.versao := old.versao + 1');
    for (const c of [
      'nome', 'subcategoria', 'preco_compra', 'fator_locacao_pct', 'cor', 'material', 'medidas', 'diametro_cm',
      'volume_l', 'quantidade', 'foto_caminho', 'preco_base_fonte', 'preco_base_data',
    ]) expect(fn, c).toContain(`new.${c} is distinct from old.${c}`);
    for (const c of ['ativo', 'observacoes', 'atualizado_em', 'criado_em', 'versao', 'id', 'origem_id', 'origem_versao']) {
      expect(fn, c).not.toContain(`new.${c} is distinct`);
    }
    expect(tudo).toContain('revoke execute on function private.cad_acervo_versao() from public, anon, authenticated');
    expect(sql).toMatch(/create trigger trg_cad_acervo_versao before update on public\.cad_acervo\s/);
    expect(sql).toContain('trg_cad_acervo_touch before update on public.cad_acervo');
    expect(sql).toContain('execute function public.crm_touch()');
  });

  it('cad_acervo: lê a biblioteca e o próprio buffet; escreve só no próprio; admin edita tudo', () => {
    expect(sql).toContain('create policy cad_leitura on public.cad_acervo for select to authenticated');
    expect(sql).toContain('create policy cad_escrita on public.cad_acervo for all to authenticated');
    expect(sql).toContain('create policy cad_admin on public.cad_acervo for all to authenticated');
    const politicas = normal(trecho('create policy cad_leitura on public.cad_acervo for', 'on storage.objects', exec));
    expect(politicas).toContain("(empresa_id is null and calendario.tem_funcionalidade('produtos')) or empresa_id = private.empresa_produtos()");
    expect(politicas).toContain('using (empresa_id = private.empresa_produtos() and private.pode_editar_crm())');
    expect(politicas).toContain('with check (empresa_id = private.empresa_produtos() and private.pode_editar_crm())');
    expect(politicas).toContain('using (private.e_admin()) with check (private.e_admin())');
  });

  it('liga a RLS e fecha o acesso anônimo', () => {
    expect(sql).toContain('alter table public.cad_acervo enable row level security;');
    expect(tudo).toContain('revoke all on public.cad_acervo from anon');
    expect(tudo).toContain('grant select, insert, update, delete on public.cad_acervo to authenticated');
  });

  it('o bucket acervo-fotos é privado, de 5 MB, só jpg, png e webp', () => {
    const bucket = normal(trecho('insert into storage.buckets', ';', exec));
    expect(bucket).toContain("values ('acervo-fotos', 'acervo-fotos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])");
    // rodar de novo não deixa o bucket público nem com outro limite
    expect(bucket).toContain('on conflict (id) do update');
    expect(bucket).toContain('set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types');
  });

  it('a leitura das fotos: a pasta do buffet, a da biblioteca com a funcionalidade, e o admin tudo', () => {
    const p = politica('acervo_fotos_leitura');
    expect(p).toContain('for select to authenticated');
    expect(p).toContain("bucket_id = 'acervo-fotos'");
    expect(p).toContain('(storage.foldername(name))[1] = private.empresa_produtos()::text');
    expect(p).toContain("((storage.foldername(name))[1] = 'regra3' and calendario.tem_funcionalidade('produtos'))");
    expect(p).toContain('or private.e_admin()');
  });

  it('a escrita das fotos: só na pasta do próprio buffet com permissão de editar; a biblioteca só pelo admin', () => {
    for (const [nome, cmd] of [
      ['acervo_fotos_insert', 'for insert to authenticated with check ('],
      ['acervo_fotos_update', 'for update to authenticated using ('],
      ['acervo_fotos_delete', 'for delete to authenticated using ('],
    ] as const) {
      const p = politica(nome);
      expect(p, nome).toContain(cmd);
      expect(p, nome).toContain("bucket_id = 'acervo-fotos'");
      expect(p, nome).toContain(
        '(((storage.foldername(name))[1] = private.empresa_produtos()::text and private.pode_editar_crm()) or private.e_admin())',
      );
      // a pasta da biblioteca não abre para o buffet escrever
      expect(p, nome).not.toContain("'regra3'");
      expect(p, nome).not.toContain('tem_funcionalidade');
    }
  });

  it('avisa o PostgREST e não mexe em nenhuma tabela existente', () => {
    expect(sql).toContain("notify pgrst, 'reload schema';");
    expect(exec).not.toMatch(/\balter\s+table\s+public\.(?!cad_acervo\b)/i);
    expect(exec).not.toMatch(/\b(update|delete\s+from|truncate)\s+public\./i);
    expect(exec).not.toMatch(/^\s*drop table/im);
    expect(exec).not.toMatch(/drop column/i);
  });

  it('fecha com a conferência para rodar à mão', () => {
    expect(sql).toContain('-- Conferência (rodar à mão):');
    expect(sql).toContain('pg_policies');
    expect(sql).toContain('storage.buckets');
  });
});

describe('o ROLLBACK do acervo', () => {
  const execR = semComentario(rollback);
  const tudoR = normal(execR);

  it('avisa que apaga dado e que as fotos saem antes do bucket', () => {
    expect(rollback).toContain('APAGA DADO');
    expect(rollback).toContain("set local lock_timeout = '5s';");
    expect(rollback).toContain('select * from public.cad_acervo;');
  });

  it('tira as políticas do Storage e o bucket só se estiver vazio, com aviso', () => {
    for (const p of ['acervo_fotos_leitura', 'acervo_fotos_insert', 'acervo_fotos_update', 'acervo_fotos_delete']) {
      expect(tudoR, p).toContain(`drop policy if exists ${p} on storage.objects;`);
    }
    // protegido: o Storage novo recusa delete direto e isso não pode derrubar a transação inteira
    expect(tudoR).toContain(
      "do $bucket$ begin delete from storage.buckets where id = 'acervo-fotos' and not exists (select 1 from storage.objects where bucket_id = 'acervo-fotos'); exception when others then raise warning 'Não deu para apagar o bucket acervo-fotos (%): remova o bucket pelo painel do Storage.', sqlerrm; end $bucket$;",
    );
    expect(tudoR).toContain('raise notice');
    // nunca apaga as fotos por SQL
    expect(execR).not.toMatch(/delete\s+from\s+storage\.objects/i);
  });

  it('derruba a tabela e as funções dos gatilhos e avisa o PostgREST', () => {
    expect(tudoR).toContain('drop table if exists public.cad_acervo;');
    expect(tudoR).toContain('drop function if exists private.cad_acervo_versao();');
    expect(tudoR).toContain('drop function if exists private.cad_acervo_dono_confere();');
    expect(rollback).toContain("notify pgrst, 'reload schema';");
  });

  it('não encosta em outras tabelas', () => {
    expect(execR).not.toMatch(/drop table[^\n]*(prod_|prec_|dim_|cad_item|cad_ficha|cardapio_)/i);
    expect(execR).not.toMatch(/\b(update|delete\s+from|truncate)\s+public\./i);
  });
});

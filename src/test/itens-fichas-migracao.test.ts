// Fichas técnicas e preparos (26/11/2026): o contrato da migração das tabelas das fichas.
// Lê o SQL como texto e confere que as regras combinadas estão lá; não toca em banco.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');
const NOME = '20261126120000_cadastro_fichas.sql';
const sql = ler(`supabase/migrations/${NOME}`);
const rollback = ler(`supabase/migrations/ROLLBACK-${NOME}`);
const normal = (s: string) => s.replace(/\s+/g, ' ');
const tudo = normal(sql);
const trecho = (de: string, ate: string, em: string = sql) => {
  const i = em.indexOf(de);
  const f = em.indexOf(ate, i + de.length);
  expect(i, de).toBeGreaterThan(-1);
  expect(f, ate).toBeGreaterThan(i);
  return em.slice(i, f);
};

describe('a migração das fichas', () => {
  it('cria as duas tabelas, uma só vez e sem refazer', () => {
    expect(sql).toContain('create table if not exists public.cad_ficha (');
    expect(sql).toContain('create table if not exists public.cad_ficha_componente (');
    expect(sql).toContain("set local lock_timeout = '5s';");
    expect(sql).toContain('do $pre$');
  });

  it('confere os pré-requisitos antes de criar', () => {
    const pre = trecho('do $pre$', '$pre$;');
    for (const p of [
      'private.empresa_produtos()', 'private.pode_editar_crm()', 'private.e_admin()',
      'public.crm_touch()', 'calendario.tem_funcionalidade(text)', 'public.cad_item', 'public.prod_receita',
    ]) expect(pre, p).toContain(p);
  });

  it('cad_ficha tem as colunas do tipo FichaTecnica, mais o elo com a receita antiga', () => {
    const colunas = [
      'id', 'empresa_id', 'tipo', 'nome', 'categoria', 'descricao', 'rendimento_quantidade', 'rendimento_unidade',
      'porcao_quantidade', 'fator_correcao', 'passos', 'observacoes', 'estimada', 'ativo', 'custo_informado',
      'versao', 'origem_id', 'origem_versao', 'criado_em', 'atualizado_em', 'legado_receita_id',
    ];
    const corpo = trecho('public.cad_ficha (', 'public.cad_ficha_componente (');
    for (const c of colunas) expect(corpo, c).toMatch(new RegExp(`\\n  ${c}\\s`));
    expect(tudo).toContain('empresa_id uuid references public.empresa(id) on delete restrict');
    expect(tudo).toContain("passos text[] not null default '{}'");
    expect(tudo).toContain('fator_correcao numeric not null default 1');
    expect(tudo).toContain('versao integer not null default 1');
    expect(tudo).toContain('origem_id uuid references public.cad_ficha(id) on delete set null');
    expect(tudo).toContain('legado_receita_id uuid unique references public.prod_receita(id) on delete set null');
  });

  it('as regras de valor da ficha ficam no banco', () => {
    for (const c of [
      "tipo in ('prato', 'preparo')",
      'rendimento_quantidade > 0',
      "rendimento_unidade in ('g', 'kg', 'ml', 'L', 'und')",
      'porcao_quantidade is null or porcao_quantidade > 0',
      'fator_correcao > 0',
      "btrim(nome) <> ''",
      "btrim(categoria) <> ''",
    ]) expect(tudo, c).toContain(c);
    expect(tudo).toContain('constraint cad_ficha_legado_so_na_biblioteca check (legado_receita_id is null or empresa_id is null)');
  });

  it('cad_ficha_componente aponta para um item OU para um preparo, nunca para a própria ficha', () => {
    const corpo = trecho('public.cad_ficha_componente (', ');\n');
    for (const c of ['id', 'ficha_id', 'ordem', 'item_id', 'preparo_id', 'quantidade', 'unidade']) {
      expect(corpo, c).toMatch(new RegExp(`\\n  ${c}\\s`));
    }
    expect(tudo).toContain('ficha_id uuid not null references public.cad_ficha(id) on delete cascade');
    expect(tudo).toContain('ordem integer not null default 0');
    expect(tudo).toContain('item_id uuid references public.cad_item(id) on delete restrict');
    expect(tudo).toContain('preparo_id uuid references public.cad_ficha(id) on delete restrict');
    expect(tudo).toContain('quantidade numeric not null');
    expect(tudo).toContain('unidade text not null');
    const c = normal(corpo);
    expect(c).toContain('quantidade > 0');
    expect(c).toContain("unidade in ('g', 'kg', 'ml', 'L', 'und')");
    expect(c).toContain('(item_id is null) <> (preparo_id is null)');
    expect(c).toContain('preparo_id is null or preparo_id <> ficha_id');
  });

  it('as listas e os usos têm índice', () => {
    expect(tudo).toContain('on public.cad_ficha (empresa_id, tipo, nome)');
    expect(tudo).toContain('on public.cad_ficha_componente (ficha_id, ordem)');
    expect(tudo).toContain('on public.cad_ficha_componente (item_id)');
    expect(tudo).toContain('on public.cad_ficha_componente (preparo_id)');
  });

  it('o componente que aponta para uma ficha precisa ser um preparo', () => {
    const fn = normal(trecho('function private.cad_ficha_componente_confere()', 'create trigger'));
    expect(fn).toContain("'O componente precisa ser um preparo.'");
    expect(fn).toContain("tipo = 'preparo'");
    expect(sql).toMatch(/create trigger trg_cad_ficha_componente_confere before insert or update on public\.cad_ficha_componente/);
  });

  it('um preparo em uso não vira prato', () => {
    const fn = normal(trecho('function private.cad_ficha_tipo_confere()', 'create trigger'));
    expect(fn).toContain("old.tipo = 'preparo'");
    expect(fn).toContain('c.preparo_id = old.id');
    expect(sql).toMatch(/create trigger trg_cad_ficha_tipo_confere before update of tipo on public\.cad_ficha/);
  });

  it('a ficha não muda de dono, nem pelo admin', () => {
    const fn = normal(trecho('function private.cad_ficha_dono_confere()', 'create trigger'));
    expect(fn).toContain('new.empresa_id is distinct from old.empresa_id');
    expect(fn).toContain("'A ficha não muda de dono.'");
    expect(sql).toMatch(/create trigger trg_cad_ficha_dono_confere before update on public\.cad_ficha\s+for each row/);
  });

  it('o gatilho de versão da ficha sobe só na biblioteca e só em campo copiável', () => {
    expect(sql).toContain('create or replace function private.cad_ficha_versao()');
    const fn = normal(trecho('function private.cad_ficha_versao()', 'create trigger trg_cad_ficha_versao'));
    expect(fn).toContain('new.empresa_id is null');
    expect(fn).toContain('new.versao := old.versao + 1');
    for (const c of [
      'tipo', 'nome', 'categoria', 'descricao', 'rendimento_quantidade', 'rendimento_unidade', 'porcao_quantidade',
      'fator_correcao', 'passos', 'estimada', 'custo_informado',
    ]) expect(fn, c).toContain(`new.${c} is distinct from old.${c}`);
    for (const c of [
      'ativo', 'observacoes', 'atualizado_em', 'criado_em', 'versao', 'id', 'origem_id', 'origem_versao', 'legado_receita_id',
    ]) expect(fn, c).not.toContain(`new.${c} is distinct`);
    expect(sql).toMatch(/create trigger trg_cad_ficha_versao before update on public\.cad_ficha\s/);
    expect(sql).toContain('trg_cad_ficha_touch before update on public.cad_ficha');
    expect(sql).toContain('execute function public.crm_touch()');
  });

  it('mexer nos componentes de uma ficha da biblioteca sobe a versão dela', () => {
    const fn = normal(trecho('function private.cad_ficha_componente_versao()', 'create trigger'));
    expect(fn).toContain('versao = versao + 1');
    expect(fn).toContain('empresa_id is null');
    expect(fn).toContain('old.ficha_id');
    expect(fn).toContain('new.ficha_id');
    expect(sql).toMatch(
      /create trigger trg_cad_ficha_componente_versao after insert or update or delete on public\.cad_ficha_componente\s+for each row/,
    );
  });

  it('cad_ficha: lê a biblioteca e o próprio buffet; escreve só no próprio; admin edita tudo', () => {
    expect(sql).toContain('create policy cad_leitura on public.cad_ficha for select to authenticated');
    expect(sql).toContain('create policy cad_escrita on public.cad_ficha for all to authenticated');
    expect(sql).toContain('create policy cad_admin on public.cad_ficha for all to authenticated');
    const politicas = normal(trecho('create policy cad_leitura on public.cad_ficha for', 'on public.cad_ficha_componente'));
    expect(politicas).toContain("(empresa_id is null and calendario.tem_funcionalidade('produtos')) or empresa_id = private.empresa_produtos()");
    expect(politicas).toContain('using (empresa_id = private.empresa_produtos() and private.pode_editar_crm())');
    expect(politicas).toContain('with check (empresa_id = private.empresa_produtos() and private.pode_editar_crm())');
    expect(politicas).toContain('using (private.e_admin()) with check (private.e_admin())');
  });

  it('cad_ficha_componente: segue o recorte da ficha, com item e preparo da mesma empresa', () => {
    expect(sql).toContain('create policy cad_leitura on public.cad_ficha_componente for select to authenticated');
    expect(sql).toContain('create policy cad_escrita on public.cad_ficha_componente for all to authenticated');
    expect(sql).toContain('create policy cad_admin on public.cad_ficha_componente for all to authenticated');
    const politicas = normal(sql.slice(sql.indexOf('create policy cad_leitura on public.cad_ficha_componente')));
    expect(politicas).toContain('exists (select 1 from public.cad_ficha f where f.id = ficha_id');
    // buffet: a ficha, o item e o preparo são do próprio buffet
    expect(politicas).toContain('f.id = ficha_id and f.empresa_id = private.empresa_produtos()');
    expect(politicas).toContain('item_id is null or exists (select 1 from public.cad_item i where i.id = item_id and i.empresa_id = private.empresa_produtos())');
    expect(politicas).toContain('preparo_id is null or exists (select 1 from public.cad_ficha p where p.id = preparo_id and p.empresa_id = private.empresa_produtos())');
    // admin: biblioteca com biblioteca, buffet com buffet
    expect(politicas).toContain('i.empresa_id is not distinct from f.empresa_id');
    expect(politicas).toContain('p.empresa_id is not distinct from f.empresa_id');
  });

  it('liga a RLS e fecha o acesso anônimo', () => {
    expect(sql).toContain('alter table public.cad_ficha enable row level security;');
    expect(sql).toContain('alter table public.cad_ficha_componente enable row level security;');
    expect(tudo).toContain('revoke all on public.cad_ficha, public.cad_ficha_componente from anon');
    expect(tudo).toContain('grant select, insert, update, delete on public.cad_ficha, public.cad_ficha_componente to authenticated');
  });

  it('cad_salvar_ficha grava a ficha e os componentes de uma vez, com a permissão de quem chama', () => {
    expect(sql).toContain('create or replace function public.cad_salvar_ficha(p_ficha jsonb, p_componentes jsonb)');
    const corpo = trecho('function public.cad_salvar_ficha(p_ficha jsonb, p_componentes jsonb)', '$$;');
    const fn = normal(corpo);
    expect(fn).toContain('returns uuid');
    expect(fn).toContain('language plpgsql security invoker');
    expect(fn).toContain("set search_path to 'public'");
    expect(fn).toContain("jsonb_typeof(p_componentes) <> 'array'");
    expect(fn).toContain("jsonb_typeof(p_ficha) <> 'object'");
    expect(fn).toContain("'Inclua pelo menos um item ou preparo.'");
    expect(fn).toContain('insert into public.cad_ficha (');
    expect(fn).toContain('update public.cad_ficha set');
    expect(fn).toContain('delete from public.cad_ficha_componente where ficha_id = v_id');
    expect(fn).toContain('insert into public.cad_ficha_componente (');
    expect(fn).toContain('jsonb_array_elements(p_componentes) with ordinality');
    // a empresa não muda na edição e o que é do banco não vem de fora
    const update = normal(trecho('update public.cad_ficha set', 'where id = v_id', corpo));
    for (const c of ['empresa_id', 'versao', 'origem_id', 'origem_versao', 'legado_receita_id', 'custo_informado']) {
      expect(update, c).not.toMatch(new RegExp(`\\b${c}\\s*=`));
    }
    expect(tudo).toContain('revoke execute on function public.cad_salvar_ficha(jsonb, jsonb) from public, anon');
    expect(tudo).toContain('grant execute on function public.cad_salvar_ficha(jsonb, jsonb) to authenticated');
  });

  it('cad_salvar_ficha não regrava as linhas que vieram iguais (a versão não sobe à toa)', () => {
    const corpo = trecho('function public.cad_salvar_ficha(p_ficha jsonb, p_componentes jsonb)', '$$;');
    const fn = normal(corpo);
    expect(fn).toContain('v_regravar boolean := true');
    // mesma quantidade de linhas e nenhuma recebida fora das gravadas, comparando (ordem, item, preparo, quantidade, unidade)
    expect(fn).toContain('(select count(*) from public.cad_ficha_componente c where c.ficha_id = v_id) = jsonb_array_length(p_componentes)');
    expect(fn).toContain('except select c.ordem, c.item_id, c.preparo_id, c.quantidade, c.unidade from public.cad_ficha_componente c where c.ficha_id = v_id');
    expect(fn).toContain('v_regravar := false');
    // o apagar e o regravar só acontecem quando a lista mudou (ou a ficha é nova)
    const apaga = fn.indexOf('v_regravar := false; else delete from public.cad_ficha_componente where ficha_id = v_id');
    expect(apaga).toBeGreaterThan(-1);
    expect(fn).toMatch(/if v_regravar then insert into public\.cad_ficha_componente \(/);
    // na edição a gravação é inteira
    expect(sql).toMatch(/-- Na edição a gravação é inteira/);
  });

  it('só acrescenta: não mexe nas tabelas antigas nem no cadastro de itens', () => {
    expect(sql).not.toMatch(/alter table public\.prod_/i);
    expect(sql).not.toMatch(/alter table public\.cad_item/i);
    expect(sql).not.toMatch(/^\s*drop table/im);
    expect(sql).not.toMatch(/drop column/i);
  });

  it('fecha com a conferência para rodar à mão', () => {
    expect(sql).toContain('-- Conferência (rodar à mão):');
    expect(sql).toContain('pg_policies');
  });
});

describe('o ROLLBACK das fichas', () => {
  it('avisa que apaga dado e derruba a função, o filho antes do pai e os gatilhos', () => {
    expect(rollback).toContain('APAGA DADO');
    expect(rollback).toContain("set local lock_timeout = '5s';");
    expect(rollback).toContain('drop function if exists public.cad_salvar_ficha(jsonb, jsonb)');
    const filho = rollback.indexOf('drop table if exists public.cad_ficha_componente;');
    const pai = rollback.indexOf('drop table if exists public.cad_ficha;');
    expect(filho).toBeGreaterThan(-1);
    expect(pai).toBeGreaterThan(filho);
    for (const f of [
      'private.cad_ficha_versao()', 'private.cad_ficha_tipo_confere()', 'private.cad_ficha_dono_confere()',
      'private.cad_ficha_componente_confere()', 'private.cad_ficha_componente_versao()',
    ]) expect(rollback, f).toContain(`drop function if exists ${f}`);
  });

  it('não encosta nas tabelas antigas nem no cadastro de itens', () => {
    expect(rollback).not.toMatch(/drop table[^\n]*prod_/i);
    expect(rollback).not.toMatch(/drop table[^\n]*cad_item/i);
  });
});

// A carga das 342 receitas da base (prod_receita / prod_receita_item) nas fichas novas.
const NOME_BASE = '20261126121000_cadastro_fichas_base_regra3.sql';
const sqlBase = ler(`supabase/migrations/${NOME_BASE}`);
const rollbackBase = ler(`supabase/migrations/ROLLBACK-${NOME_BASE}`);
// O SQL que roda, sem os comentários (as conferências à mão ficam de fora).
const semComentario = (s: string) => s.replace(/--[^\n]*/g, '');
const execBase = semComentario(sqlBase);
const tudoBase = normal(execBase);

describe('as receitas da base', () => {
  it('confere os pré-requisitos e trava o tempo de espera', () => {
    expect(sqlBase).toContain("set local lock_timeout = '5s';");
    const pre = trecho('do $pre$', '$pre$;', sqlBase);
    for (const p of ['public.cad_ficha', 'public.cad_ficha_componente', 'public.cad_item']) {
      expect(pre, p).toContain(`to_regclass('${p}')`);
    }
  });

  it('copia as receitas da base com o mesmo id, sem sobrescrever a que já existe', () => {
    const ins = normal(trecho('insert into public.cad_ficha (', 'on conflict (id) do nothing', execBase));
    expect(tudoBase).toContain('on conflict (id) do nothing;');
    expect(ins).toContain('from public.prod_receita r');
    expect(ins).toContain('r.empresa_id is null');
    // o mesmo id e o elo com a receita antiga
    expect(ins).toMatch(/select r\.id, null, 'prato'/);
    expect(ins).toContain('legado_receita_id');
    // criado_em fica no padrão (now()): os componentes da mesma transação não sobem a versão
    expect(ins).not.toContain('criado_em');
    expect(ins).not.toContain('atualizado_em');
    expect(ins).not.toMatch(/\bversao\b/);
  });

  it('cada campo da receita vai para o seu lugar na ficha', () => {
    const ins = normal(trecho('insert into public.cad_ficha (', 'on conflict (id) do nothing', execBase));
    for (const c of [
      'r.nome', 'r.categoria', 'r.observacoes', 'r.ativo', 'r.rendimento', 'r.porcao', 'r.fator_correcao', 'r.ficha_estimada',
    ]) expect(ins, c).toContain(c);
    expect(ins).toContain("case r.medida when 'g' then 'g' when 'ml' then 'ml' else 'und' end");
    expect(ins).toContain("'{}'::text[]");
    expect(ins).toContain('case when r.custo_medio > 0 then r.custo_medio end');
  });

  it('as linhas entram só nas fichas da carga que ainda não têm componente', () => {
    const ins = normal(trecho('insert into public.cad_ficha_componente (', ';', execBase));
    expect(ins).toContain('from public.prod_receita_item i');
    expect(ins).toContain('join public.cad_ficha f on f.id = i.receita_id');
    expect(ins).toContain('f.legado_receita_id = i.receita_id');
    expect(ins).toContain('f.empresa_id is null');
    expect(ins).toMatch(/join public\.cad_item ci on ci\.legado_produto_id = i\.produto_id/);
    expect(ins).toContain('ci.empresa_id is null');
    expect(ins).toContain('where not exists (select 1 from public.cad_ficha_componente c where c.ficha_id = f.id)');
    // a ordem 1..n da tela, sem empate
    expect(ins).toContain('row_number() over (partition by i.receita_id order by i.ordem, i.produto_id)');
    // a unidade é a medida do produto antigo
    expect(ins).toContain("case p.medida when 'g' then 'g' when 'ml' then 'ml' else 'und' end");
    expect(ins).toContain('i.quantidade');
    expect(ins).not.toContain('preparo_id');
  });

  it('só acrescenta: nada de update ou delete no cadastro, nada muda nas tabelas antigas', () => {
    expect(execBase).not.toMatch(/\bupdate\s+public\.cad_/i);
    expect(execBase).not.toMatch(/\bdelete\s+from\s+public\.cad_/i);
    expect(execBase).not.toMatch(/\b(insert\s+into|update|delete\s+from|alter\s+table|drop\s+table|truncate)\s+public\.prod_/i);
    expect(execBase).not.toMatch(/\btruncate\b/i);
    expect(execBase).not.toMatch(/\bdrop\b/i);
    expect(execBase).not.toMatch(/\balter\b/i);
  });

  it('fecha com as conferências à mão, inclusive o custo antigo e o novo de cada ficha', () => {
    expect(sqlBase).toContain('-- Conferência (rodar à mão):');
    expect(sqlBase).toMatch(/-- select count\(\*\) from public\.cad_ficha where legado_receita_id is not null;\s+-- 342/);
    expect(sqlBase).toMatch(/where f\.legado_receita_id is not null;\s+-- 1757/);
    expect(sqlBase).toContain('item_id is null and preparo_id is null');
    // o custo antigo usa o último preço da base; o novo, o preço da embalagem do item
    expect(sqlBase).toContain('preco_base');
    expect(sqlBase).toContain('ci.preco_embalagem / ci.quantidade_embalagem');
    expect(sqlBase).toContain('coalesce(ci.fc, 1)');
    expect(sqlBase).toContain('> 0.01');
  });
});

describe('o ROLLBACK das receitas da base', () => {
  it('apaga só as fichas da carga (os componentes vão em cascata) e avisa que apaga dado', () => {
    expect(rollbackBase).toContain('APAGA DADO');
    expect(rollbackBase).toContain("set local lock_timeout = '5s';");
    const exec = normal(semComentario(rollbackBase));
    expect(exec).toContain('delete from public.cad_ficha where legado_receita_id is not null and empresa_id is null;');
    expect(exec).not.toMatch(/delete from public\.cad_ficha_componente/);
    expect(exec).not.toMatch(/public\.(prod_|cad_item)/);
    expect(exec).not.toMatch(/\bdrop\b/i);
  });
});

// Cadastro de itens (24/11/2026): o contrato da migração das tabelas novas.
// Lê o SQL como texto e confere que as regras combinadas estão lá; não toca em banco.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');
const NOME = '20261124120000_cadastro_itens.sql';
const sql = ler(`supabase/migrations/${NOME}`);
const rollback = ler(`supabase/migrations/ROLLBACK-${NOME}`);
const normal = (s: string) => s.replace(/\s+/g, ' ');
const tudo = normal(sql);

describe('a migração dos itens', () => {
  it('cria as duas tabelas, uma só vez e sem refazer', () => {
    expect(sql).toContain('create table if not exists public.cad_item (');
    expect(sql).toContain('create table if not exists public.cad_item_fornecedor (');
    expect(sql).toContain("set local lock_timeout = '5s';");
    expect(sql).toContain('do $pre$');
  });

  it('confere os pré-requisitos antes de criar', () => {
    for (const p of [
      'private.empresa_produtos()', 'private.pode_editar_crm()', 'private.e_admin()',
      'public.crm_touch()', 'public.prod_produto', 'public.dim_fornecedor',
    ]) expect(sql, p).toContain(p);
  });

  it('cad_item tem as colunas do tipo ItemComprado, mais o elo com o produto antigo', () => {
    const colunas = [
      'id', 'empresa_id', 'tipo', 'codigo', 'nome', 'categoria', 'subcategoria', 'unidade', 'fc',
      'tipo_embalagem', 'preco_embalagem', 'quantidade_embalagem', 'preco_base_fonte', 'preco_base_data',
      'marca', 'codigo_barras', 'observacoes', 'ativo', 'versao', 'origem_id', 'origem_versao',
      'criado_em', 'atualizado_em', 'legado_produto_id',
    ];
    const corpo = sql.slice(sql.indexOf('public.cad_item ('), sql.indexOf('public.cad_item_fornecedor ('));
    for (const c of colunas) expect(corpo, c).toMatch(new RegExp(`\\n  ${c}\\s`));
    expect(tudo).toContain('empresa_id uuid references public.empresa(id) on delete restrict');
    expect(tudo).toContain('versao integer not null default 1');
    expect(tudo).toContain('origem_id uuid references public.cad_item(id) on delete set null');
    expect(tudo).toContain('legado_produto_id uuid unique references public.prod_produto(id) on delete set null');
  });

  it('as regras de valor ficam no banco', () => {
    for (const c of [
      "tipo in ('alimento', 'bebida', 'suprimento')",
      "unidade in ('g', 'kg', 'ml', 'L', 'und')",
      'quantidade_embalagem > 0',
      'preco_embalagem is null or preco_embalagem > 0',
      'fc is null or fc > 0',
      "tipo <> 'suprimento' or fc is null",
      'legado_produto_id is null or empresa_id is null',
    ]) expect(tudo, c).toContain(c);
  });

  it('a lista do buffet tem índice por empresa, tipo e nome', () => {
    expect(tudo).toContain('on public.cad_item (empresa_id, tipo, nome)');
  });

  it('cad_item_fornecedor liga item e fornecedor, com um só preferencial por item', () => {
    expect(tudo).toContain('empresa_id uuid not null references public.empresa(id) on delete cascade');
    expect(tudo).toContain('item_id uuid not null references public.cad_item(id) on delete cascade');
    expect(tudo).toContain('fornecedor_id uuid not null references public.dim_fornecedor(id) on delete cascade');
    expect(tudo).toContain('preferencial boolean not null default false');
    expect(tudo).toContain('unique (item_id, fornecedor_id)');
    expect(tudo).toMatch(/create unique index if not exists \w+ on public\.cad_item_fornecedor \(item_id\) where preferencial/);
  });

  it('o trigger sobe a versão só na biblioteca e só em campo copiável', () => {
    expect(sql).toContain('create or replace function private.cad_item_versao()');
    expect(tudo).toContain('new.empresa_id is null');
    expect(tudo).toContain('new.versao := old.versao + 1');
    expect(sql).toMatch(/create trigger trg_cad_item_versao before update on public\.cad_item/);
    const fn = normal(sql.slice(sql.indexOf('function private.cad_item_versao'), sql.indexOf('create trigger trg_cad_item_versao')));
    for (const c of [
      'tipo', 'codigo', 'nome', 'categoria', 'subcategoria', 'unidade', 'fc', 'tipo_embalagem',
      'preco_embalagem', 'quantidade_embalagem', 'preco_base_fonte', 'preco_base_data', 'marca',
      'codigo_barras',
    ]) expect(fn, c).toContain(`new.${c} is distinct from old.${c}`);
    for (const c of ['ativo', 'observacoes', 'atualizado_em', 'criado_em', 'origem_id', 'origem_versao', 'legado_produto_id']) {
      expect(fn, c).not.toContain(`new.${c} is distinct`);
    }
    expect(sql).toContain('trg_cad_item_touch before update on public.cad_item');
    expect(sql).toContain('execute function public.crm_touch()');
  });

  it('cad_item: lê a biblioteca e o próprio buffet; escreve só no próprio; admin edita tudo', () => {
    expect(sql).toContain('create policy cad_leitura on public.cad_item for select to authenticated');
    expect(tudo).toContain("(empresa_id is null and calendario.tem_funcionalidade('produtos')) or empresa_id = private.empresa_produtos()");
    expect(sql).toContain('create policy cad_escrita on public.cad_item for all to authenticated');
    expect(tudo).toContain('using (empresa_id = private.empresa_produtos() and private.pode_editar_crm())');
    expect(sql).toContain('create policy cad_admin on public.cad_item for all to authenticated');
    expect(tudo).toContain('using (private.e_admin()) with check (private.e_admin())');
  });

  it('cad_item_fornecedor: só o próprio buffet, com item e fornecedor da mesma empresa', () => {
    expect(sql).toContain('create policy cad_leitura on public.cad_item_fornecedor for select to authenticated');
    expect(sql).toContain('create policy cad_escrita on public.cad_item_fornecedor for all to authenticated');
    expect(sql).toContain('create policy cad_admin on public.cad_item_fornecedor for all to authenticated');
    expect(tudo).toContain('select 1 from public.cad_item i where i.id = item_id and i.empresa_id = cad_item_fornecedor.empresa_id');
    expect(tudo).toContain('select 1 from public.dim_fornecedor f where f.id = fornecedor_id and f.empresa_id = cad_item_fornecedor.empresa_id');
  });

  it('liga a RLS e fecha o acesso anônimo', () => {
    expect(sql).toContain('alter table public.cad_item enable row level security;');
    expect(sql).toContain('alter table public.cad_item_fornecedor enable row level security;');
    expect(tudo).toContain('revoke all on public.cad_item, public.cad_item_fornecedor from anon');
    expect(tudo).toContain('grant select, insert, update, delete on public.cad_item, public.cad_item_fornecedor to authenticated');
  });

  it('só acrescenta: não mexe nas tabelas antigas nem apaga nada', () => {
    expect(sql).not.toMatch(/alter table public\.prod_/i);
    expect(sql).not.toMatch(/^\s*drop table/im);
    expect(sql).not.toMatch(/drop column/i);
  });

  it('fecha com a conferência para rodar à mão', () => {
    expect(sql).toContain('-- Conferência (rodar à mão):');
    expect(sql).toContain('pg_policies');
  });
});

describe('o ROLLBACK dos itens', () => {
  it('avisa que apaga dado e derruba o filho antes do pai', () => {
    expect(rollback).toContain('APAGA DADO');
    expect(rollback).toContain("set local lock_timeout = '5s';");
    const filho = rollback.indexOf('drop table if exists public.cad_item_fornecedor');
    const pai = rollback.indexOf('drop table if exists public.cad_item;');
    expect(filho).toBeGreaterThan(-1);
    expect(pai).toBeGreaterThan(filho);
    expect(rollback).toContain('drop function if exists private.cad_item_versao()');
  });

  it('não encosta nas tabelas antigas', () => {
    expect(rollback).not.toMatch(/drop table[^\n]*prod_/i);
  });
});

describe('a base da Regra 3', () => {
  const NOME_BASE = '20261124121000_cadastro_itens_base_regra3.sql';
  const base = ler(`supabase/migrations/${NOME_BASE}`);
  const baseN = normal(base);
  const rollbackBase = ler(`supabase/migrations/ROLLBACK-${NOME_BASE}`);

  it('exige as tabelas novas e só copia a base (empresa_id nulo)', () => {
    expect(base).toContain("set local lock_timeout = '5s';");
    expect(base).toContain('do $pre$');
    expect(base).toContain("to_regclass('public.cad_item')");
    expect(baseN).toContain('insert into public.cad_item');
    expect(baseN).toContain('p.empresa_id is null');
  });

  it('só acrescenta: pode rodar de novo e nunca altera nem apaga', () => {
    expect(baseN).toContain('on conflict (legado_produto_id) do nothing');
    expect(base).not.toMatch(/update\s+public\.cad_item/i);
    expect(base).not.toMatch(/^\s*delete\b/im);
    expect(base).not.toMatch(/\b(update|alter table|drop table|truncate)\s+(public\.)?prod_/i);
  });

  it('traz o último preço da base, em preço de embalagem do item', () => {
    expect(baseN).toContain('distinct on (produto_id)');
    expect(baseN).toContain('order by produto_id, data desc, criado_em desc, id');
    expect(baseN).toContain('round(pr.preco * p.embalagem / pr.embalagem, 2)');
    expect(baseN).toContain('left join ultimo_preco pr on pr.produto_id = p.id');
    expect(base).toContain("'Regra 3 (estimativa)'");
    expect(base).toContain("'Regra 3 (planilha)'");
    expect(base).toContain("'Regra 3'");
  });

  it('converte a medida e o tipo', () => {
    expect(baseN).toContain("when 'g' then 'kg'");
    expect(baseN).toContain("when 'ml' then 'L'");
    expect(baseN).toContain("else 'und'");
    expect(baseN).toContain("p.embalagem / 1000");
    expect(baseN).toContain("in ('Bebidas sem álcool', 'Bebidas com álcool') then 'bebida'");
    expect(baseN).toContain('p.fator_correcao');
    expect(baseN).toContain('p.ativo, p.id from public.prod_produto p');
    expect(baseN).toContain('trim_scale(p.embalagem / 1000)');
  });

  it('fecha com a conferência para rodar à mão', () => {
    expect(base).toContain('-- Conferência (rodar à mão):');
    expect(base).toContain('legado_produto_id is not null');
  });

  it('o ROLLBACK apaga só o que veio da base e avisa', () => {
    expect(rollbackBase).toContain('APAGA DADO');
    expect(rollbackBase).toContain("set local lock_timeout = '5s';");
    expect(normal(rollbackBase)).toContain('where legado_produto_id is not null and empresa_id is null');
    expect(rollbackBase).not.toMatch(/drop\s/i);
    expect(rollbackBase).not.toMatch(/prod_/);
  });
});

-- Precificação: o orçamento do evento pela conta da planilha "Construção de
-- preço" da Regra 3 (14/10/2026).
--
-- Decisões da dona (14/10/2026):
--   * a conta é a da planilha: custo total dividido em cascata pela margem de
--     contribuição, pela comissão e pelo imposto (o imposto fica DENTRO do
--     preço), e a margem se divide em despesas fixas, investimento e lucro;
--   * a equipe arredonda para o mais próximo, como a planilha (ROUND);
--   * louças e verba extra são porcentagem do CMV (9 e 2 para cada 18);
--   * o orçamento nasce na aba Precificação (grupo Produtos e preços) e pode
--     ser ligado a um negócio do funil, que fica com as versões.
--
-- Correções dos erros da planilha (achados ao ler as fórmulas): a equipe que
-- come conta cada função uma vez (quantidade x diárias de todas, sem o
-- maître ao quadrado e sem esquecer o cozinheiro extra), e a verba extra usa o
-- CMV alvo e o % digitados em vez de números fixos na fórmula.
--
-- Os números ficam guardados no orçamento (cópia dos padrões ao criar), como
-- no gerador: mudar o preço de um produto amanhã não muda o orçamento que já
-- foi para o cliente. Cada prato guarda o custo por g, ml ou unidade do dia em
-- que entrou ou foi recalculado.
--
-- Acesso: o mesmo da aba Produtos (funcionalidade produtos). O buffet lê e
-- escreve os dele; o admin da Regra 3 tem os dele (empresa nula) e corrige os
-- dos buffets, como no resto do módulo.
set local lock_timeout = '5s';

do $pre$
begin
  if to_regprocedure('private.empresa_produtos()') is null
     or to_regclass('public.prod_receita') is null then
    raise exception 'Aplique antes: 20261013150000_produtos_e_precos e 20261013190000_produtos_receitas';
  end if;
  if to_regprocedure('public.crm_touch()') is null then
    raise exception 'Aplique antes: 20260803121000_crm_clientes_fornecedores (public.crm_touch)';
  end if;
end
$pre$;

-- ── 1. O orçamento ──
create table if not exists public.prec_orcamento (
  id                    uuid primary key default gen_random_uuid(),
  empresa_id            uuid references public.empresa(id) on delete cascade,
  lead_id               uuid references public.fato_lead(id) on delete set null,
  nome                  text not null,
  versao                integer not null default 1,
  convidados            integer not null default 100,
  data_evento           date,
  -- Verbas por convidado (R$).
  verba_bebida          numeric not null default 3,
  verba_gelo            numeric not null default 1.5,
  verba_descartaveis    numeric not null default 1,
  -- Alimentação da equipe do buffet (R$ por pessoa da equipe, por diária).
  alimentacao_equipe    numeric not null default 0,
  -- Percentuais de referência e verbas sobre o CMV.
  cmv_alvo_pct          numeric not null default 18,
  equipe_alvo_pct       numeric not null default 16,
  loucas_pct            numeric not null default 9,
  extra_pct             numeric not null default 2,
  -- Degustação (R$ de custo).
  degustacao            numeric not null default 0,
  -- A cascata.
  margem_pct            numeric not null default 55,
  comissao_pct          numeric not null default 2,
  outros_pct            numeric not null default 0,
  imposto_pct           numeric not null default 18,
  -- A divisão da margem.
  despesas_fixas_pct    numeric not null default 25,
  investimento_pct      numeric not null default 5,
  -- O resultado da última gravação, para a lista (a tela recalcula ao abrir).
  custo_total           numeric,
  preco_total           numeric,
  observacoes           text,
  criado_por            uuid references auth.users(id) on delete set null,
  criado_em             timestamptz not null default now(),
  atualizado_em         timestamptz not null default now(),
  constraint prec_orcamento_nome check (char_length(btrim(nome)) between 1 and 200),
  constraint prec_orcamento_convidados check (convidados between 1 and 100000),
  constraint prec_orcamento_versao check (versao >= 1),
  constraint prec_orcamento_valores check (
        verba_bebida >= 0 and verba_gelo >= 0 and verba_descartaveis >= 0 and alimentacao_equipe >= 0
    and degustacao >= 0 and cmv_alvo_pct > 0 and equipe_alvo_pct >= 0 and loucas_pct >= 0 and extra_pct >= 0),
  -- Cada passo da cascata divide por (100 - %): 100 ou mais não tem conta.
  constraint prec_orcamento_cascata check (
        margem_pct < 100 and comissao_pct >= 0 and comissao_pct < 100
    and outros_pct >= 0 and outros_pct < 100 and imposto_pct >= 0 and imposto_pct < 100),
  constraint prec_orcamento_divisao check (despesas_fixas_pct >= 0 and investimento_pct >= 0)
);

create index if not exists idx_prec_orcamento_empresa on public.prec_orcamento (empresa_id, atualizado_em desc);
create index if not exists idx_prec_orcamento_lead on public.prec_orcamento (lead_id) where lead_id is not null;

comment on table public.prec_orcamento is
  'Orçamento de evento pela planilha Construção de preço da Regra 3. empresa_id nulo = orçamento do admin da Regra 3.';

drop trigger if exists trg_prec_orcamento_touch on public.prec_orcamento;
create trigger trg_prec_orcamento_touch before update on public.prec_orcamento
  for each row execute function public.crm_touch();

-- ── 2. Os pratos ──
-- Cópia da receita no dia: nome, categoria, medida, porção por convidado,
-- fator de correção e o custo por g, ml ou unidade. receita_id fica para
-- recalcular pelo preço de hoje; a receita apagada não apaga o orçamento.
create table if not exists public.prec_orcamento_item (
  id             uuid primary key default gen_random_uuid(),
  orcamento_id   uuid not null references public.prec_orcamento(id) on delete cascade,
  receita_id     uuid references public.prod_receita(id) on delete set null,
  nome           text not null,
  categoria      text not null,
  medida         text not null,
  porcao         numeric not null,
  fator_correcao numeric not null default 1,
  custo_unidade  numeric,
  ordem          integer not null default 0,
  constraint prec_item_medida check (medida in ('g', 'ml', 'un')),
  constraint prec_item_porcao check (porcao > 0),
  constraint prec_item_fc check (fator_correcao > 0),
  constraint prec_item_custo check (custo_unidade is null or custo_unidade >= 0)
);

create index if not exists idx_prec_item_orcamento on public.prec_orcamento_item (orcamento_id, ordem);

-- ── 3. A equipe ──
-- proporcao: 1 profissional a cada N convidados (arredonda para o mais
-- próximo); nula = quantidade fixa.
create table if not exists public.prec_orcamento_equipe (
  id             uuid primary key default gen_random_uuid(),
  orcamento_id   uuid not null references public.prec_orcamento(id) on delete cascade,
  funcao         text not null,
  proporcao      numeric,
  quantidade     integer,
  diarias        numeric not null default 1,
  valor_diaria   numeric not null default 0,
  ordem          integer not null default 0,
  constraint prec_equipe_funcao check (char_length(btrim(funcao)) between 1 and 80),
  constraint prec_equipe_modo check ((proporcao is null) <> (quantidade is null)),
  constraint prec_equipe_valores check (
    (proporcao is null or proporcao > 0) and (quantidade is null or quantidade >= 0)
    and diarias >= 0 and valor_diaria >= 0)
);

create index if not exists idx_prec_equipe_orcamento on public.prec_orcamento_equipe (orcamento_id, ordem);

-- ── 4. Acesso ──
alter table public.prec_orcamento enable row level security;
alter table public.prec_orcamento_item enable row level security;
alter table public.prec_orcamento_equipe enable row level security;

revoke all on public.prec_orcamento, public.prec_orcamento_item, public.prec_orcamento_equipe from anon;
grant select, insert, update, delete on public.prec_orcamento, public.prec_orcamento_item, public.prec_orcamento_equipe to authenticated;

drop policy if exists prec_leitura on public.prec_orcamento;
create policy prec_leitura on public.prec_orcamento for select to authenticated
  using (empresa_id = private.empresa_produtos());

drop policy if exists prec_escrita on public.prec_orcamento;
create policy prec_escrita on public.prec_orcamento for all to authenticated
  using (empresa_id = private.empresa_produtos() and private.pode_editar_crm())
  with check (
    empresa_id = private.empresa_produtos() and private.pode_editar_crm()
    -- O negócio ligado tem de ser do mesmo buffet.
    and (lead_id is null or exists (
      select 1 from public.fato_lead l where l.id = lead_id and l.empresa_id = prec_orcamento.empresa_id))
  );

drop policy if exists prec_admin on public.prec_orcamento;
create policy prec_admin on public.prec_orcamento for all to authenticated
  using (private.e_admin()) with check (private.e_admin());

-- Pratos e equipe seguem o orçamento: o exists passa pela política dele.
drop policy if exists prec_item_acesso on public.prec_orcamento_item;
create policy prec_item_acesso on public.prec_orcamento_item for all to authenticated
  using (exists (select 1 from public.prec_orcamento o where o.id = orcamento_id))
  with check (exists (select 1 from public.prec_orcamento o where o.id = orcamento_id));

drop policy if exists prec_equipe_acesso on public.prec_orcamento_equipe;
create policy prec_equipe_acesso on public.prec_orcamento_equipe for all to authenticated
  using (exists (select 1 from public.prec_orcamento o where o.id = orcamento_id))
  with check (exists (select 1 from public.prec_orcamento o where o.id = orcamento_id));

-- ── 5. Gravar de uma vez ──
-- O orçamento, os pratos e a equipe numa transação: a tela manda tudo e os
-- pratos e a equipe são trocados inteiros. security invoker: quem chama passa
-- pelas políticas acima (o buffet só grava o dele).
create or replace function public.prec_salvar_orcamento(p_orcamento jsonb, p_itens jsonb, p_equipe jsonb)
returns uuid
language plpgsql
security invoker
set search_path to 'public'
as $fn$
declare
  v_id uuid := nullif(p_orcamento ->> 'id', '')::uuid;
  v_campos jsonb := p_orcamento - 'id' - 'criado_por' - 'criado_em' - 'atualizado_em';
begin
  if jsonb_typeof(coalesce(p_itens, '[]'::jsonb)) <> 'array' or jsonb_typeof(coalesce(p_equipe, '[]'::jsonb)) <> 'array' then
    raise exception 'Pratos e equipe precisam vir em lista' using errcode = 'invalid_parameter_value';
  end if;

  if v_id is null then
    insert into public.prec_orcamento
    select (jsonb_populate_record(null::public.prec_orcamento,
             v_campos || jsonb_build_object('id', gen_random_uuid(), 'criado_por', auth.uid(),
                                            'criado_em', now(), 'atualizado_em', now()))).*
    returning id into v_id;
  else
    update public.prec_orcamento o
       set (empresa_id, lead_id, nome, versao, convidados, data_evento, verba_bebida, verba_gelo,
            verba_descartaveis, alimentacao_equipe, cmv_alvo_pct, equipe_alvo_pct, loucas_pct, extra_pct,
            degustacao, margem_pct, comissao_pct, outros_pct, imposto_pct, despesas_fixas_pct,
            investimento_pct, custo_total, preco_total, observacoes)
         = (select r.empresa_id, r.lead_id, r.nome, r.versao, r.convidados, r.data_evento, r.verba_bebida,
                   r.verba_gelo, r.verba_descartaveis, r.alimentacao_equipe, r.cmv_alvo_pct, r.equipe_alvo_pct,
                   r.loucas_pct, r.extra_pct, r.degustacao, r.margem_pct, r.comissao_pct, r.outros_pct,
                   r.imposto_pct, r.despesas_fixas_pct, r.investimento_pct, r.custo_total, r.preco_total,
                   r.observacoes
              from jsonb_populate_record(o, v_campos) r)
     where o.id = v_id;
    if not found then
      raise exception 'Orçamento não encontrado' using errcode = 'no_data_found';
    end if;
  end if;

  delete from public.prec_orcamento_item where orcamento_id = v_id;
  insert into public.prec_orcamento_item (orcamento_id, receita_id, nome, categoria, medida, porcao, fator_correcao, custo_unidade, ordem)
  select v_id, nullif(i ->> 'receita_id', '')::uuid, i ->> 'nome', i ->> 'categoria', i ->> 'medida',
         (i ->> 'porcao')::numeric, coalesce((i ->> 'fator_correcao')::numeric, 1),
         (i ->> 'custo_unidade')::numeric, (ord - 1)::integer
    from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) with ordinality as t(i, ord);

  delete from public.prec_orcamento_equipe where orcamento_id = v_id;
  insert into public.prec_orcamento_equipe (orcamento_id, funcao, proporcao, quantidade, diarias, valor_diaria, ordem)
  select v_id, e ->> 'funcao', (e ->> 'proporcao')::numeric, (e ->> 'quantidade')::integer,
         coalesce((e ->> 'diarias')::numeric, 1), coalesce((e ->> 'valor_diaria')::numeric, 0), (ord - 1)::integer
    from jsonb_array_elements(coalesce(p_equipe, '[]'::jsonb)) with ordinality as t(e, ord);

  return v_id;
end;
$fn$;

revoke execute on function public.prec_salvar_orcamento(jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.prec_salvar_orcamento(jsonb, jsonb, jsonb) to authenticated;

notify pgrst, 'reload schema';

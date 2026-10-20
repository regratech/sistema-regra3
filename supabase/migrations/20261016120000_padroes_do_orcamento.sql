-- Padrões do orçamento de cada buffet (16/10/2026). Pedido da dona: "faz a
-- janela padrões do orçamento".
--
-- Uma linha por buffet com as verbas por convidado, os outros custos e as
-- referências da planilha (comissão, outros, CMV alvo, louças, verba extra,
-- equipe alvo, despesas fixas, investimento) com que o orçamento NOVO nasce.
-- Coluna nula = vale a da planilha da Regra 3. Margem e imposto NÃO moram
-- aqui: vêm dos Parâmetros do Financeiro (uma fonte só). Despesas fixas daqui
-- só valem enquanto o Financeiro não tem a conta dos últimos 12 meses.
-- Os orçamentos já salvos não mudam.
--
-- Acesso igual ao da equipe padrão (prec_equipe_padrao): o buffet lê e grava
-- a dele; o admin da Regra 3, a de qualquer buffet (para simular).
set local lock_timeout = '5s';

do $pre$
begin
  if to_regprocedure('private.empresa_produtos()') is null or to_regprocedure('private.pode_editar_crm()') is null then
    raise exception 'Aplique antes: 20261013150000_produtos_e_precos';
  end if;
end
$pre$;

create table if not exists public.prec_padrao_orcamento (
  empresa_id          uuid primary key references public.empresa(id) on delete cascade,
  verba_bebida        numeric,
  verba_gelo          numeric,
  verba_descartaveis  numeric,
  alimentacao_equipe  numeric,
  degustacao          numeric,
  comissao_pct        numeric,
  outros_pct          numeric,
  cmv_alvo_pct        numeric,
  loucas_pct          numeric,
  extra_pct           numeric,
  equipe_alvo_pct     numeric,
  despesas_fixas_pct  numeric,
  investimento_pct    numeric,
  atualizado_em       timestamptz not null default now(),
  -- Os mesmos limites que a tela do orçamento aceita.
  constraint prec_padrao_orcamento_reais check (
    coalesce(verba_bebida, 0) >= 0 and coalesce(verba_gelo, 0) >= 0 and coalesce(verba_descartaveis, 0) >= 0
    and coalesce(alimentacao_equipe, 0) >= 0 and coalesce(degustacao, 0) >= 0),
  constraint prec_padrao_orcamento_pcts check (
    coalesce(comissao_pct, 0) between 0 and 99.99 and coalesce(outros_pct, 0) between 0 and 99.99
    and (cmv_alvo_pct is null or (cmv_alvo_pct > 0 and cmv_alvo_pct < 100))
    and coalesce(loucas_pct, 0) between 0 and 99.99 and coalesce(extra_pct, 0) between 0 and 99.99
    and coalesce(equipe_alvo_pct, 0) between 0 and 99.99 and coalesce(despesas_fixas_pct, 0) between 0 and 99.99
    and coalesce(investimento_pct, 0) between 0 and 99.99)
);

comment on table public.prec_padrao_orcamento is
  'Padrões do orçamento novo de cada buffet na Precificação: verbas por convidado, outros custos e referências da planilha. Nulo = o da planilha da Regra 3. Margem e imposto vêm do Financeiro.';

alter table public.prec_padrao_orcamento enable row level security;
revoke all on public.prec_padrao_orcamento from anon;
grant select, insert, update, delete on public.prec_padrao_orcamento to authenticated;

drop policy if exists prec_padrao_orcamento_leitura on public.prec_padrao_orcamento;
create policy prec_padrao_orcamento_leitura on public.prec_padrao_orcamento for select to authenticated
  using (empresa_id = private.empresa_produtos());

drop policy if exists prec_padrao_orcamento_escrita on public.prec_padrao_orcamento;
create policy prec_padrao_orcamento_escrita on public.prec_padrao_orcamento for all to authenticated
  using (empresa_id = private.empresa_produtos() and private.pode_editar_crm())
  with check (empresa_id = private.empresa_produtos() and private.pode_editar_crm());

drop policy if exists prec_padrao_orcamento_admin on public.prec_padrao_orcamento;
create policy prec_padrao_orcamento_admin on public.prec_padrao_orcamento for all to authenticated
  using (private.e_admin()) with check (private.e_admin());

notify pgrst, 'reload schema';

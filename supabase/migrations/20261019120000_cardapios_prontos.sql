-- Cardápios prontos do buffet (19/10/2026). Pedido da dona: "geralmente
-- alguns buffets já deixam alguns cardápios padrões; coloca a possibilidade de
-- ele gravar esse cardápio como padrão e colocar o nome que ele quiser, tipo
-- cardápio premium, pro etc., e daí, quando ele fizer um orçamento novo, ele
-- pode já trazer e modificar só alguns detalhes".
--
-- Cada linha é um cardápio com nome, único no buffet, e os pratos dele (a
-- receita, o nome, a categoria, a medida, a porção e o fator de correção). O
-- custo NÃO fica guardado: quem usa o cardápio recalcula pelo preço de hoje.
--
-- Acesso igual ao da equipe padrão (prec_equipe_padrao): o buffet lê e grava
-- os dele; o admin da Regra 3, os de qualquer buffet.
set local lock_timeout = '5s';

do $pre$
begin
  if to_regprocedure('private.empresa_produtos()') is null or to_regprocedure('private.pode_editar_crm()') is null then
    raise exception 'Aplique antes: 20261013150000_produtos_e_precos';
  end if;
end
$pre$;

create table if not exists public.prec_cardapio_pronto (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references public.empresa(id) on delete cascade,
  nome          text not null,
  itens         jsonb not null default '[]'::jsonb,
  ordem         integer not null default 0,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint prec_cardapio_pronto_nome check (char_length(btrim(nome)) between 1 and 80),
  constraint prec_cardapio_pronto_itens check (jsonb_typeof(itens) = 'array' and jsonb_array_length(itens) between 1 and 400)
);

-- O nome não repete no buffet (sem diferença de maiúsculas e espaços nas pontas).
create unique index if not exists uq_prec_cardapio_pronto_nome
  on public.prec_cardapio_pronto (empresa_id, lower(btrim(nome)));

comment on table public.prec_cardapio_pronto is
  'Cardápios prontos do buffet ("Premium", "Pro"): nome e pratos (receita, nome, categoria, medida, porção, fator de correção). O orçamento novo traz os pratos e recalcula o custo pelo preço de hoje.';

alter table public.prec_cardapio_pronto enable row level security;
revoke all on public.prec_cardapio_pronto from anon;
grant select, insert, update, delete on public.prec_cardapio_pronto to authenticated;

drop policy if exists prec_cardapio_pronto_leitura on public.prec_cardapio_pronto;
create policy prec_cardapio_pronto_leitura on public.prec_cardapio_pronto for select to authenticated
  using (empresa_id = private.empresa_produtos());

drop policy if exists prec_cardapio_pronto_escrita on public.prec_cardapio_pronto;
create policy prec_cardapio_pronto_escrita on public.prec_cardapio_pronto for all to authenticated
  using (empresa_id = private.empresa_produtos() and private.pode_editar_crm())
  with check (empresa_id = private.empresa_produtos() and private.pode_editar_crm());

drop policy if exists prec_cardapio_pronto_admin on public.prec_cardapio_pronto;
create policy prec_cardapio_pronto_admin on public.prec_cardapio_pronto for all to authenticated
  using (private.e_admin()) with check (private.e_admin());

notify pgrst, 'reload schema';

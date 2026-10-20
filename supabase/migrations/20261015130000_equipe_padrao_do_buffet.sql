-- Equipe padrão do buffet para a Precificação (15/10/2026). Pedido da dona:
-- "faz as proporções por buffet".
--
-- Cada buffet guarda as funções da equipe dele com quantos convidados cada
-- profissional atende (1 a cada N) ou um número fixo, as diárias e, se
-- quiser, o valor da diária. O orçamento novo nasce com esta equipe; sem ela,
-- vale a da planilha da Regra 3. Diária em branco (valor_diaria nulo) segue o
-- cadastro Equipe do buffet (a mediana da função), como antes.
--
-- Acesso igual ao do orçamento (prec_orcamento): o buffet lê e grava a dele;
-- o admin da Regra 3, a de qualquer buffet (para simular).
set local lock_timeout = '5s';

do $pre$
begin
  if to_regprocedure('private.empresa_produtos()') is null or to_regprocedure('private.pode_editar_crm()') is null then
    raise exception 'Aplique antes: 20261013150000_produtos_e_precos';
  end if;
end
$pre$;

create table if not exists public.prec_equipe_padrao (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null references public.empresa(id) on delete cascade,
  funcao       text not null,
  proporcao    numeric,
  quantidade   integer,
  diarias      numeric not null default 1,
  valor_diaria numeric,
  ordem        integer not null default 0,
  criado_em    timestamptz not null default now(),
  constraint prec_equipe_padrao_funcao check (char_length(btrim(funcao)) between 1 and 80),
  constraint prec_equipe_padrao_modo check ((proporcao is null) <> (quantidade is null)),
  constraint prec_equipe_padrao_valores check (
    (proporcao is null or proporcao > 0) and (quantidade is null or quantidade >= 0)
    and diarias >= 0 and (valor_diaria is null or valor_diaria >= 0))
);

create index if not exists idx_prec_equipe_padrao_empresa on public.prec_equipe_padrao (empresa_id, ordem);

comment on table public.prec_equipe_padrao is
  'Equipe padrão de cada buffet para o orçamento novo da Precificação: função, 1 a cada N convidados ou fixo, diárias e diária (nula = a do cadastro Equipe).';

alter table public.prec_equipe_padrao enable row level security;
revoke all on public.prec_equipe_padrao from anon;
grant select, insert, update, delete on public.prec_equipe_padrao to authenticated;

drop policy if exists prec_equipe_padrao_leitura on public.prec_equipe_padrao;
create policy prec_equipe_padrao_leitura on public.prec_equipe_padrao for select to authenticated
  using (empresa_id = private.empresa_produtos());

drop policy if exists prec_equipe_padrao_escrita on public.prec_equipe_padrao;
create policy prec_equipe_padrao_escrita on public.prec_equipe_padrao for all to authenticated
  using (empresa_id = private.empresa_produtos() and private.pode_editar_crm())
  with check (empresa_id = private.empresa_produtos() and private.pode_editar_crm());

drop policy if exists prec_equipe_padrao_admin on public.prec_equipe_padrao;
create policy prec_equipe_padrao_admin on public.prec_equipe_padrao for all to authenticated
  using (private.e_admin()) with check (private.e_admin());

-- Grava a equipe padrão inteira de uma vez (a tela manda a lista toda).
-- security invoker: quem chama passa pelas políticas acima. Lista vazia volta
-- o buffet para a equipe da planilha.
create or replace function public.prec_salvar_equipe_padrao(p_empresa uuid, p_equipe jsonb)
returns void
language plpgsql
security invoker
set search_path to 'public'
as $fn$
begin
  if p_empresa is null then
    raise exception 'Escolha o buffet' using errcode = 'invalid_parameter_value';
  end if;
  if jsonb_typeof(coalesce(p_equipe, '[]'::jsonb)) <> 'array' then
    raise exception 'A equipe precisa vir em lista' using errcode = 'invalid_parameter_value';
  end if;
  delete from public.prec_equipe_padrao where empresa_id = p_empresa;
  insert into public.prec_equipe_padrao (empresa_id, funcao, proporcao, quantidade, diarias, valor_diaria, ordem)
  select p_empresa, btrim(e ->> 'funcao'), (e ->> 'proporcao')::numeric, (e ->> 'quantidade')::integer,
         coalesce((e ->> 'diarias')::numeric, 1), (e ->> 'valor_diaria')::numeric, (ord - 1)::integer
    from jsonb_array_elements(coalesce(p_equipe, '[]'::jsonb)) with ordinality as t(e, ord);
end;
$fn$;

revoke execute on function public.prec_salvar_equipe_padrao(uuid, jsonb) from public, anon;
grant execute on function public.prec_salvar_equipe_padrao(uuid, jsonb) to authenticated;

notify pgrst, 'reload schema';

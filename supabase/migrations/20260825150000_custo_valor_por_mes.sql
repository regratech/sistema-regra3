-- ════════════════════════════════════════════════════════════════════════════
-- Custo fixo: o valor REAL de cada mês
-- ════════════════════════════════════════════════════════════════════════════
-- "Fixo" é o compromisso, não o valor. A conta de luz de um buffet varia com o
-- número de eventos do mês; água, gasolina e cartão idem. Guardar um número só
-- fazia o ponto de equilíbrio de dezembro ser calculado com a energia de março.
--
-- Modelo de EXCEÇÃO, não de série:
--   fin_custo_fixo.valor  → o valor PADRÃO, o que se espera pagar todo mês
--   fin_custo_mes.valor   → o que realmente veio naquele mês
--
-- Mês sem linha aqui usa o padrão. Isso mantém o cadastro leve (ninguém precisa
-- preencher doze meses de aluguel que não mudou) e faz o ajuste ser explícito:
-- o que está gravado aqui foi alguém que digitou, olhando a conta.

create table if not exists public.fin_custo_mes (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references public.empresa(id) on delete cascade,
  custo_id      uuid not null references public.fin_custo_fixo(id) on delete cascade,
  -- Sempre o dia 1: o que identifica a linha é o MÊS, e deixar o dia livre
  -- criaria dois "agostos" diferentes para o mesmo custo.
  mes           date not null,
  valor         numeric(14,2) not null,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (custo_id, mes),
  constraint fin_custo_mes_dia1_check  check (extract(day from mes) = 1),
  constraint fin_custo_mes_valor_check check (valor >= 0)
);

create index if not exists idx_fin_custo_mes_empresa on public.fin_custo_mes (empresa_id, mes);
create index if not exists idx_fin_custo_mes_custo   on public.fin_custo_mes (custo_id, mes);

drop trigger if exists trg_fin_custo_mes_touch on public.fin_custo_mes;
create trigger trg_fin_custo_mes_touch before update on public.fin_custo_mes
  for each row execute function public.crm_touch();

-- Mesma guarda das outras tabelas do módulo: o custo tem de ser da empresa.
create or replace function public.fin_custo_mes_confere()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not exists (
    select 1 from public.fin_custo_fixo f
    where f.id = new.custo_id and f.empresa_id = new.empresa_id
  ) then
    raise exception 'Custo não pertence a este buffet' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.fin_custo_mes_confere() from public, anon, authenticated;

drop trigger if exists trg_fin_custo_mes_confere on public.fin_custo_mes;
create trigger trg_fin_custo_mes_confere
  before insert or update of custo_id, empresa_id on public.fin_custo_mes
  for each row execute function public.fin_custo_mes_confere();

-- ── RLS: o mesmo desenho do resto do módulo ───────────────────────────────
alter table public.fin_custo_mes enable row level security;

drop policy if exists fin_leitura on public.fin_custo_mes;
create policy fin_leitura on public.fin_custo_mes for select to authenticated
  using (empresa_id = private.empresa_financeiro());

drop policy if exists fin_escrita on public.fin_custo_mes;
create policy fin_escrita on public.fin_custo_mes for all to authenticated
  using (empresa_id = private.empresa_financeiro() and private.pode_editar_crm())
  with check (empresa_id = private.empresa_financeiro() and private.pode_editar_crm());

drop policy if exists fin_admin on public.fin_custo_mes;
create policy fin_admin on public.fin_custo_mes for all to authenticated
  using (private.e_admin()) with check (private.e_admin());

grant select, insert, update, delete on public.fin_custo_mes to authenticated;
revoke all on public.fin_custo_mes from anon;

comment on table public.fin_custo_mes is
  'Valor REAL de um custo fixo num mês. Ausente = usa o valor padrão de fin_custo_fixo.';
comment on column public.fin_custo_fixo.valor is
  'Valor PADRÃO (de uma cobrança). O que veio de fato em cada mês fica em fin_custo_mes.';

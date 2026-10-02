-- Desfaz 20260927120000_etapas_do_funil.sql: volta o check de fato_lead e a
-- função lead_exige_coleta da migração 20260923140000 (que lê os ids).
set local lock_timeout = '5s';

create or replace function public.lead_exige_coleta()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  _faltando text[];
  _cobra boolean;
begin
  if tg_op = 'INSERT' then
    _cobra := new.etapa_funil not in ('novo', 'perdido', 'fechado');
  else
    _cobra := old.etapa_funil in ('novo', 'perdido')
          and new.etapa_funil not in ('novo', 'perdido');
  end if;

  if not _cobra then
    return new;
  end if;

  _faltando := public.lead_coleta_faltando(
    new.id, new.tipo_evento_id, new.data_desejada, new.pax_estimado, new.local_evento);

  if coalesce(array_length(_faltando, 1), 0) > 0 then
    raise exception 'Antes de tirar o negócio de Novo lead, preencha na ficha: %',
      array_to_string(_faltando, ', ')
      using errcode = 'check_violation';
  end if;
  return new;
end;
$fn$;

revoke execute on function public.lead_exige_coleta() from public, anon, authenticated;

alter table public.fato_lead_etapa drop constraint if exists fato_lead_etapa_etapa_para_fkey;
alter table public.fato_lead_etapa drop constraint if exists fato_lead_etapa_etapa_de_fkey;
alter table public.fato_lead drop constraint if exists fato_lead_etapa_funil_fkey;
alter table public.fato_lead
  add constraint fato_lead_etapa_funil_check
  check (etapa_funil = any (array['novo', 'qualificado', 'visita', 'proposta', 'negociacao', 'fechado', 'perdido']));

drop table if exists public.dim_etapa_funil;

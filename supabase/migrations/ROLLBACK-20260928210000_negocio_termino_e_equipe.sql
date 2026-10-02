-- Desfaz 20260928210000_negocio_termino_e_equipe.sql.
--
-- ATENÇÃO: apaga os dias e a diária de cada pessoa na escala dos eventos
-- (quem está escalado continua escalado). Publicar junto a tela de antes: a
-- de hoje grava dias e diaria em lead_equipe e cobra o término em vez do tema.
-- Negócio que saiu de "Novo lead" sem tema fica onde está: a trava só olha a
-- saída de novo ou perdido.
set local lock_timeout = '5s';

-- 3. A escala volta a ser só quem trabalha no evento.
alter table public.lead_equipe drop constraint if exists lead_equipe_diaria_check;
alter table public.lead_equipe drop constraint if exists lead_equipe_dias_check;
alter table public.lead_equipe
  drop column if exists diaria,
  drop column if exists dias;

-- 1 e 2. A lista de 23/09: tema ou referência obrigatório, término livre.
create or replace function public.lead_coleta_faltando(
  _lead_id        uuid,
  _tipo_evento_id uuid,
  _data_desejada  date,
  _pax_estimado   integer,
  _local_evento   text
)
returns text[]
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
declare
  _f public.lead_ficha%rowtype;
  _faltando text[] := '{}';
begin
  select * into _f from public.lead_ficha where lead_id = _lead_id;

  if _tipo_evento_id is null                      then _faltando := _faltando || 'tipo de evento'::text; end if;
  if _data_desejada is null                       then _faltando := _faltando || 'data desejada'::text; end if;
  if _pax_estimado is null or _pax_estimado <= 0  then _faltando := _faltando || 'convidados'::text; end if;
  if coalesce(btrim(_local_evento), '') = ''      then _faltando := _faltando || 'local'::text; end if;
  if coalesce(btrim(_f.cidade), '') = ''          then _faltando := _faltando || 'cidade'::text; end if;
  if _f.hora_inicio is null                       then _faltando := _faltando || 'horário de início'::text; end if;
  if coalesce(btrim(_f.tema), '') = ''            then _faltando := _faltando || 'tema ou referência'::text; end if;
  if coalesce(array_length(_f.tipo_servico, 1), 0) = 0 then _faltando := _faltando || 'tipo de serviço'::text; end if;

  return _faltando;
end;
$fn$;

revoke execute on function public.lead_coleta_faltando(uuid, uuid, date, integer, text)
  from public, anon, authenticated;

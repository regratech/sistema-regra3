-- limpar_sugestoes_ocultas passa a achar a campanha pela LIGAÇÃO, não por nome + data.
--
-- Com nome + data, bastava o admin renomear ou mudar a data de uma campanha do
-- catálogo para as cópias dos buffets (que guardam o nome e a data de quando
-- foram criadas) deixarem de ser encontradas: ocultar a campanha não limpava
-- nada. A ligação events.suggested_event_id não muda com renome nem com troca
-- de data. Todas as campanhas oficiais já estão ligadas (backfill da migração
-- colunas_por_evento) e todo caminho que cria cópia grava a ligação.
create or replace function calendario.limpar_sugestoes_ocultas(p_user_id uuid default null::uuid)
 returns integer
 language plpgsql
 security definer
 set search_path to 'calendario', 'public'
as $function$
declare
  dono uuid;
  removidos integer;
begin
  if p_user_id is not null then
    -- Só admin pode limpar o calendário de outra pessoa.
    if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
      return 0;
    end if;
    dono := p_user_id;
  else
    -- Calendário efetivo: o do dono (se quem chama é membro) ou o próprio.
    dono := coalesce(calendario.meu_dono_id(), auth.uid());
  end if;

  if dono is null then
    return 0;
  end if;

  delete from calendario.events e
  where e.user_id = dono
    and coalesce(e.is_user_created, false) = false
    and e.has_actions = false
    and exists (
      select 1 from calendario.suggested_events se
      where se.id = e.suggested_event_id and se.visible = false
    )
    and not exists (
      select 1 from calendario.actions a
      where a.event_id = e.id and a.status <> 'Pendente'
    );

  get diagnostics removidos = row_count;
  return removidos;
end;
$function$;

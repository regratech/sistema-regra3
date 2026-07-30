-- ============================================================================
-- Evento sugerido que o ADMIN descontinuou (suggested_events.visible = false)
-- não deve continuar no calendário de quem não está usando. Como o usuário não
-- enxerga o catálogo oculto (RLS), esta função SECURITY DEFINER faz a limpeza
-- no calendário dele: remove só o que está SEM campanha ligada e SEM andamento
-- (nenhuma ação fora de "Pendente"). Com andamento, o evento é preservado.
-- Chamada ao abrir o calendário e ao desligar uma campanha.
-- (Aplicada via MCP em 2026-07-30.)
-- ============================================================================
create or replace function calendario.limpar_sugestoes_ocultas()
returns integer
language plpgsql
security definer
set search_path = calendario, public
as $$
declare
  dono uuid;
  removidos integer;
begin
  -- Calendário efetivo: o do dono (se quem chama é membro) ou o próprio.
  dono := coalesce(calendario.meu_dono_id(), auth.uid());
  if dono is null then
    return 0;
  end if;

  delete from calendario.events e
  where e.user_id = dono
    and coalesce(e.is_user_created, false) = false
    and e.has_actions = false
    and exists (
      select 1 from calendario.suggested_events se
      where se.name = e.name and se.event_date = e.event_date and se.visible = false
    )
    and not exists (
      select 1 from calendario.actions a
      where a.event_id = e.id and a.status <> 'Pendente'
    );

  get diagnostics removidos = row_count;
  return removidos;
end;
$$;

revoke execute on function calendario.limpar_sugestoes_ocultas() from anon;
grant execute on function calendario.limpar_sugestoes_ocultas() to authenticated;

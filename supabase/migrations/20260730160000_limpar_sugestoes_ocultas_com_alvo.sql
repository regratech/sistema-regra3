-- Versão com alvo opcional: o ADMIN, ao visualizar o calendário de um usuário,
-- também limpa os eventos descontinuados que aquele usuário não está usando.
-- (Sem parâmetro = calendário de quem chama, como antes.)
-- (Aplicada via MCP em 2026-07-30.)
drop function if exists calendario.limpar_sugestoes_ocultas();

create or replace function calendario.limpar_sugestoes_ocultas(p_user_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = calendario, public
as $$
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

revoke execute on function calendario.limpar_sugestoes_ocultas(uuid) from anon;
grant execute on function calendario.limpar_sugestoes_ocultas(uuid) to authenticated;

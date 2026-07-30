-- ============================================================================
-- Multilogin Fase 2 (v2): escopo dos papéis
--   editor       -> edita SÓ as ações onde ele é o responsável (UPDATE)
--   admin_equipe -> edita tudo do buffet (como o dono): eventos + ações
--   leitura      -> só visualiza
-- (Aplicada via MCP em 2026-07-29.)
-- ============================================================================

-- Nome do membro logado (para casar com actions.responsible).
create or replace function calendario.meu_nome()
returns text
language sql
stable
security definer
set search_path = calendario, public
as $$
  select name from calendario.members where member_user_id = auth.uid() limit 1;
$$;
grant execute on function calendario.meu_nome() to authenticated;

-- ── EVENTS: só admin_equipe (membro) pode gravar; editor/leitura não ──
drop policy if exists events_member_write on calendario.events;
drop policy if exists events_member_admin_all on calendario.events;
create policy events_member_admin_all on calendario.events
  for all
  using (user_id = calendario.meu_dono_id() and calendario.meu_papel() = 'admin_equipe')
  with check (user_id = calendario.meu_dono_id() and calendario.meu_papel() = 'admin_equipe');

-- ── ACTIONS: admin_equipe grava tudo; editor só atualiza as ações dele ──
drop policy if exists actions_member_write on calendario.actions;
drop policy if exists actions_member_admin_all on calendario.actions;
create policy actions_member_admin_all on calendario.actions
  for all
  using (user_id = calendario.meu_dono_id() and calendario.meu_papel() = 'admin_equipe')
  with check (user_id = calendario.meu_dono_id() and calendario.meu_papel() = 'admin_equipe');

drop policy if exists actions_member_editor_update on calendario.actions;
create policy actions_member_editor_update on calendario.actions
  for update
  using (
    user_id = calendario.meu_dono_id()
    and calendario.meu_papel() = 'editor'
    and coalesce(responsible, '') = coalesce(calendario.meu_nome(), '')
  )
  with check (
    user_id = calendario.meu_dono_id()
    and calendario.meu_papel() = 'editor'
    and coalesce(responsible, '') = coalesce(calendario.meu_nome(), '')
  );

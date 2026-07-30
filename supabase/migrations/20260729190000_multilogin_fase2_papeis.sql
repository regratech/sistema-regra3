-- ============================================================================
-- Multilogin Fase 2: a equipe compartilha o calendário do dono, com papéis.
-- Papel guardado em members.permissions->>'role':
--   'leitura'      -> só visualiza o calendário do dono
--   'editor'       -> (v1) edita eventos/ações do dono — ver v2 para o escopo final
--   'admin_equipe' -> edita + gerencia a equipe do dono
-- Funções SECURITY DEFINER evitam recursão de RLS ao consultar members.
-- (Aplicada via MCP em 2026-07-29; policies de escrita substituídas pela v2.)
-- ============================================================================

create or replace function calendario.meu_dono_id()
returns uuid
language sql
stable
security definer
set search_path = calendario, public
as $$
  select owner_id
  from calendario.members
  where member_user_id = auth.uid()
  limit 1;
$$;

create or replace function calendario.meu_papel()
returns text
language sql
stable
security definer
set search_path = calendario, public
as $$
  select coalesce(nullif(permissions->>'role', ''), 'leitura')
  from calendario.members
  where member_user_id = auth.uid()
  limit 1;
$$;

create or replace function calendario.membro_pode_editar()
returns boolean
language sql
stable
security definer
set search_path = calendario, public
as $$
  select calendario.meu_papel() in ('editor', 'admin_equipe');
$$;

create or replace function calendario.membro_admin_equipe()
returns boolean
language sql
stable
security definer
set search_path = calendario, public
as $$
  select calendario.meu_papel() = 'admin_equipe';
$$;

grant execute on function calendario.meu_dono_id(), calendario.meu_papel(),
  calendario.membro_pode_editar(), calendario.membro_admin_equipe()
  to authenticated;

-- ── EVENTS: membro lê sempre o calendário do dono ──
drop policy if exists events_member_read on calendario.events;
create policy events_member_read on calendario.events
  for select
  using (user_id = calendario.meu_dono_id());

-- ── ACTIONS: mesma lógica ──
drop policy if exists actions_member_read on calendario.actions;
create policy actions_member_read on calendario.actions
  for select
  using (user_id = calendario.meu_dono_id());

-- ── MEMBERS: membro lê o próprio cadastro; admin_equipe gerencia a equipe ──
drop policy if exists members_self_read on calendario.members;
create policy members_self_read on calendario.members
  for select
  using (member_user_id = auth.uid());

drop policy if exists members_teamadmin on calendario.members;
create policy members_teamadmin on calendario.members
  for all
  using (owner_id = calendario.meu_dono_id() and calendario.membro_admin_equipe())
  with check (owner_id = calendario.meu_dono_id() and calendario.membro_admin_equipe());

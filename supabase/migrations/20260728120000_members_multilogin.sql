-- ============================================================================
-- MULTILOGIN — Fase 1: tabela de MEMBROS (equipe por dono de buffet)
-- ----------------------------------------------------------------------------
-- Cada dono (owner_id = auth.uid) cadastra membros da sua equipe.
-- Fase 1: membro é só nome/email (sem login). `member_user_id` fica null e será
-- preenchido na Fase 2, quando o membro virar uma conta real (auth.users.id).
-- `permissions` (jsonb) guardará, na Fase 2, o que o membro pode editar.
--
-- Aditivo: não altera nenhuma tabela existente.
-- ============================================================================

create table if not exists calendario.members (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null,                       -- dono que cadastrou (auth.uid)
  member_user_id uuid,                                -- conta real do membro (Fase 2)
  name           text not null,
  email          text,
  permissions    jsonb not null default '{}'::jsonb,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists idx_cal_members_owner       on calendario.members(owner_id);
create index if not exists idx_cal_members_member_user on calendario.members(member_user_id);

-- updated_at automático (reusa a função já existente do schema)
drop trigger if exists trg_members_updated on calendario.members;
create trigger trg_members_updated before update on calendario.members
  for each row execute function calendario.set_updated_at();

-- ----------------------------------------------------------------------------
-- RLS: o dono gerencia os próprios membros; admin gerencia os de todos.
-- (Políticas permissivas são combinadas por OR.)
-- ----------------------------------------------------------------------------
alter table calendario.members enable row level security;

drop policy if exists members_own on calendario.members;
create policy members_own on calendario.members for all to authenticated
  using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

drop policy if exists members_admin on calendario.members;
create policy members_admin on calendario.members for all to authenticated
  using (calendario.has_role(auth.uid(), 'admin'))
  with check (calendario.has_role(auth.uid(), 'admin'));

grant select, insert, update, delete on calendario.members to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- Painel admin precisa listar os buffets (donos). Hoje `profiles` só deixa cada
-- um ver o próprio; adiciona leitura de TODOS os perfis para admin.
-- ----------------------------------------------------------------------------
drop policy if exists profiles_admin_select on calendario.profiles;
create policy profiles_admin_select on calendario.profiles for select to authenticated
  using (calendario.has_role(auth.uid(), 'admin'));

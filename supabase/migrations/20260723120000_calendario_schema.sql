-- ============================================================================
-- SISTEMA REGRA 3 — SCHEMA `calendario`
-- Migrado do app "Calendário de ações para buffet 2026" (Lovable).
-- Reconstruído a partir do types.ts (estrutura) + migrations do calendário
-- (funções propagate_*, RLS). Modelo por-usuário (user_id = auth.uid()).
--
-- Aditivo: não altera as tabelas de precificação em `public`.
-- ============================================================================

create schema if not exists calendario;

-- Papéis do calendário (admin define modelos e propaga; user consome)
do $$ begin
  if not exists (
    select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
    where t.typname = 'app_role' and n.nspname = 'calendario'
  ) then
    create type calendario.app_role as enum ('admin', 'user');
  end if;
end $$;

-- updated_at automático
create or replace function calendario.set_updated_at()
returns trigger language plpgsql
set search_path = ''
as $$
begin new.updated_at = now(); return new; end;
$$;

-- ----------------------------------------------------------------------------
-- Tabelas
-- ----------------------------------------------------------------------------
create table if not exists calendario.action_categories (
  id         uuid primary key default gen_random_uuid(),
  key        text not null,
  label      text not null,
  sort_order integer not null default 0,
  active     boolean not null default true
);

create table if not exists calendario.events (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null,
  name               text not null,
  event_date         date not null,
  event_category     text,
  event_subcategory  text,
  sales_potential    text not null default 'Médio',
  suggestion         text,
  has_actions        boolean not null default false,
  hidden             boolean not null default false,
  is_user_created    boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists idx_cal_events_user on calendario.events(user_id);
create index if not exists idx_cal_events_date on calendario.events(event_date);

create table if not exists calendario.actions (
  id               uuid primary key default gen_random_uuid(),
  event_id         uuid not null references calendario.events(id) on delete cascade,
  user_id          uuid not null,
  category_key     text not null,
  what_to_do       text not null default '',
  days_to_delivery integer,
  delivery_date    date,
  status           text not null default 'Pendente',
  responsible      text default '',
  notes            text default '',
  hidden           boolean not null default false,
  is_user_created  boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists idx_cal_actions_event on calendario.actions(event_id);
create index if not exists idx_cal_actions_user on calendario.actions(user_id);

create table if not exists calendario.profiles (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null unique,
  name       text,
  email      text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists calendario.solutions (
  id         uuid primary key default gen_random_uuid(),
  title      text not null,
  content    text not null default '',
  link_url   text,
  image_url  text,
  video_url  text,
  sort_order integer not null default 0,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists calendario.user_roles (
  id      uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  role    calendario.app_role not null default 'user',
  unique (user_id, role)
);

-- ----------------------------------------------------------------------------
-- has_role: checa papel do usuário (SECURITY DEFINER evita recursão de RLS)
-- ----------------------------------------------------------------------------
create or replace function calendario.has_role(_user_id uuid, _role calendario.app_role)
returns boolean
language sql stable security definer
set search_path = calendario, public
as $$
  select exists (
    select 1 from calendario.user_roles where user_id = _user_id and role = _role
  );
$$;

-- ----------------------------------------------------------------------------
-- Triggers updated_at
-- ----------------------------------------------------------------------------
drop trigger if exists trg_events_updated   on calendario.events;
create trigger trg_events_updated   before update on calendario.events   for each row execute function calendario.set_updated_at();
drop trigger if exists trg_actions_updated  on calendario.actions;
create trigger trg_actions_updated  before update on calendario.actions  for each row execute function calendario.set_updated_at();
drop trigger if exists trg_profiles_updated on calendario.profiles;
create trigger trg_profiles_updated before update on calendario.profiles for each row execute function calendario.set_updated_at();
drop trigger if exists trg_solutions_updated on calendario.solutions;
create trigger trg_solutions_updated before update on calendario.solutions for each row execute function calendario.set_updated_at();

-- ----------------------------------------------------------------------------
-- RLS
-- ----------------------------------------------------------------------------
alter table calendario.action_categories enable row level security;
alter table calendario.events            enable row level security;
alter table calendario.actions           enable row level security;
alter table calendario.profiles          enable row level security;
alter table calendario.solutions         enable row level security;
alter table calendario.user_roles        enable row level security;

-- Categorias (referência): todos leem; só admin escreve
create policy cat_select on calendario.action_categories for select to authenticated using (true);
create policy cat_admin_ins on calendario.action_categories for insert to authenticated with check (calendario.has_role(auth.uid(),'admin'));
create policy cat_admin_upd on calendario.action_categories for update to authenticated using (calendario.has_role(auth.uid(),'admin'));
create policy cat_admin_del on calendario.action_categories for delete to authenticated using (calendario.has_role(auth.uid(),'admin'));

-- Eventos: cada usuário enxerga/edita os próprios (cópias vêm por propagação)
create policy events_own on calendario.events for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Ações: idem
create policy actions_own on calendario.actions for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Perfis: cada um vê/edita o próprio
create policy profiles_own on calendario.profiles for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Soluções: todos leem; só admin escreve
create policy sol_select on calendario.solutions for select to authenticated using (true);
create policy sol_admin_ins on calendario.solutions for insert to authenticated with check (calendario.has_role(auth.uid(),'admin'));
create policy sol_admin_upd on calendario.solutions for update to authenticated using (calendario.has_role(auth.uid(),'admin'));
create policy sol_admin_del on calendario.solutions for delete to authenticated using (calendario.has_role(auth.uid(),'admin'));

-- Papéis: cada um vê o próprio; só admin atribui/edita/remove
create policy roles_select_own on calendario.user_roles for select to authenticated using (auth.uid() = user_id);
create policy roles_admin_ins on calendario.user_roles for insert to authenticated with check (calendario.has_role(auth.uid(),'admin'));
create policy roles_admin_upd on calendario.user_roles for update to authenticated using (calendario.has_role(auth.uid(),'admin'));
create policy roles_admin_del on calendario.user_roles for delete to authenticated using (calendario.has_role(auth.uid(),'admin'));

-- ----------------------------------------------------------------------------
-- Provisionamento do calendário: cria profile + papel 'user' a cada novo login.
-- Trigger com nome PRÓPRIO para não colidir com on_auth_user_created (auth R3).
-- ----------------------------------------------------------------------------
create or replace function calendario.handle_new_user()
returns trigger language plpgsql security definer set search_path = calendario, public as $$
begin
  insert into calendario.profiles (user_id, name, email)
  values (new.id,
          coalesce(nullif(new.raw_user_meta_data->>'nome',''), new.email),
          new.email)
  on conflict (user_id) do nothing;

  insert into calendario.user_roles (user_id, role)
  values (new.id, 'user')
  on conflict (user_id, role) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_calendario on auth.users;
create trigger on_auth_user_created_calendario
  after insert on auth.users
  for each row execute function calendario.handle_new_user();

-- ----------------------------------------------------------------------------
-- Funções propagate_* (portadas do calendário; public.* -> calendario.*)
-- Todas SECURITY DEFINER e restritas a admin.
-- ----------------------------------------------------------------------------
create or replace function calendario.propagate_event_name(_old_name text, _event_date date, _new_name text)
returns void language plpgsql security definer set search_path = calendario, public as $$
begin
  if not calendario.has_role(auth.uid(),'admin') then raise exception 'Only admins can propagate changes'; end if;
  if length(_old_name) > 500 or length(_new_name) > 500 then raise exception 'Event name too long'; end if;
  update calendario.events set name = _new_name, updated_at = now()
  where name = _old_name and event_date = _event_date;
end; $$;

create or replace function calendario.propagate_suggestion(_event_name text, _event_date date, _suggestion text)
returns void language plpgsql security definer set search_path = calendario, public as $$
begin
  if not calendario.has_role(auth.uid(),'admin') then raise exception 'Only admins can propagate changes'; end if;
  if length(_suggestion) > 2000 then raise exception 'Suggestion too long'; end if;
  update calendario.events set suggestion = _suggestion, updated_at = now()
  where name = _event_name and event_date = _event_date;
end; $$;

create or replace function calendario.propagate_sales_potential(_event_name text, _event_date date, _sales_potential text)
returns void language plpgsql security definer set search_path = calendario, public as $$
begin
  if not calendario.has_role(auth.uid(),'admin') then raise exception 'Only admins can propagate changes'; end if;
  if _sales_potential not in ('Baixo','Médio','Alto') then raise exception 'Invalid sales potential value'; end if;
  update calendario.events set sales_potential = _sales_potential, updated_at = now()
  where name = _event_name and event_date = _event_date;
end; $$;

create or replace function calendario.propagate_category(_event_date date, _event_name text, _category text, _subcategory text)
returns void language plpgsql security definer set search_path = calendario, public as $$
begin
  if not calendario.has_role(auth.uid(),'admin') then raise exception 'Only admins can propagate changes'; end if;
  if length(_category) > 200 or length(_subcategory) > 200 then raise exception 'Category value too long'; end if;
  update calendario.events set event_category = _category, event_subcategory = _subcategory, updated_at = now()
  where event_date = _event_date and name = _event_name;
end; $$;

create or replace function calendario.propagate_has_actions(_event_name text, _event_date date, _has_actions boolean)
returns void language plpgsql security definer set search_path = calendario, public as $$
begin
  if not calendario.has_role(auth.uid(),'admin') then raise exception 'Only admins can propagate changes'; end if;
  update calendario.events set has_actions = _has_actions, updated_at = now()
  where name = _event_name and event_date = _event_date;
end; $$;

create or replace function calendario.propagate_event_date(_event_name text, _old_date date, _new_date date)
returns void language plpgsql security definer set search_path = calendario, public as $$
begin
  if not calendario.has_role(auth.uid(),'admin') then raise exception 'Only admins can propagate changes'; end if;
  update calendario.events set event_date = _new_date, updated_at = now()
  where name = _event_name and event_date = _old_date;
  update calendario.actions a set delivery_date = _new_date - a.days_to_delivery, updated_at = now()
  from calendario.events e
  where a.event_id = e.id and e.name = _event_name and e.event_date = _new_date and a.days_to_delivery is not null;
end; $$;

create or replace function calendario.propagate_new_action(_event_name text, _event_date date, _category_key text, _what_to_do text, _days_to_delivery integer)
returns void language plpgsql security definer set search_path = calendario, public as $$
declare _evt record; _delivery date;
begin
  if not calendario.has_role(auth.uid(),'admin') then raise exception 'Only admins can propagate changes'; end if;
  if length(_what_to_do) > 1000 or length(_category_key) > 200 then raise exception 'Input too long'; end if;
  for _evt in select id, user_id, event_date from calendario.events where name = _event_name and event_date = _event_date loop
    _delivery := _evt.event_date - _days_to_delivery;
    if not exists (select 1 from calendario.actions where event_id = _evt.id and category_key = _category_key and what_to_do = _what_to_do) then
      insert into calendario.actions (event_id, user_id, category_key, what_to_do, days_to_delivery, delivery_date, status)
      values (_evt.id, _evt.user_id, _category_key, _what_to_do, _days_to_delivery, _delivery, 'Pendente');
    end if;
  end loop;
end; $$;

create or replace function calendario.propagate_delete_action_category(_event_name text, _event_date date, _category_key text)
returns void language plpgsql security definer set search_path = calendario, public as $$
begin
  if not calendario.has_role(auth.uid(),'admin') then raise exception 'Only admins can propagate changes'; end if;
  delete from calendario.actions
  where category_key = _category_key
    and event_id in (select id from calendario.events where name = _event_name and event_date = _event_date);
end; $$;

create or replace function calendario.propagate_action_update(_event_name text, _event_date date, _category_key text, _old_what_to_do text, _new_what_to_do text, _days_to_delivery integer, _delivery_date date)
returns void language plpgsql security definer set search_path = calendario, public as $$
begin
  if not calendario.has_role(auth.uid(),'admin') then raise exception 'Only admins can propagate changes'; end if;
  if length(_new_what_to_do) > 1000 or length(_category_key) > 200 then raise exception 'Input too long'; end if;
  update calendario.actions a
  set what_to_do = _new_what_to_do, days_to_delivery = _days_to_delivery, delivery_date = _delivery_date, updated_at = now()
  from calendario.events e
  where a.event_id = e.id and e.name = _event_name and e.event_date = _event_date
    and a.category_key = _category_key and a.what_to_do = _old_what_to_do;
end; $$;

create or replace function calendario.propagate_new_event(_event_id uuid)
returns void language plpgsql security definer set search_path = calendario, public as $$
declare _admin_id uuid; _evt record; _usr record; _new_event_id uuid; _act record;
begin
  if not calendario.has_role(auth.uid(),'admin') then raise exception 'Only admins can propagate events'; end if;
  select * into _evt from calendario.events where id = _event_id;
  if not found then raise exception 'Event not found'; end if;
  _admin_id := _evt.user_id;
  for _usr in select user_id from calendario.profiles where user_id <> _admin_id loop
    insert into calendario.events (user_id, event_date, name, sales_potential, suggestion, has_actions, hidden, event_category, event_subcategory, is_user_created)
    values (_usr.user_id, _evt.event_date, _evt.name, _evt.sales_potential, _evt.suggestion, _evt.has_actions, _evt.hidden, _evt.event_category, _evt.event_subcategory, false)
    returning id into _new_event_id;
    for _act in select * from calendario.actions where event_id = _event_id loop
      insert into calendario.actions (event_id, user_id, category_key, what_to_do, days_to_delivery, delivery_date, status, hidden, is_user_created, responsible, notes)
      values (_new_event_id, _usr.user_id, _act.category_key, _act.what_to_do, _act.days_to_delivery, _act.delivery_date, 'Pendente', _act.hidden, false, '', '');
    end loop;
  end loop;
end; $$;

-- ----------------------------------------------------------------------------
-- Grants (RLS faz o controle fino). App acessa como 'authenticated'.
-- ----------------------------------------------------------------------------
grant usage on schema calendario to authenticated, anon, service_role;
grant select, insert, update, delete on all tables in schema calendario to authenticated;
grant select, insert, update, delete on all tables in schema calendario to service_role;
grant execute on all functions in schema calendario to authenticated, service_role;
-- funções propagate_* e handle_new_user não devem ser chamáveis por anon
revoke all on schema calendario from anon;
grant usage on schema calendario to anon;

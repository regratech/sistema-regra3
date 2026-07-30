-- ============================================================================
-- Ações padrão POR EVENTO SUGERIDO (ex.: a sequência própria da Páscoa).
-- Se o evento sugerido tiver ações próprias, elas são usadas ao publicar/semear;
-- senão, cai no pacote genérico da categoria/subcategoria (action_templates).
-- (Aplicada via MCP em 2026-07-30.)
-- ============================================================================

create table if not exists calendario.suggested_event_actions (
  id                 uuid primary key default gen_random_uuid(),
  suggested_event_id uuid not null references calendario.suggested_events(id) on delete cascade,
  category_key       text not null,
  what_to_do         text not null,
  days_to_delivery   integer,
  sort_order         integer not null default 0,
  editable           boolean not null default true,
  created_at         timestamptz not null default now()
);
create index if not exists idx_sugact_sugg on calendario.suggested_event_actions(suggested_event_id);

alter table calendario.suggested_event_actions enable row level security;

create policy sugact_select_visible on calendario.suggested_event_actions
  for select using (
    exists (select 1 from calendario.suggested_events se
            where se.id = suggested_event_id and se.visible = true)
  );
create policy sugact_admin on calendario.suggested_event_actions
  for all
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)))
  with check ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));

grant select, insert, update, delete on calendario.suggested_event_actions to authenticated;
grant all on calendario.suggested_event_actions to service_role;

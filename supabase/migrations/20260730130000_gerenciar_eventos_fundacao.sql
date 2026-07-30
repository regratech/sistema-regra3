-- ============================================================================
-- Aba "Gerenciar Eventos" (admin) — fundação:
-- 1) Categorias e subcategorias de EVENTO viram dados (antes fixas no código).
-- 2) action_templates.editable / actions.editable: quando false, o usuário só
--    muda o status da ação (Pendente/Iniciado/Concluído), sem editar conteúdo.
-- 3) suggested_events: catálogo central de eventos sugeridos pelo admin, com
--    visibilidade — alimenta o seed de usuários novos e a publicação em massa.
-- (Aplicada via MCP em 2026-07-30.)
-- ============================================================================

create table if not exists calendario.event_categories (
  key         text primary key,
  label       text not null,
  short_label text not null,
  color       text not null,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);

create table if not exists calendario.event_subcategories (
  id           uuid primary key default gen_random_uuid(),
  category_key text not null references calendario.event_categories(key) on update cascade on delete cascade,
  name         text not null,
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now(),
  unique (category_key, name)
);

alter table calendario.event_categories enable row level security;
alter table calendario.event_subcategories enable row level security;

create policy evcat_select on calendario.event_categories
  for select using (true);
create policy evcat_admin on calendario.event_categories
  for all
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)))
  with check ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));

create policy evsub_select on calendario.event_subcategories
  for select using (true);
create policy evsub_admin on calendario.event_subcategories
  for all
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)))
  with check ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));

grant select on calendario.event_categories, calendario.event_subcategories to authenticated;
grant all on calendario.event_categories, calendario.event_subcategories to service_role;

insert into calendario.event_categories (key, label, short_label, color, sort_order) values
  ('comemorativas',  'Ações Datas Comemorativas', 'Comemorativo',   '#C8912E', 1),
  ('relacionamento', 'Ações de Relacionamento',   'Relacionamento', '#3E7C86', 2),
  ('internas',       'Ações Internas',            'Interno',        '#B26E4A', 3)
on conflict (key) do nothing;

insert into calendario.event_subcategories (category_key, name, sort_order) values
  ('comemorativas',  'Principais',            1),
  ('comemorativas',  'Facultativas',          2),
  ('relacionamento', 'Workshop',              1),
  ('relacionamento', 'Degustação',            2),
  ('relacionamento', 'Eventos do Setor',      3),
  ('relacionamento', 'Prospecção',            4),
  ('internas',       'Lançamento de Produto', 1),
  ('internas',       'Abertura de Loja',      2)
on conflict (category_key, name) do nothing;

alter table calendario.action_templates
  add column if not exists editable boolean not null default true;
alter table calendario.actions
  add column if not exists editable boolean not null default true;

create table if not exists calendario.suggested_events (
  id                uuid primary key default gen_random_uuid(),
  name              text not null,
  event_date        date not null,
  sales_potential   text not null default 'Alto',
  event_category    text,
  event_subcategory text,
  suggestion        text,
  visible           boolean not null default true,
  created_at        timestamptz not null default now(),
  unique (name, event_date)
);

alter table calendario.suggested_events enable row level security;

create policy sugg_select_visible on calendario.suggested_events
  for select using (visible = true);
create policy sugg_admin on calendario.suggested_events
  for all
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)))
  with check ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));

grant select on calendario.suggested_events to authenticated;
grant all on calendario.suggested_events to service_role;

insert into calendario.suggested_events (name, event_date, sales_potential, event_category, event_subcategory, visible) values
  ('Páscoa',                                                    '2026-04-05', 'Alto', 'comemorativas', 'Principais', true),
  ('Dia das Mães',                                              '2026-05-10', 'Alto', 'comemorativas', 'Principais', true),
  ('Festa Junina',                                              '2026-06-13', 'Alto', 'comemorativas', 'Principais', true),
  ('Dia dos Pais',                                              '2026-08-09', 'Alto', 'comemorativas', 'Principais', true),
  ('Dia do Cliente / Semana do Consumidor / Mês do Consumidor', '2026-09-15', 'Alto', 'comemorativas', 'Principais', true),
  ('Black Friday',                                              '2026-11-27', 'Alto', 'comemorativas', 'Principais', true),
  ('Natal',                                                     '2026-12-24', 'Alto', 'comemorativas', 'Principais', true)
on conflict (name, event_date) do nothing;

-- Escrita nas tabelas novas: o RLS garante que SÓ admin passa; o grant de
-- tabela é pré-requisito para o RLS sequer ser avaliado.
grant insert, update, delete on calendario.event_categories to authenticated;
grant insert, update, delete on calendario.event_subcategories to authenticated;
grant insert, update, delete on calendario.suggested_events to authenticated;

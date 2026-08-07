-- ════════════════════════════════════════════════════════════════════════════
-- OPERAÇÕES — Módulo "Gerenciar Eventos" (execução dos eventos fechados)
-- ════════════════════════════════════════════════════════════════════════════
-- Espelha a mecânica de Ações de Vendas, mas para a OPERAÇÃO dos eventos:
-- o usuário cadastra um evento fechado (a "operação") e recebe o checklist de
-- blocos/ações que o admin padronizou para aquele TIPO de evento.
--
-- Decisões:
-- 1. Tudo em tabelas próprias (operacao_*), sem tocar no CRM (schema public)
--    nem nas tabelas de campanha (events/actions). O CRM ainda não entra aqui;
--    o nome do cliente é texto livre com sugestões por buffet.
-- 2. RLS idêntico ao de events/actions: dono tudo; membro lê o do dono;
--    admin_equipe edita tudo; editor atualiza SÓ as ações em que é o
--    responsável; admin do sistema tudo.
-- 3. Tipos de evento (Social, Corporativo, Encomenda…) são catálogo do admin:
--    o usuário só escolhe entre os ativos.

-- ── Tipos de evento ───────────────────────────────────────────────────────
create table if not exists calendario.operacao_tipos (
  key        text primary key,
  label      text not null,
  sort_order integer not null default 0,
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

insert into calendario.operacao_tipos (key, label, sort_order) values
  ('social',      'Social',      10),
  ('corporativo', 'Corporativo', 20),
  ('encomenda',   'Encomenda',   30)
on conflict (key) do nothing;

-- ── Operações (o evento fechado) ──────────────────────────────────────────
create table if not exists calendario.operacoes (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null,             -- dono do buffet (a equipe herda)
  name            text not null,
  event_date      date not null,
  tipo_key        text not null references calendario.operacao_tipos(key),
  cliente_nome    text not null default '',
  titulo_negocio  text not null default '',
  convidados      integer,
  valor_proposta  numeric(12,2),
  local_evento    text not null default '',
  responsible     text not null default '',  -- casa por nome com members
  notes           text not null default '',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists operacoes_user_idx on calendario.operacoes (user_id, event_date);

drop trigger if exists operacoes_touch on calendario.operacoes;
create trigger operacoes_touch before update on calendario.operacoes
  for each row execute function calendario.set_updated_at();

-- ── Ações de cada operação ────────────────────────────────────────────────
create table if not exists calendario.operacao_acoes (
  id               uuid primary key default gen_random_uuid(),
  operacao_id      uuid not null references calendario.operacoes(id) on delete cascade,
  user_id          uuid not null,
  bloco            text not null,
  what_to_do       text not null default '',
  days_to_delivery integer,
  delivery_date    date,
  status           text not null default 'Pendente',
  responsible      text not null default '',
  notes            text not null default '',
  sort_order       integer not null default 0,
  is_user_created  boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists operacao_acoes_op_idx   on calendario.operacao_acoes (operacao_id);
create index if not exists operacao_acoes_user_idx on calendario.operacao_acoes (user_id, delivery_date);

drop trigger if exists operacao_acoes_touch on calendario.operacao_acoes;
create trigger operacao_acoes_touch before update on calendario.operacao_acoes
  for each row execute function calendario.set_updated_at();

-- ── Padrões por tipo (o admin dita os blocos e ações) ─────────────────────
create table if not exists calendario.operacao_templates (
  id               uuid primary key default gen_random_uuid(),
  tipo_key         text not null references calendario.operacao_tipos(key) on delete cascade,
  bloco            text not null,
  what_to_do       text not null,
  days_to_delivery integer,
  sort_order       integer not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists operacao_templates_tipo_idx on calendario.operacao_templates (tipo_key, sort_order);

drop trigger if exists operacao_templates_touch on calendario.operacao_templates;
create trigger operacao_templates_touch before update on calendario.operacao_templates
  for each row execute function calendario.set_updated_at();

-- ── Clientes das operações (sugestões por buffet; NÃO é o CRM) ────────────
create table if not exists calendario.operacao_clientes (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null,
  nome       text not null,
  created_at timestamptz not null default now(),
  unique (owner_id, nome)
);

-- ── RLS ───────────────────────────────────────────────────────────────────
alter table calendario.operacao_tipos     enable row level security;
alter table calendario.operacoes          enable row level security;
alter table calendario.operacao_acoes     enable row level security;
alter table calendario.operacao_templates enable row level security;
alter table calendario.operacao_clientes  enable row level security;

-- Catálogos: todo logado lê; só admin escreve (mesmo padrão de event_categories).
drop policy if exists optipos_select on calendario.operacao_tipos;
create policy optipos_select on calendario.operacao_tipos
  for select to authenticated using (true);
drop policy if exists optipos_admin on calendario.operacao_tipos;
create policy optipos_admin on calendario.operacao_tipos
  for all to authenticated
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)))
  with check ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));

drop policy if exists optpl_select on calendario.operacao_templates;
create policy optpl_select on calendario.operacao_templates
  for select to authenticated using (true);
drop policy if exists optpl_admin on calendario.operacao_templates;
create policy optpl_admin on calendario.operacao_templates
  for all to authenticated
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)))
  with check ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));

-- Operações: mesmo desenho de events.
drop policy if exists operacoes_own on calendario.operacoes;
create policy operacoes_own on calendario.operacoes
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists operacoes_member_read on calendario.operacoes;
create policy operacoes_member_read on calendario.operacoes
  for select to authenticated
  using (user_id = (select calendario.meu_dono_id()));
drop policy if exists operacoes_member_admin_all on calendario.operacoes;
create policy operacoes_member_admin_all on calendario.operacoes
  for all to authenticated
  using (user_id = (select calendario.meu_dono_id()) and (select calendario.meu_papel()) = 'admin_equipe')
  with check (user_id = (select calendario.meu_dono_id()) and (select calendario.meu_papel()) = 'admin_equipe');
drop policy if exists operacoes_admin_all on calendario.operacoes;
create policy operacoes_admin_all on calendario.operacoes
  for all to authenticated
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)))
  with check ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));

-- Ações: mesmo desenho de actions (editor atualiza só as dele).
drop policy if exists opacoes_own on calendario.operacao_acoes;
create policy opacoes_own on calendario.operacao_acoes
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists opacoes_member_read on calendario.operacao_acoes;
create policy opacoes_member_read on calendario.operacao_acoes
  for select to authenticated
  using (user_id = (select calendario.meu_dono_id()));
drop policy if exists opacoes_member_admin_all on calendario.operacao_acoes;
create policy opacoes_member_admin_all on calendario.operacao_acoes
  for all to authenticated
  using (user_id = (select calendario.meu_dono_id()) and (select calendario.meu_papel()) = 'admin_equipe')
  with check (user_id = (select calendario.meu_dono_id()) and (select calendario.meu_papel()) = 'admin_equipe');
drop policy if exists opacoes_member_editor_update on calendario.operacao_acoes;
create policy opacoes_member_editor_update on calendario.operacao_acoes
  for update to authenticated
  using (user_id = (select calendario.meu_dono_id())
         and (select calendario.meu_papel()) = 'editor'
         and coalesce(responsible, '') = coalesce((select calendario.meu_nome()), ''))
  with check (user_id = (select calendario.meu_dono_id())
              and (select calendario.meu_papel()) = 'editor'
              and coalesce(responsible, '') = coalesce((select calendario.meu_nome()), ''));
drop policy if exists opacoes_admin_all on calendario.operacao_acoes;
create policy opacoes_admin_all on calendario.operacao_acoes
  for all to authenticated
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)))
  with check ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));

-- Clientes: dono e equipe leem/escrevem no espaço do buffet; admin tudo.
drop policy if exists opcli_buffet on calendario.operacao_clientes;
create policy opcli_buffet on calendario.operacao_clientes
  for all to authenticated
  using (owner_id = coalesce((select calendario.meu_dono_id()), (select auth.uid())))
  with check (owner_id = coalesce((select calendario.meu_dono_id()), (select auth.uid())));
drop policy if exists opcli_admin on calendario.operacao_clientes;
create policy opcli_admin on calendario.operacao_clientes
  for all to authenticated
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)))
  with check ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));

-- ── Grants ────────────────────────────────────────────────────────────────
grant select, insert, update, delete on calendario.operacao_tipos     to authenticated;
grant select, insert, update, delete on calendario.operacoes          to authenticated;
grant select, insert, update, delete on calendario.operacao_acoes     to authenticated;
grant select, insert, update, delete on calendario.operacao_templates to authenticated;
grant select, insert, update, delete on calendario.operacao_clientes  to authenticated;
revoke all on calendario.operacao_tipos     from anon;
revoke all on calendario.operacoes          from anon;
revoke all on calendario.operacao_acoes     from anon;
revoke all on calendario.operacao_templates from anon;
revoke all on calendario.operacao_clientes  from anon;

-- ── Grupos de acesso: as duas telas novas nascem liberadas no "Todos" ─────
update calendario.access_groups
set features = (
  select array_agg(distinct f)
  from unnest(features || array['operacoes', 'operacoes_acoes']) f
)
where slug = 'todos';

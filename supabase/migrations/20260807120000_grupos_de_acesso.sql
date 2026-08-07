-- ════════════════════════════════════════════════════════════════════════════
-- GRUPOS DE ACESSO — o que cada tipo de cliente enxerga no sistema
-- ════════════════════════════════════════════════════════════════════════════
-- Até aqui todo usuário comum via o sistema inteiro; a única distinção era
-- admin × usuário (calendario.user_roles) e o papel do membro dentro do buffet
-- (calendario.members.permissions).
--
-- Agora o administrador define GRUPOS (ex.: "Organização 2026") e marca em cada
-- um quais funcionalidades ficam liberadas. Cada buffet é colocado num grupo.
--
-- Três decisões importantes:
--
-- 1. O grupo é do DONO (buffet). Os membros da equipe herdam o grupo do dono —
--    dentro dele, o papel (leitura/editor/admin_equipe) continua valendo. Ou
--    seja: o grupo diz QUAIS TELAS a conta enxerga, o papel diz O QUE ela pode
--    fazer nas telas que enxerga.
-- 2. O vínculo mora em tabela própria (user_access_groups), NÃO em profiles:
--    a policy `profiles_own` deixa o usuário escrever no próprio perfil, e um
--    campo de permissão ali seria auto-promoção na mão do usuário.
-- 3. "Todos" e "Nenhum" são grupos de sistema (não podem ser apagados nem ter
--    as funcionalidades editadas). O admin cria quantas variações quiser entre
--    esses dois extremos.
--
-- As chaves de funcionalidade são as mesmas de src/lib/permissoes.ts.

-- ── Grupos ────────────────────────────────────────────────────────────────
create table if not exists calendario.access_groups (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  name        text not null,
  description text not null default '',
  features    text[] not null default '{}',
  -- Grupo de sistema: o admin não apaga nem mexe nas funcionalidades.
  is_system   boolean not null default false,
  -- Grupo aplicado a quem ainda não foi classificado (só um pode ser o padrão).
  is_default  boolean not null default false,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create unique index if not exists access_groups_um_padrao
  on calendario.access_groups (is_default) where is_default;

drop trigger if exists access_groups_touch on calendario.access_groups;
create trigger access_groups_touch before update on calendario.access_groups
  for each row execute function calendario.set_updated_at();

-- ── Vínculo usuário → grupo ───────────────────────────────────────────────
create table if not exists calendario.user_access_groups (
  user_id    uuid primary key,
  group_id   uuid not null references calendario.access_groups(id) on delete cascade,
  updated_at timestamptz not null default now()
);

create index if not exists user_access_groups_group_idx
  on calendario.user_access_groups (group_id);

drop trigger if exists user_access_groups_touch on calendario.user_access_groups;
create trigger user_access_groups_touch before update on calendario.user_access_groups
  for each row execute function calendario.set_updated_at();

-- ── Grupos iniciais ───────────────────────────────────────────────────────
-- "Todos" nasce como padrão: nada muda para quem já usa o sistema hoje.
insert into calendario.access_groups (slug, name, description, features, is_system, is_default, sort_order)
values
  ('todos', 'Todos',
   'Acesso completo a todas as funcionalidades do sistema.',
   array['eventos','proximas_acoes','crm','solucoes','meus_dados','equipe','assistente'],
   true, true, 0),
  ('nenhum', 'Nenhum',
   'Sem acesso a nenhuma funcionalidade. O usuário consegue entrar, mas não enxerga nenhuma tela.',
   array[]::text[],
   true, false, 99),
  ('organizacao-2026', 'Organização 2026',
   'Turma da Organização 2026: calendário de campanhas, próximas ações, dados do buffet e equipe.',
   array['eventos','proximas_acoes','meus_dados','equipe','assistente'],
   false, false, 10)
on conflict (slug) do nothing;

-- ── Leitura do acesso do usuário logado ───────────────────────────────────
-- Resolve na ordem: admin → tudo; grupo do dono; grupo padrão; nada.
create or replace function calendario.meu_grupo_id()
returns uuid
language sql
stable
security definer
set search_path to 'calendario'
as $$
  select coalesce(
    (select uag.group_id
       from calendario.user_access_groups uag
      where uag.user_id = coalesce(calendario.meu_dono_id(), auth.uid())),
    (select ag.id from calendario.access_groups ag where ag.is_default limit 1)
  );
$$;

-- Usada pelas policies: o admin passa sempre.
create or replace function calendario.tem_funcionalidade(p_key text)
returns boolean
language sql
stable
security definer
set search_path to 'calendario'
as $$
  select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)
      or exists (
        select 1
          from calendario.access_groups ag
         where ag.id = calendario.meu_grupo_id()
           and p_key = any (ag.features)
      );
$$;

-- Usada pelo app: nome do grupo + lista de funcionalidades numa única chamada.
create or replace function calendario.meu_acesso()
returns jsonb
language sql
stable
security definer
set search_path to 'calendario'
as $$
  select case
    when auth.uid() is null then null
    when calendario.has_role(auth.uid(), 'admin'::calendario.app_role)
      then jsonb_build_object('admin', true, 'grupo', 'Administrador', 'slug', 'admin',
                              'funcionalidades', to_jsonb(array[]::text[]))
    else coalesce(
      (select jsonb_build_object('admin', false, 'grupo_id', ag.id, 'grupo', ag.name,
                                 'slug', ag.slug, 'funcionalidades', to_jsonb(ag.features))
         from calendario.access_groups ag
        where ag.id = calendario.meu_grupo_id()),
      jsonb_build_object('admin', false, 'grupo', null, 'slug', null,
                         'funcionalidades', to_jsonb(array[]::text[]))
    )
  end;
$$;

-- ── RLS ───────────────────────────────────────────────────────────────────
alter table calendario.access_groups      enable row level security;
alter table calendario.user_access_groups enable row level security;

-- Qualquer usuário logado lê o catálogo de grupos (o app mostra o nome do grupo
-- e o admin monta a tela em cima dessa lista). Escrever, só admin.
drop policy if exists access_groups_leitura on calendario.access_groups;
create policy access_groups_leitura on calendario.access_groups
  for select to authenticated using (true);

drop policy if exists access_groups_admin on calendario.access_groups;
create policy access_groups_admin on calendario.access_groups
  for all to authenticated
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)))
  with check ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));

-- O usuário lê o próprio vínculo (e o do dono, quando é membro). Escrever, só admin.
drop policy if exists user_access_groups_proprio on calendario.user_access_groups;
create policy user_access_groups_proprio on calendario.user_access_groups
  for select to authenticated
  using (user_id = coalesce((select calendario.meu_dono_id()), (select auth.uid()))
         or user_id = (select auth.uid()));

drop policy if exists user_access_groups_admin on calendario.user_access_groups;
create policy user_access_groups_admin on calendario.user_access_groups
  for all to authenticated
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)))
  with check ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));

-- ── Grants ────────────────────────────────────────────────────────────────
grant select, insert, update, delete on calendario.access_groups      to authenticated;
grant select, insert, update, delete on calendario.user_access_groups to authenticated;
-- service_role: as Edge Functions (criar-usuario) leem o grupo e gravam o vínculo.
grant select, insert, update, delete on calendario.access_groups      to service_role;
grant select, insert, update, delete on calendario.user_access_groups to service_role;
revoke all on calendario.access_groups      from anon;
revoke all on calendario.user_access_groups from anon;

-- EXECUTE em função nova nasce liberado para PUBLIC — revogar só de `anon` não
-- adianta, o acesso continua chegando pelo papel PUBLIC.
revoke execute on function calendario.meu_grupo_id()           from public, anon;
revoke execute on function calendario.tem_funcionalidade(text) from public, anon;
revoke execute on function calendario.meu_acesso()             from public, anon;

grant execute on function calendario.meu_grupo_id()            to authenticated;
grant execute on function calendario.tem_funcionalidade(text)  to authenticated;
grant execute on function calendario.meu_acesso()              to authenticated;

-- Um grupo apagado não pode levar o vínculo a apontar para o vazio: o
-- `on delete cascade` remove o vínculo e o usuário volta ao grupo padrão.

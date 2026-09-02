-- CARGO da pessoa na equipe (Comercial, Marketing, Cozinha…), separado da
-- PERMISSÃO (leitura/editor/admin da equipe), que continua em members.permissions.
--
-- A lista é de cada buffet: o dono cria, renomeia e apaga os cargos que fazem
-- sentido para ele. Como é tabela e não texto solto no membro, renomear um
-- cargo já vale para todo mundo que está nele.
create table if not exists calendario.cargos (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users(id) on delete cascade,
  nome        text not null,
  ordem       int  not null default 0,
  created_at  timestamptz not null default now()
);

-- Dois cargos com o mesmo nome no mesmo buffet viram dúvida na hora de
-- classificar: o índice é por nome em minúsculas, então "Comercial" e
-- "comercial" contam como o mesmo.
create unique index if not exists cargos_owner_nome_key
  on calendario.cargos (owner_id, lower(nome));
create index if not exists cargos_owner_ordem_idx
  on calendario.cargos (owner_id, ordem);

alter table calendario.members
  add column if not exists cargo_id uuid references calendario.cargos(id) on delete set null;
create index if not exists members_cargo_idx on calendario.members (cargo_id);

alter table calendario.cargos enable row level security;

-- Mesmas regras da tabela de membros: admin do sistema, o dono do buffet, o
-- admin da equipe e, para LER, qualquer membro do mesmo dono (precisa ver o
-- nome do cargo dos colegas).
create policy cargos_admin on calendario.cargos for all
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)))
  with check ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));

create policy cargos_own on calendario.cargos for all
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create policy cargos_teamadmin on calendario.cargos for all
  using (owner_id = (select calendario.meu_dono_id()) and (select calendario.membro_admin_equipe()))
  with check (owner_id = (select calendario.meu_dono_id()) and (select calendario.membro_admin_equipe()));

create policy cargos_equipe_read on calendario.cargos for select
  using (owner_id = (select calendario.meu_dono_id()));

grant select, insert, update, delete on calendario.cargos to authenticated;

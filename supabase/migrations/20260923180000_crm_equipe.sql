-- Equipe do buffet no CRM: as pessoas que trabalham no evento e que quase
-- nunca têm login.
--
-- O sistema já tinha DUAS listas de gente, e nenhuma serve para isto:
--   calendario.members  a equipe COM login do app (o eixo é auth.users, e o
--                       cargo é um só);
--   public.usuario      o espelho do multilogin, com perfil único e sem
--                       telefone.
-- Garçom, bartender e copeiro não entram em nenhuma das duas: eles não acessam
-- o sistema, mudam de evento para evento e fazem MAIS DE UMA função (o mesmo
-- moço é bartender no casamento e garçom na degustação). Daí `funcoes` ser uma
-- lista, e não uma coluna só.
--
-- As tabelas do modelo dimensional antigo (dim_colaborador, dim_funcao_staff)
-- ficaram de fora de propósito: estão vazias, sem uma linha de código no app,
-- sem sobrenome e sem a ligação "as funções desta pessoa" (lá a função é por
-- evento). Reaproveitá-las seria ligar um módulo morto, não preencher campo.
set local lock_timeout = '5s';

create table if not exists public.crm_equipe (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresa(id) on delete restrict,
  nome        text not null,
  sobrenome   text,
  -- E.164, como em todo telefone do sistema (+5519999999999).
  telefone    text,
  email       text,
  /** O que a pessoa faz. Lista livre com sugestões na tela. */
  funcoes     text[] not null default '{}',
  /** Quanto recebe por evento. Serve para o custo de staff mais à frente. */
  diaria      numeric,
  observacoes text,
  ativo       boolean not null default true,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

comment on table public.crm_equipe is
  'Equipe de evento do buffet (garçom, bartender, copeiro...), com ou sem login no sistema.';

-- A tela lista por empresa e ordena por nome (nunca filtra por ativo no banco).
create index if not exists idx_crm_equipe_empresa on public.crm_equipe (empresa_id, nome);

-- O carimbo de atualizado_em é o mesmo das outras tabelas do CRM
-- (public.crm_touch, de 20260803121000): função nova seria uma cópia a mais
-- para manter, e sem o search_path travado que aquela já tem.
drop trigger if exists trg_crm_equipe_touch on public.crm_equipe;
create trigger trg_crm_equipe_touch before update on public.crm_equipe
  for each row execute function public.crm_touch();

-- ── RLS: as mesmas quatro políticas das outras tabelas do CRM ──
alter table public.crm_equipe enable row level security;
grant select, insert, update, delete on public.crm_equipe to authenticated;

drop policy if exists crm_leitura on public.crm_equipe;
create policy crm_leitura on public.crm_equipe for select to authenticated
  using (empresa_id = private.current_empresa_id());

drop policy if exists crm_escrita on public.crm_equipe;
create policy crm_escrita on public.crm_equipe for all to authenticated
  using (empresa_id = private.current_empresa_id() and private.pode_editar_crm())
  with check (empresa_id = private.current_empresa_id() and private.pode_editar_crm());

drop policy if exists crm_admin_leitura on public.crm_equipe;
create policy crm_admin_leitura on public.crm_equipe for select to authenticated
  using (private.e_admin());

drop policy if exists crm_admin_escrita on public.crm_equipe;
create policy crm_admin_escrita on public.crm_equipe for all to authenticated
  using (private.e_admin()) with check (private.e_admin());

-- Conferência (rodar à mão):
-- select count(*) from public.crm_equipe;                      -- 0 no começo
-- select polname from pg_policy p join pg_class c on c.oid = p.polrelid
--  where c.relname = 'crm_equipe';                             -- as quatro

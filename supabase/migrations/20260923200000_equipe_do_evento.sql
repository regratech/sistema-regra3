-- Quem da equipe trabalha NESTE evento.
--
-- Pedido do dono em 23/09/2026: "coloca opção para ele selecionar a equipe que
-- vai trabalhar nesse evento, pode ser colocado em qualquer fase do funil".
--
-- Por que tabela de ligação e não uma coluna de lista na lead_ficha: o buffet
-- vai querer saber em quantos eventos o fulano entrou (e, mais à frente, somar
-- diária para o custo de staff). Com array de uuid isso não tem integridade
-- nenhuma: a pessoa some do cadastro e o id fica órfão na lista, sem ninguém
-- para avisar.
--
-- "Qualquer fase do funil" é o que esta tabela já permite: ela se liga ao
-- negócio, não à etapa, e nada aqui olha etapa_funil.
set local lock_timeout = '5s';

-- Alvos das chaves compostas abaixo. São UNIQUE redundantes (id já é a chave
-- primária das duas tabelas), e existem só para o Postgres aceitar a FK que
-- leva a empresa junto.
alter table public.fato_lead  drop constraint if exists fato_lead_id_empresa;
alter table public.fato_lead  add  constraint fato_lead_id_empresa  unique (id, empresa_id);
alter table public.crm_equipe drop constraint if exists crm_equipe_id_empresa;
alter table public.crm_equipe add  constraint crm_equipe_id_empresa unique (id, empresa_id);

create table if not exists public.lead_equipe (
  id         uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresa(id) on delete restrict,
  lead_id    uuid not null,
  pessoa_id  uuid not null,
  criado_em  timestamptz not null default now(),
  -- A mesma pessoa não entra duas vezes no mesmo evento.
  constraint lead_equipe_sem_repetir unique (lead_id, pessoa_id),
  -- A empresa entra DENTRO da chave: assim o banco recusa escalar a pessoa de
  -- um buffet no evento de outro, que é o tipo de linha cruzada que já
  -- apareceu aqui antes e que o RLS sozinho não pega (ele confere a coluna
  -- empresa_id da linha, não de quem ela aponta).
  constraint lead_equipe_negocio_fk foreign key (lead_id, empresa_id)
    references public.fato_lead (id, empresa_id) on delete cascade,
  constraint lead_equipe_pessoa_fk foreign key (pessoa_id, empresa_id)
    references public.crm_equipe (id, empresa_id) on delete cascade
);

comment on table public.lead_equipe is
  'Escala: quais pessoas da crm_equipe trabalham em cada negócio/evento.';

-- Apagar o negócio leva a escala junto; apagar a PESSOA também, e é escolha:
-- a tela oferece desativar justamente para quem quer guardar o histórico.

-- A tela lê "quem está neste negócio", e o unique acima já cobre isso. O
-- índice abaixo é para o outro lado, "em que eventos esta pessoa está".
create index if not exists idx_lead_equipe_pessoa on public.lead_equipe (pessoa_id);

-- ── RLS: as mesmas quatro políticas das outras tabelas do CRM ──
alter table public.lead_equipe enable row level security;
grant select, insert, update, delete on public.lead_equipe to authenticated;

drop policy if exists crm_leitura on public.lead_equipe;
create policy crm_leitura on public.lead_equipe for select to authenticated
  using (empresa_id = private.current_empresa_id());

drop policy if exists crm_escrita on public.lead_equipe;
create policy crm_escrita on public.lead_equipe for all to authenticated
  using (empresa_id = private.current_empresa_id() and private.pode_editar_crm())
  with check (empresa_id = private.current_empresa_id() and private.pode_editar_crm());

drop policy if exists crm_admin_leitura on public.lead_equipe;
create policy crm_admin_leitura on public.lead_equipe for select to authenticated
  using (private.e_admin());

drop policy if exists crm_admin_escrita on public.lead_equipe;
create policy crm_admin_escrita on public.lead_equipe for all to authenticated
  using (private.e_admin()) with check (private.e_admin());

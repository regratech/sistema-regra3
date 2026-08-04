-- ════════════════════════════════════════════════════════════════════════════
-- CRM — Histórico de etapas do negócio
-- ════════════════════════════════════════════════════════════════════════════
-- `fato_lead` guarda só a etapa ATUAL e desde quando ela vale. Para responder
-- "quanto tempo esse negócio ficou em proposta?" ou "quantas vezes voltou para
-- negociação?", é preciso registrar cada passagem.
--
-- O registro é feito por GATILHO, não pela aplicação: assim vale para qualquer
-- caminho que mude a etapa — arrastar no kanban, editar no formulário, uma
-- correção via SQL — sem depender de ninguém lembrar de chamar a função.

create table if not exists public.fato_lead_etapa (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null references public.empresa(id) on delete cascade,
  lead_id      uuid not null references public.fato_lead(id) on delete cascade,
  etapa_de     text,                       -- null = entrada no funil
  etapa_para   text not null,
  motivo_perda text,
  ocorrida_em  timestamptz not null default now(),
  usuario_id   uuid references public.usuario(id) on delete set null
);

create index if not exists idx_lead_etapa_lead
  on public.fato_lead_etapa (lead_id, ocorrida_em);

-- ── Gatilhos ────────────────────────────────────────────────────────────────
create or replace function public.registrar_etapa_lead()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_usuario uuid;
begin
  select id into v_usuario from public.usuario where auth_user_id = auth.uid();

  if tg_op = 'INSERT' then
    insert into public.fato_lead_etapa
      (empresa_id, lead_id, etapa_de, etapa_para, motivo_perda, usuario_id)
    values (new.empresa_id, new.id, null, new.etapa_funil, new.motivo_perda, v_usuario);

  elsif new.etapa_funil is distinct from old.etapa_funil then
    insert into public.fato_lead_etapa
      (empresa_id, lead_id, etapa_de, etapa_para, motivo_perda, usuario_id)
    values (new.empresa_id, new.id, old.etapa_funil, new.etapa_funil, new.motivo_perda, v_usuario);
  end if;

  return new;
end;
$fn$;

drop trigger if exists trg_lead_etapa_insert on public.fato_lead;
create trigger trg_lead_etapa_insert after insert on public.fato_lead
  for each row execute function public.registrar_etapa_lead();

drop trigger if exists trg_lead_etapa_update on public.fato_lead;
create trigger trg_lead_etapa_update after update of etapa_funil on public.fato_lead
  for each row execute function public.registrar_etapa_lead();

-- ── RLS ─────────────────────────────────────────────────────────────────────
alter table public.fato_lead_etapa enable row level security;
grant select, insert, update, delete on public.fato_lead_etapa to authenticated;

drop policy if exists crm_leitura on public.fato_lead_etapa;
create policy crm_leitura on public.fato_lead_etapa for select to authenticated
  using (empresa_id = private.current_empresa_id());

drop policy if exists crm_escrita on public.fato_lead_etapa;
create policy crm_escrita on public.fato_lead_etapa for all to authenticated
  using (empresa_id = private.current_empresa_id() and private.pode_editar_crm())
  with check (empresa_id = private.current_empresa_id() and private.pode_editar_crm());

drop policy if exists crm_admin_leitura on public.fato_lead_etapa;
create policy crm_admin_leitura on public.fato_lead_etapa for select to authenticated
  using (private.e_admin());

drop policy if exists crm_admin_escrita on public.fato_lead_etapa;
create policy crm_admin_escrita on public.fato_lead_etapa for all to authenticated
  using (private.e_admin()) with check (private.e_admin());

-- ── Ponto de partida dos negócios que já existiam ───────────────────────────
-- Registra só o que se sabe de fato: em que etapa cada um está e desde quando.
-- As transições anteriores não foram gravadas em lugar nenhum e não têm como
-- ser reconstruídas — a trilha real começa a partir daqui.
insert into public.fato_lead_etapa (empresa_id, lead_id, etapa_de, etapa_para, motivo_perda, ocorrida_em)
select l.empresa_id, l.id, null, l.etapa_funil, l.motivo_perda, l.etapa_alterada_em
from public.fato_lead l
where not exists (
  select 1 from public.fato_lead_etapa h where h.lead_id = l.id
);

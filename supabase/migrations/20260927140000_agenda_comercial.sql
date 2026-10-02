-- Agenda comercial: compromissos com data e hora, ligados ao negócio do funil.
--
-- Até aqui o CRM só guardava "próxima ação" como texto e DATA em crm_interacao
-- (sem hora, sem responsável, sem status). A agenda nova tem hora de início e
-- de fim (timestamptz, sempre no instante certo; a tela monta no fuso -03:00),
-- responsável, status e baixa com resultado e próximo passo.
--
-- O que ela sustenta:
--   · a tela Agenda em Comercial (Hoje, Semana, Pedidos da IA e Lista);
--   · a regra do funil: confirmar degustação ou visita ao espaço de um negócio
--     em Qualificado leva o cartão para Degustação ou visita; faltar volta;
--   · o link de assinatura do celular (identificador fixo por compromisso e o
--     contador `sequencia`, que sobe a cada mudança que o celular precisa ver);
--   · depois, o tempo parado, os follow ups da cadência e o agendamento pela IA.
--
-- Tipo é o porquê (degustação, reunião, follow up...). Meio é o como
-- (ligação, WhatsApp, e-mail, presencial no buffet ou fora). O bloqueio de
-- horário vale só para o presencial: duas ligações no mesmo horário podem.
set local lock_timeout = '5s';

create table if not exists public.crm_compromisso (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references public.empresa(id) on delete restrict,
  inicio        timestamptz not null,
  fim           timestamptz not null,
  tipo          text not null check (tipo in (
                  'follow_up', 'degustacao_individual', 'degustacao_coletiva', 'visita_espaco',
                  'visita_tecnica', 'reuniao', 'entrega_amostra', 'prospeccao_parceiro')),
  meio          text not null check (meio in (
                  'ligacao', 'whatsapp', 'email', 'presencial_buffet', 'presencial_fora')),
  motivo        text,
  local         text,
  -- Com quem: um negócio, um cliente ou um fornecedor (parceiro é fornecedor
  -- com tipo parceiro). Pelo menos um, como em crm_interacao.
  lead_id       uuid references public.fato_lead(id) on delete cascade,
  cliente_id    uuid references public.dim_cliente(id) on delete cascade,
  fornecedor_id uuid references public.dim_fornecedor(id) on delete cascade,
  responsavel_usuario_id    uuid references public.usuario(id) on delete set null,
  participantes_usuario_ids uuid[] not null default '{}',
  -- Pessoas do cliente (degustação e visita)
  pessoas_cliente integer check (pessoas_cliente > 0),
  quem_decide     text,
  decisor_vem     boolean,
  restricoes      text[] not null default '{}',
  -- Pedido à cozinha (degustação e entrega de amostra)
  cozinha_precisa boolean not null default false,
  cozinha_o_que   text,
  cozinha_pessoas integer check (cozinha_pessoas > 0),
  -- Pacote de ações da degustação: as colunas nascem agora, a ligação com
  -- calendario.action_templates vem na entrega da degustação.
  pacote           text,
  pacote_evento_id uuid,
  origem  text not null default 'equipe' check (origem in ('ia', 'equipe', 'cadencia')),
  status  text not null default 'confirmado' check (status in (
            'solicitado', 'confirmado', 'realizado', 'nao_compareceu', 'cancelado')),
  confirmado_em  timestamptz,
  confirmado_por uuid references public.usuario(id) on delete set null,
  -- Baixa
  resultado     text,
  classificacao text check (classificacao in ('quente', 'morno', 'frio')),
  baixa_em      timestamptz,
  baixa_por     uuid references public.usuario(id) on delete set null,
  anterior_id   uuid references public.crm_compromisso(id) on delete set null,
  proximo_id    uuid references public.crm_compromisso(id) on delete set null,
  -- Follow up
  follow_up_seq text check (follow_up_seq in ('1', '2', 'final')),
  rascunho      text,
  -- Para o celular: sobe a cada mudança de horário, local, tipo, meio,
  -- motivo ou status (é o SEQUENCE do arquivo .ics).
  sequencia     integer not null default 0,
  cancelado_em  timestamptz,
  -- De onde veio, quando nasceu de uma próxima ação antiga de crm_interacao.
  interacao_id  uuid references public.crm_interacao(id) on delete set null,
  criado_por    uuid references public.usuario(id) on delete set null,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint crm_compromisso_horario_check check (fim > inicio),
  constraint crm_compromisso_alvo_check check (num_nonnulls(lead_id, cliente_id, fornecedor_id) >= 1)
);

comment on table public.crm_compromisso is
  'Agenda comercial: compromissos com data e hora (degustação, visita, reunião, follow up), ligados ao negócio, cliente ou fornecedor.';

create index if not exists idx_crm_compromisso_empresa on public.crm_compromisso (empresa_id, inicio);
create index if not exists idx_crm_compromisso_lead on public.crm_compromisso (lead_id, inicio) where lead_id is not null;
create index if not exists idx_crm_compromisso_responsavel on public.crm_compromisso (responsavel_usuario_id, inicio)
  where status in ('solicitado', 'confirmado');
create index if not exists idx_crm_compromisso_participantes on public.crm_compromisso using gin (participantes_usuario_ids);
create unique index if not exists uq_crm_compromisso_interacao on public.crm_compromisso (interacao_id)
  where interacao_id is not null;

drop trigger if exists trg_crm_compromisso_touch on public.crm_compromisso;
create trigger trg_crm_compromisso_touch before update on public.crm_compromisso
  for each row execute function public.crm_touch();

-- ── RLS: as mesmas quatro políticas das outras tabelas do CRM ──
alter table public.crm_compromisso enable row level security;
revoke all on public.crm_compromisso from anon;
grant select, insert, update, delete on public.crm_compromisso to authenticated;

drop policy if exists crm_leitura on public.crm_compromisso;
create policy crm_leitura on public.crm_compromisso for select to authenticated
  using (empresa_id = private.current_empresa_id());

drop policy if exists crm_escrita on public.crm_compromisso;
create policy crm_escrita on public.crm_compromisso for all to authenticated
  using (empresa_id = private.current_empresa_id() and private.pode_editar_crm())
  with check (empresa_id = private.current_empresa_id() and private.pode_editar_crm());

drop policy if exists crm_admin_leitura on public.crm_compromisso;
create policy crm_admin_leitura on public.crm_compromisso for select to authenticated
  using (private.e_admin());

drop policy if exists crm_admin_escrita on public.crm_compromisso;
create policy crm_admin_escrita on public.crm_compromisso for all to authenticated
  using (private.e_admin()) with check (private.e_admin());

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. PREPARO: carimbos, contador do celular e "tudo do mesmo buffet"
-- ═══════════════════════════════════════════════════════════════════════════
-- Security definer para conferir o buffet de verdade: pela RLS o admin
-- enxergaria o negócio de outro buffet e a checagem passaria.
create or replace function public.crm_compromisso_prepara()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  _meu uuid;
begin
  select id into _meu from public.usuario where auth_user_id = auth.uid() limit 1;

  if tg_op = 'INSERT' then
    new.criado_por := coalesce(new.criado_por, _meu);
    -- Pedido da IA nunca nasce confirmado: quem confirma é a equipe.
    if new.origem = 'ia' then
      new.status := 'solicitado';
    end if;
  else
    -- Compromisso não troca de buffet.
    new.empresa_id := old.empresa_id;
    if (new.inicio, new.fim, new.tipo, new.meio, coalesce(new.local, ''), coalesce(new.motivo, ''), new.status)
       is distinct from
       (old.inicio, old.fim, old.tipo, old.meio, coalesce(old.local, ''), coalesce(old.motivo, ''), old.status) then
      new.sequencia := old.sequencia + 1;
    end if;
  end if;

  -- Negócio preenche o cliente sozinho: a agenda mostra "com quem" sem outra consulta.
  if new.lead_id is not null and new.cliente_id is null then
    select cliente_id into new.cliente_id from public.fato_lead where id = new.lead_id;
  end if;

  if new.status = 'confirmado' and (tg_op = 'INSERT' or old.status is distinct from 'confirmado') then
    new.confirmado_em  := coalesce(new.confirmado_em, now());
    new.confirmado_por := coalesce(new.confirmado_por, _meu);
  end if;
  if new.status = 'cancelado' and (tg_op = 'INSERT' or old.status is distinct from 'cancelado') then
    new.cancelado_em := now();
  end if;
  if new.status in ('realizado', 'nao_compareceu')
     and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    new.baixa_em  := coalesce(new.baixa_em, now());
    new.baixa_por := coalesce(new.baixa_por, _meu);
  end if;

  if new.lead_id is not null and not exists (
    select 1 from public.fato_lead where id = new.lead_id and empresa_id = new.empresa_id) then
    raise exception 'O negócio escolhido não é deste buffet' using errcode = 'foreign_key_violation';
  end if;
  if new.cliente_id is not null and not exists (
    select 1 from public.dim_cliente where id = new.cliente_id and empresa_id = new.empresa_id) then
    raise exception 'O cliente escolhido não é deste buffet' using errcode = 'foreign_key_violation';
  end if;
  if new.fornecedor_id is not null and not exists (
    select 1 from public.dim_fornecedor where id = new.fornecedor_id and empresa_id = new.empresa_id) then
    raise exception 'O fornecedor escolhido não é deste buffet' using errcode = 'foreign_key_violation';
  end if;
  if new.responsavel_usuario_id is not null and not exists (
    select 1 from public.usuario where id = new.responsavel_usuario_id and empresa_id = new.empresa_id) then
    raise exception 'O responsável escolhido não é deste buffet' using errcode = 'foreign_key_violation';
  end if;
  if exists (
    select 1 from unnest(new.participantes_usuario_ids) p
     where not exists (select 1 from public.usuario u where u.id = p and u.empresa_id = new.empresa_id)) then
    raise exception 'Um dos participantes não é deste buffet' using errcode = 'foreign_key_violation';
  end if;

  return new;
end;
$fn$;

revoke execute on function public.crm_compromisso_prepara() from public, anon, authenticated;

-- Os gatilhos BEFORE rodam em ordem alfabética: prepara (1) antes do conflito (2).
drop trigger if exists trg_crm_compromisso_1_prepara on public.crm_compromisso;
create trigger trg_crm_compromisso_1_prepara
  before insert or update on public.crm_compromisso
  for each row execute function public.crm_compromisso_prepara();

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. CONFLITO: a mesma pessoa não está em dois lugares ao mesmo tempo
-- ═══════════════════════════════════════════════════════════════════════════
-- Vale para o presencial (no buffet ou fora) ainda por acontecer (solicitado
-- ou confirmado). A trava por responsável impede que dois salvamentos ao mesmo
-- tempo passem juntos. Faixa [inicio, fim): uma degustação das 14h às 16h e
-- outra das 16h às 17h não se chocam.
create or replace function public.crm_compromisso_conflito()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  _outro record;
begin
  if new.responsavel_usuario_id is null
     or new.meio not in ('presencial_buffet', 'presencial_fora')
     or new.status not in ('solicitado', 'confirmado') then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('crm_compromisso:' || new.responsavel_usuario_id::text, 0));

  select c.inicio, c.tipo, coalesce(cl.nome, f.nome) as com_quem
    into _outro
    from public.crm_compromisso c
    left join public.dim_cliente cl on cl.id = c.cliente_id
    left join public.dim_fornecedor f on f.id = c.fornecedor_id
   where c.responsavel_usuario_id = new.responsavel_usuario_id
     and c.empresa_id = new.empresa_id
     and c.id <> new.id
     and c.status in ('solicitado', 'confirmado')
     and c.meio in ('presencial_buffet', 'presencial_fora')
     and tstzrange(c.inicio, c.fim, '[)') && tstzrange(new.inicio, new.fim, '[)')
   order by c.inicio
   limit 1;

  if found then
    raise exception 'Esse horário já está ocupado: % em %',
      case _outro.tipo
        when 'follow_up' then 'follow up'
        when 'degustacao_individual' then 'degustação individual'
        when 'degustacao_coletiva' then 'degustação coletiva'
        when 'visita_espaco' then 'visita ao espaço'
        when 'visita_tecnica' then 'visita técnica'
        when 'reuniao' then 'reunião'
        when 'entrega_amostra' then 'entrega de amostra'
        else 'prospecção ou parceiro'
      end,
      to_char(_outro.inicio at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI')
      || coalesce(' com ' || _outro.com_quem, '')
      using errcode = 'exclusion_violation';
  end if;
  return new;
end;
$fn$;

revoke execute on function public.crm_compromisso_conflito() from public, anon, authenticated;

drop trigger if exists trg_crm_compromisso_2_conflito on public.crm_compromisso;
create trigger trg_crm_compromisso_2_conflito
  before insert or update of inicio, fim, meio, status, responsavel_usuario_id on public.crm_compromisso
  for each row execute function public.crm_compromisso_conflito();

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. REMARCAÇÃO: o horário antigo fica guardado
-- ═══════════════════════════════════════════════════════════════════════════
create table if not exists public.crm_compromisso_remarcacao (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresa(id) on delete cascade,
  compromisso_id uuid not null references public.crm_compromisso(id) on delete cascade,
  inicio_antigo  timestamptz not null,
  fim_antigo     timestamptz not null,
  inicio_novo    timestamptz not null,
  fim_novo       timestamptz not null,
  motivo         text,
  usuario_id     uuid references public.usuario(id) on delete set null,
  ocorrida_em    timestamptz not null default now()
);

create index if not exists idx_crm_compromisso_remarcacao on public.crm_compromisso_remarcacao (compromisso_id, ocorrida_em);

alter table public.crm_compromisso_remarcacao enable row level security;
revoke all on public.crm_compromisso_remarcacao from anon;
grant select, insert, update, delete on public.crm_compromisso_remarcacao to authenticated;

drop policy if exists crm_leitura on public.crm_compromisso_remarcacao;
create policy crm_leitura on public.crm_compromisso_remarcacao for select to authenticated
  using (empresa_id = private.current_empresa_id());

drop policy if exists crm_escrita on public.crm_compromisso_remarcacao;
create policy crm_escrita on public.crm_compromisso_remarcacao for all to authenticated
  using (empresa_id = private.current_empresa_id() and private.pode_editar_crm())
  with check (empresa_id = private.current_empresa_id() and private.pode_editar_crm());

drop policy if exists crm_admin_leitura on public.crm_compromisso_remarcacao;
create policy crm_admin_leitura on public.crm_compromisso_remarcacao for select to authenticated
  using (private.e_admin());

drop policy if exists crm_admin_escrita on public.crm_compromisso_remarcacao;
create policy crm_admin_escrita on public.crm_compromisso_remarcacao for all to authenticated
  using (private.e_admin()) with check (private.e_admin());

create or replace function public.crm_compromisso_registra_remarcacao()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $fn$
begin
  if new.inicio is distinct from old.inicio or new.fim is distinct from old.fim then
    insert into public.crm_compromisso_remarcacao
      (empresa_id, compromisso_id, inicio_antigo, fim_antigo, inicio_novo, fim_novo, usuario_id)
    values
      (new.empresa_id, new.id, old.inicio, old.fim, new.inicio, new.fim,
       (select id from public.usuario where auth_user_id = auth.uid() limit 1));
  end if;
  return null;
end;
$fn$;

revoke execute on function public.crm_compromisso_registra_remarcacao() from public, anon, authenticated;

drop trigger if exists trg_crm_compromisso_remarcacao on public.crm_compromisso;
create trigger trg_crm_compromisso_remarcacao
  after update of inicio, fim on public.crm_compromisso
  for each row execute function public.crm_compromisso_registra_remarcacao();

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. O FUNIL ANDA COM A AGENDA
-- ═══════════════════════════════════════════════════════════════════════════
-- Confirmar degustação (individual ou coletiva) ou visita ao espaço de um
-- negócio em Qualificado leva o cartão para Degustação ou visita. Em qualquer
-- outra etapa só registra. Roda com o direito de quem confirmou (a RLS de
-- fato_lead vale), e a passagem fica em fato_lead_etapa com o nome dele.
create or replace function public.crm_compromisso_move_negocio()
returns trigger
language plpgsql
set search_path to 'public'
as $fn$
begin
  if new.lead_id is not null
     and new.status = 'confirmado'
     and (tg_op = 'INSERT' or old.status is distinct from 'confirmado')
     and new.tipo in ('degustacao_individual', 'degustacao_coletiva', 'visita_espaco') then
    update public.fato_lead
       set etapa_funil = 'visita'
     where id = new.lead_id and etapa_funil = 'qualificado';
  end if;
  return null;
end;
$fn$;

revoke execute on function public.crm_compromisso_move_negocio() from public, anon, authenticated;

drop trigger if exists trg_crm_compromisso_move_negocio on public.crm_compromisso;
create trigger trg_crm_compromisso_move_negocio
  after insert or update of status on public.crm_compromisso
  for each row execute function public.crm_compromisso_move_negocio();

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. BAIXA: resultado e próximo passo numa transação só
-- ═══════════════════════════════════════════════════════════════════════════
-- _status: realizado ou nao_compareceu.
-- _proxima (opcional): {tipo, meio, inicio, fim, motivo, responsavel_usuario_id,
--   follow_up_seq}. O próximo compromisso nasce ligado ao anterior.
-- Realizado exige resultado e próximo passo, salvo: compromisso sem negócio,
-- negócio já em Fechado ou Perdido, ou outro compromisso futuro do mesmo
-- negócio já marcado.
-- Não compareceu numa degustação ou visita com o negócio em Degustação ou
-- visita devolve para Qualificado, salvo quando o negócio já tem outra
-- degustação ou visita confirmada à frente. Sem próximo passo informado e sem
-- outro compromisso futuro, cria o follow up de remarcar no próximo dia útil
-- às 10h.
-- Roda com o direito de quem dá a baixa: a RLS vale para tudo.
create or replace function public.crm_dar_baixa(
  _id uuid,
  _status text,
  _resultado text default null,
  _classificacao text default null,
  _proxima jsonb default null
)
returns uuid
language plpgsql
set search_path to 'public'
as $fn$
declare
  _c        public.crm_compromisso%rowtype;
  _etapa    text;
  _proximo  uuid;
  _dia      date;
  _inicio   timestamptz;
  _tem_futuro boolean;
begin
  if _status not in ('realizado', 'nao_compareceu') then
    raise exception 'A baixa é realizado ou não compareceu' using errcode = 'check_violation';
  end if;

  select * into _c from public.crm_compromisso where id = _id for update;
  if not found then
    raise exception 'Compromisso não encontrado' using errcode = 'no_data_found';
  end if;
  if _c.status not in ('solicitado', 'confirmado') then
    raise exception 'Esse compromisso já teve baixa ou foi cancelado' using errcode = 'check_violation';
  end if;

  if _c.lead_id is not null then
    select etapa_funil into _etapa from public.fato_lead where id = _c.lead_id;
  end if;

  if _status = 'realizado' then
    if nullif(btrim(coalesce(_resultado, '')), '') is null then
      raise exception 'Conte como foi antes de dar baixa' using errcode = 'check_violation';
    end if;
    select exists (
      select 1 from public.crm_compromisso o
       where o.lead_id = _c.lead_id and o.id <> _c.id
         and o.status in ('solicitado', 'confirmado') and o.inicio > now())
      into _tem_futuro;
    if _proxima is null
       and _c.lead_id is not null
       and coalesce(_etapa, '') not in ('fechado', 'perdido')
       and not coalesce(_tem_futuro, false) then
      raise exception 'Marque o próximo passo: todo negócio aberto precisa de um compromisso futuro'
        using errcode = 'check_violation';
    end if;
  end if;

  update public.crm_compromisso
     set status = _status,
         resultado = nullif(btrim(coalesce(_resultado, '')), ''),
         classificacao = _classificacao
   where id = _id;

  -- Faltou na degustação ou na visita: o negócio volta para Qualificado.
  if _status = 'nao_compareceu'
     and _etapa = 'visita'
     and _c.tipo in ('degustacao_individual', 'degustacao_coletiva', 'visita_espaco')
     and not exists (
       select 1 from public.crm_compromisso o
        where o.lead_id = _c.lead_id and o.id <> _c.id and o.status = 'confirmado'
          and o.tipo in ('degustacao_individual', 'degustacao_coletiva', 'visita_espaco')
          and o.inicio > now()) then
    update public.fato_lead set etapa_funil = 'qualificado' where id = _c.lead_id and etapa_funil = 'visita';
    if _proxima is null and not exists (
      select 1 from public.crm_compromisso o
       where o.lead_id = _c.lead_id and o.id <> _c.id
         and o.status in ('solicitado', 'confirmado') and o.inicio > now()) then
      _dia := (now() at time zone 'America/Sao_Paulo')::date + 1;
      while extract(isodow from _dia) in (6, 7) loop
        _dia := _dia + 1;
      end loop;
      _inicio := (_dia::text || ' 10:00:00-03')::timestamptz;
      _proxima := jsonb_build_object(
        'tipo', 'follow_up', 'meio', 'whatsapp',
        'inicio', _inicio, 'fim', _inicio + interval '15 minutes',
        'motivo', 'Remarcar: o cliente não compareceu');
    end if;
  end if;

  if _proxima is not null then
    insert into public.crm_compromisso
      (empresa_id, inicio, fim, tipo, meio, motivo, lead_id, cliente_id, fornecedor_id,
       responsavel_usuario_id, follow_up_seq, origem, status, anterior_id)
    values
      (_c.empresa_id,
       (_proxima->>'inicio')::timestamptz,
       coalesce((_proxima->>'fim')::timestamptz, (_proxima->>'inicio')::timestamptz + interval '15 minutes'),
       coalesce(_proxima->>'tipo', 'follow_up'),
       coalesce(_proxima->>'meio', 'whatsapp'),
       nullif(_proxima->>'motivo', ''),
       _c.lead_id, _c.cliente_id, _c.fornecedor_id,
       coalesce((_proxima->>'responsavel_usuario_id')::uuid, _c.responsavel_usuario_id),
       nullif(_proxima->>'follow_up_seq', ''),
       'equipe', 'confirmado', _c.id)
    returning id into _proximo;

    update public.crm_compromisso set proximo_id = _proximo where id = _id;
  end if;

  return _proximo;
end;
$fn$;

revoke execute on function public.crm_dar_baixa(uuid, text, text, text, jsonb) from public, anon;
grant execute on function public.crm_dar_baixa(uuid, text, text, text, jsonb) to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 6. LEITURAS: próximo passo de cada negócio e os eventos da Operação
-- ═══════════════════════════════════════════════════════════════════════════
create or replace view public.crm_proximo_compromisso
with (security_invoker = true) as
select distinct on (c.lead_id)
       c.lead_id, c.id, c.empresa_id, c.inicio, c.fim, c.tipo, c.meio, c.status,
       c.responsavel_usuario_id, c.follow_up_seq
  from public.crm_compromisso c
 where c.lead_id is not null and c.status in ('solicitado', 'confirmado')
 order by c.lead_id, c.inicio;

revoke all on public.crm_proximo_compromisso from anon;
grant select on public.crm_proximo_compromisso to authenticated;

-- Os eventos da Operação moram em calendario.operacoes pelo dono do buffet.
-- A Semana mostra em cinza, só para leitura, para ninguém marcar degustação em
-- dia de evento. _empresa nulo: o admin vendo todos os buffets.
create or replace function public.crm_eventos_operacao(_de date, _ate date, _empresa uuid default null)
returns table (id uuid, empresa_id uuid, nome text, data date, tipo_key text, lead_id uuid, hora_inicio time)
language sql
stable
security definer
set search_path to 'public'
as $fn$
  select o.id, e.id, o.name, o.event_date, o.tipo_key, o.lead_id, f.hora_inicio
    from calendario.operacoes o
    join public.empresa e on e.dono_user_id = o.user_id
    left join public.lead_ficha f on f.lead_id = o.lead_id
   where o.event_date between _de and _ate
     and (
       (_empresa is not null and e.id = _empresa
          and (e.id = private.current_empresa_id() or private.e_admin()))
       or (_empresa is null and private.e_admin())
     )
   order by o.event_date, f.hora_inicio nulls last;
$fn$;

revoke execute on function public.crm_eventos_operacao(date, date, uuid) from public, anon;
grant execute on function public.crm_eventos_operacao(date, date, uuid) to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 7. A PRÓXIMA AÇÃO DO HISTÓRICO VIRA COMPROMISSO
-- ═══════════════════════════════════════════════════════════════════════════
-- A aba Histórico do cliente (e o agente de WhatsApp) ainda anotam "próxima
-- ação" e "fazer até" em crm_interacao. Cada uma vira um follow up por
-- WhatsApp às 10h de Brasília, para aparecer na agenda, no cartão do funil e
-- no celular. As antigas vencidas ficam só no histórico (crm_interacao não
-- perde coluna nenhuma).
--
-- O responsável tem de ter login, senão o compromisso não aparece para
-- ninguém: vale o autor da interação quando ele entra no sistema e, se não
-- entra, o dono do buffet.
create or replace function public.crm_responsavel_com_login(_usuario uuid, _empresa uuid)
returns uuid
language sql
stable
security definer
set search_path to 'public'
as $fn$
  select coalesce(
    (select u.id from public.usuario u
      where u.id = _usuario and u.empresa_id = _empresa and u.auth_user_id is not null),
    (select u.id from public.usuario u
      where u.empresa_id = _empresa and u.perfil = 'dono' and u.auth_user_id is not null
      order by u.criado_em limit 1),
    _usuario);
$fn$;

revoke execute on function public.crm_responsavel_com_login(uuid, uuid) from public, anon, authenticated;

create or replace function public.crm_interacao_vira_compromisso()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $fn$
begin
  if new.proxima_acao_em is null
     or new.proxima_acao_em < (now() at time zone 'America/Sao_Paulo')::date then
    return null;
  end if;
  -- A interação vale mais que o compromisso: se ele não puder nascer, o
  -- histórico (e o agente de WhatsApp) grava assim mesmo e o aviso fica no log.
  begin
    insert into public.crm_compromisso
      (empresa_id, inicio, fim, tipo, meio, motivo, lead_id, cliente_id, fornecedor_id,
       responsavel_usuario_id, origem, status, interacao_id, criado_por)
    values
      (new.empresa_id,
       (new.proxima_acao_em::text || ' 10:00:00-03')::timestamptz,
       (new.proxima_acao_em::text || ' 10:15:00-03')::timestamptz,
       'follow_up', 'whatsapp', nullif(btrim(coalesce(new.proxima_acao, '')), ''),
       new.lead_id, new.cliente_id, new.fornecedor_id,
       public.crm_responsavel_com_login(new.usuario_id, new.empresa_id),
       'equipe', 'confirmado', new.id, new.usuario_id)
    on conflict (interacao_id) where interacao_id is not null do nothing;
  exception when others then
    raise warning 'A próxima ação da interação % não virou compromisso: %', new.id, sqlerrm;
  end;
  return null;
end;
$fn$;

revoke execute on function public.crm_interacao_vira_compromisso() from public, anon, authenticated;

drop trigger if exists trg_crm_interacao_vira_compromisso on public.crm_interacao;
create trigger trg_crm_interacao_vira_compromisso
  after insert on public.crm_interacao
  for each row execute function public.crm_interacao_vira_compromisso();

-- As que já existem, de hoje em diante.
insert into public.crm_compromisso
  (empresa_id, inicio, fim, tipo, meio, motivo, lead_id, cliente_id, fornecedor_id,
   responsavel_usuario_id, origem, status, interacao_id, criado_por)
select i.empresa_id,
       (i.proxima_acao_em::text || ' 10:00:00-03')::timestamptz,
       (i.proxima_acao_em::text || ' 10:15:00-03')::timestamptz,
       'follow_up', 'whatsapp', nullif(btrim(coalesce(i.proxima_acao, '')), ''),
       i.lead_id, i.cliente_id, i.fornecedor_id,
       public.crm_responsavel_com_login(i.usuario_id, i.empresa_id),
       'equipe', 'confirmado', i.id, i.usuario_id
  from public.crm_interacao i
 where i.proxima_acao_em >= (now() at time zone 'America/Sao_Paulo')::date
on conflict (interacao_id) where interacao_id is not null do nothing;

-- Conferência (rodar à mão):
-- select count(*) from public.crm_compromisso where interacao_id is not null;   -- as próximas ações futuras
-- dois presenciais do mesmo responsável sobrepostos: o segundo falha (23P01);
-- confirmar degustação de negócio em qualificado leva o cartão para visita.

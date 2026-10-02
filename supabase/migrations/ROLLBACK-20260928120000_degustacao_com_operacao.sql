-- Desfaz 20260928120000_degustacao_com_operacao.sql.
--
-- ATENÇÃO: apaga as degustações (crm_degustacao) e as operações de
-- degustação com o checklist delas. Os compromissos dos clientes ficam, sem a
-- ligação com a degustação. Coletiva com mais de um cliente continua na
-- agenda como compromissos soltos no mesmo horário.
set local lock_timeout = '5s';

-- 7. O celular volta a ler um compromisso por linha.
drop function if exists public.crm_agenda_feed_ler(text);

create function public.crm_agenda_feed_ler(_token_hash text)
returns table (
  situacao text,
  detalhe text,
  id uuid,
  inicio timestamptz,
  fim timestamptz,
  tipo text,
  meio text,
  status text,
  sequencia integer,
  atualizado_em timestamptz,
  local text,
  lead_id uuid,
  responsavel boolean,
  nome text,
  telefone text
)
language plpgsql
security definer
set search_path to ''
as $fn$
#variable_conflict use_column
declare
  _l            public.crm_agenda_link%rowtype;
  _claims_antes text := current_setting('request.jwt.claims', true);
  _sub_antes    text := current_setting('request.jwt.claim.sub', true);
  _empresa_hoje uuid;
  _tem_acesso   boolean;
begin
  if _token_hash is null or _token_hash !~ '^[0-9a-f]{64}$' then
    situacao := 'desconhecido';
    return next;
    return;
  end if;
  select * into _l from public.crm_agenda_link l where l.token_hash = _token_hash;
  if not found then
    situacao := 'desconhecido';
    return next;
    return;
  end if;
  if _l.revogado_em is not null then
    situacao := 'revogado';
    return next;
    return;
  end if;
  update public.crm_agenda_link l
     set ultimo_acesso_em = now(), acessos = l.acessos + 1
   where l.id = _l.id
     and (l.ultimo_acesso_em is null or l.ultimo_acesso_em < now() - interval '1 hour');
  _tem_acesso :=
    exists (
      select 1 from auth.users a
       where a.id = _l.auth_user_id
         and a.deleted_at is null
         and (a.banned_until is null or a.banned_until <= now()))
    and exists (
      select 1 from public.usuario u
       where u.id = _l.usuario_id and u.auth_user_id = _l.auth_user_id and u.empresa_id = _l.empresa_id);
  if _tem_acesso then
    perform set_config('request.jwt.claims',
      json_build_object('sub', _l.auth_user_id, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', _l.auth_user_id::text, true);
    _empresa_hoje := private.current_empresa_id();
    perform set_config('request.jwt.claims', coalesce(_claims_antes, ''), true);
    perform set_config('request.jwt.claim.sub', coalesce(_sub_antes, ''), true);
    _tem_acesso := coalesce(_empresa_hoje = _l.empresa_id, false);
  end if;
  if not _tem_acesso then
    situacao := 'sem_acesso';
    return next;
    return;
  end if;
  return query
    select 'ok'::text,
           _l.detalhe,
           c.id, c.inicio, c.fim, c.tipo, c.meio, c.status, c.sequencia, c.atualizado_em,
           case when _l.detalhe = 'completo' then c.local end,
           c.lead_id,
           coalesce(c.responsavel_usuario_id = _l.usuario_id, false),
           coalesce(cl.nome, f.nome, fl.titulo),
           case when _l.detalhe = 'completo' then coalesce(cl.telefone, f.telefone) end
      from public.crm_compromisso c
      left join public.dim_cliente cl on cl.id = c.cliente_id
      left join public.dim_fornecedor f on f.id = c.fornecedor_id
      left join public.fato_lead fl on fl.id = c.lead_id
     where c.empresa_id = _l.empresa_id
       and (c.responsavel_usuario_id = _l.usuario_id or _l.usuario_id = any (c.participantes_usuario_ids))
       and c.inicio >= now() - interval '30 days'
       and c.inicio <  now() + interval '180 days'
       and (_l.incluir_follow_up or c.tipo <> 'follow_up')
       and (
         (c.status = 'solicitado' and c.origem <> 'ia')
         or c.status in ('confirmado', 'realizado', 'nao_compareceu')
         or (c.status = 'cancelado' and coalesce(c.cancelado_em, c.atualizado_em) >= now() - interval '7 days')
       )
     order by c.inicio
     limit 500;
  if not found then
    situacao := 'ok';
    detalhe := _l.detalhe;
    return next;
  end if;
end;
$fn$;

revoke execute on function public.crm_agenda_feed_ler(text) from public, anon, authenticated;
grant execute on function public.crm_agenda_feed_ler(text) to service_role;

-- 6. Os eventos da Operação como eram.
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

-- 5. O compromisso sem a degustação.
drop trigger if exists trg_crm_compromisso_degustacao on public.crm_compromisso;
drop function if exists public.crm_compromisso_degustacao();
alter table public.crm_compromisso drop constraint if exists crm_compromisso_degustacao_check;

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
    if new.origem = 'ia' then
      new.status := 'solicitado';
    end if;
  else
    new.empresa_id := old.empresa_id;
    if (new.inicio, new.fim, new.tipo, new.meio, coalesce(new.local, ''), coalesce(new.motivo, ''), new.status)
       is distinct from
       (old.inicio, old.fim, old.tipo, old.meio, coalesce(old.local, ''), coalesce(old.motivo, ''), old.status) then
      new.sequencia := old.sequencia + 1;
    end if;
  end if;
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

drop trigger if exists trg_crm_compromisso_2_conflito on public.crm_compromisso;
create trigger trg_crm_compromisso_2_conflito
  before insert or update of inicio, fim, meio, status, responsavel_usuario_id on public.crm_compromisso
  for each row execute function public.crm_compromisso_conflito();

-- 2, 3 e 4. A degustação, a operação dela e os gatilhos.
drop view if exists public.crm_degustacao_com_vagas;

-- As operações de degustação saem com o checklist (cascata nas ações).
delete from calendario.operacoes
 where tipo_key in ('degustacao_individual', 'degustacao_coletiva');

alter table public.crm_compromisso drop constraint if exists crm_compromisso_degustacao_fkey;
drop index if exists public.idx_crm_compromisso_degustacao;
alter table public.crm_compromisso disable trigger user;
update public.crm_compromisso set degustacao_id = null where degustacao_id is not null;
alter table public.crm_compromisso enable trigger user;
do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'crm_compromisso' and column_name = 'degustacao_id') then
    alter table public.crm_compromisso rename column degustacao_id to pacote_evento_id;
  end if;
end $$;

drop table if exists public.crm_degustacao;
drop function if exists public.crm_degustacao_prepara();
drop function if exists public.crm_degustacao_conflito();
drop function if exists public.crm_degustacao_depois();
drop function if exists public.crm_degustacao_abrir_operacao(uuid);
drop function if exists private.crm_degustacao_abre_operacao(uuid);
drop function if exists private.crm_degustacao_nome(uuid);
drop function if exists private.crm_quando_falado(timestamptz);

-- 1. As colunas do pacote voltam a ser só do Calendário, e os tipos saem.
drop trigger if exists trg_acao_coluna_do_pacote_da_operacao on calendario.acao_colunas;
drop function if exists calendario.acao_coluna_do_pacote_da_operacao();

-- A trava das Ações padrão volta a chegar só aos eventos do Calendário.
create or replace function calendario.propagate_trava_acao(
  _event_category text, _event_subcategory text, _category_key text, _what_to_do text,
  _editable boolean, _hideable boolean)
returns integer
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $fn$
declare _n integer;
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Only admins can propagate changes';
  end if;

  update calendario.actions a
     set editable = _editable,
         hideable = _hideable,
         hidden   = case when _editable = false or _hideable = false then false else a.hidden end
    from calendario.events e
   where e.id = a.event_id
     and e.event_category = _event_category
     and e.event_subcategory = _event_subcategory
     and a.category_key = _category_key
     and a.what_to_do = _what_to_do
     and coalesce(a.is_user_created, false) = false
     and (a.editable is distinct from _editable
       or a.hideable is distinct from _hideable
       or ((_editable = false or _hideable = false) and a.hidden));
  get diagnostics _n = row_count;
  return _n;
end;
$fn$;

update calendario.acao_colunas
   set escopo = 'campanha'
 where pacote_categoria = 'relacionamento'
   and pacote_subcategoria in ('Degustação individual', 'Degustação coletiva');
alter table calendario.acao_colunas drop constraint if exists acao_colunas_evento_bate_modulo;
alter table calendario.acao_colunas add constraint acao_colunas_evento_bate_modulo check (
  (suggested_event_id is null or escopo = 'campanha')
  and (pacote_categoria is null or escopo = 'campanha')
  and (evento_id is null or escopo = 'campanha')
  and (operacao_tipo_key is null or escopo = 'operacao'));

drop trigger if exists trg_operacao_tipo_da_agenda on calendario.operacao_tipos;
drop function if exists calendario.operacao_tipo_da_agenda();
delete from calendario.operacao_tipos where key in ('degustacao_individual', 'degustacao_coletiva');
alter table calendario.operacao_tipos drop constraint if exists operacao_tipos_pacote_fkey;
alter table calendario.operacao_tipos drop constraint if exists operacao_tipos_pacote_completo;
alter table calendario.operacao_tipos
  drop column if exists pacote_subcategoria,
  drop column if exists pacote_categoria;

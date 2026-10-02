-- A degustação como evento da agenda, com vagas, e a operação dela.
--
-- Até aqui cada degustação era um compromisso de um negócio. Agora ela é uma
-- linha própria (public.crm_degustacao) com dia, hora, local, responsável e
-- vagas, e cada cliente entra nela com o SEU compromisso, ligado por
-- crm_compromisso.degustacao_id. É o que deixa a coletiva de 03/10 às 14h
-- receber oito clientes: o funil de cada negócio anda sozinho e a baixa
-- (veio, faltou) é de cada um.
--
--   coletiva    nasce pela agenda ("Nova degustação coletiva"), com vagas; a
--               degustação manda no horário, no local e no responsável, e os
--               compromissos dos clientes seguem ela. Remarcar ou cancelar é
--               da degustação inteira.
--   individual  nasce sozinha quando se marca um compromisso de degustação
--               individual (uma vaga); aqui é o compromisso que manda e a
--               degustação acompanha.
--
-- Cada degustação abre UMA operação em Operações (tipos novos
-- degustacao_individual e degustacao_coletiva), com o checklist do pacote que
-- já mora nas Ações padrão do Calendário (Relacionamento: 30 e 38 ações, com
-- Função e Quando). A coletiva abre ao ser criada; a individual, quando o
-- compromisso fica confirmado. Cancelar a degustação apaga a operação.
--
-- A operação da degustação NÃO leva negócio nem cliente (lead_id e cliente_id
-- ficam nulos): com eles ela entraria nas regras do evento vendido (bandeja
-- Do funil, "fechado não volta", faturamento). Quem liga os dois é
-- crm_degustacao.operacao_id. Ela nasce pelo banco (security definer) porque
-- o vendedor marca degustação mas não tem permissão de criar operação.
set local lock_timeout = '5s';

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. OS TIPOS DE OPERAÇÃO DA DEGUSTAÇÃO, LIGADOS AO PACOTE
-- ═══════════════════════════════════════════════════════════════════════════
alter table calendario.operacao_tipos
  add column if not exists pacote_categoria text,
  add column if not exists pacote_subcategoria text;

alter table calendario.operacao_tipos drop constraint if exists operacao_tipos_pacote_completo;
alter table calendario.operacao_tipos add constraint operacao_tipos_pacote_completo
  check ((pacote_categoria is null) = (pacote_subcategoria is null));

alter table calendario.operacao_tipos drop constraint if exists operacao_tipos_pacote_fkey;
alter table calendario.operacao_tipos add constraint operacao_tipos_pacote_fkey
  foreign key (pacote_categoria, pacote_subcategoria)
  references calendario.event_subcategories (category_key, name)
  on update cascade on delete restrict;

comment on column calendario.operacao_tipos.pacote_subcategoria is
  'Tipo ligado a um pacote das Ações padrão do Calendário: o checklist sai de action_templates. É o que marca a operação de degustação.';

insert into calendario.operacao_tipos (key, label, sort_order, active, color, pacote_categoria, pacote_subcategoria)
values
  ('degustacao_individual', 'Degustação individual', 90, true, '#8A6420', 'relacionamento', 'Degustação individual'),
  ('degustacao_coletiva',   'Degustação coletiva',   91, true, '#8C5638', 'relacionamento', 'Degustação coletiva')
on conflict (key) do update
  set pacote_categoria = excluded.pacote_categoria,
      pacote_subcategoria = excluded.pacote_subcategoria;

-- O tipo da degustação é da agenda: sem ele a agenda criaria operação sem
-- checklist. Nome e cor podem mudar; apagar, desligar ou trocar a chave, não.
create or replace function calendario.operacao_tipo_da_agenda()
returns trigger
language plpgsql
set search_path to 'calendario'
as $fn$
begin
  if tg_op = 'DELETE' then
    if old.pacote_subcategoria is not null then
      raise exception 'O tipo % é da agenda comercial e não pode ser excluído', old.label
        using errcode = 'check_violation';
    end if;
    return old;
  end if;
  -- Trocar o pacote só vale quando vem da cascata da FK (renomearam a
  -- subcategoria ou a categoria nas Ações padrão): o par novo já existe e o
  -- velho não existe mais.
  if old.pacote_subcategoria is not null and (
       new.key is distinct from old.key
       or new.active is distinct from true
       or new.pacote_subcategoria is null
       or ((new.pacote_categoria, new.pacote_subcategoria) is distinct from (old.pacote_categoria, old.pacote_subcategoria)
           and (exists (select 1 from calendario.event_subcategories s
                         where s.category_key = old.pacote_categoria and s.name = old.pacote_subcategoria)
                or not exists (select 1 from calendario.event_subcategories s
                                where s.category_key = new.pacote_categoria and s.name = new.pacote_subcategoria)))) then
    raise exception 'O tipo % é da agenda comercial: só o nome e a cor podem mudar', old.label
      using errcode = 'check_violation';
  end if;
  return new;
end;
$fn$;

revoke execute on function calendario.operacao_tipo_da_agenda() from public, anon, authenticated;

drop trigger if exists trg_operacao_tipo_da_agenda on calendario.operacao_tipos;
create trigger trg_operacao_tipo_da_agenda
  before update or delete on calendario.operacao_tipos
  for each row execute function calendario.operacao_tipo_da_agenda();

-- Função, Quando e Resultado do pacote aparecem também no checklist da
-- operação: a coluna do pacote passa a valer nos dois módulos. Os ids não
-- mudam, então o campos_extras copiado do pacote já cai na coluna certa.
alter table calendario.acao_colunas drop constraint if exists acao_colunas_evento_bate_modulo;
alter table calendario.acao_colunas add constraint acao_colunas_evento_bate_modulo check (
  (suggested_event_id is null or escopo = 'campanha')
  and (pacote_categoria is null or escopo in ('campanha', 'ambos'))
  and (evento_id is null or escopo = 'campanha')
  and (operacao_tipo_key is null or escopo = 'operacao'));

update calendario.acao_colunas
   set escopo = 'ambos'
 where pacote_categoria = 'relacionamento'
   and pacote_subcategoria in ('Degustação individual', 'Degustação coletiva');

-- A tela das Ações padrão grava 'campanha' em toda coluna de pacote. Na do
-- pacote de um tipo de operação (as degustações), isso tiraria a coluna do
-- checklist da operação: aqui ela continua valendo nos dois.
create or replace function calendario.acao_coluna_do_pacote_da_operacao()
returns trigger
language plpgsql
security definer
set search_path to ''
as $fn$
begin
  if new.pacote_categoria is not null and new.escopo = 'campanha' and exists (
    select 1 from calendario.operacao_tipos t
     where t.pacote_categoria = new.pacote_categoria and t.pacote_subcategoria = new.pacote_subcategoria) then
    new.escopo := 'ambos';
  end if;
  return new;
end;
$fn$;

revoke execute on function calendario.acao_coluna_do_pacote_da_operacao() from public, anon, authenticated;

drop trigger if exists trg_acao_coluna_do_pacote_da_operacao on calendario.acao_colunas;
create trigger trg_acao_coluna_do_pacote_da_operacao
  before insert or update of escopo, pacote_categoria, pacote_subcategoria on calendario.acao_colunas
  for each row execute function calendario.acao_coluna_do_pacote_da_operacao();

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. A DEGUSTAÇÃO
-- ═══════════════════════════════════════════════════════════════════════════
create table if not exists public.crm_degustacao (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references public.empresa(id) on delete restrict,
  tipo          text not null check (tipo in ('degustacao_individual', 'degustacao_coletiva')),
  inicio        timestamptz not null,
  fim           timestamptz not null,
  meio          text not null default 'presencial_buffet' check (meio in (
                  'ligacao', 'whatsapp', 'email', 'presencial_buffet', 'presencial_fora')),
  local         text,
  responsavel_usuario_id    uuid references public.usuario(id) on delete set null,
  participantes_usuario_ids uuid[] not null default '{}',
  vagas         integer not null default 1 check (vagas between 1 and 200),
  status        text not null default 'ativa' check (status in ('ativa', 'cancelada')),
  cancelado_em  timestamptz,
  observacoes   text,
  -- Para o celular: sobe a cada mudança do horário, do status e da lista de
  -- clientes (é o SEQUENCE do evento da coletiva no .ics).
  sequencia     integer not null default 0,
  operacao_id   uuid references calendario.operacoes(id) on delete set null,
  criado_por    uuid references public.usuario(id) on delete set null,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint crm_degustacao_horario_check check (fim > inicio),
  constraint crm_degustacao_individual_uma_vaga check (tipo <> 'degustacao_individual' or vagas = 1)
);

comment on table public.crm_degustacao is
  'Degustação da agenda comercial (individual ou coletiva, com vagas). Cada cliente entra com um compromisso (crm_compromisso.degustacao_id) e a degustação abre uma operação em Operações.';

create index if not exists idx_crm_degustacao_empresa on public.crm_degustacao (empresa_id, inicio);
create index if not exists idx_crm_degustacao_responsavel on public.crm_degustacao (responsavel_usuario_id, inicio)
  where status = 'ativa';
create unique index if not exists uq_crm_degustacao_operacao on public.crm_degustacao (operacao_id)
  where operacao_id is not null;

drop trigger if exists trg_crm_degustacao_touch on public.crm_degustacao;
create trigger trg_crm_degustacao_touch before update on public.crm_degustacao
  for each row execute function public.crm_touch();

alter table public.crm_degustacao enable row level security;
revoke all on public.crm_degustacao from anon;
-- Sem delete: degustação se cancela, e o histórico dos clientes fica. Quem
-- usa a tela grava só o que a tela mostra: operacao_id, sequencia e os
-- carimbos são do banco (com operacao_id livre, o vendedor ligava a
-- degustação a qualquer operação, e cancelar apagava essa operação).
revoke all on public.crm_degustacao from authenticated;
grant select on public.crm_degustacao to authenticated;
grant insert (empresa_id, tipo, inicio, fim, meio, local, responsavel_usuario_id,
              participantes_usuario_ids, vagas, status, observacoes)
  on public.crm_degustacao to authenticated;
grant update (inicio, fim, meio, local, responsavel_usuario_id,
              participantes_usuario_ids, vagas, status, observacoes)
  on public.crm_degustacao to authenticated;

drop policy if exists crm_leitura on public.crm_degustacao;
create policy crm_leitura on public.crm_degustacao for select to authenticated
  using (empresa_id = private.current_empresa_id());

drop policy if exists crm_escrita on public.crm_degustacao;
create policy crm_escrita on public.crm_degustacao for all to authenticated
  using (empresa_id = private.current_empresa_id() and private.pode_editar_crm())
  with check (empresa_id = private.current_empresa_id() and private.pode_editar_crm());

drop policy if exists crm_admin_leitura on public.crm_degustacao;
create policy crm_admin_leitura on public.crm_degustacao for select to authenticated
  using (private.e_admin());

drop policy if exists crm_admin_escrita on public.crm_degustacao;
create policy crm_admin_escrita on public.crm_degustacao for all to authenticated
  using (private.e_admin()) with check (private.e_admin());

-- Os clientes de cada degustação: pacote_evento_id estava reservado para
-- isto e nunca foi usado (conferido: nenhuma linha preenchida).
do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'crm_compromisso' and column_name = 'pacote_evento_id') then
    alter table public.crm_compromisso rename column pacote_evento_id to degustacao_id;
  end if;
end $$;

alter table public.crm_compromisso drop constraint if exists crm_compromisso_degustacao_fkey;
alter table public.crm_compromisso add constraint crm_compromisso_degustacao_fkey
  foreign key (degustacao_id) references public.crm_degustacao(id) on delete restrict;
create index if not exists idx_crm_compromisso_degustacao on public.crm_compromisso (degustacao_id)
  where degustacao_id is not null;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. A OPERAÇÃO DA DEGUSTAÇÃO
-- ═══════════════════════════════════════════════════════════════════════════
/** "03/10 14h" ou "03/10 14h30", em Brasília. */
create or replace function private.crm_quando_falado(_t timestamptz)
returns text
language sql
immutable
set search_path to ''
as $fn$
  select to_char(_t at time zone 'America/Sao_Paulo', 'DD/MM') || ' '
      || to_char(_t at time zone 'America/Sao_Paulo', 'FMHH24') || 'h'
      || case when to_char(_t at time zone 'America/Sao_Paulo', 'MI') = '00' then ''
              else to_char(_t at time zone 'America/Sao_Paulo', 'MI') end;
$fn$;

revoke execute on function private.crm_quando_falado(timestamptz) from public, anon, authenticated;

-- O nome da operação: "Degustação coletiva · 03/10 14h" ou "Degustação
-- individual · Ana · 03/10 14h" (o primeiro cliente marcado nela).
create or replace function private.crm_degustacao_nome(_degustacao uuid)
returns text
language plpgsql
stable
security definer
set search_path to ''
as $fn$
declare
  _d    public.crm_degustacao%rowtype;
  _quem text;
begin
  select * into _d from public.crm_degustacao where id = _degustacao;
  if not found then
    return null;
  end if;
  if _d.tipo = 'degustacao_coletiva' then
    return 'Degustação coletiva · ' || private.crm_quando_falado(_d.inicio);
  end if;
  select coalesce(cl.nome, l.titulo) into _quem
    from public.crm_compromisso c
    left join public.dim_cliente cl on cl.id = c.cliente_id
    left join public.fato_lead l on l.id = c.lead_id
   where c.degustacao_id = _d.id
   order by c.criado_em
   limit 1;
  return 'Degustação individual · ' || coalesce(_quem || ' · ', '') || private.crm_quando_falado(_d.inicio);
end;
$fn$;

revoke execute on function private.crm_degustacao_nome(uuid) from public, anon, authenticated;

-- Abre a operação da degustação (uma só: a linha fica travada enquanto isso)
-- e copia o checklist do pacote do tipo, com Função e Quando. Devolve a
-- operação, a que já existia ou a nova. Sem dono no buffet, não há onde abrir.
create or replace function private.crm_degustacao_abre_operacao(_degustacao uuid)
returns uuid
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  _d      public.crm_degustacao%rowtype;
  _dono   uuid;
  _data   date;
  _nome   text;
  _op     uuid;
begin
  select * into _d from public.crm_degustacao where id = _degustacao for update;
  if not found or _d.status <> 'ativa' then
    return null;
  end if;
  if _d.operacao_id is not null then
    return _d.operacao_id;
  end if;

  select e.dono_user_id into _dono from public.empresa e where e.id = _d.empresa_id;
  if _dono is null then
    return null;
  end if;

  _data := (_d.inicio at time zone 'America/Sao_Paulo')::date;
  _nome := private.crm_degustacao_nome(_d.id);

  insert into calendario.operacoes (user_id, name, event_date, tipo_key, local_evento, responsavel_usuario_id)
  values (_dono, _nome, _data, _d.tipo, btrim(coalesce(_d.local, '')), _d.responsavel_usuario_id)
  returning id into _op;

  insert into calendario.operacao_acoes
    (operacao_id, user_id, bloco, what_to_do, days_to_delivery, delivery_date, status,
     editable, hideable, hidden, sort_order, is_user_created, campos_extras)
  select _op, _dono, t.category_key, t.what_to_do, t.days_to_delivery,
         case when t.days_to_delivery is null then null else _data - t.days_to_delivery end,
         'Pendente', t.editable, t.hideable, false, t.sort_order, false, coalesce(t.campos_extras, '{}'::jsonb)
    from calendario.action_templates t
    join calendario.operacao_tipos ot on ot.key = _d.tipo
   where t.event_category = ot.pacote_categoria
     and t.event_subcategory = ot.pacote_subcategoria
   order by t.sort_order;

  update public.crm_degustacao set operacao_id = _op where id = _d.id;
  return _op;
end;
$fn$;

revoke execute on function private.crm_degustacao_abre_operacao(uuid) from public, anon, authenticated;

-- Para a tela: abrir de novo a operação de uma degustação que ficou sem (a
-- operação foi excluída em Operações, ou o buffet não tinha dono na hora).
create or replace function public.crm_degustacao_abrir_operacao(_degustacao uuid)
returns uuid
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  _empresa uuid;
begin
  select empresa_id into _empresa from public.crm_degustacao where id = _degustacao;
  if _empresa is null then
    raise exception 'Degustação não encontrada' using errcode = 'no_data_found';
  end if;
  if not (private.e_admin() or (_empresa = private.current_empresa_id() and private.pode_editar_crm())) then
    raise exception 'Sem permissão para abrir a operação desta degustação' using errcode = 'insufficient_privilege';
  end if;
  return private.crm_degustacao_abre_operacao(_degustacao);
end;
$fn$;

revoke execute on function public.crm_degustacao_abrir_operacao(uuid) from public, anon;
grant execute on function public.crm_degustacao_abrir_operacao(uuid) to authenticated;

-- A trava do admin nas Ações padrão vale para o que já existe: os eventos do
-- Calendário (como antes) e agora as operações de degustação abertas daquele
-- pacote. Mesma assinatura e mesmo retorno (quantas linhas mudaram).
create or replace function calendario.propagate_trava_acao(
  _event_category text, _event_subcategory text, _category_key text, _what_to_do text,
  _editable boolean, _hideable boolean)
returns integer
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $fn$
declare _n integer; _m integer;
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

  update calendario.operacao_acoes oa
     set editable = _editable,
         hideable = _hideable,
         hidden   = case when _editable = false or _hideable = false then false else oa.hidden end
    from calendario.operacoes o
    join calendario.operacao_tipos ot on ot.key = o.tipo_key
   where o.id = oa.operacao_id
     and ot.pacote_categoria = _event_category
     and ot.pacote_subcategoria = _event_subcategory
     and oa.bloco = _category_key
     and oa.what_to_do = _what_to_do
     and coalesce(oa.is_user_created, false) = false
     and (oa.editable is distinct from _editable
       or oa.hideable is distinct from _hideable
       or ((_editable = false or _hideable = false) and oa.hidden));
  get diagnostics _m = row_count;
  return _n + _m;
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. OS GATILHOS DA DEGUSTAÇÃO
-- ═══════════════════════════════════════════════════════════════════════════
create or replace function public.crm_degustacao_prepara()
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
    new.status := 'ativa';
    new.cancelado_em := null;
  else
    new.empresa_id := old.empresa_id;
    new.tipo := old.tipo;
    if old.status = 'cancelada' and new.status <> 'cancelada' then
      raise exception 'Degustação cancelada não volta: crie outra' using errcode = 'check_violation';
    end if;
    if (new.inicio, new.fim, new.meio, coalesce(new.local, ''), new.status)
       is distinct from (old.inicio, old.fim, old.meio, coalesce(old.local, ''), old.status) then
      new.sequencia := greatest(new.sequencia, old.sequencia + 1);
    end if;
    if new.status = 'cancelada' and old.status <> 'cancelada' then
      new.cancelado_em := now();
    end if;
  end if;
  if new.tipo = 'degustacao_individual' then
    new.vagas := 1;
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
  -- Menos vagas do que clientes já dentro, não.
  if tg_op = 'UPDATE' and new.vagas < old.vagas and new.vagas < (
    select count(*) from public.crm_compromisso c
     where c.degustacao_id = new.id and c.status in ('solicitado', 'confirmado', 'realizado', 'nao_compareceu')) then
    raise exception 'A degustação já tem mais clientes do que % vagas', new.vagas using errcode = 'check_violation';
  end if;
  return new;
end;
$fn$;

revoke execute on function public.crm_degustacao_prepara() from public, anon, authenticated;

drop trigger if exists trg_crm_degustacao_1_prepara on public.crm_degustacao;
create trigger trg_crm_degustacao_1_prepara
  before insert or update on public.crm_degustacao
  for each row execute function public.crm_degustacao_prepara();

-- A coletiva ocupa o horário do responsável mesmo sem cliente: ninguém marca
-- outra coisa presencial com ele às 14h de 03/10. A individual não precisa:
-- quem ocupa é o compromisso do cliente (seção 5).
create or replace function public.crm_degustacao_conflito()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  _outro record;
begin
  if new.tipo <> 'degustacao_coletiva' or new.status <> 'ativa'
     or new.responsavel_usuario_id is null
     or new.meio not in ('presencial_buffet', 'presencial_fora') then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('crm_compromisso:' || new.responsavel_usuario_id::text, 0));

  select c.inicio, c.tipo into _outro
    from public.crm_compromisso c
   where c.responsavel_usuario_id = new.responsavel_usuario_id
     and c.empresa_id = new.empresa_id
     and c.degustacao_id is distinct from new.id
     and c.status in ('solicitado', 'confirmado')
     and c.meio in ('presencial_buffet', 'presencial_fora')
     and tstzrange(c.inicio, c.fim, '[)') && tstzrange(new.inicio, new.fim, '[)')
   order by c.inicio
   limit 1;
  if not found then
    select d.inicio, d.tipo into _outro
      from public.crm_degustacao d
     where d.responsavel_usuario_id = new.responsavel_usuario_id
       and d.empresa_id = new.empresa_id
       and d.id <> new.id
       and d.tipo = 'degustacao_coletiva'
       and d.status = 'ativa'
       and d.meio in ('presencial_buffet', 'presencial_fora')
       and tstzrange(d.inicio, d.fim, '[)') && tstzrange(new.inicio, new.fim, '[)')
     limit 1;
  end if;
  if found then
    raise exception 'Esse horário já está ocupado: % em %',
      case _outro.tipo
        when 'degustacao_individual' then 'degustação individual'
        when 'degustacao_coletiva' then 'degustação coletiva'
        when 'visita_espaco' then 'visita ao espaço'
        when 'visita_tecnica' then 'visita técnica'
        when 'reuniao' then 'reunião'
        when 'entrega_amostra' then 'entrega de amostra'
        when 'follow_up' then 'follow up'
        else 'prospecção ou parceiro'
      end,
      to_char(_outro.inicio at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI')
      using errcode = 'exclusion_violation';
  end if;
  return new;
end;
$fn$;

revoke execute on function public.crm_degustacao_conflito() from public, anon, authenticated;

drop trigger if exists trg_crm_degustacao_2_conflito on public.crm_degustacao;
create trigger trg_crm_degustacao_2_conflito
  before insert or update of inicio, fim, meio, status, responsavel_usuario_id on public.crm_degustacao
  for each row execute function public.crm_degustacao_conflito();

-- Depois de gravar: a coletiva nova abre a operação; a mudança de horário
-- leva junto os clientes (coletiva) e a data da operação; cancelar cancela
-- os clientes e apaga a operação.
create or replace function public.crm_degustacao_depois()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  _data date;
begin
  if tg_op = 'INSERT' then
    if new.tipo = 'degustacao_coletiva' then
      perform private.crm_degustacao_abre_operacao(new.id);
    end if;
    return null;
  end if;

  if new.status = 'cancelada' and old.status <> 'cancelada' then
    update public.crm_compromisso
       set status = 'cancelado'
     where degustacao_id = new.id and status in ('solicitado', 'confirmado');
    if new.operacao_id is not null then
      delete from calendario.operacoes where id = new.operacao_id;
    end if;
    return null;
  end if;

  if new.tipo = 'degustacao_coletiva'
     and (new.inicio, new.fim, new.meio, coalesce(new.local, ''), new.responsavel_usuario_id, new.participantes_usuario_ids)
         is distinct from
         (old.inicio, old.fim, old.meio, coalesce(old.local, ''), old.responsavel_usuario_id, old.participantes_usuario_ids) then
    -- O preparo do compromisso copia da degustação: basta tocar nos pendentes.
    update public.crm_compromisso
       set inicio = new.inicio, fim = new.fim, meio = new.meio, local = new.local,
           responsavel_usuario_id = new.responsavel_usuario_id,
           participantes_usuario_ids = new.participantes_usuario_ids
     where degustacao_id = new.id and status in ('solicitado', 'confirmado');
  end if;

  if new.operacao_id is not null and new.inicio is distinct from old.inicio then
    _data := (new.inicio at time zone 'America/Sao_Paulo')::date;
    update calendario.operacoes
       set event_date = _data,
           name = coalesce(private.crm_degustacao_nome(new.id), name)
     where id = new.operacao_id;
    update calendario.operacao_acoes
       set delivery_date = _data - days_to_delivery
     where operacao_id = new.operacao_id and days_to_delivery is not null;
  end if;
  if new.operacao_id is not null and coalesce(new.local, '') is distinct from coalesce(old.local, '') then
    update calendario.operacoes set local_evento = btrim(coalesce(new.local, ''))
     where id = new.operacao_id;
  end if;
  if new.operacao_id is not null and new.responsavel_usuario_id is distinct from old.responsavel_usuario_id then
    update calendario.operacoes set responsavel_usuario_id = new.responsavel_usuario_id
     where id = new.operacao_id;
  end if;
  return null;
end;
$fn$;

revoke execute on function public.crm_degustacao_depois() from public, anon, authenticated;

drop trigger if exists trg_crm_degustacao_3_depois on public.crm_degustacao;
create trigger trg_crm_degustacao_3_depois
  after insert or update on public.crm_degustacao
  for each row execute function public.crm_degustacao_depois();

-- Os clientes com as vagas: é o que a agenda lê para desenhar "3 de 8".
-- Ocupa vaga quem está dentro e quem já teve baixa nela (veio ou faltou).
create or replace view public.crm_degustacao_com_vagas
with (security_invoker = true) as
select d.*,
       (select count(*) from public.crm_compromisso c
         where c.degustacao_id = d.id
           and c.status in ('solicitado', 'confirmado', 'realizado', 'nao_compareceu'))::integer as inscritos,
       (select count(*) from public.crm_compromisso c
         where c.degustacao_id = d.id and c.status = 'confirmado')::integer as confirmados,
       (select count(*) from public.crm_compromisso c
         where c.degustacao_id = d.id and c.status = 'solicitado')::integer as pedidos
  from public.crm_degustacao d;

revoke all on public.crm_degustacao_com_vagas from anon;
grant select on public.crm_degustacao_com_vagas to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. O COMPROMISSO DO CLIENTE NA DEGUSTAÇÃO
-- ═══════════════════════════════════════════════════════════════════════════
-- O preparo de sempre (carimbos, contador, "tudo do mesmo buffet") mais a
-- degustação: a individual nasce aqui; o cliente da coletiva recebe o
-- horário, o local e o responsável dela e só entra se houver vaga.
create or replace function public.crm_compromisso_prepara()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  _meu uuid;
  _d   public.crm_degustacao%rowtype;
  _dentro integer;
  _entrando boolean;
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
  end if;

  -- Negócio preenche o cliente sozinho: a agenda mostra "com quem" sem outra consulta.
  if new.lead_id is not null and new.cliente_id is null then
    select cliente_id into new.cliente_id from public.fato_lead where id = new.lead_id;
  end if;

  -- ── A degustação ──
  if new.tipo not in ('degustacao_individual', 'degustacao_coletiva') then
    -- Virou outra coisa (follow up, visita): sai da degustação e libera a vaga.
    new.degustacao_id := null;
    new.pacote := null;
  elsif new.degustacao_id is null then
    if new.tipo = 'degustacao_coletiva' then
      raise exception 'Escolha a degustação coletiva deste cliente, ou crie uma nova'
        using errcode = 'check_violation';
    end if;
    -- Individual: a degustação nasce com o compromisso, com uma vaga.
    insert into public.crm_degustacao
      (empresa_id, tipo, inicio, fim, meio, local, responsavel_usuario_id, participantes_usuario_ids, vagas, criado_por)
    values
      (new.empresa_id, 'degustacao_individual', new.inicio, new.fim, new.meio, new.local,
       new.responsavel_usuario_id, new.participantes_usuario_ids, 1, coalesce(new.criado_por, _meu))
    returning id into new.degustacao_id;
    new.pacote := 'Degustação individual';
  else
    -- Entrando (ou voltando) na degustação: precisa estar aberta e com vaga.
    _entrando := new.status in ('solicitado', 'confirmado')
       and (tg_op = 'INSERT'
            or old.degustacao_id is distinct from new.degustacao_id
            or old.status not in ('solicitado', 'confirmado'));
    if _entrando then
      -- A linha travada: reduzir as vagas ou cancelar segura a mesma linha,
      -- então quem entra espera e confere (e copia) a versão já gravada.
      select * into _d from public.crm_degustacao where id = new.degustacao_id for no key update;
    else
      select * into _d from public.crm_degustacao where id = new.degustacao_id;
    end if;
    if not found or _d.empresa_id <> new.empresa_id then
      raise exception 'A degustação escolhida não é deste buffet' using errcode = 'foreign_key_violation';
    end if;
    if _d.tipo <> new.tipo then
      raise exception 'O tipo do compromisso não é o da degustação escolhida' using errcode = 'check_violation';
    end if;
    new.pacote := case _d.tipo when 'degustacao_coletiva' then 'Degustação coletiva' else 'Degustação individual' end;
    -- Na coletiva quem manda no horário é a degustação.
    if _d.tipo = 'degustacao_coletiva' then
      new.inicio := _d.inicio;
      new.fim := _d.fim;
      new.meio := _d.meio;
      new.local := _d.local;
      new.responsavel_usuario_id := _d.responsavel_usuario_id;
      new.participantes_usuario_ids := _d.participantes_usuario_ids;
    end if;
    if _entrando then
      if _d.status <> 'ativa' then
        raise exception 'Essa degustação foi cancelada' using errcode = 'check_violation';
      end if;
      select count(*) into _dentro
        from public.crm_compromisso c
       where c.degustacao_id = _d.id and c.id <> new.id
         and c.status in ('solicitado', 'confirmado', 'realizado', 'nao_compareceu');
      if _dentro >= _d.vagas then
        raise exception 'A degustação de % está lotada: % de % vagas',
          private.crm_quando_falado(_d.inicio), _dentro, _d.vagas
          using errcode = 'check_violation';
      end if;
    end if;
  end if;

  if tg_op = 'UPDATE' then
    if (new.inicio, new.fim, new.tipo, new.meio, coalesce(new.local, ''), coalesce(new.motivo, ''), new.status)
       is distinct from
       (old.inicio, old.fim, old.tipo, old.meio, coalesce(old.local, ''), coalesce(old.motivo, ''), old.status) then
      new.sequencia := old.sequencia + 1;
    end if;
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

-- O conflito de sempre, menos entre os clientes da mesma degustação (oito
-- clientes às 14h com o mesmo responsável é a coletiva, não um choque), e
-- contando a coletiva ainda sem cliente.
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
     and (new.degustacao_id is null or c.degustacao_id is distinct from new.degustacao_id)
     and c.status in ('solicitado', 'confirmado')
     and c.meio in ('presencial_buffet', 'presencial_fora')
     and tstzrange(c.inicio, c.fim, '[)') && tstzrange(new.inicio, new.fim, '[)')
   order by c.inicio
   limit 1;

  if not found then
    select d.inicio, d.tipo, null::text as com_quem
      into _outro
      from public.crm_degustacao d
     where d.responsavel_usuario_id = new.responsavel_usuario_id
       and d.empresa_id = new.empresa_id
       and d.id is distinct from new.degustacao_id
       and d.tipo = 'degustacao_coletiva'
       and d.status = 'ativa'
       and d.meio in ('presencial_buffet', 'presencial_fora')
       and tstzrange(d.inicio, d.fim, '[)') && tstzrange(new.inicio, new.fim, '[)')
     limit 1;
  end if;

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
  before insert or update of inicio, fim, meio, status, responsavel_usuario_id, degustacao_id on public.crm_compromisso
  for each row execute function public.crm_compromisso_conflito();

-- Depois de gravar o compromisso: a individual leva o horário para a
-- degustação dela, abre a operação ao confirmar e cancela a degustação quando
-- é cancelada (ou sai dela); a coletiva avisa o celular que a lista mudou.
create or replace function public.crm_compromisso_degustacao()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  _velha uuid := case when tg_op in ('UPDATE', 'DELETE') then old.degustacao_id end;
  _nova  uuid := case when tg_op in ('INSERT', 'UPDATE') then new.degustacao_id end;
begin
  -- Saiu de uma degustação individual (excluído, trocou de tipo ou de
  -- degustação): ela fica sem cliente e é cancelada, com a operação.
  if _velha is not null and _velha is distinct from _nova then
    update public.crm_degustacao set status = 'cancelada'
     where id = _velha and tipo = 'degustacao_individual' and status = 'ativa';
    update public.crm_degustacao set sequencia = sequencia + 1
     where id = (select id from public.crm_degustacao
                  where id = _velha and tipo = 'degustacao_coletiva'
                  for no key update skip locked);
  end if;

  if tg_op = 'DELETE' or _nova is null then
    return null;
  end if;

  if new.tipo = 'degustacao_individual' then
    if new.status = 'cancelado' then
      update public.crm_degustacao set status = 'cancelada' where id = _nova and status = 'ativa';
      return null;
    end if;
    update public.crm_degustacao
       set inicio = new.inicio, fim = new.fim, meio = new.meio, local = new.local,
           responsavel_usuario_id = new.responsavel_usuario_id,
           participantes_usuario_ids = new.participantes_usuario_ids
     where id = _nova
       and (inicio, fim, meio, coalesce(local, ''), responsavel_usuario_id, participantes_usuario_ids)
           is distinct from
           (new.inicio, new.fim, new.meio, coalesce(new.local, ''), new.responsavel_usuario_id, new.participantes_usuario_ids);
    -- Só ao entrar em confirmado (ou ganhar a degustação, no backfill): a
    -- operação excluída em Operações volta pelo botão do painel, não sozinha.
    if new.status = 'confirmado'
       and (tg_op = 'INSERT' or old.status is distinct from 'confirmado' or _velha is distinct from _nova) then
      perform private.crm_degustacao_abre_operacao(_nova);
    end if;
  elsif tg_op = 'INSERT' or old.status is distinct from new.status or _velha is distinct from _nova then
    update public.crm_degustacao set sequencia = sequencia + 1
     where id = (select id from public.crm_degustacao where id = _nova for no key update skip locked);
  end if;
  return null;
end;
$fn$;

revoke execute on function public.crm_compromisso_degustacao() from public, anon, authenticated;

drop trigger if exists trg_crm_compromisso_degustacao on public.crm_compromisso;
create trigger trg_crm_compromisso_degustacao
  after insert or update or delete on public.crm_compromisso
  for each row execute function public.crm_compromisso_degustacao();

-- O funil com a agenda: confirmar leva de Qualificado para Degustação ou
-- visita (como antes); cancelar a última degustação ou visita confirmada que
-- ainda vem devolve para Qualificado. Sem isso, cancelar uma coletiva deixava
-- oito negócios em Degustação ou visita sem nada marcado.
create or replace function public.crm_compromisso_move_negocio()
returns trigger
language plpgsql
set search_path to 'public'
as $fn$
begin
  if new.lead_id is null
     or new.tipo not in ('degustacao_individual', 'degustacao_coletiva', 'visita_espaco') then
    return null;
  end if;
  if new.status = 'confirmado'
     and (tg_op = 'INSERT' or old.status is distinct from 'confirmado') then
    update public.fato_lead
       set etapa_funil = 'visita'
     where id = new.lead_id and etapa_funil = 'qualificado';
  elsif tg_op = 'UPDATE' and new.status = 'cancelado' and old.status = 'confirmado'
        and new.fim > now()
        and not exists (
          select 1 from public.crm_compromisso o
           where o.lead_id = new.lead_id and o.id <> new.id and o.status = 'confirmado'
             and o.tipo in ('degustacao_individual', 'degustacao_coletiva', 'visita_espaco')
             and o.fim > now()) then
    update public.fato_lead
       set etapa_funil = 'qualificado'
     where id = new.lead_id and etapa_funil = 'visita';
  end if;
  return null;
end;
$fn$;

-- As degustações que já existem ganham a delas (a individual confirmada abre
-- a operação no mesmo passo). A coletiva antiga era um compromisso por
-- cliente: os do mesmo horário, lugar e responsável viram uma degustação só,
-- com 8 vagas ou mais, se já tinha mais gente. O choque de horário fica
-- desligado só aqui: esses compromissos já passaram por ele, e a degustação
-- nova esbarraria nos próprios clientes, que ainda estão sem ela.
alter table public.crm_degustacao disable trigger trg_crm_degustacao_2_conflito;
alter table public.crm_compromisso disable trigger trg_crm_compromisso_2_conflito;

do $$
declare
  _c       record;
  _d       uuid;
  _vagas   integer;
  _criadas uuid[] := '{}';
begin
  for _c in
    select * from public.crm_compromisso
     where tipo in ('degustacao_individual', 'degustacao_coletiva') and degustacao_id is null
     order by criado_em, id
  loop
    _d := null;
    if _c.tipo = 'degustacao_coletiva' then
      select d.id into _d
        from public.crm_degustacao d
       where d.id = any (_criadas)
         and d.empresa_id = _c.empresa_id and d.tipo = 'degustacao_coletiva'
         and d.inicio = _c.inicio and d.fim = _c.fim and d.meio = _c.meio
         and coalesce(d.local, '') = coalesce(_c.local, '')
         and d.responsavel_usuario_id is not distinct from _c.responsavel_usuario_id
       limit 1;
    end if;

    if _d is null then
      _vagas := 1;
      if _c.tipo = 'degustacao_coletiva' then
        select greatest(count(*), 8)::integer into _vagas
          from public.crm_compromisso o
         where o.tipo = 'degustacao_coletiva' and o.degustacao_id is null
           and o.status in ('solicitado', 'confirmado')
           and o.empresa_id = _c.empresa_id
           and o.inicio = _c.inicio and o.fim = _c.fim and o.meio = _c.meio
           and coalesce(o.local, '') = coalesce(_c.local, '')
           and o.responsavel_usuario_id is not distinct from _c.responsavel_usuario_id;
      end if;
      insert into public.crm_degustacao
        (empresa_id, tipo, inicio, fim, meio, local, responsavel_usuario_id, participantes_usuario_ids, vagas, criado_por)
      values
        (_c.empresa_id, _c.tipo, _c.inicio, _c.fim, _c.meio, _c.local, _c.responsavel_usuario_id,
         _c.participantes_usuario_ids, least(_vagas, 200), _c.criado_por)
      returning id into _d;
      _criadas := _criadas || _d;
    end if;

    update public.crm_compromisso set degustacao_id = _d where id = _c.id;
  end loop;

  -- Sem nenhum cliente que não cancelou: a degustação é cancelada, com a operação.
  update public.crm_degustacao d
     set status = 'cancelada'
   where d.id = any (_criadas)
     and not exists (
       select 1 from public.crm_compromisso c where c.degustacao_id = d.id and c.status <> 'cancelado');
end $$;

alter table public.crm_degustacao enable trigger trg_crm_degustacao_2_conflito;
alter table public.crm_compromisso enable trigger trg_crm_compromisso_2_conflito;

-- Degustação sempre com a sua degustação; o resto, nunca.
alter table public.crm_compromisso drop constraint if exists crm_compromisso_degustacao_check;
alter table public.crm_compromisso add constraint crm_compromisso_degustacao_check check (
  (tipo in ('degustacao_individual', 'degustacao_coletiva')) = (degustacao_id is not null));

-- ═══════════════════════════════════════════════════════════════════════════
-- 6. OS EVENTOS DA OPERAÇÃO NA AGENDA, SEM AS DEGUSTAÇÕES
-- ═══════════════════════════════════════════════════════════════════════════
-- A operação da degustação já aparece como degustação: em cinza, como
-- "evento no salão", ela apareceria duas vezes e avisaria "dia com evento"
-- justo quando se quer pôr mais um cliente nela.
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
    left join calendario.operacao_tipos ot on ot.key = o.tipo_key
    left join public.lead_ficha f on f.lead_id = o.lead_id
   where o.event_date between _de and _ate
     and ot.pacote_subcategoria is null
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
-- 7. O CELULAR: A COLETIVA VIRA UM EVENTO SÓ
-- ═══════════════════════════════════════════════════════════════════════════
-- Os clientes da coletiva saem juntos, numa linha da degustação (id da
-- degustação, horário e local dela, quantos clientes e, no modo completo, os
-- nomes). O SEQUENCE é o da degustação, que sobe quando entra ou sai cliente.
-- A individual segue como antes, pelo compromisso do cliente.
-- O retorno ganhou colunas: por isso drop e create (e a Edge Function
-- agenda-feed precisa ser publicada no mesmo passo).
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
  telefone text,
  degustacao_id uuid,
  clientes integer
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
    select * from (
      -- Os compromissos, menos os clientes da coletiva.
      select 'ok'::text,
             _l.detalhe,
             c.id, c.inicio, c.fim, c.tipo, c.meio, c.status, c.sequencia, c.atualizado_em,
             case when _l.detalhe = 'completo' then c.local end,
             c.lead_id,
             coalesce(c.responsavel_usuario_id = _l.usuario_id, false),
             coalesce(cl.nome, f.nome, fl.titulo),
             case when _l.detalhe = 'completo' then coalesce(cl.telefone, f.telefone) end,
             null::uuid,
             null::integer
        from public.crm_compromisso c
        left join public.dim_cliente cl on cl.id = c.cliente_id
        left join public.dim_fornecedor f on f.id = c.fornecedor_id
        left join public.fato_lead fl on fl.id = c.lead_id
       where c.empresa_id = _l.empresa_id
         and c.tipo <> 'degustacao_coletiva'
         and (c.responsavel_usuario_id = _l.usuario_id or _l.usuario_id = any (c.participantes_usuario_ids))
         and c.inicio >= now() - interval '30 days'
         and c.inicio <  now() + interval '180 days'
         and (_l.incluir_follow_up or c.tipo <> 'follow_up')
         and (
           (c.status = 'solicitado' and c.origem <> 'ia')
           or c.status in ('confirmado', 'realizado', 'nao_compareceu')
           or (c.status = 'cancelado' and coalesce(c.cancelado_em, c.atualizado_em) >= now() - interval '7 days')
         )
      union all
      -- A coletiva, uma linha só, com ou sem cliente.
      select 'ok'::text,
             _l.detalhe,
             d.id, d.inicio, d.fim, d.tipo, d.meio,
             case when d.status = 'cancelada' then 'cancelado' else 'confirmado' end,
             d.sequencia, d.atualizado_em,
             case when _l.detalhe = 'completo' then d.local end,
             null::uuid,
             coalesce(d.responsavel_usuario_id = _l.usuario_id, false),
             case when _l.detalhe = 'completo' then (
               select string_agg(coalesce(cl.nome, fl.titulo), ', ' order by coalesce(cl.nome, fl.titulo))
                 from public.crm_compromisso m
                 left join public.dim_cliente cl on cl.id = m.cliente_id
                 left join public.fato_lead fl on fl.id = m.lead_id
                where m.degustacao_id = d.id and m.status in ('solicitado', 'confirmado', 'realizado', 'nao_compareceu')
             ) end,
             null::text,
             d.id,
             (select count(*) from public.crm_compromisso m
               where m.degustacao_id = d.id and m.status in ('solicitado', 'confirmado', 'realizado', 'nao_compareceu'))::integer
        from public.crm_degustacao d
       where d.empresa_id = _l.empresa_id
         and d.tipo = 'degustacao_coletiva'
         and (d.responsavel_usuario_id = _l.usuario_id or _l.usuario_id = any (d.participantes_usuario_ids))
         and d.inicio >= now() - interval '30 days'
         and d.inicio <  now() + interval '180 days'
         and (d.status = 'ativa' or coalesce(d.cancelado_em, d.atualizado_em) >= now() - interval '7 days')
    ) linhas
    order by 4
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

-- Conferência (rodar à mão):
-- select key, label, pacote_subcategoria from calendario.operacao_tipos;          -- os dois tipos novos
-- select * from public.crm_degustacao_com_vagas order by inicio;                  -- as degustações e as vagas
-- insert de oito clientes na mesma coletiva: o nono falha com "lotada";
-- cancelar a coletiva cancela os clientes, devolve os negócios e apaga a operação.

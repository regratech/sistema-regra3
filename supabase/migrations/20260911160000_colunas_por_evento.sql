-- Colunas personalizadas POR EVENTO.
--
-- Até aqui uma coluna se prendia só ao NOME do bloco: marcar "Posts" punha a
-- coluna no bloco Posts de TODAS as campanhas, porque todas têm um bloco Posts.
-- O dono pediu outra coisa: criar a coluna dentro de um evento (em "Editar
-- ações de vendas" ou "Editar ações de eventos") e escolher se ela vale em
-- todos os blocos daquele evento ou só em alguns.
--
-- Dono da coluna, no máximo um:
--   suggested_event_id → uma campanha do catálogo (módulo campanha)
--   operacao_tipo_key  → um tipo de evento das operações (módulo operação)
--   os dois nulos      → coluna global, como sempre foi (nada muda para elas)
alter table calendario.acao_colunas
  add column if not exists suggested_event_id uuid
    references calendario.suggested_events(id) on delete cascade,
  add column if not exists operacao_tipo_key text
    references calendario.operacao_tipos(key) on update cascade on delete cascade,
  -- "Todos os blocos": vale inclusive para bloco criado DEPOIS. Por isso é uma
  -- marca, e não a lista dos blocos de hoje copiada em `etapas`.
  add column if not exists todas_etapas boolean not null default false;

alter table calendario.acao_colunas drop constraint if exists acao_colunas_um_evento_so;
alter table calendario.acao_colunas add constraint acao_colunas_um_evento_so
  check (suggested_event_id is null or operacao_tipo_key is null);
-- Coluna de campanha não pode dizer que vale em operação, e vice-versa.
alter table calendario.acao_colunas drop constraint if exists acao_colunas_evento_bate_modulo;
alter table calendario.acao_colunas add constraint acao_colunas_evento_bate_modulo
  check ((suggested_event_id is null or escopo = 'campanha')
     and (operacao_tipo_key is null or escopo = 'operacao'));

create index if not exists idx_acao_colunas_sugestao
  on calendario.acao_colunas (suggested_event_id) where suggested_event_id is not null;
create index if not exists idx_acao_colunas_tipo
  on calendario.acao_colunas (operacao_tipo_key) where operacao_tipo_key is not null;

-- A campanha do cliente passa a saber de qual campanha do catálogo veio. Até
-- aqui a ligação era deduzida por nome + data, o que quebra com duplicata e
-- não funciona para quem não pode ler campanha oculta do catálogo (RLS).
alter table calendario.events
  add column if not exists suggested_event_id uuid
    references calendario.suggested_events(id) on delete set null;
create index if not exists idx_cal_events_sugestao
  on calendario.events (suggested_event_id) where suggested_event_id is not null;

-- As que já existem: pela ligação antiga (nome + data), só as que vieram do
-- catálogo (não as criadas à mão).
update calendario.events e
   set suggested_event_id = s.id
  from calendario.suggested_events s
 where e.suggested_event_id is null
   and coalesce(e.is_user_created, false) = false
   and s.name = e.name
   and s.event_date = e.event_date;

-- O único caminho no banco que cria campanha a partir de outra passa a levar a
-- ligação junto. (Os caminhos do app, seedIfEmpty e publishSuggestedEvent, são
-- ajustados no código.)
create or replace function calendario.propagate_new_event(_event_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'calendario', 'public'
as $function$
declare _admin_id uuid; _evt record; _usr record; _new_event_id uuid; _act record;
begin
  if not calendario.has_role(auth.uid(),'admin') then raise exception 'Only admins can propagate events'; end if;
  select * into _evt from calendario.events where id = _event_id;
  if not found then raise exception 'Event not found'; end if;
  _admin_id := _evt.user_id;
  for _usr in select user_id from calendario.profiles where user_id <> _admin_id loop
    insert into calendario.events (user_id, event_date, name, sales_potential, suggestion, has_actions, hidden, event_category, event_subcategory, is_user_created, suggested_event_id)
    values (_usr.user_id, _evt.event_date, _evt.name, _evt.sales_potential, _evt.suggestion, _evt.has_actions, _evt.hidden, _evt.event_category, _evt.event_subcategory, false, _evt.suggested_event_id)
    returning id into _new_event_id;
    for _act in select * from calendario.actions where event_id = _event_id loop
      insert into calendario.actions (event_id, user_id, category_key, what_to_do, days_to_delivery, delivery_date, status, hidden, is_user_created, responsible, notes, editable, hideable)
      values (_new_event_id, _usr.user_id, _act.category_key, _act.what_to_do, _act.days_to_delivery, _act.delivery_date, 'Pendente', _act.hidden, false, '', '', coalesce(_act.editable, true), coalesce(_act.hideable, true));
    end loop;
  end loop;
end; $function$;

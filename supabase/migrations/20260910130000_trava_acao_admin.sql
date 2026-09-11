-- A trava do administrador passa a valer no BANCO, não só na tela.
--
-- A regra (palavra do dono do produto): numa ação do método que o admin
-- travou, o usuário só troca o STATUS. Não edita o texto, não muda o prazo do
-- método, não oculta e não exclui.
--
-- Até aqui isso era CSS: as policies de `actions` e `operacao_acoes` liberam o
-- dono da linha para tudo (`auth.uid() = user_id`) e não olham `editable` nem
-- `hideable`. Quem chamasse a API por fora da tela — console do navegador, uma
-- refatoração distraída, uma tela nova que reusasse a função de store —
-- reescrevia ou apagava a ação travada sem encontrar obstáculo.
--
-- O que ESTE trigger protege, quando quem escreve não é admin e a ação NÃO foi
-- criada pelo próprio buffet (`is_user_created = false`):
--   • editable / hideable / is_user_created — nunca são do usuário: qualquer
--     tentativa é silenciosamente devolvida ao valor antigo (destravar-se a si
--     mesmo é o furo que tornaria todo o resto inútil);
--   • what_to_do e days_to_delivery — recusados quando `editable = false`;
--   • hidden — recusado quando `editable = false` OU `hideable = false`;
--   • DELETE — recusado (a exclusão em cascata continua passando, ver abaixo).
--
-- O que ele DEIXA passar, de propósito:
--   • status, responsável, notas e colunas personalizadas: é o preenchimento da
--     execução, que é do buffet — não é o método;
--   • `delivery_date`: ela é DERIVADA da data do evento. Quando o buffet muda a
--     data do evento, a tela recalcula a entrega de todas as ações, travadas
--     inclusive. Travar esta coluna congelaria a data errada na ação
--     obrigatória, que é pior do que o furo que fecharia. O número do método
--     (`days_to_delivery`) esse sim fica protegido, e a tela não oferece mais o
--     campo de data em ação travada;
--   • qualquer escrita sem usuário logado (`auth.uid() is null`): é rotina
--     interna com service_role — para chegar até aqui já passou por outra porta.
--
-- Recusa com erro em vez de "corrigir calado" nas colunas do método: a tela faz
-- edição otimista, e um update que volta "ok" tendo ignorado a mudança deixaria
-- a tela mostrando um valor que o banco não tem. O erro faz a tela desfazer.
-- E só recusa quando o valor REALMENTE muda (`is distinct from`), para um
-- PATCH que reenvie a linha inteira não falhar à toa.
create or replace function calendario.acao_trava_do_admin()
returns trigger
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  _travada     boolean;
  _obrigatoria boolean;
begin
  -- Rotina interna (service_role, Edge Function, job): passa.
  if auth.uid() is null then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  -- O admin é quem define o método.
  if calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  -- O que o próprio buffet criou é dele, sempre.
  if coalesce(old.is_user_created, false) then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_op = 'DELETE' then
    -- Apagar o EVENTO (ou a operação) inteiro continua sendo direito do dono, e
    -- a ação vai junto por cascata. Quando o FK dispara, a linha do pai JÁ
    -- saiu — é esse o sinal que separa "apagar a ação sozinha" de "apagar o
    -- evento que a contém".
    if tg_table_name = 'actions' then
      if not exists (select 1 from calendario.events e where e.id = old.event_id) then
        return old;
      end if;
    else
      if not exists (select 1 from calendario.operacoes o where o.id = old.operacao_id) then
        return old;
      end if;
    end if;
    raise exception 'Esta ação é do método: só o administrador pode excluir.';
  end if;

  _travada     := coalesce(old.editable, true) = false;
  _obrigatoria := _travada or coalesce(old.hideable, true) = false;

  -- O cadeado nunca é do usuário — devolvido em silêncio, sem falhar o update.
  new.editable        := old.editable;
  new.hideable        := old.hideable;
  new.is_user_created := old.is_user_created;

  if _travada and new.what_to_do is distinct from old.what_to_do then
    raise exception 'Ação travada pelo administrador: o texto não pode ser alterado.';
  end if;
  if _travada and new.days_to_delivery is distinct from old.days_to_delivery then
    raise exception 'Ação travada pelo administrador: o prazo do método não pode ser alterado.';
  end if;
  if _obrigatoria and new.hidden is distinct from old.hidden then
    raise exception 'Ação obrigatória do método: não pode ser ocultada.';
  end if;

  return new;
end;
$$;

drop trigger if exists actions_trava_do_admin on calendario.actions;
create trigger actions_trava_do_admin
  before update or delete on calendario.actions
  for each row execute function calendario.acao_trava_do_admin();

drop trigger if exists operacao_acoes_trava_do_admin on calendario.operacao_acoes;
create trigger operacao_acoes_trava_do_admin
  before update or delete on calendario.operacao_acoes
  for each row execute function calendario.acao_trava_do_admin();

-- ── A trava tem que CHEGAR na cópia do usuário ────────────────────────────
--
-- Estas duas RPCs copiam a ação do admin para o calendário de todo mundo e
-- montavam o INSERT sem `editable`/`hideable`: as colunas caíam no default
-- (true/true) e a ação nascia DESTRAVADA na casa do usuário. O admin via
-- travado na tela dele e o buffet via editável na tela do buffet — a mesma
-- ação. Sem esta correção o trigger acima não teria nada para proteger.
create or replace function calendario.propagate_new_event(_event_id uuid)
returns void
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare _admin_id uuid; _evt record; _usr record; _new_event_id uuid; _act record;
begin
  if not calendario.has_role(auth.uid(),'admin') then raise exception 'Only admins can propagate events'; end if;
  select * into _evt from calendario.events where id = _event_id;
  if not found then raise exception 'Event not found'; end if;
  _admin_id := _evt.user_id;
  for _usr in select user_id from calendario.profiles where user_id <> _admin_id loop
    insert into calendario.events (user_id, event_date, name, sales_potential, suggestion, has_actions, hidden, event_category, event_subcategory, is_user_created)
    values (_usr.user_id, _evt.event_date, _evt.name, _evt.sales_potential, _evt.suggestion, _evt.has_actions, _evt.hidden, _evt.event_category, _evt.event_subcategory, false)
    returning id into _new_event_id;
    for _act in select * from calendario.actions where event_id = _event_id loop
      insert into calendario.actions (event_id, user_id, category_key, what_to_do, days_to_delivery, delivery_date, status, hidden, is_user_created, responsible, notes, editable, hideable)
      values (_new_event_id, _usr.user_id, _act.category_key, _act.what_to_do, _act.days_to_delivery, _act.delivery_date, 'Pendente', _act.hidden, false, '', '', coalesce(_act.editable, true), coalesce(_act.hideable, true));
    end loop;
  end loop;
end; $$;

create or replace function calendario.propagate_new_action(
  _event_name text, _event_date date, _category_key text, _what_to_do text, _days_to_delivery integer
)
returns void
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare _evt record; _delivery date; _editable boolean; _hideable boolean;
begin
  if not calendario.has_role(auth.uid(),'admin') then raise exception 'Only admins can propagate changes'; end if;
  if length(_what_to_do) > 1000 or length(_category_key) > 200 then raise exception 'Input too long'; end if;

  -- O cadeado vem da ação de ORIGEM (a que o admin acabou de criar no evento
  -- dele), não de um default: é a mesma ação, tem que chegar igual.
  select a.editable, a.hideable into _editable, _hideable
    from calendario.actions a
    join calendario.events e on e.id = a.event_id
   where e.user_id = auth.uid()
     and e.name = _event_name and e.event_date = _event_date
     and a.category_key = _category_key and a.what_to_do = _what_to_do
   limit 1;

  for _evt in select id, user_id, event_date from calendario.events where name = _event_name and event_date = _event_date loop
    _delivery := _evt.event_date - _days_to_delivery;
    if not exists (select 1 from calendario.actions where event_id = _evt.id and category_key = _category_key and what_to_do = _what_to_do) then
      insert into calendario.actions (event_id, user_id, category_key, what_to_do, days_to_delivery, delivery_date, status, editable, hideable)
      values (_evt.id, _evt.user_id, _category_key, _what_to_do, _days_to_delivery, _delivery, 'Pendente', coalesce(_editable, true), coalesce(_hideable, true));
    end if;
  end loop;
end; $$;

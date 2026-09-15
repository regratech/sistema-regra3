-- ════════════════════════════════════════════════════════════════════════════
-- Ações: ordem MANUAL da ação dentro do bloco — e a ordem do bloco que faltava
-- ════════════════════════════════════════════════════════════════════════════
-- O problema que isto fecha: mudar a DATA de uma ação mudava o lugar dela (e,
-- às vezes, o do bloco inteiro) na tela. Não era bug de tela — era o desenho:
-- não havia onde guardar "esta ação fica aqui", então a consulta ordenava por
-- `days_to_delivery`, que é justamente o número que muda quando se mexe na data.
--
-- `sort_order` já existiu (20260804120000) e foi removido na migration seguinte
-- por ser "derivado do prazo". Volta agora com outro papel: não é derivado de
-- nada, é a posição que o administrador (ou o buffet, nas ações que ele mesmo
-- criou) escolheu. Quem manda na ordem passa a ser gente, não data.
--
-- E `category_order`, criado naquela mesma migration, nascia NULO em todo
-- evento criado depois dela: nem `instantiateTemplatesForEvent` nem as RPCs de
-- propagação o preenchiam. Com ele nulo o primeiro critério empatava e a ordem
-- voltava a ser a do prazo — a ordem dos blocos só existia nos eventos antigos,
-- que o backfill de 04/08 tinha alcançado. As RPCs abaixo passam a preenchê-lo.

-- ── 1. A coluna ───────────────────────────────────────────────────────────
alter table calendario.actions
  add column if not exists sort_order integer;

-- Posição inicial = a ordem que a tela JÁ mostrava (prazo mais distante
-- primeiro). Ninguém abre o sistema e encontra o checklist embaralhado; o que
-- muda é que a partir de agora ele para quieto.
--
-- Passo de 10 para sobrar espaço entre as linhas: a ação que o buffet cria
-- entra no fim do bloco sem precisar renumerar o método inteiro.
with ordem as (
  select id,
         row_number() over (
           partition by event_id, category_key
           order by days_to_delivery desc nulls last, created_at
         ) * 10 as pos
    from calendario.actions
)
update calendario.actions a
   set sort_order = o.pos
  from ordem o
 where a.id = o.id
   and a.sort_order is null;

-- ── 2. Os blocos que ficaram sem número ───────────────────────────────────
-- Só os que estão nulos, e numerados DEPOIS do maior número que o evento já
-- tem: um evento pode ter blocos antigos (numerados em 04/08) e blocos criados
-- depois (nulos). Renumerar tudo junto atropelaria a ordem que o buffet montou.
with faltando as (
  select event_id, category_key,
         max(days_to_delivery) as prazo,
         min(created_at)       as nasceu
    from calendario.actions
   where category_order is null
   group by event_id, category_key
), ja_numerado as (
  select event_id, coalesce(max(category_order), 0) as ultimo
    from calendario.actions
   group by event_id
), ordem as (
  select f.event_id, f.category_key,
         j.ultimo + row_number() over (
           partition by f.event_id
           order by f.prazo desc nulls last, f.nasceu
         ) as pos
    from faltando f
    join ja_numerado j on j.event_id = f.event_id
)
update calendario.actions a
   set category_order = o.pos
  from ordem o
 where a.event_id = o.event_id
   and a.category_key = o.category_key
   and a.category_order is null;

create index if not exists idx_actions_ordem_acao
  on calendario.actions (event_id, category_key, sort_order);

-- ── 3. A ação copiada tem que NASCER no lugar certo ───────────────────────
-- Estas duas RPCs levam a ação do admin para o calendário de todos os buffets.
-- Montavam o INSERT sem posição nenhuma: a cópia nascia com `category_order` e
-- `sort_order` nulos e caía no fim da lista — a ordem que o admin montou não
-- chegava em ninguém. É o mesmo furo que `editable`/`hideable` tiveram em
-- 20260910130000.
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
      insert into calendario.actions (event_id, user_id, category_key, what_to_do, days_to_delivery, delivery_date, status, hidden, is_user_created, responsible, notes, editable, hideable, category_order, sort_order)
      values (_new_event_id, _usr.user_id, _act.category_key, _act.what_to_do, _act.days_to_delivery, _act.delivery_date, 'Pendente', _act.hidden, false, '', '', coalesce(_act.editable, true), coalesce(_act.hideable, true), _act.category_order, _act.sort_order);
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
declare _evt record; _delivery date; _editable boolean; _hideable boolean; _bloco integer; _pos integer;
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
      -- Posição do BLOCO: a que ele já ocupa neste calendário. Bloco que ainda
      -- não existe aqui entra no fim — nunca no topo, que é onde o nulo caía.
      select max(category_order) into _bloco
        from calendario.actions where event_id = _evt.id and category_key = _category_key;
      if _bloco is null then
        select coalesce(max(category_order), 0) + 1 into _bloco
          from calendario.actions where event_id = _evt.id;
      end if;
      -- Posição da AÇÃO: fim do bloco. Ação nova no meio do checklist alheio
      -- seria uma surpresa; no fim, é um item a mais.
      select coalesce(max(sort_order), 0) + 10 into _pos
        from calendario.actions where event_id = _evt.id and category_key = _category_key;

      insert into calendario.actions (event_id, user_id, category_key, what_to_do, days_to_delivery, delivery_date, status, editable, hideable, category_order, sort_order)
      values (_evt.id, _evt.user_id, _category_key, _what_to_do, _days_to_delivery, _delivery, 'Pendente', coalesce(_editable, true), coalesce(_hideable, true), _bloco, _pos);
    end if;
  end loop;
end; $$;

-- ── 4. A ordem que o admin monta desce para todos os buffets ──────────────
-- Mesma ideia das outras `propagate_*`: o admin arruma no evento dele e a
-- decisão alcança o mesmo evento (nome + data) em todo calendário. Sem isto a
-- ordem escolhida valeria só na tela de quem escolheu.

/**
 * Ordem dos BLOCOS. `_ordem` é a lista de `category_key` na sequência desejada.
 */
create or replace function calendario.propagate_category_order(
  _event_name text, _event_date date, _ordem jsonb
)
returns void
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
begin
  if not calendario.has_role(auth.uid(),'admin') then raise exception 'Only admins can propagate changes'; end if;
  if jsonb_typeof(_ordem) <> 'array' then raise exception 'Ordem inválida'; end if;
  if jsonb_array_length(_ordem) > 200 then raise exception 'Input too long'; end if;

  update calendario.actions a
     set category_order = o.pos, updated_at = now()
    from calendario.events e,
         (select value as chave, ordinality as pos
            from jsonb_array_elements_text(_ordem) with ordinality) o
   where a.event_id = e.id
     and e.name = _event_name
     and e.event_date = _event_date
     and a.category_key = o.chave
     and a.category_order is distinct from o.pos::integer;
end; $$;

/**
 * Ordem das AÇÕES de UM bloco. `_ordem` é a lista de `what_to_do` na sequência
 * desejada — o mesmo casamento por texto que `propagate_action_update` usa,
 * porque a ação não tem id compartilhado entre calendários.
 *
 * Só mexe no que veio do admin (`is_user_created = false`): a ação que o buffet
 * criou é dele, e a posição que ele deu a ela não é do método para reescrever.
 * Ela fica com o número que tinha e continua entre as vizinhas de sempre.
 */
create or replace function calendario.propagate_action_order(
  _event_name text, _event_date date, _category_key text, _ordem jsonb
)
returns void
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
begin
  if not calendario.has_role(auth.uid(),'admin') then raise exception 'Only admins can propagate changes'; end if;
  if jsonb_typeof(_ordem) <> 'array' then raise exception 'Ordem inválida'; end if;
  if length(_category_key) > 200 or jsonb_array_length(_ordem) > 500 then raise exception 'Input too long'; end if;

  update calendario.actions a
     set sort_order = (o.pos * 10)::integer, updated_at = now()
    from calendario.events e,
         (select value as texto, ordinality as pos
            from jsonb_array_elements_text(_ordem) with ordinality) o
   where a.event_id = e.id
     and e.name = _event_name
     and e.event_date = _event_date
     and a.category_key = _category_key
     and a.what_to_do = o.texto
     and coalesce(a.is_user_created, false) = false
     and a.sort_order is distinct from (o.pos * 10)::integer;
end; $$;

-- Mesma higiene das demais SECURITY DEFINER (ver 20260811120000): anon não
-- executa nada; quem chama é o front logado.
revoke execute on function calendario.propagate_category_order(text, date, jsonb)     from public, anon;
revoke execute on function calendario.propagate_action_order(text, date, text, jsonb) from public, anon;

grant execute on function calendario.propagate_category_order(text, date, jsonb)      to authenticated, service_role;
grant execute on function calendario.propagate_action_order(text, date, text, jsonb)  to authenticated, service_role;

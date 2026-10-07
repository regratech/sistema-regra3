-- Desfaz 20261006210000_acao_nova_pelo_prazo.sql: a ação nova que o admin
-- publica volta a entrar no FIM da etapa de cada buffet, como em
-- 20260915220000_ordem_das_acoes.sql.
--
-- NÃO APAGA DADOS. As ações que já desceram pelo prazo continuam onde
-- entraram e os números que a renumeração da etapa trocou não voltam: a
-- ordem de cada etapa fica a de hoje. A cópia que entrou sem category_order
-- (etapa sem número naquele evento) também fica assim. Só a próxima ação
-- publicada vai para o fim.
--
-- ORDEM COM O SITE: tanto faz. A assinatura é a mesma e o site chama a mesma
-- função antes e depois. Se for desfazer também a 20261006120000_ordenacao_tabelas.sql,
-- rode ESTE primeiro (do mais novo para o mais velho). A ordem trocada não
-- quebra nada: a versão nova só lê calendario.ordem_propria, que aquele
-- rollback derruba, quando a tabela existe (to_regclass); sem ela a ação
-- entra pelo prazo.
--
-- A definição abaixo é a que está no banco em 06/10/2026 (conferida com
-- pg_get_functiondef): o corpo de 20260915220000 sem os comentários de dentro.
set local lock_timeout = '5s';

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
      select max(category_order) into _bloco
        from calendario.actions where event_id = _evt.id and category_key = _category_key;
      if _bloco is null then
        select coalesce(max(category_order), 0) + 1 into _bloco
          from calendario.actions where event_id = _evt.id;
      end if;
      select coalesce(max(sort_order), 0) + 10 into _pos
        from calendario.actions where event_id = _evt.id and category_key = _category_key;

      insert into calendario.actions (event_id, user_id, category_key, what_to_do, days_to_delivery, delivery_date, status, editable, hideable, category_order, sort_order)
      values (_evt.id, _evt.user_id, _category_key, _what_to_do, _days_to_delivery, _delivery, 'Pendente', coalesce(_editable, true), coalesce(_hideable, true), _bloco, _pos);
    end if;
  end loop;
end; $$;

revoke execute on function calendario.propagate_new_action(text, date, text, text, integer) from public, anon;
grant execute on function calendario.propagate_new_action(text, date, text, text, integer)  to authenticated, service_role;

notify pgrst, 'reload schema';

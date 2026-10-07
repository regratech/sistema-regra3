-- Desfaz 20261006220000_evento_segue_o_modelo.sql: o modelo do admin
-- (evento sugerido, pacote, ações padrão do tipo de operação) volta a valer
-- só para o evento ou a operação que nascer depois. Saem os gatilhos, as
-- funções e a coluna modelo_id. As funções que ela redefiniu com a régua da
-- regra 6 (o que já passou sem nada Pendente) voltam a ser as de antes: a
-- ordem das telas de modelo (private.ordem_propagar_*) e
-- calendario.ordenar_bloco_evento e propagate_action_order como em
-- 20261006120000, propagate_category_order como em 20260915220000,
-- propagate_new_action como em 20261006210000 e propagate_action_update,
-- propagate_delete_action_category e propagate_event_date como em
-- 20260723120000.
--
-- APAGA DADOS: as ações que o ajuste único da migração pôs nos eventos e nas
-- operações e que continuam Pendente. As que o buffet já iniciou ou concluiu
-- ficam (sem ligação com o modelo, como qualquer ação antiga) e o aviso diz
-- quantas. Apaga também a ligação de toda ação com o modelo (a coluna) e a
-- foto de antes (private.modelo_antes_20261006).
--
-- DEVOLVE O QUE O AJUSTE MUDOU, pela foto: a data dos eventos que ele levou
-- para a data do evento sugerido (os 7 Natais que foram de 01/12 para 24/12
-- voltam para 01/12; o Natal que já estava em 24/12 fica), a data
-- de entrega das ações desses eventos, o texto, o prazo e a entrega antigos
-- das ações em que ele pôs o valor do modelo no lugar do antigo do admin
-- (seção 7.1c: "Encerrando pedidos" volta a ser "Encerrando pedidos!"; as
-- 196 que receberam o prazo do modelo voltam ao prazo e à entrega de antes)
-- e os números de ordem (sort_order, category_order) das ações que ele
-- renumerou. As ações desses eventos que não estão na foto (a inserida que
-- o buffet já iniciou, a que desceu depois pelos gatilhos, a que o buffet
-- criou depois) têm a entrega recalculada pela data devolvida, para
-- continuar valendo entrega = data do evento - dias. O evento ou a operação
-- que já tinha passado sem nada Pendente não foi mexido pelo ajuste e não
-- está na foto: nada volta nele. Atenção: nas linhas da foto volta também
-- o que mudou nelas DEPOIS da migração (uma ordenação, uma data de entrega
-- editada, um texto reescrito). O evento que não pode voltar à data antiga
-- porque o mesmo calendário já tem outro evento oficial com o mesmo nome
-- nela (uniq_official_event_per_user) fica na data de hoje, com aviso.
--
-- NÃO DEVOLVE o que os gatilhos fizeram depois da migração: a ação criada no
-- modelo que desceu aos eventos, o texto e o prazo mudados, a ação excluída
-- do modelo que saiu do evento, a data que o admin mudou. Isso foi o admin
-- publicando e fica como está. O que já passou sem nada Pendente e ficou de
-- fora disso (regra 6) volta a receber as publicações seguintes do admin.
--
-- ORDEM COM O SITE: tanto faz. O site não lê modelo_id; os gatilhos eram do
-- banco, e as RPCs devolvidas têm a mesma assinatura. Se for desfazer
-- também a 20261006210000_acao_nova_pelo_prazo.sql ou a
-- 20261006120000_ordenacao_tabelas.sql, rode ESTE primeiro (do mais novo
-- para o mais velho): ele devolve propagate_new_action à da 20261006210000
-- (que o rollback dela troca pela de 20260915220000) e recria
-- private.ordem_propagar_*, que o rollback da 20261006120000 derruba. A
-- ordem trocada não quebra os dados: cada função só volta se ainda é a
-- desta migração (senão o rollback mais velho já a devolveu ou derrubou), e
-- as funções daqui só leem calendario.ordem_propria quando a tabela existe
-- (to_regclass).
set local lock_timeout = '5s';

-- 1. Os gatilhos primeiro: nada mais desce enquanto o resto volta.
drop trigger if exists actions_liga_ao_modelo                  on calendario.actions;
drop trigger if exists operacao_acoes_liga_ao_modelo           on calendario.operacao_acoes;
drop trigger if exists actions_modelo_id_so_do_banco           on calendario.actions;
drop trigger if exists operacao_acoes_modelo_id_so_do_banco    on calendario.operacao_acoes;
drop trigger if exists suggested_event_actions_acao_nova_desce on calendario.suggested_event_actions;
drop trigger if exists suggested_event_actions_mudanca_desce   on calendario.suggested_event_actions;
drop trigger if exists suggested_event_actions_exclusao_desce  on calendario.suggested_event_actions;
drop trigger if exists action_templates_acao_nova_desce        on calendario.action_templates;
drop trigger if exists action_templates_mudanca_desce          on calendario.action_templates;
drop trigger if exists action_templates_exclusao_desce         on calendario.action_templates;
drop trigger if exists operacao_templates_acao_nova_desce      on calendario.operacao_templates;
drop trigger if exists operacao_templates_mudanca_desce        on calendario.operacao_templates;
drop trigger if exists operacao_templates_exclusao_desce       on calendario.operacao_templates;
drop trigger if exists suggested_events_data_desce             on calendario.suggested_events;
drop trigger if exists events_religa_ao_modelo                 on calendario.events;
drop trigger if exists operacoes_religa_ao_modelo              on calendario.operacoes;
drop trigger if exists operacao_tipos_religa_ao_modelo         on calendario.operacao_tipos;

-- 2. O que o ajuste mudou, pela foto. A trava acao_trava_do_admin deixa
-- passar (rodado sem login). Sem a foto (rollback rodado pela segunda vez)
-- não há o que devolver. O PL/pgSQL só prepara cada comando na hora de
-- rodar, então a tabela ausente não quebra o bloco.
do $$
declare
  _r        record;
  _ok       boolean;
  _apagadas integer := 0;
  _apag_op  integer := 0;
  _ficaram  integer := 0;
  _datas    integer := 0;
begin
  if to_regclass('private.modelo_antes_20261006') is null then
    raise notice 'Sem a foto de antes (private.modelo_antes_20261006): nada a devolver';
    return;
  end if;

  -- 2.1 As ações que o ajuste inseriu e ninguém começou.
  delete from calendario.actions a
   using private.modelo_antes_20261006 b
   where b.tabela = 'actions'
     and b.inserida
     and a.id = b.id
     and a.status = 'Pendente';
  get diagnostics _apagadas = row_count;

  delete from calendario.operacao_acoes oa
   using private.modelo_antes_20261006 b
   where b.tabela = 'operacao_acoes'
     and b.inserida
     and oa.id = b.id
     and oa.status = 'Pendente';
  get diagnostics _apag_op = row_count;

  select (select count(*) from calendario.actions a
            join private.modelo_antes_20261006 b on b.tabela = 'actions' and b.inserida and b.id = a.id)
       + (select count(*) from calendario.operacao_acoes oa
            join private.modelo_antes_20261006 b on b.tabela = 'operacao_acoes' and b.inserida and b.id = oa.id)
    into _ficaram;

  -- 2.2 A data dos eventos, um por vez: o índice único pode segurar um deles
  -- e os outros voltam assim mesmo. A entrega das ações do evento que não
  -- estão na foto é recalculada pela data devolvida; as da foto voltam em 2.3.
  for _r in
    select e.id, e.user_id, e.name, e.event_date, b.event_date as antes
      from calendario.events e
      join private.modelo_antes_20261006 b on b.tabela = 'events' and b.id = e.id
     where b.event_date is not null
       and e.event_date is distinct from b.event_date
  loop
    if exists (select 1 from calendario.events o
                where o.user_id = _r.user_id
                  and o.name = _r.name
                  and o.event_date = _r.antes
                  and o.id <> _r.id
                  and coalesce(o.is_user_created, false) = false) then
      raise notice 'Evento % ficou em %: o mesmo calendário já tem "%" em %', _r.id, _r.event_date, _r.name, _r.antes;
      continue;
    end if;
    _ok := true;
    begin
      update calendario.events set event_date = _r.antes where id = _r.id;
    exception when unique_violation then
      _ok := false;
      raise notice 'Evento % ficou em %: o mesmo calendário já tem "%" em %', _r.id, _r.event_date, _r.name, _r.antes;
    end;
    if _ok then
      update calendario.actions a
         set delivery_date = _r.antes - a.days_to_delivery
       where a.event_id = _r.id
         and a.days_to_delivery is not null
         and a.delivery_date is distinct from _r.antes - a.days_to_delivery
         and not exists (select 1 from private.modelo_antes_20261006 b
                          where b.tabela = 'actions' and not b.inserida and b.id = a.id);
      _datas := _datas + 1;
    end if;
  end loop;

  -- 2.3 Ordem, texto, prazo e data de entrega das ações que já existiam.
  update calendario.actions a
     set sort_order = b.sort_order, category_order = b.category_order, delivery_date = b.delivery_date,
         what_to_do = b.what_to_do, days_to_delivery = b.days_to_delivery
    from private.modelo_antes_20261006 b
   where b.tabela = 'actions'
     and not b.inserida
     and b.id = a.id
     and (a.sort_order is distinct from b.sort_order
          or a.category_order is distinct from b.category_order
          or a.delivery_date is distinct from b.delivery_date
          or a.what_to_do is distinct from b.what_to_do
          or a.days_to_delivery is distinct from b.days_to_delivery);

  update calendario.operacao_acoes oa
     set sort_order = b.sort_order, delivery_date = b.delivery_date,
         what_to_do = b.what_to_do, days_to_delivery = b.days_to_delivery
    from private.modelo_antes_20261006 b
   where b.tabela = 'operacao_acoes'
     and not b.inserida
     and b.id = oa.id
     and (oa.sort_order is distinct from b.sort_order
          or oa.delivery_date is distinct from b.delivery_date
          or oa.what_to_do is distinct from b.what_to_do
          or oa.days_to_delivery is distinct from b.days_to_delivery);

  raise notice 'Desfeito: % ações apagadas em eventos e % em operações (% iniciadas ficaram), % eventos de volta à data antiga',
    _apagadas, _apag_op, _ficaram, _datas;
end;
$$;

drop table if exists private.modelo_antes_20261006;

-- 3. As funções que a migração redefiniu voltam ao corpo de antes, ANTES de
-- private.modelo_alvo_vivo e private.modelo_do_evento saírem logo abaixo:
-- private.ordem_propagar_pacote, ordem_propagar_sugestao e
-- ordem_propagar_tipo_operacao, calendario.ordenar_bloco_evento e
-- propagate_action_order como em 20261006120000; propagate_category_order
-- como em 20260915220000; propagate_new_action como em 20261006210000;
-- propagate_action_update, propagate_delete_action_category e
-- propagate_event_date como em 20260723120000. Os corpos são os daquelas
-- migrações, iguais (só o delimitador vira $fn$ e o search_path é escrito
-- do jeito daqui), e os grants são os de sempre. Cada uma só volta se ainda
-- é a desta migração (a definição cita private.modelo_alvo_vivo): se o
-- rollback de uma migração mais velha já rodou antes deste (ordem trocada),
-- a função já é a de antes dela, ou nem existe, e fica como está.
do $$
begin
  -- private.ordem_propagar_pacote, como em 20261006120000.
  if coalesce(pg_get_functiondef(to_regprocedure('private.ordem_propagar_pacote(text, text)')) like '%modelo_alvo_vivo%', false) then
    execute $sql$
create or replace function private.ordem_propagar_pacote(_categoria text, _subcategoria text)
returns integer
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _modelo jsonb;
  _alvo   uuid;
  _n      integer := 0;
begin
  select coalesce(jsonb_agg(jsonb_build_object('bloco', t.category_key, 'texto', t.what_to_do)
                            order by t.sort_order, t.created_at, t.id),
                  '[]'::jsonb)
    into _modelo
    from calendario.action_templates t
   where t.event_category = _categoria
     and t.event_subcategory = _subcategoria;
  if jsonb_array_length(_modelo) = 0 then
    return 0;
  end if;

  for _alvo in
    select e.id
      from calendario.events e
     where e.event_category = _categoria
       and e.event_subcategory = _subcategoria
       and (e.suggested_event_id is null
            or not exists (select 1 from calendario.suggested_event_actions s
                            where s.suggested_event_id = e.suggested_event_id))
       and exists (select 1 from calendario.actions a where a.event_id = e.id)
  loop
    perform private.ordem_aplicar_modelo_evento(_alvo, _modelo, true);
    _n := _n + 1;
  end loop;

  for _alvo in
    select o.id
      from calendario.operacoes o
      join calendario.operacao_tipos t on t.key = o.tipo_key
     where t.pacote_categoria = _categoria
       and t.pacote_subcategoria = _subcategoria
       and exists (select 1 from calendario.operacao_acoes oa where oa.operacao_id = o.id)
  loop
    perform private.ordem_aplicar_modelo_operacao(_alvo, _modelo);
    _n := _n + 1;
  end loop;
  return _n;
end;
$fn$;
$sql$;
    execute 'revoke execute on function private.ordem_propagar_pacote(text, text) from public, anon, authenticated';
  end if;

  -- private.ordem_propagar_sugestao, como em 20261006120000.
  if coalesce(pg_get_functiondef(to_regprocedure('private.ordem_propagar_sugestao(uuid)')) like '%modelo_alvo_vivo%', false) then
    execute $sql$
create or replace function private.ordem_propagar_sugestao(_sugestao_id uuid)
returns integer
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _s      calendario.suggested_events%rowtype;
  _modelo jsonb;
  _alvo   uuid;
  _n      integer := 0;
begin
  select * into _s from calendario.suggested_events where id = _sugestao_id;
  if not found then
    raise exception 'Evento sugerido não encontrado' using errcode = 'no_data_found';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('bloco', s.category_key, 'texto', s.what_to_do)
                            order by s.sort_order, s.created_at, s.id),
                  '[]'::jsonb)
    into _modelo
    from calendario.suggested_event_actions s
   where s.suggested_event_id = _sugestao_id;
  if jsonb_array_length(_modelo) = 0 then
    return 0;
  end if;

  -- Os eventos ligados à sugestão e os antigos (de antes da ligação) com o
  -- mesmo nome e data que vieram do admin.
  for _alvo in
    select e.id
      from calendario.events e
     where (e.suggested_event_id = _sugestao_id
            or (e.suggested_event_id is null
                and coalesce(e.is_user_created, false) = false
                and e.name = _s.name
                and e.event_date = _s.event_date))
       and exists (select 1 from calendario.actions a where a.event_id = e.id)
  loop
    perform private.ordem_aplicar_modelo_evento(_alvo, _modelo, true);
    _n := _n + 1;
  end loop;
  return _n;
end;
$fn$;
$sql$;
    execute 'revoke execute on function private.ordem_propagar_sugestao(uuid) from public, anon, authenticated';
  end if;

  -- private.ordem_propagar_tipo_operacao, como em 20261006120000.
  if coalesce(pg_get_functiondef(to_regprocedure('private.ordem_propagar_tipo_operacao(text)')) like '%modelo_alvo_vivo%', false) then
    execute $sql$
create or replace function private.ordem_propagar_tipo_operacao(_tipo text)
returns integer
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _t      calendario.operacao_tipos%rowtype;
  _modelo jsonb;
  _alvo   uuid;
  _n      integer := 0;
begin
  select * into _t from calendario.operacao_tipos where key = _tipo;
  if not found then
    raise exception 'Tipo de operação não encontrado' using errcode = 'no_data_found';
  end if;
  if _t.pacote_subcategoria is not null then
    return 0;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('bloco', t.bloco, 'texto', t.what_to_do)
                            order by t.sort_order, t.created_at, t.id),
                  '[]'::jsonb)
    into _modelo
    from calendario.operacao_templates t
   where t.tipo_key = _tipo;
  if jsonb_array_length(_modelo) = 0 then
    return 0;
  end if;

  for _alvo in
    select o.id
      from calendario.operacoes o
     where o.tipo_key = _tipo
       and exists (select 1 from calendario.operacao_acoes oa where oa.operacao_id = o.id)
  loop
    perform private.ordem_aplicar_modelo_operacao(_alvo, _modelo);
    _n := _n + 1;
  end loop;
  return _n;
end;
$fn$;
$sql$;
    execute 'revoke execute on function private.ordem_propagar_tipo_operacao(text) from public, anon, authenticated';
  end if;

  -- calendario.ordenar_bloco_evento, como em 20261006120000.
  if coalesce(pg_get_functiondef(to_regprocedure('calendario.ordenar_bloco_evento(uuid, text, uuid[], text, text)')) like '%modelo_alvo_vivo%', false) then
    execute $sql$
create or replace function calendario.ordenar_bloco_evento(
  _event_id uuid, _bloco text, _ids uuid[], _coluna text default null, _direcao text default null
)
returns void
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _e      calendario.events%rowtype;
  _textos text[];
  _alvo   uuid;
begin
  if _bloco is null or length(_bloco) > 200 or length(_coluna) > 80
     or coalesce(cardinality(_ids), 0) > 500 then
    raise exception 'Input too long' using errcode = 'invalid_parameter_value';
  end if;
  if _direcao is not null and _direcao not in ('asc', 'desc') then
    raise exception 'Direção inválida' using errcode = 'invalid_parameter_value';
  end if;
  -- Seta sem coluna não desenha nada; coluna sem seta é crescente.
  _direcao := case when _coluna is null then null else coalesce(_direcao, 'asc') end;

  select * into _e from calendario.events where id = _event_id;
  if not found then
    raise exception 'Evento não encontrado' using errcode = 'no_data_found';
  end if;
  if not private.ordem_pode_ordenar(_e.user_id) then
    raise exception 'Sem permissão para ordenar este calendário' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from calendario.actions a where a.event_id = _event_id and a.category_key = _bloco) then
    raise exception 'Etapa não encontrada neste evento' using errcode = 'no_data_found';
  end if;
  if exists (
    select 1 from unnest(_ids) as u(id)
     where not exists (select 1 from calendario.actions a
                        where a.id = u.id and a.event_id = _event_id and a.category_key = _bloco)) then
    raise exception 'Uma das ações não é desta etapa' using errcode = 'invalid_parameter_value';
  end if;

  with pedida as (
    select u.id, min(u.ord) as pos
      from unnest(_ids) with ordinality as u(id, ord)
     group by u.id
  ), atual as (
    select a.id, p.pos as pedida,
           row_number() over (order by a.sort_order nulls last, a.created_at, a.id) as vaga
      from calendario.actions a
      left join pedida p on p.id = a.id
     where a.event_id = _event_id
       and a.category_key = _bloco
  ), final as (
    select id, row_number() over (order by (pedida is null), pedida, vaga) * 10 as pos
      from atual
  )
  update calendario.actions a
     set sort_order = f.pos::integer, updated_at = now()
    from final f
   where a.id = f.id
     and a.sort_order is distinct from f.pos::integer;

  if calendario.has_role(auth.uid(), 'admin'::calendario.app_role) and _e.user_id = auth.uid() then
    select array_agg(a.what_to_do order by a.sort_order nulls last, a.created_at, a.id) into _textos
      from calendario.actions a
     where a.event_id = _event_id
       and a.category_key = _bloco;
    for _alvo in
      select e.id
        from calendario.events e
       where e.name = _e.name
         and e.event_date = _e.event_date
         and e.id <> _e.id
         and not exists (select 1 from calendario.ordem_propria p
                          where p.event_id = e.id and p.bloco = _bloco)
    loop
      perform private.ordem_encaixar_bloco_evento(_alvo, _bloco, _textos);
    end loop;
  else
    insert into calendario.ordem_propria (user_id, event_id, bloco, coluna, direcao)
    values (_e.user_id, _event_id, _bloco, _coluna, _direcao)
    on conflict (event_id, bloco) where event_id is not null
    do update set coluna = excluded.coluna, direcao = excluded.direcao, updated_at = now();
  end if;
end;
$fn$;
$sql$;
    execute 'revoke execute on function calendario.ordenar_bloco_evento(uuid, text, uuid[], text, text) from public, anon';
    execute 'grant execute on function calendario.ordenar_bloco_evento(uuid, text, uuid[], text, text) to authenticated, service_role';
  end if;

  -- calendario.propagate_action_order, como em 20261006120000.
  if coalesce(pg_get_functiondef(to_regprocedure('calendario.propagate_action_order(text, date, text, jsonb)')) like '%modelo_alvo_vivo%', false) then
    execute $sql$
create or replace function calendario.propagate_action_order(
  _event_name text, _event_date date, _category_key text, _ordem jsonb
)
returns void
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _textos text[];
  _alvo   uuid;
begin
  if not calendario.has_role(auth.uid(),'admin') then raise exception 'Only admins can propagate changes'; end if;
  if jsonb_typeof(_ordem) <> 'array' then raise exception 'Ordem inválida'; end if;
  if length(_category_key) > 200 or jsonb_array_length(_ordem) > 500 then raise exception 'Input too long'; end if;

  select coalesce(array_agg(o.texto order by o.pos), '{}'::text[]) into _textos
    from jsonb_array_elements_text(_ordem) with ordinality as o(texto, pos);

  for _alvo in
    select e.id
      from calendario.events e
     where e.name = _event_name
       and e.event_date = _event_date
       and not exists (select 1 from calendario.ordem_propria p
                        where p.event_id = e.id and p.bloco = _category_key)
  loop
    perform private.ordem_encaixar_bloco_evento(_alvo, _category_key, _textos);
  end loop;
end; $fn$;
$sql$;
    execute 'revoke execute on function calendario.propagate_action_order(text, date, text, jsonb) from public, anon';
    execute 'grant execute on function calendario.propagate_action_order(text, date, text, jsonb) to authenticated, service_role';
  end if;

  -- calendario.propagate_category_order, como em 20260915220000.
  if coalesce(pg_get_functiondef(to_regprocedure('calendario.propagate_category_order(text, date, jsonb)')) like '%modelo_alvo_vivo%', false) then
    execute $sql$
create or replace function calendario.propagate_category_order(
  _event_name text, _event_date date, _ordem jsonb
)
returns void
language plpgsql
security definer
set search_path = calendario, public
as $fn$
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
end; $fn$;
$sql$;
    execute 'revoke execute on function calendario.propagate_category_order(text, date, jsonb) from public, anon';
    execute 'grant execute on function calendario.propagate_category_order(text, date, jsonb) to authenticated, service_role';
  end if;

  -- calendario.propagate_new_action, como em 20261006210000.
  if coalesce(pg_get_functiondef(to_regprocedure('calendario.propagate_new_action(text, date, text, text, integer)')) like '%modelo_alvo_vivo%', false) then
    execute $sql$
create or replace function calendario.propagate_new_action(
  _event_name text, _event_date date, _category_key text, _what_to_do text, _days_to_delivery integer
)
returns void
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _evt       record;
  _delivery  date;
  _editable  boolean;
  _hideable  boolean;
  _bloco     integer;
  _tem_etapa boolean;
  _pos       integer;
  _outra     boolean;
  _vaga      integer;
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
      -- Posição da ETAPA: a que ela já ocupa neste calendário, mesmo sem
      -- número (a cópia sem número fica junto da etapa, no fim; com o max + 1
      -- do evento ela levaria a etapa para o topo). "Existe" e "tem número"
      -- são perguntas separadas: o max nulo não diz que a etapa não existe.
      select max(category_order), count(*) > 0 into _bloco, _tem_etapa
        from calendario.actions where event_id = _evt.id and category_key = _category_key;
      if not _tem_etapa then
        -- Etapa que ainda não existe aqui entra no fim, nunca no topo: depois
        -- da última numerada, ou sem número quando alguma etapa do evento não
        -- tem (o sem número é o fim). Sem ação nenhuma no evento, o bool_or é
        -- nulo e ela recebe 1.
        select case when bool_or(category_order is null) then null
                    else coalesce(max(category_order), 0) + 1 end into _bloco
          from calendario.actions where event_id = _evt.id;
      end if;

      -- O buffet ordenou esta etapa por OUTRA coluna (não Entrega nem Data de
      -- entrega crescente)? Então a escolha dele fica e a nova vai para o fim.
      -- Marca sem coluna (arrastar, diálogo) não conta: a nova entra pelo prazo.
      -- Sem a tabela das marcas não há marca: entra pelo prazo (ver o começo).
      _outra := false;
      if to_regclass('calendario.ordem_propria') is not null then
        select exists (
          select 1
            from calendario.ordem_propria p
           where p.event_id = _evt.id
             and p.bloco = _category_key
             and p.coluna is not null
             and not (
               coalesce(p.direcao, 'asc') = 'asc'
               and (p.coluna in ('data', 'dias')
                    or exists (select 1
                                 from calendario.acao_colunas c
                                where c.id::text = p.coluna
                                  and c.chave in ('data', 'dias')))
             )
        ) into _outra;
      end if;

      if _outra then
        -- Posição da AÇÃO: fim da etapa, como sempre foi.
        select coalesce(max(sort_order), 0) + 10 into _pos
          from calendario.actions where event_id = _evt.id and category_key = _category_key;
      else
        -- Posição da AÇÃO: o lugar do prazo. A vaga (1, 2, 3...) é a da etapa
        -- inteira, ocultas inclusive, na ordem de hoje; a pergunta "quem vence
        -- antes" olha só as visíveis, como a tela: a nova fica logo antes da
        -- primeira visível que vence depois dela. Se nenhuma visível vence
        -- depois (ou a nova não tem prazo), ela vai para o fim da etapa.
        with etapa as (
          select coalesce(a.hidden, false) as oculta,
                 coalesce(a.days_to_delivery, _evt.event_date - a.delivery_date) as dias,
                 row_number() over (order by a.sort_order nulls last, a.created_at, a.id) as vaga
            from calendario.actions a
           where a.event_id = _evt.id
             and a.category_key = _category_key
        ), visiveis as (
          select vaga, dias, row_number() over (order by vaga) as n
            from etapa
           where not oculta
        ), acima as (
          -- Quantas visíveis ficam acima da nova: todas as que vencem antes
          -- dela ou no mesmo dia (no empate a nova é a mais recente). Uma
          -- visível sem prazo nunca puxa a nova para baixo dela.
          select case when _days_to_delivery is null then count(*)
                      else coalesce(max(n) filter (where dias >= _days_to_delivery), 0)
                 end as n
            from visiveis
        )
        select coalesce(
                 (select v.vaga from visiveis v join acima on v.n = acima.n + 1),
                 (select count(*) + 1 from etapa))
          into _vaga;

        -- Abre a vaga: quem está nela ou depois desce uma casa. A etapa sai
        -- numerada 10, 20, 30 e só a linha cujo número muda é gravada.
        update calendario.actions a
           set sort_order = d.pos, updated_at = now()
          from (select e.id,
                       ((e.vaga + case when e.vaga >= _vaga then 1 else 0 end) * 10)::integer as pos
                  from (select x.id,
                               row_number() over (order by x.sort_order nulls last, x.created_at, x.id) as vaga
                          from calendario.actions x
                         where x.event_id = _evt.id
                           and x.category_key = _category_key) e) d
         where a.id = d.id
           and a.sort_order is distinct from d.pos;

        _pos := _vaga * 10;
      end if;

      insert into calendario.actions (event_id, user_id, category_key, what_to_do, days_to_delivery, delivery_date, status, editable, hideable, category_order, sort_order)
      values (_evt.id, _evt.user_id, _category_key, _what_to_do, _days_to_delivery, _delivery, 'Pendente', coalesce(_editable, true), coalesce(_hideable, true), _bloco, _pos);
    end if;
  end loop;
end; $fn$;
$sql$;
    execute 'revoke execute on function calendario.propagate_new_action(text, date, text, text, integer) from public, anon';
    execute 'grant execute on function calendario.propagate_new_action(text, date, text, text, integer) to authenticated, service_role';
  end if;

  -- calendario.propagate_action_update, como em 20260723120000.
  if coalesce(pg_get_functiondef(to_regprocedure('calendario.propagate_action_update(text, date, text, text, text, integer, date)')) like '%modelo_alvo_vivo%', false) then
    execute $sql$
create or replace function calendario.propagate_action_update(_event_name text, _event_date date, _category_key text, _old_what_to_do text, _new_what_to_do text, _days_to_delivery integer, _delivery_date date)
returns void
language plpgsql
security definer
set search_path = calendario, public
as $fn$
begin
  if not calendario.has_role(auth.uid(),'admin') then raise exception 'Only admins can propagate changes'; end if;
  if length(_new_what_to_do) > 1000 or length(_category_key) > 200 then raise exception 'Input too long'; end if;
  update calendario.actions a
  set what_to_do = _new_what_to_do, days_to_delivery = _days_to_delivery, delivery_date = _delivery_date, updated_at = now()
  from calendario.events e
  where a.event_id = e.id and e.name = _event_name and e.event_date = _event_date
    and a.category_key = _category_key and a.what_to_do = _old_what_to_do;
end; $fn$;
$sql$;
    execute 'revoke execute on function calendario.propagate_action_update(text, date, text, text, text, integer, date) from public, anon';
    execute 'grant execute on function calendario.propagate_action_update(text, date, text, text, text, integer, date) to authenticated, service_role';
  end if;

  -- calendario.propagate_delete_action_category, como em 20260723120000.
  if coalesce(pg_get_functiondef(to_regprocedure('calendario.propagate_delete_action_category(text, date, text)')) like '%modelo_alvo_vivo%', false) then
    execute $sql$
create or replace function calendario.propagate_delete_action_category(_event_name text, _event_date date, _category_key text)
returns void
language plpgsql
security definer
set search_path = calendario, public
as $fn$
begin
  if not calendario.has_role(auth.uid(),'admin') then raise exception 'Only admins can propagate changes'; end if;
  delete from calendario.actions
  where category_key = _category_key
    and event_id in (select id from calendario.events where name = _event_name and event_date = _event_date);
end; $fn$;
$sql$;
    execute 'revoke execute on function calendario.propagate_delete_action_category(text, date, text) from public, anon';
    execute 'grant execute on function calendario.propagate_delete_action_category(text, date, text) to authenticated, service_role';
  end if;

  -- calendario.propagate_event_date, como em 20260723120000.
  if coalesce(pg_get_functiondef(to_regprocedure('calendario.propagate_event_date(text, date, date)')) like '%modelo_alvo_vivo%', false) then
    execute $sql$
create or replace function calendario.propagate_event_date(_event_name text, _old_date date, _new_date date)
returns void
language plpgsql
security definer
set search_path = calendario, public
as $fn$
begin
  if not calendario.has_role(auth.uid(),'admin') then raise exception 'Only admins can propagate changes'; end if;
  update calendario.events set event_date = _new_date, updated_at = now()
  where name = _event_name and event_date = _old_date;
  update calendario.actions a set delivery_date = _new_date - a.days_to_delivery, updated_at = now()
  from calendario.events e
  where a.event_id = e.id and e.name = _event_name and e.event_date = _new_date and a.days_to_delivery is not null;
end; $fn$;
$sql$;
    execute 'revoke execute on function calendario.propagate_event_date(text, date, date) from public, anon';
    execute 'grant execute on function calendario.propagate_event_date(text, date, date) to authenticated, service_role';
  end if;
end;
$$;

-- 4. As funções (as dos gatilhos já não têm gatilho).
drop function if exists private.modelo_tipo_trocou_pacote();
drop function if exists private.modelo_operacao_mudou();
drop function if exists private.modelo_evento_mudou();
drop function if exists private.modelo_data_mudou();
drop function if exists private.modelo_tipo_mudou();
drop function if exists private.modelo_pacote_mudou();
drop function if exists private.modelo_sugestao_mudou();
drop function if exists private.modelo_tipo_novas();
drop function if exists private.modelo_pacote_novas();
drop function if exists private.modelo_sugestao_novas();
drop function if exists private.modelo_id_so_do_banco();
drop function if exists private.modelo_liga_acao_da_operacao();
drop function if exists private.modelo_liga_acao();
drop function if exists private.modelo_data_dos_eventos(uuid, date, text, date, boolean);
drop function if exists private.modelo_desligar(uuid, text, integer, uuid[], uuid[]);
drop function if exists private.modelo_mudar_ligadas(uuid, text, text, text, text, integer, integer, boolean, uuid[], uuid[]);
drop function if exists private.modelo_religar_operacao(uuid);
drop function if exists private.modelo_religar_evento(uuid);
drop function if exists private.modelo_levar_a_operacao(uuid, uuid, boolean);
drop function if exists private.modelo_levar_ao_evento(uuid, uuid, boolean);
drop function if exists private.modelo_renomear_etapa_operacao(uuid, text, text);
drop function if exists private.modelo_renomear_etapa_evento(uuid, text, text);
drop function if exists private.modelo_alinhar_etapas_operacao(uuid);
drop function if exists private.modelo_alinhar_etapas_evento(uuid);
drop function if exists private.modelo_lugar_na_operacao(uuid, text, integer, uuid, boolean);
drop function if exists private.modelo_lugar_no_evento(uuid, text, integer, uuid, boolean);
drop function if exists private.modelo_operacoes_do_tipo(text);
drop function if exists private.modelo_alvo_vivo(uuid, uuid);
drop function if exists private.modelo_operacoes_do_pacote(text, text);
drop function if exists private.modelo_eventos_do_pacote(text, text);
drop function if exists private.modelo_eventos_da_sugestao(uuid);
drop function if exists private.modelo_linhas_da_operacao(uuid);
drop function if exists private.modelo_da_operacao(uuid);
drop function if exists private.modelo_linhas_do_evento(uuid);
drop function if exists private.modelo_do_evento(uuid);

-- 5. A coluna (o índice sai junto).
drop index if exists calendario.idx_actions_modelo;
drop index if exists calendario.idx_operacao_acoes_modelo;
alter table calendario.actions        drop column if exists modelo_id;
alter table calendario.operacao_acoes drop column if exists modelo_id;

notify pgrst, 'reload schema';

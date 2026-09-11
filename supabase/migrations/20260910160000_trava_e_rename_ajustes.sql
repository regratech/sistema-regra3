-- Fechando o que a revisão adversarial encontrou nas duas migrations de hoje.
-- Cada item aqui foi reproduzido no banco de produção, dentro de transação
-- desfeita, antes de virar correção.
--
-- 1) A TRAVA NÃO OLHAVA O PAI DA AÇÃO.
--    Protegíamos texto, prazo e `hidden`, mas não `event_id` / `operacao_id`.
--    O dono do buffet é dono dos dois eventos, e a policy só confere
--    `auth.uid() = user_id`: um UPDATE trocando o pai movia a ação obrigatória
--    para outro evento e ela SUMIA do checklist — o mesmo resultado de ocultar
--    ou excluir, que é justamente o que a regra proíbe. Reproduzido com uma
--    ação travada real (`calendario.operacao_acoes`).
--
-- 2) O NOME DA ETAPA TAMBÉM É DO MÉTODO.
--    `category_key` (actions) e `bloco` (operacao_acoes) são o cabeçalho que
--    agrupa o checklist e vêm do pacote do admin. Ficavam livres.
--
--    Estas colunas são a IDENTIDADE da ação: de quem ela é, onde ela mora e em
--    que etapa. Nenhuma tela do usuário as altera — por isso a recusa vale para
--    toda ação do método, travada ou não, e não só para a travada.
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

  -- Identidade da ação do método: dono, evento/operação e etapa. Mover a ação
  -- para outro pai tira ela do checklist sem passar por "ocultar"; renomear a
  -- etapa desmancha o agrupamento do método (e o escopo das colunas
  -- personalizadas, que é chaveado por ela).
  if new.user_id is distinct from old.user_id then
    raise exception 'Ação do método: não é possível trocar o dono.';
  end if;
  if tg_table_name = 'actions' then
    if new.event_id is distinct from old.event_id then
      raise exception 'Ação do método: não é possível movê-la para outro evento.';
    end if;
    if new.category_key is distinct from old.category_key then
      raise exception 'Ação do método: a etapa é definida pelo administrador.';
    end if;
  else
    if new.operacao_id is distinct from old.operacao_id then
      raise exception 'Ação do método: não é possível movê-la para outra operação.';
    end if;
    if new.bloco is distinct from old.bloco then
      raise exception 'Ação do método: o bloco é definido pelo administrador.';
    end if;
  end if;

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

-- 3) A COLISÃO DO RENAME SÓ OLHAVA A TABELA-FONTE.
--    Excluir uma subcategoria apaga só a linha dela: o pacote de ações-modelo,
--    os sugeridos e os eventos ficam com o nome órfão. Renomear OUTRA
--    subcategoria para esse nome morto passava pela checagem (não há linha em
--    `event_subcategories`) e fundia os dois pacotes em silêncio — sem coluna
--    de proveniência, ou seja, sem desfazer. Agora o nome de destino tem de
--    estar livre nas quatro tabelas.
create or replace function calendario.renomear_subcategoria(
  _category_key text,
  _old_name     text,
  _new_name     text
)
returns jsonb
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  _sub_id    uuid;
  _velho     text := btrim(_old_name);
  _novo      text := btrim(_new_name);
  _templates int;
  _sugeridos int;
  _eventos   int;
  _orfaos    int;
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Only admins can rename subcategories';
  end if;

  if _novo = '' then
    raise exception 'O nome da subcategoria não pode ficar vazio';
  end if;
  if length(_novo) > 200 then
    raise exception 'Nome de subcategoria muito longo';
  end if;
  if _velho = _novo then
    return jsonb_build_object('templates', 0, 'sugeridos', 0, 'eventos', 0);
  end if;

  select id into _sub_id
    from calendario.event_subcategories
   where category_key = _category_key and name = _velho
   for update;
  if _sub_id is null then
    raise exception 'A subcategoria "%" não existe nesta categoria', _velho;
  end if;

  if exists (
    select 1 from calendario.event_subcategories
     where category_key = _category_key and name = _novo
  ) then
    raise exception 'Já existe uma subcategoria "%" nesta categoria', _novo;
  end if;

  -- Nome livre na lista, mas ainda em uso por conteúdo órfão de uma
  -- subcategoria que foi excluída: renomear para cá misturaria os dois.
  select count(*) into _orfaos from (
    select 1 from calendario.action_templates
      where event_category = _category_key and event_subcategory = _novo
    union all
    select 1 from calendario.suggested_events
      where event_category = _category_key and event_subcategory = _novo
    union all
    select 1 from calendario.events
      where event_category = _category_key and event_subcategory = _novo
  ) x;
  if _orfaos > 0 then
    raise exception
      'O nome "%" ainda está em uso por % registro(s) de uma subcategoria excluída. Renomear para cá misturaria os dois pacotes.',
      _novo, _orfaos;
  end if;

  update calendario.action_templates
     set event_subcategory = _novo
   where event_category = _category_key and event_subcategory = _velho;
  get diagnostics _templates = row_count;

  update calendario.suggested_events
     set event_subcategory = _novo
   where event_category = _category_key and event_subcategory = _velho;
  get diagnostics _sugeridos = row_count;

  update calendario.events
     set event_subcategory = _novo, updated_at = now()
   where event_category = _category_key and event_subcategory = _velho;
  get diagnostics _eventos = row_count;

  update calendario.event_subcategories
     set name = _novo
   where id = _sub_id;

  return jsonb_build_object(
    'templates', _templates,
    'sugeridos', _sugeridos,
    'eventos',   _eventos
  );
end;
$$;

-- 4) A RPC NASCEU COM EXECUTE PARA PUBLIC.
--    `create function` dá EXECUTE ao PUBLIC por padrão, e o `anon` herda daí —
--    o advisor de segurança do projeto acusou. O gate de admin lá dentro
--    segura, mas a porta não devia estar aberta: mesmo tratamento que as
--    `propagate_*` receberam na migration de higiene 20260811120000.
revoke execute on function calendario.renomear_subcategoria(text, text, text) from public;
grant execute on function calendario.renomear_subcategoria(text, text, text) to authenticated;

-- Mesma coisa para a função de gatilho: ela não precisa de EXECUTE para
-- disparar (o Postgres só exige o privilégio para CRIAR o trigger), e o EXECUTE
-- que vem de fábrica só servia para acender o mesmo aviso do advisor.
revoke execute on function calendario.acao_trava_do_admin() from public;
revoke execute on function calendario.acao_trava_do_admin() from anon;
revoke execute on function calendario.acao_trava_do_admin() from authenticated;

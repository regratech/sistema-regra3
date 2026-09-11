-- Renomear uma subcategoria de evento SEM orfanar nada.
--
-- O nome da subcategoria não é chave em lugar nenhum: ele é TEXTO copiado em
-- três tabelas (`action_templates.event_subcategory`, `suggested_events.
-- event_subcategory` e `events.event_subcategory`), sem FK e sem cascade. Um
-- UPDATE só na linha de `event_subcategories` renomeia o rótulo e deixa o
-- pacote de ações-modelo apontando para um nome que não existe mais — e o
-- estrago é SILENCIOSO: `getTemplates` devolve lista vazia, e quem cria um
-- evento daquela subcategoria recebe um evento sem nenhuma ação, sem erro.
--
-- Por isso é uma RPC e não quatro chamadas do PostgREST: são quatro tabelas, e
-- o supabase-js não abre transação. Uma falha de rede no meio deixaria metade
-- renomeada, que é exatamente o estado que orfana.
--
-- Molde: `calendario.propagate_event_name` — mesma família de RPC que atravessa
-- o dado de TODOS os usuários e por isso exige `has_role(admin)` na primeira
-- linha.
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
begin
  -- SECURITY DEFINER escreve em `events` de todo mundo: sem esta linha,
  -- qualquer usuário logado renomearia a etiqueta do sistema inteiro.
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

  -- `for update` serializa dois admins renomeando ao mesmo tempo: sem isso os
  -- UPDATEs se intercalam e o pacote acaba partido em dois nomes.
  select id into _sub_id
    from calendario.event_subcategories
   where category_key = _category_key and name = _velho
   for update;
  if _sub_id is null then
    raise exception 'A subcategoria "%" não existe nesta categoria', _velho;
  end if;

  -- Colisão é recusada, NUNCA fundida — e antes de qualquer UPDATE. O unique
  -- existe só em `event_subcategories`; as três tabelas dependentes aceitariam
  -- a fusão calada, e depois não há coluna nenhuma que diga de onde cada
  -- ação-modelo veio: não existe desfazer.
  if exists (
    select 1 from calendario.event_subcategories
     where category_key = _category_key and name = _novo
  ) then
    raise exception 'Já existe uma subcategoria "%" nesta categoria', _novo;
  end if;

  -- Ordem: dependentes primeiro, a fonte por último. Dentro da transação tanto
  -- faz para a consistência; importa se um dia alguém quebrar isto em passos.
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

  -- Devolve as contagens para a tela dizer ao admin o que foi arrastado junto.
  return jsonb_build_object(
    'templates', _templates,
    'sugeridos', _sugeridos,
    'eventos',   _eventos
  );
end;
$$;

-- `authenticated` pode chamar; quem barra é o has_role lá dentro, igual às
-- outras propagate_*.
grant execute on function calendario.renomear_subcategoria(text, text, text) to authenticated;

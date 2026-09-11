-- Virar o cadeado no pacote do admin passa a alcançar o que JÁ está criado.
--
-- Até aqui `editable`/`hideable` eram copiados do modelo para a ação do usuário
-- UMA vez, no momento em que o evento (ou a operação) nascia. Depois disso, o
-- interruptor da tela de administração mexia só no modelo: o admin travava uma
-- ação e continuava destravada nos calendários de todo mundo — travada só para
-- quem criasse evento dali para a frente. Na prática, a trava não travava nada
-- do que já existia.
--
-- São duas RPCs porque são dois mundos com chaves diferentes: a ação de
-- calendário se identifica por (categoria, subcategoria, etapa, texto) e a de
-- operação por (tipo, bloco, texto). Em nenhum dos dois casos existe FK do
-- modelo para a cópia — a ligação é por conteúdo, e é por isso que a busca
-- casa exatamente esses campos.
--
-- `is_user_created = false` em toda parte: o que o buffet criou é dele, e o
-- método nunca o alcança.
create or replace function calendario.propagate_trava_acao(
  _event_category    text,
  _event_subcategory text,
  _category_key      text,
  _what_to_do        text,
  _editable          boolean,
  _hideable          boolean
)
returns integer
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare _n integer;
begin
  -- Escreve na ação de TODOS os usuários: só admin, como as outras propagate_*.
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Only admins can propagate changes';
  end if;

  update calendario.actions a
     set editable = _editable,
         hideable = _hideable,
         -- Coerência com a regra: o que está travado não fica oculto. Sem esta
         -- linha, a ação que o buffet já tinha escondido continuaria escondida
         -- para sempre — e o trigger da trava recusaria mostrá-la de volta.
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
$$;

create or replace function calendario.propagate_trava_operacao(
  _tipo_key   text,
  _bloco      text,
  _what_to_do text,
  _editable   boolean,
  _hideable   boolean
)
returns integer
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare _n integer;
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Only admins can propagate changes';
  end if;

  update calendario.operacao_acoes oa
     set editable = _editable,
         hideable = _hideable,
         hidden   = case when _editable = false or _hideable = false then false else oa.hidden end
    from calendario.operacoes o
   where o.id = oa.operacao_id
     and o.tipo_key = _tipo_key
     and oa.bloco = _bloco
     and oa.what_to_do = _what_to_do
     and coalesce(oa.is_user_created, false) = false
     and (oa.editable is distinct from _editable
       or oa.hideable is distinct from _hideable
       or ((_editable = false or _hideable = false) and oa.hidden));
  get diagnostics _n = row_count;
  return _n;
end;
$$;

revoke execute on function calendario.propagate_trava_acao(text, text, text, text, boolean, boolean) from public;
revoke execute on function calendario.propagate_trava_operacao(text, text, text, boolean, boolean) from public;
grant execute on function calendario.propagate_trava_acao(text, text, text, text, boolean, boolean) to authenticated;
grant execute on function calendario.propagate_trava_operacao(text, text, text, boolean, boolean) to authenticated;

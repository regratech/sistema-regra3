-- Desfaz 20261006120000_ordenacao_tabelas.sql: a ordem das ações volta a ser
-- só do admin (o buffet volta a não ordenar a etapa pelo cabeçalho) e as
-- demais tabelas perdem a ordem guardada no banco.
--
-- APAGA DADOS: as marcas de ordem própria (calendario.ordem_propria) e as
-- ordens escolhidas nas tabelas, a de cada usuário e o padrão do admin
-- (calendario.ordem_tabelas).
--
-- DEVOLVE A ORDEM DE ANTES: a migração pôs na ordem de entrega os modelos e
-- cada etapa dos eventos e operações (pelos prazos dela), guardando os
-- números de antes em private.ordem_antes_da_entrega_20261006. Este rollback devolve
-- esses números (sort_order e category_order) às linhas que já existiam e
-- depois apaga a tabela da foto. Atenção: nessas linhas volta também o que
-- foi ordenado DEPOIS da migração (cabeçalho, arrastar, diálogo, propagação);
-- a linha criada depois fica com o número dela e pode empatar com uma
-- devolvida até alguém ordenar a etapa de novo.
--
-- ORDEM COM O SITE: volte o site antes ou junto. O site novo funciona no banco
-- antigo para LER (sem marcas, tabelas na ordem padrão do sistema), mas toda
-- ordenação das tabelas de ações e as propagações dos modelos respondem "Falta
-- aplicar a atualização do banco para a ordenação".
--
-- propagate_action_order volta exatamente como em 20260915220000_ordem_das_acoes.sql
-- (mesma assinatura, então o site antigo segue chamando a mesma função).
set local lock_timeout = '5s';

-- 0. Os números de antes da ordem de entrega, ANTES de derrubar o resto. A
-- trava acao_trava_do_admin deixa passar (rodado sem login) e nem olharia
-- estas duas colunas. Sem a foto (rollback rodado pela segunda vez, ou banco
-- onde ela nunca existiu) não há o que devolver e o rollback segue adiante.
-- O PL/pgSQL só prepara cada update na hora de rodar, então a tabela ausente
-- não quebra o bloco.
do $$
begin
  if to_regclass('private.ordem_antes_da_entrega_20261006') is not null then
    update calendario.action_templates t
       set sort_order = b.sort_order
      from private.ordem_antes_da_entrega_20261006 b
     where b.tabela = 'action_templates'
       and b.id = t.id
       and t.sort_order is distinct from b.sort_order;

    update calendario.suggested_event_actions s
       set sort_order = b.sort_order
      from private.ordem_antes_da_entrega_20261006 b
     where b.tabela = 'suggested_event_actions'
       and b.id = s.id
       and s.sort_order is distinct from b.sort_order;

    update calendario.operacao_templates o
       set sort_order = b.sort_order
      from private.ordem_antes_da_entrega_20261006 b
     where b.tabela = 'operacao_templates'
       and b.id = o.id
       and o.sort_order is distinct from b.sort_order;

    update calendario.actions a
       set sort_order = b.sort_order, category_order = b.category_order, updated_at = now()
      from private.ordem_antes_da_entrega_20261006 b
     where b.tabela = 'actions'
       and b.id = a.id
       and (a.sort_order is distinct from b.sort_order or a.category_order is distinct from b.category_order);

    update calendario.operacao_acoes oa
       set sort_order = b.sort_order, updated_at = now()
      from private.ordem_antes_da_entrega_20261006 b
     where b.tabela = 'operacao_acoes'
       and b.id = oa.id
       and oa.sort_order is distinct from b.sort_order;
  end if;
end;
$$;

drop table if exists private.ordem_antes_da_entrega_20261006;

-- 1. As RPCs novas.
drop function if exists calendario.ordenar_bloco_evento(uuid, text, uuid[], text, text);
drop function if exists calendario.ordenar_bloco_operacao(uuid, text, uuid[], text, text);
drop function if exists calendario.voltar_ordem_padrao_evento(uuid, text);
drop function if exists calendario.voltar_ordem_padrao_operacao(uuid, text);
drop function if exists calendario.propagar_ordem_sugestao(uuid);
drop function if exists calendario.propagar_ordem_pacote(text, text);
drop function if exists calendario.propagar_ordem_tipo_operacao(text);
drop function if exists calendario.salvar_ordem_tabela(text, text, boolean, boolean);
drop function if exists calendario.limpar_ordem_tabela(text);

-- 2. propagate_action_order de antes: casa por texto, só nas ações do admin, em
-- todo evento de mesmo nome e data. Recriada ANTES de as funções internas
-- saírem, porque a versão nova chama private.ordem_encaixar_bloco_evento.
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

revoke execute on function calendario.propagate_action_order(text, date, text, jsonb) from public, anon;
grant execute on function calendario.propagate_action_order(text, date, text, jsonb)  to authenticated, service_role;

-- 3. As contas internas (as propagações primeiro: elas chamam as outras).
drop function if exists private.ordem_propagar_sugestao(uuid);
drop function if exists private.ordem_propagar_pacote(text, text);
drop function if exists private.ordem_propagar_tipo_operacao(text);
drop function if exists private.ordem_entrega_bloco_evento(uuid, text);
drop function if exists private.ordem_entrega_operacao(uuid);
drop function if exists private.ordem_aplicar_modelo_operacao(uuid, jsonb);
drop function if exists private.ordem_aplicar_modelo_evento(uuid, jsonb, boolean);
drop function if exists private.ordem_encaixar_bloco_evento(uuid, text, text[]);
drop function if exists private.ordem_modelo_da_operacao(uuid);
drop function if exists private.ordem_modelo_do_evento(uuid);
drop function if exists private.ordem_pode_ordenar(uuid);

-- 4. As duas tabelas (as políticas e os índices saem junto).
drop table if exists calendario.ordem_tabelas;
drop table if exists calendario.ordem_propria;

notify pgrst, 'reload schema';

-- O evento do buffet segue o modelo do admin (06/10/2026; revisto em 07/10/2026).
--
-- POR QUÊ: o dono, como admin, abriu "Editar ações de vendas" > Natal
-- (24/12/2026), criou a ação "Teste" (88 dias) e a duplicou. Entrou com a
-- conta de um buffet: o Natal dele (01/12/2026) não tinha mudado nada e as
-- etapas estavam em outra ordem. "Ele deveria seguir o que está no adm."
-- Até aqui o modelo (evento sugerido, pacote das Ações padrão, ações padrão
-- do tipo de operação) só valia para o evento ou a operação que nascesse
-- depois; a ORDEM já descia (20261006120000), o resto não.
--
-- AS REGRAS (decisões do dono):
--   1. Ação criada ou duplicada no modelo chega na hora aos eventos e às
--      operações que já existem, no lugar do prazo dela na etapa (a regra da
--      20261006210000; a exceção é a etapa que o buffet ordenou por OUTRA
--      coluna, onde ela vai para o fim). As que faltam hoje entram agora, no
--      ajuste único da seção 7.
--   2. Texto ou prazo mudado no modelo muda nos eventos, menos onde o buffet
--      mexeu: o campo da ação só muda se ainda é igual ao valor ANTIGO do
--      modelo. Etapa renomeada idem. O que o admin mudou ANTES desta migração
--      também desce (decisão de 07/10/2026): a ação ligada e Pendente cujo
--      prazo é o valor antigo do admin, isto é, o mesmo valor em dois ou mais
--      buffets (contados pelo dono do evento), recebe o prazo do modelo, com
--      a entrega recalculada; o mesmo com o texto. O valor que só um buffet
--      tem é dele e fica. Vale para os três modelos (seção 7.1c).
--   3. Ação excluída do modelo sai dos eventos só onde está Pendente e o
--      buffet não mexeu nela (texto, prazo, nota e responsável iguais aos do
--      modelo). Nas outras (Iniciado, Concluído, ou a Pendente que o buffet
--      reescreveu ou anotou) ela fica e deixa de estar ligada ao modelo.
--      Decisão do dono de 07/10/2026.
--   4. Data do evento sugerido: os eventos ligados a ele passam a ter a data
--      do modelo e as entregas são recalculadas (entrega = data do evento -
--      dias, onde há dias). Vale agora (o Natal de 01/12 vai para 24/12) e
--      quando o admin mudar a data depois, menos no evento cuja data o buffet
--      já tinha trocado (ele não está mais na data antiga do modelo).
--   5. A ordem das ETAPAS no evento é a do modelo (o buffet não reordena
--      etapas).
--   6. O evento ou a operação que já passou (data antes de hoje, no dia de
--      Brasília) só segue o modelo enquanto tiver ao menos uma ação Pendente
--      ("sim, se tiver pendente", 07/10/2026). Sem nenhuma, fica como está:
--      não recebe ação nova, não muda texto, prazo nem data, não tem as
--      etapas nem as ações reordenadas e não perde ação na exclusão. Evento
--      sem data conta como futuro; a operação usa operacoes.event_date. A
--      regra mora numa função só, private.modelo_alvo_vivo, que todas as
--      listas de alvos usam: os gatilhos, o ajuste, a ordem das telas de
--      modelo (private.ordem_propagar_*) e o admin publicando pelo próprio
--      calendário (propagate_new_action, propagate_action_update,
--      propagate_delete_action_category, propagate_event_date,
--      propagate_category_order, propagate_action_order e
--      ordenar_bloco_evento; seção 5b). Nesses caminhos do calendário do
--      admin o evento dele não passa pela régua: é ele quem está publicando.
--      Continuam chegando ao que já passou o cadeado (propagate_trava_*) e os
--      dados do evento que não são ação (nome, categoria, potencial de
--      vendas, sugestão e se tem ações). Efeito da leitura literal: o que já
--      passou e ainda tem uma Pendente recebe a ação nova com a entrega já
--      vencida (data do evento - dias), que aparece atrasada nas próximas
--      ações do buffet; hoje são as duas degustações de 28 e 29/09, com todas
--      as ações Pendente.
--
-- COMO: a ação do evento (calendario.actions) e a da operação
-- (calendario.operacao_acoes) ganham modelo_id, o id da linha do modelo de
-- onde vieram (suggested_event_actions, action_templates ou
-- operacao_templates; sem FK, porque são três tabelas). Quem liga é o banco,
-- num gatilho BEFORE INSERT: publicar, semear, criar evento do pacote,
-- propagate_new_event e propagate_new_action, instanciar operação, aplicar
-- ações padrão e a degustação aberta pelo comercial ligam sem mudar o código
-- de nenhum deles (propagate_new_action só ganha a régua da regra 6, na
-- seção 5b). Os gatilhos AFTER das três tabelas de modelo (e o da data
-- do evento sugerido) levam as mudanças às ações ligadas. Quando o evento ou
-- a operação troca de modelo (outra categoria, o tipo ganhou pacote, o
-- evento sugerido ganhou as primeiras ações), a ligação é refeita
-- (modelo_religar_*): a ligação velha nunca mexe num evento que já segue
-- outro modelo. Só o banco grava modelo_id; o site e a API não conseguem.
--
-- QUAL É O MODELO de cada um (os mesmos alvos de private.ordem_propagar_*,
-- 20261006120000): o evento com evento sugerido que tem ações próprias segue
-- as ações dele (o antigo, sem a ligação, com o mesmo nome e data e vindo do
-- admin, também); senão segue o pacote da categoria e subcategoria. O evento
-- que o buffet criou só segue enquanto tiver ações do método (o vazio, como
-- "Loja Maria Modas", não recebe o pacote inteiro). A operação segue o pacote
-- quando o tipo aponta para um (as degustações); senão, as ações padrão do
-- tipo. private.ordem_propagar_pacote passa a pular o evento que segue um
-- evento sugerido, para a ordem e o conteúdo usarem a mesma divisão.
--
-- O QUE NUNCA ACONTECE: a ação criada pelo buffet (is_user_created) nunca é
-- ligada, nunca muda e nunca é apagada por aqui. A ação de outro dono dentro
-- do evento (o RLS de actions confere só user_id) também não. Os gatilhos
-- não mexem no cadeado (editable, hideable: já descem por propagate_trava_*)
-- nem na ordem pedida pelo cabeçalho (propagar_ordem_*). Mudança só de
-- sort_order no modelo (as telas renumeram muito) não dispara nada (WHEN nos
-- gatilhos).
--
-- A TRAVA acao_trava_do_admin: os gatilhos de modelo rodam quando o admin
-- mexe no modelo (só ele escreve nas três tabelas e em suggested_events, pelo
-- RLS) e a trava deixa o admin passar logo na entrada; rodando sem login
-- (esta migração, o service_role) ela também deixa. O religar, que pode
-- rodar quando o buffet troca a categoria do próprio evento, só grava
-- modelo_id, coluna que a trava não olha.
--
-- NÚMEROS conferidos nos dados reais em 07/10/2026 (só leitura), ver o
-- relatório. Sem as 3 ações de teste ("Teste" e "Teste (cópia)" no Natal,
-- "teste" no Black Friday), que o dono exclui do modelo antes de aplicar:
-- 479 ações do método ligadas pelo texto e 92 pela posição na etapa (as
-- linhas antigas do modelo cujo texto o admin mudou depois de publicar: 84
-- nos 7 Natais de 01/12, 8 no Natal de 24/12); 196 ações recebem o prazo do
-- modelo no lugar do prazo antigo do admin (191 nos 7 Natais de 01/12, 5
-- nos 3 Black Fridays) e 84 o texto (nos 7 Natais de 01/12); o Natal de
-- 24/12 e o "Casamento Antonio" ficam com os prazos deles (valores que só
-- eles têm) e a ação que não está Pendente fica como está; 77 ações novas (11
-- em cada um dos 7 Natais de 01/12); 16 do método ficam sem par (a etapa
-- "Sugestão de serviços", que saiu do modelo); 7 eventos mudam de data (253
-- entregas recalculadas); 469 ações mudam o número da etapa; cerca de 47
-- ações já existentes mudam de número e de lugar dentro da etapa (37
-- descem, 10 sobem). Este último é de uma simulação local da conta do lugar
-- (não do banco) e pode variar um pouco nos empates; a conferência mede o
-- de verdade depois de aplicar. Operações: 68 ligadas, nenhuma nova,
-- nenhuma muda. Nada fica de fora pela regra 6, nem no ajuste nem na ordem:
-- as duas degustações (28 e 29/09) já passaram, mas todas as ações delas
-- estão Pendente, e o único evento que já passou ("Loja Maria Modas", 02/10)
-- não tem ação nenhuma.
--
-- Desfazer: ROLLBACK-20261006220000_evento_segue_o_modelo.sql.
set local lock_timeout = '5s';

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. A FOTO DE ANTES (para o ROLLBACK)
-- ═══════════════════════════════════════════════════════════════════════════
-- Os números de ordem, o texto, o prazo e a data de entrega de cada ação, e a
-- data de cada evento, antes do ajuste. No fim da migração a foto fica só com
-- o que o ajuste mudou (e com as ações que ele inseriu, marcadas em
-- "inserida"), para o ROLLBACK não desfazer o que os buffets mudarem depois
-- nas outras linhas. Rodar de novo não troca a foto (on conflict do nothing).
create table if not exists private.modelo_antes_20261006 (
  tabela           text    not null,
  id               uuid    not null,
  sort_order       integer,
  category_order   integer,
  delivery_date    date,
  what_to_do       text,
  days_to_delivery integer,
  event_date       date,
  inserida         boolean not null default false,
  primary key (tabela, id)
);

comment on table private.modelo_antes_20261006 is
  'Antes do ajuste de 20261006220000 (evento segue o modelo): ordem, texto, prazo, entrega e data que ele mudou e as ações que ele inseriu. O ROLLBACK devolve e apaga.';

alter table private.modelo_antes_20261006 enable row level security;
revoke all on private.modelo_antes_20261006 from public, anon, authenticated, service_role;

insert into private.modelo_antes_20261006 (tabela, id, sort_order, category_order, delivery_date, what_to_do, days_to_delivery)
select 'actions', a.id, a.sort_order, a.category_order, a.delivery_date, a.what_to_do, a.days_to_delivery
  from calendario.actions a
union all
select 'operacao_acoes', oa.id, oa.sort_order, null::integer, oa.delivery_date, oa.what_to_do, oa.days_to_delivery
  from calendario.operacao_acoes oa
on conflict (tabela, id) do nothing;

insert into private.modelo_antes_20261006 (tabela, id, event_date)
select 'events', e.id, e.event_date from calendario.events e
on conflict (tabela, id) do nothing;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. A LIGAÇÃO COM O MODELO
-- ═══════════════════════════════════════════════════════════════════════════
alter table calendario.actions        add column if not exists modelo_id uuid;
alter table calendario.operacao_acoes add column if not exists modelo_id uuid;

comment on column calendario.actions.modelo_id is
  'Linha do modelo de onde a ação veio (suggested_event_actions ou action_templates). Nula na ação criada pelo buffet e na que não tem par no modelo. Só o banco grava (20261006220000).';
comment on column calendario.operacao_acoes.modelo_id is
  'Linha do modelo de onde a ação veio (action_templates do pacote do tipo ou operacao_templates). Nula na ação criada pelo buffet e na que não tem par no modelo. Só o banco grava (20261006220000).';

create index if not exists idx_actions_modelo
  on calendario.actions (modelo_id) where modelo_id is not null;
create index if not exists idx_operacao_acoes_modelo
  on calendario.operacao_acoes (modelo_id) where modelo_id is not null;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. QUAL É O MODELO (contas internas, sem grant)
-- ═══════════════════════════════════════════════════════════════════════════

/**
 * O modelo de um evento. 'sugestao': as ações do evento sugerido (o da
 * ligação, ou o antigo de mesmo nome e data quando o evento veio do admin
 * antes da ligação existir, como as cópias de propagate_new_event, que não
 * levam suggested_event_id), desde que ele tenha ações próprias. 'pacote': o
 * pacote da categoria e subcategoria. Sem nenhum dos dois, nenhuma linha.
 * É a mesma divisão de private.ordem_propagar_sugestao e, depois desta
 * migração, de private.ordem_propagar_pacote: um evento nunca segue os dois.
 */
create or replace function private.modelo_do_evento(_event_id uuid)
returns table (tipo text, sugestao uuid, categoria text, subcategoria text)
language sql
stable
security definer
set search_path = calendario, public
as $fn$
  select case when x.sugestao is not null then 'sugestao' else 'pacote' end,
         x.sugestao,
         case when x.sugestao is null then e.event_category end,
         case when x.sugestao is null then e.event_subcategory end
    from calendario.events e
   cross join lateral (
     select coalesce(
              (select s.id
                 from calendario.suggested_events s
                where s.id = e.suggested_event_id
                  and exists (select 1 from calendario.suggested_event_actions sa
                               where sa.suggested_event_id = s.id)),
              (select s.id
                 from calendario.suggested_events s
                where e.suggested_event_id is null
                  and coalesce(e.is_user_created, false) = false
                  and s.name = e.name
                  and s.event_date = e.event_date
                  and exists (select 1 from calendario.suggested_event_actions sa
                               where sa.suggested_event_id = s.id)
                limit 1)
            ) as sugestao
   ) x
   where e.id = _event_id
     and (x.sugestao is not null
          or (e.event_category is not null and e.event_subcategory is not null));
$fn$;

/**
 * As linhas do modelo de um evento, na ordem do modelo (sort_order,
 * created_at, id, o desempate de sempre), com a hora em que cada uma nasceu
 * (o ajuste da seção 7 separa a linha nova da que o evento já recebeu). O
 * modelo é lido uma vez só. O evento sugerido não tem hideable nem
 * campos_extras: a ação nasce ocultável e sem valor padrão (o gatilho
 * actions_valores_do_pacote ainda completa pelo pacote).
 */
create or replace function private.modelo_linhas_do_evento(_event_id uuid)
returns table (linha uuid, bloco text, texto text, dias integer, editable boolean,
               hideable boolean, campos_extras jsonb, ord bigint, criada timestamptz)
language sql
stable
security definer
set search_path = calendario, public
as $fn$
  with m as materialized (
    select * from private.modelo_do_evento(_event_id)
  )
  select s.id, s.category_key, s.what_to_do, s.days_to_delivery, s.editable, true, '{}'::jsonb,
         row_number() over (order by s.sort_order, s.created_at, s.id), s.created_at
    from m
    join calendario.suggested_event_actions s on s.suggested_event_id = m.sugestao
   where m.tipo = 'sugestao'
  union all
  select t.id, t.category_key, t.what_to_do, t.days_to_delivery, t.editable, t.hideable, t.campos_extras,
         row_number() over (order by t.sort_order, t.created_at, t.id), t.created_at
    from m
    join calendario.action_templates t
      on t.event_category = m.categoria
     and t.event_subcategory = m.subcategoria
   where m.tipo = 'pacote';
$fn$;

/**
 * O modelo de uma operação: o pacote quando o tipo aponta para um (as
 * degustações), senão as ações padrão do tipo. A mesma conta de
 * private.ordem_modelo_da_operacao.
 */
create or replace function private.modelo_da_operacao(_operacao_id uuid)
returns table (tipo text, categoria text, subcategoria text, tipo_key text)
language sql
stable
security definer
set search_path = calendario, public
as $fn$
  select case when t.pacote_categoria is not null and t.pacote_subcategoria is not null
              then 'pacote' else 'tipo' end,
         case when t.pacote_categoria is not null and t.pacote_subcategoria is not null
              then t.pacote_categoria end,
         case when t.pacote_categoria is not null and t.pacote_subcategoria is not null
              then t.pacote_subcategoria end,
         o.tipo_key
    from calendario.operacoes o
    left join calendario.operacao_tipos t on t.key = o.tipo_key
   where o.id = _operacao_id;
$fn$;

/** As linhas do modelo de uma operação, na ordem do modelo, com a hora em que nasceram. A etapa do pacote é category_key. */
create or replace function private.modelo_linhas_da_operacao(_operacao_id uuid)
returns table (linha uuid, bloco text, texto text, dias integer, editable boolean,
               hideable boolean, campos_extras jsonb, ord bigint, criada timestamptz)
language sql
stable
security definer
set search_path = calendario, public
as $fn$
  with m as materialized (
    select * from private.modelo_da_operacao(_operacao_id)
  )
  select t.id, t.category_key, t.what_to_do, t.days_to_delivery, t.editable, t.hideable, t.campos_extras,
         row_number() over (order by t.sort_order, t.created_at, t.id), t.created_at
    from m
    join calendario.action_templates t
      on t.event_category = m.categoria
     and t.event_subcategory = m.subcategoria
   where m.tipo = 'pacote'
  union all
  select t.id, t.bloco, t.what_to_do, t.days_to_delivery, t.editable, t.hideable, '{}'::jsonb,
         row_number() over (order by t.sort_order, t.created_at, t.id), t.created_at
    from m
    join calendario.operacao_templates t on t.tipo_key = m.tipo_key
   where m.tipo = 'tipo';
$fn$;

/**
 * O evento (`_event_id`) ou a operação (`_operacao_id`) ainda segue o modelo?
 * Um dos dois vem nulo. Regra 6 do dono (07/10/2026, "sim, se tiver
 * pendente"): segue o que ainda não passou (a data é hoje ou depois, no dia
 * de Brasília; sem data conta como futuro) e o que já passou mas ainda tem
 * ao menos uma ação Pendente. O que já passou sem nenhuma Pendente fica como
 * está: não recebe ação nova, não muda texto, prazo nem data, não tem as
 * etapas realinhadas e não perde ação na exclusão.
 *
 * É a régua de TODAS as listas de alvos: modelo_eventos_da_sugestao,
 * modelo_eventos_do_pacote, modelo_operacoes_do_pacote,
 * modelo_operacoes_do_tipo, modelo_data_dos_eventos, a ordem das telas de
 * modelo (private.ordem_propagar_*), o admin publicando pelo próprio
 * calendário (seção 5b) e o ajuste da seção 7.
 * A ligação (modelo_id) não passa por aqui: ela não muda nada que o buffet
 * vê, e o evento que volta a ter uma Pendente (a ação reaberta, a data
 * adiada) segue o modelo dali em diante.
 */
create or replace function private.modelo_alvo_vivo(_event_id uuid, _operacao_id uuid)
returns boolean
language sql
stable
security definer
set search_path = calendario, public
as $fn$
  select case
           when _event_id is not null then
             coalesce((select e.event_date is null
                              or e.event_date >= (now() at time zone 'America/Sao_Paulo')::date
                              or exists (select 1 from calendario.actions a
                                          where a.event_id = e.id and a.status = 'Pendente')
                         from calendario.events e
                        where e.id = _event_id), false)
           else
             coalesce((select o.event_date is null
                              or o.event_date >= (now() at time zone 'America/Sao_Paulo')::date
                              or exists (select 1 from calendario.operacao_acoes oa
                                          where oa.operacao_id = o.id and oa.status = 'Pendente')
                         from calendario.operacoes o
                        where o.id = _operacao_id), false)
         end;
$fn$;

/**
 * Os eventos que seguem um evento sugerido (os de private.ordem_propagar_sugestao).
 * O evento que o buffet criou (a cópia que ele fez) só segue enquanto tiver
 * ações do método; o que já passou, só enquanto tiver uma Pendente
 * (modelo_alvo_vivo). Em ordem de id: duas mudanças no modelo ao mesmo tempo
 * percorrem os eventos na mesma ordem e não travam uma na outra.
 */
create or replace function private.modelo_eventos_da_sugestao(_sugestao uuid)
returns setof uuid
language sql
stable
security definer
set search_path = calendario, public
as $fn$
  select e.id
    from calendario.suggested_events s
    join calendario.events e
      on e.suggested_event_id = s.id
      or (e.suggested_event_id is null
          and coalesce(e.is_user_created, false) = false
          and e.name = s.name
          and e.event_date = s.event_date)
   cross join lateral private.modelo_do_evento(e.id) m
   where s.id = _sugestao
     and m.tipo = 'sugestao'
     and m.sugestao = s.id
     and (coalesce(e.is_user_created, false) = false
          or exists (select 1 from calendario.actions a
                      where a.event_id = e.id
                        and a.user_id = e.user_id
                        and coalesce(a.is_user_created, false) = false))
     and private.modelo_alvo_vivo(e.id, null)
   order by e.id;
$fn$;

/**
 * Os eventos que seguem um pacote (os de private.ordem_propagar_pacote). O
 * evento que o buffet criou só segue enquanto tiver ações do método: o que
 * ele criou vazio ("Loja Maria Modas", de Prospecção) não recebe o pacote
 * inteiro, linha por linha, no dia em que o admin criar o pacote. O que já
 * passou, só enquanto tiver uma Pendente (modelo_alvo_vivo).
 */
create or replace function private.modelo_eventos_do_pacote(_categoria text, _subcategoria text)
returns setof uuid
language sql
stable
security definer
set search_path = calendario, public
as $fn$
  select e.id
    from calendario.events e
   cross join lateral private.modelo_do_evento(e.id) m
   where e.event_category = _categoria
     and e.event_subcategory = _subcategoria
     and m.tipo = 'pacote'
     and (coalesce(e.is_user_created, false) = false
          or exists (select 1 from calendario.actions a
                      where a.event_id = e.id
                        and a.user_id = e.user_id
                        and coalesce(a.is_user_created, false) = false))
     and private.modelo_alvo_vivo(e.id, null)
   order by e.id;
$fn$;

/** As operações cujo tipo aponta para o pacote (as degustações), menos a que já passou sem nada Pendente. */
create or replace function private.modelo_operacoes_do_pacote(_categoria text, _subcategoria text)
returns setof uuid
language sql
stable
security definer
set search_path = calendario, public
as $fn$
  select o.id
    from calendario.operacoes o
    join calendario.operacao_tipos t on t.key = o.tipo_key
   where t.pacote_categoria = _categoria
     and t.pacote_subcategoria = _subcategoria
     and private.modelo_alvo_vivo(null, o.id)
   order by o.id;
$fn$;

/** As operações de um tipo sem pacote (o tipo com pacote segue o pacote), menos a que já passou sem nada Pendente. */
create or replace function private.modelo_operacoes_do_tipo(_tipo text)
returns setof uuid
language sql
stable
security definer
set search_path = calendario, public
as $fn$
  select o.id
    from calendario.operacoes o
    join calendario.operacao_tipos t on t.key = o.tipo_key
   where o.tipo_key = _tipo
     and not (t.pacote_categoria is not null and t.pacote_subcategoria is not null)
     and private.modelo_alvo_vivo(null, o.id)
   order by o.id;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. O LUGAR DO PRAZO E A ORDEM DAS ETAPAS
-- ═══════════════════════════════════════════════════════════════════════════

/**
 * O lugar de uma ação numa etapa de um evento, pelo prazo. É a conta de
 * propagate_new_action (20261006210000), igual: depois de todas as ações
 * VISÍVEIS que vencem antes dela ou no mesmo dia, com o prazo de cada uma
 * contado como coalesce(days_to_delivery, data do evento - entrega); sem
 * prazo, no fim. A etapa é renumerada 10, 20, 30, gravando só o que muda.
 *
 * `_acao` nulo: abre a vaga para uma ação nova e devolve o número dela.
 * `_acao` dado: a ação já existe (o prazo dela mudou no modelo, ou ela
 * chegou de outra etapa) e vai para o lugar do prazo; ela fica fora da conta
 * das vizinhas.
 *
 * A exceção também é a de propagate_new_action: a etapa tem marca em
 * calendario.ordem_propria com coluna que não é Entrega nem Data de entrega
 * crescente (o buffet escolheu outra ordem). A nova vai para o fim da etapa;
 * a que já estava nela fica onde está; a que chega de outra etapa
 * (`_de_fora`) vai para o fim, para o número dela não repetir o de uma
 * vizinha. Sem a tabela das marcas (rollback da 20261006120000 rodado antes
 * deste) não há marca: entra pelo prazo.
 */
create or replace function private.modelo_lugar_no_evento(
  _event_id uuid, _bloco text, _dias integer, _acao uuid default null, _de_fora boolean default false
)
returns integer
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _data  date;
  _outra boolean;
  _vaga  integer;
  _atual integer;
begin
  select e.event_date into _data from calendario.events e where e.id = _event_id;

  _outra := false;
  if to_regclass('calendario.ordem_propria') is not null then
    select exists (
      select 1
        from calendario.ordem_propria p
       where p.event_id = _event_id
         and p.bloco = _bloco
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
    if _acao is not null and not _de_fora then
      select a.sort_order into _atual from calendario.actions a where a.id = _acao;
      return _atual;
    end if;
    select coalesce(max(sort_order), 0) + 10 into _vaga
      from calendario.actions
     where event_id = _event_id
       and category_key = _bloco
       and id is distinct from _acao;
    if _acao is not null then
      update calendario.actions a
         set sort_order = _vaga, updated_at = now()
       where a.id = _acao
         and a.sort_order is distinct from _vaga;
    end if;
    return _vaga;
  end if;

  with etapa as (
    select coalesce(a.hidden, false) as oculta,
           coalesce(a.days_to_delivery, _data - a.delivery_date) as dias,
           row_number() over (order by a.sort_order nulls last, a.created_at, a.id) as vaga
      from calendario.actions a
     where a.event_id = _event_id
       and a.category_key = _bloco
       and a.id is distinct from _acao
  ), visiveis as (
    select vaga, dias, row_number() over (order by vaga) as n
      from etapa
     where not oculta
  ), acima as (
    select case when _dias is null then count(*)
                else coalesce(max(n) filter (where dias >= _dias), 0)
           end as n
      from visiveis
  )
  select coalesce(
           (select v.vaga from visiveis v join acima on v.n = acima.n + 1),
           (select count(*) + 1 from etapa))
    into _vaga;

  update calendario.actions a
     set sort_order = d.pos, updated_at = now()
    from (select e.id,
                 ((e.vaga + case when e.vaga >= _vaga then 1 else 0 end) * 10)::integer as pos
            from (select x.id,
                         row_number() over (order by x.sort_order nulls last, x.created_at, x.id) as vaga
                    from calendario.actions x
                   where x.event_id = _event_id
                     and x.category_key = _bloco
                     and x.id is distinct from _acao) e) d
   where a.id = d.id
     and a.sort_order is distinct from d.pos;

  if _acao is not null then
    update calendario.actions a
       set sort_order = (_vaga * 10)::integer, updated_at = now()
     where a.id = _acao
       and a.sort_order is distinct from (_vaga * 10)::integer;
  end if;
  return _vaga * 10;
end;
$fn$;

/**
 * O lugar de uma ação numa etapa de uma operação, pelo prazo. A mesma conta
 * do evento dentro da etapa; a diferença é que na operação a posição da
 * etapa mora no próprio sort_order (a etapa fica onde está a primeira ação
 * dela), então a operação inteira é renumerada 10, 20, 30 com a ação no
 * lugar, gravando só o que muda. Etapa que a operação ainda não tem: no fim
 * da operação (quem chama alinha as etapas à ordem do modelo depois).
 * Mesma exceção da marca, com a marca da operação, e o mesmo `_de_fora`.
 */
create or replace function private.modelo_lugar_na_operacao(
  _operacao_id uuid, _bloco text, _dias integer, _acao uuid default null, _de_fora boolean default false
)
returns integer
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _data  date;
  _outra boolean;
  _vaga  integer;
  _antes integer;
  _atual integer;
begin
  select o.event_date into _data from calendario.operacoes o where o.id = _operacao_id;

  _outra := false;
  if to_regclass('calendario.ordem_propria') is not null then
    select exists (
      select 1
        from calendario.ordem_propria p
       where p.operacao_id = _operacao_id
         and p.bloco = _bloco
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

  if _outra and _acao is not null and not _de_fora then
    select oa.sort_order into _atual from calendario.operacao_acoes oa where oa.id = _acao;
    return _atual;
  end if;

  if _outra then
    select count(*) + 1 into _vaga
      from calendario.operacao_acoes oa
     where oa.operacao_id = _operacao_id
       and oa.bloco = _bloco
       and oa.id is distinct from _acao;
  else
    with etapa as (
      select coalesce(oa.hidden, false) as oculta,
             coalesce(oa.days_to_delivery, _data - oa.delivery_date) as dias,
             row_number() over (order by oa.sort_order, oa.created_at, oa.id) as vaga
        from calendario.operacao_acoes oa
       where oa.operacao_id = _operacao_id
         and oa.bloco = _bloco
         and oa.id is distinct from _acao
    ), visiveis as (
      select vaga, dias, row_number() over (order by vaga) as n
        from etapa
       where not oculta
    ), acima as (
      select case when _dias is null then count(*)
                  else coalesce(max(n) filter (where dias >= _dias), 0)
             end as n
        from visiveis
    )
    select coalesce(
             (select v.vaga from visiveis v join acima on v.n = acima.n + 1),
             (select count(*) + 1 from etapa))
      into _vaga;
  end if;

  -- Quantas ações da operação ficam antes dela: as que vêm antes da ação
  -- que ocupa a vaga; sem ela, até a última da etapa; sem a etapa, todas.
  with atual as (
    select oa.bloco,
           row_number() over (order by oa.sort_order, oa.created_at, oa.id) as geral,
           row_number() over (partition by oa.bloco order by oa.sort_order, oa.created_at, oa.id) as vaga
      from calendario.operacao_acoes oa
     where oa.operacao_id = _operacao_id
       and oa.id is distinct from _acao
  )
  select coalesce(
           (select a.geral - 1 from atual a where a.bloco = _bloco and a.vaga = _vaga),
           (select max(a.geral) from atual a where a.bloco = _bloco),
           (select count(*) from atual))
    into _antes;

  update calendario.operacao_acoes oa
     set sort_order = d.pos, updated_at = now()
    from (select x.id,
                 ((x.geral + case when x.geral > _antes then 1 else 0 end) * 10)::integer as pos
            from (select y.id,
                         row_number() over (order by y.sort_order, y.created_at, y.id) as geral
                    from calendario.operacao_acoes y
                   where y.operacao_id = _operacao_id
                     and y.id is distinct from _acao) x) d
   where oa.id = d.id
     and oa.sort_order is distinct from d.pos;

  if _acao is not null then
    update calendario.operacao_acoes oa
       set sort_order = ((_antes + 1) * 10)::integer, updated_at = now()
     where oa.id = _acao
       and oa.sort_order is distinct from ((_antes + 1) * 10)::integer;
  end if;
  return (_antes + 1) * 10;
end;
$fn$;

/**
 * As etapas do evento na ordem do modelo: as do modelo recebem
 * category_order 1, 2, 3 na ordem em que aparecem nele; as que o modelo não
 * tem (a etapa que o buffet criou, a que saiu do modelo) vão para o fim, na
 * ordem de hoje. É a mesma conta da parte das etapas de
 * private.ordem_aplicar_modelo_evento (20261006120000), sem o encaixe das
 * ações: dentro da etapa a ordem fica como está (a ordem de entrega).
 */
create or replace function private.modelo_alinhar_etapas_evento(_event_id uuid)
returns void
language plpgsql
security definer
set search_path = calendario, public
as $fn$
begin
  with do_modelo as (
    select l.bloco, min(l.ord) as primeira
      from private.modelo_linhas_do_evento(_event_id) l
     group by l.bloco
  ), do_evento as (
    select a.category_key as bloco, min(a.category_order) as ordem, min(a.created_at) as nasceu
      from calendario.actions a
     where a.event_id = _event_id
     group by a.category_key
  ), alvo as (
    select d.bloco,
           row_number() over (order by m.primeira nulls last, d.ordem nulls last, d.nasceu, d.bloco) as pos
      from do_evento d
      left join do_modelo m on m.bloco = d.bloco
  )
  update calendario.actions a
     set category_order = alvo.pos::integer, updated_at = now()
    from alvo
   where a.event_id = _event_id
     and a.category_key = alvo.bloco
     and a.category_order is distinct from alvo.pos::integer;
end;
$fn$;

/**
 * As etapas da operação na ordem do modelo, sem desmontar a ordem dentro de
 * cada uma: a sequência inteira é etapa por etapa (as do modelo na ordem
 * dele, as outras depois, na ordem de hoje) e é renumerada 10, 20, 30,
 * gravando só o que muda.
 */
create or replace function private.modelo_alinhar_etapas_operacao(_operacao_id uuid)
returns void
language plpgsql
security definer
set search_path = calendario, public
as $fn$
begin
  with do_modelo as (
    select l.bloco, min(l.ord) as primeira
      from private.modelo_linhas_da_operacao(_operacao_id) l
     group by l.bloco
  ), atual as (
    select oa.id, oa.bloco,
           row_number() over (order by oa.sort_order, oa.created_at, oa.id) as geral
      from calendario.operacao_acoes oa
     where oa.operacao_id = _operacao_id
  ), etapas as (
    select a.bloco, min(a.geral) as menor
      from atual a
     group by a.bloco
  ), ordem as (
    select e.bloco,
           row_number() over (order by m.primeira nulls last, e.menor, e.bloco) as pos
      from etapas e
      left join do_modelo m on m.bloco = e.bloco
  ), final as (
    select a.id, (row_number() over (order by o.pos, a.geral) * 10)::integer as pos
      from atual a
      join ordem o on o.bloco = a.bloco
  )
  update calendario.operacao_acoes oa
     set sort_order = f.pos, updated_at = now()
    from final f
   where oa.id = f.id
     and oa.sort_order is distinct from f.pos;
end;
$fn$;

/**
 * A etapa inteira foi renomeada no modelo: a etapa do evento vai junto, com
 * o que o buffet criou nela.
 *   - O evento ainda não tem uma etapa com o nome novo: só o nome muda (cada
 *     ação fica no número dela) e a marca de ordem vai junto.
 *   - O evento já tem (o admin juntou duas etapas): as que chegam vão para
 *     depois das que já estavam, na ordem delas, e cada uma entra pelo prazo,
 *     como ação nova da etapa (na etapa ordenada por outra coluna, ficam no
 *     fim). A etapa de destino fica com a marca dela; a da etapa que deixou
 *     de existir é apagada, para não sobrar órfã.
 * Quem chama alinha as etapas à ordem do modelo depois.
 */
create or replace function private.modelo_renomear_etapa_evento(_event_id uuid, _de text, _para text)
returns void
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _existia boolean;
  _base    integer;
  _ids     uuid[];
  _r       record;
begin
  select count(*) > 0, coalesce(max(a.sort_order), 0)
    into _existia, _base
    from calendario.actions a
   where a.event_id = _event_id
     and a.category_key = _para;

  if not _existia then
    update calendario.actions a
       set category_key = _para
     where a.event_id = _event_id
       and a.category_key = _de;
    if to_regclass('calendario.ordem_propria') is not null then
      update calendario.ordem_propria p
         set bloco = _para, updated_at = now()
       where p.event_id = _event_id
         and p.bloco = _de
         and not exists (select 1 from calendario.ordem_propria q
                          where q.event_id = _event_id and q.bloco = _para);
      delete from calendario.ordem_propria p
       where p.event_id = _event_id
         and p.bloco = _de;
    end if;
    return;
  end if;

  select array_agg(a.id order by a.sort_order nulls last, a.created_at, a.id) into _ids
    from calendario.actions a
   where a.event_id = _event_id
     and a.category_key = _de;
  if _ids is null then
    return;
  end if;

  update calendario.actions a
     set category_key = _para,
         sort_order   = (_base + 10 * x.n)::integer
    from unnest(_ids) with ordinality as x(id, n)
   where a.id = x.id;

  if to_regclass('calendario.ordem_propria') is not null then
    delete from calendario.ordem_propria p
     where p.event_id = _event_id
       and p.bloco = _de;
  end if;

  for _r in
    select a.id, coalesce(a.days_to_delivery, e.event_date - a.delivery_date) as dias
      from unnest(_ids) with ordinality as x(id, n)
      join calendario.actions a on a.id = x.id
      join calendario.events e on e.id = a.event_id
     order by x.n
  loop
    perform private.modelo_lugar_no_evento(_event_id, _para, _r.dias, _r.id, true);
  end loop;
end;
$fn$;

/**
 * O mesmo de modelo_renomear_etapa_evento, numa operação. Na fusão, as que
 * chegam vão primeiro para logo depois da última ação que já estava na etapa
 * de destino (a posição da etapa mora no sort_order da operação inteira) e
 * depois cada uma entra pelo prazo.
 */
create or replace function private.modelo_renomear_etapa_operacao(_operacao_id uuid, _de text, _para text)
returns void
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _existia boolean;
  _ids     uuid[];
  _r       record;
begin
  select count(*) > 0 into _existia
    from calendario.operacao_acoes oa
   where oa.operacao_id = _operacao_id
     and oa.bloco = _para;

  if not _existia then
    update calendario.operacao_acoes oa
       set bloco = _para
     where oa.operacao_id = _operacao_id
       and oa.bloco = _de;
    if to_regclass('calendario.ordem_propria') is not null then
      update calendario.ordem_propria p
         set bloco = _para, updated_at = now()
       where p.operacao_id = _operacao_id
         and p.bloco = _de
         and not exists (select 1 from calendario.ordem_propria q
                          where q.operacao_id = _operacao_id and q.bloco = _para);
      delete from calendario.ordem_propria p
       where p.operacao_id = _operacao_id
         and p.bloco = _de;
    end if;
    return;
  end if;

  select array_agg(oa.id order by oa.sort_order, oa.created_at, oa.id) into _ids
    from calendario.operacao_acoes oa
   where oa.operacao_id = _operacao_id
     and oa.bloco = _de;
  if _ids is null then
    return;
  end if;

  update calendario.operacao_acoes oa
     set bloco = _para
   where oa.id = any (_ids);

  with atual as (
    select oa.id, oa.bloco, (oa.id = any (_ids)) as chegou,
           row_number() over (order by oa.sort_order, oa.created_at, oa.id) as geral
      from calendario.operacao_acoes oa
     where oa.operacao_id = _operacao_id
  ), fim as (
    select max(a.geral) as ultima
      from atual a
     where a.bloco = _para
       and not a.chegou
  ), final as (
    select a.id,
           (row_number() over (order by case when a.chegou then f.ultima else a.geral end, a.chegou, a.geral) * 10)::integer as pos
      from atual a
     cross join fim f
  )
  update calendario.operacao_acoes oa
     set sort_order = f.pos, updated_at = now()
    from final f
   where oa.id = f.id
     and oa.sort_order is distinct from f.pos;

  if to_regclass('calendario.ordem_propria') is not null then
    delete from calendario.ordem_propria p
     where p.operacao_id = _operacao_id
       and p.bloco = _de;
  end if;

  for _r in
    select oa.id, coalesce(oa.days_to_delivery, o.event_date - oa.delivery_date) as dias
      from unnest(_ids) with ordinality as x(id, n)
      join calendario.operacao_acoes oa on oa.id = x.id
      join calendario.operacoes o on o.id = oa.operacao_id
     order by x.n
  loop
    perform private.modelo_lugar_na_operacao(_operacao_id, _para, _r.dias, _r.id, true);
  end loop;
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. LEVAR, RELIGAR, MUDAR E DESLIGAR
-- ═══════════════════════════════════════════════════════════════════════════

/**
 * Leva uma linha do modelo a um evento. Devolve o id da ação inserida, ou
 * nulo quando não inseriu nada:
 *   - a linha não é do modelo deste evento, ou ainda está sem texto (a
 *     "Nova etapa" da tela nasce vazia e só desce quando ganha o texto);
 *   - o evento já tem a ação ligada a ela;
 *   - o evento tem uma ação do método na mesma etapa que não está ligada a
 *     nenhuma linha deste modelo e que é esta linha: ou está ligada a uma
 *     linha de OUTRO modelo com o mesmo texto (o evento seguia o pacote e o
 *     evento sugerido ganhou as ações dele; a ação cujo texto o buffet editou
 *     é achada pelo texto da linha antiga), ou tem o mesmo texto (veio por
 *     propagate_new_action). Ela é ligada em vez de duplicada. Texto
 *     repetido: a primeira livre, na ordem do evento;
 *   - o evento já tem tantas ações com esta etapa e este texto (criadas pelo
 *     buffet inclusive) quantas linhas iguais o modelo tem: a mesma regra de
 *     propagate_new_action, que pula o evento que já tem a ação. A 2ª, a 3ª
 *     e a 4ª cópia de um texto repetido entram.
 * Senão insere: Pendente, com texto, dias, cadeado e valores padrão do
 * modelo, entrega pela data do evento, no lugar do prazo na etapa e com o
 * número da etapa que ela já tem no evento. Etapa que o evento ainda não
 * tem: com `_alinhar`, as etapas do evento são alinhadas à ordem do modelo.
 * Etapa que o buffet ocultou inteira: a ação nova também nasce oculta, para
 * a etapa não reaparecer (menos a travada ou obrigatória, que não se oculta).
 * O modelo é lido uma vez só; o gatilho de ligação confia na linha que vem
 * daqui (regra3.modelo_levando) e não o lê de novo.
 */
create or replace function private.modelo_levar_ao_evento(_event_id uuid, _linha uuid, _alinhar boolean)
returns uuid
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _m      record;
  _l      record;
  _achou  boolean := false;
  _linhas uuid[]  := '{}'::uuid[];
  _dono   uuid;
  _data   date;
  _livre  uuid;
  _iguais integer;
  _ordem  integer;
  _existe boolean;
  _oculta boolean;
  _pos    integer;
  _id     uuid;
begin
  -- Já ligada: uma busca pelo índice, sem ler o modelo (o pacote importado
  -- para o evento sugerido cai quase todo aqui, depois do religar).
  if exists (select 1 from calendario.actions a where a.event_id = _event_id and a.modelo_id = _linha) then
    return null;
  end if;
  for _m in select * from private.modelo_linhas_do_evento(_event_id) loop
    _linhas := _linhas || _m.linha;
    if _m.linha = _linha then
      _l := _m;
      _achou := true;
    end if;
  end loop;
  if not _achou then
    return null;
  end if;
  if btrim(_l.texto) = '' then
    return null;
  end if;

  select e.user_id, e.event_date into _dono, _data from calendario.events e where e.id = _event_id;

  select a.id into _livre
    from calendario.actions a
    left join calendario.suggested_event_actions s on s.id = a.modelo_id
    left join calendario.action_templates t on t.id = a.modelo_id
   where a.event_id = _event_id
     and a.user_id = _dono
     and coalesce(a.is_user_created, false) = false
     and a.category_key = _l.bloco
     and (a.modelo_id is null or not (a.modelo_id = any (_linhas)))
     and (a.what_to_do = _l.texto or coalesce(s.what_to_do, t.what_to_do) = _l.texto)
   order by (coalesce(s.what_to_do, t.what_to_do) = _l.texto) desc nulls last,
            a.category_order nulls last, a.sort_order nulls last, a.created_at, a.id
   limit 1;
  if _livre is not null then
    update calendario.actions set modelo_id = _linha where id = _livre;
    return null;
  end if;

  select (select count(*) from calendario.suggested_event_actions s
           where s.id = any (_linhas) and s.category_key = _l.bloco and s.what_to_do = _l.texto)
       + (select count(*) from calendario.action_templates t
           where t.id = any (_linhas) and t.category_key = _l.bloco and t.what_to_do = _l.texto)
    into _iguais;
  if (select count(*) from calendario.actions a
       where a.event_id = _event_id
         and a.user_id = _dono
         and a.category_key = _l.bloco
         and a.what_to_do = _l.texto) >= _iguais then
    return null;
  end if;

  select max(a.category_order), count(*) > 0, coalesce(bool_and(coalesce(a.hidden, false)), false)
    into _ordem, _existe, _oculta
    from calendario.actions a
   where a.event_id = _event_id
     and a.category_key = _l.bloco;

  _pos := private.modelo_lugar_no_evento(_event_id, _l.bloco, _l.dias, null);

  perform set_config('regra3.modelo_levando', _linha::text, true);
  insert into calendario.actions (
    event_id, user_id, category_key, what_to_do, days_to_delivery, delivery_date, status,
    hidden, is_user_created, editable, hideable, campos_extras, category_order, sort_order, modelo_id
  )
  values (
    _event_id, _dono, _l.bloco, _l.texto, _l.dias,
    case when _l.dias is null then null else _data - _l.dias end,
    'Pendente',
    (_existe and _oculta and coalesce(_l.editable, true) and coalesce(_l.hideable, true)),
    false, coalesce(_l.editable, true), coalesce(_l.hideable, true), coalesce(_l.campos_extras, '{}'::jsonb),
    case when _existe then _ordem end, _pos, _linha
  )
  returning id into _id;
  perform set_config('regra3.modelo_levando', '', true);

  if _alinhar and not _existe then
    perform private.modelo_alinhar_etapas_evento(_event_id);
  end if;
  return _id;
end;
$fn$;

/** O mesmo de modelo_levar_ao_evento, numa operação (a etapa é bloco; sem category_order). */
create or replace function private.modelo_levar_a_operacao(_operacao_id uuid, _linha uuid, _alinhar boolean)
returns uuid
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _m      record;
  _l      record;
  _achou  boolean := false;
  _linhas uuid[]  := '{}'::uuid[];
  _dono   uuid;
  _data   date;
  _livre  uuid;
  _iguais integer;
  _existe boolean;
  _oculta boolean;
  _pos    integer;
  _id     uuid;
begin
  if exists (select 1 from calendario.operacao_acoes oa
              where oa.operacao_id = _operacao_id and oa.modelo_id = _linha) then
    return null;
  end if;
  for _m in select * from private.modelo_linhas_da_operacao(_operacao_id) loop
    _linhas := _linhas || _m.linha;
    if _m.linha = _linha then
      _l := _m;
      _achou := true;
    end if;
  end loop;
  if not _achou then
    return null;
  end if;
  if btrim(_l.texto) = '' then
    return null;
  end if;

  select o.user_id, o.event_date into _dono, _data from calendario.operacoes o where o.id = _operacao_id;

  select oa.id into _livre
    from calendario.operacao_acoes oa
    left join calendario.action_templates t on t.id = oa.modelo_id
    left join calendario.operacao_templates p on p.id = oa.modelo_id
   where oa.operacao_id = _operacao_id
     and oa.user_id = _dono
     and coalesce(oa.is_user_created, false) = false
     and oa.bloco = _l.bloco
     and (oa.modelo_id is null or not (oa.modelo_id = any (_linhas)))
     and (oa.what_to_do = _l.texto or coalesce(t.what_to_do, p.what_to_do) = _l.texto)
   order by (coalesce(t.what_to_do, p.what_to_do) = _l.texto) desc nulls last,
            oa.sort_order, oa.created_at, oa.id
   limit 1;
  if _livre is not null then
    update calendario.operacao_acoes set modelo_id = _linha where id = _livre;
    return null;
  end if;

  select (select count(*) from calendario.action_templates t
           where t.id = any (_linhas) and t.category_key = _l.bloco and t.what_to_do = _l.texto)
       + (select count(*) from calendario.operacao_templates p
           where p.id = any (_linhas) and p.bloco = _l.bloco and p.what_to_do = _l.texto)
    into _iguais;
  if (select count(*) from calendario.operacao_acoes oa
       where oa.operacao_id = _operacao_id
         and oa.user_id = _dono
         and oa.bloco = _l.bloco
         and oa.what_to_do = _l.texto) >= _iguais then
    return null;
  end if;

  select count(*) > 0, coalesce(bool_and(coalesce(oa.hidden, false)), false)
    into _existe, _oculta
    from calendario.operacao_acoes oa
   where oa.operacao_id = _operacao_id
     and oa.bloco = _l.bloco;

  _pos := private.modelo_lugar_na_operacao(_operacao_id, _l.bloco, _l.dias, null);

  perform set_config('regra3.modelo_levando', _linha::text, true);
  insert into calendario.operacao_acoes (
    operacao_id, user_id, bloco, what_to_do, days_to_delivery, delivery_date, status,
    hidden, is_user_created, editable, hideable, campos_extras, sort_order, modelo_id
  )
  values (
    _operacao_id, _dono, _l.bloco, _l.texto, _l.dias,
    case when _l.dias is null then null else _data - _l.dias end,
    'Pendente',
    (_existe and _oculta and coalesce(_l.editable, true) and coalesce(_l.hideable, true)),
    false, coalesce(_l.editable, true), coalesce(_l.hideable, true), coalesce(_l.campos_extras, '{}'::jsonb),
    _pos, _linha
  )
  returning id into _id;
  perform set_config('regra3.modelo_levando', '', true);

  if _alinhar and not _existe then
    perform private.modelo_alinhar_etapas_operacao(_operacao_id);
  end if;
  return _id;
end;
$fn$;

/**
 * Refaz a ligação de um evento quando o modelo dele pode ter mudado (outra
 * categoria, outro evento sugerido, o evento sugerido ganhou as primeiras
 * ações, ou o nome e a data do evento antigo sem ligação). Nada é inserido
 * nem apagado; só modelo_id muda.
 *   1. A ação ligada a uma linha que não é do modelo de agora passa para a
 *      linha livre do modelo de agora com a mesma etapa e o texto da linha
 *      ANTIGA (assim a ação cujo texto o buffet editou continua sendo a
 *      dele, e a linha nova não desce duplicada); sem par, fica sem ligação.
 *   2. A ação do método sem ligação casa pelo texto atual, k-ésima cópia
 *      com k-ésima cópia, como no ajuste da seção 7.
 * A ação criada pelo buffet e a de outro dono nunca são ligadas.
 */
create or replace function private.modelo_religar_evento(_event_id uuid)
returns void
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _dono uuid;
begin
  select e.user_id into _dono from calendario.events e where e.id = _event_id;
  if not found then
    return;
  end if;

  with linhas as (
    select l.linha, l.bloco, l.texto, l.ord from private.modelo_linhas_do_evento(_event_id) l
  ), fora as (
    select a.id, a.category_key as bloco,
           coalesce(s.what_to_do, t.what_to_do, a.what_to_do) as texto,
           (a.user_id = _dono and coalesce(a.is_user_created, false) = false) as pode,
           row_number() over (partition by a.category_key, coalesce(s.what_to_do, t.what_to_do, a.what_to_do)
                              order by a.category_order nulls last, a.sort_order nulls last, a.created_at, a.id) as k
      from calendario.actions a
      left join calendario.suggested_event_actions s on s.id = a.modelo_id
      left join calendario.action_templates t on t.id = a.modelo_id
     where a.event_id = _event_id
       and a.modelo_id is not null
       and not exists (select 1 from linhas l where l.linha = a.modelo_id)
  ), livres as (
    select l.linha, l.bloco, l.texto,
           row_number() over (partition by l.bloco, l.texto order by l.ord) as k
      from linhas l
     where not exists (select 1 from calendario.actions u
                        where u.event_id = _event_id and u.modelo_id = l.linha)
  )
  update calendario.actions a
     set modelo_id = v.linha
    from fora f
    left join livres v on f.pode and v.bloco = f.bloco and v.texto = f.texto and v.k = f.k
   where a.id = f.id;

  with linhas as (
    select l.linha, l.bloco, l.texto, l.ord from private.modelo_linhas_do_evento(_event_id) l
  ), livres as (
    select l.linha, l.bloco, l.texto,
           row_number() over (partition by l.bloco, l.texto order by l.ord) as k
      from linhas l
     where not exists (select 1 from calendario.actions u
                        where u.event_id = _event_id and u.modelo_id = l.linha)
  ), soltas as (
    select a.id, a.category_key as bloco, a.what_to_do as texto,
           row_number() over (partition by a.category_key, a.what_to_do
                              order by a.category_order nulls last, a.sort_order nulls last, a.created_at, a.id) as k
      from calendario.actions a
     where a.event_id = _event_id
       and a.user_id = _dono
       and coalesce(a.is_user_created, false) = false
       and a.modelo_id is null
  )
  update calendario.actions a
     set modelo_id = v.linha
    from soltas x
    join livres v on v.bloco = x.bloco and v.texto = x.texto and v.k = x.k
   where a.id = x.id;
end;
$fn$;

/** O mesmo de modelo_religar_evento, numa operação (outro tipo, o tipo ganhou ou perdeu pacote). */
create or replace function private.modelo_religar_operacao(_operacao_id uuid)
returns void
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _dono uuid;
begin
  select o.user_id into _dono from calendario.operacoes o where o.id = _operacao_id;
  if not found then
    return;
  end if;

  with linhas as (
    select l.linha, l.bloco, l.texto, l.ord from private.modelo_linhas_da_operacao(_operacao_id) l
  ), fora as (
    select oa.id, oa.bloco,
           coalesce(t.what_to_do, p.what_to_do, oa.what_to_do) as texto,
           (oa.user_id = _dono and coalesce(oa.is_user_created, false) = false) as pode,
           row_number() over (partition by oa.bloco, coalesce(t.what_to_do, p.what_to_do, oa.what_to_do)
                              order by oa.sort_order, oa.created_at, oa.id) as k
      from calendario.operacao_acoes oa
      left join calendario.action_templates t on t.id = oa.modelo_id
      left join calendario.operacao_templates p on p.id = oa.modelo_id
     where oa.operacao_id = _operacao_id
       and oa.modelo_id is not null
       and not exists (select 1 from linhas l where l.linha = oa.modelo_id)
  ), livres as (
    select l.linha, l.bloco, l.texto,
           row_number() over (partition by l.bloco, l.texto order by l.ord) as k
      from linhas l
     where not exists (select 1 from calendario.operacao_acoes u
                        where u.operacao_id = _operacao_id and u.modelo_id = l.linha)
  )
  update calendario.operacao_acoes oa
     set modelo_id = v.linha
    from fora f
    left join livres v on f.pode and v.bloco = f.bloco and v.texto = f.texto and v.k = f.k
   where oa.id = f.id;

  with linhas as (
    select l.linha, l.bloco, l.texto, l.ord from private.modelo_linhas_da_operacao(_operacao_id) l
  ), livres as (
    select l.linha, l.bloco, l.texto,
           row_number() over (partition by l.bloco, l.texto order by l.ord) as k
      from linhas l
     where not exists (select 1 from calendario.operacao_acoes u
                        where u.operacao_id = _operacao_id and u.modelo_id = l.linha)
  ), soltas as (
    select oa.id, oa.bloco, oa.what_to_do as texto,
           row_number() over (partition by oa.bloco, oa.what_to_do
                              order by oa.sort_order, oa.created_at, oa.id) as k
      from calendario.operacao_acoes oa
     where oa.operacao_id = _operacao_id
       and oa.user_id = _dono
       and coalesce(oa.is_user_created, false) = false
       and oa.modelo_id is null
  )
  update calendario.operacao_acoes oa
     set modelo_id = v.linha
    from soltas x
    join livres v on v.bloco = x.bloco and v.texto = x.texto and v.k = x.k
   where oa.id = x.id;
end;
$fn$;

/**
 * Leva a mudança de uma linha do modelo às ações ligadas a ela, nos eventos
 * (`_eventos`) e nas operações (`_operacoes`) que seguem o modelo dela agora.
 * A ação ligada a ela num evento ou operação que já segue outro modelo só
 * perde a ligação: nada muda nela. A do evento ou da operação que ainda
 * segue este modelo mas já passou sem nada Pendente (fora das listas, por
 * modelo_alvo_vivo) fica como está, com a ligação. Cada campo só muda onde
 * ainda é o valor ANTIGO do modelo (onde o buffet mexeu, fica o dele):
 *   - texto: onde o texto ainda é o antigo;
 *   - prazo: onde os dias ainda são os antigos; a entrega é recalculada pela
 *     data do evento e a ação vai para o lugar do prazo novo na etapa (menos
 *     na etapa que o buffet ordenou por outra coluna);
 *   - etapa: onde ainda é a antiga. `_bloco_inteiro` diz que a etapa inteira
 *     foi renomeada no modelo (não sobrou linha com o nome antigo): aí a
 *     etapa do evento é renomeada inteira, com o que o buffet criou nela
 *     (modelo_renomear_etapa_*). Uma ação só, levada para outra etapa, entra
 *     nela pelo prazo. Nos dois casos as etapas são alinhadas ao modelo.
 * A ação criada pelo buffet nunca é ligada; a conferência de is_user_created
 * e do dono fica aqui por garantia. Em ordem de evento e de id, para duas
 * mudanças ao mesmo tempo não travarem uma na outra.
 */
create or replace function private.modelo_mudar_ligadas(
  _linha uuid, _bloco_antes text, _bloco text, _texto_antes text, _texto text,
  _dias_antes integer, _dias integer, _bloco_inteiro boolean,
  _eventos uuid[], _operacoes uuid[]
)
returns void
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _a     record;
  _mudou boolean;
  _prazo boolean;
  _etapa text;
begin
  -- Fora dos alvos e seguindo outro modelo agora: só a ligação sai. O que
  -- ainda segue este modelo mas ficou fora por já ter passado sem nada
  -- Pendente não muda em nada, nem a ligação.
  update calendario.actions a
     set modelo_id = null
   where a.modelo_id = _linha
     and not (a.event_id = any (coalesce(_eventos, '{}'::uuid[])))
     and not exists (select 1 from private.modelo_linhas_do_evento(a.event_id) l where l.linha = _linha);
  update calendario.operacao_acoes oa
     set modelo_id = null
   where oa.modelo_id = _linha
     and not (oa.operacao_id = any (coalesce(_operacoes, '{}'::uuid[])))
     and not exists (select 1 from private.modelo_linhas_da_operacao(oa.operacao_id) l where l.linha = _linha);

  -- Nos eventos.
  for _a in
    select a.id, a.event_id, a.category_key, a.days_to_delivery, a.delivery_date, e.event_date
      from calendario.actions a
      join calendario.events e on e.id = a.event_id
     where a.modelo_id = _linha
       and a.event_id = any (coalesce(_eventos, '{}'::uuid[]))
       and a.user_id = e.user_id
       and coalesce(a.is_user_created, false) = false
     order by a.event_id, a.id
  loop
    _mudou := _bloco is distinct from _bloco_antes and _a.category_key = _bloco_antes;
    _prazo := _dias is distinct from _dias_antes and _a.days_to_delivery is not distinct from _dias_antes;
    _etapa := case when _mudou then _bloco else _a.category_key end;

    if _mudou and _bloco_inteiro then
      perform private.modelo_renomear_etapa_evento(_a.event_id, _bloco_antes, _bloco);
    end if;

    update calendario.actions a
       set category_key     = _etapa,
           what_to_do       = case when a.what_to_do = _texto_antes then _texto else a.what_to_do end,
           days_to_delivery = case when _prazo then _dias else a.days_to_delivery end,
           delivery_date    = case when _prazo then _a.event_date - _dias else a.delivery_date end
     where a.id = _a.id
       and (_mudou or _prazo or (_texto is distinct from _texto_antes and a.what_to_do = _texto_antes));

    if _prazo then
      perform private.modelo_lugar_no_evento(_a.event_id, _etapa, _dias, _a.id, _mudou and not _bloco_inteiro);
    elsif _mudou and not _bloco_inteiro then
      perform private.modelo_lugar_no_evento(
        _a.event_id, _etapa, coalesce(_a.days_to_delivery, _a.event_date - _a.delivery_date), _a.id, true);
    end if;
    if _mudou then
      perform private.modelo_alinhar_etapas_evento(_a.event_id);
    end if;
  end loop;

  -- Nas operações (a etapa é bloco).
  for _a in
    select oa.id, oa.operacao_id, oa.bloco, oa.days_to_delivery, oa.delivery_date, o.event_date
      from calendario.operacao_acoes oa
      join calendario.operacoes o on o.id = oa.operacao_id
     where oa.modelo_id = _linha
       and oa.operacao_id = any (coalesce(_operacoes, '{}'::uuid[]))
       and oa.user_id = o.user_id
       and coalesce(oa.is_user_created, false) = false
     order by oa.operacao_id, oa.id
  loop
    _mudou := _bloco is distinct from _bloco_antes and _a.bloco = _bloco_antes;
    _prazo := _dias is distinct from _dias_antes and _a.days_to_delivery is not distinct from _dias_antes;
    _etapa := case when _mudou then _bloco else _a.bloco end;

    if _mudou and _bloco_inteiro then
      perform private.modelo_renomear_etapa_operacao(_a.operacao_id, _bloco_antes, _bloco);
    end if;

    update calendario.operacao_acoes oa
       set bloco            = _etapa,
           what_to_do       = case when oa.what_to_do = _texto_antes then _texto else oa.what_to_do end,
           days_to_delivery = case when _prazo then _dias else oa.days_to_delivery end,
           delivery_date    = case when _prazo then _a.event_date - _dias else oa.delivery_date end
     where oa.id = _a.id
       and (_mudou or _prazo or (_texto is distinct from _texto_antes and oa.what_to_do = _texto_antes));

    if _prazo then
      perform private.modelo_lugar_na_operacao(_a.operacao_id, _etapa, _dias, _a.id, _mudou and not _bloco_inteiro);
    elsif _mudou and not _bloco_inteiro then
      perform private.modelo_lugar_na_operacao(
        _a.operacao_id, _etapa, coalesce(_a.days_to_delivery, _a.event_date - _a.delivery_date), _a.id, true);
    end if;
    if _mudou then
      perform private.modelo_alinhar_etapas_operacao(_a.operacao_id);
    end if;
  end loop;
end;
$fn$;

/**
 * Linha excluída do modelo. A ação ligada sai do evento e da operação que
 * seguem o modelo (`_eventos`, `_operacoes`) só quando está Pendente e o
 * buffet não mexeu nela: o texto e o prazo ainda são os da linha (`_texto`,
 * `_dias`) e não há nota nem responsável. Nas outras ela fica, sem ligação
 * (Iniciado, Concluído, ou a Pendente que o buffet reescreveu ou anotou:
 * regra 3, decidida pelo dono em 07/10/2026). O evento que já passou sem
 * nada Pendente não está nos alvos (modelo_alvo_vivo) e não perde nada; ele
 * também não teria o que perder, porque só a Pendente sai. A criada pelo
 * buffet nunca é ligada; a conferência fica por garantia. O evento sugerido
 * ou o tipo inteiro que saiu leva as linhas em cascata e não tem mais alvo:
 * só a ligação sai (quem apaga o evento sugerido já tira as cópias dos
 * calendários antes, em deleteSuggestedEventEverywhere).
 */
create or replace function private.modelo_desligar(
  _linha uuid, _texto text, _dias integer, _eventos uuid[], _operacoes uuid[]
)
returns void
language plpgsql
security definer
set search_path = calendario, public
as $fn$
begin
  delete from calendario.actions a
   using calendario.events e
   where a.modelo_id = _linha
     and e.id = a.event_id
     and a.event_id = any (coalesce(_eventos, '{}'::uuid[]))
     and a.user_id = e.user_id
     and a.status = 'Pendente'
     and coalesce(a.is_user_created, false) = false
     and a.what_to_do = _texto
     and a.days_to_delivery is not distinct from _dias
     and coalesce(a.notes, '') = ''
     and coalesce(a.responsible, '') = '';
  delete from calendario.operacao_acoes oa
   using calendario.operacoes o
   where oa.modelo_id = _linha
     and o.id = oa.operacao_id
     and oa.operacao_id = any (coalesce(_operacoes, '{}'::uuid[]))
     and oa.user_id = o.user_id
     and oa.status = 'Pendente'
     and coalesce(oa.is_user_created, false) = false
     and oa.what_to_do = _texto
     and oa.days_to_delivery is not distinct from _dias
     and coalesce(oa.notes, '') = ''
     and oa.responsavel_usuario_id is null;
  update calendario.actions        set modelo_id = null where modelo_id = _linha;
  update calendario.operacao_acoes set modelo_id = null where modelo_id = _linha;
end;
$fn$;

/**
 * A data do evento sugerido nos eventos ligados a ele. A cópia que o buffet
 * fez (is_user_created) tem data própria e fica. As entregas das ações com
 * dias são recalculadas (data do evento - dias), como propagate_event_date
 * faz.
 *
 * Quem vai junto: o evento ligado que ainda está na data antiga do modelo e
 * o antigo sem ligação com o mesmo nome e a data antiga. O evento ligado
 * cuja data o buffet trocou (a tela do evento deixa) fica com a data dele,
 * como o texto e o prazo que o buffet mudou ficam. `_forcar` leva todos os
 * ligados, seja qual for a data de hoje: só o ajuste da seção 7 usa, porque
 * o dono pediu que o Natal de 01/12 vá para 24/12. Nos dois casos, o evento
 * que já passou sem nada Pendente fica na data dele (modelo_alvo_vivo).
 *
 * O índice único uniq_official_event_per_user não deixa o mesmo buffet ter
 * dois eventos oficiais com o mesmo nome e data. Se o buffet já tem um na
 * data nova, aquele evento fica na data dele e o aviso sai num raise notice;
 * a mudança do admin segue para os outros e não quebra. Devolve quantos
 * eventos mudaram.
 */
create or replace function private.modelo_data_dos_eventos(
  _sugestao uuid, _data date, _nome_antes text, _data_antes date, _forcar boolean
)
returns integer
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _e  record;
  _ok boolean;
  _n  integer := 0;
begin
  if _data is null then
    return 0;
  end if;

  for _e in
    select e.id, e.user_id, e.name, e.event_date
      from calendario.events e
     where coalesce(e.is_user_created, false) = false
       and e.event_date is distinct from _data
       and ((e.suggested_event_id = _sugestao and (_forcar or e.event_date = _data_antes))
            or (e.suggested_event_id is null
                and e.name = _nome_antes
                and e.event_date = _data_antes))
       and private.modelo_alvo_vivo(e.id, null)
     order by e.id
  loop
    if exists (select 1 from calendario.events o
                where o.user_id = _e.user_id
                  and o.name = _e.name
                  and o.event_date = _data
                  and o.id <> _e.id
                  and coalesce(o.is_user_created, false) = false) then
      raise notice 'Evento % ficou em %: o mesmo calendário já tem "%" em %', _e.id, _e.event_date, _e.name, _data;
      continue;
    end if;

    _ok := true;
    begin
      update calendario.events set event_date = _data where id = _e.id;
    exception when unique_violation then
      _ok := false;
      raise notice 'Evento % ficou em %: o mesmo calendário já tem "%" em %', _e.id, _e.event_date, _e.name, _data;
    end;

    if _ok then
      update calendario.actions a
         set delivery_date = _data - a.days_to_delivery
       where a.event_id = _e.id
         and a.days_to_delivery is not null
         and a.delivery_date is distinct from _data - a.days_to_delivery;
      _n := _n + 1;
    end if;
  end loop;
  return _n;
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 5b. OS OUTROS CAMINHOS DO MODELO PARA O QUE JÁ EXISTE (regra 6)
-- ═══════════════════════════════════════════════════════════════════════════
-- O modelo também desce sem gatilho: a ordem que o admin dá nas telas de
-- modelo (as setas e o cabeçalho chamam propagar_ordem_*, que rodam
-- private.ordem_propagar_*) e o admin publicando pelo próprio calendário
-- (EventoDetalhePage chama as RPCs propagate_* e ordenar_bloco_evento, que
-- levam ao mesmo evento, de mesmo nome e data, de todo buffet). A regra 6
-- vale nelas também: cada uma é a definição de antes, igual, com
-- private.modelo_alvo_vivo na lista de alvos. Nas do calendário do admin, o
-- evento dele (user_id = auth.uid()) não passa pela régua: é ele quem
-- publica, e propagate_delete_action_category é quem apaga a etapa nele.
-- Assinaturas e grants não mudam (create or replace mantém os grants; eles
-- são repetidos no fim da seção por garantia). O ROLLBACK devolve as
-- definições de antes.

/**
 * Ordem de um pacote das Ações padrão (20261006120000), com duas mudanças:
 *   - o evento que segue um evento sugerido pelo nome e pela data (a cópia de
 *     propagate_new_event, que não leva suggested_event_id) fica de fora,
 *     como já fica de fora do conteúdo do pacote (private.modelo_do_evento).
 *     Sem isso ele recebia a ordem dos dois modelos, um desfazendo o outro;
 *   - o evento e a operação que já passaram sem nada Pendente ficam de fora
 *     (regra 6), e também da conta que vai para o aviso da tela.
 * O resto é a definição de 20261006120000, igual.
 */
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
       and not exists (select 1 from private.modelo_do_evento(e.id) m where m.tipo = 'sugestao')
       and exists (select 1 from calendario.actions a where a.event_id = e.id)
       and private.modelo_alvo_vivo(e.id, null)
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
       and private.modelo_alvo_vivo(null, o.id)
  loop
    perform private.ordem_aplicar_modelo_operacao(_alvo, _modelo);
    _n := _n + 1;
  end loop;
  return _n;
end;
$fn$;

/**
 * Ordem das ações de um evento sugerido (20261006120000), menos no evento
 * que já passou sem nada Pendente (regra 6), que também sai da conta do
 * aviso. O resto é a definição de 20261006120000, igual.
 */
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
       and private.modelo_alvo_vivo(e.id, null)
  loop
    perform private.ordem_aplicar_modelo_evento(_alvo, _modelo, true);
    _n := _n + 1;
  end loop;
  return _n;
end;
$fn$;

/**
 * Ordem das ações padrão de um tipo de operação (20261006120000), menos na
 * operação que já passou sem nada Pendente (regra 6), que também sai da
 * conta do aviso. O resto é a definição de 20261006120000, igual.
 */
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
       and private.modelo_alvo_vivo(null, o.id)
  loop
    perform private.ordem_aplicar_modelo_operacao(_alvo, _modelo);
    _n := _n + 1;
  end loop;
  return _n;
end;
$fn$;

/**
 * Ordena UMA etapa de um evento (20261006120000). Quando o admin ordena no
 * PRÓPRIO calendário (publicando), a ordem desce para o mesmo evento de todo
 * buffet que não ordenou esta etapa, menos o que já passou sem nada Pendente
 * (regra 6). O resto é a definição de 20261006120000, igual: a permissão, a
 * etapa renumerada e a marca de quem não está publicando.
 */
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
         and private.modelo_alvo_vivo(e.id, null)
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

/**
 * Ordem das AÇÕES de UM bloco publicada pelo admin no calendário dele
 * (20261006120000, a tela de antes ainda chama esta). Pula o evento do
 * buffet que já passou sem nada Pendente (regra 6); o do admin segue. O
 * resto é a definição de 20261006120000, igual.
 */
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
       and (e.user_id = auth.uid() or private.modelo_alvo_vivo(e.id, null))
  loop
    perform private.ordem_encaixar_bloco_evento(_alvo, _category_key, _textos);
  end loop;
end; $fn$;

/**
 * Ordem dos BLOCOS publicada pelo admin no calendário dele
 * (20260915220000). Pula o evento do buffet que já passou sem nada Pendente
 * (regra 6); o do admin segue. O resto é a definição de lá, igual.
 */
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
     and a.category_order is distinct from o.pos::integer
     and (e.user_id = auth.uid() or private.modelo_alvo_vivo(e.id, null));
end; $fn$;

/**
 * Texto, prazo e entrega de uma ação mudados pelo admin no calendário dele
 * (20260723120000). Pula o evento do buffet que já passou sem nada Pendente
 * (regra 6); o do admin segue. O resto é a definição de lá, igual.
 */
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
    and a.category_key = _category_key and a.what_to_do = _old_what_to_do
    and (e.user_id = auth.uid() or private.modelo_alvo_vivo(e.id, null));
end; $fn$;

/**
 * Etapa apagada pelo admin no calendário dele (20260723120000). Pula o
 * evento do buffet que já passou sem nada Pendente (regra 6: não perde
 * ação); o do admin segue, e é aqui que a etapa sai dele. O resto é a
 * definição de lá, igual.
 */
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
    and event_id in (select id from calendario.events where name = _event_name and event_date = _event_date
                       and (user_id = auth.uid() or private.modelo_alvo_vivo(id, null)));
end; $fn$;

/**
 * Data do evento mudada pelo admin no calendário dele (20260723120000). O
 * evento do buffet que já passou sem nada Pendente fica na data dele (regra
 * 6); o do admin segue (a tela já o levou antes de chamar). A régua olha o
 * evento antes de mudar de data, e a entrega é recalculada em quem mudou:
 * o evento que estava no futuro e foi levado para uma data que já passou
 * não fica com as entregas da data velha. O resto é a definição de lá:
 * os outros eventos que já estavam na data nova também têm a entrega
 * recalculada, menos o que já passou sem nada Pendente.
 */
create or replace function calendario.propagate_event_date(_event_name text, _old_date date, _new_date date)
returns void
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _movidos uuid[];
begin
  if not calendario.has_role(auth.uid(),'admin') then raise exception 'Only admins can propagate changes'; end if;
  with movidos as (
    update calendario.events set event_date = _new_date, updated_at = now()
    where name = _event_name and event_date = _old_date
      and (user_id = auth.uid() or private.modelo_alvo_vivo(id, null))
    returning id
  )
  select coalesce(array_agg(m.id), '{}'::uuid[]) into _movidos from movidos m;
  update calendario.actions a set delivery_date = _new_date - a.days_to_delivery, updated_at = now()
  from calendario.events e
  where a.event_id = e.id and e.name = _event_name and e.event_date = _new_date and a.days_to_delivery is not null
    and (e.id = any (_movidos) or e.user_id = auth.uid() or private.modelo_alvo_vivo(e.id, null));
end; $fn$;

/**
 * Ação nova publicada pelo admin no calendário dele (20261006210000, que
 * entra pelo prazo). Pula o evento do buffet que já passou sem nada Pendente
 * (regra 6); o do admin segue (ele já tem a ação). O resto é a definição de
 * 20261006210000, igual.
 */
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

  for _evt in
    select id, user_id, event_date from calendario.events
     where name = _event_name and event_date = _event_date
       and (user_id = auth.uid() or private.modelo_alvo_vivo(id, null))
  loop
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

-- Os grants de sempre (20260811120000): anon não executa nada; quem chama é o
-- front logado (as de ordem conferem a permissão, as propagate_* o admin).
revoke execute on function calendario.ordenar_bloco_evento(uuid, text, uuid[], text, text)   from public, anon;
revoke execute on function calendario.propagate_action_order(text, date, text, jsonb)        from public, anon;
revoke execute on function calendario.propagate_category_order(text, date, jsonb)            from public, anon;
revoke execute on function calendario.propagate_action_update(text, date, text, text, text, integer, date) from public, anon;
revoke execute on function calendario.propagate_delete_action_category(text, date, text)     from public, anon;
revoke execute on function calendario.propagate_event_date(text, date, date)                 from public, anon;
revoke execute on function calendario.propagate_new_action(text, date, text, text, integer)  from public, anon;
grant execute on function calendario.ordenar_bloco_evento(uuid, text, uuid[], text, text)    to authenticated, service_role;
grant execute on function calendario.propagate_action_order(text, date, text, jsonb)         to authenticated, service_role;
grant execute on function calendario.propagate_category_order(text, date, jsonb)             to authenticated, service_role;
grant execute on function calendario.propagate_action_update(text, date, text, text, text, integer, date) to authenticated, service_role;
grant execute on function calendario.propagate_delete_action_category(text, date, text)      to authenticated, service_role;
grant execute on function calendario.propagate_event_date(text, date, date)                  to authenticated, service_role;
grant execute on function calendario.propagate_new_action(text, date, text, text, integer)   to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 6. AS FUNÇÕES DOS GATILHOS
-- ═══════════════════════════════════════════════════════════════════════════

/**
 * Liga a ação do evento à linha do modelo na hora em que ela nasce, venha de
 * onde vier (publicar, semear, criar evento do pacote, propagate_new_event,
 * propagate_new_action, duplicar evento). A criada pelo buffet nunca é
 * ligada, nem a de outro dono dentro do evento. A ligação que já vem pronta
 * vale quando é a linha que o próprio banco está levando
 * (modelo_levar_ao_evento, que já conferiu tudo) ou quando é uma linha do
 * modelo deste evento ainda livre nele (a cópia de um evento duplicado);
 * senão é refeita. Sem ela: a linha de mesma etapa e mesmo texto ainda não
 * usada por outra ação do evento; entre cópias de um texto repetido, a de
 * mesmo prazo primeiro e depois a primeira na ordem do modelo
 * (propagate_new_event insere as ações sem ordem, e as quatro "Mostre item
 * [coloque o nome do item aqui]..." do Natal só diferem pelo prazo). Num
 * insert de várias linhas cada linha enxerga as anteriores. Só lê: não grava
 * em tabela nenhuma.
 */
create or replace function private.modelo_liga_acao()
returns trigger
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _m     record;
  _linha uuid;
begin
  if coalesce(new.is_user_created, false) then
    new.modelo_id := null;
    return new;
  end if;
  if new.user_id is distinct from (select e.user_id from calendario.events e where e.id = new.event_id) then
    new.modelo_id := null;
    return new;
  end if;
  if new.modelo_id is not null
     and new.modelo_id::text = coalesce(current_setting('regra3.modelo_levando', true), '') then
    return new;
  end if;

  select * into _m from private.modelo_do_evento(new.event_id);
  if not found then
    new.modelo_id := null;
    return new;
  end if;

  if new.modelo_id is not null then
    if exists (select 1 from private.modelo_linhas_do_evento(new.event_id) l where l.linha = new.modelo_id)
       and not exists (select 1 from calendario.actions a
                        where a.event_id = new.event_id and a.modelo_id = new.modelo_id) then
      return new;
    end if;
    new.modelo_id := null;
  end if;

  if _m.tipo = 'sugestao' then
    select s.id into _linha
      from calendario.suggested_event_actions s
     where s.suggested_event_id = _m.sugestao
       and s.category_key = new.category_key
       and s.what_to_do = new.what_to_do
       and not exists (select 1 from calendario.actions a
                        where a.event_id = new.event_id and a.modelo_id = s.id)
     order by (s.days_to_delivery is not distinct from new.days_to_delivery) desc, s.sort_order, s.created_at, s.id
     limit 1;
  else
    select t.id into _linha
      from calendario.action_templates t
     where t.event_category = _m.categoria
       and t.event_subcategory = _m.subcategoria
       and t.category_key = new.category_key
       and t.what_to_do = new.what_to_do
       and not exists (select 1 from calendario.actions a
                        where a.event_id = new.event_id and a.modelo_id = t.id)
     order by (t.days_to_delivery is not distinct from new.days_to_delivery) desc, t.sort_order, t.created_at, t.id
     limit 1;
  end if;
  new.modelo_id := _linha;
  return new;
end;
$fn$;

/** O mesmo de modelo_liga_acao, na operação (instanciar, aplicar ações padrão, a degustação do comercial). */
create or replace function private.modelo_liga_acao_da_operacao()
returns trigger
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _m     record;
  _linha uuid;
begin
  if coalesce(new.is_user_created, false) then
    new.modelo_id := null;
    return new;
  end if;
  if new.user_id is distinct from (select o.user_id from calendario.operacoes o where o.id = new.operacao_id) then
    new.modelo_id := null;
    return new;
  end if;
  if new.modelo_id is not null
     and new.modelo_id::text = coalesce(current_setting('regra3.modelo_levando', true), '') then
    return new;
  end if;

  select * into _m from private.modelo_da_operacao(new.operacao_id);
  if not found then
    new.modelo_id := null;
    return new;
  end if;

  if new.modelo_id is not null then
    if exists (select 1 from private.modelo_linhas_da_operacao(new.operacao_id) l where l.linha = new.modelo_id)
       and not exists (select 1 from calendario.operacao_acoes oa
                        where oa.operacao_id = new.operacao_id and oa.modelo_id = new.modelo_id) then
      return new;
    end if;
    new.modelo_id := null;
  end if;

  if _m.tipo = 'pacote' then
    select t.id into _linha
      from calendario.action_templates t
     where t.event_category = _m.categoria
       and t.event_subcategory = _m.subcategoria
       and t.category_key = new.bloco
       and t.what_to_do = new.what_to_do
       and not exists (select 1 from calendario.operacao_acoes oa
                        where oa.operacao_id = new.operacao_id and oa.modelo_id = t.id)
     order by (t.days_to_delivery is not distinct from new.days_to_delivery) desc, t.sort_order, t.created_at, t.id
     limit 1;
  else
    select t.id into _linha
      from calendario.operacao_templates t
     where t.tipo_key = _m.tipo_key
       and t.bloco = new.bloco
       and t.what_to_do = new.what_to_do
       and not exists (select 1 from calendario.operacao_acoes oa
                        where oa.operacao_id = new.operacao_id and oa.modelo_id = t.id)
     order by (t.days_to_delivery is not distinct from new.days_to_delivery) desc, t.sort_order, t.created_at, t.id
     limit 1;
  end if;
  new.modelo_id := _linha;
  return new;
end;
$fn$;

/**
 * Só o banco grava modelo_id. O RLS de actions e de operacao_acoes confere
 * só user_id: sem isto um buffet poderia apontar milhares de ações dele para
 * uma linha popular do modelo e a próxima mudança de prazo do admin nessa
 * linha estouraria o tempo. As funções daqui rodam como dono (security
 * definer) e passam; quem chega pela API (anon, authenticated) não muda a
 * coluna. Esta é a única função SECURITY INVOKER: ela precisa ver quem fez o
 * update.
 */
create or replace function private.modelo_id_so_do_banco()
returns trigger
language plpgsql
security invoker
set search_path = calendario, public
as $fn$
begin
  if current_user in ('anon', 'authenticated') then
    new.modelo_id := old.modelo_id;
  end if;
  return new;
end;
$fn$;

/**
 * Ações novas no evento sugerido (um insert de uma ou de várias linhas: a
 * ação criada ou duplicada, o pacote importado de uma vez). Um gatilho por
 * comando: os eventos alvo são lidos uma vez. Em cada evento, a ligação é
 * refeita primeiro (o evento que seguia o pacote e agora segue as ações
 * próprias do evento sugerido) e depois cada linha com texto desce, na ordem
 * do modelo. A trava consultiva serializa as mudanças no mesmo modelo.
 */
create or replace function private.modelo_sugestao_novas()
returns trigger
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _s    uuid;
  _alvo uuid;
  _l    uuid;
begin
  for _s in
    select distinct n.suggested_event_id from novas n where btrim(n.what_to_do) <> '' order by 1
  loop
    perform pg_advisory_xact_lock(hashtextextended('modelo|' || _s::text, 0));
    for _alvo in select x from private.modelo_eventos_da_sugestao(_s) as x loop
      perform private.modelo_religar_evento(_alvo);
      for _l in
        select n.id from novas n
         where n.suggested_event_id = _s and btrim(n.what_to_do) <> ''
         order by n.sort_order, n.created_at, n.id
      loop
        perform private.modelo_levar_ao_evento(_alvo, _l, true);
      end loop;
    end loop;
  end loop;
  return null;
end;
$fn$;

/** Ações novas no pacote: o mesmo, nos eventos do pacote e nas operações cujo tipo aponta para ele. */
create or replace function private.modelo_pacote_novas()
returns trigger
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _p    record;
  _alvo uuid;
  _l    uuid;
begin
  for _p in
    select distinct n.event_category, n.event_subcategory
      from novas n
     where btrim(n.what_to_do) <> ''
     order by 1, 2
  loop
    perform pg_advisory_xact_lock(hashtextextended('modelo|' || _p.event_category || '|' || _p.event_subcategory, 0));
    for _alvo in select x from private.modelo_eventos_do_pacote(_p.event_category, _p.event_subcategory) as x loop
      perform private.modelo_religar_evento(_alvo);
      for _l in
        select n.id from novas n
         where n.event_category = _p.event_category and n.event_subcategory = _p.event_subcategory
           and btrim(n.what_to_do) <> ''
         order by n.sort_order, n.created_at, n.id
      loop
        perform private.modelo_levar_ao_evento(_alvo, _l, true);
      end loop;
    end loop;
    for _alvo in select x from private.modelo_operacoes_do_pacote(_p.event_category, _p.event_subcategory) as x loop
      perform private.modelo_religar_operacao(_alvo);
      for _l in
        select n.id from novas n
         where n.event_category = _p.event_category and n.event_subcategory = _p.event_subcategory
           and btrim(n.what_to_do) <> ''
         order by n.sort_order, n.created_at, n.id
      loop
        perform private.modelo_levar_a_operacao(_alvo, _l, true);
      end loop;
    end loop;
  end loop;
  return null;
end;
$fn$;

/** Ações padrão novas no tipo de operação: o mesmo, nas operações do tipo (sem pacote). */
create or replace function private.modelo_tipo_novas()
returns trigger
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _t    text;
  _alvo uuid;
  _l    uuid;
begin
  for _t in
    select distinct n.tipo_key from novas n where btrim(n.what_to_do) <> '' order by 1
  loop
    perform pg_advisory_xact_lock(hashtextextended('modelo|' || _t, 0));
    for _alvo in select x from private.modelo_operacoes_do_tipo(_t) as x loop
      perform private.modelo_religar_operacao(_alvo);
      for _l in
        select n.id from novas n
         where n.tipo_key = _t and btrim(n.what_to_do) <> ''
         order by n.sort_order, n.created_at, n.id
      loop
        perform private.modelo_levar_a_operacao(_alvo, _l, true);
      end loop;
    end loop;
  end loop;
  return null;
end;
$fn$;

/**
 * Ação do evento sugerido mudou ou saiu. UPDATE (texto, prazo ou etapa; o
 * WHEN do gatilho deixa de fora a mudança só de ordem): a mudança desce onde
 * o buffet não mexeu; a linha que estava sem texto e ganhou um desce agora.
 * DELETE: sai onde está Pendente e o buffet não mexeu. Os alvos são os
 * eventos que seguem o evento sugerido agora, menos o que já passou sem nada
 * Pendente (modelo_eventos_da_sugestao).
 */
create or replace function private.modelo_sugestao_mudou()
returns trigger
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _alvos uuid[];
  _alvo  uuid;
begin
  if tg_op = 'DELETE' then
    perform pg_advisory_xact_lock(hashtextextended('modelo|' || old.suggested_event_id::text, 0));
    _alvos := array(select x from private.modelo_eventos_da_sugestao(old.suggested_event_id) as x);
    perform private.modelo_desligar(old.id, old.what_to_do, old.days_to_delivery, _alvos, '{}'::uuid[]);
    return old;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('modelo|' || new.suggested_event_id::text, 0));
  _alvos := array(select x from private.modelo_eventos_da_sugestao(new.suggested_event_id) as x);
  perform private.modelo_mudar_ligadas(
    new.id, old.category_key, new.category_key, old.what_to_do, new.what_to_do,
    old.days_to_delivery, new.days_to_delivery,
    not exists (select 1 from calendario.suggested_event_actions s
                 where s.suggested_event_id = new.suggested_event_id
                   and s.category_key = old.category_key),
    _alvos, '{}'::uuid[]);
  if btrim(old.what_to_do) <> '' then
    return new;
  end if;

  foreach _alvo in array _alvos loop
    perform private.modelo_levar_ao_evento(_alvo, new.id, true);
  end loop;
  return new;
end;
$fn$;

/** Ação do pacote mudou ou saiu: o mesmo, nos eventos do pacote e nas operações cujo tipo aponta para ele. */
create or replace function private.modelo_pacote_mudou()
returns trigger
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _eventos   uuid[];
  _operacoes uuid[];
  _alvo      uuid;
begin
  if tg_op = 'DELETE' then
    perform pg_advisory_xact_lock(hashtextextended('modelo|' || old.event_category || '|' || old.event_subcategory, 0));
    _eventos   := array(select x from private.modelo_eventos_do_pacote(old.event_category, old.event_subcategory) as x);
    _operacoes := array(select x from private.modelo_operacoes_do_pacote(old.event_category, old.event_subcategory) as x);
    perform private.modelo_desligar(old.id, old.what_to_do, old.days_to_delivery, _eventos, _operacoes);
    return old;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('modelo|' || new.event_category || '|' || new.event_subcategory, 0));
  _eventos   := array(select x from private.modelo_eventos_do_pacote(new.event_category, new.event_subcategory) as x);
  _operacoes := array(select x from private.modelo_operacoes_do_pacote(new.event_category, new.event_subcategory) as x);
  perform private.modelo_mudar_ligadas(
    new.id, old.category_key, new.category_key, old.what_to_do, new.what_to_do,
    old.days_to_delivery, new.days_to_delivery,
    not exists (select 1 from calendario.action_templates t
                 where t.event_category = new.event_category
                   and t.event_subcategory = new.event_subcategory
                   and t.category_key = old.category_key),
    _eventos, _operacoes);
  if btrim(old.what_to_do) <> '' then
    return new;
  end if;

  foreach _alvo in array _eventos loop
    perform private.modelo_levar_ao_evento(_alvo, new.id, true);
  end loop;
  foreach _alvo in array _operacoes loop
    perform private.modelo_levar_a_operacao(_alvo, new.id, true);
  end loop;
  return new;
end;
$fn$;

/** Ação padrão do tipo de operação mudou ou saiu: o mesmo, nas operações do tipo (sem pacote). */
create or replace function private.modelo_tipo_mudou()
returns trigger
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _operacoes uuid[];
  _alvo      uuid;
begin
  if tg_op = 'DELETE' then
    perform pg_advisory_xact_lock(hashtextextended('modelo|' || old.tipo_key, 0));
    _operacoes := array(select x from private.modelo_operacoes_do_tipo(old.tipo_key) as x);
    perform private.modelo_desligar(old.id, old.what_to_do, old.days_to_delivery, '{}'::uuid[], _operacoes);
    return old;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('modelo|' || new.tipo_key, 0));
  _operacoes := array(select x from private.modelo_operacoes_do_tipo(new.tipo_key) as x);
  perform private.modelo_mudar_ligadas(
    new.id, old.bloco, new.bloco, old.what_to_do, new.what_to_do,
    old.days_to_delivery, new.days_to_delivery,
    not exists (select 1 from calendario.operacao_templates t
                 where t.tipo_key = new.tipo_key
                   and t.bloco = old.bloco),
    '{}'::uuid[], _operacoes);
  if btrim(old.what_to_do) <> '' then
    return new;
  end if;

  foreach _alvo in array _operacoes loop
    perform private.modelo_levar_a_operacao(_alvo, new.id, true);
  end loop;
  return new;
end;
$fn$;

/** A data do evento sugerido mudou: os eventos ligados que ainda estavam na data antiga vão junto (menos o que já passou sem nada Pendente). */
create or replace function private.modelo_data_mudou()
returns trigger
language plpgsql
security definer
set search_path = calendario, public
as $fn$
begin
  perform pg_advisory_xact_lock(hashtextextended('modelo|' || new.id::text, 0));
  perform private.modelo_data_dos_eventos(new.id, new.event_date, old.name, old.event_date, false);
  return new;
end;
$fn$;

/** O evento pode ter trocado de modelo (categoria, evento sugerido, nome e data do antigo sem ligação): refaz a ligação. */
create or replace function private.modelo_evento_mudou()
returns trigger
language plpgsql
security definer
set search_path = calendario, public
as $fn$
begin
  perform private.modelo_religar_evento(new.id);
  return null;
end;
$fn$;

/** A operação trocou de tipo: refaz a ligação. */
create or replace function private.modelo_operacao_mudou()
returns trigger
language plpgsql
security definer
set search_path = calendario, public
as $fn$
begin
  perform private.modelo_religar_operacao(new.id);
  return null;
end;
$fn$;

/** O tipo de operação ganhou, perdeu ou trocou de pacote: refaz a ligação de cada operação dele. */
create or replace function private.modelo_tipo_trocou_pacote()
returns trigger
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _op uuid;
begin
  for _op in select o.id from calendario.operacoes o where o.tipo_key = new.key order by o.id loop
    perform private.modelo_religar_operacao(_op);
  end loop;
  return null;
end;
$fn$;

-- Contas internas: ninguém chama de fora (nem o front, nem a API). Os
-- gatilhos não precisam de grant para disparar.
revoke execute on function private.modelo_do_evento(uuid)                                   from public, anon, authenticated;
revoke execute on function private.modelo_linhas_do_evento(uuid)                            from public, anon, authenticated;
revoke execute on function private.modelo_da_operacao(uuid)                                 from public, anon, authenticated;
revoke execute on function private.modelo_linhas_da_operacao(uuid)                          from public, anon, authenticated;
revoke execute on function private.modelo_alvo_vivo(uuid, uuid)                             from public, anon, authenticated;
revoke execute on function private.modelo_eventos_da_sugestao(uuid)                         from public, anon, authenticated;
revoke execute on function private.modelo_eventos_do_pacote(text, text)                     from public, anon, authenticated;
revoke execute on function private.modelo_operacoes_do_pacote(text, text)                   from public, anon, authenticated;
revoke execute on function private.modelo_operacoes_do_tipo(text)                           from public, anon, authenticated;
revoke execute on function private.modelo_lugar_no_evento(uuid, text, integer, uuid, boolean)   from public, anon, authenticated;
revoke execute on function private.modelo_lugar_na_operacao(uuid, text, integer, uuid, boolean) from public, anon, authenticated;
revoke execute on function private.modelo_alinhar_etapas_evento(uuid)                       from public, anon, authenticated;
revoke execute on function private.modelo_alinhar_etapas_operacao(uuid)                     from public, anon, authenticated;
revoke execute on function private.modelo_renomear_etapa_evento(uuid, text, text)           from public, anon, authenticated;
revoke execute on function private.modelo_renomear_etapa_operacao(uuid, text, text)         from public, anon, authenticated;
revoke execute on function private.modelo_levar_ao_evento(uuid, uuid, boolean)              from public, anon, authenticated;
revoke execute on function private.modelo_levar_a_operacao(uuid, uuid, boolean)             from public, anon, authenticated;
revoke execute on function private.modelo_religar_evento(uuid)                              from public, anon, authenticated;
revoke execute on function private.modelo_religar_operacao(uuid)                            from public, anon, authenticated;
revoke execute on function private.modelo_mudar_ligadas(uuid, text, text, text, text, integer, integer, boolean, uuid[], uuid[]) from public, anon, authenticated;
revoke execute on function private.modelo_desligar(uuid, text, integer, uuid[], uuid[])     from public, anon, authenticated;
revoke execute on function private.modelo_data_dos_eventos(uuid, date, text, date, boolean) from public, anon, authenticated;
revoke execute on function private.modelo_liga_acao()                                       from public, anon, authenticated;
revoke execute on function private.modelo_liga_acao_da_operacao()                           from public, anon, authenticated;
revoke execute on function private.modelo_id_so_do_banco()                                  from public, anon, authenticated;
revoke execute on function private.modelo_sugestao_novas()                                  from public, anon, authenticated;
revoke execute on function private.modelo_pacote_novas()                                    from public, anon, authenticated;
revoke execute on function private.modelo_tipo_novas()                                      from public, anon, authenticated;
revoke execute on function private.modelo_sugestao_mudou()                                  from public, anon, authenticated;
revoke execute on function private.modelo_pacote_mudou()                                    from public, anon, authenticated;
revoke execute on function private.modelo_tipo_mudou()                                      from public, anon, authenticated;
revoke execute on function private.modelo_data_mudou()                                      from public, anon, authenticated;
revoke execute on function private.modelo_evento_mudou()                                    from public, anon, authenticated;
revoke execute on function private.modelo_operacao_mudou()                                  from public, anon, authenticated;
revoke execute on function private.modelo_tipo_trocou_pacote()                              from public, anon, authenticated;
revoke execute on function private.ordem_propagar_pacote(text, text)                        from public, anon, authenticated;
revoke execute on function private.ordem_propagar_sugestao(uuid)                            from public, anon, authenticated;
revoke execute on function private.ordem_propagar_tipo_operacao(text)                       from public, anon, authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 7. O AJUSTE ÚNICO (o que já existe passa a seguir o modelo)
-- ═══════════════════════════════════════════════════════════════════════════
-- Na ordem: ligar o que já existe pelo texto; religar pela posição as linhas
-- antigas cujo texto o admin mudou depois de publicar; trocar o valor antigo
-- do admin (prazo e texto) pelo do modelo; a data do evento sugerido (antes
-- de inserir, para a entrega das novas sair pela data certa); inserir só o
-- que nasceu no modelo depois do evento, cada uma no lugar do prazo; alinhar
-- as etapas. Nada que já existe no evento e não está no modelo é apagado (só
-- as exclusões FUTURAS seguem a regra 3): no Natal ficam as 2 ações da etapa
-- "Sugestão de serviços", que saiu do modelo.
--
-- Por que "só o que nasceu depois": a linha que já existia quando o evento
-- nasceu já desceu para ele. Se ela está sem par, ou o admin mudou o texto
-- dela depois (então é a mesma ação, com o texto antigo: 7.1b), ou o buffet
-- a reescreveu (fica a dele). Inserir de novo poria "Encerrando pedidos" ao
-- lado de "Encerrando pedidos!", os dois com 8 dias.
--
-- O que já passou sem nada Pendente (regra 6) fica de fora de tudo o que
-- muda: valor antigo, data, ações novas e etapas (private.modelo_alvo_vivo).
-- Só a ligação (7.1 e 7.1b) chega a ele, porque não muda nada que o buffet
-- vê e vale se ele voltar a ter uma Pendente.
do $$
declare
  _r            record;
  _l            record;
  _id           uuid;
  _ligadas      integer := 0;
  _ligadas_op   integer := 0;
  _religadas    integer := 0;
  _religadas_op integer := 0;
  _prazos       integer := 0;
  _textos       integer := 0;
  _prazos_op    integer := 0;
  _textos_op    integer := 0;
  _datas        integer := 0;
  _inseridas    integer := 0;
  _inseridas_op integer := 0;
  _sem_par      integer := 0;
  _de_fora      integer := 0;
  _passados     integer := 0;
  _passadas_op  integer := 0;
begin
  -- 7.1 Ligar o que já existe: ação do método com linha do modelo de mesma
  -- etapa e mesmo texto, a k-ésima cópia do evento (na ordem da tela) com a
  -- k-ésima do modelo (na ordem dele). Sem par: fica nula.
  with modelo as (
    select e.id as alvo, l.linha, l.bloco, l.texto,
           row_number() over (partition by e.id, l.bloco, l.texto order by l.ord) as k
      from calendario.events e
     cross join lateral private.modelo_linhas_do_evento(e.id) l
  ), acao as (
    select a.id, a.event_id as alvo, a.category_key as bloco, a.what_to_do as texto, a.modelo_id,
           row_number() over (partition by a.event_id, a.category_key, a.what_to_do
                              order by a.category_order nulls last, a.sort_order nulls last, a.created_at, a.id) as k
      from calendario.actions a
      join calendario.events e on e.id = a.event_id
     where coalesce(a.is_user_created, false) = false
       and a.user_id = e.user_id
  )
  update calendario.actions a
     set modelo_id = m.linha
    from acao x
    join modelo m on m.alvo = x.alvo and m.bloco = x.bloco and m.texto = x.texto and m.k = x.k
   where a.id = x.id
     and x.modelo_id is null
     and not exists (select 1 from calendario.actions u where u.event_id = x.alvo and u.modelo_id = m.linha);
  get diagnostics _ligadas = row_count;

  with modelo as (
    select o.id as alvo, l.linha, l.bloco, l.texto,
           row_number() over (partition by o.id, l.bloco, l.texto order by l.ord) as k
      from calendario.operacoes o
     cross join lateral private.modelo_linhas_da_operacao(o.id) l
  ), acao as (
    select oa.id, oa.operacao_id as alvo, oa.bloco, oa.what_to_do as texto, oa.modelo_id,
           row_number() over (partition by oa.operacao_id, oa.bloco, oa.what_to_do
                              order by oa.sort_order, oa.created_at, oa.id) as k
      from calendario.operacao_acoes oa
      join calendario.operacoes o on o.id = oa.operacao_id
     where coalesce(oa.is_user_created, false) = false
       and oa.user_id = o.user_id
  )
  update calendario.operacao_acoes oa
     set modelo_id = m.linha
    from acao x
    join modelo m on m.alvo = x.alvo and m.bloco = x.bloco and m.texto = x.texto and m.k = x.k
   where oa.id = x.id
     and x.modelo_id is null
     and not exists (select 1 from calendario.operacao_acoes u where u.operacao_id = x.alvo and u.modelo_id = m.linha);
  get diagnostics _ligadas_op = row_count;

  -- 7.1b As linhas antigas do modelo que ficaram sem par: as que já existiam
  -- quando o evento recebeu as ações do método (criada até a primeira delas)
  -- e cujo texto mudou depois. Em cada etapa, quando o número dessas linhas é
  -- igual ao de ações do método sem par, a k-ésima linha (na ordem do modelo)
  -- casa com a k-ésima ação (na ordem da tela). Contagem diferente: não casa
  -- (sem certeza de qual é qual) e nada entra no lugar delas. Aqui só a
  -- ligação: o texto e o prazo do modelo descem em 7.1c, onde ainda são os
  -- antigos do admin (o Natal de 24/12, cujo buffet reescreveu os e-mails em
  -- 05/10, fica com os textos dele).
  with linhas as (
    select e.id as alvo, l.linha, l.bloco, l.texto, l.ord, l.criada
      from calendario.events e
     cross join lateral private.modelo_linhas_do_evento(e.id) l
  ), desde as (
    select e.id as alvo,
           coalesce((select min(a.created_at) from calendario.actions a
                      where a.event_id = e.id
                        and a.user_id = e.user_id
                        and coalesce(a.is_user_created, false) = false),
                    e.created_at) as limite
      from calendario.events e
  ), linhas_soltas as (
    select l.*,
           row_number() over (partition by l.alvo, l.bloco order by l.ord) as k,
           count(*) over (partition by l.alvo, l.bloco) as n
      from linhas l
      join desde d on d.alvo = l.alvo
     where l.criada <= d.limite
       and btrim(l.texto) <> ''
       and not exists (select 1 from calendario.actions u where u.event_id = l.alvo and u.modelo_id = l.linha)
  ), acoes_soltas as (
    select a.id, a.event_id as alvo, a.category_key as bloco,
           row_number() over (partition by a.event_id, a.category_key
                              order by a.category_order nulls last, a.sort_order nulls last, a.created_at, a.id) as k,
           count(*) over (partition by a.event_id, a.category_key) as n
      from calendario.actions a
      join calendario.events e on e.id = a.event_id
     where a.user_id = e.user_id
       and coalesce(a.is_user_created, false) = false
       and a.modelo_id is null
  )
  update calendario.actions a
     set modelo_id = l.linha
    from acoes_soltas x
    join linhas_soltas l on l.alvo = x.alvo and l.bloco = x.bloco and l.k = x.k and l.n = x.n
   where a.id = x.id;
  get diagnostics _religadas = row_count;

  -- O mesmo nas operações (hoje nenhuma tem linha antiga sem par).
  with linhas as (
    select o.id as alvo, l.linha, l.bloco, l.texto, l.ord, l.criada
      from calendario.operacoes o
     cross join lateral private.modelo_linhas_da_operacao(o.id) l
  ), desde as (
    select o.id as alvo,
           coalesce((select min(oa.created_at) from calendario.operacao_acoes oa
                      where oa.operacao_id = o.id
                        and oa.user_id = o.user_id
                        and coalesce(oa.is_user_created, false) = false),
                    o.created_at) as limite
      from calendario.operacoes o
  ), linhas_soltas as (
    select l.*,
           row_number() over (partition by l.alvo, l.bloco order by l.ord) as k,
           count(*) over (partition by l.alvo, l.bloco) as n
      from linhas l
      join desde d on d.alvo = l.alvo
     where l.criada <= d.limite
       and btrim(l.texto) <> ''
       and not exists (select 1 from calendario.operacao_acoes u where u.operacao_id = l.alvo and u.modelo_id = l.linha)
  ), acoes_soltas as (
    select oa.id, oa.operacao_id as alvo, oa.bloco,
           row_number() over (partition by oa.operacao_id, oa.bloco
                              order by oa.sort_order, oa.created_at, oa.id) as k,
           count(*) over (partition by oa.operacao_id, oa.bloco) as n
      from calendario.operacao_acoes oa
      join calendario.operacoes o on o.id = oa.operacao_id
     where oa.user_id = o.user_id
       and coalesce(oa.is_user_created, false) = false
       and oa.modelo_id is null
  )
  update calendario.operacao_acoes oa
     set modelo_id = l.linha
    from acoes_soltas x
    join linhas_soltas l on l.alvo = x.alvo and l.bloco = x.bloco and l.k = x.k and l.n = x.n
   where oa.id = x.id;
  get diagnostics _religadas_op = row_count;

  -- 7.1c O valor antigo do admin (decisão do dono de 07/10/2026). A ação
  -- ligada e Pendente cujo prazo é o valor antigo do admin recebe o prazo do
  -- modelo, com a entrega recalculada (data do evento - dias) e no lugar do
  -- prazo novo na etapa; o mesmo com o texto. "Valor antigo do admin" é o
  -- mesmo valor, ligado à mesma linha do modelo, em dois ou mais buffets
  -- (contados pelo dono do evento, não pelo evento): cada buffet o recebeu
  -- igual do modelo. O valor que só um buffet tem é edição dele e fica. É a
  -- régua da regra 2 (muda onde ainda é o valor antigo do modelo) aplicada
  -- ao que o admin mudou antes desta migração, nos três modelos. Cada campo
  -- é conferido sozinho: quem reescreveu o texto e manteve o prazo do admin
  -- recebe o prazo e fica com o texto dele. A contagem olha todas as ações
  -- ligadas (é a prova de que o valor veio do admin); só a Pendente muda, e
  -- só no evento que ainda segue o modelo. A foto da seção 1 guarda o texto,
  -- o prazo, a entrega e a ordem de antes, e o ROLLBACK devolve.
  --
  -- A contagem junta as duas tabelas: a linha do pacote pode ser seguida
  -- pelo evento de um buffet e pela operação de outro (o mesmo buffet com os
  -- dois conta uma vez). E ela lê o valor da foto, o de antes do ajuste: o
  -- laço dos eventos troca valores antes do laço das operações, e a conta
  -- das operações não pode perder a prova por isso.
  for _r in
    with ligadas as (
      select a.id, a.event_id as alvo, e.user_id as dono, a.category_key as bloco, a.modelo_id as linha,
             a.what_to_do, a.days_to_delivery, a.status, a.sort_order, a.created_at
        from calendario.actions a
        join calendario.events e on e.id = a.event_id
       where a.modelo_id is not null
         and a.user_id = e.user_id
         and coalesce(a.is_user_created, false) = false
    ), linhas as (
      select x.alvo, l.linha, l.texto, l.dias
        from (select distinct g.alvo from ligadas g) x
       cross join lateral private.modelo_linhas_do_evento(x.alvo) l
    ), donos as (
      select a.modelo_id as linha, e.user_id as dono, b.what_to_do, b.days_to_delivery
        from calendario.actions a
        join calendario.events e on e.id = a.event_id
        join private.modelo_antes_20261006 b on b.tabela = 'actions' and b.id = a.id and not b.inserida
       where a.modelo_id is not null
         and a.user_id = e.user_id
         and coalesce(a.is_user_created, false) = false
      union all
      select oa.modelo_id, o.user_id, b.what_to_do, b.days_to_delivery
        from calendario.operacao_acoes oa
        join calendario.operacoes o on o.id = oa.operacao_id
        join private.modelo_antes_20261006 b on b.tabela = 'operacao_acoes' and b.id = oa.id and not b.inserida
       where oa.modelo_id is not null
         and oa.user_id = o.user_id
         and coalesce(oa.is_user_created, false) = false
    ), prazo_antigo as (
      select d.linha, d.days_to_delivery
        from donos d
       group by d.linha, d.days_to_delivery
      having count(distinct d.dono) >= 2
    ), texto_antigo as (
      select d.linha, d.what_to_do
        from donos d
       group by d.linha, d.what_to_do
      having count(distinct d.dono) >= 2
    ), valor_antigo as (
      select g.id, g.alvo, g.bloco, g.sort_order, g.created_at, l.texto, l.dias,
             (g.what_to_do is distinct from l.texto
              and exists (select 1 from texto_antigo t
                           where t.linha = g.linha and t.what_to_do = g.what_to_do)) as muda_texto,
             (g.days_to_delivery is distinct from l.dias
              and exists (select 1 from prazo_antigo p
                           where p.linha = g.linha and p.days_to_delivery is not distinct from g.days_to_delivery)) as muda_prazo
        from ligadas g
        join linhas l on l.alvo = g.alvo and l.linha = g.linha
       where g.status = 'Pendente'
         and private.modelo_alvo_vivo(g.alvo, null)
    )
    select v.id, v.alvo, v.bloco, v.texto, v.dias, v.muda_texto, v.muda_prazo
      from valor_antigo v
     where v.muda_texto or v.muda_prazo
     order by v.alvo, v.bloco, v.sort_order nulls last, v.created_at, v.id
  loop
    update calendario.actions a
       set what_to_do       = case when _r.muda_texto then _r.texto else a.what_to_do end,
           days_to_delivery = case when _r.muda_prazo then _r.dias else a.days_to_delivery end,
           delivery_date    = case when _r.muda_prazo then e.event_date - _r.dias else a.delivery_date end
      from calendario.events e
     where a.id = _r.id
       and e.id = a.event_id;
    if _r.muda_texto then
      _textos := _textos + 1;
    end if;
    if _r.muda_prazo then
      _prazos := _prazos + 1;
      perform private.modelo_lugar_no_evento(_r.alvo, _r.bloco, _r.dias, _r.id, false);
    end if;
  end loop;

  -- O mesmo nas operações, com a mesma contagem das duas tabelas pela foto
  -- (hoje nenhuma muda: as duas degustações são do mesmo buffet e nenhum
  -- evento segue os pacotes de degustação).
  for _r in
    with ligadas as (
      select oa.id, oa.operacao_id as alvo, o.user_id as dono, oa.bloco, oa.modelo_id as linha,
             oa.what_to_do, oa.days_to_delivery, oa.status, oa.sort_order, oa.created_at
        from calendario.operacao_acoes oa
        join calendario.operacoes o on o.id = oa.operacao_id
       where oa.modelo_id is not null
         and oa.user_id = o.user_id
         and coalesce(oa.is_user_created, false) = false
    ), linhas as (
      select x.alvo, l.linha, l.texto, l.dias
        from (select distinct g.alvo from ligadas g) x
       cross join lateral private.modelo_linhas_da_operacao(x.alvo) l
    ), donos as (
      select a.modelo_id as linha, e.user_id as dono, b.what_to_do, b.days_to_delivery
        from calendario.actions a
        join calendario.events e on e.id = a.event_id
        join private.modelo_antes_20261006 b on b.tabela = 'actions' and b.id = a.id and not b.inserida
       where a.modelo_id is not null
         and a.user_id = e.user_id
         and coalesce(a.is_user_created, false) = false
      union all
      select oa.modelo_id, o.user_id, b.what_to_do, b.days_to_delivery
        from calendario.operacao_acoes oa
        join calendario.operacoes o on o.id = oa.operacao_id
        join private.modelo_antes_20261006 b on b.tabela = 'operacao_acoes' and b.id = oa.id and not b.inserida
       where oa.modelo_id is not null
         and oa.user_id = o.user_id
         and coalesce(oa.is_user_created, false) = false
    ), prazo_antigo as (
      select d.linha, d.days_to_delivery
        from donos d
       group by d.linha, d.days_to_delivery
      having count(distinct d.dono) >= 2
    ), texto_antigo as (
      select d.linha, d.what_to_do
        from donos d
       group by d.linha, d.what_to_do
      having count(distinct d.dono) >= 2
    ), valor_antigo as (
      select g.id, g.alvo, g.bloco, g.sort_order, g.created_at, l.texto, l.dias,
             (g.what_to_do is distinct from l.texto
              and exists (select 1 from texto_antigo t
                           where t.linha = g.linha and t.what_to_do = g.what_to_do)) as muda_texto,
             (g.days_to_delivery is distinct from l.dias
              and exists (select 1 from prazo_antigo p
                           where p.linha = g.linha and p.days_to_delivery is not distinct from g.days_to_delivery)) as muda_prazo
        from ligadas g
        join linhas l on l.alvo = g.alvo and l.linha = g.linha
       where g.status = 'Pendente'
         and private.modelo_alvo_vivo(null, g.alvo)
    )
    select v.id, v.alvo, v.bloco, v.texto, v.dias, v.muda_texto, v.muda_prazo
      from valor_antigo v
     where v.muda_texto or v.muda_prazo
     order by v.alvo, v.sort_order, v.created_at, v.id
  loop
    update calendario.operacao_acoes oa
       set what_to_do       = case when _r.muda_texto then _r.texto else oa.what_to_do end,
           days_to_delivery = case when _r.muda_prazo then _r.dias else oa.days_to_delivery end,
           delivery_date    = case when _r.muda_prazo then o.event_date - _r.dias else oa.delivery_date end
      from calendario.operacoes o
     where oa.id = _r.id
       and o.id = oa.operacao_id;
    if _r.muda_texto then
      _textos_op := _textos_op + 1;
    end if;
    if _r.muda_prazo then
      _prazos_op := _prazos_op + 1;
      perform private.modelo_lugar_na_operacao(_r.alvo, _r.bloco, _r.dias, _r.id, false);
    end if;
  end loop;

  -- 7.2 A data de cada evento sugerido nos eventos ligados, seja qual for a
  -- data deles hoje (o Natal de 01/12 vai para 24/12, como o dono pediu), e
  -- as entregas recalculadas. O que já passou sem nada Pendente fica na data
  -- dele (o filtro mora em modelo_data_dos_eventos).
  for _r in select s.id, s.name, s.event_date from calendario.suggested_events s order by s.event_date, s.id loop
    _datas := _datas + private.modelo_data_dos_eventos(_r.id, _r.event_date, _r.name, _r.event_date, true);
  end loop;

  -- 7.3 O que nasceu no modelo depois de o evento receber as ações do método
  -- entra no lugar do prazo, na ordem do modelo (sem ação do método, a régua
  -- é a criação do evento); e as etapas do evento ficam na ordem do modelo.
  -- O evento que o buffet criou só entra se tiver ações do método; o que já
  -- passou, só se ainda tiver uma Pendente.
  for _r in
    select e.id,
           coalesce((select min(a.created_at) from calendario.actions a
                      where a.event_id = e.id
                        and a.user_id = e.user_id
                        and coalesce(a.is_user_created, false) = false),
                    e.created_at) as desde
      from calendario.events e
     where exists (select 1 from private.modelo_do_evento(e.id))
       and (coalesce(e.is_user_created, false) = false
            or exists (select 1 from calendario.actions a
                        where a.event_id = e.id
                          and a.user_id = e.user_id
                          and coalesce(a.is_user_created, false) = false))
       and private.modelo_alvo_vivo(e.id, null)
     order by e.created_at, e.id
  loop
    for _l in
      select l.linha
        from private.modelo_linhas_do_evento(_r.id) l
       where btrim(l.texto) <> ''
         and l.criada > _r.desde
         and not exists (select 1 from calendario.actions a where a.event_id = _r.id and a.modelo_id = l.linha)
       order by l.ord
    loop
      _id := private.modelo_levar_ao_evento(_r.id, _l.linha, false);
      if _id is not null then
        insert into private.modelo_antes_20261006 (tabela, id, inserida)
        values ('actions', _id, true)
        on conflict (tabela, id) do nothing;
        _inseridas := _inseridas + 1;
      end if;
    end loop;
    perform private.modelo_alinhar_etapas_evento(_r.id);
  end loop;

  -- 7.4 O mesmo nas operações.
  for _r in
    select o.id,
           coalesce((select min(oa.created_at) from calendario.operacao_acoes oa
                      where oa.operacao_id = o.id
                        and oa.user_id = o.user_id
                        and coalesce(oa.is_user_created, false) = false),
                    o.created_at) as desde
      from calendario.operacoes o
     where private.modelo_alvo_vivo(null, o.id)
     order by o.created_at, o.id
  loop
    for _l in
      select l.linha
        from private.modelo_linhas_da_operacao(_r.id) l
       where btrim(l.texto) <> ''
         and l.criada > _r.desde
         and not exists (select 1 from calendario.operacao_acoes oa
                          where oa.operacao_id = _r.id and oa.modelo_id = l.linha)
       order by l.ord
    loop
      _id := private.modelo_levar_a_operacao(_r.id, _l.linha, false);
      if _id is not null then
        insert into private.modelo_antes_20261006 (tabela, id, inserida)
        values ('operacao_acoes', _id, true)
        on conflict (tabela, id) do nothing;
        _inseridas_op := _inseridas_op + 1;
      end if;
    end loop;
    perform private.modelo_alinhar_etapas_operacao(_r.id);
  end loop;

  select count(*) into _sem_par
    from calendario.actions a
   where coalesce(a.is_user_created, false) = false
     and a.modelo_id is null;

  -- Linhas do modelo que nenhum evento que segue o modelo recebeu nem casou
  -- (antigas, em etapa com contagem diferente): ficam de fora, e o número
  -- sai no aviso.
  select count(*) into _de_fora
    from calendario.events e
   cross join lateral private.modelo_linhas_do_evento(e.id) l
   where btrim(l.texto) <> ''
     and (coalesce(e.is_user_created, false) = false
          or exists (select 1 from calendario.actions a
                      where a.event_id = e.id and a.user_id = e.user_id
                        and coalesce(a.is_user_created, false) = false))
     and private.modelo_alvo_vivo(e.id, null)
     and not exists (select 1 from calendario.actions a where a.event_id = e.id and a.modelo_id = l.linha);

  -- O que já passou sem nada Pendente e ficou como estava (regra 6).
  select count(*) into _passados
    from calendario.events e
   where exists (select 1 from private.modelo_do_evento(e.id))
     and (coalesce(e.is_user_created, false) = false
          or exists (select 1 from calendario.actions a
                      where a.event_id = e.id and a.user_id = e.user_id
                        and coalesce(a.is_user_created, false) = false))
     and not private.modelo_alvo_vivo(e.id, null);
  select count(*) into _passadas_op
    from calendario.operacoes o
   where exists (select 1 from private.modelo_linhas_da_operacao(o.id))
     and not private.modelo_alvo_vivo(null, o.id);

  raise notice 'Evento segue o modelo: % ações ligadas pelo texto e % pela posição, % com o prazo e % com o texto do modelo no lugar do antigo do admin, % ações novas em eventos; operações: % ligadas, % religadas, % prazos e % textos do modelo, % novas; % eventos com a data do modelo; % do método sem par; % linhas do modelo sem ação; já passados sem nada Pendente, que ficaram como estavam: % eventos e % operações',
    _ligadas, _religadas, _prazos, _textos, _inseridas, _ligadas_op, _religadas_op, _prazos_op, _textos_op, _inseridas_op,
    _datas, _sem_par, _de_fora, _passados, _passadas_op;
end;
$$;

-- 7.5 A foto fica só com o que o ajuste mudou e com o que ele inseriu.
delete from private.modelo_antes_20261006 b
 using calendario.actions a
 where b.tabela = 'actions'
   and not b.inserida
   and a.id = b.id
   and a.sort_order is not distinct from b.sort_order
   and a.category_order is not distinct from b.category_order
   and a.delivery_date is not distinct from b.delivery_date
   and a.what_to_do is not distinct from b.what_to_do
   and a.days_to_delivery is not distinct from b.days_to_delivery;

delete from private.modelo_antes_20261006 b
 using calendario.operacao_acoes oa
 where b.tabela = 'operacao_acoes'
   and not b.inserida
   and oa.id = b.id
   and oa.sort_order is not distinct from b.sort_order
   and oa.delivery_date is not distinct from b.delivery_date
   and oa.what_to_do is not distinct from b.what_to_do
   and oa.days_to_delivery is not distinct from b.days_to_delivery;

delete from private.modelo_antes_20261006 b
 using calendario.events e
 where b.tabela = 'events'
   and e.id = b.id
   and e.event_date is not distinct from b.event_date;

-- ═══════════════════════════════════════════════════════════════════════════
-- 8. OS GATILHOS (depois do ajuste: ele já gravou a ligação de cada ação)
-- ═══════════════════════════════════════════════════════════════════════════

-- A ligação na hora em que a ação nasce.
drop trigger if exists actions_liga_ao_modelo on calendario.actions;
create trigger actions_liga_ao_modelo
  before insert on calendario.actions
  for each row execute function private.modelo_liga_acao();

drop trigger if exists operacao_acoes_liga_ao_modelo on calendario.operacao_acoes;
create trigger operacao_acoes_liga_ao_modelo
  before insert on calendario.operacao_acoes
  for each row execute function private.modelo_liga_acao_da_operacao();

-- Só o banco grava a ligação.
drop trigger if exists actions_modelo_id_so_do_banco on calendario.actions;
create trigger actions_modelo_id_so_do_banco
  before update of modelo_id on calendario.actions
  for each row
  when (old.modelo_id is distinct from new.modelo_id)
  execute function private.modelo_id_so_do_banco();

drop trigger if exists operacao_acoes_modelo_id_so_do_banco on calendario.operacao_acoes;
create trigger operacao_acoes_modelo_id_so_do_banco
  before update of modelo_id on calendario.operacao_acoes
  for each row
  when (old.modelo_id is distinct from new.modelo_id)
  execute function private.modelo_id_so_do_banco();

-- Evento sugerido. A ação nova desce uma vez por comando (o pacote importado
-- de uma vez lê os eventos alvo uma vez só). O UPDATE só dispara com mudança
-- de texto, prazo ou etapa: a renumeração de sort_order (telas,
-- propagar_ordem_*, migrações de ordem) passa direto.
drop trigger if exists suggested_event_actions_acao_nova_desce on calendario.suggested_event_actions;
create trigger suggested_event_actions_acao_nova_desce
  after insert on calendario.suggested_event_actions
  referencing new table as novas
  for each statement execute function private.modelo_sugestao_novas();

drop trigger if exists suggested_event_actions_mudanca_desce on calendario.suggested_event_actions;
create trigger suggested_event_actions_mudanca_desce
  after update of what_to_do, days_to_delivery, category_key on calendario.suggested_event_actions
  for each row
  when (old.what_to_do is distinct from new.what_to_do
        or old.days_to_delivery is distinct from new.days_to_delivery
        or old.category_key is distinct from new.category_key)
  execute function private.modelo_sugestao_mudou();

drop trigger if exists suggested_event_actions_exclusao_desce on calendario.suggested_event_actions;
create trigger suggested_event_actions_exclusao_desce
  after delete on calendario.suggested_event_actions
  for each row execute function private.modelo_sugestao_mudou();

-- Pacote das Ações padrão.
drop trigger if exists action_templates_acao_nova_desce on calendario.action_templates;
create trigger action_templates_acao_nova_desce
  after insert on calendario.action_templates
  referencing new table as novas
  for each statement execute function private.modelo_pacote_novas();

drop trigger if exists action_templates_mudanca_desce on calendario.action_templates;
create trigger action_templates_mudanca_desce
  after update of what_to_do, days_to_delivery, category_key on calendario.action_templates
  for each row
  when (old.what_to_do is distinct from new.what_to_do
        or old.days_to_delivery is distinct from new.days_to_delivery
        or old.category_key is distinct from new.category_key)
  execute function private.modelo_pacote_mudou();

drop trigger if exists action_templates_exclusao_desce on calendario.action_templates;
create trigger action_templates_exclusao_desce
  after delete on calendario.action_templates
  for each row execute function private.modelo_pacote_mudou();

-- Ações padrão do tipo de operação (a etapa é bloco).
drop trigger if exists operacao_templates_acao_nova_desce on calendario.operacao_templates;
create trigger operacao_templates_acao_nova_desce
  after insert on calendario.operacao_templates
  referencing new table as novas
  for each statement execute function private.modelo_tipo_novas();

drop trigger if exists operacao_templates_mudanca_desce on calendario.operacao_templates;
create trigger operacao_templates_mudanca_desce
  after update of what_to_do, days_to_delivery, bloco on calendario.operacao_templates
  for each row
  when (old.what_to_do is distinct from new.what_to_do
        or old.days_to_delivery is distinct from new.days_to_delivery
        or old.bloco is distinct from new.bloco)
  execute function private.modelo_tipo_mudou();

drop trigger if exists operacao_templates_exclusao_desce on calendario.operacao_templates;
create trigger operacao_templates_exclusao_desce
  after delete on calendario.operacao_templates
  for each row execute function private.modelo_tipo_mudou();

-- A data do evento sugerido.
drop trigger if exists suggested_events_data_desce on calendario.suggested_events;
create trigger suggested_events_data_desce
  after update of event_date on calendario.suggested_events
  for each row
  when (old.event_date is distinct from new.event_date)
  execute function private.modelo_data_mudou();

-- O evento ou a operação trocou de modelo: a ligação é refeita. O nome e a
-- data só contam no evento sem ligação (o antigo que segue o evento sugerido
-- pelo nome e pela data).
drop trigger if exists events_religa_ao_modelo on calendario.events;
create trigger events_religa_ao_modelo
  after update of suggested_event_id, event_category, event_subcategory, name, event_date, is_user_created
  on calendario.events
  for each row
  when (old.suggested_event_id is distinct from new.suggested_event_id
        or old.event_category is distinct from new.event_category
        or old.event_subcategory is distinct from new.event_subcategory
        or (new.suggested_event_id is null
            and (old.name is distinct from new.name
                 or old.event_date is distinct from new.event_date
                 or old.is_user_created is distinct from new.is_user_created)))
  execute function private.modelo_evento_mudou();

drop trigger if exists operacoes_religa_ao_modelo on calendario.operacoes;
create trigger operacoes_religa_ao_modelo
  after update of tipo_key on calendario.operacoes
  for each row
  when (old.tipo_key is distinct from new.tipo_key)
  execute function private.modelo_operacao_mudou();

drop trigger if exists operacao_tipos_religa_ao_modelo on calendario.operacao_tipos;
create trigger operacao_tipos_religa_ao_modelo
  after update of pacote_categoria, pacote_subcategoria on calendario.operacao_tipos
  for each row
  when (old.pacote_categoria is distinct from new.pacote_categoria
        or old.pacote_subcategoria is distinct from new.pacote_subcategoria)
  execute function private.modelo_tipo_trocou_pacote();

-- A coluna nova aparece para o site sem esperar o PostgREST.
notify pgrst, 'reload schema';

-- Conferência (rodar à mão depois de aplicar):
-- select count(*) filter (where modelo_id is not null) as ligadas,
--        count(*) filter (where modelo_id is null and not coalesce(is_user_created, false)) as sem_par
--   from calendario.actions;                                   -- 648 e 16
-- select e.event_date, count(a.*) from calendario.events e join calendario.actions a on a.event_id = e.id
--  where e.suggested_event_id = 'f0613a51-eaa2-4631-81fb-92d72f7f740f' group by e.id, e.event_date;
--   -- todos em 24/12: os sete que estavam em 01/12 com 47 (um com 48, que tem uma do buffet), o outro com 57
-- select a.what_to_do, a.days_to_delivery from calendario.actions a
--  where a.event_id = '5fdbba60-5756-4518-a35e-ab8e4ca3f167' and a.category_key = 'Posts' order by a.sort_order;
--   -- os 9 posts do modelo, na ordem dele: 58, 55, 53, 51, 50, 10, 8, 5, 0
-- select tabela, inserida, count(*) from private.modelo_antes_20261006 group by 1, 2;
--   -- a foto do que mudou: 77 ações inseridas, 7 eventos com a data antiga e as ações que mudaram
-- select count(*) from private.modelo_antes_20261006 b join calendario.actions a on a.id = b.id
--  where b.tabela = 'actions' and not b.inserida and a.sort_order is distinct from b.sort_order;
--   -- cerca de 47 (simulação local): as que já existiam e mudaram de número e de lugar dentro da etapa
-- select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--  where n.nspname = 'calendario'
--    and p.proname in ('ordenar_bloco_evento', 'propagate_action_order', 'propagate_category_order',
--                      'propagate_action_update', 'propagate_delete_action_category', 'propagate_event_date',
--                      'propagate_new_action')
--    and pg_get_functiondef(p.oid) like '%modelo_alvo_vivo%';
--   -- 7: o admin publicando pelo próprio calendário também passa pela régua da regra 6

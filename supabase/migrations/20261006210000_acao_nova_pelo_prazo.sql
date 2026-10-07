-- A ação nova que o admin publica entra na etapa de cada buffet pelo prazo
-- (06/10/2026).
--
-- POR QUÊ: o dono pediu "por padrão deixa sempre na ordem do mais recente
-- para o mais distante as ações, mesmo quando ele cria um ou quando um adm
-- cria". A ordem de entrega (mais dias antes do evento primeiro, o que vence
-- antes) é a regra da etapa. As telas já põem a ação nova no lugar do prazo
-- no calendário de quem cria; faltava a cópia que desce para os outros
-- buffets: propagate_new_action a punha no FIM da etapa de cada um e a etapa
-- que estava 50, 45, 20 ficava 50, 45, 20, 30.
--
-- O QUE MUDA: só propagate_new_action e, nela, o lugar da cópia. Em cada
-- evento de mesmo nome e data que ainda não tem a ação:
--   - ela entra depois de todas as ações VISÍVEIS que vencem antes dela ou no
--     mesmo dia (a mesma conta de posicaoPelaEntrega em src/lib/acoes-ordem.ts
--     e a mesma pergunta da tela do evento, que olha só as visíveis); sem
--     prazo, ou com todas vencendo antes, ela vai para o fim da etapa. Vale
--     também numa etapa que não está toda em ordem: a nova vai para o lugar
--     do prazo dela e o resto fica onde está;
--   - o prazo de cada ação é coalesce(days_to_delivery, event_date -
--     delivery_date), a mesma conta da tela do evento;
--   - a etapa é renumerada 10, 20, 30 com a nova no lugar, gravando só o que
--     muda. A ordem das que já existiam não muda;
--   - a posição da ETAPA (category_order) não muda: a cópia recebe o número
--     que a etapa já tem neste evento, mesmo quando ele é nulo. Até aqui a
--     etapa sem número era tratada como etapa que não existe: a cópia ganhava
--     o max + 1 do evento (1 num evento todo sem número, como os eventos
--     antigos sem category_order) e a etapa pulava para o TOPO, porque a tela
--     (ordemDoBloco em EventoDetalhePage.tsx) usa o menor número da etapa.
--     A etapa que ainda não existe no evento vai para o fim: max + 1 quando
--     todas as etapas do evento têm número; sem número quando alguma não tem,
--     porque o sem número já é o fim na consulta (nullsFirst: false) e na
--     tela. Evento sem ação nenhuma: 1, como antes.
--
-- A EXCEÇÃO: a etapa daquele evento tem ordem escolhida de propósito por
-- OUTRA coluna. É a marca em calendario.ordem_propria com coluna que não é a
-- de entrega ("Entrega", chave dias, ou "Data de entrega", chave data) ou que
-- é ela em decrescente. A coluna gravada na marca é o id da linha de
-- calendario.acao_colunas (conferido no front e no banco em 06/10/2026: as
-- telas mandam coluna.id), por isso a chave vem de lá; a chave escrita por
-- extenso ('dias', 'data') também vale. Nesse caso a nova vai para o fim da
-- etapa, como era. Marca sem coluna (arrastar, diálogo) NÃO é exceção: a
-- nova entra pelo prazo e a marca fica como está. Seta em Entrega ou Data de
-- entrega crescente é a própria ordem de entrega: também entra pelo prazo.
--
-- O resto é a definição de 20260915220000_ordem_das_acoes.sql, igual: a mesma
-- trava de admin, os mesmos limites, o cadeado (editable/hideable) vindo da
-- ação de origem e o evento que já tem a ação ficando de fora. Assinatura e
-- grants não mudam (create or replace mantém os grants; eles são repetidos
-- abaixo por garantia).
--
-- A marca vem da 20261006120000_ordenacao_tabelas.sql (calendario.ordem_propria).
-- Sem essa tabela (aquela migração ainda não aplicada, ou desfeita antes
-- desta) não há marca para olhar: a nova entra pelo prazo e a função não
-- quebra. O PL/pgSQL só prepara a consulta à tabela na hora de rodar, então a
-- conferência com to_regclass basta. Sem ela a falha nem apareceria: o front
-- chama esta função por tryRpc (supabase-store.ts), que só avisa no console;
-- o admin veria "Ação adicionada" e nenhum buffet receberia a ação.
-- Desfazer: ROLLBACK-20261006210000_acao_nova_pelo_prazo.sql.
set local lock_timeout = '5s';

create or replace function calendario.propagate_new_action(
  _event_name text, _event_date date, _category_key text, _what_to_do text, _days_to_delivery integer
)
returns void
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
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
end; $$;

-- Mesma higiene das demais SECURITY DEFINER (ver 20260811120000): anon não
-- executa nada; quem chama é o front logado do admin.
revoke execute on function calendario.propagate_new_action(text, date, text, text, integer) from public, anon;
grant execute on function calendario.propagate_new_action(text, date, text, text, integer)  to authenticated, service_role;

notify pgrst, 'reload schema';

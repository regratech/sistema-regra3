-- ════════════════════════════════════════════════════════════════════════════
-- Ações: ordem manual dentro da etapa
-- ════════════════════════════════════════════════════════════════════════════
-- As ações vinham ordenadas por `days_to_delivery` (mais distante primeiro),
-- sem como o gestor reposicionar nada. Agora existe `sort_order`: a ordem é
-- dele, e a antiga vira só o critério do preenchimento inicial.
--
-- A numeração é POR ETAPA (event_id + category_key) — é dentro do bloco que
-- faz sentido dizer "esta ação vem antes daquela".

alter table calendario.actions
  add column if not exists sort_order integer;

-- Preenche a ordem atual: mantém exatamente o que a tela já mostrava, para
-- ninguém ver o cronograma embaralhar do nada.
with numeradas as (
  select id,
         row_number() over (
           partition by event_id, category_key
           order by days_to_delivery desc nulls last, created_at
         ) as pos
  from calendario.actions
)
update calendario.actions a
   set sort_order = n.pos
  from numeradas n
 where a.id = n.id
   and a.sort_order is null;

create index if not exists idx_actions_ordem
  on calendario.actions (event_id, category_key, sort_order);

-- ════════════════════════════════════════════════════════════════════════════
-- Ações: ordem dos BLOCOS de etapa (e não das ações)
-- ════════════════════════════════════════════════════════════════════════════
-- Correção de rumo: a migration anterior criou `sort_order` para reposicionar
-- ação por ação, que não é o que se queria. O que o gestor reordena é o bloco
-- da etapa inteiro ("Produção de fotos" antes de "Sugestão de stories").
--
-- `sort_order` sai (era derivado, não tinha nada que já não estivesse no prazo)
-- e entra `category_order`: todas as ações de uma mesma etapa, no mesmo evento,
-- carregam o mesmo número.

alter table calendario.actions drop column if exists sort_order;

alter table calendario.actions
  add column if not exists category_order integer;

-- Preenche com a ordem que a tela já mostrava: as etapas apareciam pela ação
-- de prazo mais distante.
with ordem as (
  select event_id,
         category_key,
         row_number() over (
           partition by event_id
           order by max(days_to_delivery) desc nulls last, min(created_at)
         ) as pos
  from calendario.actions
  group by event_id, category_key
)
update calendario.actions a
   set category_order = o.pos
  from ordem o
 where a.event_id = o.event_id
   and a.category_key = o.category_key
   and a.category_order is null;

create index if not exists idx_actions_ordem_bloco
  on calendario.actions (event_id, category_order);

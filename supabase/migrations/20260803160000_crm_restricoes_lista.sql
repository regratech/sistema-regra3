-- ════════════════════════════════════════════════════════════════════════════
-- CRM — Restrições alimentares viram lista
-- ════════════════════════════════════════════════════════════════════════════
-- Antes era um texto corrido só. Vira:
--   `restricoes`     — os itens em si (glúten, frutos do mar…), para poder
--                      filtrar, contar e um dia cruzar com a ficha técnica;
--   `restricoes_obs` — o detalhe em texto ("mesa separada para 8 pessoas").
--
-- O texto que já existia é justamente do segundo tipo, então a coluna antiga é
-- renomeada em vez de descartada — nada se perde.

alter table public.dim_cliente
  add column if not exists restricoes text[] not null default '{}';

do $do$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'dim_cliente'
      and column_name = 'restricoes_alimentares'
  ) then
    alter table public.dim_cliente
      rename column restricoes_alimentares to restricoes_obs;
  end if;
end;
$do$;

-- Índice GIN: permite "quais clientes têm restrição a frutos do mar?" sem
-- varrer a tabela inteira quando o volume crescer.
create index if not exists idx_cliente_restricoes
  on public.dim_cliente using gin (restricoes);

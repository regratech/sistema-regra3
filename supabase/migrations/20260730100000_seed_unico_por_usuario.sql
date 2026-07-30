-- Trava anti-corrida do seed: um usuário não pode ter dois eventos OFICIAIS
-- com o mesmo nome e a mesma data (o seed duplo violava isso).
-- (Aplicada via MCP em 2026-07-30.)
create unique index if not exists uniq_official_event_per_user
  on calendario.events (user_id, name, event_date)
  where (is_user_created = false or is_user_created is null);

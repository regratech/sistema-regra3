-- Desfaz 20261019140000_disponibilidade_da_agenda.sql. APAGA a
-- disponibilidade de toda a equipe (agenda ligada e horários livres); os
-- compromissos não mudam.
set local lock_timeout = '5s';

drop function if exists public.crm_horarios_livres(uuid, date, date, integer, uuid[]);
drop table if exists public.crm_disponibilidade;
drop function if exists private.crm_disponibilidade_conferir();

notify pgrst, 'reload schema';

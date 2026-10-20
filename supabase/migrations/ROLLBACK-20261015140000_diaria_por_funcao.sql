-- Desfaz 20261015140000_diaria_por_funcao.sql. APAGA as diárias por função
-- (a diária padrão de cada pessoa fica).
set local lock_timeout = '5s';

alter table public.crm_equipe drop constraint if exists crm_equipe_diaria_por_funcao_check;
alter table public.crm_equipe drop column if exists diaria_por_funcao;

notify pgrst, 'reload schema';

-- Diária por função na equipe do buffet (15/10/2026). Pedido da dona: "cada
-- funcionário tem o que ele faz, mas não necessariamente ele cobra o mesmo
-- por coisa, então tem o preço pra ele ser garçom e outro pra ele ser
-- bartender".
--
-- crm_equipe ganha diaria_por_funcao: {"Garçom": 240, "Bartender": 300}. A
-- coluna diaria continua sendo a diária PADRÃO da pessoa, que vale para a
-- função sem valor próprio (e para quem faz uma coisa só). A Precificação lê
-- a diária da função; a escala do evento continua com a padrão.
set local lock_timeout = '5s';

alter table public.crm_equipe add column if not exists diaria_por_funcao jsonb not null default '{}'::jsonb;

alter table public.crm_equipe drop constraint if exists crm_equipe_diaria_por_funcao_check;
alter table public.crm_equipe add constraint crm_equipe_diaria_por_funcao_check
  check (jsonb_typeof(diaria_por_funcao) = 'object');

comment on column public.crm_equipe.diaria_por_funcao is
  'Diária da pessoa em cada função ({"Garçom": 240, "Bartender": 300}). Função sem valor aqui usa a coluna diaria (a padrão).';

notify pgrst, 'reload schema';

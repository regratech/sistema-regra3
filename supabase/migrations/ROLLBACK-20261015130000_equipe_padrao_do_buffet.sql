-- Desfaz 20261015130000_equipe_padrao_do_buffet.sql. APAGA a equipe padrão de
-- todos os buffets (os orçamentos já gravados não mudam: a equipe deles fica
-- em prec_orcamento_equipe).
set local lock_timeout = '5s';

drop function if exists public.prec_salvar_equipe_padrao(uuid, jsonb);
drop table if exists public.prec_equipe_padrao;

notify pgrst, 'reload schema';

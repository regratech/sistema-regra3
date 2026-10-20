-- Desfaz 20261014220000_precificacao.sql. APAGA os orçamentos de todos os
-- buffets (com os pratos e a equipe de cada um): guarde uma cópia antes.
set local lock_timeout = '5s';

drop function if exists public.prec_salvar_orcamento(jsonb, jsonb, jsonb);
drop table if exists public.prec_orcamento_equipe;
drop table if exists public.prec_orcamento_item;
drop table if exists public.prec_orcamento;

notify pgrst, 'reload schema';

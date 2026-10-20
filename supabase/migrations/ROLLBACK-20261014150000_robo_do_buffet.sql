-- Desfaz 20261014150000_robo_do_buffet.sql: saem o perfil do robô, o que ele
-- sabe e as RPCs.
--
-- APAGA DADO: o perfil e as perguntas e respostas de todos os buffets. Antes,
-- guarde uma cópia se alguém já preencheu (select * das duas tabelas).
set local lock_timeout = '5s';

drop function if exists public.robo_apagar_conhecimento(uuid);
drop function if exists public.robo_decidir_conhecimento(uuid, boolean);
drop function if exists public.robo_sugerir_conhecimento(text, text, uuid, text);
drop function if exists public.robo_salvar_conhecimento(uuid, text, text);
drop function if exists public.robo_salvar_perfil(jsonb);
drop function if exists private.robo_limite_conhecimento();
drop function if exists private.robo_texto(jsonb, text);

drop table if exists public.robo_conhecimento;
drop table if exists public.robo_perfil;

notify pgrst, 'reload schema';

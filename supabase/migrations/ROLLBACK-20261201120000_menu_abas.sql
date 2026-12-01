-- Desfaz 20261201120000_menu_abas.sql: sai a tabela menu_aba (com as políticas
-- e o gatilho) e a função do gatilho. Nenhuma outra tabela é tocada.
--
-- Aplicar o arquivo inteiro numa transação só (no SQL Editor, de uma vez).
--
-- Antes de rodar, volte o site para a versão sem as abas do menu. Sem a tabela
-- e com o site novo no ar, o menu cai nos padrões do código (as abas novas de
-- Itens ficam desligadas).
--
-- APAGA DADO: as escolhas do admin sobre quais abas ficam ligadas. Se já houver
-- escolha de verdade, anote antes:
-- select * from public.menu_aba;
set local lock_timeout = '5s';

drop table if exists public.menu_aba;
drop function if exists private.menu_aba_toca();

notify pgrst, 'reload schema';

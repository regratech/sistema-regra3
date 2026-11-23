-- Desfaz 20261124120000_cadastro_itens.sql: saem as duas tabelas novas
-- (cad_item_fornecedor e cad_item) e a função da versão. As tabelas antigas
-- (prod_*) não são tocadas.
--
-- Antes de rodar, volte o site para a versão sem o cadastro de itens. Com o
-- banco desfeito e o site novo no ar, a tela abre com erro no lugar da lista.
--
-- APAGA DADO: todo item cadastrado e todo vínculo de item com fornecedor. Se já
-- houver cadastro de verdade, exporte antes:
-- select * from public.cad_item;  select * from public.cad_item_fornecedor;
set local lock_timeout = '5s';

-- O filho antes do pai: cad_item_fornecedor aponta para cad_item.
drop table if exists public.cad_item_fornecedor;
drop table if exists public.cad_item;

drop function if exists private.cad_item_versao();

-- Desfaz 20261126120000_cadastro_fichas.sql: saem a função que grava a ficha,
-- as duas tabelas novas (cad_ficha_componente e cad_ficha) e as funções dos
-- gatilhos. As tabelas antigas (prod_*) e o cadastro de itens (cad_item) não
-- são tocados.
--
-- Antes de rodar, volte o site para a versão sem as fichas técnicas. Com o
-- banco desfeito e o site novo no ar, a tela abre com erro no lugar da lista.
-- Se a carga da base (20261126121000_cadastro_fichas_base_regra3) já foi
-- aplicada, ela some junto: as fichas dela moram nestas tabelas.
--
-- APAGA DADO: toda ficha técnica, todo preparo e todas as linhas deles. Se já
-- houver cadastro de verdade, exporte antes:
-- select * from public.cad_ficha;  select * from public.cad_ficha_componente;
set local lock_timeout = '5s';

drop function if exists public.cad_salvar_ficha(jsonb, jsonb);

-- O filho antes do pai: cad_ficha_componente aponta para cad_ficha. Os
-- gatilhos saem com as tabelas.
drop table if exists public.cad_ficha_componente;
drop table if exists public.cad_ficha;

drop function if exists private.cad_ficha_componente_confere();
drop function if exists private.cad_ficha_componente_versao();
drop function if exists private.cad_ficha_tipo_confere();
drop function if exists private.cad_ficha_dono_confere();
drop function if exists private.cad_ficha_versao();

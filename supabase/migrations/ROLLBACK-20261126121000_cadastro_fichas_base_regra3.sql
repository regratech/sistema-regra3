-- Desfaz 20261126121000_cadastro_fichas_base_regra3.sql: saem de `cad_ficha`
-- só as fichas que vieram das receitas da base (as que têm `legado_receita_id`,
-- na biblioteca); as linhas delas vão junto (on delete cascade). As tabelas, as
-- fichas criadas à mão e o cadastro de itens ficam; as tabelas antigas
-- (prod_*) não são tocadas.
--
-- APAGA DADO: toda ficha da biblioteca que veio da base, inclusive o que o
-- admin corrigiu depois da carga (nome, porção, linhas, modo de preparo). Se já
-- houve correção, exporte antes:
-- select * from public.cad_ficha where legado_receita_id is not null;
-- select c.* from public.cad_ficha_componente c join public.cad_ficha f on f.id = c.ficha_id
--  where f.legado_receita_id is not null;
-- Cópias de buffet que apontam para essas fichas (origem_id) ficam, com origem_id nulo.
-- Se o admin transformou alguma delas em preparo e a usou em outra ficha, o
-- delete para com erro (on delete restrict): tire a linha da outra ficha antes.
set local lock_timeout = '5s';

delete from public.cad_ficha
 where legado_receita_id is not null and empresa_id is null;

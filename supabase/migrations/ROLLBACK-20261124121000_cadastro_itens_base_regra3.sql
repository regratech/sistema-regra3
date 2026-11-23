-- Desfaz 20261124121000_cadastro_itens_base_regra3.sql: saem de `cad_item` só
-- os itens que vieram da base da Regra 3 (os que têm `legado_produto_id`, na
-- biblioteca). As tabelas e os itens criados à mão ficam; as tabelas antigas não são tocadas.
--
-- APAGA DADO: todo item da biblioteca que veio da base, inclusive o que o
-- admin corrigiu depois da carga (nome, preço, fc). Se já houve correção,
-- exporte antes:
-- select * from public.cad_item where legado_produto_id is not null;
-- Cópias de buffet que apontam para esses itens (origem_id) ficam, com origem_id nulo.
-- Vínculos de fornecedor desses itens caem junto (on delete cascade).
set local lock_timeout = '5s';

delete from public.cad_item
 where legado_produto_id is not null and empresa_id is null;

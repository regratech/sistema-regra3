-- Desfaz 20261124122000_cadastro_suprimentos_meubuffet.sql: saem de `cad_item` os
-- suprimentos da biblioteca da Regra 3 que vieram do Meu Buffet. As tabelas, os
-- itens da base e os itens criados à mão ficam.
--
-- APAGA DADO: todo suprimento da biblioteca com fonte 'Meu Buffet', inclusive o
-- que o admin corrigiu depois da carga (nome, preço, embalagem). Se já houve
-- correção, exporte antes:
-- select * from public.cad_item where empresa_id is null and tipo = 'suprimento' and preco_base_fonte = 'Meu Buffet';
-- Cópias de buffet que apontam para esses itens (origem_id) ficam, com origem_id nulo.
-- Vínculos de fornecedor desses itens caem junto (on delete cascade).
set local lock_timeout = '5s';

delete from public.cad_item
 where empresa_id is null and tipo = 'suprimento' and preco_base_fonte = 'Meu Buffet';

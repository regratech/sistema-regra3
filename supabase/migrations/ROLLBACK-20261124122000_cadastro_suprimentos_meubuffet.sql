-- Desfaz 20261124122000_cadastro_suprimentos_meubuffet.sql: saem de cad_item os
-- suprimentos da biblioteca da Regra 3 que vieram do Meu Buffet (13 itens).
-- As tabelas, os itens da base e os itens criados à mão com outro nome ficam.
--
-- GERADO por scripts/gerar-carga-suprimentos.mjs junto com a migração: os nomes
-- vêm do mesmo JSON. Não edite à mão.
--
-- APAGA DADO: todo suprimento da biblioteca com um destes nomes, inclusive o
-- que o admin corrigiu depois da carga (preço ou embalagem mudados, fonte do
-- preço já trocada) e um item criado à mão com o mesmo nome. Se já houve
-- correção, exporte antes (select na cad_item com os mesmos filtros do delete).
-- Cópias de buffet que apontam para esses itens (origem_id) ficam, com origem_id nulo.
-- Vínculos de fornecedor desses itens caem junto (on delete cascade).
set local lock_timeout = '5s';

delete from public.cad_item
 where empresa_id is null and tipo = 'suprimento'
   and lower(btrim(nome)) in (
     select lower(btrim(n.nome)) from (values
('Rolo pano multiuso 600 unid.'),
('Rolo pano multiuso 60unid.'),
('Luva nitrílica preta com 100 unid.'),
('Luva nitrílica branca com 100 unid.'),
('Palito de bambu'),
('Esponja de fibra sintética (fibraço)'),
('Esponja de louça'),
('Saco de lixo 100 lts'),
('Bobina de Plástico filme 60mX800'),
('Bobina de saco descartável 25x35 com 500 unid.'),
('Papel manteiga 28cmX50m'),
('Papel alumínio 30cmX100m'),
('Pacote de touca de cabelo com 100 unid.')
     ) as n(nome)
   );

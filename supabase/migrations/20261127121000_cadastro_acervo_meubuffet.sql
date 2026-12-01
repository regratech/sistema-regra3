-- Cadastro de itens (passo 3): os materiais do Acervo do Meu Buffet na biblioteca da Regra 3.
--
-- Aplicar o arquivo inteiro numa transação só (no SQL Editor, de uma vez): ou entra tudo ou nada.
--
-- GERADO por scripts/gerar-carga-acervo.mjs a partir de
-- supabase/cargas/acervo-meubuffet.json. Não edite à mão: corrija o JSON e gere de novo.
--
-- Fonte: biblioteca "Acervo - Meu Buffet" (Nossos modelos), tirada em 2026-11-26.
-- São 121 materiais, todos da biblioteca (empresa_id nulo), com o preço de compra e as
-- medidas como o Meu Buffet mostra. O fator de locação é 12% em todos. 7 materiais
-- não têm preço lá e entram sem preço (preco_compra nulo, sem fonte nem data).
-- Cor, material, diâmetro, quantidade e foto ficam vazios.
-- A fonte e a data do preço ficam em preco_base_fonte e preco_base_data, só onde há preço.
--
-- Pode rodar de novo: só entra o par nome + subcategoria que ainda não existe entre os
-- materiais da biblioteca (compara o nome sem espaços nas pontas e em minúsculas).
-- O mesmo nome em subcategorias diferentes é outro material e entra nas duas.
set local lock_timeout = '5s';

do $pre$
begin
  if to_regclass('public.cad_acervo') is null then
    raise exception 'Aplique antes: 20261127120000_cadastro_acervo (public.cad_acervo)';
  end if;
end
$pre$;

with dados(nome, subcategoria, preco, fator, medidas, volume) as (values
('Balde de gelo em inox - pequeno', 'Material Bebidas', 25, 12, '12', 0.75),
('Bandeja elegance redonda polipopileno', 'Bandejas e Salvinhas', 27, 12, null, null),
('Bandeja em madeira teca', 'Bandejas e Salvinhas', 112.9, 12, '50cmX29cmX4,5cm', null),
('Bandeja redonda antiderrapante (preta)', 'Material Bebidas', 37.4, 12, null, null),
('Bandeja redonda de inox', 'Bandejas e Salvinhas', 29.59, 12, null, null),
('Bandeja redonda de inox', 'Material Bebidas', 29.59, 12, null, null),
('Bandeja retangular branca', 'Bandejas e Salvinhas', 32.4, 12, '19,7cmX14cm', null),
('Bowl de porcelana branco', 'Miniaturas e Finger Food', 12.99, 12, 'Altura: 5', 0.275),
('Bowl de porcelana branco new lagos', 'Miniaturas e Finger Food', 12.99, 12, 'Altura: 6', 0.33),
('Bule de alumínio 3l', 'Material Bebidas', 89.71, 12, null, 3.5),
('Caminho de mesa jacquard 2,1x40', 'Tecidos e Sousplat', 32, 12, '2100cmX40cm', null),
('Caçarola de reposição grande', 'Buffet e Ilha - Itens Quentes', 83.5, 12, null, 10),
('Caçarola de reposição média', 'Buffet e Ilha - Itens Quentes', 86.53, 12, null, 4.7),
('Caçarola de reposição pequena', 'Buffet e Ilha - Itens Quentes', 69.21, 12, null, 6),
('Champanheira de inox para 1 garrafa', 'Material Bebidas', 76, 12, '22', 4),
('Champanheira de inox para 3 garrafa', 'Material Bebidas', 123, 12, '17', 9),
('Colher bailarina', 'Material Bebidas', 14.9, 12, '27.5', null),
('Colher chinesa', 'Miniaturas e Finger Food', 6.2, 12, '14cmX4,2cmX4,6cm', null),
('Colher de arroz inox hércules', 'Talheres', 11.2, 12, '34.0', null),
('Colher de café decorada italy em inox', 'Talheres', 10.44, 12, '10.9', null),
('Colher de café gourmet em inox', 'Talheres', 4.2, 12, '13.0', null),
('Colher de chá decorada italy em inox', 'Talheres', 11.16, 12, '13.8', null),
('Colher de chá mimo style em inox', 'Talheres', 4.9, 12, '13.9', null),
('Colher de chá monterrey hércules em inox', 'Talheres', 2.5, 12, '12.0', null),
('Colher de mesa mimo style em inox', 'Talheres', 7.3, 12, '20.8', null),
('Colher de mesa monterrey hércules em inox', 'Talheres', 3.85, 12, '19.5', null),
('Colher de sobremesa decorada italy em inox', 'Talheres', 12.75, 12, '17.7', null),
('Colher de sobremesa monterrey hércules em inox', 'Talheres', 3.2, 12, '16.0', null),
('Concha lyon brinox em inox', 'Talheres', 32.25, 12, '21.5', null),
('Concha mimo style em inox', 'Talheres', 12.8, 12, '29.0', null),
('Copo caipirinha modelo ilha bela nadir', 'Copos e Taças', 9.74, 12, '9.85', 0.35),
('Copo chopp alto nadir', 'Copos e Taças', 8.81, 12, '17', 0.3),
('Copo chopp caldereta', 'Copos e Taças', 9.98, 12, '12', 0.3),
('Copo de suco amassadinho nadir', 'Copos e Taças', 8.74, 12, '10.8', 0.24),
('Copo de suco lexington', 'Copos e Taças', 5.15, 12, '9.7', 0.186),
('Copo de vidro stela', 'Copos e Taças', 10.83, 12, '12.5', 0.36),
('Copo long drink storm', 'Copos e Taças', 2.98, 12, '12', 0.4),
('Copo old fashioned nadir', 'Copos e Taças', 7.9, 12, '9.1', 0.22),
('Copo santorini', 'Copos e Taças', 7.09, 12, '12.5', 0.48),
('Copo tubo', 'Copos e Taças', 6.44, 12, '15.5', 0.3),
('Copo whisky on the rock', 'Copos e Taças', 11.55, 12, '8.5', 0.21),
('Cumbuca tigela capri', 'Miniaturas e Finger Food', 20.81, 12, '7cm', 0.5),
('Espátula de bolo em inox', 'Talheres', 11.31, 12, '24.5', null),
('Faca de mesa mimo style em inox', 'Talheres', 11.9, 12, '22.5', null),
('Faca de mesa monterrey hércules em inox', 'Talheres', 5.95, 12, '21.0', null),
('Faca de peixe italy em inox', 'Talheres', 17.56, 12, '20.9', null),
('Faca de sobremesa monterrey hércules em inox', 'Talheres', 5.25, 12, '18.5', null),
('Fogão de indução 2 bocas', 'Equipamentos', 659.9, 12, '28,8cmX52cmX5,6cm', null),
('Fogão industrial 2 bocas', 'Equipamentos', 534.04, 12, '71cmX83cmX40cm', null),
('Forno a gás', 'Equipamentos', 1490.9, 12, '27cmX80cmX70cm', null),
('Forno de bancada elétrico', 'Equipamentos', 958, 12, '49cmX52cmX42cm', 46),
('Forro de bandeja - tecido', 'Material Bebidas', 17.9, 12, null, null),
('Frigideira hotel antiaderente', 'Buffet e Ilha - Itens Quentes', 122.75, 12, null, null),
('Fritadeira elétrica 1 cuba de bancada', 'Equipamentos', 369, 12, null, 4.8),
('Fruteira com pé em cristal', 'Buffet e Ilha - Itens Frios', 94.99, 12, 'Altura 26', null),
('Garfo de mesa mimo style em inox', 'Talheres', 6.4, 12, '17.8', null),
('Garfo de mesa monterrey hércules em inox', 'Talheres', 3.85, 12, '19.5', null),
('Garfo de peixe italy em inox', 'Talheres', 13.92, 12, '19.8', null),
('Garfo de sobremesa mimo style em inox', 'Talheres', 6.4, 12, '17.8', null),
('Garfo de sobremesa monterrey hércules em inox', 'Talheres', 3.15, 12, '16.5', null),
('Garrafa térmica de inox 2,5l', 'Material Bebidas', 91.41, 12, '30', 2.5),
('Gn 1/1', 'Buffet e Ilha - Itens Quentes', 76.91, 12, 'Altura 6,5', 9.5),
('Gn 1/2', 'Buffet e Ilha - Itens Quentes', 36.9, 12, 'Altura 6,5', 4.3),
('Gn redonda para chafing dish', 'Buffet e Ilha - Itens Quentes', 163.28, 12, null, 7),
('Guardanapo', 'Tecidos e Sousplat', null, 12, null, null),
('Jarra de inox', 'Material Bebidas', 62, 12, '19', 1.5),
('Jarra de plástico com tampa', 'Material Bebidas', 31.9, 12, '19,2cmX13,5cmX22,4cm', 2),
('Jarra de vidro nadir', 'Material Bebidas', 27.9, 12, '21.7', 1.5),
('Mini caçarola oval com alça branca', 'Miniaturas e Finger Food', 22.6, 12, 'Altura 4', 0.12),
('Mini copo de porcelana', 'Miniaturas e Finger Food', 10.99, 12, '5.5', 0.055),
('Mini forma canelada baixa (ramequim)', 'Miniaturas e Finger Food', 23.2, 12, '3.5', 0.12),
('Mini prato quadrado de porcelana', 'Miniaturas e Finger Food', 15.44, 12, '7cmX7cm', null),
('Mini tigela canelada (ramequim)', 'Miniaturas e Finger Food', 9.6, 12, 'Altura 4', null),
('Molheira de cristal pearl', 'Buffet e Ilha - Itens Frios', 8.46, 12, null, 0.04),
('Pegador pinça', 'Talheres', 18.9, 12, '15.5', null),
('Pegador tipo tesoura', 'Talheres', 16.95, 12, '20.0', null),
('Pranchão dobrável grande', 'Equipamentos', 399.99, 12, '2440', null),
('Pranchão dobrável pequeno', 'Equipamentos', 339.9, 12, '1800', null),
('Prato de bolo com pé médio', 'Buffet e Ilha - Itens Frios', 63.4, 12, 'Altura 9,5', null),
('Prato de bolo com pé grande', 'Buffet e Ilha - Itens Frios', 115.4, 12, 'Altura 11,5', null),
('Prato de pão porcelana schimidt branco', 'Pratos e xícaras', 10.6, 12, null, null),
('Prato de sobremesa porcelana schimidt branco', 'Pratos e xícaras', 10.6, 12, null, null),
('Prato fundo porcelana schimidt branco', 'Pratos e xícaras', 14.9, 12, null, null),
('Prato para massa/risoto disco voador', 'Pratos e xícaras', 43.15, 12, null, null),
('Prato raso de jantar porcelana schimidt branco', 'Pratos e xícaras', 14.9, 12, null, null),
('Rechaud banho maria + caçarola 10 litros', 'Buffet e Ilha - Itens Quentes', null, 12, null, null),
('Rechaud banho maria + caçarola 4 litros', 'Buffet e Ilha - Itens Quentes', null, 12, null, null),
('Rechaud banho maria + caçarola 6 litros', 'Buffet e Ilha - Itens Quentes', null, 12, null, null),
('Rechaud banho maria redondo - chafing dish', 'Buffet e Ilha - Itens Quentes', null, 12, null, null),
('Rechaud banho maria retangular - chafing dish', 'Buffet e Ilha - Itens Quentes', null, 12, null, null),
('Rechaud chapa redondo', 'Buffet e Ilha - Itens Quentes', 340.05, 12, 'Altura 13', null),
('Rechaud chapa retangular', 'Buffet e Ilha - Itens Quentes', 271.71, 12, '380cmX240cm', null),
('Roda gigante - porta cupcake', 'Buffet e Ilha - Itens Frios', 174.24, 12, 'Altura 44', null),
('Saladeira aberta de madeira nobre', 'Buffet e Ilha - Itens Frios', 222.41, 12, '50cmX29cmX7cm', null),
('Saladeira redonda em pedra sabão', 'Buffet e Ilha - Itens Frios', 75, 12, 'Altura 6', null),
('Salvinha redonda gioia inox', 'Bandejas e Salvinhas', 6, 12, 'Altura: 3,5cm', null),
('Samovar com banho maria', 'Material Bebidas', 6200, 12, '40', 3),
('Sousplat redondo de cristal wolff', 'Tecidos e Sousplat', 60.65, 12, null, null),
('Sousplat redondo layers off white mimo style', 'Tecidos e Sousplat', 17.95, 12, null, null),
('Sousplat redondo uny home em inox', 'Tecidos e Sousplat', 18.95, 12, null, null),
('Suqueira de cristal brandon', 'Material Bebidas', 210, 12, '51', 4),
('Taça chopp hanover', 'Copos e Taças', 10.28, 12, '17', 0.3),
('Taça coquetel windsor', 'Copos e Taças', 18.91, 12, '18', 0.355),
('Taça de cristal fluit gastro', 'Copos e Taças', 24.06, 12, '24', 0.23),
('Taça de cristal vinho tinto gastro', 'Copos e Taças', 16.65, 12, '22.5', 0.45),
('Taça de licor donna nadir', 'Miniaturas e Finger Food', 11.65, 12, '13,5cm', 0.065),
('Taça fluit barone', 'Copos e Taças', 7.99, 12, '22', 0.18),
('Taça martini', 'Copos e Taças', null, 12, '17.2', 0.25),
('Taça para gin tônica', 'Copos e Taças', 12.34, 12, '20', 0.63),
('Taça vinho tinto barone', 'Copos e Taças', 9.04, 12, '21', 0.36),
('Taça água barone', 'Copos e Taças', 10.81, 12, '22', 0.45),
('Tina grande em alumínio', 'Material Bebidas', 78, 12, '18', 9),
('Toalha branda redonda', 'Tecidos e Sousplat', 84.55, 12, null, null),
('Toalha oxford branca', 'Tecidos e Sousplat', 78, 12, '4200cmX3000cm', null),
('Travessa redonda de cobre com alça', 'Buffet e Ilha - Itens Quentes', 219.17, 12, null, null),
('Travessa redonda inox', 'Buffet e Ilha - Itens Quentes', 39.99, 12, null, null),
('Tábua de madeira com pé teca', 'Buffet e Ilha - Itens Frios', 130.99, 12, '50cmX18cmX5,6cm', null),
('Xícara de café clean com pires', 'Pratos e xícaras', 14.9, 12, 'Altura 6', 0.11),
('Xícara de café schimidt com filete em prata com pires', 'Pratos e xícaras', 34.9, 12, 'Altura 5,5', 0.06),
('Xícara de chá clean com pires', 'Pratos e xícaras', 18.99, 12, 'Altura 8', 0.25),
('Xícara de chá schimidt com filete em prata com pires', 'Pratos e xícaras', 39.85, 12, 'Altura 7', 0.17)
)
insert into public.cad_acervo
  (empresa_id, nome, subcategoria, preco_compra, fator_locacao_pct, medidas, volume_l,
   preco_base_fonte, preco_base_data)
select null, d.nome::text, d.subcategoria::text, d.preco::numeric, d.fator::numeric, d.medidas::text, d.volume::numeric,
       case when d.preco is null then null else 'Meu Buffet' end,
       case when d.preco is null then null else '2026-11-26'::date end
  from dados d
 where not exists (
   select 1 from public.cad_acervo i
    where i.empresa_id is null
      and lower(btrim(i.nome)) = lower(btrim(d.nome))
      and i.subcategoria = d.subcategoria
 );

-- Conferência (rodar à mão)
-- select count(*) from public.cad_acervo where empresa_id is null; -- 121
-- select count(*) from public.cad_acervo where empresa_id is null and preco_compra is null; -- 7
-- select count(*) from public.cad_acervo where empresa_id is null and fator_locacao_pct <> 12; -- 0

-- Base da Regra 3: o que o gerador de cardápios tinha e a nossa base não
-- (14/10/2026). Fonte: dados/catalogo/produtos.json do repositório
-- regratech/gerador-cardapios (último commit do catálogo em 17/09/2026), que
-- veio das planilhas "R3 - Almoço - Jantar" e "Welcome coffee e coffee break".
--
-- Dos 296 itens do catálogo, 126 já estavam na base com o mesmo nome e 5 são
-- os sucos que já existiam com outro nome. Entram os outros:
--   * 92 produtos: 45 comprados prontos com o preço da planilha (origem
--     'importacao', data do catálogo) e 47 ingredientes novos das fichas com
--     preço ESTIMADO (origem 'estimativa'), como na engenharia reversa de 13/10;
--   * 6 produtos que já existiam (morango, gorgonzola, provolone, queijo do
--     reino, doce de leite e mel) trocam a estimativa pelo preço da planilha;
--   * 173 receitas, todas com ficha: 52 são o próprio produto comprado pronto
--     (ficha conferida) e 121 têm ficha estimada, montada para bater com o custo
--     da planilha (mediana do desvio 6%; nenhuma acima de 30%). custo_medio
--     guarda o custo da planilha para a comparação. A "Coxinha de camarão ao
--     molho de cebolinha" veio sem preço no gerador: entra sem custo_medio.
--
-- Categorias novas de receita: Ilha gastronômica, Canapés, Finger food, Doces
-- finos, Bolos, Frios e pães, Sanduíches, Salgados quentes, Saudável e
-- verrines, Bolos e doces (ver CATEGORIAS_RECEITA em src/lib/produtos.ts).
--
-- Aplicado direto no banco em 14/10/2026 (conferido: 92 produtos, soma dos
-- preços 5348,48; 173 receitas, 893 itens, soma das quantidades 159329, soma
-- dos custos 7159,58). Idempotente: só entra o nome que ainda não existe na
-- base, e a troca de preço só acontece uma vez.
-- Os itens da ficha acham o produto pelos 6 primeiros caracteres do md5 do nome.

with prod(nome, categoria, medida, embalagem, fc, preco, origem, data) as (values
('Abacaxi'::text,'Hortifrúti'::text,'g'::text,1000::numeric,1.8::numeric,6::numeric,'estimativa'::text,'2026-10-14'::date),
('Gengibre','Hortifrúti','g',1000,1.2,20,'estimativa','2026-10-14'),
('Capim-santo','Hortifrúti','g',1000,1.3,30,'estimativa','2026-10-14'),
('Cebolinha','Hortifrúti','g',1000,1.2,30,'estimativa','2026-10-14'),
('Melão orange','Hortifrúti','g',1000,1.6,12,'estimativa','2026-10-14'),
('Abacate','Hortifrúti','g',1000,1.5,12,'estimativa','2026-10-14'),
('Pepino japonês','Hortifrúti','g',1000,1.1,6,'estimativa','2026-10-14'),
('Pimenta dedo-de-moça','Hortifrúti','g',1000,1.2,40,'estimativa','2026-10-14'),
('Figo fresco','Hortifrúti','g',1000,1.2,50,'estimativa','2026-10-14'),
('Brotos (mix)','Hortifrúti','g',1000,1.1,60,'estimativa','2026-10-14'),
('Carne de sol','Bovinos','g',1000,1.1,55,'estimativa','2026-10-14'),
('Costela bovina','Bovinos','g',1000,1.6,32,'estimativa','2026-10-14'),
('Linguiça calabresa','Embutidos','g',1000,1,30,'estimativa','2026-10-14'),
('Nata','Laticínios','g',1000,1,40,'estimativa','2026-10-14'),
('Queijo minas frescal','Laticínios','g',1000,1,40,'estimativa','2026-10-14'),
('Gergelim','Secos','g',1000,1,40,'estimativa','2026-10-14'),
('Tahine','Secos','g',1000,1,60,'estimativa','2026-10-14'),
('Fubá','Secos','g',1000,1,6,'estimativa','2026-10-14'),
('Arroz branco','Secos','g',1000,1,6,'estimativa','2026-10-14'),
('Lentilha','Secos','g',1000,1,14,'estimativa','2026-10-14'),
('Aveia em flocos','Secos','g',1000,1,16,'estimativa','2026-10-14'),
('Trigo para quibe','Secos','g',1000,1,14,'estimativa','2026-10-14'),
('Chia','Secos','g',1000,1,40,'estimativa','2026-10-14'),
('Matchá em pó','Secos','g',1000,1,600,'estimativa','2026-10-14'),
('Açaí em pó','Secos','g',1000,1,250,'estimativa','2026-10-14'),
('Farinha de amêndoas','Secos','g',1000,1,120,'estimativa','2026-10-14'),
('Castanha de caju','Secos','g',1000,1,110,'estimativa','2026-10-14'),
('Sementes de girassol e abóbora','Secos','g',1000,1,60,'estimativa','2026-10-14'),
('Páprica defumada','Secos','g',1000,1,90,'estimativa','2026-10-14'),
('Açafrão-da-terra','Secos','g',1000,1,80,'estimativa','2026-10-14'),
('Canela em pau','Secos','g',1000,1,80,'estimativa','2026-10-14'),
('Curry em pó','Secos','g',1000,1,120,'estimativa','2026-10-14'),
('Melaço de cana','Secos','g',1000,1,25,'estimativa','2026-10-14'),
('Maionese','Secos','g',1000,1,22,'estimativa','2026-10-14'),
('Tomate pelado','Secos','g',1000,1,16,'estimativa','2026-10-14'),
('Azeite de dendê','Secos','ml',500,1,15,'estimativa','2026-10-14'),
('Fermento biológico','Secos','g',1000,1,60,'estimativa','2026-10-14'),
('Fermento químico','Secos','g',1000,1,40,'estimativa','2026-10-14'),
('Pêssego em calda','Secos','g',1000,1,25,'estimativa','2026-10-14'),
('Cereja em calda','Secos','g',1000,1,60,'estimativa','2026-10-14'),
('Nibs de cacau','Secos','g',1000,1,150,'estimativa','2026-10-14'),
('Bombom Sonho de Valsa','Secos','g',1000,1,60,'estimativa','2026-10-14'),
('Polpa de caju','Congelados','g',1000,1,18,'estimativa','2026-10-14'),
('Massa filo','Massas','g',1000,1,45,'estimativa','2026-10-14'),
('Massa de pastel','Massas','g',1000,1,18,'estimativa','2026-10-14'),
('Pão de forma','Padaria e confeitaria','g',1000,1,18,'estimativa','2026-10-14'),
('Pão australiano','Padaria e confeitaria','g',1000,1,30,'estimativa','2026-10-14'),
('Cerveja Heineken long neck','Bebidas com álcool','ml',330,1,7.5,'importacao','2026-09-17'),
('Cerveja Heineken zero long neck','Bebidas com álcool','ml',330,1,7.5,'importacao','2026-09-17'),
('Espumante','Bebidas com álcool','ml',750,1,28,'importacao','2026-09-17'),
('Torradinha integral','Padaria e confeitaria','g',1000,1,50,'importacao','2026-09-17'),
('Torradinha 7 grãos','Padaria e confeitaria','g',1000,1,50,'importacao','2026-09-17'),
('Pão italiano','Padaria e confeitaria','g',1000,1,40,'importacao','2026-09-17'),
('Mini pão sírio','Padaria e confeitaria','g',1000,1,41,'importacao','2026-09-17'),
('Queijo gouda','Laticínios','g',1000,1,130,'importacao','2026-09-17'),
('Copa defumada','Embutidos','g',1000,1,80,'importacao','2026-09-17'),
('Blanquet de peru','Embutidos','g',1000,1,60,'importacao','2026-09-17'),
('Salame','Embutidos','g',1000,1,120,'importacao','2026-09-17'),
('Presunto parma','Embutidos','g',1000,1,220,'importacao','2026-09-17'),
('Focaccia de tomatinho e alecrim','Padaria e confeitaria','g',1000,1,37,'importacao','2026-09-17'),
('Mix de castanhas e frutas secas','Secos','g',1000,1,88.88,'importacao','2026-09-17'),
('Uva sem caroço escura','Hortifrúti','g',1000,1,18,'importacao','2026-09-17'),
('Uva sem caroço verde','Hortifrúti','g',1000,1,18,'importacao','2026-09-17'),
('Doce fino de nozes','Padaria e confeitaria','un',1,1,1.14,'importacao','2026-09-17'),
('Doce fino de amêndoas','Padaria e confeitaria','un',1,1,1.8,'importacao','2026-09-17'),
('Doce fino de pistache','Padaria e confeitaria','un',1,1,1.86,'importacao','2026-09-17'),
('Doce fino de ganache','Padaria e confeitaria','un',1,1,1.15,'importacao','2026-09-17'),
('Doce fino de damasco','Padaria e confeitaria','un',1,1,1.81,'importacao','2026-09-17'),
('Brigadeiro gourmet','Padaria e confeitaria','un',1,1,0.8,'importacao','2026-09-17'),
('Doce fino de morango','Padaria e confeitaria','un',1,1,0.77,'importacao','2026-09-17'),
('Bombom de physalis','Padaria e confeitaria','un',1,1,1.71,'importacao','2026-09-17'),
('Sorvete de baunilha (pote)','Congelados','g',1000,1,20,'importacao','2026-09-17'),
('Petit four','Padaria e confeitaria','g',1000,1,30,'importacao','2026-09-17'),
('Balas','Padaria e confeitaria','g',1000,1,18,'importacao','2026-09-17'),
('Baguete','Padaria e confeitaria','g',1000,1,33,'importacao','2026-09-17'),
('Focaccia de alecrim e sal grosso','Padaria e confeitaria','g',1000,1,42,'importacao','2026-09-17'),
('Focaccia de tomate cereja e parmesão','Padaria e confeitaria','g',1000,1,45,'importacao','2026-09-17'),
('Tortano de calabresa','Padaria e confeitaria','g',1000,1,92,'importacao','2026-09-17'),
('Catupiry original','Laticínios','g',1000,1,42,'importacao','2026-09-17'),
('Geleia de pimenta','Secos','g',1000,1,52.96,'importacao','2026-09-17'),
('Pão de batata com requeijão (Lucena)','Congelados','un',1,1,1.1,'importacao','2026-09-17'),
('Mini pastel assado de carne','Congelados','un',1,1,1.25,'importacao','2026-09-17'),
('Croissant de queijo','Congelados','un',1,1,1.25,'importacao','2026-09-17'),
('Granola','Secos','g',1000,1,40,'importacao','2026-09-17'),
('Amora','Hortifrúti','g',1000,1,230,'importacao','2026-09-17'),
('Framboesa','Hortifrúti','g',1000,1,230,'importacao','2026-09-17'),
('Mirtilo','Hortifrúti','g',1000,1,115,'importacao','2026-09-17'),
('Goiabada cremosa','Secos','g',1000,1,19,'importacao','2026-09-17'),
('Geleia de frutas vermelhas','Secos','g',1000,1,50,'importacao','2026-09-17'),
('Geleia de damasco','Secos','g',1000,1,50,'importacao','2026-09-17'),
('Nutella','Secos','g',1000,1,66,'importacao','2026-09-17'),
('Xarope de bordo (maple)','Secos','g',1000,1,392,'importacao','2026-09-17')
),
novos as (
  insert into public.prod_produto (empresa_id, nome, categoria, medida, embalagem, fator_correcao)
  select null, p.nome, p.categoria, p.medida, p.embalagem, p.fc
    from prod p
   where not exists (
     select 1 from public.prod_produto x
      where x.empresa_id is null
        and private.prod_chave_cidade(x.nome) = private.prod_chave_cidade(p.nome))
  returning id, nome
)
insert into public.prod_preco (produto_id, empresa_id, preco, embalagem, data, origem)
select n.id, null, p.preco, p.embalagem, p.data, p.origem
  from novos n join prod p on p.nome = n.nome;

-- Produtos que já existiam: o preço da planilha do gerador entra no lugar da estimativa.
with troca(nome, preco, embalagem) as (values
('Morango'::text,60::numeric,1000::numeric),
('Gorgonzola',59,1000),
('Provolone',50,1000),
('Queijo do reino',83,1000),
('Doce de leite',20.25,1000),
('Mel',46,1000)
),
alvo as (
  select p.id, t.preco, t.embalagem
    from troca t join public.prod_produto p on p.empresa_id is null and p.nome = t.nome
   where not exists (select 1 from public.prod_preco pr where pr.produto_id = p.id and pr.empresa_id is null and pr.origem = 'importacao')
),
fora as (
  delete from public.prod_preco pr using alvo a
   where pr.produto_id = a.id and pr.empresa_id is null and pr.origem = 'estimativa'
  returning 1
)
insert into public.prod_preco (produto_id, empresa_id, preco, embalagem, data, origem)
select a.id, null, a.preco, a.embalagem, '2026-09-17', 'importacao' from alvo a;

with rec(nome, categoria, medida, porcao, rendimento, custo, estimada, itens) as (values
('Água saborizada (abacaxi ou limão siciliano, hortelã e morango)'::text,'Bebidas sem álcool'::text,'ml'::text,50::numeric,1000::numeric,2.5::numeric,true::boolean,array['f15001:900','7d5a50:50','7969b8:4','4362fc:10','a7e0a1:10']),
('Água saborizada (maçã, canela em pau e gengibre)','Bebidas sem álcool','ml',50,1000,2.5,true,array['f15001:880','d2e131:130','7db700:3','a57953:15']),
('Água saborizada (frutas vermelhas e hortelã)','Bebidas sem álcool','ml',50,1000,3.9,true,array['f15001:900','ee35df:70','7969b8:5']),
('Cerveja Heineken normal','Bebidas com álcool','ml',330,1000,22.7273,false,array['6e7fff:1000']),
('Cerveja Heineken zero','Bebidas com álcool','ml',330,1000,22.7273,false,array['c84a79:1000']),
('Espumante (brinde dos noivos)','Bebidas com álcool','ml',75,1000,37.3333,false,array['aeee97:1000']),
('Torradinhas integrais','Ilha gastronômica','g',10,1000,50,false,array['1bda00:1000']),
('Torradinhas 7 grãos','Ilha gastronômica','g',20,1000,50,false,array['cf465f:1000']),
('Pão italiano','Ilha gastronômica','g',20,1000,40,false,array['16a79d:1000']),
('Mini pão sírio','Ilha gastronômica','g',20,1000,41,false,array['d67f29:1000']),
('Provolone','Ilha gastronômica','g',10,1000,50,false,array['b43361:1000']),
('Queijo gouda','Ilha gastronômica','g',10,1000,130,false,array['ffeeb5:1000']),
('Lascas de parmesão com mel','Ilha gastronômica','g',10,1000,85,true,array['0538f9:900','616089:100']),
('Gorgonzola','Ilha gastronômica','g',10,1000,59,false,array['e81ba7:1000']),
('Queijo do reino','Ilha gastronômica','g',10,1000,83,false,array['ce0c52:1000']),
('Copa defumada','Ilha gastronômica','g',10,1000,80,false,array['aa3022:1000']),
('Blanquet de peru','Ilha gastronômica','g',10,1000,60,false,array['3e76ff:1000']),
('Salame','Ilha gastronômica','g',10,1000,120,false,array['28a2a6:1000']),
('Presunto parma','Ilha gastronômica','g',10,1000,220,false,array['96c39a:1000']),
('Focaccia de tomatinho e alecrim','Ilha gastronômica','g',20,1000,37,false,array['70cbad:1000']),
('Tuile com parmesão e lemon pepper','Ilha gastronômica','g',15,1000,22.96,true,array['f6dabf:250','4df446:150','2b2895:6','0538f9:80','b774e2:10']),
('Tuile com parmesão e páprica defumada','Ilha gastronômica','g',15,1000,22.87,true,array['f6dabf:250','4df446:150','2b2895:6','0538f9:80','458e2d:10']),
('Tuile com parmesão e ervas finas','Ilha gastronômica','g',15,1000,22.89,true,array['f6dabf:250','4df446:150','2b2895:6','0538f9:80','4ed105:10']),
('Quiche lorraine','Ilha gastronômica','g',15,1000,30.1,true,array['f6dabf:180','4df446:90','2b2895:5','3052df:250','ab449d:150','565836:150','0538f9:40','51657a:80']),
('Quiche de queijo com tomates','Ilha gastronômica','g',15,1000,26.18,true,array['f6dabf:180','4df446:90','2b2895:5','3052df:250','ab449d:150','51657a:150','0538f9:40','c8695d:150']),
('Baba ganush','Ilha gastronômica','g',15,1000,15.97,true,array['048910:900','9302bd:80','a7e0a1:30','75cacb:15','50a461:40']),
('Homus de beterraba','Ilha gastronômica','g',15,1000,18.44,true,array['2ff712:400','538833:300','9302bd:100','a7e0a1:30','50a461:60','75cacb:10']),
('Mix de castanhas e frutas secas (amendoim, castanha de caju, castanha-do-pará, nozes, uva-passa escura e damasco)','Ilha gastronômica','g',10,1000,88.88,false,array['8376e9:1000']),
('Guirlanda de queijo de cabra com crispy de parma e figos frescos','Ilha gastronômica','g',25,1000,69.86,true,array['55fbc0:350','5a1650:150','96c39a:50','87483d:150','616089:30']),
('Terrine de castanhas e tomate confit com tuile de gergelim','Ilha gastronômica','g',25,1000,59.84,true,array['5a1650:400','3102a7:150','11c613:100','ffe709:200','50a461:30','34ad32:30','f6dabf:30','4df446:30','55fbc0:80']),
('Verrine de salada grega e mousse de queijo e rúcula','Ilha gastronômica','g',25,1000,26.3,true,array['47ad84:200','c8695d:200','a41203:50','5a1650:300','b67c0b:150','8d3848:50','9dc27f:100','50a461:30','c49805:50','8f9166:10']),
('Salada marroquina com legumes','Ilha gastronômica','g',25,1000,11.49,true,array['d3032a:200','93645e:150','19fe1d:100','f76441:100','c49805:50','d21617:30','50a461:30','7969b8:5']),
('Catupiry cremoso servido com geleia de pimenta e manjericão fresco','Ilha gastronômica','g',16,1000,42.34,true,array['050532:850','677b36:40','3327bb:120','8f9166:15']),
('Brigadeiro de queijo de cabra com castanha e geleia de amora','Ilha gastronômica','g',12.5,1000,62.74,true,array['55fbc0:300','5a1650:200','252f95:200','3102a7:80','317b30:30','3327bb:50']),
('Morango fresco','Ilha gastronômica','g',6,1000,60,false,array['4362fc:1000']),
('Uva sem caroço escura','Ilha gastronômica','g',6,1000,18,false,array['0bd4e7:1000']),
('Uva sem caroço verde','Ilha gastronômica','g',6,1000,18,false,array['7a191e:1000']),
('Stick de abobrinha com ricota e pesto','Canapés','g',21,1000,25.06,true,array['93645e:500','9dc27f:350','8f9166:40','0538f9:50','50a461:60','3102a7:20','75cacb:5']),
('Espetinho caprese','Canapés','g',20,1000,67.02,true,array['bfd0fd:850','ffe709:200','8f9166:40','50a461:30','3808f6:20']),
('Espetinho de melão orange e parma','Canapés','g',17,1000,65.59,true,array['45f94c:600','96c39a:240','7969b8:5']),
('Mini bruscheta de tomatinho e manjericão','Canapés','g',20,1000,26.63,true,array['16a79d:400','ffe709:350','8f9166:20','50a461:40','75cacb:10']),
('Mini bruscheta de brie maçaricado e mel','Canapés','g',20,1000,48.91,true,array['16a79d:400','5878f0:400','616089:60']),
('Cestinha filo com creme de brie e geleia de damasco','Canapés','g',13,1000,54.02,true,array['fa1d06:250','5878f0:400','3052df:100','735f01:120','4df446:30']),
('Cestinha filo com pasta de queijo coalho e carne-seca','Canapés','g',13,1000,55.42,true,array['fa1d06:250','457204:300','d33907:350','5a1650:50','c49805:60','4df446:30']),
('Cestinha filo com pasta de gravlax e creme de abacate','Canapés','g',13,1000,53.26,true,array['fa1d06:250','b9f79c:300','b8c955:200','5a1650:150','a7e0a1:20','3327bb:20']),
('Mini éclair com creme de alho-poró e tuile de gergelim','Canapés','g',18,1000,32.83,true,array['f6dabf:150','4df446:120','2b2895:6','ab449d:150','1c26b5:250','3052df:200','0538f9:40','34ad32:20','5a1650:100']),
('Mil folhas de brie com mel','Canapés','g',20,1000,50.77,true,array['0fb9c3:400','5878f0:450','616089:80','11c613:30']),
('Macaron de beterraba com creme de gorgonzola e crispy de parma','Canapés','g',16.5,1000,33.23,true,array['706c3d:120','f6e260:200','2b2895:4','3327bb:250','538833:50','e81ba7:150','5a1650:100','96c39a:15']),
('Dadinho de tapioca com melaço','Canapés','g',15,1000,26.02,true,array['9fa7f3:300','457204:300','ab449d:500','766528:80']),
('Croqueta de espinafre com molho cítrico','Canapés','g',15,1000,22.81,true,array['4fe154:350','ab449d:300','f6dabf:120','4df446:60','0538f9:40','0032d6:100','2b2895:3','0cb81f:100','a6c9b3:100','a7e0a1:30']),
('Croqueta de cebola caramelizada com molho de laranja e açafrão','Canapés','g',15,1000,21.43,true,array['c49805:500','4df446:60','ab449d:300','f6dabf:120','0538f9:40','0032d6:100','2b2895:3','0cb81f:100','a6c9b3:150','5a0b21:3','3327bb:50','51657a:80']),
('Croquete de bacalhau servido com creme azedo','Canapés','g',15,1000,32.61,true,array['4f1989:250','705b8a:350','c49805:50','4acee0:10','2b2895:2','0cb81f:100','3052df:100','a7e0a1:20','50a461:20']),
('Coxinha de frango com catupiry servida com molho barbecue','Canapés','g',15,1000,22.65,true,array['310b7b:300','c4f4d8:150','f6dabf:200','ab449d:300','4df446:40','0032d6:100','2b2895:2','0cb81f:100','c49805:50','3d1621:60','616089:20','3327bb:20']),
('Croqueta de abóbora e carne-seca','Canapés','g',15,1000,23.07,true,array['6c39f1:350','d33907:200','f6dabf:100','0032d6:100','2b2895:2','0cb81f:100','c49805:50','4df446:30','457204:50']),
('Croqueta de parma','Canapés','g',15,1000,25.64,true,array['96c39a:70','ab449d:400','f6dabf:130','4df446:60','0032d6:100','2b2895:2','0cb81f:100']),
('Croqueta de camarão com molho de limão siciliano','Canapés','g',15,1000,27.94,true,array['bb796b:200','ab449d:350','f6dabf:120','4df446:50','0032d6:100','2b2895:2','0cb81f:100','a7e0a1:40','c49805:40']),
('Mini quibe com molho de iogurte com hortelã','Canapés','g',15,1000,36.36,true,array['23aa4f:700','a45e57:200','c49805:80','7969b8:20','0cb81f:100','b67c0b:200','a7e0a1:10']),
('Arancini de limão siciliano','Canapés','g',20,1000,37.44,true,array['4cd56d:250','0538f9:100','bfd0fd:150','4df446:50','da6929:50','a7e0a1:40','0032d6:100','2b2895:2','0cb81f:100','c49805:40']),
('Arancini de parmesão','Canapés','g',20,1000,32.75,true,array['4cd56d:250','0538f9:150','51657a:150','4df446:50','da6929:50','0032d6:100','2b2895:2','0cb81f:100','c49805:40']),
('Mini batata com creme de queijo e farofa com bacon','Canapés','g',30,1000,22.38,true,array['705b8a:600','5a1650:150','565836:120','ee05e3:60','4df446:30','0538f9:40','76dd76:10']),
('Mini batata com bacalhau e azeitona preta','Canapés','g',30,1000,22.7,true,array['705b8a:600','4f1989:150','a41203:40','50a461:40','c49805:50','4acee0:5']),
('Mini quiche de alho-poró','Canapés','g',40,1000,25.54,true,array['f6dabf:220','4df446:110','2b2895:5','3052df:250','ab449d:100','1c26b5:200','0538f9:40']),
('Mini quiche lorraine','Canapés','g',40,1000,26.37,true,array['f6dabf:220','4df446:110','2b2895:5','3052df:250','ab449d:100','565836:150','0538f9:30']),
('Mini quiche de cogumelos','Canapés','g',40,1000,26.96,true,array['f6dabf:220','4df446:110','2b2895:5','3052df:250','ab449d:100','18770f:200','0538f9:30']),
('Mini esfiha de carne assada','Canapés','g',20,1000,25.54,true,array['f6dabf:350','fbc7da:10','0cb81f:50','ab449d:100','13e828:350','c49805:80','c8695d:100','a7e0a1:10']),
('Mini esfiha de calabresa','Canapés','g',20,1000,19.64,true,array['f6dabf:350','fbc7da:10','0cb81f:50','ab449d:100','2cca6e:300','c49805:80','51657a:100','c8695d:60']),
('Folhado de gorgonzola e bacon','Canapés','g',20,1000,47.9,true,array['0fb9c3:350','e81ba7:400','565836:200','3052df:50','2b2895:1']),
('Verrine com tartar de salmão e creme de abacate','Finger food','g',28,1000,42.33,true,array['b9f79c:350','b8c955:350','a7e0a1:30','76dd76:10','50a461:20','5a1650:50']),
('Verrine de ceviche de salmão','Finger food','g',28,1000,42.33,true,array['b9f79c:400','c49805:80','bdd601:100','677b36:10','76dd76:10','89e232:100']),
('Verrine de ceviche de peixe branco com leite de coco','Finger food','g',28,1000,42.33,true,array['db0ad9:550','34fd4f:200','bdd601:100','c49805:80','677b36:10','89e232:100','76dd76:10']),
('Camarão empanado no copo com maionese de cebolinha','Finger food','g',80,1000,42.33,true,array['bb796b:400','f6dabf:60','0032d6:100','2b2895:2','0cb81f:120','5076d3:150','76dd76:15']),
('Escondidinho de carne de sol','Finger food','g',80,1000,23.27,true,array['11f24f:250','84ad1d:500','4df446:40','ab449d:100','c49805:50','457204:50']),
('Dadinho de tapioca com melaço de cana, nata e crispy de carne de sol','Finger food','g',80,1000,22,true,array['9fa7f3:250','457204:250','ab449d:400','766528:60','adb887:50','11f24f:50']),
('Tapioca suflada com ragu de costela','Finger food','g',80,1000,21.71,true,array['9fa7f3:200','ab449d:200','0b4ec2:300','c49805:80','3d1621:100','916025:50']),
('Bacalhau à Gomes de Sá','Finger food','g',80,1000,41.15,true,array['4f1989:350','705b8a:400','c49805:100','50a461:80','2b2895:3','a41203:30','4acee0:10']),
('Coxinha de camarão ao molho de cebolinha','Finger food','g',80,1000,null,true,array['bb796b:250','f6dabf:150','ab449d:300','4df446:40','0032d6:100','2b2895:2','0cb81f:100','76dd76:15','5a1650:50']),
('Camarão da moquém','Finger food','g',80,1000,45.98,true,array['bb796b:400','34fd4f:200','9026b1:30','c8695d:150','19fe1d:100','c49805:100','b7ec3d:100','76dd76:10']),
('Tirinhas de frango crocantes empanadas em panko','Finger food','g',80,1000,36.98,true,array['310b7b:750','0032d6:150','f6dabf:80','2b2895:3','0cb81f:150','5076d3:100','5ccac4:30']),
('Mini penne ao molho de tomate pelado com calabresa e azeitonas pretas','Finger food','g',80,1000,19.5,true,array['3e0eb3:250','571b9e:300','2cca6e:120','a41203:40','c49805:50','50a461:30','0538f9:20']),
('Batata gratin com farofa picante com bacon','Finger food','g',80,1000,34.04,true,array['705b8a:600','3052df:250','0538f9:100','51657a:80','565836:100','ee05e3:40','677b36:5','4df446:30']),
('Escondidinho de carne-seca, purê de batata, catupiry e farofa crocante','Finger food','g',80,1000,32.2,true,array['d33907:300','705b8a:450','050532:150','4df446:40','ab449d:80','ee05e3:40','c49805:50']),
('Camarão crocante com mango chutney','Finger food','g',80,1000,73.87,true,array['bb796b:750','0032d6:100','f6dabf:50','2b2895:2','0cb81f:150','89e232:200','3327bb:50','3808f6:20','a57953:10']),
('Polenta italiana cremosa com fonduta de gorgonzola e castanha de caju','Finger food','g',80,1000,21.02,true,array['e07379:150','ab449d:300','4df446:40','e81ba7:150','3052df:150','3102a7:30','0538f9:20']),
('Polenta com ragu de cogumelos','Finger food','g',80,1000,19.81,true,array['e07379:150','ab449d:300','4df446:40','18770f:200','d91ac1:80','c49805:50','da6929:30','0538f9:20']),
('Mini risoto de aspargos e brie com tirinhas de mignon, molho rôti e farofinha crocante','Finger food','g',80,1000,38.7,true,array['4cd56d:200','e2f43d:100','5878f0:80','ad7b58:150','6abefa:50','4df446:40','0538f9:30','da6929:50','c49805:40','0032d6:20']),
('Mini risoto de abobrinha com camarãozinho e tomate sweet grape','Finger food','g',80,1000,24.9,true,array['4cd56d:200','93645e:150','bb796b:100','ffe709:80','4df446:40','0538f9:40','da6929:50','c49805:40']),
('Mini risoto caprese finalizado com manjericão fresco','Finger food','g',80,1000,29.49,true,array['4cd56d:200','ffe709:150','bfd0fd:150','8f9166:15','4df446:40','0538f9:50','da6929:50','c49805:40']),
('Mini risoto caprese finalizado com manjericão fresco e tirinhas de frango','Finger food','g',80,1000,29.78,true,array['4cd56d:200','ffe709:150','bfd0fd:140','310b7b:100','8f9166:15','4df446:40','0538f9:50','da6929:50','c49805:40']),
('Mini risoto de beterraba com parmesão e postinhas de salmão ao molho de maracujá','Finger food','g',80,1000,56.34,true,array['4cd56d:200','538833:150','0538f9:50','b9f79c:380','1fb4ef:80','3327bb:30','4df446:50','da6929:50','3052df:50','c49805:40']),
('Sorrentini de mussarela com molho de tomate concassé e fonduta de parmesão com amêndoas laminadas torradas','Finger food','g',80,1000,36.14,true,array['3e6fdd:380','c8695d:250','3052df:150','0538f9:60','3bfa16:20','8f9166:5','50a461:20']),
('Camarão com champagne e gengibre com arroz de amêndoas','Finger food','g',80,1000,50.31,true,array['bb796b:350','aeee97:100','a57953:15','3052df:150','b7ec3d:200','3bfa16:50','4df446:40','c49805:40']),
('Curry de legumes com arroz de coco','Finger food','g',80,1000,19.5,true,array['b7ec3d:200','34fd4f:300','8010e5:10','6c39f1:150','93645e:100','f76441:100','19fe1d:80','3652fb:100','2ff712:50','c49805:50','bf864d:20','0cb81f:20']),
('Arroz de amêndoas com almôndega de lentilha e aveia ao molho sugo e legumes salteados','Finger food','g',80,1000,14.1,true,array['b7ec3d:200','3bfa16:40','25a02f:150','13bcae:50','3d1621:200','93645e:100','f76441:100','c49805:50','50a461:30']),
('Doce fino de nozes','Doces finos','un',1,1,1.14,false,array['773f84:1']),
('Doce fino de amêndoas','Doces finos','un',1,1,1.8,false,array['8b1fc2:1']),
('Doce fino de pistache','Doces finos','un',1,1,1.86,false,array['ba66f2:1']),
('Doce fino de ganache','Doces finos','un',1,1,1.15,false,array['ba5de7:1']),
('Doce fino de damasco','Doces finos','un',1,1,1.81,false,array['c1cce9:1']),
('Brigadeiro gourmet','Doces finos','un',1,1,0.8,false,array['6b8bc9:1']),
('Doce fino de morango','Doces finos','un',1,1,0.77,false,array['099c29:1']),
('Bombom de physalis','Doces finos','un',1,1,1.71,false,array['6d23dd:1']),
('Bolo maravilha de abacaxi com coco','Bolos','g',100,1000,15.44,true,array['f6dabf:150','3327bb:200','2b2895:5','7d5a50:300','bf864d:50','252f95:150','ab449d:150']),
('Bolo de creme holandês com pêssego','Bolos','g',100,1000,17.88,true,array['f6dabf:150','3327bb:150','2b2895:5','ab449d:300','3052df:150','4df446:30','e8237c:200','71e03b:5']),
('Bolo de creme holandês com damasco','Bolos','g',100,1000,18.52,true,array['f6dabf:150','3327bb:150','2b2895:5','ab449d:300','3052df:150','4df446:30','a825a1:80','71e03b:5']),
('Bolo de doce de leite com pêssego','Bolos','g',100,1000,26.21,true,array['f6dabf:150','3327bb:150','2b2895:5','cea140:350','3052df:150','e8237c:200','ab449d:100']),
('Bolo de doce de leite com nozes','Bolos','g',100,1000,29.61,true,array['f6dabf:150','3327bb:150','2b2895:5','cea140:350','3052df:150','11c613:120','ab449d:100']),
('Bolo trufado branco','Bolos','g',100,1000,45.67,true,array['f6dabf:150','3327bb:150','2b2895:5','fe6e29:450','3052df:300','4df446:50','ab449d:100']),
('Bolo trufado ao leite','Bolos','g',100,1000,37.35,true,array['f6dabf:150','3327bb:150','2b2895:5','679fe5:350','3052df:300','4df446:50','90f95b:30']),
('Bolo de mousse de chocolate','Bolos','g',100,1000,48.12,true,array['3f1701:400','3052df:400','2b2895:6','3327bb:150','f6dabf:100','4df446:60','90f95b:30']),
('Bolo sonho de valsa','Bolos','g',100,1000,27.64,true,array['f6dabf:150','3327bb:150','2b2895:5','81cf77:120','679fe5:100','3052df:200','252f95:150']),
('Bolo floresta negra','Bolos','g',100,1000,30.41,true,array['f6dabf:150','3327bb:150','2b2895:5','90f95b:40','5f50b8:150','3052df:300','3f1701:80','dc3c26:20']),
('Bolo floresta branca','Bolos','g',100,1000,34.25,true,array['f6dabf:150','3327bb:150','2b2895:5','5f50b8:150','3052df:300','fe6e29:150']),
('Bolo de chocolate ao rum','Bolos','g',100,1000,31.62,true,array['f6dabf:150','3327bb:150','2b2895:5','90f95b:40','3f1701:200','3052df:250','dc3c26:50','4df446:40']),
('Sorvete de baunilha (acompanha o bolo)','Bolos','g',60,1000,20,false,array['dcc0b7:1000']),
('Petit fours','Mesa de café','g',5,1000,30,false,array['f770ff:1000']),
('Balas','Mesa de café','g',5,1000,18,false,array['3b1c0c:1000']),
('Baguete','Frios e pães','g',15,1000,33,false,array['80f877:1000']),
('Focaccia de alecrim e sal grosso','Frios e pães','g',10,1000,42,false,array['16151a:1000']),
('Focaccia de tomate cereja com parmesão','Frios e pães','g',10,1000,45,false,array['5f2dac:1000']),
('Tortano de calabresa','Frios e pães','g',15,1000,92,false,array['378d0f:1000']),
('Tuile de massa de pastel e parmesão','Frios e pães','g',6,1000,22.49,true,array['e68ec8:600','0538f9:100','0cb81f:100','4df446:30']),
('Guirlanda de queijo de cabra com figo, pistache e ervas','Frios e pães','g',20,1000,63.4,true,array['55fbc0:350','5a1650:200','87483d:150','f63dda:30','4ed105:5','616089:20']),
('Guirlanda de queijo de cabra com presunto cru','Frios e pães','g',20,1000,80.15,true,array['55fbc0:400','5a1650:150','96c39a:100','8d3848:30','616089:20']),
('Terrine de castanhas com geleia de caju e tuile de gergelim','Frios e pães','g',10,1000,49.79,true,array['5a1650:400','3102a7:150','11c613:50','63607a:150','3327bb:100','34ad32:30','f6dabf:30','4df446:30','55fbc0:50']),
('Estação de catupiry','Frios e pães','g',5,1000,42,false,array['050532:1000']),
('Geleia de pimenta (acompanha o catupiry)','Frios e pães','g',10,1000,52.96,false,array['e4fc21:1000']),
('Alho frito e tomate confit (acompanha o catupiry)','Frios e pães','g',10,1000,50.4,true,array['75cacb:300','ffe709:500','50a461:400','03057b:10']),
('Geleia de damasco com lâminas de amêndoas (acompanha o catupiry)','Frios e pães','g',10,1000,55.05,true,array['735f01:900','3bfa16:100']),
('Macaron de beterraba com gorgonzola e crispy de jamón','Sanduíches','g',24.75,1000,56.04,true,array['706c3d:120','f6e260:200','2b2895:4','3327bb:250','538833:50','e81ba7:200','5a1650:100','96c39a:60']),
('Mini australiano com peito de peru, queijo branco e pastinha de capim santo','Sanduíches','g',36.4,1000,40.58,true,array['c64350:450','3e76ff:200','638103:200','5a1650:100','dedfdf:10']),
('Toast caprese (tomate cereja, pastinha de mussarela de búfala e pesto de manjericão)','Sanduíches','g',18,1000,43.43,true,array['396055:400','ffe709:200','bfd0fd:350','8f9166:30','50a461:40','0538f9:20']),
('Toast com homus de beterraba, crocante de sementes de girassol e abóbora e rúcula selvagem','Sanduíches','g',10.8,1000,26.21,true,array['396055:400','2ff712:150','538833:150','9302bd:60','83c68e:50','8d3848:50','50a461:40','a7e0a1:20']),
('Toast de abacate (temperado com limão siciliano, sal e pimenta-do-reino) com brotinhos','Sanduíches','g',10.8,1000,25.29,true,array['396055:400','b8c955:450','a7e0a1:30','c0e8dc:40','50a461:30']),
('Toast de abacate com salmão gravlax (temperado com limão siciliano, sal e pimenta-do-reino) com brotinhos','Sanduíches','g',18,1000,60.84,true,array['396055:350','b8c955:300','b9f79c:400','a7e0a1:30','c0e8dc:30','3327bb:20']),
('Tramezzino amarelo com creme de salmão gravlax','Sanduíches','g',20,1000,52.32,true,array['396055:450','b9f79c:300','5a1650:200','76dd76:10','a7e0a1:20']),
('Tramezzino verde com brie e damasco','Sanduíches','g',24,1000,43.98,true,array['396055:450','5878f0:300','a825a1:100','5a1650:100','4fe154:30']),
('Tramezzino vermelho com creme de alho-poró','Sanduíches','g',24,1000,41.34,true,array['396055:450','1c26b5:250','5a1650:250','0538f9:80','538833:30','3052df:100','4df446:20']),
('Pão de batata com requeijão (Lucena)','Salgados quentes','un',1,1,1.1,false,array['63e1fa:1']),
('Quiche lorraine inteira (artesanal R3)','Salgados quentes','un',null,1,27.75,true,array['f6dabf:250','4df446:125','2b2895:6','3052df:250','ab449d:150','565836:200','0538f9:40']),
('Quiche de alho-poró inteira','Salgados quentes','un',null,1,30.65,true,array['f6dabf:250','4df446:125','2b2895:6','3052df:300','ab449d:150','1c26b5:300','0538f9:50']),
('Mini pastel assado de carne','Salgados quentes','un',1.5,1,1.25,false,array['fa47db:1']),
('Croissant de queijo','Salgados quentes','un',1.5,1,1.25,false,array['ab73a6:1']),
('Chia pudding amarelo com iogurte, manga, coulis de manga e manga em cubos','Saudável e verrines','g',22.8,1000,16.59,true,array['070bae:80','34fd4f:150','b67c0b:400','89e232:350','3327bb:30','616089:20']),
('Chia pudding de matchá com iogurte, coulis de morango, morango e framboesa','Saudável e verrines','g',30.4,1000,47.51,true,array['070bae:80','005964:10','34fd4f:150','b67c0b:350','4362fc:250','69fcab:50','616089:20']),
('Chia pudding de mirtilo ou açaí com iogurte, coulis de morango e mirtilo fresco','Saudável e verrines','g',30.4,1000,37.45,true,array['070bae:80','29c8d2:15','34fd4f:150','b67c0b:350','4362fc:200','7856cd:80','616089:20']),
('Iogurte com hortelã, mel e gengibre','Saudável e verrines','g',10,1000,13.96,true,array['b67c0b:900','616089:60','7969b8:10','a57953:10']),
('Granola','Saudável e verrines','g',3,1000,40,false,array['16c962:1000']),
('Salada de frutas com espuma de manga','Saudável e verrines','g',32,1000,23.08,true,array['89e232:300','4362fc:150','eb914e:150','d2e131:150','7a191e:100','a6c9b3:100','3052df:50','3327bb:30']),
('Tapioca cremosa com manga e fitas de coco','Saudável e verrines','g',40.8,1000,16.65,true,array['9fa7f3:150','ab449d:400','34fd4f:200','252f95:150','89e232:200','bf864d:40','3327bb:30']),
('Amora','Toppings','g',5,1000,230,false,array['317b30:1000']),
('Framboesa','Toppings','g',5,1000,230,false,array['69fcab:1000']),
('Mirtilo','Toppings','g',5,1000,115,false,array['7856cd:1000']),
('Morangos','Toppings','g',10,1000,58,false,array['4362fc:1000']),
('Doce de leite (referência: Moça cozido)','Toppings','g',3,1000,20.25,false,array['cea140:1000']),
('Mel','Toppings','g',3,1000,46,false,array['616089:1000']),
('Goiabada cremosa (Ralston)','Toppings','g',3,1000,19,false,array['d9d863:1000']),
('Geleia de frutas vermelhas','Toppings','g',2,1000,50,false,array['75b55a:1000']),
('Geleia de damasco','Toppings','g',2,1000,50,false,array['735f01:1000']),
('Nutella','Toppings','g',3,1000,66,false,array['671b8d:1000']),
('Maple','Toppings','g',2,1000,392,false,array['3b287e:1000']),
('Waffle','Bolos e doces','g',20,1000,11.76,true,array['f6dabf:300','ab449d:400','2b2895:4','4df446:80','3327bb:50','f55376:15']),
('Pancakes','Bolos e doces','g',15,1000,11.76,true,array['f6dabf:300','ab449d:400','2b2895:4','4df446:60','3327bb:50','f55376:15']),
('Madeleine de chocolate','Bolos e doces','g',8,1000,25.59,true,array['f6dabf:200','3327bb:200','2b2895:6','4df446:200','90f95b:30','3f1701:100','f55376:8']),
('Madeleine de baunilha','Bolos e doces','g',8,1000,23.37,true,array['f6dabf:250','3327bb:220','2b2895:6','4df446:220','71e03b:5','f55376:8','a7e0a1:10']),
('Torta doce com creme de baunilha e morangos (22 cm)','Bolos e doces','g',7.5,1000,40.49,true,array['f6dabf:200','4df446:100','3327bb:150','2b2895:4','ab449d:300','3052df:100','71e03b:5','4362fc:300']),
('Torta doce com creme de baunilha e amoras (22 cm)','Bolos e doces','g',7.5,1000,79.1,true,array['f6dabf:200','4df446:100','3327bb:150','2b2895:4','ab449d:300','3052df:100','71e03b:5','317b30:250']),
('Torta doce com creme de baunilha e framboesa (22 cm)','Bolos e doces','g',7.5,1000,78.95,true,array['f6dabf:200','4df446:100','3327bb:150','2b2895:4','ab449d:300','3052df:100','71e03b:5','69fcab:250']),
('Torta doce com creme de baunilha e abacaxi com especiarias (22 cm)','Bolos e doces','g',7.5,1000,19.93,true,array['f6dabf:200','4df446:100','3327bb:150','2b2895:4','ab449d:300','3052df:100','71e03b:5','7d5a50:300','7db700:3']),
('Torta doce com creme de baunilha e manga com maracujá (22 cm)','Bolos e doces','g',7.5,1000,18.3,true,array['f6dabf:200','4df446:100','3327bb:150','2b2895:4','ab449d:300','3052df:100','71e03b:5','89e232:250','1fb4ef:60']),
('Bolo de cenoura grande decorado','Bolos e doces','un',null,1,25.49,true,array['f76441:300','2b2895:4','0cb81f:200','3327bb:300','f6dabf:300','f55376:15','3f1701:200','3052df:100','4df446:20']),
('Mini bolo de cenoura com ganache e nibs de cacau','Bolos e doces','g',25,1000,37.74,true,array['f76441:250','2b2895:5','0cb81f:180','3327bb:250','f6dabf:250','f55376:12','3f1701:250','3052df:150','2e68df:20']),
('Mini pancake com Nutella e mirtilo','Bolos e doces','g',42,1000,36,true,array['f6dabf:250','ab449d:350','2b2895:4','4df446:50','3327bb:40','f55376:12','671b8d:150','7856cd:100']),
('Madeleine de limão siciliano com ganache de limão siciliano','Bolos e doces','g',32,1000,45.43,true,array['f6dabf:200','3327bb:200','2b2895:6','4df446:200','a7e0a1:60','fe6e29:250','3052df:100','f55376:8'])
),
novas as (
  insert into public.prod_receita (empresa_id, nome, categoria, medida, porcao, rendimento, custo_medio, custo_em, ficha_estimada)
  select null, r.nome, r.categoria, r.medida, r.porcao, r.rendimento, r.custo,
         case when r.custo is null then null else '2026-09-17'::date end, r.estimada
    from rec r
   where not exists (
     select 1 from public.prod_receita x
      where x.empresa_id is null
        and private.prod_chave_cidade(x.nome) = private.prod_chave_cidade(r.nome))
  returning id, nome
)
insert into public.prod_receita_item (receita_id, produto_id, quantidade, ordem)
select n.id, p.id, split_part(it.v, ':', 2)::numeric, it.ord::integer
  from novas n
  join rec r on r.nome = n.nome
 cross join lateral unnest(r.itens) with ordinality as it(v, ord)
  join public.prod_produto p on p.empresa_id is null and left(md5(p.nome), 6) = split_part(it.v, ':', 1);

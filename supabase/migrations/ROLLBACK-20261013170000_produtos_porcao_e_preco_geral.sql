-- Desfaz 20261013170000_produtos_porcao_e_preco_geral.sql: sai a coluna da
-- porção e o preço volta a exigir cidade e estado.
--
-- Antes de rodar, volte o site para a versão anterior: o site novo grava a
-- porção e, com o banco desfeito, salvar um produto dá erro de coluna.
--
-- APAGA DADO: a porção de todos os produtos e todo preço sem região, que é o
-- preço médio da Regra 3 carregado pela base (20261013171000). Para guardar:
-- select * from public.prod_preco where uf is null;
set local lock_timeout = '5s';

delete from public.prod_preco where cidade is null or uf is null;

alter table public.prod_preco drop constraint if exists prod_preco_regiao_check;
alter table public.prod_preco alter column cidade set not null;
alter table public.prod_preco alter column uf set not null;
alter table public.prod_preco add constraint prod_preco_cidade_check check (btrim(cidade) <> '');
alter table public.prod_preco add constraint prod_preco_uf_check check (uf ~ '^[A-Z]{2}$');

alter table public.prod_produto drop constraint if exists prod_produto_porcao_check;
alter table public.prod_produto drop column if exists porcao;

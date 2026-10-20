-- Desfaz 20261013150000_produtos_e_precos.sql: saem as três tabelas do módulo
-- (prod_produto, prod_preco, prod_config), as funções dele e a funcionalidade
-- `produtos` da lista das que abrem tela.
--
-- Antes de rodar, volte o site para a versão sem o grupo "Produtos e preços"
-- no menu. Com o banco desfeito e o site novo no ar, a tela abre com "Não foi
-- possível abrir os produtos" no lugar da lista.
--
-- APAGA DADO: todo produto cadastrado e todo preço registrado. Se já houver
-- cadastro de verdade, exporte antes:
-- select * from public.prod_produto;  select * from public.prod_preco;
set local lock_timeout = '5s';

drop function if exists public.prod_referencias(text, text);

drop table if exists public.prod_config;
drop table if exists public.prod_preco;
drop table if exists public.prod_produto;

drop function if exists public.minha_empresa_produtos();
drop function if exists private.empresa_produtos();
drop function if exists private.prod_chave_cidade(text);

-- Quem tinha a funcionalidade no grupo deixa de ter: a chave não corresponde
-- mais a tela nenhuma.
update calendario.access_groups
   set features = array_remove(features, 'produtos')
 where 'produtos' = any (features);

-- A lista de telas volta a ser a de 20260930200000_central_conversas_espelho.sql.
create or replace function calendario.funcionalidades_com_tela()
returns text[]
language sql
immutable
set search_path to 'calendario', 'public'
as $$
  select array['eventos', 'proximas_acoes', 'operacoes', 'operacoes_acoes', 'crm',
               'financeiro', 'solucoes', 'meus_dados', 'equipe', 'conversas']::text[];
$$;

revoke all on function calendario.funcionalidades_com_tela() from public, anon, authenticated, service_role;

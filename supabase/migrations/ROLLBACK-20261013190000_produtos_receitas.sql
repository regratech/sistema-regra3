-- Desfaz 20261013190000_produtos_receitas.sql: as receitas voltam para
-- Produtos (com a porção e o custo médio como preço geral) e a tabela de
-- receitas sai.
--
-- Antes de rodar, volte o site para a versão sem a aba Receitas. Com o banco
-- desfeito e o site novo no ar, a aba Receitas abre com erro e salvar um
-- produto continua funcionando.
--
-- Receita de BUFFET (empresa_id preenchido) volta como produto do buffet, mas
-- sem preço: o preço do buffet exige cidade e estado, que a receita não tem.
-- Para guardar o custo delas antes:
-- select id, nome, custo_medio, custo_em from public.prod_receita where empresa_id is not null;
set local lock_timeout = '5s';

alter table public.prod_produto add column if not exists porcao numeric;
alter table public.prod_produto drop constraint if exists prod_produto_porcao_check;
alter table public.prod_produto add constraint prod_produto_porcao_check check (porcao is null or porcao > 0);

insert into public.prod_produto (
  id, empresa_id, nome, categoria, medida, porcao, fator_correcao, embalagem, observacoes, ativo, criado_em
)
select id, empresa_id, nome, categoria, medida, porcao, fator_correcao, embalagem, observacoes, ativo, criado_em
  from public.prod_receita
on conflict (id) do nothing;

insert into public.prod_preco (produto_id, empresa_id, preco, embalagem, data, origem)
select id, null, custo_medio, embalagem, coalesce(custo_em, current_date), 'importacao'
  from public.prod_receita
 where empresa_id is null and custo_medio is not null;

drop table if exists public.prod_receita;

-- Produtos: a porção por pessoa e o preço geral da Regra 3.
--
-- O dono pediu (13/10/2026) para carregar "os produtos que já temos": os itens
-- das bases de cardápio da Regra 3 (Almoço / Jantar e Ilha de Sobremesas). Eles
-- são PRATOS e itens prontos de cardápio, não só mercadoria de mercado, e a
-- planilha traz duas coisas que a tabela de 20261013150000 não guardava:
--
-- 1. O "peso unitário" por convidado (60 g de sobremesa, 120 g de filé). É
--    dele que sai a quantidade: convidados x porção x fator de correção. Vira
--    a coluna `porcao`, na medida do produto, e fica opcional: mercadoria crua
--    não tem porção.
--
-- 2. O "preço unitário (média)", que é a média da Regra 3 e não tem cidade nem
--    estado. A região do preço passa a ser opcional SÓ para o preço da Regra 3
--    (empresa_id nulo): ele entra na referência geral e fica de fora da cidade
--    e do estado. O preço do buffet continua exigindo cidade e estado.
--
-- `prod_referencias` não muda: preço sem estado não casa com estado nenhum e a
-- cidade vazia já é ignorada, então ele só conta no geral.
set local lock_timeout = '5s';

do $pre$
begin
  if to_regclass('public.prod_preco') is null then
    raise exception 'Aplique antes: 20261013150000_produtos_e_precos';
  end if;
end
$pre$;

alter table public.prod_produto add column if not exists porcao numeric;
alter table public.prod_produto drop constraint if exists prod_produto_porcao_check;
alter table public.prod_produto add constraint prod_produto_porcao_check check (porcao is null or porcao > 0);

comment on column public.prod_produto.porcao is
  'Quanto vai por convidado, na medida do produto (60 = 60 g). Vazio para mercadoria sem porção.';

alter table public.prod_preco alter column cidade drop not null;
alter table public.prod_preco alter column uf drop not null;
alter table public.prod_preco drop constraint if exists prod_preco_cidade_check;
alter table public.prod_preco drop constraint if exists prod_preco_uf_check;
alter table public.prod_preco drop constraint if exists prod_preco_regiao_check;
alter table public.prod_preco add constraint prod_preco_regiao_check check (
  (cidade is null and uf is null and empresa_id is null)
  or (cidade is not null and btrim(cidade) <> '' and uf is not null and uf ~ '^[A-Z]{2}$')
);

-- Conferência (rodar à mão):
-- select count(*) filter (where porcao is not null) from public.prod_produto;
-- select count(*) from public.prod_preco where uf is null and empresa_id is not null;  -- sempre 0

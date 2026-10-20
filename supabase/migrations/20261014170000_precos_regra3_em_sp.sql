-- Preços da Regra 3 com estado e os de hoje valendo como SP (14/10/2026).
--
-- Pedido da dona: a tabela de produtos ganha a coluna Região, e os preços que
-- a Regra 3 já usa (os da planilha do método e as estimativas) passam a contar
-- como preço de SP, que é de onde eles vieram.
--
-- Até aqui o preço da Regra 3 só podia ser geral (sem cidade e sem estado) ou
-- ter cidade e estado juntos. Esta migração deixa a Regra 3 registrar preço só
-- com o estado, e marca como SP os preços dela que estão sem região.
--
-- Efeito na mediana (public.prod_referencias): o buffet de SP passa a ver esses
-- preços como "do estado"; o buffet de outro estado continua vendo o mesmo
-- valor como "geral", porque a mediana geral junta todas as regiões. Ninguém
-- fica sem preço.
--
-- ATENÇÃO à ordem: preço da Regra 3 gravado sem região DEPOIS desta migração
-- (por exemplo a 20261014200000_base_do_gerador, se ela for aplicada depois)
-- continua geral. Para marcar também esses como SP, rode de novo a parte 2.
set local lock_timeout = '5s';

-- ── 1. A regra da região ──
-- Preço do buffet: cidade e estado, sempre. Preço da Regra 3: geral, só o
-- estado, ou cidade e estado.
alter table public.prod_preco drop constraint if exists prod_preco_regiao_check;
alter table public.prod_preco add constraint prod_preco_regiao_check check (
  (cidade is null and uf is null and empresa_id is null)
  or (cidade is null and empresa_id is null and uf ~ '^[A-Z]{2}$')
  or (cidade is not null and btrim(cidade) <> '' and uf is not null and uf ~ '^[A-Z]{2}$')
);

-- ── 2. Os preços em uso viram SP ──
update public.prod_preco
   set uf = 'SP'
 where empresa_id is null
   and cidade is null
   and uf is null;

-- Conferência (rodar à mão):
-- select coalesce(uf, '(geral)'), count(*) from public.prod_preco where empresa_id is null group by 1;

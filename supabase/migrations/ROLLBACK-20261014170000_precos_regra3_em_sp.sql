-- Desfaz 20261014170000_precos_regra3_em_sp.sql: os preços da Regra 3 que
-- estão só com o estado voltam a ser gerais (sem região) e a regra da região
-- volta a ser a de 13/10/2026.
--
-- Atenção: volta para geral TODO preço da Regra 3 só com estado, inclusive um
-- que alguém tenha registrado assim depois desta migração.
set local lock_timeout = '5s';

update public.prod_preco
   set uf = null
 where empresa_id is null
   and cidade is null
   and uf is not null;

alter table public.prod_preco drop constraint if exists prod_preco_regiao_check;
alter table public.prod_preco add constraint prod_preco_regiao_check check (
  (cidade is null and uf is null and empresa_id is null)
  or (cidade is not null and btrim(cidade) <> '' and uf is not null and uf ~ '^[A-Z]{2}$')
);

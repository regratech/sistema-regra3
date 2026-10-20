-- Desfaz 20261014240000_codigos_unicos.sql: saem os códigos do cliente, do
-- negócio e do orçamento. Os números se perdem (os de hoje não voltam iguais
-- se a migração for aplicada de novo depois de apagar algum registro).
set local lock_timeout = '5s';

drop trigger if exists aa_codigo on public.dim_cliente;
drop trigger if exists aa_codigo on public.fato_lead;
drop trigger if exists aa_codigo on public.prec_orcamento;
drop index if exists public.ux_dim_cliente_codigo;
drop index if exists public.ux_fato_lead_codigo;
drop index if exists public.ux_prec_orcamento_codigo;
alter table public.dim_cliente drop column if exists codigo;
alter table public.fato_lead drop column if exists codigo;
alter table public.prec_orcamento drop column if exists codigo;
drop function if exists private.codigo_sequencial();

notify pgrst, 'reload schema';

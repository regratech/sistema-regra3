-- ════════════════════════════════════════════════════════════════════════════
-- CRM — Fornecedor e parceiro na mão dupla
-- ════════════════════════════════════════════════════════════════════════════
-- Já existia `indica_clientes`: um fornecedor marcado assim aparece também na
-- lista de parceiros. Faltava o contrário — o parceiro de quem o buffet também
-- COMPRA (a decoradora que aluga mobiliário, o DJ que fatura como serviço).
--
-- Com os dois sinais, o mesmo cadastro serve às duas listas e ninguém precisa
-- registrar a mesma empresa duas vezes.

alter table public.dim_fornecedor
  add column if not exists tambem_fornecedor boolean not null default false;

comment on column public.dim_fornecedor.indica_clientes is
  'Também é parceiro: indica clientes para o buffet (aparece na lista de parceiros).';
comment on column public.dim_fornecedor.tambem_fornecedor is
  'Parceiro do qual o buffet também compra (aparece na lista de fornecedores).';

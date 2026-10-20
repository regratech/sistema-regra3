-- Desfaz 20261019130000_layout_do_cardapio.sql. APAGA o layout escolhido em
-- cada cardápio pronto e o documento escolhido em cada proposta (todas voltam
-- a sair com o layout do modelo).
set local lock_timeout = '5s';

alter table public.prec_cardapio_pronto drop constraint if exists prec_cardapio_pronto_layout;
alter table public.prec_cardapio_pronto drop column if exists layout;
alter table public.prec_proposta drop constraint if exists prec_proposta_documento;
alter table public.prec_proposta drop column if exists documento;

notify pgrst, 'reload schema';

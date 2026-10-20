-- O layout da proposta no cardápio pronto (19/10/2026). Pedido da dona, na
-- janela "Cardápios prontos": "aqui também coloca pra ele escolher o modelo de
-- layout que ele vai usar ou se vai usar o resumido".
--
--   * prec_cardapio_pronto.layout: com que documento a proposta sai quando o
--     cardápio é usado: um dos 4 modelos ('modelo-carta', 'modelo-01',
--     'modelo-02', 'modelo-03') ou o resumo do evento ('resumo'). Nulo = sem
--     preferência (vale o que a proposta já tiver).
--   * prec_proposta.documento: o que vai para o cliente nesta proposta: a
--     proposta com o layout ('modelo', o de sempre) ou o resumo ('resumo').
set local lock_timeout = '5s';

alter table public.prec_cardapio_pronto add column if not exists layout text;
alter table public.prec_cardapio_pronto drop constraint if exists prec_cardapio_pronto_layout;
alter table public.prec_cardapio_pronto add constraint prec_cardapio_pronto_layout
  check (layout is null or layout in ('modelo-carta', 'modelo-01', 'modelo-02', 'modelo-03', 'resumo'));
comment on column public.prec_cardapio_pronto.layout is
  'Com que documento a proposta sai quando o cardápio é usado: um dos 4 modelos ou ''resumo''. Nulo = sem preferência.';

alter table public.prec_proposta add column if not exists documento text not null default 'modelo';
alter table public.prec_proposta drop constraint if exists prec_proposta_documento;
alter table public.prec_proposta add constraint prec_proposta_documento check (documento in ('modelo', 'resumo'));
comment on column public.prec_proposta.documento is
  'O que vai para o cliente: a proposta com o layout escolhido (''modelo'') ou o resumo do evento (''resumo'').';

notify pgrst, 'reload schema';

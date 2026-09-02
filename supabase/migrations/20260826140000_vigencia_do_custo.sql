-- ════════════════════════════════════════════════════════════════════════════
-- Vigência: desde quando a conta vale, e até quando
-- ════════════════════════════════════════════════════════════════════════════
-- Até aqui, só o PARCELADO tinha janela (`primeira_parcela` + `parcelas`). Uma
-- conta anual, semestral ou mensal era tratada como perpétua: entrava rateada e
-- pesava para sempre, mesmo o seguro de dois anos que venceu, mesmo o aluguel
-- da sala que o buffet devolveu. Quem tinha de lembrar de desativar era o
-- gestor — e ninguém lembra de desativar aquilo que parou de chegar.
--
-- Agora toda conta pode ter INÍCIO e FIM:
--
--   inicio null, fim null → perpétua. É o que TODAS as linhas de hoje são, e é
--                           por isso que esta migration não muda um centavo em
--                           nenhum painel: sem janela, a conta pesa como pesava.
--   inicio preenchido     → antes daquele mês ela não pesa (vale 0)
--   fim preenchido        → depois daquele mês ela não pesa (vale 0)
--
-- Dentro da janela nada muda: a de outra frequência continua AMORTIZADA (IPTU
-- de R$ 1.200/ano = R$ 100/mês), que é como a planilha do método calcula. A
-- janela diz em que meses o rateio acontece — não substitui o rateio.
--
-- O PARCELADO não usa estas colunas: a janela dele continua saindo de
-- `primeira_parcela` + `parcelas`, que é a única fonte de verdade sobre em que
-- meses a parcela cai. Duas fontes para a mesma janela seria a maneira mais
-- rápida de fazer as duas divergirem.

alter table public.fin_custo_fixo
  add column if not exists inicio date,
  add column if not exists fim    date;

-- Uma janela que acaba antes de começar não é um caso de borda: é um erro de
-- digitação que faria a conta desaparecer do ponto de equilíbrio em silêncio.
alter table public.fin_custo_fixo drop constraint if exists fin_custo_vigencia_check;
alter table public.fin_custo_fixo add constraint fin_custo_vigencia_check
  check (inicio is null or fim is null or fim >= inicio);

comment on column public.fin_custo_fixo.inicio is
  'Desde quando a conta vale (vazio = desde sempre). Fora da janela ela vale 0 '
  'no mês e sai do ponto de equilíbrio. Não se aplica ao parcelado, cuja janela '
  'vem de primeira_parcela + parcelas.';

comment on column public.fin_custo_fixo.fim is
  'Até quando a conta vale (vazio = sem prazo). É o que faz o seguro de dois '
  'anos parar de pesar sozinho, sem ninguém precisar lembrar de desativá-lo.';

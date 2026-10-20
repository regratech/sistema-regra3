-- Desfaz 20261016120000_padroes_do_orcamento.sql. APAGA os padrões do
-- orçamento de todos os buffets (os orçamentos já gravados não mudam; os
-- novos voltam a nascer com os números da planilha da Regra 3).
set local lock_timeout = '5s';

drop table if exists public.prec_padrao_orcamento;

notify pgrst, 'reload schema';

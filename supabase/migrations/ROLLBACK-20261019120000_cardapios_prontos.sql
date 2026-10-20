-- Desfaz 20261019120000_cardapios_prontos.sql. APAGA os cardápios prontos de
-- todos os buffets (os orçamentos que já usaram um continuam com os pratos
-- deles, que ficam no próprio orçamento).
set local lock_timeout = '5s';

drop table if exists public.prec_cardapio_pronto;

notify pgrst, 'reload schema';

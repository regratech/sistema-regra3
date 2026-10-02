-- Desfaz 20260927150000_agenda_no_celular.sql. Apaga os links de assinatura:
-- todo celular que assinou passa a receber erro na próxima busca (sem a RPC a
-- Edge Function agenda-feed responde 503) e a agenda assinada fica parada com
-- o que já tinha. Os compromissos não mudam em nada. Para o celular limpar a
-- agenda antes, desligue os links (update ... set revogado_em = now()) e
-- espere um dia antes de rodar isto.
-- Rodar antes de desfazer 20260927140000_agenda_comercial.sql, se for desfazer as duas.
set local lock_timeout = '5s';

drop function if exists public.crm_agenda_feed_ler(text);
drop function if exists public.crm_agenda_link_situacao();
drop function if exists public.crm_agenda_link_desligar();
drop function if exists public.crm_agenda_link_gerar(text, boolean);
drop function if exists private.crm_agenda_link_eu();
drop table if exists public.crm_agenda_link;

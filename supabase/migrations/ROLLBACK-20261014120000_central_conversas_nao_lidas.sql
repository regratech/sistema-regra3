-- Desfaz 20261014120000_central_conversas_nao_lidas.sql: sai a RPC que conta
-- as mensagens não lidas e o índice dela.
--
-- Não apaga dado nenhum: a função só lê e o índice se refaz quando preciso.
-- A tela continua funcionando sem a função (o círculo de não lida fica sem o
-- número, como antes de 14/10/2026); não precisa voltar a tela antes.
set local lock_timeout = '5s';

drop function if exists public.whatsapp_contar_nao_lidas(uuid[]);
drop index if exists public.idx_whatsapp_mensagem_cliente_chegada;

notify pgrst, 'reload schema';

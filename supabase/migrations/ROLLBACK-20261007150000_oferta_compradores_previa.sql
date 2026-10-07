-- Desfaz 20261007150000_oferta_compradores_previa.sql: tira a função da
-- prévia por comprador. Não apaga dado nenhum (ela só lê).
--
-- ORDEM COM O SITE: tanto faz. Sem a função a tela de Ofertas mostra só o
-- número de compradores na confirmação, como faz quando a leitura falha.
set local lock_timeout = '5s';

drop function if exists calendario.guru_oferta_compradores_previa(text, integer);

notify pgrst, 'reload schema';

-- Resíduo da limpeza de produção (11/09/2026).
--
-- O gatilho trg_registrar_acesso (AFTER INSERT OR UPDATE OR DELETE em
-- calendario.user_access_groups) grava uma linha 'removido' no
-- user_access_log a CADA vínculo apagado. A limpeza apagou primeiro o log dos
-- 165 usuários e depois os vínculos deles, e o gatilho escreveu 20 linhas novas,
-- todas às 14:53:37, apontando para usuários que deixaram de existir. As
-- pessoas não existem mais, então esse histórico não conta nada para ninguém.
--
-- O filtro é estreito de propósito: só as linhas 'removido' de quem não existe
-- mais em auth.users. As 4 linhas 'concedido' dos logins mantidos ficam. Apagar
-- linha do LOG não tem gatilho, então isto não regenera nada.
delete from calendario.user_access_log l
where l.evento = 'removido'
  and not exists (select 1 from auth.users u where u.id = l.user_id);

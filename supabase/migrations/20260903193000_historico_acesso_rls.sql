-- ════════════════════════════════════════════════════════════════════════════
-- RLS do histórico de acesso — correção da 20260903180000_grupos_multiplos.sql
-- ════════════════════════════════════════════════════════════════════════════
-- `calendario.user_access_log` nasceu sem RLS, sem policy e sem grant nenhum.
-- Hoje isso falha FECHADO (só o dono do banco lê, e por isso a aba de histórico
-- do /admin voltava vazia), mas o estado é uma armadilha: no dia em que alguém
-- der o grant para resolver a tela, sem lembrar da RLS, todo cliente logado
-- passa a ler o histórico de acesso de todos os buffets.
--
-- Mesmo padrão das tabelas do Guru: RLS ligada, uma policy só para admin, grant
-- explícito. Escrita nenhuma para o cliente — o histórico é append-only e quem
-- escreve nele é o gatilho `registrar_acesso`, que é SECURITY DEFINER e por
-- isso não depende destes grants.
-- ════════════════════════════════════════════════════════════════════════════

alter table calendario.user_access_log enable row level security;

drop policy if exists user_access_log_admin on calendario.user_access_log;
create policy user_access_log_admin on calendario.user_access_log
  for select to authenticated
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));

-- Só leitura, e só para quem a policy deixar passar. Ninguém edita histórico:
-- registro que se pode reescrever não serve para responder "o que aconteceu".
grant select on calendario.user_access_log to authenticated;
grant select, insert on calendario.user_access_log to service_role;

comment on table calendario.user_access_log is
  'Linha do tempo do acesso, append-only e SÓ PARA ADMIN. Junto com guru_direitos é a ficha do aluno. Alimentada pelo gatilho registrar_acesso (SECURITY DEFINER): quem escreve em user_access_groups não precisa lembrar de registrar.';

-- Complemento da limpeza de produção (11/09/2026).
--
-- 1) O app SE AUTO-SEMEIA: `seedIfEmpty` (supabase-store.ts) copia o catálogo
--    de campanhas sugeridas para todo usuário que ainda não tem campanha
--    nenhuma. É o onboarding, e está certo — mas quer dizer que abrir a tela
--    logado já cria dado. Foi o que aconteceu no teste pós-limpeza: 4 campanhas
--    e 143 ações nasceram sozinhas na conta admin. Removidas aqui para o banco
--    ficar de fato no zero; elas voltam sozinhas no primeiro acesso de verdade.
delete from calendario.actions where user_id in (
  select id from auth.users where email in (
    'regra3aulas@gmail.com','marinabarbosa.ntnbx@teste.local',
    'comum@regra3.local','admin@regra3.local'));
delete from calendario.events where user_id in (
  select id from auth.users where email in (
    'regra3aulas@gmail.com','marinabarbosa.ntnbx@teste.local',
    'comum@regra3.local','admin@regra3.local'));

-- 2) "Evento Teste", com a orientação "asjoaijsoijsa", estava VISÍVEL no
--    catálogo do método. Visível quer dizer que ele seria copiado para a conta
--    de todo cliente novo, com 31 ações, logo no primeiro acesso. É dado de
--    teste dentro do conteúdo do produto, e sairia na estreia. As ações caem
--    junto pela FK em cascata. (Cópia guardada em arquivo_20260911.)
delete from calendario.suggested_events
where name = 'Evento Teste' and suggestion = 'asjoaijsoijsa';

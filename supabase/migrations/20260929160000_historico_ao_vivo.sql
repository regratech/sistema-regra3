-- Histórico ao vivo: a troca de etapa, com quem trocou, chega na aba Histórico
-- sem fechar e abrir o negócio.
--
-- Pedido do dono (29/09/2026), olhando a aba Histórico de um negócio: "Quero
-- que apareça quando ele troca de status e quem trocou".
--
-- O dado já estava certo no banco: toda troca de etapa vira linha em
-- public.lead_evento, com o autor, o cargo, a origem e a hora (migração
-- 20260929120000). O que faltava era a tela saber que a linha chegou. A troca
-- feita fora da tela aberta (outra pessoa, outra aba, o agente de IA, um
-- gatilho do servidor) levava até 60 s para aparecer, ou só aparecia fechando
-- e abrindo o negócio.
--
-- O Supabase só avisa a tela de mudança em tabela que esteja na publicação
-- supabase_realtime. Até aqui ela tinha só calendario.actions e
-- calendario.operacao_acoes (20260911120000). Esta migração põe
-- public.lead_evento junto. A tela assina os avisos do negócio aberto (filtro
-- lead_id=eq.<id>) e, a cada aviso, busca o histórico de novo.
--
-- Por que é seguro:
-- 1. O Realtime aplica a política de select de lead_evento antes de entregar
--    o aviso, linha a linha, como authenticated e com o login de quem assinou
--    (crm_leitura: empresa_id = private.current_empresa_id() or
--    private.e_admin()). No insert e no update, ninguém recebe aviso de
--    negócio de outro buffet (o delete é a exceção, logo abaixo).
--    Conferido no banco em 29/09/2026: authenticated tem select na tabela,
--    usage no schema private e execute nas duas funções da política (as duas
--    são security definer). Faltando o execute, o realtime.apply_rls dá erro
--    e o lote inteiro do Realtime falha: os avisos do calendário param junto
--    (conferido em 30/09/2026 num ensaio desfeito). Por isso nunca tirar do
--    authenticated o execute de private.current_empresa_id() nem o de
--    private.e_admin(). Cuidado: esta última não tem grant próprio e o
--    authenticated a executa pelo PUBLIC, então um "revoke ... from public"
--    nela já tira.
-- 2. A tela não usa o conteúdo do aviso: ela só busca o histórico de novo,
--    pela consulta de sempre, com a mesma RLS.
-- 3. Entrar na publicação não abre porta nenhuma: não muda grant, política
--    nem quem grava. Só liga o carteiro.
--
-- A exceção é o delete. É risco aceito. O Realtime não aplica a RLS no
-- delete (em realtime.apply_rls: if not is_rls_enabled or action = 'DELETE').
-- O único delete em lead_evento é a cascata lead_evento_negocio_fk, quando um
-- editor do CRM apaga o negócio inteiro. Nessa hora, quem assinar lead_evento
-- sem filtro, de qualquer buffet ou até sem login, recebe o aviso do delete:
-- o authenticated só com o id da linha e a hora, o anon vazio. No insert, o
-- anon sem filtro recebe só um 'Error 401: Unauthorized' com a hora da
-- gravação. Nenhum dado do negócio vai junto. A tela assina com filtro por
-- lead_id e não recebe esse delete. Tirar o delete da publicação não serve:
-- ela é uma só e o use-acoes-ao-vivo precisa do delete de calendario.actions
-- e calendario.operacao_acoes. Conferido em 30/09/2026 no texto de
-- realtime.apply_rls e num ensaio com um WAL de mentira, dentro de um bloco
-- desfeito.
--
-- A replica identity fica como está (a padrão, pela chave). A tabela só
-- cresce: a tela e o service_role não apagam. No insert e no update o WAL leva
-- a linha nova inteira, então o filtro por lead_id funciona nos dois. No
-- delete o WAL leva só o id: o aviso filtrado por lead_id não sai.
--
-- O add table pede uma trava leve em lead_evento, que não barra leitura nem
-- gravação. O lock_timeout segue o padrão das migrações.
set local lock_timeout = '5s';

-- O add table dá erro se a tabela já estiver na publicação. Por isso confere
-- antes em pg_publication_tables: a migração pode rodar de novo sem quebrar.
do $$
begin
  if not exists (
    select 1
      from pg_publication_tables
     where pubname = 'supabase_realtime'
       and schemaname = 'public'
       and tablename = 'lead_evento'
  ) then
    alter publication supabase_realtime add table public.lead_evento;
  end if;
end
$$;

notify pgrst, 'reload schema';

-- Conferência (rodar à mão):
-- Se o calendário ou o histórico pararem de atualizar sozinhos, esta vem primeiro (as duas devem dar true):
-- select has_function_privilege('authenticated', 'private.current_empresa_id()', 'execute'), has_function_privilege('authenticated', 'private.e_admin()', 'execute');
-- select schemaname, tablename from pg_publication_tables where pubname = 'supabase_realtime' order by 1, 2;
-- select relreplident from pg_class where oid = 'public.lead_evento'::regclass; -- continua 'd'
--
-- Para desfazer: alter publication supabase_realtime drop table public.lead_evento;
-- A tela segue funcionando sem os avisos: ela busca o histórico a cada
-- abertura da aba.

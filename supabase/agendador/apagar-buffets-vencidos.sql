-- ════════════════════════════════════════════════════════════════════════════
-- Agendador da exclusão de buffets vencidos (Edge Function apagar-buffets-vencidos)
-- ════════════════════════════════════════════════════════════════════════════
--
-- NÃO É MIGRAÇÃO. Fica fora de supabase/migrations de propósito: ligar o
-- agendador é o passo que faz o sistema APAGAR buffets sozinho, e isso só
-- acontece na publicação, com o dono olhando. Rodar à mão, bloco a bloco, no
-- SQL Editor do Supabase.
--
-- O QUE ELE FAZ: uma vez por dia chama a função apagar-buffets-vencidos, que
-- apaga de vez os buffets marcados "em exclusão" há 30 dias ou mais
-- (Configurações, Usuários, Excluir o buffet). Pedido do dono de 07/10/2026:
-- excluir bloqueia na hora, o admin pode desfazer até a data e depois disso
-- tudo é apagado sozinho: o banco do buffet (calendário, CRM, financeiro,
-- WhatsApp), os arquivos, as contas de login do dono e dos membros que não
-- estão em outro buffet. No máximo 5 buffets por rodada; o resto fica para o
-- dia seguinte. O que falhar no meio fica "pendente" e a rodada seguinte
-- retoma.
--
-- ROTEIRO ÚNICO DA PUBLICAÇÃO, NESTA ORDEM:
--   1. aplicar a migração 20261007180000_buffet_situacao_e_convites.sql
--      (MCP apply_migration ou SQL Editor). Ela cria buffet_situacao,
--      acesso_conta_log e as RPCs buffet_apagar, buffet_exclusoes_pendentes,
--      buffet_exclusao_concluida e buffet_exclusao_segredo_confere;
--   2. bloco B (o Vault): cria o endereço e o segredo aleatório;
--   3. publicar a função apagar-buffets-vencidos COM verify_jwt DESLIGADO,
--      levando junto ../_shared/conta-admin.ts:
--        . pelo MCP: deploy_edge_function com name 'apagar-buffets-vencidos',
--          entrypoint_path 'index.ts', os arquivos index.ts e
--          ../_shared/conta-admin.ts e verify_jwt: false. O MCP NÃO lê o
--          supabase/config.toml e o padrão dele é verify_jwt true: publicada
--          assim, o agendador leva 401 do gateway em toda rodada;
--        . pelo CLI (supabase functions deploy apagar-buffets-vencidos), que lê
--          o config.toml, onde já está verify_jwt = false;
--      Conferir com o MCP list_edge_functions (ou no painel, Edge Functions)
--      que apagar-buffets-vencidos está com verify_jwt false ANTES do passo 4;
--   4. o ENSAIO, bloco D1 (não apaga nada). Primeiro marcar um buffet DE TESTE
--      "em exclusão" pela tela (Configurações, Usuários, Excluir o buffet) e
--      rodar o D1 com o owner_id dele: no ensaio o prazo de 30 dias não conta.
--      A resposta precisa vir com "ok":true e um item "resultado":"ensaio" com
--      as contagens por tabela batendo com o que o buffet tem. Um item
--      "recusado" com "codigo":"tabela_sem_regra" quer dizer que apareceu
--      tabela nova com empresa_id ou com conta e a migração não sabe apagá-la:
--      PARAR e falar com o dono (nada foi apagado). Depois do ensaio, desfazer
--      a exclusão do buffet de teste pela tela (Em exclusão, Desfazer);
--   5. conferir pelo bloco D3 que nada mudou (o buffet de teste segue com os
--      dados, buffet_situacao sem a linha dele depois do Desfazer);
--   6. bloco C (ligar o agendador);
--   7. conferir pelo bloco D3, no dia seguinte, a primeira rodada de verdade
--      (cron.job_run_details e net._http_response).
--
-- O SEGREDO NÃO EXISTE EM LUGAR NENHUM FORA DO VAULT. O valor nasce aleatório
-- dentro do próprio bloco B (ninguém precisa ver nem copiar). O cron manda o
-- cabeçalho x-exclusao-secret e a função pergunta ao banco pela RPC
-- calendario.buffet_exclusao_segredo_confere (só service_role), que compara
-- com o Vault. Trocar o segredo é só o update do bloco B: a função não muda.
-- Sem o cabeçalho, a função aceita só o JWT de um admin e só para o ensaio:
-- apagar de verdade é só do agendador.
--
-- HORÁRIO: uma vez por dia às 06:27 UTC ('27 6 * * *'), 03:27 em Brasília, de
-- madrugada e fora dos minutos dos outros agendadores (email-fila no minuto 7,
-- convites da compra nos minutos 1, 6, 11 e assim por diante, vigia do
-- WhatsApp nos minutos 3, 13, 23 e assim por diante, guru-ofertas nos minutos
-- 9, 19, 29 e assim por diante, limpeza do WhatsApp às 03:17 UTC). Só a fila
-- do WhatsApp, que roda todo minuto, divide o horário.
--
-- DESFAZER: bloco E (desliga o cron e apaga os segredos). Sem o segredo a
-- função responde 503 ao agendador e nada é apagado. O ROLLBACK da migração
-- exige o agendador desligado antes.


-- ── A. Extensões ─────────────────────────────────────────────────────────────
-- Já instaladas (conferido em 07/10/2026: os agendadores do email-fila, do
-- WhatsApp e do guru-ofertas já usam as duas); pgcrypto está no schema
-- extensions.
create extension if not exists pg_cron;
create extension if not exists pg_net;


-- ── B. Segredos no Vault (os dois de uma vez; passo 2) ───────────────────────
-- O comando do cron fica gravado em cron.job, que qualquer um com acesso ao
-- banco lê. Por isso o segredo mora no Vault e o comando só o busca na hora.
-- O endereço não é segredo, mas fica junto para o comando não ter nada fixo.
select vault.create_secret(
  'https://gfdabsaqhsupikvpcbge.supabase.co/functions/v1/apagar-buffets-vencidos',
  'buffet_exclusao_url',
  'Endereço da Edge Function apagar-buffets-vencidos, chamada pelo agendador'
);
select vault.create_secret(
  encode(extensions.gen_random_bytes(32), 'hex'),
  'buffet_exclusao_secret',
  'Segredo do agendador da apagar-buffets-vencidos (cabeçalho x-exclusao-secret). Só o banco conhece: a função confere pela RPC buffet_exclusao_segredo_confere'
);

-- Para trocar o segredo depois (não precisa mexer na função):
-- select vault.update_secret(
--   (select id from vault.secrets where name = 'buffet_exclusao_secret'),
--   encode(extensions.gen_random_bytes(32), 'hex')
-- );


-- ── C. Ligar o agendador (passo 6, depois do ensaio e da conferência) ────────
-- timeout_milliseconds: o padrão do pg_net é 5 s e uma rodada com arquivos e
-- contas pode levar mais. A função para de começar buffet novo aos 100 s.
-- Rodar de novo com o mesmo nome só atualiza o agendamento, não duplica.
select cron.schedule(
  'apagar-buffets-vencidos',
  '27 6 * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'buffet_exclusao_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-exclusao-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'buffet_exclusao_secret')
    ),
    body := jsonb_build_object('origem', 'agendador'),
    timeout_milliseconds := 150000
  ) as request_id;
  $$
);


-- ── D. Conferir ──────────────────────────────────────────────────────────────

-- D1. O ENSAIO (passo 4): roda a exclusão dentro do banco e desfaz no fim,
-- SEM apagar nada, nem arquivo nem conta. Usa o mesmo segredo do agendador. A
-- resposta aparece na consulta do net._http_response abaixo, com o id que
-- este comando devolve. Trocar <owner_id do buffet de teste> pelo id do buffet
-- marcado em exclusão (a consulta de buffet_situacao no D3 mostra os ids).
-- select net.http_post(
--   url := (select decrypted_secret from vault.decrypted_secrets where name = 'buffet_exclusao_url'),
--   headers := jsonb_build_object(
--     'Content-Type', 'application/json',
--     'x-exclusao-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'buffet_exclusao_secret')
--   ),
--   body := jsonb_build_object('ensaio', true, 'origem', 'manual', 'owner_id', '<owner_id do buffet de teste>'),
--   timeout_milliseconds := 150000
-- ) as request_id;

-- D1b. O ensaio de todos os que JÁ venceram o prazo (o que a rodada de
-- verdade pegaria hoje), sem owner_id:
-- select net.http_post(
--   url := (select decrypted_secret from vault.decrypted_secrets where name = 'buffet_exclusao_url'),
--   headers := jsonb_build_object(
--     'Content-Type', 'application/json',
--     'x-exclusao-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'buffet_exclusao_secret')
--   ),
--   body := jsonb_build_object('ensaio', true, 'origem', 'manual'),
--   timeout_milliseconds := 150000
-- ) as request_id;

-- D3. As consultas.

-- O agendamento existe e está ativo?
select jobid, jobname, schedule, active
  from cron.job
 where jobname = 'apagar-buffets-vencidos';

-- As últimas execuções do cron (status "succeeded" só diz que o POST foi feito).
select d.start_time, d.status, d.return_message
  from cron.job_run_details d
  join cron.job j on j.jobid = d.jobid
 where j.jobname = 'apagar-buffets-vencidos'
 order by d.start_time desc
 limit 10;

-- A resposta da função (contagens e resultados, sem nome nem e-mail). O pg_net
-- guarda as respostas só por algumas horas. Para um pedido só, troque o order
-- by por "where id = <o id que o net.http_post devolveu>".
--   200 com "processados" = cada buffet com "resultado":
--         "apagado"  tudo saiu (banco, arquivos e contas);
--         "ensaio"   nada saiu, as contagens são o que sairia;
--         "pendente" o banco saiu mas algo de fora falhou ("falhas" diz o
--                    quê); a rodada seguinte retoma sozinha;
--         "recusado" a regra recusou ("codigo": nao_em_exclusao,
--                    prazo_nao_venceu, protegido_admin, tem_whatsapp ou
--                    tabela_sem_regra, este com as tabelas em "falhas");
--   401 com {"erro":"Não autorizado."} = o segredo que chegou é diferente do
--         Vault (o comando lê o nome errado, ou o segredo foi trocado);
--   401 SEM o campo "erro" (o corpo fala em authorization header ou em JWT) =
--         quem recusou foi o gateway: a função foi publicada com verify_jwt
--         ligado. Publicar de novo com verify_jwt: false (passo 3);
--   503 = o segredo buffet_exclusao_secret não está no Vault (bloco B), ou o
--         banco não respondeu à conferência;
--   404 = a função apagar-buffets-vencidos não está publicada;
--   500 com "codigo":"erro_banco" = a lista dos vencidos não foi lida (falta a
--         migração 20261007180000?).
select id, created, status_code, timed_out, error_msg, left(content::text, 2000) as resposta
  from net._http_response
 order by created desc
 limit 5;

-- Os buffets bloqueados e em exclusão, com a data (o mesmo que a tela mostra).
select owner_id, situacao, definido_em, apagar_em, apagado_em,
       cardinality(contas_para_apagar) as contas_para_apagar
  from calendario.buffet_situacao
 order by coalesce(apagado_em, apagar_em, definido_em);

-- O rastro: quem bloqueou, ativou, excluiu, desfez e o que foi apagado.
select feito_em, acao, owner_id, member_id, feito_por, nome, detalhe
  from calendario.acesso_conta_log
 order by feito_em desc
 limit 30;


-- ── E. Desligar ──────────────────────────────────────────────────────────────
-- Para a exclusão automática. Os buffets em exclusão continuam bloqueados e na
-- área "Em exclusão" da tela, e o admin continua podendo desfazer; só não são
-- apagados quando o prazo vence.
-- select cron.unschedule('apagar-buffets-vencidos');

-- Apagar os segredos do Vault (só depois de desligar o agendador; sem eles a
-- função responde 503 ao agendador):
-- delete from vault.secrets where name in ('buffet_exclusao_url', 'buffet_exclusao_secret');

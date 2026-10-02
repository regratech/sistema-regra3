-- ════════════════════════════════════════════════════════════════════════════
-- Agendador da central de conversas (Edge Functions whatsapp-entrada e
-- whatsapp-instancia)
-- ════════════════════════════════════════════════════════════════════════════
--
-- NÃO É MIGRAÇÃO. Fica fora de supabase/migrations de propósito, como o
-- email-fila.sql: ligar o agendador é passo de publicação, com o dono olhando.
-- Rodar à mão, bloco a bloco, no SQL Editor do Supabase, DEPOIS de:
--   1. aplicar as migrações 20260930200000_central_conversas_espelho.sql e
--      20261001150000_central_conversas_troca_e_foto.sql;
--   2. gravar os segredos das funções (o MESMO valor do bloco A):
--      supabase secrets set WHATSAPP_FILA_SECRET=<valor gerado>
--      Para gerar um valor: openssl rand -hex 32
--      (EVOLUTION_API_URL e EVOLUTION_API_KEY também, se ainda não estiverem lá);
--   3. publicar as funções:
--      supabase functions deploy whatsapp-entrada
--      supabase functions deploy whatsapp-instancia
--      (o supabase/config.toml já diz verify_jwt = false para as duas: a
--      whatsapp-entrada recebe a Evolution e o cron, e a ação vigiar da
--      whatsapp-instancia vem do cron; as ações da tela conferem o JWT dentro).
--
-- O QUE O AGENDADOR FAZ (três jobs):
--   whatsapp-fila     a cada minuto, e só quando há entrada do webhook parada
--                     há mais de 1 minuto: um POST na whatsapp-entrada, que
--                     processa até 50 pendentes. É a rede de segurança: a
--                     entrada normal já processa na hora em que chega.
--   whatsapp-vigia    a cada 10 minutos, e só quando algum buffet já tentou
--                     conectar: um POST na whatsapp-instancia com a ação
--                     vigiar, que confere o estado de cada número e tenta
--                     reconectar uma vez quem caiu.
--   whatsapp-limpeza  uma vez por dia: apaga a fila já processada há mais de 7
--                     dias (tem telefone e texto de cliente), o segredo das
--                     mensagens com mais de 30 dias e o histórico do cron e
--                     do pg_net, que só cresce.
--
-- DEPOIS DA MIGRAÇÃO 20261001150000 (rodada 2, 01/10/2026): rode de novo SÓ o
-- bloco D. Ele passou a apagar o segredo das mensagens
-- (whatsapp_mensagem_segredo) e o cron.schedule com o mesmo nome só troca o
-- comando do job. Não rode o bloco D antes de aplicar a migração: sem a
-- tabela, a limpeza daria erro todo dia.
-- Os dois primeiros não chamam nada quando não há o que fazer: o SQL do job
-- confere antes e o net.http_post só sai se a condição valer. Assim o cron
-- não gasta chamada de função à toa a cada minuto.
--
-- NUNCA escreva o valor real do segredo neste arquivo nem em commit: o bloco A
-- traz só o marcador <WHATSAPP_FILA_SECRET>, trocado na hora de rodar.


-- ── 0. Extensões ─────────────────────────────────────────────────────────────
-- pg_cron e pg_net já estavam instaladas em 29/09/2026 (o email-fila usa as
-- duas). Rodar de novo não faz nada.
create extension if not exists pg_cron;
create extension if not exists pg_net;


-- ── A. Segredos no Vault ─────────────────────────────────────────────────────
-- O comando do cron fica gravado em cron.job, que qualquer um com acesso ao
-- banco lê. Por isso o segredo mora no Vault e o comando só o busca na hora.
-- O endereço não é segredo, mas fica junto para o comando não ter nada fixo.
-- É a raiz das funções: cada job acrescenta o nome da função.
select vault.create_secret(
  'https://gfdabsaqhsupikvpcbge.supabase.co/functions/v1',
  'whatsapp_funcoes_url',
  'Raiz das Edge Functions da central de conversas, chamada pelo agendador'
);
select vault.create_secret(
  '<WHATSAPP_FILA_SECRET>',
  'whatsapp_fila_secret',
  'Mesmo valor do segredo WHATSAPP_FILA_SECRET das funções whatsapp-entrada e whatsapp-instancia'
);

-- Para trocar o segredo depois (troque também o das funções, no mesmo momento):
-- select vault.update_secret(
--   (select id from vault.secrets where name = 'whatsapp_fila_secret'),
--   '<WHATSAPP_FILA_SECRET novo>'
-- );


-- ── B. A fila do webhook ─────────────────────────────────────────────────────
-- Só chama quando existe entrada não processada, com menos de 8 tentativas,
-- parada há mais de 1 minuto (a mais nova ainda está sendo processada pela
-- própria chamada do webhook) e já na vez dela (proxima_em: ninguém está com
-- ela e a espera entre uma tentativa e outra já passou). O índice parcial
-- idx_whatsapp_entrada_pendente deixa essa conferência barata.
-- timeout_milliseconds: a função processa até 50 linhas, com download de
-- mídia; o padrão do pg_net (5 s) perderia a resposta.
-- Rodar de novo com o mesmo nome só atualiza o agendamento, não duplica.
select cron.schedule(
  'whatsapp-fila',
  '* * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'whatsapp_funcoes_url') || '/whatsapp-entrada',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-fila-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'whatsapp_fila_secret')
    ),
    body := jsonb_build_object('modo', 'fila', 'origem', 'agendador'),
    timeout_milliseconds := 120000
  ) as request_id
  where exists (
    select 1
      from public.whatsapp_entrada e
     where e.processado_em is null
       and e.recebido_em < now() - interval '1 minute'
       and e.tentativas < 8
       and (e.proxima_em is null or e.proxima_em < now())
  );
  $$
);


-- ── C. O vigia dos números ───────────────────────────────────────────────────
-- A cada 10 minutos, nos minutos 3, 13, 23 e assim por diante (fora da hora
-- cheia e do minuto 7 do email-fila). Só chama quando existe número que já
-- saiu de nao_conectado: o vigia ignora os que nunca tentaram conectar, então
-- sem nenhum outro não há o que conferir.
select cron.schedule(
  'whatsapp-vigia',
  '3-59/10 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'whatsapp_funcoes_url') || '/whatsapp-instancia',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-fila-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'whatsapp_fila_secret')
    ),
    body := jsonb_build_object('acao', 'vigiar'),
    timeout_milliseconds := 60000
  ) as request_id
  where exists (
    select 1 from public.whatsapp_numero n where n.status <> 'nao_conectado'
  );
  $$
);


-- ── D. A limpeza diária ──────────────────────────────────────────────────────
-- 03:17 no relógio do cron, que é UTC (00:17 em Brasília): madrugada, fora da
-- hora cheia.
--   . whatsapp_entrada processada há mais de 7 dias: o conteúdo já está em
--     whatsapp_mensagem, e a fila tem telefone e texto de cliente;
--   . whatsapp_mensagem_segredo com mais de 30 dias: o segredo só serve para
--     decifrar a edição, e o WhatsApp só deixa editar por 15 minutos (a
--     margem cobre a fila atrasada). Desde a migração 20261001150000;
--   . cron.job_run_details com mais de 7 dias: era a maior tabela do banco em
--     29/09/2026 (6,2 MB) e cresce 1.440 linhas por dia só com o whatsapp-fila;
--   . net._http_response com mais de 1 dia (o pg_net já apaga sozinho depois
--     de algumas horas; aqui é a garantia).
-- A entrada que desistiu (8 tentativas, sem processado_em) fica para alguém
-- olhar (consulta no bloco E).
select cron.schedule(
  'whatsapp-limpeza',
  '17 3 * * *',
  $$
  delete from public.whatsapp_entrada where processado_em < now() - interval '7 days';
  delete from public.whatsapp_mensagem_segredo where criado_em < now() - interval '30 days';
  delete from cron.job_run_details where end_time < now() - interval '7 days';
  delete from net._http_response where created < now() - interval '1 day';
  $$
);


-- ── E. Conferir e desligar ───────────────────────────────────────────────────
-- Os agendamentos existem e estão ativos?
select jobid, jobname, schedule, active
  from cron.job
 where jobname in ('whatsapp-fila', 'whatsapp-vigia', 'whatsapp-limpeza');

-- As últimas execuções do cron (status "succeeded" só diz que o SQL rodou; o
-- whatsapp-fila roda a cada minuto e quase sempre não chama nada).
select j.jobname, d.start_time, d.status, d.return_message
  from cron.job_run_details d
  join cron.job j on j.jobid = d.jobid
 where j.jobname in ('whatsapp-fila', 'whatsapp-vigia', 'whatsapp-limpeza')
 order by d.start_time desc
 limit 20;

-- A resposta das funções (sem telefone nem texto). 401 é segredo diferente
-- entre o Vault e a função.
select created, status_code, timed_out, error_msg, left(content::text, 300) as resposta
  from net._http_response
 order by created desc
 limit 10;

-- A fila: pendentes, as que desistiram e o erro mais recente (sem o corpo).
select count(*) filter (where processado_em is null and tentativas < 8) as pendentes,
       count(*) filter (where processado_em is null and tentativas >= 8) as desistiram,
       min(recebido_em) filter (where processado_em is null) as mais_antiga
  from public.whatsapp_entrada;
select id, instance_name, evento, recebido_em, tentativas, left(erro, 200) as erro
  from public.whatsapp_entrada
 where processado_em is null and tentativas >= 8
 order by recebido_em desc
 limit 20;

-- Chamar a fila uma vez agora, sem esperar (a resposta aparece na consulta acima):
-- select net.http_post(
--   url := (select decrypted_secret from vault.decrypted_secrets where name = 'whatsapp_funcoes_url') || '/whatsapp-entrada',
--   headers := jsonb_build_object(
--     'Content-Type', 'application/json',
--     'x-fila-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'whatsapp_fila_secret')
--   ),
--   body := jsonb_build_object('modo', 'fila', 'origem', 'agendador'),
--   timeout_milliseconds := 120000
-- );

-- Desligar (o que está na fila fica na fila; o webhook continua processando
-- na hora o que chega):
-- select cron.unschedule('whatsapp-fila');
-- select cron.unschedule('whatsapp-vigia');
-- select cron.unschedule('whatsapp-limpeza');

-- Devolver para a fila as entradas que desistiram, depois de corrigir a causa:
-- update public.whatsapp_entrada set tentativas = 0, proxima_em = null, erro = null
--  where processado_em is null and tentativas >= 8;

-- Apagar os segredos do Vault (só depois de desligar os jobs):
-- delete from vault.secrets where name in ('whatsapp_funcoes_url', 'whatsapp_fila_secret');

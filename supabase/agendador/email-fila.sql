-- ════════════════════════════════════════════════════════════════════════════
-- Agendador da fila de e-mail para grupos (Edge Function email-fila)
-- ════════════════════════════════════════════════════════════════════════════
--
-- NÃO É MIGRAÇÃO. Fica fora de supabase/migrations de propósito: ligar o
-- agendador é o passo que faz e-mail sair sozinho, e isso só acontece na
-- publicação, com o dono olhando (decisão de 15/09/2026). Rodar à mão, bloco a
-- bloco, no SQL Editor do Supabase, DEPOIS de:
--   1. aplicar a migração 20260915235000_email_para_grupo.sql;
--   2. publicar a função: supabase functions deploy email-fila
--      (o supabase/config.toml já diz verify_jwt = false para ela);
--   3. gravar o segredo da função, o MESMO valor que vai no Vault no passo B:
--      supabase secrets set EMAIL_FILA_SECRET=<valor gerado>
--      Para gerar um valor: openssl rand -hex 32
--   4. testar pela tela (Configurações, E-mails, Comunicados, "Processar agora")
--      com o envio em massa ainda TRAVADO: só a lista de teste recebe.
--
-- O QUE O AGENDADOR FAZ: de hora em hora, no minuto 7, um POST na função com o
-- cabeçalho x-fila-secret. A função esvazia a fila dentro da cota do dia e para
-- sozinha no limite do provedor ou com devolução alta. Minuto 7, e não 0, para
-- não cair junto com as rotinas que todo mundo agenda na hora cheia.
--
-- NUNCA escreva o valor real do segredo neste arquivo nem em commit: os blocos
-- abaixo trazem só o marcador <EMAIL_FILA_SECRET>, trocado na hora de rodar.


-- ── A. Extensões ─────────────────────────────────────────────────────────────
-- pg_net já estava instalada em 14/09/2026 (docs/GURU.md); pg_cron não. Também
-- dá para ligar as duas pelo painel: Database, Extensions.
create extension if not exists pg_cron;
create extension if not exists pg_net;


-- ── B. Segredos no Vault ─────────────────────────────────────────────────────
-- O comando do cron fica gravado em cron.job, que qualquer um com acesso ao
-- banco lê. Por isso o segredo mora no Vault e o comando só o busca na hora.
-- O endereço não é segredo, mas fica junto para o comando não ter nada fixo.
select vault.create_secret(
  'https://gfdabsaqhsupikvpcbge.supabase.co/functions/v1/email-fila',
  'email_fila_url',
  'Endereço da Edge Function email-fila, chamada pelo agendador'
);
select vault.create_secret(
  '<EMAIL_FILA_SECRET>',
  'email_fila_secret',
  'Mesmo valor do segredo EMAIL_FILA_SECRET da Edge Function email-fila'
);

-- Para trocar o segredo depois (troque também o da função, no mesmo momento):
-- select vault.update_secret(
--   (select id from vault.secrets where name = 'email_fila_secret'),
--   '<EMAIL_FILA_SECRET novo>'
-- );


-- ── C. Ligar o agendador ─────────────────────────────────────────────────────
-- timeout_milliseconds: o padrão do pg_net é 5 s, e a função trabalha até uns
-- 100 s. Com o padrão a resposta se perderia e a conferência (bloco D) mostraria
-- erro de tempo em toda execução, mesmo com os e-mails saindo.
-- Rodar de novo com o mesmo nome só atualiza o agendamento, não duplica.
select cron.schedule(
  'email-fila-de-hora-em-hora',
  '7 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'email_fila_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-fila-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'email_fila_secret')
    ),
    body := jsonb_build_object('modo', 'processar', 'origem', 'agendador'),
    timeout_milliseconds := 150000
  ) as request_id;
  $$
);


-- ── D. Conferir ──────────────────────────────────────────────────────────────
-- O agendamento existe e está ativo?
select jobid, jobname, schedule, active
  from cron.job
 where jobname = 'email-fila-de-hora-em-hora';

-- As últimas execuções do cron (status "succeeded" só diz que o POST foi feito).
select d.start_time, d.status, d.return_message
  from cron.job_run_details d
  join cron.job j on j.jobid = d.jobid
 where j.jobname = 'email-fila-de-hora-em-hora'
 order by d.start_time desc
 limit 10;

-- A resposta da função (contagens, sem endereço nem nome). 401 é segredo
-- diferente entre o Vault e a função; 503 é segredo da função não gravado ou
-- provedor sem configuração. O pg_net guarda as respostas só por algumas horas.
select created, status_code, timed_out, error_msg, left(content::text, 300) as resposta
  from net._http_response
 order by created desc
 limit 10;

-- Chamar uma vez agora, sem esperar o minuto 7 (a resposta aparece na consulta acima):
-- select net.http_post(
--   url := (select decrypted_secret from vault.decrypted_secrets where name = 'email_fila_url'),
--   headers := jsonb_build_object(
--     'Content-Type', 'application/json',
--     'x-fila-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'email_fila_secret')
--   ),
--   body := jsonb_build_object('modo', 'testar', 'origem', 'agendador'),
--   timeout_milliseconds := 30000
-- );


-- ── E. Desligar ──────────────────────────────────────────────────────────────
-- Para a fila de andar sozinha. O que está pendente fica pendente, e o botão
-- "Processar agora" da tela continua funcionando.
-- select cron.unschedule('email-fila-de-hora-em-hora');

-- Para parar TUDO na hora, inclusive o botão da tela, sem desligar o agendador:
-- pause a fila por 24 horas. Travar o envio em massa na tela não basta, porque a
-- lista de teste continua recebendo.
-- select calendario.email_fila_pausar(1440, 'Pausa manual pelo SQL Editor');

-- Apagar os segredos do Vault (só depois de desligar o agendador):
-- delete from vault.secrets where name in ('email_fila_url', 'email_fila_secret');

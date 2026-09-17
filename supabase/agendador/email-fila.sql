-- ════════════════════════════════════════════════════════════════════════════
-- Agendador da fila de e-mail para grupos (Edge Function email-fila)
-- ════════════════════════════════════════════════════════════════════════════
--
-- NÃO É MIGRAÇÃO. Fica fora de supabase/migrations de propósito: ligar o
-- agendador é o passo que faz e-mail sair sozinho, e isso só acontece na
-- publicação, com o dono olhando (decisão de 15/09/2026). Rodar à mão, bloco a
-- bloco, no SQL Editor do Supabase, DEPOIS de:
--   1. aplicar a migração 20260915235000_email_para_grupo.sql e, logo depois,
--      fazer o PASSO 0 (bloco 0, abaixo), ANTES de publicar a função;
--   2. publicar a função: supabase functions deploy email-fila
--      (o supabase/config.toml já diz verify_jwt = false para ela);
--   3. gravar o segredo da função, o MESMO valor que vai no Vault no passo B:
--      supabase secrets set EMAIL_FILA_SECRET=<valor gerado>
--      Para gerar um valor: openssl rand -hex 32
--   4. testar pela tela (Configurações, E-mails, Comunicados, "Processar agora")
--      com o envio em massa ainda TRAVADO: só a lista de teste recebe.
--      Para testar a MENSAGEM DE ACESSO com a lista de teste, o endereço de
--      teste precisa ser de uma conta que está num grupo COM telas e com o
--      vínculo dentro do prazo, e o envio precisa sair da lista de usuários
--      desse grupo. Hoje o admin só está num grupo sem telas: ali a prévia do
--      acesso dá zero (grupo_sem_tela) e nada sai. O comunicado não tem essa
--      regra e pode ser testado em qualquer grupo em que a conta de teste esteja;
--   5. ANTES de ligar o agendador (bloco C), cancelar pela tela os envios de
--      TESTE criados enquanto a fila não estava publicada e que não são o teste
--      que se quer ver (a lista do passo 0 mostra quais estão ativos). Com o
--      agendador ligado, o que estiver ativo começa a sair para a lista de teste
--      já na primeira rodada. O "Processar agora" do passo 4 também manda esses
--      envios: na dúvida, cancele antes dele.
--
-- O QUE O AGENDADOR FAZ: de hora em hora, no minuto 7, um POST na função com o
-- cabeçalho x-fila-secret. A função esvazia a fila dentro da cota do dia e para
-- sozinha no limite do provedor ou com devolução alta. Minuto 7, e não 0, para
-- não cair junto com as rotinas que todo mundo agenda na hora cheia.
--
-- O CONVITE DA COMPRA (migração 20260917130000, decisão do dono de 17/09/2026):
-- um segundo agendamento chama o modo "compras" de 5 em 5 minutos, para quem
-- acabou de comprar não esperar a hora cheia. Ele só manda convites (nunca
-- lotes), e só das compras feitas depois do corte `email_config.convites_desde`
-- (bloco F). NÃO passa pela trava do envio em massa. A migração 20260917130000
-- precisa estar aplicada ANTES de publicar a função: sem ela, toda rodada falha
-- em email_compra_destravar.
--
-- NUNCA escreva o valor real do segredo neste arquivo nem em commit: os blocos
-- abaixo trazem só o marcador <EMAIL_FILA_SECRET>, trocado na hora de rodar.


-- ── 0. Passo 0: a trava e o que já está na fila ──────────────────────────────
-- A tela já está no ar. Com a migração aplicada, qualquer admin cria envios que
-- ficam guardados na fila sem sair, porque a função ainda não existe. Assim que
-- ela for publicada (o botão "Processar agora" já basta) e, depois, com o
-- agendador ligado, tudo que estiver ativo começa a sair. Antes de seguir:
--   . confira a trava: massa_liberada precisa estar false e liberado_em vazio.
--     Se estiver liberada, trave pela tela (Configurações, E-mails, Comunicados);
--   . liste os envios ativos ou pausados por modo, com o mais antigo de cada um;
--   . cancele pela mesma tela o envio antigo que já não faz sentido e todo envio
--     'real' que não deve sair (envio 'real' só nasce com a trava aberta). O
--     cancelar é da tela: email_lote_cancelar pede admin logado e não roda aqui;
--   . NUNCA digite LIBERAR ENVIO antes de a função email-fila estar publicada e
--     testada com a lista de teste (passo 4): o que for criado com a trava
--     aberta nasce 'real' e sai para cliente assim que a função existir.
-- Na dúvida, pause a fila inteira antes de publicar (vale até para o botão). A
-- pausa sai pela tela, no mesmo lugar da trava, antes do teste do passo 4:
-- select calendario.email_fila_pausar(1440, 'Pausa antes da publicação');
select c.massa_liberada, c.liberado_em, c.pausado_ate,
       cardinality(c.emails_de_teste) as emails_de_teste
  from calendario.email_config c;

-- Envios que ainda podem sair, por modo (sem endereço nem nome de cliente).
select l.modo, l.situacao,
       count(distinct l.id) as envios,
       count(d.id) filter (where d.situacao = 'pendente') as pendentes,
       min(l.criado_em) as mais_antigo
  from calendario.email_lotes l
  left join calendario.email_lote_destinatarios d on d.lote_id = l.id
 where l.situacao in ('ativo', 'pausado')
 group by l.modo, l.situacao
 order by l.modo, l.situacao;

-- Cada um deles, para decidir o que cancelar na tela.
select l.criado_em, l.modo, l.situacao, l.group_nome, l.nome_mensagem, l.total
  from calendario.email_lotes l
 where l.situacao in ('ativo', 'pausado')
 order by l.criado_em;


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
-- Antes: rode de novo as consultas do passo 0 e cancele pela tela os envios de
-- teste antigos (passo 5 do cabeçalho). Tudo que estiver ativo começa a sair na
-- primeira rodada, dentro da cota: para a lista de teste ou, no envio 'real'
-- com a trava aberta, para cliente.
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

-- Os convites das compras, de 5 em 5 minutos (nos minutos 1, 6, 11 e assim por
-- diante, para não cair junto com o minuto 7 da rodada de hora em hora nem com
-- a hora cheia). Com a fila de convites vazia a função responde em segundos.
select cron.schedule(
  'email-fila-convites-da-compra',
  '1-59/5 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'email_fila_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-fila-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'email_fila_secret')
    ),
    body := jsonb_build_object('modo', 'compras', 'origem', 'agendador'),
    timeout_milliseconds := 150000
  ) as request_id;
  $$
);


-- ── D. Conferir ──────────────────────────────────────────────────────────────
-- Os agendamentos existem e estão ativos?
select jobid, jobname, schedule, active
  from cron.job
 where jobname in ('email-fila-de-hora-em-hora', 'email-fila-convites-da-compra');

-- As últimas execuções do cron (status "succeeded" só diz que o POST foi feito).
select j.jobname, d.start_time, d.status, d.return_message
  from cron.job_run_details d
  join cron.job j on j.jobid = d.jobid
 where j.jobname in ('email-fila-de-hora-em-hora', 'email-fila-convites-da-compra')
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
-- select cron.unschedule('email-fila-convites-da-compra');

-- Para parar TUDO na hora, inclusive o botão da tela, sem desligar o agendador:
-- pause a fila por 24 horas. Travar o envio em massa na tela não basta, porque a
-- lista de teste continua recebendo.
-- select calendario.email_fila_pausar(1440, 'Pausa manual pelo SQL Editor');

-- Apagar os segredos do Vault (só depois de desligar o agendador):
-- delete from vault.secrets where name in ('email_fila_url', 'email_fila_secret');


-- ── F. O convite automático das compras ───────────────────────────────────────
-- Nasce desligado (convites_desde nulo). Ligar vale para as compras feitas dali
-- em diante: compra anterior não recebe nada sozinha. Desligar e ligar de novo
-- move o corte, e as compras feitas enquanto estava desligado ficam de fora.
-- update calendario.email_config set convites_desde = now(), atualizado_em = now()
--  where id and convites_desde is null;
-- Desligar:
-- update calendario.email_config set convites_desde = null, atualizado_em = now() where id;
-- Conferir:
select convites_desde from calendario.email_config;

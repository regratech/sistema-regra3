-- ════════════════════════════════════════════════════════════════════════════
-- Agendador da busca de ofertas no Guru (Edge Function guru-ofertas)
-- ════════════════════════════════════════════════════════════════════════════
--
-- NÃO É MIGRAÇÃO. Fica fora de supabase/migrations de propósito: ligar o
-- agendador é o passo que faz o sistema chamar a API do Guru sozinho, e isso
-- só acontece na publicação, com o dono olhando. Rodar à mão, bloco a bloco, no
-- SQL Editor do Supabase.
--
-- ROTEIRO ÚNICO DA PUBLICAÇÃO (revisão final de 05/10/2026), NESTA ORDEM:
--   1. aplicar a migração 20261005200000_ofertas_antes_da_venda.sql
--      (MCP apply_migration ou SQL Editor);
--   2. bloco B (o Vault): cria o endereço e o segredo aleatório;
--   3. publicar a função guru-ofertas COM verify_jwt DESLIGADO:
--        . pelo MCP: deploy_edge_function com name 'guru-ofertas',
--          entrypoint_path 'index.ts', o arquivo
--          supabase/functions/guru-ofertas/index.ts e verify_jwt: false. O
--          MCP NÃO lê o supabase/config.toml e o padrão dele é verify_jwt
--          true: publicada assim, o botão da tela funciona (manda o JWT do
--          admin) mas o agendador leva 401 do gateway em toda rodada;
--        . pelo CLI (supabase functions deploy guru-ofertas), que lê o
--          config.toml, onde já está verify_jwt = false;
--      Conferir com o MCP list_edge_functions (ou no painel, Edge Functions)
--      que guru-ofertas está com verify_jwt false ANTES do passo 4;
--   4. a primeira busca, à mão, em duas partes:
--      4a. bloco D1, o ENSAIO (não grava nada): a resposta precisa vir com
--          "ok":true, "gravaria":true, ofertas_que_casam_com_vendas na casa das
--          centenas (357 ofertas do Guru com venda em 05/10/2026) e
--          ofertas_ativas maior que zero. Olhar também sem_venda_por_idade
--          (ate_30_dias são as que vão ganhar o selo Nova; ate_60_dias as que
--          vão aparecer sem selo) e produtos_recusados. Se casar zero, ou se
--          ofertas_ativas vier zero (o is_active das ofertas sem valor, como o
--          dos produtos), PARAR e falar com o dono antes de seguir;
--      4b. bloco D2, a busca de verdade (grava em guru_ofertas e
--          guru_produtos). Conferir a resposta e as contagens do bloco D3 e
--          relatar ao dono ofertas_novas, ofertas_ignoradas e
--          produtos_ignorados;
--   5. bloco C (ligar o agendador). A partir daqui a dica da tela ("a cada 10
--      minutos") é verdade;
--   6. publicar o site (commit com autor regratech e o e-mail noreply do
--      GitHub, senão a Vercel bloqueia o deploy), logo depois do passo 5.
--      Entre o passo 4b e o site, o site antigo mostra as ofertas sem venda
--      com "0 vendas pagas" no fim da lista e o diálogo do grupo as lista:
--      funciona, só sem o selo e sem o filtro "Sem vendas".
--
-- O SEGREDO NÃO EXISTE EM LUGAR NENHUM FORA DO VAULT. Não dá para criar
-- segredo de ambiente na Edge Function nesta entrega, então o valor nasce
-- aleatório dentro do próprio bloco B (ninguém precisa ver nem copiar). O cron
-- manda o cabeçalho x-ofertas-secret e a função pergunta ao banco pela RPC
-- calendario.guru_ofertas_segredo_confere (só service_role), que compara com
-- o Vault. Trocar o segredo é só o update do bloco B: a função não muda.
--
-- HORÁRIO: de 10 em 10 minutos nos minutos 9, 19, 29, 39, 49 e 59
-- ('9-59/10 * * * *'), fora do minuto 7 do email-fila, dos minutos 1, 6, 11 e
-- assim por diante (convites da compra) e dos minutos 3, 13, 23 e assim por
-- diante (vigia do WhatsApp). A tela diz "a cada 10 minutos" na dica da aba
-- Ofertas: mudar o horário pede mudar a dica junto.
--
-- CUSTO: cerca de 141 chamadas à API do Guru por rodada (3 páginas de produtos
-- e uma de ofertas por produto, contagem de 05/10/2026), umas 20 mil por dia.
-- O limite do Guru é de 360 por minuto por conta e a função anda a no máximo
-- 240 por minuto, mas divide o limite com o guru-processador e o
-- guru-importar. Com o botão "Atualizar ofertas" na tela, meia em meia hora
-- ('9,39 * * * *') também serve se o dono preferir; trocar a dica da tela
-- junto.
--
-- DESFAZER: bloco E (desliga o cron e apaga os segredos), depois o ROLLBACK
-- da migração, depois o site. A função pode ficar (sem o segredo ela responde
-- 503 ao agendador; sem as RPCs responde banco_antigo).


-- ── A. Extensões ─────────────────────────────────────────────────────────────
-- Já instaladas (conferido em 05/10/2026); pgcrypto está no schema extensions.
create extension if not exists pg_cron;
create extension if not exists pg_net;


-- ── B. Segredos no Vault (os dois de uma vez; passo 2) ───────────────────────
-- O comando do cron fica gravado em cron.job, que qualquer um com acesso ao
-- banco lê. Por isso o segredo mora no Vault e o comando só o busca na hora.
-- O endereço não é segredo, mas fica junto para o comando não ter nada fixo.
select vault.create_secret(
  'https://gfdabsaqhsupikvpcbge.supabase.co/functions/v1/guru-ofertas',
  'guru_ofertas_url',
  'Endereço da Edge Function guru-ofertas, chamada pelo agendador'
);
select vault.create_secret(
  encode(extensions.gen_random_bytes(32), 'hex'),
  'guru_ofertas_secret',
  'Segredo do agendador da guru-ofertas (cabeçalho x-ofertas-secret). Só o banco conhece: a função confere pela RPC guru_ofertas_segredo_confere'
);

-- Para trocar o segredo depois (não precisa mexer na função):
-- select vault.update_secret(
--   (select id from vault.secrets where name = 'guru_ofertas_secret'),
--   encode(extensions.gen_random_bytes(32), 'hex')
-- );


-- ── C. Ligar o agendador (passo 5, depois do ensaio e da primeira busca) ─────
-- timeout_milliseconds: o padrão do pg_net é 5 s e a busca leva de 35 a 50 s
-- (até 120 s no pior caso). Com o padrão a resposta se perderia e a
-- conferência (bloco D) mostraria erro de tempo em toda execução.
-- Rodar de novo com o mesmo nome só atualiza o agendamento, não duplica.
select cron.schedule(
  'guru-ofertas',
  '9-59/10 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'guru_ofertas_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-ofertas-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'guru_ofertas_secret')
    ),
    body := jsonb_build_object('modo', 'sincronizar', 'origem', 'agendador'),
    timeout_milliseconds := 150000
  ) as request_id;
  $$
);


-- ── D. Conferir ──────────────────────────────────────────────────────────────

-- D1. O ENSAIO (passo 4a): lê o Guru inteiro e responde só os números, SEM
-- gravar nada e sem pegar a trava. Usa o mesmo segredo do agendador (a função
-- aceita o ensaio pelo segredo ou pelo login de um admin). A resposta aparece
-- na consulta do net._http_response abaixo, em até 2 minutos, com o id que
-- este comando devolve.
-- select net.http_post(
--   url := (select decrypted_secret from vault.decrypted_secrets where name = 'guru_ofertas_url'),
--   headers := jsonb_build_object(
--     'Content-Type', 'application/json',
--     'x-ofertas-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'guru_ofertas_secret')
--   ),
--   body := jsonb_build_object('modo', 'sincronizar', 'ensaio', true, 'origem', 'agendador'),
--   timeout_milliseconds := 150000
-- ) as request_id;

-- D2. A PRIMEIRA BUSCA DE VERDADE (passo 4b), sem esperar o horário. Grava em
-- guru_ofertas (linhas 'api' novas; nas que já existem só nome, ativa, datas
-- da plataforma, valor e link) e em guru_produtos (os produtos que faltam).
-- Nunca grava grupo, vencimento nem nada que dê ou tire acesso.
-- select net.http_post(
--   url := (select decrypted_secret from vault.decrypted_secrets where name = 'guru_ofertas_url'),
--   headers := jsonb_build_object(
--     'Content-Type', 'application/json',
--     'x-ofertas-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'guru_ofertas_secret')
--   ),
--   body := jsonb_build_object('modo', 'sincronizar', 'origem', 'agendador'),
--   timeout_milliseconds := 150000
-- ) as request_id;

-- D3. As consultas.

-- O agendamento existe e está ativo?
select jobid, jobname, schedule, active
  from cron.job
 where jobname = 'guru-ofertas';

-- As últimas execuções do cron (status "succeeded" só diz que o POST foi feito).
select d.start_time, d.status, d.return_message
  from cron.job_run_details d
  join cron.job j on j.jobid = d.jobid
 where j.jobname = 'guru-ofertas'
 order by d.start_time desc
 limit 10;

-- A resposta da função (contagens, sem dado de cliente). O pg_net guarda as
-- respostas só por algumas horas. O corpo inteiro (o ensaio passa de 300
-- caracteres): para um pedido só, troque o order by por "where id = <o id
-- que o net.http_post devolveu>".
--   401 com {"erro":"Não autorizado."} = o segredo que chegou é diferente do
--         Vault (o comando lê o nome errado, ou o segredo foi trocado no meio
--         de uma rodada);
--   401 SEM o campo "erro" (o corpo fala em authorization header ou em JWT) =
--         quem recusou foi o gateway: a função foi publicada com verify_jwt
--         ligado. Publicar de novo com verify_jwt: false (passo 3); o segredo
--         está certo, não troque;
--   503 = o segredo guru_ofertas_secret não está no Vault (bloco B);
--   404 = a função guru-ofertas não está publicada;
--   200 com "codigo":"guru_recusou" = o token do Guru morreu: gere outro no
--         Guru e troque o segredo GURU_API_TOKEN das Edge Functions;
--   200 com "codigo":"banco_antigo" = falta a migração 20261005200000;
--   200 com "codigo":"ocupado" = a rodada anterior (ou o botão) ainda estava
--         rodando; a trava vence sozinha em 3 minutos;
--   200 com "codigo":"erro" e a frase de ofertas que não casaram com venda =
--         os ids da API não batem com os das vendas: nada foi gravado, NÃO
--         ligue o agendador.
select id, created, status_code, timed_out, error_msg, left(content::text, 2000) as resposta
  from net._http_response
 order by created desc
 limit 5;

-- O estado da última busca (o mesmo que a tela mostra no botão). O
-- ultimo_resumo traz os números inteiros: ofertas_novas, ofertas_ignoradas,
-- produtos_ignorados, leitura_completa, produtos_recusados e o resto.
select ultima_em, ultima_completa, ultima_origem, ultimo_resumo,
       ultimo_erro, ultimo_erro_em, rodando_desde, rodando_por
  from calendario.guru_ofertas_sincronizacao;

-- As contagens para relatar ao dono antes de ligar o agendador (passo 4b):
-- quantas linhas cada fonte tem, quantas têm venda, quantas aparecem na aba
-- sem venda (a mesma regra do catálogo, que pede login de admin e por isso não
-- roda aqui direto; desde 06/10/2026 a oferta fica por grupo ou validade em
-- dias, migração 20261006230000) e quantas delas ganham o selo Nova.
select o.fonte,
       count(*) as linhas,
       count(*) filter (where o.ativa) as ativas,
       count(*) filter (where c.oferta_id is not null) as com_venda,
       count(*) filter (where c.oferta_id is null
                          and (o.group_id is not null
                               or o.duracao_dias is not null
                               or (o.ativa and (o.fonte <> 'api'
                                   or calendario.guru_oferta_recente(o.criada_na_plataforma, o.alterada_na_plataforma)))))
         as aparecem_sem_venda,
       -- A data do selo: a de criação na plataforma; sem ela, a de entrada
       -- aqui (menos na linha da busca no Guru), a mesma regra da tela. A
       -- alteração no Guru não conta desde 06/10/2026 (migração 20261006170000).
       count(*) filter (where c.oferta_id is null and o.ativa
                          and calendario.guru_oferta_nova(
                                coalesce(o.criada_na_plataforma,
                                         case when o.fonte <> 'api' then o.criado_em end), null))
         as com_selo_nova,
       count(*) filter (where c.oferta_id is null and o.fonte = 'api' and o.ativa
                          and not calendario.guru_oferta_recente(o.criada_na_plataforma, o.alterada_na_plataforma)
                          and o.group_id is null and o.duracao_dias is null)
         as escondidas_por_idade
  from calendario.guru_ofertas o
  left join calendario.guru_ofertas_com_venda() c on c.oferta_id = o.oferta_id
 group by o.fonte
 order by o.fonte;


-- ── E. Desligar ──────────────────────────────────────────────────────────────
-- Para a busca automática. O botão "Atualizar ofertas" da tela continua
-- funcionando (ele usa o login do admin, não o segredo).
-- select cron.unschedule('guru-ofertas');

-- Apagar os segredos do Vault (só depois de desligar o agendador; sem eles a
-- função responde 503 ao agendador e o botão continua funcionando):
-- delete from vault.secrets where name in ('guru_ofertas_url', 'guru_ofertas_secret');

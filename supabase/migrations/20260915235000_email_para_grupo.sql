-- Envio de e-mail para um grupo de acesso, com fila e trava de cliente real.
--
-- DECISÃO DO DONO (15/09/2026)
--   1. Em Configurações, Grupos de acesso, a lista de quem está num grupo ganha
--      "Enviar e-mail". Recebem só os DONOS das contas (membro de equipe nunca),
--      dentro do filtro da lista (vigentes, vencidos ou todos).
--   2. A mensagem é escolhida entre as prontas: um COMUNICADO que o admin escreve
--      (nome, assunto, texto, na moldura dos e-mails do sistema, com variáveis) ou
--      a mensagem de ACESSO (sem senha recebe o convite para criar a senha; com
--      senha recebe o aviso de acesso ampliado). É o aviãozinho, só que para vários.
--   3. O Resend grátis manda 100 por dia e 3.000 por mês, divididos com os e-mails
--      de senha. Por isso nada sai na hora: a tela cria um LOTE e a Edge Function
--      `email-fila` manda aos poucos, de hora em hora (pg_cron, ligado só na
--      publicação: supabase/agendador/email-fila.sql), guardando uma reserva para
--      os e-mails de senha.
--
-- A TRAVA. Regra da casa: nada sai para cliente real até o dono testar e aprovar.
-- A trava mora NO BANCO e não só na tela: enquanto `email_config.massa_liberada`
-- for falso, o lote nasce em modo 'teste' com só os endereços da lista de teste
-- e a fila (email_fila_pegar) só entrega item de lote 'teste' cujo endereço está
-- na lista ATUAL, mesmo depois de liberar: lote de teste nunca vira envio real.
-- Tirar um endereço da lista bloqueia os pendentes dele nos lotes de teste
-- (email_config_salvar). Liberar exige digitar a frase LIBERAR ENVIO
-- (email_massa_liberar). Travar de novo vale na hora para tudo que ainda não
-- saiu. A Edge Function confere de novo antes de chamar o provedor.
--
-- O QUE ESTE ARQUIVO CRIA OU MUDA
--   1. calendario.email_config                  linha única: trava, lista de teste, cota, pausa
--   2. calendario.email_comunicados             as mensagens prontas (tela, admin)
--   3. calendario.email_lotes                   um envio para um grupo
--      calendario.email_lote_destinatarios      a fila: uma linha por pessoa do lote
--   4. calendario.email_envios                  origem 'grupo' e coluna lote_id
--   5. calendario.email_cota_usados()           interna: quanto o provedor já contou
--      calendario.email_cota_disponivel()       interna: quanto a fila ainda pode mandar
--      calendario.email_grupo_candidatos(...)   interna: quem do grupo recebe (ou por que não)
--   6. telas (admin): email_grupo_previa, email_lote_criar, email_lote_pausar,
--      email_lote_retomar, email_lote_cancelar, email_listar_lotes,
--      email_lote_destinatarios_listar, email_config_ler, email_config_salvar,
--      email_massa_liberar
--   7. servidor (email-fila): email_fila_pegar, email_fila_conferir,
--      email_fila_marcar_chamada, email_fila_concluir, email_fila_destravar,
--      email_fila_pausar, email_fila_devolucao_24h
--
-- Os nomes dos campos jsonb são os que src/lib/email-grupo.ts lê. As regras dos
-- CHECKs de email_comunicados são as de validarComunicado (src/lib/email-envio.ts).
--
-- ORDEM: depois de 20260914190000_emails_pelo_sistema (email_envios) e de
-- 20260915100000_emails_validacao (email_bloqueio_ativo, email_acesso_da_conta,
-- situações 'bloqueado' e 'devolvido', motivo_codigo, funcionalidades_com_tela).
-- Não depende das migrações de ordem das ações. email_acesso_da_conta só é
-- definida em 20260915100000_emails_validacao; a 20260916121000
-- (status_de_acesso_vencido) não mexe nela, só alinhou meu_status_de_acesso e
-- meu_acesso à mesma regra. Por isso a ordem entre esta e a 20260916121000 não
-- importa.
--
-- NADA AQUI MANDA E-MAIL, CRIA CONTA OU MEXE NO AUTH.

-- Espera por trava com teto: o ALTER em email_envios (seção 4) não pode ficar
-- parado para sempre atrás de uma transação aberta. Enquanto ele espera, quem
-- for usar a tabela (a auditoria dos e-mails de senha) espera atrás dele.
-- Passados 5 s a migração falha e pode ser rodada de novo. SET LOCAL só vale
-- dentro de uma transação (a migração roda numa); fora dela não faz nada.
set local lock_timeout = '5s';

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. A CONFIGURAÇÃO DO ENVIO EM MASSA
-- ═══════════════════════════════════════════════════════════════════════════
-- Uma linha só (id sempre true). Quem muda é a tela (pelas RPCs da seção 6) e o
-- servidor, pela pausa automática (email_fila_pausar).
--
--   massa_liberada        falso = só a lista de teste recebe (a trava)
--   emails_de_teste       endereços normalizados que recebem com a trava fechada
--   cota_24h, cota_mensal o limite do Resend grátis (janela de 24 h e mês)
--   reserva_transacional  quanto da cota diária fica para os e-mails de senha
--   reserva_mensal        o mesmo, no mês
--   por_execucao          teto de itens que UMA RODADA da fila reserva (a Edge Function
--                         soma o que já reservou na rodada e pede só o que falta;
--                         email_fila_pegar também não passa dele numa chamada)
--   limite_devolucao_pct  acima disto (com 20 envios ou mais em 24 h) a fila pausa
--   pausado_ate           a fila não pega nada até esta hora
--
-- As reservas ficam menores que as cotas para a conta dos dias previstos nunca
-- dividir por zero.
create table if not exists calendario.email_config (
  id                   boolean primary key default true,
  massa_liberada       boolean not null default false,
  emails_de_teste      text[] not null default '{}',
  cota_24h             integer not null default 100,
  reserva_transacional integer not null default 30,
  cota_mensal          integer not null default 3000,
  reserva_mensal       integer not null default 600,
  por_execucao         integer not null default 20,
  limite_devolucao_pct numeric not null default 4,
  pausado_ate          timestamptz,
  pausa_motivo         text,
  liberado_por         uuid,
  liberado_em          timestamptz,
  atualizado_em        timestamptz not null default now(),
  atualizado_por       uuid,
  constraint email_config_linha_unica check (id),
  constraint email_config_cota_24h_valida check (cota_24h > 0),
  constraint email_config_reserva_valida check (reserva_transacional >= 0),
  constraint email_config_reserva_menor_que_cota check (reserva_transacional < cota_24h),
  constraint email_config_cota_mensal_valida check (cota_mensal > 0 and reserva_mensal >= 0 and reserva_mensal < cota_mensal),
  constraint email_config_por_execucao_valida check (por_execucao between 1 and 100),
  constraint email_config_limite_devolucao_valido check (limite_devolucao_pct > 0)
);

comment on table calendario.email_config is
  'Linha única do envio em massa: trava de cliente real (massa_liberada), lista de teste, cota do provedor e pausa da fila.';

comment on column calendario.email_config.por_execucao is
  'Teto de itens que uma rodada da fila (uma chamada da Edge Function email-fila) reserva no total, somando todas as idas ao banco.';

insert into calendario.email_config (id) values (true) on conflict (id) do nothing;

alter table calendario.email_config enable row level security;

-- Admin só lê. Mudar passa pelas RPCs, que validam e carimbam quem mudou.
drop policy if exists email_config_admin_le on calendario.email_config;
create policy email_config_admin_le on calendario.email_config
  for select
  to authenticated
  using ((select calendario.has_role((select auth.uid()), 'admin'::calendario.app_role)));

revoke all on calendario.email_config from public, anon, authenticated, service_role;
grant select on calendario.email_config to authenticated;
-- O servidor também só lê (lerConfig da email-fila): a pausa automática passa
-- por email_fila_pausar, que é security definer.
grant select on calendario.email_config to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. OS COMUNICADOS
-- ═══════════════════════════════════════════════════════════════════════════
-- Mensagem pronta escrita pelo admin. O texto vai inteiro para todo mundo do
-- grupo e fica guardado na auditoria, por isso NUNCA leva credencial: só as
-- variáveis {{ .Nome }}, {{ .PrimeiroNome }}, {{ .Email }} e {{ .SiteURL }}, e
-- nenhum link com token. Os CHECKs são as mesmas regras de validarComunicado:
-- a tela avisa antes, o banco recusa se alguém passar por fora.
--
-- Sobra de `{{` depois de tirar as variáveis permitidas é recusada e não só a
-- variável desconhecida: `{{ nome }}` sem o ponto sairia cru no e-mail.
--
-- Sem DELETE: comunicado sai de uso arquivando (arquivado_em). O lote guarda a
-- CÓPIA do texto, então editar ou arquivar não muda envio já criado.
create table if not exists calendario.email_comunicados (
  id             uuid primary key default gen_random_uuid(),
  nome           text not null,
  assunto        text not null,
  texto          text not null,
  com_botao      boolean not null default true,
  criado_em      timestamptz not null default now(),
  criado_por     uuid default auth.uid(),
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid,
  arquivado_em   timestamptz,
  constraint email_comunicados_nome_valido check (char_length(btrim(nome)) between 1 and 80),
  constraint email_comunicados_assunto_valido check (char_length(btrim(assunto)) between 1 and 150),
  constraint email_comunicados_texto_valido check (char_length(btrim(texto)) between 1 and 10000),
  constraint email_comunicados_variaveis_conhecidas check (
    regexp_replace(assunto, '\{\{\s*\.(Nome|PrimeiroNome|Email|SiteURL)\s*\}\}', '', 'g') !~ '\{\{'
    and regexp_replace(texto, '\{\{\s*\.(Nome|PrimeiroNome|Email|SiteURL)\s*\}\}', '', 'g') !~ '\{\{'),
  constraint email_comunicados_sem_credencial check (
    assunto !~* 'token(_hash)?(=|%3d)[a-z0-9_.-]{20,}'
    and texto !~* 'token(_hash)?(=|%3d)[a-z0-9_.-]{20,}')
);

comment on table calendario.email_comunicados is
  'Mensagens prontas para envio a grupos (Configurações, E-mails, Comunicados). Sem credencial; arquiva em vez de apagar.';

-- O carimbo é do banco: a hora e o autor que o navegador mandar não valem.
--   INSERT  criado_em e atualizado_em agora, criado_por quem está logado,
--           nunca nasce arquivado;
--   UPDATE  criado_em e criado_por não mudam; atualizado_em e atualizado_por
--           carimbados; arquivar grava a hora do banco e um arquivado segue
--           com a hora em que foi arquivado até ser desarquivado (nulo).
-- Não é security definer: só mexe na linha que o próprio admin grava.
create or replace function calendario.email_comunicados_carimbo()
returns trigger
language plpgsql
set search_path to 'calendario', 'public'
as $$
begin
  if tg_op = 'INSERT' then
    new.criado_em      := now();
    new.criado_por     := auth.uid();
    new.atualizado_em  := now();
    new.atualizado_por := null;
    new.arquivado_em   := null;
  else
    new.criado_em      := old.criado_em;
    new.criado_por     := old.criado_por;
    new.atualizado_em  := now();
    new.atualizado_por := auth.uid();
    if old.arquivado_em is null and new.arquivado_em is not null then
      new.arquivado_em := now();
    elsif old.arquivado_em is not null and new.arquivado_em is not null then
      new.arquivado_em := old.arquivado_em;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function calendario.email_comunicados_carimbo() from public, anon, authenticated, service_role;

drop trigger if exists email_comunicados_carimbo on calendario.email_comunicados;
create trigger email_comunicados_carimbo
  before insert or update on calendario.email_comunicados
  for each row execute function calendario.email_comunicados_carimbo();

create index if not exists email_comunicados_atualizado_em_idx
  on calendario.email_comunicados (atualizado_em desc);

alter table calendario.email_comunicados enable row level security;

-- Admin lê, cria e edita pela tabela (src/lib/email-grupo.ts). Sem grant de
-- DELETE, a política FOR ALL não abre apagar.
drop policy if exists email_comunicados_admin on calendario.email_comunicados;
create policy email_comunicados_admin on calendario.email_comunicados
  for all
  to authenticated
  using ((select calendario.has_role((select auth.uid()), 'admin'::calendario.app_role)))
  with check ((select calendario.has_role((select auth.uid()), 'admin'::calendario.app_role)));

revoke all on calendario.email_comunicados from public, anon, authenticated, service_role;
grant select, insert, update on calendario.email_comunicados to authenticated;
grant select on calendario.email_comunicados to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. OS LOTES E A FILA
-- ═══════════════════════════════════════════════════════════════════════════
-- Um lote é um clique em "Criar envio". Guarda CÓPIAS (nome do grupo, nome da
-- mensagem, assunto, texto, botão) do momento da criação: a tela de
-- acompanhamento e a fila não dependem de o grupo ou o comunicado continuarem
-- iguais. `comunicado_id` sem chave estrangeira pelo mesmo motivo.
--
--   modo      'teste' quando nasceu com a trava fechada, 'real' quando liberado
--   situacao  ativo      a fila manda
--             pausado    a fila não pega; retomar volta a ativo
--             cancelado  os pendentes viraram 'cancelado'
--             concluido  nada pendente nem saindo
--   total     quantos destinatários o lote tem
--
-- Sem chave estrangeira para auth.users em criado_por e cancelado_por, como em
-- email_envios: apagar a conta de um admin não apaga a história.
create table if not exists calendario.email_lotes (
  id            uuid primary key default gen_random_uuid(),
  criado_em     timestamptz not null default now(),
  criado_por    uuid not null,
  group_id      uuid not null,
  group_nome    text not null,
  filtro        text not null,
  mensagem      text not null,
  comunicado_id uuid,
  nome_mensagem text not null,
  assunto       text,
  texto         text,
  com_botao     boolean,
  modo          text not null,
  situacao      text not null default 'ativo',
  total         integer not null,
  atualizado_em timestamptz not null default now(),
  pausado_em    timestamptz,
  cancelado_em  timestamptz,
  cancelado_por uuid,
  concluido_em  timestamptz,
  constraint email_lotes_filtro_valido check (filtro in ('vigentes', 'vencidos', 'todos')),
  constraint email_lotes_mensagem_valida check (mensagem in ('comunicado', 'acesso')),
  constraint email_lotes_modo_valido check (modo in ('teste', 'real')),
  constraint email_lotes_situacao_valida check (situacao in ('ativo', 'pausado', 'cancelado', 'concluido')),
  constraint email_lotes_total_valido check (total >= 0),
  -- Comunicado leva a cópia inteira; acesso não leva nada (o modelo vem de
  -- email_modelos na hora de mandar).
  constraint email_lotes_copia_do_comunicado check (
    (mensagem = 'comunicado' and assunto is not null and texto is not null and com_botao is not null)
    or (mensagem = 'acesso' and assunto is null and texto is null and com_botao is null)),
  -- A mesma rede de segurança de email_comunicados, para a cópia.
  constraint email_lotes_sem_credencial check (
    coalesce(assunto, '') !~* 'token(_hash)?(=|%3d)[a-z0-9_.-]{20,}'
    and coalesce(texto, '') !~* 'token(_hash)?(=|%3d)[a-z0-9_.-]{20,}')
);

comment on table calendario.email_lotes is
  'Um envio para um grupo de acesso, com a cópia da mensagem do momento da criação. A fila anda em email_lote_destinatarios.';

create index if not exists email_lotes_criado_em_idx
  on calendario.email_lotes (criado_em desc, id desc);

alter table calendario.email_lotes enable row level security;

drop policy if exists email_lotes_admin_le on calendario.email_lotes;
create policy email_lotes_admin_le on calendario.email_lotes
  for select
  to authenticated
  using ((select calendario.has_role((select auth.uid()), 'admin'::calendario.app_role)));

revoke all on calendario.email_lotes from public, anon, authenticated, service_role;
grant select on calendario.email_lotes to authenticated;
grant select, insert, update on calendario.email_lotes to service_role;

-- Uma linha por pessoa do lote. É a fila.
--
-- `situacao`:
--   pendente   espera a vez (a partir de coalesce(proxima_em, criado_em))
--   enviando   a fila pegou (reservado_em); `chamou_provedor_em` marca que o
--              pedido ao provedor começou e a mensagem pode ter saído
--   enviado    o provedor aceitou
--   falhou     o provedor recusou
--   bloqueado  o sistema recusou antes do provedor (motivo_codigo diz por quê)
--   incerto    caiu no meio do pedido ao provedor: pode ter saído e não se
--              reenvia sozinho (um convite novo invalidaria o link anterior)
--   cancelado  o lote foi cancelado antes da vez
--
-- `erros` conta só as tentativas que terminaram em erro interno (motivo
-- 'erro_interno'): é ele que corta o item em 'falhou'. `tentativas` não serve
-- para isso porque sobe a cada reserva (adiamento por cota, link recente, sobra
-- da rodada).
--
-- `sem_resposta_desde` é a hora da PRIMEIRA vez que o provedor não respondeu
-- (tempo ou rede). O comunicado volta à fila com a mesma chave de idempotência,
-- que o Resend só reconhece por 24 horas: passado esse prazo, mandar de novo
-- poderia duplicar, então a fila marca 'incerto' em vez de chamar.
--
-- O link de acesso NUNCA é gravado aqui: só `link_tipo`.
create table if not exists calendario.email_lote_destinatarios (
  id                 uuid primary key default gen_random_uuid(),
  lote_id            uuid not null references calendario.email_lotes (id) on delete restrict,
  ordem              integer not null,
  user_id            uuid not null,
  email              text not null,
  nome               text,
  criado_em          timestamptz not null default now(),
  situacao           text not null default 'pendente',
  modelo_usado       text,
  link_tipo          text,
  tentativas         integer not null default 0,
  erros              integer not null default 0,
  proxima_em         timestamptz,
  reservado_em       timestamptz,
  chamou_provedor_em timestamptz,
  sem_resposta_desde timestamptz,
  provedor_id        text,
  erro               text,
  motivo_codigo      text,
  enviado_em         timestamptz,
  atualizado_em      timestamptz not null default now(),
  constraint email_lote_destinatarios_email_normalizado check (email = lower(email) and email !~ '\s' and strpos(email, '@') > 1),
  constraint email_lote_destinatarios_situacao_valida check (situacao in (
    'pendente', 'enviando', 'enviado', 'falhou', 'bloqueado', 'incerto', 'cancelado')),
  constraint email_lote_destinatarios_motivo_codigo_formato check (motivo_codigo is null or motivo_codigo ~ '^[a-z_]{1,40}$'),
  constraint email_lote_destinatarios_contadores_validos check (tentativas >= 0 and erros >= 0),
  constraint email_lote_destinatarios_lote_user_unico unique (lote_id, user_id),
  constraint email_lote_destinatarios_lote_email_unico unique (lote_id, email)
);

comment on table calendario.email_lote_destinatarios is
  'A fila do envio para grupos: uma linha por pessoa de cada lote, com a situação do envio. Nunca guarda o link de acesso.';

-- A fila procura as pendentes que já podem sair; o destravar procura as presas
-- em 'enviando'. As duas listas são pequenas perto da tabela.
create index if not exists email_lote_destinatarios_pendentes_idx
  on calendario.email_lote_destinatarios ((coalesce(proxima_em, criado_em)))
  where situacao = 'pendente';
create index if not exists email_lote_destinatarios_enviando_idx
  on calendario.email_lote_destinatarios (reservado_em)
  where situacao = 'enviando';
-- Quem já está na fila de outro lote (exclusão 'ja_na_fila' de
-- email_grupo_candidatos) e os enviados que a cota confere.
create index if not exists email_lote_destinatarios_na_fila_idx
  on calendario.email_lote_destinatarios (user_id)
  where situacao in ('pendente', 'enviando');
create index if not exists email_lote_destinatarios_enviados_idx
  on calendario.email_lote_destinatarios (enviado_em)
  where situacao = 'enviado';

alter table calendario.email_lote_destinatarios enable row level security;

drop policy if exists email_lote_destinatarios_admin_le on calendario.email_lote_destinatarios;
create policy email_lote_destinatarios_admin_le on calendario.email_lote_destinatarios
  for select
  to authenticated
  using ((select calendario.has_role((select auth.uid()), 'admin'::calendario.app_role)));

revoke all on calendario.email_lote_destinatarios from public, anon, authenticated, service_role;
grant select on calendario.email_lote_destinatarios to authenticated;
grant select, insert, update on calendario.email_lote_destinatarios to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. A AUDITORIA GANHA A ORIGEM 'grupo' E O LOTE
-- ═══════════════════════════════════════════════════════════════════════════
-- `origem` 'grupo': envio para grupo (email-fila). A lista inteira, na mesma
-- ordem de ORIGENS_DE_EMAIL em src/lib/email-envio.ts (o teste
-- src/test/email-envio.test.ts lê a linha do CHECK desta migração).
--
-- `lote_id` liga a linha da auditoria ao lote, para a tela contar as devoluções
-- do lote. Sem chave estrangeira: a auditoria não depende de o lote existir.
alter table calendario.email_envios
  add column if not exists lote_id uuid;

alter table calendario.email_envios drop constraint if exists email_envios_origem_valida;
alter table calendario.email_envios
  add constraint email_envios_origem_valida check (origem in ('aviaozinho', 'convite_usuario', 'esqueci_senha', 'reenvio_envelope', 'meus_dados', 'troca_email', 'automatico', 'grupo', 'painel_supabase', 'outro'));

create index if not exists email_envios_lote_idx
  on calendario.email_envios (lote_id, criado_em desc)
  where lote_id is not null;

comment on column calendario.email_envios.lote_id is
  'O lote do envio para grupo (email_lotes.id), quando a origem é grupo.';

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. FUNÇÕES INTERNAS
-- ═══════════════════════════════════════════════════════════════════════════
-- QUANTOS E-MAILS O PROVEDOR JÁ CONTOU. Janela de 24 h móvel (o limite diário
-- do Resend) e mês de calendário.
--
-- O Resend conta tudo que aceitou, inclusive o que depois voltou: por isso
-- conta as linhas da auditoria 'enviado', 'devolvido' e qualquer uma com
-- provedor_id.
--
-- A fila soma também o destinatário 'enviado' que NÃO tem linha contada na
-- auditoria (evento_id 'grupo:<id do destinatário>'): quando o provedor aceita
-- e a gravação da auditoria falha, o e-mail saiu e precisa pesar na cota. O
-- destinatário só entra na janela em que a linha dele não entrou, para nada
-- ser contado duas vezes.
--
-- Usada por email_cota_disponivel e por email_config_ler (os números da tela).
create or replace function calendario.email_cota_usados(out usados_24h integer, out usados_mes integer)
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $$
  with janela as (
    select now() - interval '24 hours'  as desde_24h,
           date_trunc('month', now())   as desde_mes
  ),
  pela_auditoria as (
    select count(*) filter (where e.criado_em > j.desde_24h)::integer  as n_24h,
           count(*) filter (where e.criado_em >= j.desde_mes)::integer as n_mes
      from calendario.email_envios e
     cross join janela j
     where e.criado_em >= least(j.desde_24h, j.desde_mes)
       and (e.situacao in ('enviado', 'devolvido') or e.provedor_id is not null)
  ),
  sem_auditoria as (
    select count(*) filter (where d.enviado_em > j.desde_24h
                              and (r.ultima is null or r.ultima <= j.desde_24h))::integer as n_24h,
           count(*) filter (where d.enviado_em >= j.desde_mes
                              and (r.ultima is null or r.ultima < j.desde_mes))::integer  as n_mes
      from calendario.email_lote_destinatarios d
     cross join janela j
      left join lateral (
        select max(e.criado_em) as ultima
          from calendario.email_envios e
         where e.evento_id = 'grupo:' || d.id::text
           and (e.situacao in ('enviado', 'devolvido') or e.provedor_id is not null)
      ) r on true
     where d.situacao = 'enviado'
       and d.enviado_em >= least(j.desde_24h, j.desde_mes)
  )
  -- O 'incerto' fica de fora de propósito: ninguém sabe se o provedor chegou a
  -- aceitar. Contá-lo encolheria a cota por um envio que talvez nem exista, e
  -- ele é raro (só acontece quando o provedor não responde).
  select pa.n_24h + sa.n_24h, pa.n_mes + sa.n_mes
    from pela_auditoria pa
   cross join sem_auditoria sa;
$$;

comment on function calendario.email_cota_usados() is
  'Interna. E-mails que o provedor já contou em 24 h e no mês: auditoria mais enviados da fila sem linha contada na auditoria.';

revoke all on function calendario.email_cota_usados() from public, anon, authenticated;
grant execute on function calendario.email_cota_usados() to service_role;

-- QUANTO A FILA AINDA PODE MANDAR AGORA.
-- Cota menos reserva, usados (email_cota_usados) e `em_voo`: os itens da fila
-- em 'enviando', que ainda não viraram linha da auditoria. A reserva fica para
-- os e-mails de senha, que não passam pela fila.
create or replace function calendario.email_cota_disponivel()
returns integer
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_cfg     calendario.email_config%rowtype;
  v_24h     integer;
  v_mes     integer;
  v_em_voo  integer;
begin
  select c.* into v_cfg from calendario.email_config c where c.id;
  if not found then
    return 0;
  end if;

  select u.usados_24h, u.usados_mes into v_24h, v_mes from calendario.email_cota_usados() u;

  select count(*)::integer into v_em_voo
    from calendario.email_lote_destinatarios d
   where d.situacao = 'enviando';

  return greatest(0, least(v_cfg.cota_24h - v_cfg.reserva_transacional - v_24h - v_em_voo,
                           v_cfg.cota_mensal - v_cfg.reserva_mensal - v_mes - v_em_voo));
end;
$$;

comment on function calendario.email_cota_disponivel() is
  'Interna. Quantos e-mails a fila ainda pode mandar agora: cota de 24 h e do mês menos reservas, usados e itens saindo.';

revoke all on function calendario.email_cota_disponivel() from public, anon, authenticated;
grant execute on function calendario.email_cota_disponivel() to service_role;

-- QUEM DO GRUPO RECEBE.
-- Uma linha por vínculo do grupo que passa no filtro e, quando `p_user_ids` vem,
-- está na lista (o cliente só ESTREITA: um id de fora do grupo não entra).
-- Mesmas junções de nome, e-mail e senha de calendario.grupo_listar_usuarios
-- (20260915212000).
--
-- `motivo` nulo = recebe. Senão, o PRIMEIRO que valer, nesta ordem:
--   membro_de_equipe        o acesso vem do dono (recebe só o dono)
--   sem_email               a conta não tem endereço
--   grupo_sem_tela          só na mensagem de acesso: ESTE grupo não abre nenhuma
--                           tela (access_groups.features sem nenhuma chave de
--                           funcionalidades_com_tela), então não dá acesso a
--                           ninguém. Vale para todas as contas do grupo
--   conta_acesso_vencido    só na mensagem de acesso: o vínculo com ESTE grupo
--                           venceu (data_fim preenchida e já passada), mesmo que
--                           a conta entre no sistema por outro grupo. Também sai
--                           da regra da conta, logo abaixo, quando o acesso que a
--                           conta tinha venceu
--   conta_sem_acesso        só na mensagem de acesso: a conta não entra em nenhuma
--                           tela do sistema agora (email_acesso_da_conta, a regra
--                           da conta, que fica por último entre as três)
--   endereco_bloqueado      o endereço está na lista de bloqueio
--   fora_da_lista_de_teste  a trava está fechada e o endereço não é de teste
--   ja_na_fila              a conta já espera ('pendente' ou 'enviando') em outro
--                           lote 'ativo' ou 'pausado' do mesmo grupo com a mesma
--                           mensagem (e, no comunicado, o mesmo comunicado): criar
--                           o envio de novo (conexão que caiu depois de gravar,
--                           caixa reaberta) mandaria duas vezes; no convite, o
--                           segundo link invalidaria o primeiro
--
-- AS TRÊS DO ACESSO (grupo_sem_tela, conta_acesso_vencido, conta_sem_acesso).
-- Decisão do dono de 16/09/2026: com o prazo vencido a pessoa não tem acesso ao
-- sistema (o app desconecta quem entra assim). A mensagem de acesso é o convite
-- para criar a senha ou o aviso de acesso ampliado e só pode sair para quem ESTE
-- grupo dá acesso agora. Por isso as duas do grupo vêm antes da regra da conta:
-- a conta pode entrar por outro grupo e mesmo assim este envio não é para ela.
-- Com o grupo com tela e o vínculo vigente, a regra da conta hoje sempre dá
-- acesso (a conta existe e membro de equipe já saiu antes); ela fica como rede
-- para o caso de email_acesso_da_conta mudar. O comunicado não passa por nenhuma
-- das três: é um aviso e não um link de entrada no sistema.
--
-- `p_mensagem` decide as exclusões do acesso e, com `p_comunicado_id`, a
-- exclusão ja_na_fila.
-- `nome` vazio quando não há nome: quem monta o e-mail escreve "cliente".
--
-- `offset 0` no fim da subconsulta: sem ele o planejador achata a subconsulta
-- na consulta de fora e troca cada `b.acesso` do CASE pela própria chamada de
-- email_acesso_da_conta (conferido com EXPLAIN VERBOSE no Postgres 17), que
-- rodaria até duas vezes por linha. Com ele a função roda uma vez por linha.
create or replace function calendario.email_grupo_candidatos(
  p_group_id      uuid,
  p_filtro        text,
  p_user_ids      uuid[],
  p_mensagem      text,
  p_comunicado_id uuid
)
returns table (
  user_id   uuid,
  email     text,
  nome      text,
  tem_senha boolean,
  motivo    text
)
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $$
#variable_conflict use_column
declare
  v_liberado boolean;
  v_teste    text[];
begin
  select c.massa_liberada, c.emails_de_teste
    into v_liberado, v_teste
    from calendario.email_config c
   where c.id;
  v_liberado := coalesce(v_liberado, false);
  v_teste := coalesce(v_teste, '{}'::text[]);

  return query
  select b.uid,
         b.endereco,
         b.nome_exibido,
         b.com_senha,
         case
           when b.membro then 'membro_de_equipe'
           when b.endereco is null then 'sem_email'
           -- As três do acesso, nesta ordem: o grupo, o vínculo com o grupo e a
           -- conta. O comunicado fica fora: é um aviso e não um link de entrada no sistema.
           when p_mensagem = 'acesso' and not b.grupo_com_tela then 'grupo_sem_tela'
           when p_mensagem = 'acesso' and b.vinculo_vencido then 'conta_acesso_vencido'
           when p_mensagem = 'acesso' and not coalesce((b.acesso ->> 'tem_acesso')::boolean, false)
             then (case when b.acesso ->> 'motivo' = 'acesso_vencido' then 'conta_acesso_vencido'
                        else 'conta_sem_acesso' end)
           when calendario.email_bloqueio_ativo(b.endereco) is not null then 'endereco_bloqueado'
           when not v_liberado and not (b.endereco = any (v_teste)) then 'fora_da_lista_de_teste'
           when b.na_fila then 'ja_na_fila'
         end::text
    from (
      select uag.user_id as uid,
             nullif(lower(btrim(coalesce(au.email, ''))), '')::text as endereco,
             coalesce(nullif(btrim(pr.name), ''), nullif(btrim(au.raw_user_meta_data ->> 'nome'), ''), '')::text as nome_exibido,
             -- Conta criada pelo convite ou pela compra nasce com a marca e o
             -- app tira a marca quando a pessoa cria a senha.
             not coalesce(au.raw_user_meta_data -> 'precisa_definir_senha' = 'true'::jsonb, false) as com_senha,
             exists (select 1 from calendario.members m where m.member_user_id = uag.user_id) as membro,
             -- Este grupo abre alguma tela? A mesma conta de email_acesso_da_conta.
             (ag.features && calendario.funcionalidades_com_tela()) as grupo_com_tela,
             -- O vínculo com este grupo já venceu? O oposto de vigente do filtro abaixo.
             (uag.data_fim is not null and uag.data_fim <= now()) as vinculo_vencido,
             -- Quem entra no sistema agora. Só a mensagem de acesso usa (nulo no comunicado).
             case when p_mensagem = 'acesso' then calendario.email_acesso_da_conta(uag.user_id) end as acesso,
             exists (
               select 1
                 from calendario.email_lote_destinatarios fd
                 join calendario.email_lotes fl on fl.id = fd.lote_id
                where fd.user_id = uag.user_id
                  and fd.situacao in ('pendente', 'enviando')
                  and fl.situacao in ('ativo', 'pausado')
                  and fl.group_id = p_group_id
                  and fl.mensagem = p_mensagem
                  and (p_mensagem <> 'comunicado' or fl.comunicado_id = p_comunicado_id)
             ) as na_fila
        from calendario.user_access_groups uag
        -- Chave estrangeira com cascade: todo vínculo tem o grupo, então o join
        -- não tira ninguém (nem do comunicado).
        join calendario.access_groups ag on ag.id = uag.group_id
        join auth.users au on au.id = uag.user_id
        left join calendario.profiles pr on pr.user_id = uag.user_id
       where uag.group_id = p_group_id
         and (p_filtro = 'todos'
              or (p_filtro = 'vigentes' and (uag.data_fim is null or uag.data_fim > now()))
              or (p_filtro = 'vencidos' and uag.data_fim is not null and uag.data_fim <= now()))
         and (p_user_ids is null or uag.user_id = any (p_user_ids))
      -- Uma chamada de email_acesso_da_conta por linha (ver o comentário acima da função).
      offset 0
    ) b;
end;
$$;

comment on function calendario.email_grupo_candidatos(uuid, text, uuid[], text, uuid) is
  'Interna. As contas de um grupo dentro do filtro, com e-mail, nome, senha e o motivo de não receber (nulo = recebe).';

revoke all on function calendario.email_grupo_candidatos(uuid, text, uuid[], text, uuid) from public, anon, authenticated;
grant execute on function calendario.email_grupo_candidatos(uuid, text, uuid[], text, uuid) to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 6. FUNÇÕES DA TELA (admin)
-- ═══════════════════════════════════════════════════════════════════════════
-- A PRÉVIA do envio: quantos recebem, quem fica de fora e por quê, o modo em que
-- o lote nasceria e em quantos dias a fila termina.
-- Devolve as chaves que previaDoEnvioParaGrupo (src/lib/email-grupo.ts) lê:
--   grupo_nome      o nome do grupo hoje
--   filtro          o filtro pedido (vigentes, vencidos ou todos)
--   mensagem        comunicado ou acesso
--   nome_mensagem   o nome do comunicado ou o rótulo da mensagem de acesso
--   total           contas do grupo no filtro (e na lista, quando ela vem)
--   recebem         quantas dessas recebem (motivo nulo)
--   excluidos       quantos ficam de fora, um número por motivo de
--                   email_grupo_candidatos, na ordem dele: membro_de_equipe,
--                   sem_email, grupo_sem_tela, conta_acesso_vencido,
--                   conta_sem_acesso, endereco_bloqueado, fora_da_lista_de_teste
--                   e ja_na_fila (já esperam num envio igual). Os três do acesso
--                   só contam na mensagem de acesso. A tela lê a chave ausente
--                   como 0
--   convite         entre os que recebem, os sem senha (recebem o convite)
--   ampliado        entre os que recebem, os com senha (aviso de acesso ampliado)
--   liberado        a trava agora: verdadeiro quando o envio em massa está liberado
--   modo            o modo em que o lote nasceria: teste ou real
--   emails_de_teste a lista de teste atual
--   cota_disponivel quanto a fila ainda pode mandar agora (email_cota_disponivel)
--   por_dia         cota diária menos a reserva dos e-mails de senha
--   dias_previstos  ceil(recebem / por_dia); 0 quando ninguém recebe
--   pausado_ate     só quando a pausa ainda vale (a tela mostra o aviso)
--   amostra         até 5 que recebem, por nome (a prévia usa o primeiro)
-- Os mesmos erros de email_lote_criar, para a tela avisar antes do clique.
create or replace function calendario.email_grupo_previa(
  p_group_id      uuid,
  p_filtro        text,
  p_mensagem      text,
  p_comunicado_id uuid   default null,
  p_user_ids      uuid[] default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_grupo     text;
  v_nome_msg  text;
  v_cfg       calendario.email_config%rowtype;
  v_liberado  boolean;
  v_por_dia   integer;
  v_total     integer;
  v_recebem   integer;
  v_membro    integer;
  v_sem_email integer;
  v_sem_tela  integer;
  v_vencido   integer;
  v_sem_acesso integer;
  v_bloqueado integer;
  v_fora      integer;
  v_na_fila   integer;
  v_convite   integer;
  v_ampliado  integer;
  v_amostra   jsonb;
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas administradores podem preparar envios para grupos.' using errcode = '42501';
  end if;

  select ag.name into v_grupo from calendario.access_groups ag where ag.id = p_group_id;
  if not found then
    raise exception 'O grupo escolhido não existe.' using errcode = '22023';
  end if;
  if p_filtro is null or p_filtro not in ('vigentes', 'vencidos', 'todos') then
    raise exception 'Filtro inválido: use vigentes, vencidos ou todos.' using errcode = '22023';
  end if;
  if p_mensagem is null or p_mensagem not in ('comunicado', 'acesso') then
    raise exception 'Mensagem inválida: escolha um comunicado ou a mensagem de acesso.' using errcode = '22023';
  end if;

  if p_mensagem = 'comunicado' then
    if p_comunicado_id is null then
      raise exception 'Escolha o comunicado que vai no e-mail.' using errcode = '22023';
    end if;
    select c.nome into v_nome_msg
      from calendario.email_comunicados c
     where c.id = p_comunicado_id
       and c.arquivado_em is null;
    if not found then
      raise exception 'O comunicado escolhido não existe mais.' using errcode = '22023';
    end if;
  else
    -- O mesmo rótulo da opção no diálogo (EnviarParaGrupoDialog) e de email_lote_criar.
    v_nome_msg := 'Acesso: convite para criar a senha ou aviso de acesso ampliado';
  end if;

  select c.* into v_cfg from calendario.email_config c where c.id;
  v_liberado := coalesce(v_cfg.massa_liberada, false);
  v_por_dia := greatest(coalesce(v_cfg.cota_24h, 0) - coalesce(v_cfg.reserva_transacional, 0), 0);

  with c as materialized (
    select * from calendario.email_grupo_candidatos(p_group_id, p_filtro, p_user_ids, p_mensagem,
                                                    case when p_mensagem = 'comunicado' then p_comunicado_id end)
  )
  select count(*)::integer,
         count(*) filter (where c.motivo is null)::integer,
         count(*) filter (where c.motivo = 'membro_de_equipe')::integer,
         count(*) filter (where c.motivo = 'sem_email')::integer,
         count(*) filter (where c.motivo = 'grupo_sem_tela')::integer,
         count(*) filter (where c.motivo = 'conta_acesso_vencido')::integer,
         count(*) filter (where c.motivo = 'conta_sem_acesso')::integer,
         count(*) filter (where c.motivo = 'endereco_bloqueado')::integer,
         count(*) filter (where c.motivo = 'fora_da_lista_de_teste')::integer,
         count(*) filter (where c.motivo = 'ja_na_fila')::integer,
         count(*) filter (where c.motivo is null and not c.tem_senha)::integer,
         count(*) filter (where c.motivo is null and c.tem_senha)::integer,
         coalesce((
           select jsonb_agg(jsonb_build_object('nome', a.nome, 'email', a.email)
                            order by nullif(a.nome, '') nulls last, a.email)
             from (
               select c2.nome, c2.email
                 from c c2
                where c2.motivo is null
                order by nullif(c2.nome, '') nulls last, c2.email
                limit 5
             ) a
         ), '[]'::jsonb)
    into v_total, v_recebem, v_membro, v_sem_email, v_sem_tela, v_vencido, v_sem_acesso, v_bloqueado, v_fora,
         v_na_fila, v_convite, v_ampliado, v_amostra
    from c;

  return jsonb_build_object(
    'grupo_nome',      v_grupo,
    'filtro',          p_filtro,
    'mensagem',        p_mensagem,
    'nome_mensagem',   v_nome_msg,
    'total',           v_total,
    'recebem',         v_recebem,
    'excluidos',       jsonb_build_object(
                         'membro_de_equipe',       v_membro,
                         'sem_email',              v_sem_email,
                         'grupo_sem_tela',         v_sem_tela,
                         'conta_acesso_vencido',   v_vencido,
                         'conta_sem_acesso',       v_sem_acesso,
                         'endereco_bloqueado',     v_bloqueado,
                         'fora_da_lista_de_teste', v_fora,
                         'ja_na_fila',             v_na_fila),
    'convite',         v_convite,
    'ampliado',        v_ampliado,
    'liberado',        v_liberado,
    'modo',            case when v_liberado then 'real' else 'teste' end,
    'emails_de_teste', to_jsonb(coalesce(v_cfg.emails_de_teste, '{}'::text[])),
    'cota_disponivel', calendario.email_cota_disponivel(),
    'por_dia',         v_por_dia,
    'dias_previstos',  case when v_recebem = 0 then 0
                            else ceil(v_recebem::numeric / greatest(v_por_dia, 1))::integer end,
    'pausado_ate',     case when v_cfg.pausado_ate > now() then v_cfg.pausado_ate end,
    'amostra',         v_amostra
  );
end;
$$;

comment on function calendario.email_grupo_previa(uuid, text, text, uuid, uuid[]) is
  'Tela (admin). Prévia do envio para um grupo: quem recebe, quem fica de fora e por quê, modo teste ou real, cota e dias previstos.';

revoke all on function calendario.email_grupo_previa(uuid, text, text, uuid, uuid[]) from public, anon, service_role;
grant execute on function calendario.email_grupo_previa(uuid, text, text, uuid, uuid[]) to authenticated;

-- CRIAR O ENVIO. Tudo numa transação: o lote e os destinatários entram juntos
-- ou nada entra.
--
-- O servidor refaz a lista (email_grupo_candidatos): o que a tela mandou só
-- estreita. O modo sai da trava AGORA e a linha de email_config fica presa em
-- modo compartilhado até o fim, para um "Travar" no mesmo instante não criar um
-- lote 'real' com a trava já fechada.
--
-- Endereço repetido entre duas contas (não deveria acontecer no Auth) entra uma
-- vez só. Ordem de saída: por nome, sem nome por último.
--
-- Quem já espera num lote igual (ja_na_fila) fica de fora. Dois cliques
-- simultâneos no mesmo grupo esperam um pelo outro (trava consultiva por grupo
-- até o fim da transação): o segundo já enxerga os destinatários do primeiro e
-- não repete ninguém.
--
-- Devolve { lote_id, total, modo, dias_previstos }.
create or replace function calendario.email_lote_criar(
  p_group_id      uuid,
  p_filtro        text,
  p_mensagem      text,
  p_comunicado_id uuid   default null,
  p_user_ids      uuid[] default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_grupo     text;
  v_nome_msg  text;
  v_assunto   text;
  v_texto     text;
  v_com_botao boolean;
  v_cfg       calendario.email_config%rowtype;
  v_modo      text;
  v_por_dia   integer;
  v_lote      uuid;
  v_total     integer;
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas administradores podem criar envios para grupos.' using errcode = '42501';
  end if;

  select ag.name into v_grupo from calendario.access_groups ag where ag.id = p_group_id;
  if not found then
    raise exception 'O grupo escolhido não existe.' using errcode = '22023';
  end if;
  if p_filtro is null or p_filtro not in ('vigentes', 'vencidos', 'todos') then
    raise exception 'Filtro inválido: use vigentes, vencidos ou todos.' using errcode = '22023';
  end if;
  if p_mensagem is null or p_mensagem not in ('comunicado', 'acesso') then
    raise exception 'Mensagem inválida: escolha um comunicado ou a mensagem de acesso.' using errcode = '22023';
  end if;

  if p_mensagem = 'comunicado' then
    if p_comunicado_id is null then
      raise exception 'Escolha o comunicado que vai no e-mail.' using errcode = '22023';
    end if;
    select c.nome, c.assunto, c.texto, c.com_botao
      into v_nome_msg, v_assunto, v_texto, v_com_botao
      from calendario.email_comunicados c
     where c.id = p_comunicado_id
       and c.arquivado_em is null;
    if not found then
      raise exception 'O comunicado escolhido não existe mais.' using errcode = '22023';
    end if;
  else
    v_nome_msg := 'Acesso: convite para criar a senha ou aviso de acesso ampliado';
  end if;

  select c.* into v_cfg from calendario.email_config c where c.id for share;
  if not found then
    raise exception 'A configuração do envio em massa não existe: falta aplicar a atualização do banco.' using errcode = 'P0002';
  end if;
  v_modo := case when v_cfg.massa_liberada then 'real' else 'teste' end;
  v_por_dia := greatest(v_cfg.cota_24h - v_cfg.reserva_transacional, 1);

  -- Antes de ler os candidatos: cada comando seguinte desta função já vê o que
  -- a transação que segurava a trava gravou.
  perform pg_advisory_xact_lock(hashtextextended('email_lote_criar:' || p_group_id::text, 0));

  insert into calendario.email_lotes (
    criado_por, group_id, group_nome, filtro, mensagem, comunicado_id, nome_mensagem,
    assunto, texto, com_botao, modo, total)
  values (
    auth.uid(), p_group_id, v_grupo, p_filtro, p_mensagem,
    case when p_mensagem = 'comunicado' then p_comunicado_id end, v_nome_msg,
    v_assunto, v_texto, v_com_botao, v_modo, 0)
  returning id into v_lote;

  insert into calendario.email_lote_destinatarios (lote_id, ordem, user_id, email, nome)
  select v_lote,
         (row_number() over (order by nullif(u.nome, '') nulls last, u.email))::integer,
         u.user_id,
         u.email,
         nullif(u.nome, '')
    from (
      select distinct on (c.email) c.user_id, c.email, c.nome
        from calendario.email_grupo_candidatos(p_group_id, p_filtro, p_user_ids, p_mensagem,
                                               case when p_mensagem = 'comunicado' then p_comunicado_id end) c
       where c.motivo is null
       order by c.email, c.user_id
    ) u;
  get diagnostics v_total = row_count;

  -- A exceção desfaz o lote que acabou de entrar.
  if v_total = 0 then
    if exists (
      select 1
        from calendario.email_grupo_candidatos(p_group_id, p_filtro, p_user_ids, p_mensagem,
                                               case when p_mensagem = 'comunicado' then p_comunicado_id end) c
       where c.motivo = 'ja_na_fila'
    ) then
      raise exception 'Ninguém deste grupo recebe esta mensagem: quem receberia já está num envio igual em andamento.' using errcode = '22023';
    end if;
    raise exception 'Ninguém deste grupo recebe esta mensagem.' using errcode = '22023';
  end if;

  update calendario.email_lotes l
     set total = v_total
   where l.id = v_lote;

  return jsonb_build_object(
    'lote_id',        v_lote,
    'total',          v_total,
    'modo',           v_modo,
    'dias_previstos', ceil(v_total::numeric / v_por_dia)::integer
  );
end;
$$;

comment on function calendario.email_lote_criar(uuid, text, text, uuid, uuid[]) is
  'Tela (admin). Cria o lote de envio para um grupo com os destinatários recalculados no servidor e a cópia da mensagem. Modo teste enquanto a trava estiver fechada.';

revoke all on function calendario.email_lote_criar(uuid, text, text, uuid, uuid[]) from public, anon, service_role;
grant execute on function calendario.email_lote_criar(uuid, text, text, uuid, uuid[]) to authenticated;

-- PAUSAR, RETOMAR E CANCELAR.
-- As três prendem a linha do lote antes de mexer (a mesma ordem da fila: lote e
-- depois destinatários). Repetir o mesmo clique não dá erro: devolve a
-- situação atual.
--
-- Pausar não mexe nos destinatários: o que já está 'enviando' termina e a
-- Edge Function devolve para 'pendente' o que pegar de lote pausado.
create or replace function calendario.email_lote_pausar(p_lote_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_situacao text;
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas administradores podem pausar envios.' using errcode = '42501';
  end if;

  select l.situacao into v_situacao
    from calendario.email_lotes l
   where l.id = p_lote_id
     for no key update;
  if not found then
    raise exception 'Este envio não existe.' using errcode = 'P0002';
  end if;

  if v_situacao = 'ativo' then
    update calendario.email_lotes l
       set situacao = 'pausado', pausado_em = now(), atualizado_em = now()
     where l.id = p_lote_id;
    v_situacao := 'pausado';
  elsif v_situacao <> 'pausado' then
    raise exception 'Só dá para pausar um envio em andamento.' using errcode = '22023';
  end if;

  return jsonb_build_object('situacao', v_situacao);
end;
$$;

revoke all on function calendario.email_lote_pausar(uuid) from public, anon, service_role;
grant execute on function calendario.email_lote_pausar(uuid) to authenticated;

-- Retomar um lote cujo último item terminou durante a pausa já o conclui: a
-- fila só conclui lote 'ativo' e ele ficaria pausado para sempre.
create or replace function calendario.email_lote_retomar(p_lote_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_situacao text;
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas administradores podem retomar envios.' using errcode = '42501';
  end if;

  select l.situacao into v_situacao
    from calendario.email_lotes l
   where l.id = p_lote_id
     for no key update;
  if not found then
    raise exception 'Este envio não existe.' using errcode = 'P0002';
  end if;

  if v_situacao = 'pausado' then
    update calendario.email_lotes l
       set situacao = case when exists (
                             select 1 from calendario.email_lote_destinatarios d
                              where d.lote_id = p_lote_id and d.situacao in ('pendente', 'enviando'))
                           then 'ativo' else 'concluido' end,
           concluido_em = case when exists (
                             select 1 from calendario.email_lote_destinatarios d
                              where d.lote_id = p_lote_id and d.situacao in ('pendente', 'enviando'))
                           then null else now() end,
           pausado_em = null,
           atualizado_em = now()
     where l.id = p_lote_id
    returning l.situacao into v_situacao;
  elsif v_situacao <> 'ativo' then
    raise exception 'Só dá para retomar um envio pausado.' using errcode = '22023';
  end if;

  return jsonb_build_object('situacao', v_situacao);
end;
$$;

revoke all on function calendario.email_lote_retomar(uuid) from public, anon, service_role;
grant execute on function calendario.email_lote_retomar(uuid) to authenticated;

-- Cancelar: os pendentes viram 'cancelado'. Os que estão 'enviando' não dá para
-- segurar (o pedido ao provedor pode já ter saído): voltam em `em_andamento`
-- para a tela avisar. Cancelar de novo varre algum pendente que tenha sobrado.
-- Devolve { situacao, cancelados, em_andamento }.
create or replace function calendario.email_lote_cancelar(p_lote_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_situacao   text;
  v_cancelados integer := 0;
  v_andamento  integer := 0;
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas administradores podem cancelar envios.' using errcode = '42501';
  end if;

  select l.situacao into v_situacao
    from calendario.email_lotes l
   where l.id = p_lote_id
     for no key update;
  if not found then
    raise exception 'Este envio não existe.' using errcode = 'P0002';
  end if;
  if v_situacao = 'concluido' then
    raise exception 'Este envio já terminou: não há nada para cancelar.' using errcode = '22023';
  end if;

  if v_situacao in ('ativo', 'pausado') then
    update calendario.email_lotes l
       set situacao = 'cancelado', cancelado_em = now(), cancelado_por = auth.uid(), atualizado_em = now()
     where l.id = p_lote_id;
    v_situacao := 'cancelado';
  end if;

  update calendario.email_lote_destinatarios d
     set situacao = 'cancelado', atualizado_em = now()
   where d.lote_id = p_lote_id
     and d.situacao = 'pendente';
  get diagnostics v_cancelados = row_count;

  select count(*)::integer into v_andamento
    from calendario.email_lote_destinatarios d
   where d.lote_id = p_lote_id
     and d.situacao = 'enviando';

  return jsonb_build_object('situacao', v_situacao, 'cancelados', v_cancelados, 'em_andamento', v_andamento);
end;
$$;

revoke all on function calendario.email_lote_cancelar(uuid) from public, anon, service_role;
grant execute on function calendario.email_lote_cancelar(uuid) to authenticated;

-- A LISTA DE LOTES. Devolve { total, linhas }, mais novo primeiro.
--   p_limite 1 a 100, padrão 20;  p_offset a partir de 0
-- Contagens por situação dos destinatários, mais `devolvidos` (linhas da
-- auditoria do lote que o provedor contou que voltaram) e `proxima_saida` (a
-- vez da pendente mais cedo).
create or replace function calendario.email_listar_lotes(p_limite integer default 20, p_offset integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_limite integer := least(greatest(coalesce(p_limite, 20), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total  integer;
  v_linhas jsonb;
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas administradores podem ver os envios para grupos.' using errcode = '42501';
  end if;

  select count(*)::integer into v_total from calendario.email_lotes;

  select coalesce(jsonb_agg(
           jsonb_build_object(
             'id',              p.id,
             'criado_em',       p.criado_em,
             'criado_por_nome', coalesce(nullif(btrim(pr.name), ''), pr.email),
             'group_id',        p.group_id,
             'group_nome',      p.group_nome,
             'filtro',          p.filtro,
             'mensagem',        p.mensagem,
             'nome_mensagem',   p.nome_mensagem,
             'modo',            p.modo,
             'situacao',        p.situacao,
             'total',           p.total,
             'pendentes',       cnt.pendentes,
             'enviando',        cnt.enviando,
             'enviados',        cnt.enviados,
             'bloqueados',      cnt.bloqueados,
             'falharam',        cnt.falharam,
             'incertos',        cnt.incertos,
             'cancelados',      cnt.cancelados,
             'devolvidos',      dev.devolvidos,
             'proxima_saida',   cnt.proxima_saida,
             'concluido_em',    p.concluido_em)
           order by p.criado_em desc, p.id desc), '[]'::jsonb)
    into v_linhas
    from (
      select l.*
        from calendario.email_lotes l
       order by l.criado_em desc, l.id desc
       limit v_limite offset v_offset
    ) p
    left join lateral (
      select x.name, x.email
        from calendario.profiles x
       where x.user_id = p.criado_por
       limit 1
    ) pr on true
    cross join lateral (
      select count(*) filter (where d.situacao = 'pendente')::integer  as pendentes,
             count(*) filter (where d.situacao = 'enviando')::integer  as enviando,
             count(*) filter (where d.situacao = 'enviado')::integer   as enviados,
             count(*) filter (where d.situacao = 'bloqueado')::integer as bloqueados,
             count(*) filter (where d.situacao = 'falhou')::integer    as falharam,
             count(*) filter (where d.situacao = 'incerto')::integer   as incertos,
             count(*) filter (where d.situacao = 'cancelado')::integer as cancelados,
             min(coalesce(d.proxima_em, d.criado_em)) filter (where d.situacao = 'pendente') as proxima_saida
        from calendario.email_lote_destinatarios d
       where d.lote_id = p.id
    ) cnt
    cross join lateral (
      select count(*)::integer as devolvidos
        from calendario.email_envios e
       where e.lote_id = p.id
         and e.situacao = 'devolvido'
    ) dev;

  return jsonb_build_object('total', v_total, 'linhas', v_linhas);
end;
$$;

revoke all on function calendario.email_listar_lotes(integer, integer) from public, anon, service_role;
grant execute on function calendario.email_listar_lotes(integer, integer) to authenticated;

-- OS DESTINATÁRIOS DE UM LOTE, na ordem de saída, até 2000. Lote que não existe
-- devolve lista vazia.
create or replace function calendario.email_lote_destinatarios_listar(p_lote_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_linhas jsonb;
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas administradores podem ver os envios para grupos.' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(
           jsonb_build_object(
             'nome',          s.nome,
             'email',         s.email,
             'situacao',      s.situacao,
             'motivo_codigo', s.motivo_codigo,
             'erro',          s.erro,
             'modelo_usado',  s.modelo_usado,
             'enviado_em',    s.enviado_em,
             'tentativas',    s.tentativas)
           order by s.ordem), '[]'::jsonb)
    into v_linhas
    from (
      select d.nome, d.email, d.situacao, d.motivo_codigo, d.erro, d.modelo_usado,
             d.enviado_em, d.tentativas, d.ordem
        from calendario.email_lote_destinatarios d
       where d.lote_id = p_lote_id
       order by d.ordem
       limit 2000
    ) s;

  return v_linhas;
end;
$$;

revoke all on function calendario.email_lote_destinatarios_listar(uuid) from public, anon, service_role;
grant execute on function calendario.email_lote_destinatarios_listar(uuid) to authenticated;

-- A CONFIGURAÇÃO NA TELA. A linha de email_config sem ids crus (liberado_por
-- vira `liberado_por_nome`), mais os números da cota: `cota_disponivel`,
-- `usados_24h`, `usados_mes` (email_cota_usados, a conta de email_cota_disponivel) e
-- `pendentes` (destinatários pendentes de lotes ativos).
create or replace function calendario.email_config_ler()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_cfg        calendario.email_config%rowtype;
  v_24h        integer;
  v_mes        integer;
  v_pendentes  integer;
  v_liberou    text;
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas administradores podem ver a configuração do envio em massa.' using errcode = '42501';
  end if;

  select c.* into v_cfg from calendario.email_config c where c.id;

  select u.usados_24h, u.usados_mes into v_24h, v_mes from calendario.email_cota_usados() u;

  select count(*)::integer into v_pendentes
    from calendario.email_lote_destinatarios d
    join calendario.email_lotes l on l.id = d.lote_id
   where d.situacao = 'pendente'
     and l.situacao = 'ativo';

  if v_cfg.liberado_por is not null then
    select coalesce(nullif(btrim(pr.name), ''), pr.email) into v_liberou
      from calendario.profiles pr
     where pr.user_id = v_cfg.liberado_por;
  end if;

  return jsonb_build_object(
    'massa_liberada',       coalesce(v_cfg.massa_liberada, false),
    'emails_de_teste',      to_jsonb(coalesce(v_cfg.emails_de_teste, '{}'::text[])),
    'cota_24h',             v_cfg.cota_24h,
    'reserva_transacional', v_cfg.reserva_transacional,
    'cota_mensal',          v_cfg.cota_mensal,
    'reserva_mensal',       v_cfg.reserva_mensal,
    'por_execucao',         v_cfg.por_execucao,
    'limite_devolucao_pct', v_cfg.limite_devolucao_pct,
    'pausado_ate',          v_cfg.pausado_ate,
    'pausa_motivo',         v_cfg.pausa_motivo,
    'liberado_por_nome',    v_liberou,
    'liberado_em',          v_cfg.liberado_em,
    'atualizado_em',        v_cfg.atualizado_em,
    'cota_disponivel',      calendario.email_cota_disponivel(),
    'usados_24h',           v_24h,
    'usados_mes',           v_mes,
    'pendentes',            v_pendentes
  );
end;
$$;

revoke all on function calendario.email_config_ler() from public, anon, service_role;
grant execute on function calendario.email_config_ler() to authenticated;

-- SALVAR A CONFIGURAÇÃO. Lista de teste normalizada (minúsculo, sem espaço nas
-- pontas, sem repetição, até 20; endereço com espaço no meio ou sem @ é
-- recusado), reserva diária e envios por execução. `p_limpar_pausa` tira a
-- pausa (o "Retomar" da tela). Não mexe na trava: isso é email_massa_liberar.
--
-- Endereço que SAI da lista de teste: os pendentes dele em lotes 'teste' ativos
-- ou pausados viram 'bloqueado' (fora_da_lista_de_teste). Lote de teste só manda
-- para a lista atual, então esse item nunca mais sairia e o lote ficaria aberto
-- para sempre. Os lotes são presos antes (a ordem da fila: lote e depois
-- destinatários) e o que ficar sem pendente nem enviando é concluído. O item que
-- está 'enviando' nessa hora é barrado pela Edge Function, que relê a lista.
-- Devolve a configuração lida (email_config_ler).
create or replace function calendario.email_config_salvar(
  p_emails_de_teste      text[],
  p_reserva_transacional integer,
  p_por_execucao         integer,
  p_limpar_pausa         boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_cfg      calendario.email_config%rowtype;
  v_emails   text[];
  v_invalido text;
  v_lotes    uuid[];
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas administradores podem mudar a configuração do envio em massa.' using errcode = '42501';
  end if;

  select c.* into v_cfg from calendario.email_config c where c.id for update;
  if not found then
    raise exception 'A configuração do envio em massa não existe: falta aplicar a atualização do banco.' using errcode = 'P0002';
  end if;

  select s.e into v_invalido
    from (select lower(btrim(x)) as e from unnest(coalesce(p_emails_de_teste, '{}'::text[])) x) s
   where s.e <> ''
     and (s.e ~ '\s' or s.e !~ '^[^@]+@[^@]+\.[^@]+$')
   limit 1;
  if v_invalido is not null then
    raise exception 'E-mail de teste inválido: %.', v_invalido using errcode = '22023';
  end if;

  select coalesce(array_agg(distinct s.e order by s.e), '{}'::text[]) into v_emails
    from (select lower(btrim(x)) as e from unnest(coalesce(p_emails_de_teste, '{}'::text[])) x) s
   where s.e <> '';
  if cardinality(v_emails) > 20 then
    raise exception 'A lista de teste aceita até 20 e-mails.' using errcode = '22023';
  end if;

  if p_reserva_transacional is null or p_reserva_transacional < 0 or p_reserva_transacional >= v_cfg.cota_24h then
    raise exception 'A reserva para os e-mails de senha precisa ficar entre 0 e %.', v_cfg.cota_24h - 1 using errcode = '22023';
  end if;
  if p_por_execucao is null or p_por_execucao < 1 or p_por_execucao > 100 then
    raise exception 'Os envios por execução precisam ficar entre 1 e 100.' using errcode = '22023';
  end if;

  update calendario.email_config c
     set emails_de_teste      = v_emails,
         reserva_transacional = p_reserva_transacional,
         por_execucao         = p_por_execucao,
         pausado_ate          = case when coalesce(p_limpar_pausa, false) then null else c.pausado_ate end,
         pausa_motivo         = case when coalesce(p_limpar_pausa, false) then null else c.pausa_motivo end,
         atualizado_em        = now(),
         atualizado_por       = auth.uid()
   where c.id;

  -- Lotes de teste com pendente fora da lista nova, presos em ordem de id.
  select coalesce(array_agg(t.id), '{}'::uuid[]) into v_lotes
    from (
      select l.id
        from calendario.email_lotes l
       where l.modo = 'teste'
         and l.situacao in ('ativo', 'pausado')
         and exists (
           select 1 from calendario.email_lote_destinatarios d
            where d.lote_id = l.id
              and d.situacao = 'pendente'
              and not (d.email = any (v_emails)))
       order by l.id
         for no key update
    ) t;

  if cardinality(v_lotes) > 0 then
    update calendario.email_lote_destinatarios d
       set situacao      = 'bloqueado',
           motivo_codigo = 'fora_da_lista_de_teste',
           erro          = 'O endereço saiu da lista de teste antes de a mensagem sair. Um envio de teste só manda para a lista atual.',
           proxima_em    = null,
           atualizado_em = now()
      from calendario.email_lotes l
     where l.id = d.lote_id
       and d.lote_id = any (v_lotes)
       and l.modo = 'teste'
       and l.situacao in ('ativo', 'pausado')
       and d.situacao = 'pendente'
       and not (d.email = any (v_emails));

    update calendario.email_lotes l
       set situacao = 'concluido', concluido_em = now(), pausado_em = null, atualizado_em = now()
     where l.id = any (v_lotes)
       and l.situacao in ('ativo', 'pausado')
       and not exists (
         select 1 from calendario.email_lote_destinatarios d
          where d.lote_id = l.id
            and d.situacao in ('pendente', 'enviando'));
  end if;

  return calendario.email_config_ler();
end;
$$;

revoke all on function calendario.email_config_salvar(text[], integer, integer, boolean) from public, anon, service_role;
grant execute on function calendario.email_config_salvar(text[], integer, integer, boolean) to authenticated;

-- LIBERAR OU TRAVAR o envio para clientes reais. Liberar exige a frase exata
-- (FRASE_DE_LIBERAR em src/lib/email-grupo.ts), para não acontecer num clique
-- sem querer. Liberar de novo mantém quem liberou primeiro; travar limpa.
-- Lotes 'real' criados enquanto liberado param na fila assim que trava. Lotes
-- 'teste' não mudam: liberar não os abre para ninguém fora da lista de teste.
-- Devolve a configuração lida (email_config_ler).
create or replace function calendario.email_massa_liberar(p_liberar boolean, p_frase text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas administradores podem liberar ou travar o envio em massa.' using errcode = '42501';
  end if;
  if p_liberar is null then
    raise exception 'Diga se é para liberar ou travar o envio em massa.' using errcode = '22023';
  end if;

  if p_liberar then
    if p_frase is distinct from 'LIBERAR ENVIO' then
      raise exception 'Para liberar, digite LIBERAR ENVIO.' using errcode = '22023';
    end if;
    update calendario.email_config c
       set massa_liberada = true,
           liberado_por   = case when c.massa_liberada then c.liberado_por else auth.uid() end,
           liberado_em    = case when c.massa_liberada then c.liberado_em else now() end,
           atualizado_em  = now(),
           atualizado_por = auth.uid()
     where c.id;
  else
    update calendario.email_config c
       set massa_liberada = false,
           liberado_por   = null,
           liberado_em    = null,
           atualizado_em  = now(),
           atualizado_por = auth.uid()
     where c.id;
  end if;

  return calendario.email_config_ler();
end;
$$;

revoke all on function calendario.email_massa_liberar(boolean, text) from public, anon, service_role;
grant execute on function calendario.email_massa_liberar(boolean, text) to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 7. FUNÇÕES DO SERVIDOR (Edge Function email-fila)
-- ═══════════════════════════════════════════════════════════════════════════
-- Execute só para service_role, com a segunda tranca de auth.uid() (sessão de
-- usuário tem uid; servidor não tem), como email_travar_aviaozinho.
--
-- ORDEM DAS TRAVAS, para duas rodadas ao mesmo tempo (agendador e "Processar
-- agora") não se atropelarem nem se travarem uma à outra:
--   . pegar      linha de email_config, depois destinatários (skip locked);
--   . concluir   linha do lote, depois o destinatário;
--   . destravar  linhas dos lotes (por id), depois os destinatários;
--   . cancelar   linha do lote, depois os destinatários (seção 6).
-- Nenhuma prende destinatário e depois espera lote.

-- PEGAR ITENS DA FILA. Marca até N destinatários como 'enviando' e devolve cada
-- um com os dados do lote. N = o menor entre o pedido, `por_execucao` e a cota
-- disponível. O teto da RODADA inteira é da Edge Function: ela soma o que já
-- reservou e pede só o que falta de `por_execucao`.
--
-- Devolve também `erros` (o corte em 'falhou' conta só erro interno) e
-- `sem_resposta_desde` (o comunicado sem resposta do provedor há mais de 23 h
-- não é mandado de novo: a chave de idempotência já venceu).
--
-- A linha de email_config fica presa até o fim da chamada: duas rodadas
-- simultâneas não leem a mesma cota (a segunda espera e já conta os itens em
-- 'enviando' da primeira) nem pegam com a trava mudando no meio.
-- `for update of d skip locked`: item preso por outra transação (um cancelar,
-- um concluir) fica para a próxima.
--
-- A TRAVA NA FILA: lote 'real' só sai com o envio em massa liberado; lote
-- 'teste' só sai para endereço da lista de teste ATUAL, esteja a trava fechada
-- ou aberta (lote de teste nunca vira envio real).
create or replace function calendario.email_fila_pegar(p_limite integer)
returns table (
  id                 uuid,
  lote_id            uuid,
  user_id            uuid,
  email              text,
  nome               text,
  tentativas         integer,
  erros              integer,
  sem_resposta_desde timestamptz,
  mensagem           text,
  modo               text,
  assunto            text,
  texto              text,
  com_botao          boolean,
  nome_mensagem      text,
  criado_por         uuid,
  group_id           uuid,
  filtro             text
)
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
#variable_conflict use_column
declare
  v_cfg calendario.email_config%rowtype;
  v_n   integer;
begin
  if auth.uid() is not null then
    raise exception 'Só o servidor pega itens da fila.' using errcode = '42501';
  end if;

  select c.* into v_cfg from calendario.email_config c where c.id for update;
  if not found then
    return;
  end if;
  if v_cfg.pausado_ate is not null and v_cfg.pausado_ate > now() then
    return;
  end if;

  v_n := least(coalesce(p_limite, 0), v_cfg.por_execucao, calendario.email_cota_disponivel());
  if v_n <= 0 then
    return;
  end if;

  return query
  with pegos as (
    select d.id as item_id
      from calendario.email_lote_destinatarios d
      join calendario.email_lotes l on l.id = d.lote_id
     where d.situacao = 'pendente'
       and coalesce(d.proxima_em, d.criado_em) <= now()
       and l.situacao = 'ativo'
       and case when l.modo = 'teste' then d.email = any (v_cfg.emails_de_teste)
                else v_cfg.massa_liberada end
     order by l.criado_em, d.ordem
     limit v_n
       for update of d skip locked
  ),
  marcados as (
    update calendario.email_lote_destinatarios d
       set situacao           = 'enviando',
           reservado_em       = now(),
           chamou_provedor_em = null,
           -- O motivo é do adiamento que acabou de vencer. Ficando gravado, a
           -- tela mostraria "esperando o link vencer" num item que já saiu para
           -- o provedor, ou num pendente que voltou por uma rodada interrompida.
           motivo_codigo      = null,
           erro               = null,
           tentativas         = d.tentativas + 1,
           atualizado_em      = now()
      from pegos pg
     where d.id = pg.item_id
    returning d.id as item_id, d.lote_id as item_lote, d.user_id as item_user, d.email as item_email,
              d.nome as item_nome, d.tentativas as item_tentativas, d.erros as item_erros,
              d.sem_resposta_desde as item_sem_resposta, d.ordem as item_ordem
  )
  select m.item_id, m.item_lote, m.item_user, m.item_email, m.item_nome, m.item_tentativas,
         m.item_erros, m.item_sem_resposta,
         l.mensagem, l.modo, l.assunto, l.texto, l.com_botao, l.nome_mensagem,
         l.criado_por, l.group_id, l.filtro
    from marcados m
    join calendario.email_lotes l on l.id = m.item_lote
   order by l.criado_em, m.item_ordem;
end;
$$;

comment on function calendario.email_fila_pegar(integer) is
  'Servidor (email-fila). Reserva itens pendentes que já podem sair, dentro da cota, da pausa e da trava do envio em massa.';

revoke all on function calendario.email_fila_pegar(integer) from public, anon, authenticated;
grant execute on function calendario.email_fila_pegar(integer) to service_role;

-- CONFERIR UM ITEM ANTES DE MANDAR. Tudo pode ter mudado desde a criação do
-- lote (dias de fila): a Edge Function decide com a foto de agora.
-- Devolve { lote_situacao, liberado, modo_ok, no_grupo, no_filtro, membro,
-- bloqueio, email_atual, tem_senha, link_recente_em, acesso_motivo }:
--   liberado         o envio em massa está liberado (o que um lote 'real' exige)
--   modo_ok          lote 'teste' e endereço na lista de teste atual (o que um lote
--                    'teste' exige, com a trava fechada ou aberta)
--   no_filtro        o vínculo ainda passa no filtro do lote
--   bloqueio         o bloqueio ativo do endereço (email_bloqueio_ativo) ou null
--   email_atual      o endereço da conta hoje (null se a conta sumiu)
--   link_recente_em  último convite ou recuperação que saiu para o endereço nas
--                    últimas 24 h: um convite novo invalidaria aquele link
--   acesso_motivo    só no lote de acesso: null quando o grupo do lote dá acesso
--                    ao sistema a esta conta agora; senão o código com que a
--                    Edge Function bloqueia, pelas mesmas regras e na mesma
--                    ordem de email_grupo_candidatos:
--                      grupo_sem_tela        o grupo do lote não abre mais
--                                            nenhuma tela (perdeu as
--                                            funcionalidades com tela; grupo
--                                            apagado também conta, mas aí o
--                                            vínculo sumiu e no_grupo já barra)
--                      conta_acesso_vencido  o vínculo com o grupo do lote venceu
--                      conta_sem_acesso ou conta_acesso_vencido
--                                            a regra da conta (email_acesso_da_conta)
--                    No lote de comunicado é sempre null. A Edge Function chama
--                    esta função de novo logo antes do provedor e bloqueia se
--                    acesso_motivo tiver mudado no meio
create or replace function calendario.email_fila_conferir(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_d         calendario.email_lote_destinatarios%rowtype;
  v_l         calendario.email_lotes%rowtype;
  v_liberado  boolean;
  v_teste     text[];
  v_no_grupo  boolean := false;
  v_no_filtro boolean := false;
  v_fim       timestamptz;
  v_email     text;
  v_tem_senha boolean;
  v_link      timestamptz;
  v_acesso    jsonb;
  v_sem_acesso text;
  v_grupo_tela boolean;
begin
  if auth.uid() is not null then
    raise exception 'Só o servidor confere itens da fila.' using errcode = '42501';
  end if;

  select d.* into v_d from calendario.email_lote_destinatarios d where d.id = p_id;
  if not found then
    raise exception 'Item da fila não encontrado.' using errcode = 'P0002';
  end if;
  select l.* into v_l from calendario.email_lotes l where l.id = v_d.lote_id;

  select c.massa_liberada, c.emails_de_teste
    into v_liberado, v_teste
    from calendario.email_config c
   where c.id;
  v_liberado := coalesce(v_liberado, false);
  v_teste := coalesce(v_teste, '{}'::text[]);

  select uag.data_fim into v_fim
    from calendario.user_access_groups uag
   where uag.user_id = v_d.user_id
     and uag.group_id = v_l.group_id;
  v_no_grupo := found;
  v_no_filtro := v_no_grupo and (
    case v_l.filtro
      when 'vigentes' then (v_fim is null or v_fim > now())
      when 'vencidos' then (v_fim is not null and v_fim <= now())
      else true
    end);

  select nullif(lower(btrim(coalesce(au.email, ''))), ''),
         not coalesce(au.raw_user_meta_data -> 'precisa_definir_senha' = 'true'::jsonb, false)
    into v_email, v_tem_senha
    from auth.users au
   where au.id = v_d.user_id;

  if v_email is not null then
    select max(e.criado_em) into v_link
      from calendario.email_envios e
     where e.para = v_email
       and e.link_tipo in ('convite', 'recuperacao')
       and e.situacao in ('enviado', 'devolvido')
       and e.criado_em > now() - interval '24 hours';
  end if;

  -- Só no lote de acesso: o comunicado é um aviso e não um link de entrada no sistema.
  -- A ordem de email_grupo_candidatos: o grupo, o vínculo com o grupo e a conta.
  if v_l.mensagem = 'acesso' then
    select ag.features && calendario.funcionalidades_com_tela()
      into v_grupo_tela
      from calendario.access_groups ag
     where ag.id = v_l.group_id;
    if not coalesce(v_grupo_tela, false) then
      v_sem_acesso := 'grupo_sem_tela';
    elsif v_no_grupo and v_fim is not null and v_fim <= now() then
      v_sem_acesso := 'conta_acesso_vencido';
    else
      v_acesso := calendario.email_acesso_da_conta(v_d.user_id);
      if not coalesce((v_acesso ->> 'tem_acesso')::boolean, false) then
        v_sem_acesso := case when v_acesso ->> 'motivo' = 'acesso_vencido' then 'conta_acesso_vencido'
                             else 'conta_sem_acesso' end;
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'lote_situacao',   v_l.situacao,
    'liberado',        v_liberado,
    'modo_ok',         coalesce(v_l.modo = 'teste' and v_d.email = any (v_teste), false),
    'no_grupo',        v_no_grupo,
    'no_filtro',       v_no_filtro,
    'membro',          exists (select 1 from calendario.members m where m.member_user_id = v_d.user_id),
    'bloqueio',        calendario.email_bloqueio_ativo(v_d.email),
    'email_atual',     v_email,
    'tem_senha',       coalesce(v_tem_senha, false),
    'link_recente_em', v_link,
    'acesso_motivo',   v_sem_acesso
  );
end;
$$;

comment on function calendario.email_fila_conferir(uuid) is
  'Servidor (email-fila). A foto de agora de um item da fila: lote, trava, grupo, filtro, equipe, bloqueio, e-mail atual, senha, link recente e acesso ao sistema (lote de acesso).';

revoke all on function calendario.email_fila_conferir(uuid) from public, anon, authenticated;
grant execute on function calendario.email_fila_conferir(uuid) to service_role;

-- MARCAR QUE O PEDIDO AO PROVEDOR COMEÇOU. Daqui em diante a mensagem pode ter
-- saído: se a rodada cair, o destravar põe 'incerto' em vez de 'pendente'.
create or replace function calendario.email_fila_marcar_chamada(p_id uuid)
returns void
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
begin
  if auth.uid() is not null then
    raise exception 'Só o servidor marca itens da fila.' using errcode = '42501';
  end if;

  update calendario.email_lote_destinatarios d
     set chamou_provedor_em = now(), atualizado_em = now()
   where d.id = p_id
     and d.situacao = 'enviando';
end;
$$;

revoke all on function calendario.email_fila_marcar_chamada(uuid) from public, anon, authenticated;
grant execute on function calendario.email_fila_marcar_chamada(uuid) to service_role;

-- CONCLUIR UM ITEM. Só a partir de 'enviando': item que o destravar já devolveu
-- ou que outra rodada concluiu não muda (a chamada vira nada).
--   pendente   volta para a fila a partir de `p_proxima_em` (nulo = já), limpa
--              a reserva; em lote cancelado vira 'cancelado'
--   enviado    grava enviado_em
--   o resto    grava como veio
-- `erro` cortado em 500. `p_motivo` 'erro_interno' soma 1 em `erros`;
-- 'provedor_sem_resposta' grava `sem_resposta_desde` só na primeira vez (é dela
-- que conta o prazo da chave de idempotência). Depois, se o lote 'ativo' não
-- tem mais nada pendente nem saindo, fica 'concluido'.
--
-- A linha do lote é presa ANTES do item. Assim, quando duas rodadas concluem os
-- dois últimos itens ao mesmo tempo, a segunda só confere depois de a primeira
-- terminar e enxerga o item dela concluído; sem a trava cada uma via o item da
-- outra ainda 'enviando' e o lote ficava ativo para sempre.
create or replace function calendario.email_fila_concluir(
  p_id           uuid,
  p_situacao     text,
  p_motivo       text        default null,
  p_erro         text        default null,
  p_provedor_id  text        default null,
  p_modelo_usado text        default null,
  p_link_tipo    text        default null,
  p_proxima_em   timestamptz default null
)
returns void
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_motivo        text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_lote          uuid;
  v_lote_situacao text;
  v_nova          text;
  v_mudou         integer;
begin
  if auth.uid() is not null then
    raise exception 'Só o servidor conclui itens da fila.' using errcode = '42501';
  end if;
  if p_situacao is null
     or p_situacao not in ('pendente', 'enviado', 'falhou', 'bloqueado', 'incerto', 'cancelado') then
    raise exception 'Situação inválida para concluir o item da fila.' using errcode = '22023';
  end if;
  if v_motivo is not null and v_motivo !~ '^[a-z_]{1,40}$' then
    raise exception 'Código de motivo inválido.' using errcode = '22023';
  end if;

  select d.lote_id into v_lote from calendario.email_lote_destinatarios d where d.id = p_id;
  if v_lote is null then
    return;
  end if;

  select l.situacao into v_lote_situacao
    from calendario.email_lotes l
   where l.id = v_lote
     for no key update;

  v_nova := case when p_situacao = 'pendente' and v_lote_situacao = 'cancelado' then 'cancelado'
                 else p_situacao end;

  update calendario.email_lote_destinatarios d
     set situacao           = v_nova,
         motivo_codigo      = v_motivo,
         erro               = left(nullif(btrim(coalesce(p_erro, '')), ''), 500),
         provedor_id        = coalesce(nullif(btrim(coalesce(p_provedor_id, '')), ''), d.provedor_id),
         modelo_usado       = coalesce(nullif(btrim(coalesce(p_modelo_usado, '')), ''), d.modelo_usado),
         link_tipo          = coalesce(nullif(btrim(coalesce(p_link_tipo, '')), ''), d.link_tipo),
         enviado_em         = case when v_nova = 'enviado' then now() else d.enviado_em end,
         proxima_em         = case when v_nova = 'pendente' then p_proxima_em else d.proxima_em end,
         reservado_em       = case when v_nova = 'pendente' then null else d.reservado_em end,
         chamou_provedor_em = case when v_nova = 'pendente' then null else d.chamou_provedor_em end,
         erros              = d.erros + case when v_motivo = 'erro_interno' then 1 else 0 end,
         sem_resposta_desde = case when v_motivo = 'provedor_sem_resposta'
                                   then coalesce(d.sem_resposta_desde, now())
                                   else d.sem_resposta_desde end,
         atualizado_em      = now()
   where d.id = p_id
     and d.situacao = 'enviando';
  get diagnostics v_mudou = row_count;
  if v_mudou = 0 then
    return;
  end if;

  update calendario.email_lotes l
     set situacao = 'concluido', concluido_em = now(), atualizado_em = now()
   where l.id = v_lote
     and l.situacao = 'ativo'
     and not exists (
       select 1 from calendario.email_lote_destinatarios d
        where d.lote_id = v_lote
          and d.situacao in ('pendente', 'enviando'));
end;
$$;

revoke all on function calendario.email_fila_concluir(uuid, text, text, text, text, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function calendario.email_fila_concluir(uuid, text, text, text, text, text, text, timestamptz)
  to service_role;

-- DESTRAVAR ITENS PRESOS. Rodada que caiu (tempo da Edge Function, deploy) deixa
-- item em 'enviando'. Mais velho que N minutos (padrão 15, mínimo 1):
--   sem chamou_provedor_em  volta para 'pendente' (nada saiu); em lote
--                           'cancelado' vira 'cancelado' (pendente ali ficaria
--                           para sempre: a fila só pega lote ativo)
--   com chamou_provedor_em  vira 'incerto' (pode ter saído; não reenvia sozinho),
--                           inclusive em lote cancelado
-- Lote 'ativo' cujo último item virou 'incerto' fica 'concluido'.
-- Devolve { voltaram, cancelados, incertos }.
create or replace function calendario.email_fila_destravar(p_minutos integer default 15)
returns jsonb
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_limite     timestamptz := now() - make_interval(mins => greatest(coalesce(p_minutos, 15), 1));
  v_lotes      uuid[];
  v_voltaram   integer := 0;
  v_cancelados integer := 0;
  v_incertos   integer := 0;
begin
  if auth.uid() is not null then
    raise exception 'Só o servidor destrava itens da fila.' using errcode = '42501';
  end if;

  -- Os lotes primeiro, em ordem de id (a mesma ordem das travas do concluir).
  select coalesce(array_agg(t.id), '{}'::uuid[]) into v_lotes
    from (
      select l.id
        from calendario.email_lotes l
       where l.id in (select d.lote_id
                        from calendario.email_lote_destinatarios d
                       where d.situacao = 'enviando'
                         and d.reservado_em < v_limite)
       order by l.id
         for no key update
    ) t;
  if cardinality(v_lotes) = 0 then
    return jsonb_build_object('voltaram', 0, 'cancelados', 0, 'incertos', 0);
  end if;

  -- A situação dos lotes não muda daqui até o fim: as linhas estão presas.
  update calendario.email_lote_destinatarios d
     set situacao = 'cancelado', reservado_em = null, atualizado_em = now()
    from calendario.email_lotes l
   where l.id = d.lote_id
     and l.situacao = 'cancelado'
     and d.lote_id = any (v_lotes)
     and d.situacao = 'enviando'
     and d.reservado_em < v_limite
     and d.chamou_provedor_em is null;
  get diagnostics v_cancelados = row_count;

  update calendario.email_lote_destinatarios d
     set situacao = 'pendente', reservado_em = null, atualizado_em = now()
    from calendario.email_lotes l
   where l.id = d.lote_id
     and l.situacao <> 'cancelado'
     and d.lote_id = any (v_lotes)
     and d.situacao = 'enviando'
     and d.reservado_em < v_limite
     and d.chamou_provedor_em is null;
  get diagnostics v_voltaram = row_count;

  update calendario.email_lote_destinatarios d
     set situacao      = 'incerto',
         motivo_codigo = 'envio_interrompido',
         erro          = 'O envio parou depois de chamar o provedor: a mensagem pode ter saído. Confira em Enviados antes de mandar de novo.',
         atualizado_em = now()
   where d.lote_id = any (v_lotes)
     and d.situacao = 'enviando'
     and d.reservado_em < v_limite
     and d.chamou_provedor_em is not null;
  get diagnostics v_incertos = row_count;

  update calendario.email_lotes l
     set situacao = 'concluido', concluido_em = now(), atualizado_em = now()
   where l.id = any (v_lotes)
     and l.situacao = 'ativo'
     and not exists (
       select 1 from calendario.email_lote_destinatarios d
        where d.lote_id = l.id
          and d.situacao in ('pendente', 'enviando'));

  return jsonb_build_object('voltaram', v_voltaram, 'cancelados', v_cancelados, 'incertos', v_incertos);
end;
$$;

revoke all on function calendario.email_fila_destravar(integer) from public, anon, authenticated;
grant execute on function calendario.email_fila_destravar(integer) to service_role;

-- PAUSAR A FILA INTEIRA por N minutos (mínimo 1), com o motivo que a tela
-- mostra: devolução alta (disjuntor) ou limite do provedor. Nunca encurta uma
-- pausa maior que já esteja valendo; nesse caso o motivo dela fica.
create or replace function calendario.email_fila_pausar(p_minutos integer, p_motivo text)
returns void
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_ate timestamptz := now() + make_interval(mins => greatest(coalesce(p_minutos, 60), 1));
begin
  if auth.uid() is not null then
    raise exception 'Só o servidor pausa a fila.' using errcode = '42501';
  end if;

  update calendario.email_config c
     set pausado_ate   = case when c.pausado_ate > v_ate then c.pausado_ate else v_ate end,
         pausa_motivo  = case when c.pausado_ate > v_ate then c.pausa_motivo
                              else left(nullif(btrim(coalesce(p_motivo, '')), ''), 200) end,
         atualizado_em = now()
   where c.id;
end;
$$;

revoke all on function calendario.email_fila_pausar(integer, text) from public, anon, authenticated;
grant execute on function calendario.email_fila_pausar(integer, text) to service_role;

-- A DEVOLUÇÃO DAS ÚLTIMAS 24 HORAS, de todas as origens (o Resend avalia a conta
-- inteira). `enviados` = o que o provedor aceitou ('enviado' e 'devolvido');
-- `pct` = devolvidos sobre enviados, em porcentagem com duas casas (0 sem envio).
create or replace function calendario.email_fila_devolucao_24h()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_enviados   integer;
  v_devolvidos integer;
begin
  if auth.uid() is not null then
    raise exception 'Só o servidor lê a devolução da fila.' using errcode = '42501';
  end if;

  select count(*) filter (where e.situacao in ('enviado', 'devolvido'))::integer,
         count(*) filter (where e.situacao = 'devolvido')::integer
    into v_enviados, v_devolvidos
    from calendario.email_envios e
   where e.criado_em > now() - interval '24 hours';

  return jsonb_build_object(
    'enviados',   v_enviados,
    'devolvidos', v_devolvidos,
    'pct',        case when v_enviados = 0 then 0
                       else round(v_devolvidos::numeric * 100 / v_enviados, 2) end
  );
end;
$$;

revoke all on function calendario.email_fila_devolucao_24h() from public, anon, authenticated;
grant execute on function calendario.email_fila_devolucao_24h() to service_role;

-- CONFERÊNCIA DEPOIS DE APLICAR (rodar à mão, nada aqui executa)
-- select * from calendario.email_config;
--   uma linha, massa_liberada false, emails_de_teste vazio
-- select pg_get_constraintdef(oid) from pg_constraint where conname = 'email_envios_origem_valida';
--   os dez valores, com 'grupo'
-- select c.relname, c.relrowsecurity from pg_class c
--  where c.oid in ('calendario.email_config'::regclass, 'calendario.email_comunicados'::regclass,
--                  'calendario.email_lotes'::regclass, 'calendario.email_lote_destinatarios'::regclass);
--   as quatro true
-- select grantee, privilege_type from information_schema.role_table_grants
--  where table_schema = 'calendario' and table_name = 'email_config' order by 1, 2;
--   authenticated e service_role só com SELECT
-- select p.oid::regprocedure, p.prosecdef, p.proacl from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--  where n.nspname = 'calendario' and (p.proname like 'email_fila%' or p.proname like 'email_lote%'
--        or p.proname like 'email_grupo%' or p.proname like 'email_config%'
--        or p.proname in ('email_cota_disponivel', 'email_cota_usados', 'email_massa_liberar', 'email_listar_lotes'));
--   servidor (email_fila_*): execute só service_role;
--   tela (email_grupo_previa, email_lote_*, email_listar_lotes, email_config_ler,
--   email_config_salvar, email_massa_liberar): só authenticated;
--   internas (email_cota_disponivel, email_cota_usados, email_grupo_candidatos): só service_role.
-- select calendario.email_cota_disponivel();   -- como postgres, só leitura

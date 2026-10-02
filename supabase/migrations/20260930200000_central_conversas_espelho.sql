-- Central de conversas, marco 1: o espelho do WhatsApp do buffet.
--
-- Decisão do dono (30/09/2026): fazer do zero. O buffet conecta o próprio
-- WhatsApp lendo o QR numa tela do Regra+ (Comercial, Conversas), vê as
-- conversas chegando ao vivo (inclusive o que a equipe responde pelo celular),
-- um buffet nunca vê o outro e o status do número aparece na tela. Responder
-- pelo painel, robô, n8n e IA vêm depois, mas as tabelas já nascem com os
-- campos para eles (estado da conversa, registro de envios, robo_ligado).
--
-- O que esta migração faz:
--   0. confere o que ela pressupõe (e para com a lista do que falta);
--   1. apaga o desenho antigo do agente (20260817120000): whatsapp_instancia,
--      whatsapp_vinculo, whatsapp_conversa, whatsapp_mensagem e
--      fato_atendimento_ia, sem cascade;
--   2. o nível de conversas de cada pessoa (nao_ve, ve, responde, administra)
--      e as duas funções que as políticas usam;
--   3. as tabelas novas, todas em public, com RLS e só leitura para a tela;
--   4. os gatilhos (buffet carimbado pelo número, conversa em dia a cada
--      mensagem, atualizado_em);
--   5. as políticas de leitura e os grants;
--   6. as RPCs da tela;
--   7. o nível só muda pela central (trava em calendario.members);
--   8. a funcionalidade 'conversas' entre as que abrem tela;
--   9. o bucket privado dos arquivos;
--  10. o tempo real (supabase_realtime);
--  11. a trava final: sem o execute das funções da política o Realtime inteiro
--      para, então a migração confere antes de terminar.
--
-- Quem grava: só o servidor. As Edge Functions whatsapp-instancia e
-- whatsapp-entrada escrevem com a chave de serviço; a tela escreve só pelas
-- RPCs (marcar lida, ignorar conversa, nível da equipe). O admin da Regra 3
-- não tem caminho especial em nada da central: ele só enxerga as conversas do
-- próprio buffet, se tiver um, como qualquer dono.
set local lock_timeout = '5s';

-- ═══════════════════════════════════════════════════════════════════════════
-- 0. O QUE ESTA MIGRAÇÃO PRESSUPÕE
-- ═══════════════════════════════════════════════════════════════════════════
-- O nível de conversas se apoia em public.usuario (perfil, ativo, member_id) e
-- em public.empresa (dono_user_id). Se o membro logado ainda puder gravar
-- nessas tabelas, ele se promove a dono e passa a administrar as conversas.
-- Por isso a trava da autopromoção (20260927121000) tem de estar aplicada.
-- O resto são as peças que as funções e as chaves abaixo usam.
do $pre$
declare
  _falta text[] := array[]::text[];
begin
  if to_regprocedure('private.e_gestor_crm()') is null then
    _falta := _falta || '20260927121000_papeis_sem_autopromocao (private.e_gestor_crm)'::text;
  end if;
  if has_table_privilege('authenticated', 'public.usuario', 'UPDATE')
     or has_table_privilege('authenticated', 'public.empresa', 'UPDATE')
     or has_table_privilege('authenticated', 'public.usuario', 'INSERT') then
    _falta := _falta || '20260927121000_papeis_sem_autopromocao (usuario e empresa ainda aceitam escrita da tela)'::text;
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'usuario' and column_name = 'ativo') then
    _falta := _falta || '20260929150000_cadastro_sempre_em_dia (public.usuario.ativo)'::text;
  end if;
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.fato_lead'::regclass and conname = 'fato_lead_id_empresa') then
    _falta := _falta || '20260923200000_equipe_do_evento (fato_lead_id_empresa)'::text;
  end if;
  if to_regprocedure('calendario.tem_funcionalidade(text)') is null then
    _falta := _falta || '20260903180000_grupos_multiplos (calendario.tem_funcionalidade)'::text;
  end if;
  if to_regprocedure('calendario.funcionalidades_com_tela()') is null then
    _falta := _falta || '20260915100000_emails_validacao (calendario.funcionalidades_com_tela)'::text;
  end if;
  if to_regprocedure('public.crm_touch()') is null then
    _falta := _falta || '20260803121000_crm_clientes_fornecedores (public.crm_touch)'::text;
  end if;
  if cardinality(_falta) > 0 then
    raise exception 'Aplique antes: %', array_to_string(_falta, '; ');
  end if;
end
$pre$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. O DESENHO ANTIGO SAI
-- ═══════════════════════════════════════════════════════════════════════════
-- As cinco tabelas do agente de 17/08/2026 não servem ao número por buffet:
-- a instância aceitava empresa nula, a conversa não tinha estado nem buffet
-- obrigatório, a mensagem não tinha buffet, mídia nem status, e só o admin da
-- plataforma lia. Em 29/09/2026 havia só a linha semente 'regra3' na
-- instância; conversa, mensagem, vínculo e fato_atendimento_ia estavam vazias.
--
-- whatsapp_conversa e whatsapp_mensagem voltam com o mesmo nome. Por isso cada
-- drop só roda quando a tabela ainda é a antiga (pelas colunas que só o
-- desenho antigo tem): a migração pode rodar de novo sem apagar as novas.
--
-- DROP sem cascade: view, chave estrangeira ou regra que dependa delas faz a
-- migração falhar alto. O que o Postgres não rastreia (o texto de função e o
-- comando de job do cron) é conferido antes, com a lista de quem cita.
-- Conferido no repositório em 30/09/2026: só as Edge Functions antigas
-- (agente-whatsapp, whatsapp-instancia, whatsapp-notificacoes), a tela
-- WhatsAppAdmin.tsx e o schema.sql de partida citam essas tabelas; nenhuma
-- migração cria view ou função SQL sobre elas.
do $antigo$
declare
  _conversa_antiga boolean := exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'whatsapp_conversa' and column_name = 'instancia_id');
  _mensagem_antiga boolean := exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'whatsapp_mensagem' and column_name = 'papel');
  _quem   text;
  _jobs   text;
  _linhas text;
  _n      bigint;
begin
  if not (_conversa_antiga or _mensagem_antiga
          or to_regclass('public.whatsapp_instancia') is not null
          or to_regclass('public.whatsapp_vinculo') is not null
          or to_regclass('public.fato_atendimento_ia') is not null) then
    return;  -- já apagadas numa rodada anterior
  end if;

  -- Função do banco que ainda cita alguma delas (fora as de extensão).
  select string_agg(format('%s.%s', n.nspname, p.proname), ', ' order by n.nspname, p.proname)
    into _quem
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname not in ('pg_catalog', 'information_schema')
     and p.prosrc ~ '\m(whatsapp_instancia|whatsapp_vinculo|whatsapp_conversa|whatsapp_mensagem|fato_atendimento_ia)\M'
     and not exists (select 1 from pg_depend d
                      where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e');
  if _quem is not null then
    raise exception 'Estas funções do banco ainda usam as tabelas antigas do WhatsApp; ajuste ou apague antes: %', _quem;
  end if;

  -- Job do cron que ainda cita alguma delas (o comando é texto solto).
  if to_regclass('cron.job') is not null then
    execute $q$
      select string_agg(jobname, ', ' order by jobname)
        from cron.job
       where command ~ '\m(whatsapp_instancia|whatsapp_vinculo|whatsapp_conversa|whatsapp_mensagem|fato_atendimento_ia|agente-whatsapp|whatsapp-notificacoes)\M'
    $q$ into _jobs;
    if _jobs is not null then
      raise exception 'Estes jobs do cron ainda usam o desenho antigo do WhatsApp; desligue antes (cron.unschedule): %', _jobs;
    end if;
  end if;

  -- Conversa guardada não some sem alguém ver: com linha, a migração para.
  _linhas := null;
  if _conversa_antiga then
    select count(*) into _n from public.whatsapp_conversa;
    if _n > 0 then _linhas := concat_ws(', ', _linhas, format('whatsapp_conversa: %s', _n)); end if;
  end if;
  if _mensagem_antiga then
    select count(*) into _n from public.whatsapp_mensagem;
    if _n > 0 then _linhas := concat_ws(', ', _linhas, format('whatsapp_mensagem: %s', _n)); end if;
  end if;
  if to_regclass('public.fato_atendimento_ia') is not null then
    execute 'select count(*) from public.fato_atendimento_ia' into _n;
    if _n > 0 then _linhas := concat_ws(', ', _linhas, format('fato_atendimento_ia: %s', _n)); end if;
  end if;
  if _linhas is not null then
    raise exception 'As tabelas antigas têm dados (%). O combinado era apagá-las vazias: confira com o dono e, se for para jogar fora, esvazie à mão antes de rodar de novo.', _linhas;
  end if;

  -- A mensagem antes da conversa, a conversa antes da instância (as chaves).
  if _mensagem_antiga then
    drop table public.whatsapp_mensagem;
  end if;
  if _conversa_antiga then
    drop table public.whatsapp_conversa;
  end if;
  if to_regclass('public.whatsapp_vinculo') is not null then
    drop table public.whatsapp_vinculo;
  end if;
  if to_regclass('public.whatsapp_instancia') is not null then
    drop table public.whatsapp_instancia;
  end if;
  if to_regclass('public.fato_atendimento_ia') is not null then
    drop table public.fato_atendimento_ia;
  end if;
end
$antigo$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. O NÍVEL DE CONVERSAS DE CADA PESSOA
-- ═══════════════════════════════════════════════════════════════════════════
-- Quatro níveis, guardados em calendario.members.permissions->>'conversas':
--   nao_ve      não vê a central;
--   ve          lê as conversas;
--   responde    lê e (na próxima etapa) responde pelo Regra+;
--   administra  conecta o número, ignora contatos e define o nível da equipe.
-- Sem o nível gravado vale o papel: o admin da equipe administra, o resto não
-- vê. O dono do buffet administra sempre. E nada disso vale sem a
-- funcionalidade 'conversas' num grupo de acesso vigente do buffet: ninguém
-- ganha a central sozinho, o admin liga nos grupos.

-- A regra do membro, num lugar só (a usam o nível de quem está logado e a lista
-- da equipe). Valor fora da lista vira nao_ve: só pode tirar acesso.
create or replace function private.nivel_conversas_do_membro(p_permissoes jsonb)
returns text
language sql
immutable
set search_path to ''
as $fn$
  select case
           when p_permissoes ->> 'conversas' is null
             then case when p_permissoes ->> 'role' = 'admin_equipe' then 'administra' else 'nao_ve' end
           when p_permissoes ->> 'conversas' in ('nao_ve', 've', 'responde', 'administra')
             then p_permissoes ->> 'conversas'
           else 'nao_ve'
         end;
$fn$;

comment on function private.nivel_conversas_do_membro(jsonb) is
  'Nível de conversas de um membro pelo permissions: o gravado em conversas, senão administra para o admin da equipe e nao_ve para o resto. Valor desconhecido vira nao_ve.';

revoke execute on function private.nivel_conversas_do_membro(jsonb) from public, anon, authenticated;

-- O nível de quem está logado. A pessoa é a ficha ativa de public.usuario com o
-- login dela (a que sai da equipe fica inativa e sem login). O dono é quem tem
-- perfil dono; o perfil só muda pelo servidor (trava de 28/09/2026).
create or replace function private.nivel_conversas()
returns text
language sql
stable
security definer
set search_path to 'public'
as $fn$
  select coalesce(
    (select case
              when not calendario.tem_funcionalidade('conversas') then 'nao_ve'
              when u.perfil = 'dono' then 'administra'
              else private.nivel_conversas_do_membro(m.permissions)
            end
       from public.usuario u
       left join calendario.members m on m.id = u.member_id
      where u.auth_user_id = auth.uid()
        and u.ativo),
    'nao_ve');
$fn$;

comment on function private.nivel_conversas() is
  'Nível de conversas de quem está logado: nao_ve, ve, responde ou administra. Sem a funcionalidade conversas é nao_ve. Usada nas políticas da central: authenticated precisa do execute.';

-- O buffet cujas conversas quem está logado enxerga; nulo para quem não vê.
-- É o que as políticas comparam com empresa_id.
create or replace function private.empresa_conversas()
returns uuid
language sql
stable
security definer
set search_path to 'public'
as $fn$
  select u.empresa_id
    from public.usuario u
   where u.auth_user_id = auth.uid()
     and u.ativo
     and private.nivel_conversas() <> 'nao_ve';
$fn$;

comment on function private.empresa_conversas() is
  'Buffet das conversas de quem está logado, ou nulo quando o nível é nao_ve. Usada nas políticas da central e do bucket whatsapp-midia: authenticated precisa do execute.';

-- OBRIGATÓRIO: o realtime.apply_rls roda a política como authenticated. Sem o
-- execute destas duas, o lote inteiro do Realtime falha e os avisos do
-- calendário e do histórico param junto (ver 20260929160000_historico_ao_vivo).
-- Por isso o grant é explícito e a seção 11 confere antes de terminar.
revoke execute on function private.nivel_conversas() from public, anon;
revoke execute on function private.empresa_conversas() from public, anon;
grant execute on function private.nivel_conversas() to authenticated;
grant execute on function private.empresa_conversas() to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. AS TABELAS
-- ═══════════════════════════════════════════════════════════════════════════
-- A conversa guarda o cliente com a chave composta (cliente_id, empresa_id),
-- como o negócio: o banco não deixa ligar a conversa a cliente de outro
-- buffet. Para isso dim_cliente precisa de unique (id, empresa_id), que ainda
-- não existia em 29/09/2026 (o id já é único: a unique nova não barra nada).
do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.dim_cliente'::regclass and conname = 'dim_cliente_id_empresa') then
    alter table public.dim_cliente add constraint dim_cliente_id_empresa unique (id, empresa_id);
  end if;
end
$$;

-- ── O número do buffet ──
-- Um número por buffet por enquanto (empresa_id unique). on delete restrict:
-- o buffet com número conectado não some deixando uma instância órfã
-- recebendo mensagem. O nome da instância vai na URL da Evolution: o check
-- aceita só r3- seguido de um uuid, e sem ele o gatilho usa o id da linha.
-- Nada aqui é segredo: o token da instância e o hash do segredo do webhook
-- moram em whatsapp_numero_segredo, que a tela não lê.
create table if not exists public.whatsapp_numero (
  id                   uuid primary key default gen_random_uuid(),
  empresa_id           uuid not null unique references public.empresa(id) on delete restrict,
  instance_name        text not null unique,
  telefone             text,
  nome_perfil          text,
  status               text not null default 'nao_conectado',
  status_em            timestamptz,
  status_motivo        text,
  robo_ligado          boolean not null default false,
  checklist_aceito_em  timestamptz,
  checklist_aceito_por uuid references auth.users(id) on delete set null,
  criado_em            timestamptz not null default now(),
  atualizado_em        timestamptz not null default now(),
  constraint whatsapp_numero_status_check check (status in (
    'nao_conectado', 'aguardando_qr', 'conectado', 'desconectado', 'numero_diferente', 'recusado'
  )),
  constraint whatsapp_numero_instancia_formato
    check (instance_name ~ '^r3-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  constraint whatsapp_numero_telefone_digitos check (telefone ~ '^[0-9]{5,15}$')
);

comment on table public.whatsapp_numero is
  'O WhatsApp do buffet na Evolution API (um por buffet). A tela lê; só o servidor grava.';
comment on column public.whatsapp_numero.telefone is
  'Dígitos do ownerJid, gravados na primeira conexão. A trava de número compara a conexão nova com ele.';
comment on column public.whatsapp_numero.robo_ligado is
  'Fica para a etapa do robô; nasce desligado.';

-- ── O segredo do número (só o servidor) ──
-- RLS ligada, sem política e sem grant para a tela. O segredo do webhook fica
-- só em hash (sha256 hex): ele vai no cabeçalho x-r3-segredo que a Evolution
-- manda, e a whatsapp-entrada compara o hash do cabeçalho com este.
-- Cada "Conectar" troca o segredo, e o anterior continua valendo por 30
-- minutos (segredo_anterior_hash até segredo_anterior_ate): a Evolution fixa
-- o cabeçalho na hora em que emite o evento e repete o mesmo pedido por até
-- uns 25 minutos quando a entrada falha; e entre gravar o hash novo e a
-- Evolution aceitar o webhook novo ainda sai evento com o segredo velho. Sem
-- a convivência, esses eventos levavam 401, que a Evolution não repete.
-- conectando_ate é a vez de quem está conectando: dois "Conectar" ao mesmo
-- tempo (duas abas, dois administradores) deixariam o banco com o hash de um
-- e a Evolution com o segredo do outro.
create table if not exists public.whatsapp_numero_segredo (
  numero_id             uuid primary key references public.whatsapp_numero(id) on delete cascade,
  token_instancia       text,
  segredo_webhook_hash  text not null,
  segredo_anterior_hash text,
  segredo_anterior_ate  timestamptz,
  conectando_ate        timestamptz,
  atualizado_em         timestamptz not null default now(),
  constraint whatsapp_numero_segredo_hash_formato check (segredo_webhook_hash ~ '^[0-9a-f]{64}$'),
  constraint whatsapp_numero_segredo_anterior_formato check (segredo_anterior_hash ~ '^[0-9a-f]{64}$')
);

comment on table public.whatsapp_numero_segredo is
  'Token da instância na Evolution e hash do segredo do webhook. Só o servidor lê e grava.';

-- ── A conversa (é também o contato) ──
-- Uma por contato por número. O contato chega pelo telefone, pelo LID ou pelos
-- dois: as duas uniques (nulos não conflitam) e o check de pelo menos um.
-- jid é por onde o contato escreveu por último, e é para ele que se responde.
-- telefone é só dígitos com o DDI (até 15, o máximo do E.164); lid é o
-- ...@lid sem o sufixo.
-- O cliente e o negócio vão com a chave composta: apagar o cliente ou o
-- negócio só solta o vínculo (set null só na coluna do id; o empresa_id fica).
create table if not exists public.whatsapp_conversa (
  id                    uuid primary key default gen_random_uuid(),
  empresa_id            uuid not null,
  numero_id             uuid not null references public.whatsapp_numero(id) on delete cascade,
  jid                   text not null,
  telefone              text,
  lid                   text,
  nome_contato          text,
  cliente_id            uuid,
  lead_id               uuid,
  estado                text not null default 'equipe',
  versao                integer not null default 0,
  assumida_por          uuid references auth.users(id) on delete set null,
  assumida_em           timestamptz,
  estado_motivo         text,
  ultima_mensagem_em    timestamptz,
  ultima_mensagem_previa text,
  ultima_do_cliente_em  timestamptz,
  ultima_do_cliente_recebida_em timestamptz,
  ultima_da_equipe_em   timestamptz,
  existia_antes         boolean not null default false,
  ignorada              boolean not null default false,
  criado_em             timestamptz not null default now(),
  atualizado_em         timestamptz not null default now(),
  constraint whatsapp_conversa_estado_check check (estado in ('robo', 'aguardando_equipe', 'equipe')),
  constraint whatsapp_conversa_contato check (telefone is not null or lid is not null),
  constraint whatsapp_conversa_telefone_digitos check (telefone ~ '^[0-9]{5,15}$'),
  constraint whatsapp_conversa_previa_curta check (char_length(ultima_mensagem_previa) <= 140),
  constraint whatsapp_conversa_telefone_unico unique (numero_id, telefone),
  constraint whatsapp_conversa_lid_unico unique (numero_id, lid),
  constraint whatsapp_conversa_lead_fk foreign key (lead_id, empresa_id)
    references public.fato_lead (id, empresa_id) on delete set null (lead_id),
  constraint whatsapp_conversa_cliente_fk foreign key (cliente_id, empresa_id)
    references public.dim_cliente (id, empresa_id) on delete set null (cliente_id)
);

-- A lista da tela: as conversas do buffet, a mais recente primeiro. O id
-- desempata duas conversas com a última mensagem no mesmo instante: a página
-- seguinte continua do par (hora, id) e nenhuma cai no vão entre as páginas.
create index if not exists idx_whatsapp_conversa_lista
  on public.whatsapp_conversa (empresa_id, ultima_mensagem_em desc nulls last, id desc);

comment on table public.whatsapp_conversa is
  'Uma conversa por contato por número do buffet. empresa_id vem do número (gatilho).';
comment on column public.whatsapp_conversa.ultima_do_cliente_recebida_em is
  'Quando a última mensagem do cliente chegou ao Regra+ (relógio do banco). O ponto de não lida compara com whatsapp_leitura.lida_ate, que também é do relógio do banco: a mensagem que chega atrasada com hora antiga do WhatsApp ainda acende o ponto.';
comment on column public.whatsapp_conversa.existia_antes is
  'A conversa já existia no celular antes de conectar (veio da sincronização).';
comment on column public.whatsapp_conversa.ignorada is
  'Contato na lista de ignorados do buffet (fornecedor, equipe).';

-- ── A mensagem ──
-- A unique é (numero_id, wa_id, de_mim): a mesma do contrato com wa_id antes,
-- para a busca da reação e da edição, que só sabe o wa_id, usar o índice.
-- O on conflict (numero_id, de_mim, wa_id) acha a unique pelas colunas, em
-- qualquer ordem. A mensagem não é apagada pela central: apagada_em marca e o
-- texto fica guardado. A edição também não apaga nada: o texto de antes da
-- primeira edição fica em texto_original (quem edita pelo WhatsApp não reescreve
-- o registro do Regra+). do_historico marca a mensagem que veio da
-- sincronização ao conectar: ela não acende o ponto de não lida.
create table if not exists public.whatsapp_mensagem (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null,
  numero_id        uuid not null references public.whatsapp_numero(id) on delete cascade,
  conversa_id      uuid not null references public.whatsapp_conversa(id) on delete cascade,
  wa_id            text not null,
  de_mim           boolean not null,
  autor            text not null,
  autor_usuario_id uuid references auth.users(id) on delete set null,
  tipo             text not null,
  texto            text,
  texto_original   text,
  do_historico     boolean not null default false,
  midia            jsonb,
  midia_status     text,
  responde_a       text,
  reacoes          jsonb not null default '{}'::jsonb,
  editada_em       timestamptz,
  apagada_em       timestamptz,
  status_envio     text,
  enviada_em       timestamptz not null,
  recebida_em      timestamptz not null default now(),
  constraint whatsapp_mensagem_autor_check check (autor in (
    'cliente', 'robo', 'equipe_painel', 'equipe_celular', 'automacao', 'sistema'
  )),
  constraint whatsapp_mensagem_tipo_check check (tipo in (
    'texto', 'audio', 'imagem', 'documento', 'video', 'figurinha', 'localizacao', 'contato', 'enquete', 'outro'
  )),
  constraint whatsapp_mensagem_midia_status_check check (midia_status in (
    'pendente', 'baixada', 'grande_demais', 'nao_baixa', 'falhou'
  )),
  constraint whatsapp_mensagem_status_envio_check check (status_envio in (
    'pendente', 'servidor', 'entregue', 'lida', 'erro'
  )),
  -- O cliente nunca é de_mim e o que sai do buffet nunca é do cliente
  -- (o aviso do sistema fica de fora da regra).
  constraint whatsapp_mensagem_autor_de_mim check (autor = 'sistema' or (autor = 'cliente') = (not de_mim)),
  constraint whatsapp_mensagem_status_so_de_mim check (status_envio is null or de_mim),
  constraint whatsapp_mensagem_midia_objeto check (midia is null or jsonb_typeof(midia) = 'object'),
  constraint whatsapp_mensagem_reacoes_objeto check (jsonb_typeof(reacoes) = 'object'),
  constraint whatsapp_mensagem_unica unique (numero_id, wa_id, de_mim)
);

-- A conversa aberta: as mensagens da mais nova para a mais velha. A hora do
-- WhatsApp vem em segundos e uma rajada ("Oi", "quero orçamento", "para 100
-- pessoas") cai no mesmo segundo: recebida_em põe na ordem em que chegaram e o
-- id desempata o resto. A página seguinte continua do trio (enviada_em,
-- recebida_em, id): nenhuma mensagem do mesmo segundo cai no vão entre páginas.
create index if not exists idx_whatsapp_mensagem_conversa
  on public.whatsapp_mensagem (conversa_id, enviada_em desc, recebida_em desc, id desc);

comment on table public.whatsapp_mensagem is
  'Cada mensagem da conversa, do cliente ou do buffet. Só cresce: a central não apaga mensagem (apagada_em marca).';
comment on column public.whatsapp_mensagem.midia is
  '{mimetype, nome_arquivo, tamanho, segundos, caminho}; o caminho é <empresa_id>/<conversa_id>/<id da mensagem>.<ext> no bucket whatsapp-midia.';
comment on column public.whatsapp_mensagem.texto_original is
  'O texto de antes da primeira edição. Nulo quando a mensagem nunca foi editada.';
comment on column public.whatsapp_mensagem.do_historico is
  'Veio da sincronização ao conectar (MESSAGES_SET): não acende o ponto de não lida.';
comment on column public.whatsapp_mensagem.reacoes is
  'A reação de cada lado: {"cliente": emoji, "equipe": emoji}.';

-- ── O que o sistema envia (só o servidor) ──
-- É por este registro que o eco do que o sistema mandou se separa do que a
-- equipe digitou no celular: fromMe com wa_id aqui é robô ou painel; fora
-- daqui é a equipe pelo celular. Nasce vazio no marco 1.
create table if not exists public.whatsapp_envio (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null,
  numero_id     uuid not null references public.whatsapp_numero(id) on delete cascade,
  conversa_id   uuid references public.whatsapp_conversa(id) on delete cascade,
  chave         text not null unique,
  origem        text not null,
  usuario_id    uuid,
  wa_id         text,
  estado        text not null default 'reservado',
  texto         text,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint whatsapp_envio_origem_check check (origem in ('robo', 'painel')),
  constraint whatsapp_envio_estado_check check (estado in ('reservado', 'aceito', 'confirmado', 'erro', 'descartado')),
  constraint whatsapp_envio_wa_id_unico unique (numero_id, wa_id)
);

create index if not exists idx_whatsapp_envio_conversa on public.whatsapp_envio (conversa_id);

comment on table public.whatsapp_envio is
  'Tudo que o sistema envia pelo número (robô ou painel), para separar o eco do sistema da equipe pelo celular. Só o servidor lê e grava.';

-- ── Até onde cada pessoa leu ──
-- O ponto de não lida da tela é ultima_do_cliente_em > lida_ate da pessoa.
-- Grava só pela RPC whatsapp_marcar_lida.
create table if not exists public.whatsapp_leitura (
  conversa_id uuid not null references public.whatsapp_conversa(id) on delete cascade,
  usuario_id  uuid not null references auth.users(id) on delete cascade,
  empresa_id  uuid not null,
  lida_ate    timestamptz not null,
  primary key (conversa_id, usuario_id)
);

comment on table public.whatsapp_leitura is
  'Até onde cada pessoa leu cada conversa. Cada um lê só a própria linha; grava pela RPC whatsapp_marcar_lida.';

-- ── A fila crua do webhook (só o servidor) ──
-- A whatsapp-entrada grava o corpo como veio e responde 200 na hora; o
-- processamento vem depois (na mesma chamada ou pelo agendador). A unique
-- barra a mesma entrega repetida (a Evolution tenta até 10 vezes).
-- proxima_em é a vez da linha: quem pega a linha para processar empurra
-- proxima_em para depois do tempo máximo de uma execução (a outra ponta, o
-- agendador ou o próprio webhook, não pega a mesma linha enquanto ela roda) e,
-- a cada tentativa, um pouco mais longe (a linha que falha de novo espera mais,
-- em vez de gastar as 8 tentativas em 8 minutos).
create table if not exists public.whatsapp_entrada (
  id            bigint generated always as identity primary key,
  numero_id     uuid references public.whatsapp_numero(id) on delete cascade,
  instance_name text not null,
  evento        text not null,
  chave         text not null,
  corpo         jsonb not null,
  recebido_em   timestamptz not null default now(),
  processado_em timestamptz,
  tentativas    integer not null default 0,
  proxima_em    timestamptz,
  erro          text,
  constraint whatsapp_entrada_unica unique (instance_name, evento, chave)
);

-- O agendador procura o que ficou para trás (supabase/agendador/whatsapp.sql).
create index if not exists idx_whatsapp_entrada_pendente
  on public.whatsapp_entrada (recebido_em) where processado_em is null;

comment on table public.whatsapp_entrada is
  'Fila crua do webhook da Evolution. Tem telefone e texto de cliente: só o servidor lê; a limpeza apaga o processado depois de 7 dias.';

-- ── O registro da central ──
-- Erros das funções e ações no número, com quem fez. Sem chave estrangeira de
-- propósito: o registro fica mesmo depois de apagar a conexão do buffet.
create table if not exists public.whatsapp_registro (
  id         bigint generated always as identity primary key,
  empresa_id uuid,
  numero_id  uuid,
  tipo       text not null,
  origem     text not null,
  usuario_id uuid,
  detalhe    jsonb,
  criado_em  timestamptz not null default now(),
  constraint whatsapp_registro_tipo_check check (tipo in ('erro', 'acao'))
);

create index if not exists idx_whatsapp_registro_empresa
  on public.whatsapp_registro (empresa_id, criado_em desc);

comment on table public.whatsapp_registro is
  'Erros das funções e ações no número (conectar, desconectar, apagar, aceitar_checklist, trava_numero, vigia, definir_nivel, ignorar_conversa, segredo_recusado, historico_so_lid). Quem administra as conversas do buffet lê.';

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. OS GATILHOS
-- ═══════════════════════════════════════════════════════════════════════════
-- ── O número não muda de buffet nem de instância ──
-- Conversa, mensagem e envio copiam o empresa_id do número; se o número
-- mudasse de buffet, tudo o que já foi gravado ficaria no buffet errado. O
-- nome da instância é o endereço na Evolution. Na criação, sem nome, vale
-- r3-<id da linha>.
create or replace function private.whatsapp_numero_fixo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if tg_op = 'INSERT' then
    new.instance_name := coalesce(new.instance_name, 'r3-' || new.id::text);
    return new;
  end if;
  if new.empresa_id is distinct from old.empresa_id or new.instance_name is distinct from old.instance_name then
    raise exception 'O número do WhatsApp não muda de buffet nem de instância; apague a conexão e conecte de novo'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$fn$;

revoke execute on function private.whatsapp_numero_fixo() from public, anon, authenticated;

drop trigger if exists trg_whatsapp_numero_fixo on public.whatsapp_numero;
create trigger trg_whatsapp_numero_fixo
  before insert or update on public.whatsapp_numero
  for each row execute function private.whatsapp_numero_fixo();

-- ── O buffet carimbado pelo número ──
-- Conversa, mensagem e envio levam o empresa_id do número (é por ele que a RLS
-- e o filtro do tempo real separam os buffets, sem join). O servidor pode
-- mandar o empresa_id ou não; mandando diferente do número, é erro. A mensagem
-- e o envio têm de ser de conversa do mesmo número. Depois de gravada, a
-- linha não muda de número, de buffet nem de conversa.
-- Uma função para as três tabelas: o PL/pgSQL compila uma cópia por tabela, e
-- o conversa_id só é lido fora da conversa.
create or replace function private.whatsapp_carimbo_pelo_numero()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  _empresa            uuid;
  _numero_da_conversa uuid;
begin
  if tg_op = 'UPDATE' then
    if new.numero_id is distinct from old.numero_id or new.empresa_id is distinct from old.empresa_id then
      raise exception '% não muda de número nem de buffet', tg_table_name using errcode = 'check_violation';
    end if;
    if tg_table_name <> 'whatsapp_conversa' then
      if new.conversa_id is distinct from old.conversa_id then
        raise exception '% não muda de conversa', tg_table_name using errcode = 'check_violation';
      end if;
    end if;
    return new;
  end if;

  select n.empresa_id into _empresa from public.whatsapp_numero n where n.id = new.numero_id;
  if _empresa is null then
    raise exception 'O número % não existe', new.numero_id using errcode = 'foreign_key_violation';
  end if;
  if new.empresa_id is not null and new.empresa_id <> _empresa then
    raise exception 'O buffet % não é o do número %', new.empresa_id, new.numero_id using errcode = 'check_violation';
  end if;
  new.empresa_id := _empresa;

  if tg_table_name <> 'whatsapp_conversa' then
    if new.conversa_id is not null then
      select c.numero_id into _numero_da_conversa from public.whatsapp_conversa c where c.id = new.conversa_id;
      if _numero_da_conversa is distinct from new.numero_id then
        raise exception 'A conversa % não é do número %', new.conversa_id, new.numero_id using errcode = 'check_violation';
      end if;
    end if;
  end if;
  return new;
end;
$fn$;

revoke execute on function private.whatsapp_carimbo_pelo_numero() from public, anon, authenticated;

drop trigger if exists trg_whatsapp_conversa_carimbo on public.whatsapp_conversa;
create trigger trg_whatsapp_conversa_carimbo
  before insert or update on public.whatsapp_conversa
  for each row execute function private.whatsapp_carimbo_pelo_numero();

drop trigger if exists trg_whatsapp_mensagem_carimbo on public.whatsapp_mensagem;
create trigger trg_whatsapp_mensagem_carimbo
  before insert or update on public.whatsapp_mensagem
  for each row execute function private.whatsapp_carimbo_pelo_numero();

drop trigger if exists trg_whatsapp_envio_carimbo on public.whatsapp_envio;
create trigger trg_whatsapp_envio_carimbo
  before insert or update on public.whatsapp_envio
  for each row execute function private.whatsapp_carimbo_pelo_numero();

-- ── A leitura carimbada pela conversa ──
create or replace function private.whatsapp_carimbo_pela_conversa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  _empresa uuid;
begin
  if tg_op = 'UPDATE' then
    if new.conversa_id is distinct from old.conversa_id or new.empresa_id is distinct from old.empresa_id then
      raise exception 'A leitura não muda de conversa nem de buffet' using errcode = 'check_violation';
    end if;
    return new;
  end if;

  select c.empresa_id into _empresa from public.whatsapp_conversa c where c.id = new.conversa_id;
  if _empresa is null then
    raise exception 'A conversa % não existe', new.conversa_id using errcode = 'foreign_key_violation';
  end if;
  if new.empresa_id is not null and new.empresa_id <> _empresa then
    raise exception 'O buffet % não é o da conversa %', new.empresa_id, new.conversa_id using errcode = 'check_violation';
  end if;
  new.empresa_id := _empresa;
  return new;
end;
$fn$;

revoke execute on function private.whatsapp_carimbo_pela_conversa() from public, anon, authenticated;

drop trigger if exists trg_whatsapp_leitura_carimbo on public.whatsapp_leitura;
create trigger trg_whatsapp_leitura_carimbo
  before insert or update on public.whatsapp_leitura
  for each row execute function private.whatsapp_carimbo_pela_conversa();

-- ── A prévia da lista ──
-- O texto numa linha só (quebra de linha e espaço repetido viram um espaço);
-- sem texto, o rótulo do tipo; a apagada vira "Mensagem apagada" (a lista não
-- mostra o que o cliente tirou). Até 140 caracteres. Uma função só para os
-- dois gatilhos abaixo: a prévia da mensagem nova e a da mensagem mudada.
create or replace function private.whatsapp_previa(p_tipo text, p_texto text, p_apagada boolean)
returns text
language sql
immutable
set search_path to ''
as $fn$
  select left(case
                when p_apagada then 'Mensagem apagada'
                else coalesce(nullif(btrim(regexp_replace(coalesce(p_texto, ''), '\s+', ' ', 'g')), ''),
                              case p_tipo
                                when 'audio'       then 'Áudio'
                                when 'imagem'      then 'Foto'
                                when 'documento'   then 'Documento'
                                when 'video'       then 'Vídeo'
                                when 'figurinha'   then 'Figurinha'
                                when 'localizacao' then 'Localização'
                                when 'contato'     then 'Contato'
                                when 'enquete'     then 'Enquete'
                                else 'Mensagem'
                              end)
              end,
              140);
$fn$;

revoke execute on function private.whatsapp_previa(text, text, boolean) from public, anon, authenticated;

-- ── A conversa em dia a cada mensagem ──
-- A lista da tela ordena por ultima_mensagem_em e mostra a prévia; o ponto de
-- não lida compara ultima_do_cliente_recebida_em com a leitura da pessoa.
-- A sincronização do histórico entrega mensagem velha depois da nova: a última
-- mensagem e a prévia só andam para a frente (enviada_em >= a que está lá).
-- As horas do cliente e da equipe ficam com a maior (greatest ignora nulo), para
-- a mensagem velha do cliente que chega depois não sumir do ponto de não lida
-- quando ela ainda é a mais recente dele.
-- A mensagem do cliente que veio da sincronização (do_historico) não mexe nas
-- horas do cliente: sem isso, conectar acendia o ponto de não lida em todas as
-- conversas antigas do celular, que ninguém do Regra+ leu ainda.
-- ultima_do_cliente_recebida_em é a CHEGADA ao banco (recebida_em), o mesmo
-- relógio da leitura: a mensagem que o cliente mandou às 10:10 e só chegou às
-- 11:00 (a VPS caiu) acende o ponto de quem abriu a conversa às 10:30.
-- O where só atualiza quando algo muda: mensagem velha que não mexe em nada
-- não gera aviso de tempo real à toa. A do cliente sempre muda (a chegada é
-- sempre a mais nova).
create or replace function private.whatsapp_mensagem_na_conversa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  _previa  text := private.whatsapp_previa(new.tipo, new.texto, new.apagada_em is not null);
  _cliente boolean := new.autor = 'cliente' and not new.do_historico;
  _equipe  boolean := new.autor in ('equipe_painel', 'equipe_celular');
begin
  update public.whatsapp_conversa c
     set ultima_mensagem_em     = case when new.enviada_em >= coalesce(c.ultima_mensagem_em, '-infinity'::timestamptz)
                                       then new.enviada_em else c.ultima_mensagem_em end,
         ultima_mensagem_previa = case when new.enviada_em >= coalesce(c.ultima_mensagem_em, '-infinity'::timestamptz)
                                       then _previa else c.ultima_mensagem_previa end,
         ultima_do_cliente_em   = case when _cliente then greatest(c.ultima_do_cliente_em, new.enviada_em)
                                       else c.ultima_do_cliente_em end,
         ultima_do_cliente_recebida_em = case when _cliente then greatest(c.ultima_do_cliente_recebida_em, new.recebida_em)
                                              else c.ultima_do_cliente_recebida_em end,
         ultima_da_equipe_em    = case when _equipe then greatest(c.ultima_da_equipe_em, new.enviada_em)
                                       else c.ultima_da_equipe_em end
   where c.id = new.conversa_id
     and (new.enviada_em >= coalesce(c.ultima_mensagem_em, '-infinity'::timestamptz)
          or _cliente
          or (_equipe and new.enviada_em > coalesce(c.ultima_da_equipe_em, '-infinity'::timestamptz)));
  return null;
end;
$fn$;

revoke execute on function private.whatsapp_mensagem_na_conversa() from public, anon, authenticated;

drop trigger if exists trg_whatsapp_mensagem_na_conversa on public.whatsapp_mensagem;
create trigger trg_whatsapp_mensagem_na_conversa
  after insert on public.whatsapp_mensagem
  for each row execute function private.whatsapp_mensagem_na_conversa();

-- ── A prévia acompanha a edição e a apagada ──
-- Quando a mensagem editada ou apagada é a última da conversa, a prévia muda
-- junto. "A última" é a mesma do gatilho de cima: a de maior enviada_em e, no
-- mesmo segundo, a que chegou por último (recebida_em).
create or replace function private.whatsapp_mensagem_mudou_na_conversa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  _previa text;
begin
  if new.texto is not distinct from old.texto and new.apagada_em is not distinct from old.apagada_em then
    return null;
  end if;
  if exists (select 1
               from public.whatsapp_mensagem m
              where m.conversa_id = new.conversa_id
                and (m.enviada_em, m.recebida_em) > (new.enviada_em, new.recebida_em)) then
    return null;
  end if;
  _previa := private.whatsapp_previa(new.tipo, new.texto, new.apagada_em is not null);
  update public.whatsapp_conversa c
     set ultima_mensagem_previa = _previa
   where c.id = new.conversa_id
     and c.ultima_mensagem_em = new.enviada_em
     and c.ultima_mensagem_previa is distinct from _previa;
  return null;
end;
$fn$;

revoke execute on function private.whatsapp_mensagem_mudou_na_conversa() from public, anon, authenticated;

drop trigger if exists trg_whatsapp_mensagem_mudou_na_conversa on public.whatsapp_mensagem;
create trigger trg_whatsapp_mensagem_mudou_na_conversa
  after update of texto, apagada_em on public.whatsapp_mensagem
  for each row execute function private.whatsapp_mensagem_mudou_na_conversa();

-- ── atualizado_em ──
-- O mesmo public.crm_touch() das tabelas do CRM.
drop trigger if exists trg_whatsapp_numero_touch on public.whatsapp_numero;
create trigger trg_whatsapp_numero_touch before update on public.whatsapp_numero
  for each row execute function public.crm_touch();

drop trigger if exists trg_whatsapp_numero_segredo_touch on public.whatsapp_numero_segredo;
create trigger trg_whatsapp_numero_segredo_touch before update on public.whatsapp_numero_segredo
  for each row execute function public.crm_touch();

drop trigger if exists trg_whatsapp_conversa_touch on public.whatsapp_conversa;
create trigger trg_whatsapp_conversa_touch before update on public.whatsapp_conversa
  for each row execute function public.crm_touch();

drop trigger if exists trg_whatsapp_envio_touch on public.whatsapp_envio;
create trigger trg_whatsapp_envio_touch before update on public.whatsapp_envio
  for each row execute function public.crm_touch();

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. QUEM LÊ E QUEM ESCREVE
-- ═══════════════════════════════════════════════════════════════════════════
-- RLS ligada em todas. A tela só lê; nenhum insert, update ou delete para
-- authenticated em tabela nenhuma (a escrita é do servidor e das RPCs).
-- anon não tem nada. Os default privileges do Supabase dão tudo a anon e
-- authenticated na criação: o revoke all tira, e o grant devolve só o select
-- onde há política. As funções vão sempre em (select ...), para o Postgres
-- avaliar uma vez por consulta e não uma por linha.
do $$
declare
  _t text;
begin
  foreach _t in array array[
    'whatsapp_numero', 'whatsapp_numero_segredo', 'whatsapp_conversa', 'whatsapp_mensagem',
    'whatsapp_envio', 'whatsapp_leitura', 'whatsapp_entrada', 'whatsapp_registro'
  ] loop
    execute format('revoke all on public.%I from public, anon, authenticated', _t);
    execute format('grant select, insert, update, delete on public.%I to service_role', _t);
  end loop;
end
$$;

alter table public.whatsapp_numero enable row level security;
alter table public.whatsapp_numero_segredo enable row level security;
alter table public.whatsapp_conversa enable row level security;
alter table public.whatsapp_mensagem enable row level security;
alter table public.whatsapp_envio enable row level security;
alter table public.whatsapp_leitura enable row level security;
alter table public.whatsapp_entrada enable row level security;
alter table public.whatsapp_registro enable row level security;

-- O número: todas as colunas são seguras (o sensível está em _segredo), mas o
-- grant é por coluna. Coluna nova não aparece para a tela sem entrar aqui; e
-- enquanto não entrar, o select('*') da tela dá permissão negada: liste as
-- colunas na tela ou acrescente a coluna ao grant.
drop policy if exists whatsapp_numero_leitura on public.whatsapp_numero;
create policy whatsapp_numero_leitura on public.whatsapp_numero for select to authenticated
  using (empresa_id = (select private.empresa_conversas()));

grant select (id, empresa_id, instance_name, telefone, nome_perfil, status, status_em, status_motivo,
              robo_ligado, checklist_aceito_em, checklist_aceito_por, criado_em, atualizado_em)
  on public.whatsapp_numero to authenticated;

drop policy if exists whatsapp_conversa_leitura on public.whatsapp_conversa;
create policy whatsapp_conversa_leitura on public.whatsapp_conversa for select to authenticated
  using (empresa_id = (select private.empresa_conversas()));

grant select on public.whatsapp_conversa to authenticated;

drop policy if exists whatsapp_mensagem_leitura on public.whatsapp_mensagem;
create policy whatsapp_mensagem_leitura on public.whatsapp_mensagem for select to authenticated
  using (empresa_id = (select private.empresa_conversas()));

grant select on public.whatsapp_mensagem to authenticated;

-- A leitura: cada um vê só a própria.
drop policy if exists whatsapp_leitura_propria on public.whatsapp_leitura;
create policy whatsapp_leitura_propria on public.whatsapp_leitura for select to authenticated
  using (empresa_id = (select private.empresa_conversas()) and usuario_id = (select auth.uid()));

grant select on public.whatsapp_leitura to authenticated;

-- O registro: só quem administra as conversas do buffet.
drop policy if exists whatsapp_registro_leitura on public.whatsapp_registro;
create policy whatsapp_registro_leitura on public.whatsapp_registro for select to authenticated
  using (empresa_id = (select private.empresa_conversas()) and (select private.nivel_conversas()) = 'administra');

grant select on public.whatsapp_registro to authenticated;

-- whatsapp_numero_segredo, whatsapp_envio e whatsapp_entrada: RLS ligada, sem
-- política e sem grant para a tela. Só o servidor.

-- ═══════════════════════════════════════════════════════════════════════════
-- 6. AS RPCs DA TELA
-- ═══════════════════════════════════════════════════════════════════════════
-- Todas security definer com search_path public, execute só para
-- authenticated. O buffet é sempre o de quem chama (private.empresa_conversas),
-- nunca um parâmetro.

-- O acesso de quem está logado, para a tela e para a whatsapp-instancia.
-- empresa_id só vem quando o nível não é nao_ve. eh_dono é o dono de verdade
-- do buffet (empresa.dono_user_id), o único que apaga a conexão; também só
-- vale com acesso à central, e aí sempre vem junto com o empresa_id.
create or replace function public.whatsapp_meu_acesso()
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $fn$
  select jsonb_build_object(
           'nivel', a.nivel,
           'empresa_id', case when a.nivel <> 'nao_ve' then u.empresa_id end,
           'perfil', u.perfil,
           'eh_dono', a.nivel <> 'nao_ve' and coalesce(e.dono_user_id = auth.uid(), false))
    from (select private.nivel_conversas() as nivel) a
    left join public.usuario u on u.auth_user_id = auth.uid() and u.ativo
    left join public.empresa e on e.id = u.empresa_id;
$fn$;

comment on function public.whatsapp_meu_acesso() is
  '{nivel, empresa_id, perfil, eh_dono} de quem está logado na central de conversas. empresa_id só com nível diferente de nao_ve.';

revoke execute on function public.whatsapp_meu_acesso() from public, anon;
grant execute on function public.whatsapp_meu_acesso() to authenticated;

-- Marca a conversa como lida até um instante (padrão: agora). Só anda para a
-- frente (greatest) e nunca passa de agora: uma data no futuro esconderia as
-- mensagens que ainda vão chegar.
create or replace function public.whatsapp_marcar_lida(p_conversa uuid, p_ate timestamptz default now())
returns void
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_empresa uuid := private.empresa_conversas();
  v_uid     uuid := auth.uid();
  v_ate     timestamptz := least(coalesce(p_ate, now()), now());
begin
  if v_empresa is null or v_uid is null then
    raise exception 'Sem acesso às conversas do buffet' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.whatsapp_conversa c where c.id = p_conversa and c.empresa_id = v_empresa) then
    raise exception 'Conversa não encontrada' using errcode = 'no_data_found';
  end if;

  insert into public.whatsapp_leitura as l (conversa_id, usuario_id, empresa_id, lida_ate)
  values (p_conversa, v_uid, v_empresa, v_ate)
  on conflict (conversa_id, usuario_id)
  do update set lida_ate = greatest(l.lida_ate, excluded.lida_ate)
   where l.lida_ate < excluded.lida_ate;
end;
$fn$;

revoke execute on function public.whatsapp_marcar_lida(uuid, timestamptz) from public, anon;
grant execute on function public.whatsapp_marcar_lida(uuid, timestamptz) to authenticated;

-- Define o nível de conversas de uma pessoa da equipe. Só quem administra as
-- conversas E é gestor do CRM (dono ou admin da equipe). A pessoa tem de ser
-- da equipe do dono do mesmo buffet, e ninguém muda o próprio nível (evita se
-- trancar fora). Grava por merge (||): o resto de permissions fica. A trava da
-- seção 7 só deixa o nível mudar por aqui: o set_config abaixo é o crachá,
-- vale só dentro desta transação e é apagado logo depois do update.
create or replace function public.whatsapp_definir_nivel(p_member uuid, p_nivel text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_empresa uuid := private.empresa_conversas();
  v_dono    uuid;
  v_alvo    record;
begin
  if v_empresa is null or private.nivel_conversas() <> 'administra' or not private.e_gestor_crm() then
    raise exception 'Só o dono ou o admin da equipe que administra as conversas muda o nível da equipe'
      using errcode = 'insufficient_privilege';
  end if;
  if p_nivel is null or p_nivel not in ('nao_ve', 've', 'responde', 'administra') then
    raise exception 'Nível de conversas inválido: %', coalesce(p_nivel, 'vazio') using errcode = 'invalid_parameter_value';
  end if;

  select e.dono_user_id into v_dono from public.empresa e where e.id = v_empresa;

  select m.id, m.member_user_id, m.permissions into v_alvo
    from calendario.members m
   where m.id = p_member
     and m.owner_id = v_dono
     for update;
  if not found then
    raise exception 'Essa pessoa não é da equipe do buffet' using errcode = 'no_data_found';
  end if;
  if v_alvo.member_user_id = auth.uid()
     or exists (select 1 from public.usuario u where u.auth_user_id = auth.uid() and u.member_id = p_member) then
    raise exception 'Você não pode mudar o seu próprio nível de conversas' using errcode = 'insufficient_privilege';
  end if;

  perform set_config('regra3.nivel_conversas_pela_central', 'sim', true);
  update calendario.members m
     set permissions = m.permissions || jsonb_build_object('conversas', p_nivel)
   where m.id = p_member;
  perform set_config('regra3.nivel_conversas_pela_central', '', true);

  insert into public.whatsapp_registro (empresa_id, numero_id, tipo, origem, usuario_id, detalhe)
  values (v_empresa,
          (select n.id from public.whatsapp_numero n where n.empresa_id = v_empresa),
          'acao', 'definir_nivel', auth.uid(),
          jsonb_build_object('member_id', p_member,
                             'de', private.nivel_conversas_do_membro(v_alvo.permissions),
                             'para', p_nivel));
end;
$fn$;

revoke execute on function public.whatsapp_definir_nivel(uuid, text) from public, anon;
grant execute on function public.whatsapp_definir_nivel(uuid, text) to authenticated;

-- Põe ou tira a conversa da lista de ignorados (fornecedor, equipe). Só quem
-- administra as conversas do buffet.
create or replace function public.whatsapp_ignorar_conversa(p_conversa uuid, p_ignorar boolean)
returns void
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_empresa uuid := private.empresa_conversas();
begin
  if v_empresa is null or private.nivel_conversas() <> 'administra' then
    raise exception 'Só quem administra as conversas do buffet muda a lista de ignorados'
      using errcode = 'insufficient_privilege';
  end if;
  if p_ignorar is null then
    raise exception 'Diga se a conversa fica ignorada ou não' using errcode = 'invalid_parameter_value';
  end if;
  if not exists (select 1 from public.whatsapp_conversa c where c.id = p_conversa and c.empresa_id = v_empresa) then
    raise exception 'Conversa não encontrada' using errcode = 'no_data_found';
  end if;

  update public.whatsapp_conversa c
     set ignorada = p_ignorar
   where c.id = p_conversa
     and c.empresa_id = v_empresa
     and c.ignorada is distinct from p_ignorar;

  if found then
    insert into public.whatsapp_registro (empresa_id, numero_id, tipo, origem, usuario_id, detalhe)
    select c.empresa_id, c.numero_id, 'acao', 'ignorar_conversa', auth.uid(),
           jsonb_build_object('conversa_id', c.id, 'ignorada', p_ignorar)
      from public.whatsapp_conversa c
     where c.id = p_conversa;
  end if;
end;
$fn$;

revoke execute on function public.whatsapp_ignorar_conversa(uuid, boolean) from public, anon;
grant execute on function public.whatsapp_ignorar_conversa(uuid, boolean) to authenticated;

-- O nível de cada pessoa da equipe, para Minha equipe. Só quem administra. O
-- dono não aparece (não é membro; administra sempre). tem_login diz se a
-- pessoa já entra no sistema (sem login o nível fica guardado para quando
-- entrar).
create or replace function public.whatsapp_niveis_da_equipe()
returns table (member_id uuid, nome text, nivel text, tem_login boolean)
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
declare
  v_empresa uuid := private.empresa_conversas();
  v_dono    uuid;
begin
  if v_empresa is null or private.nivel_conversas() <> 'administra' then
    raise exception 'Só quem administra as conversas do buffet vê o nível da equipe'
      using errcode = 'insufficient_privilege';
  end if;

  select e.dono_user_id into v_dono from public.empresa e where e.id = v_empresa;

  return query
    select m.id, m.name, private.nivel_conversas_do_membro(m.permissions), m.member_user_id is not null
      from calendario.members m
     where m.owner_id = v_dono
     order by lower(m.name), m.id;
end;
$fn$;

revoke execute on function public.whatsapp_niveis_da_equipe() from public, anon;
grant execute on function public.whatsapp_niveis_da_equipe() to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 7. O NÍVEL SÓ MUDA PELA CENTRAL
-- ═══════════════════════════════════════════════════════════════════════════
-- Três portas que esta trava fecha em calendario.members:
-- 1. Trocar o papel em Minha equipe grava permissions inteiro, só com o role
--    (setMemberRole em src/lib/supabase-store.ts: update({ permissions: { role } })).
--    Sem a trava, o nível de conversas sumia a cada troca de papel e a pessoa
--    voltava ao padrão do papel. Agora, se o jsonb novo vem sem a chave, a
--    que estava fica.
-- 2. O dono e o admin da equipe gravam members direto pela API (members_own e
--    members_teamadmin). Sem a trava, o admin da equipe rebaixado para ve se
--    promovia de volta a administra com um update. Agora a chave 'conversas'
--    só muda pela whatsapp_definir_nivel (que liga o crachá
--    regra3.nivel_conversas_pela_central só durante o update dela) ou pelo
--    servidor, sem login (chave de serviço, SQL Editor).
-- 3. O papel também dá nível: sem a chave gravada, o admin da equipe
--    administra. Sem esta parte, o admin rebaixado para ve trocava o papel de
--    um colega sem a chave para admin_equipe; o colega passava a administrar e,
--    pela central, devolvia o nível ao rebaixado. O admin da Regra 3 fazia o
--    mesmo em qualquer buffet pela members_admin. Agora, quando quem troca o
--    papel não é o dono da equipe (owner_id), o nível que o papel subiria
--    fica o de antes, gravado na chave; no insert, quem não é o dono cria a
--    pessoa sem ver as conversas. Só a troca feita pelo dono (que administra
--    sempre e daria o nível pela central de qualquer jeito) segue o padrão do
--    papel. Nem o admin da Regra 3 muda direto.
-- Para voltar alguém ao padrão do papel, grave o nível que o papel daria.
create or replace function private.nivel_conversas_so_pela_central()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  _mudou        boolean;
  _pela_central boolean := coalesce(current_setting('regra3.nivel_conversas_pela_central', true), '') = 'sim';
  _ordem        constant text[] := array['nao_ve', 've', 'responde', 'administra'];
begin
  -- permissions que não é objeto não guarda nível (a regra dá nao_ve): só tira acesso.
  if jsonb_typeof(new.permissions) is distinct from 'object' then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if jsonb_typeof(old.permissions) = 'object'
       and old.permissions ? 'conversas'
       and not (new.permissions ? 'conversas') then
      new.permissions := new.permissions || jsonb_build_object('conversas', old.permissions -> 'conversas');
    end if;
    _mudou := (new.permissions -> 'conversas') is distinct from (old.permissions -> 'conversas');
  else
    _mudou := new.permissions ? 'conversas';
  end if;

  -- O servidor (sem login) e a whatsapp_definir_nivel (crachá) mudam à vontade.
  if auth.uid() is null or _pela_central then
    return new;
  end if;

  if _mudou then
    raise exception 'O nível de conversas só muda em Minha equipe, por quem administra as conversas'
      using errcode = 'insufficient_privilege';
  end if;

  -- A porta 3: o papel não sobe o nível, a não ser pelo dono da equipe.
  if auth.uid() is distinct from new.owner_id then
    if tg_op = 'UPDATE' then
      if array_position(_ordem, private.nivel_conversas_do_membro(new.permissions))
         > array_position(_ordem, private.nivel_conversas_do_membro(old.permissions)) then
        new.permissions := new.permissions
          || jsonb_build_object('conversas', private.nivel_conversas_do_membro(old.permissions));
      end if;
    elsif private.nivel_conversas_do_membro(new.permissions) <> 'nao_ve' then
      new.permissions := new.permissions || jsonb_build_object('conversas', 'nao_ve');
    end if;
  end if;
  return new;
end;
$fn$;

revoke execute on function private.nivel_conversas_so_pela_central() from public, anon, authenticated;

drop trigger if exists trg_membro_nivel_conversas on calendario.members;
create trigger trg_membro_nivel_conversas
  before insert or update of permissions on calendario.members
  for each row execute function private.nivel_conversas_so_pela_central();

-- ═══════════════════════════════════════════════════════════════════════════
-- 8. A FUNCIONALIDADE 'conversas'
-- ═══════════════════════════════════════════════════════════════════════════
-- A mesma função de 20260915100000, com 'conversas' no fim: ela abre tela
-- (Comercial, Conversas, rota /comercial/conversas em src/lib/permissoes.ts).
-- Conferido por teste contra FUNCIONALIDADES. Ninguém ganha a funcionalidade
-- aqui: o admin liga nos grupos de acesso.
create or replace function calendario.funcionalidades_com_tela()
returns text[]
language sql
immutable
set search_path to 'calendario', 'public'
as $$
  select array['eventos', 'proximas_acoes', 'operacoes', 'operacoes_acoes', 'crm',
               'financeiro', 'solucoes', 'meus_dados', 'equipe', 'conversas']::text[];
$$;

revoke all on function calendario.funcionalidades_com_tela() from public, anon, authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 9. OS ARQUIVOS DAS CONVERSAS
-- ═══════════════════════════════════════════════════════════════════════════
-- Bucket privado. Caminho: <empresa_id>/<conversa_id>/<id da mensagem>.<ext>
-- (o id da linha, não o do WhatsApp: o mesmo wa_id pode existir dos dois lados
-- da conversa, e um nome repetido trocaria o arquivo de uma mensagem pelo de
-- outra). A primeira pasta é o que a política usa para separar os buffets, como em
-- crm-documentos, mas sem caminho especial para o admin da Regra 3. Até 5 MB:
-- áudio, foto e PDF (o maior fica "Arquivo grande, veja no celular"). Só o
-- servidor sobe: não há política de escrita. Quem lê pede uma URL assinada.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'whatsapp-midia', 'whatsapp-midia', false,
  5242880,  -- 5 MB
  array['audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/amr',
        'image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists whatsapp_midia_leitura on storage.objects;
create policy whatsapp_midia_leitura on storage.objects for select to authenticated
  using (
    bucket_id = 'whatsapp-midia'
    and (storage.foldername(name))[1] = (select private.empresa_conversas())::text
  );

-- ═══════════════════════════════════════════════════════════════════════════
-- 10. O TEMPO REAL
-- ═══════════════════════════════════════════════════════════════════════════
-- A tela assina INSERT e UPDATE de número, conversa e mensagem com o filtro
-- empresa_id=eq.<buffet> e, a cada aviso, busca de novo pela consulta de
-- sempre. O Realtime aplica a política de select linha a linha, como
-- authenticated e com o login de quem assinou: ninguém recebe aviso de outro
-- buffet no insert e no update (por isso o execute da seção 2).
--
-- Replica identity fica a padrão (não full): no insert e no update o WAL leva
-- a linha nova inteira e o filtro por empresa_id funciona. As tabelas só
-- crescem: a central não apaga mensagem nem conversa. O único delete é a
-- cascata de "Apagar conexão" (whatsapp-instancia, ação apagar). O Realtime
-- não aplica a RLS no delete e, com a replica identity padrão, o aviso leva só
-- o id: quem assina sem filtro recebe os ids apagados, de qualquer buffet. É o
-- mesmo risco aceito em 20260929160000_historico_ao_vivo (nenhum dado vai
-- junto). A tela assina com filtro e não recebe esse delete.
-- whatsapp_leitura e whatsapp_registro ficam fora: a tela busca quando precisa.
do $$
declare
  _t text;
begin
  foreach _t in array array['whatsapp_numero', 'whatsapp_conversa', 'whatsapp_mensagem'] loop
    if not exists (
      select 1
        from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = _t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', _t);
    end if;
  end loop;
end
$$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 11. A TRAVA FINAL
-- ═══════════════════════════════════════════════════════════════════════════
-- Se authenticated não usar o schema private ou não executar as duas funções
-- das políticas, o primeiro aviso do Realtime numa tabela da central derruba o
-- lote inteiro (calendário e histórico juntos). Melhor a migração não passar.
do $trava$
begin
  if not has_schema_privilege('authenticated', 'private', 'usage') then
    raise exception 'authenticated sem usage no schema private: as políticas da central quebrariam o Realtime inteiro';
  end if;
  if not has_function_privilege('authenticated', 'private.nivel_conversas()', 'execute')
     or not has_function_privilege('authenticated', 'private.empresa_conversas()', 'execute') then
    raise exception 'authenticated sem execute em private.nivel_conversas() ou private.empresa_conversas(): o Realtime inteiro pararia';
  end if;
  if has_function_privilege('anon', 'private.empresa_conversas()', 'execute') then
    raise exception 'anon não deveria executar private.empresa_conversas()';
  end if;
end
$trava$;

notify pgrst, 'reload schema';

-- ═══════════════════════════════════════════════════════════════════════════
-- Conferência (rodar à mão, no SQL Editor, depois de aplicar)
-- ═══════════════════════════════════════════════════════════════════════════
-- 1. As tabelas antigas saíram (três nulos e dois zeros):
-- select to_regclass('public.whatsapp_instancia'), to_regclass('public.whatsapp_vinculo'),
--        to_regclass('public.fato_atendimento_ia'),
--        (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'whatsapp_conversa' and column_name = 'instancia_id'),
--        (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'whatsapp_mensagem' and column_name = 'papel');
--
-- 2. RLS ligada nas oito (relrowsecurity true em todas):
-- select c.relname, c.relrowsecurity
--   from pg_class c join pg_namespace n on n.oid = c.relnamespace
--  where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'whatsapp\_%'
--  order by 1;
--
-- 3. As políticas: só select, nenhuma cita admin nem has_role (a lista deve
--    ter 6 linhas, cinco das tabelas e a do bucket, e a consulta de baixo, zero):
-- select tablename, policyname, cmd, qual from pg_policies
--  where (schemaname = 'public' and tablename like 'whatsapp\_%')
--     or (schemaname = 'storage' and policyname = 'whatsapp_midia_leitura')
--  order by 1, 2;
-- select tablename, policyname from pg_policies
--  where ((schemaname = 'public' and tablename like 'whatsapp\_%')
--         or (schemaname = 'storage' and policyname = 'whatsapp_midia_leitura'))
--    and (cmd <> 'SELECT' or coalesce(qual, '') ~* 'admin|has_role' or with_check is not null);
--
-- 4. Os grants da tela: authenticated só com SELECT, e só em conversa,
--    mensagem, leitura e registro; anon em nada (zero linhas na segunda):
-- select table_name, grantee, privilege_type from information_schema.role_table_grants
--  where table_schema = 'public' and table_name like 'whatsapp\_%' and grantee in ('anon', 'authenticated')
--  order by 1, 2, 3;
-- select table_name, grantee, privilege_type from information_schema.role_table_grants
--  where table_schema = 'public' and table_name like 'whatsapp\_%'
--    and grantee in ('anon', 'authenticated') and (grantee = 'anon' or privilege_type <> 'SELECT');
--    O número tem grant por coluna (13 colunas, todas SELECT):
-- select column_name, privilege_type from information_schema.column_privileges
--  where table_schema = 'public' and table_name = 'whatsapp_numero' and grantee = 'authenticated' order by 1;
--
-- 5. A publicação (as três) e a replica identity padrão ('d' nas três):
-- select tablename from pg_publication_tables
--  where pubname = 'supabase_realtime' and schemaname = 'public' and tablename like 'whatsapp\_%' order by 1;
-- select relname, relreplident from pg_class
--  where oid in ('public.whatsapp_numero'::regclass, 'public.whatsapp_conversa'::regclass, 'public.whatsapp_mensagem'::regclass);
--
-- 6. O execute das funções (se o calendário ou o histórico pararem de
--    atualizar sozinhos, esta vem primeiro; as três primeiras true, a última false):
-- select has_function_privilege('authenticated', 'private.nivel_conversas()', 'execute'),
--        has_function_privilege('authenticated', 'private.empresa_conversas()', 'execute'),
--        has_schema_privilege('authenticated', 'private', 'usage'),
--        has_function_privilege('anon', 'private.empresa_conversas()', 'execute');
--    As RPCs: authenticated executa, anon não (cinco linhas true, false):
-- select p.proname, has_function_privilege('authenticated', p.oid, 'execute') as tela,
--        has_function_privilege('anon', p.oid, 'execute') as anon
--   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--  where n.nspname = 'public' and p.proname like 'whatsapp\_%' order by 1;
--
-- 7. O bucket (privado, 5242880, nove tipos):
-- select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'whatsapp-midia';
--
-- 8. A funcionalidade nova entre as que abrem tela:
-- select 'conversas' = any (calendario.funcionalidades_com_tela());
--
-- 9. As chaves para auth.users: sai whatsapp_vinculo.user_id (set null) e
--    entram 4 (checklist_aceito_por, assumida_por e autor_usuario_id com set
--    null; whatsapp_leitura.usuario_id com cascade). Eram 13 em 11/09/2026.
--    information_schema esconde, use pg_constraint:
-- select conrelid::regclass, conname, confdeltype from pg_constraint
--  where contype = 'f' and confrelid = 'auth.users'::regclass order by 1, 2;
--
-- 10. Como uma pessoa do buffet (no app ou com o JWT dela), o nível e o buffet:
-- select private.nivel_conversas(), private.empresa_conversas(), public.whatsapp_meu_acesso();
--
-- Para desfazer: supabase/migrations/ROLLBACK-20260930200000_central_conversas_espelho.sql

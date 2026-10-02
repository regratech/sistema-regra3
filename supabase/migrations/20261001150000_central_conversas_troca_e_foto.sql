-- Central de conversas, rodada 2 (01/10/2026): troca de número, foto do
-- contato, edição cifrada e o ruído da fila.
--
-- O dono testou o marco 1 com um chip real em 01/10/2026 e pediu:
--   1. trocar de número à vontade. A trava de número (status
--      numero_diferente, logout automático) impediu conectar outro celular.
--      Decisão do dono: o buffet conecta e troca de número quantas vezes
--      quiser, por qualquer número. As conversas de cada número ficam
--      SEPARADAS (nada se mistura) e as do número anterior continuam
--      guardadas e aparecem num filtro da tela;
--   2. a foto de perfil do contato na lista e no topo da conversa;
--   3. a edição. O WhatsApp passou a mandar a edição cifrada
--      (secretEncryptedMessage) e a tela mostrava "Mensagem que o Regra+ ainda
--      não mostra". O texto novo só sai com o messageSecret da mensagem
--      original, que agora fica guardado (só o servidor lê). Quando não dá, a
--      mensagem fica marcada como editada sem o texto novo.
-- E um achado de segurança: a Evolution manda MESSAGES_EDITED também para o
-- protocolo interno do WhatsApp (APP_STATE_SYNC_KEY_SHARE traz em keyData as
-- chaves de sincronização do aparelho), e a fila guardava. A whatsapp-entrada
-- nova não guarda mais; aqui sai o que já entrou.
--
-- O que esta migração faz:
--   0. confere o que ela pressupõe (a 20260930200000 aplicada);
--   1. a conversa ganha o número do buffet em que aconteceu
--      (telefone_do_buffet, com o gravado de padrão por gatilho) e as uniques
--      passam a ser por ele;
--   2. a foto do contato na conversa;
--   3. a marca de editada sem o texto novo na mensagem;
--   4. o segredo de cada mensagem (whatsapp_mensagem_segredo, só o servidor);
--   5. o status numero_diferente deixa de ser usado;
--   6. a RPC dos números do buffet (o filtro de número da tela);
--   7. a fila sem o ruído do protocolo interno;
--   8. a trava final (a tela continua lendo conversa e mensagem; o segredo,
--      nunca).
--
-- Quem grava continua sendo só o servidor (whatsapp-entrada e
-- whatsapp-instancia com a chave de serviço). O admin da Regra 3 não tem
-- caminho especial em nada da central.
set local lock_timeout = '5s';

-- ═══════════════════════════════════════════════════════════════════════════
-- 0. O QUE ESTA MIGRAÇÃO PRESSUPÕE
-- ═══════════════════════════════════════════════════════════════════════════
do $pre$
declare
  _falta text[] := array[]::text[];
begin
  if to_regclass('public.whatsapp_conversa') is null
     or to_regclass('public.whatsapp_mensagem') is null
     or to_regclass('public.whatsapp_entrada') is null then
    _falta := _falta || '20260930200000_central_conversas_espelho (as tabelas da central)'::text;
  end if;
  if to_regprocedure('private.empresa_conversas()') is null then
    _falta := _falta || '20260930200000_central_conversas_espelho (private.empresa_conversas)'::text;
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'whatsapp_mensagem' and column_name = 'texto_original') then
    _falta := _falta || '20260930200000_central_conversas_espelho (whatsapp_mensagem.texto_original)'::text;
  end if;
  if cardinality(_falta) > 0 then
    raise exception 'Aplique antes: %', array_to_string(_falta, '; ');
  end if;
end
$pre$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. CADA NÚMERO DO BUFFET COM AS SUAS CONVERSAS
-- ═══════════════════════════════════════════════════════════════════════════
-- telefone_do_buffet: os dígitos do número do buffet em que a conversa
-- aconteceu. A whatsapp-entrada tira do `sender` de cada evento (o número
-- conectado quando o evento saiu da Evolution), então o evento velho do número
-- anterior cai nas conversas do número anterior. O mesmo cliente em dois
-- números do buffet são duas conversas.
--
-- NOT NULL com default '' (e não nulo): a unique comum com a coluna no meio
-- funciona, e o on conflict (numero_id, telefone_do_buffet, telefone) acha a
-- constraint pelas colunas. Com nulo seria preciso coalesce num índice de
-- expressão, que o on conflict do PostgREST não alcança; e nulls not distinct
-- faria dois contatos só com lid (telefone nulo) colidirem. '' é "número não
-- identificado": só acontece sem sender e sem número gravado (antes da
-- primeira conexão), e na prática não acontece.
alter table public.whatsapp_conversa
  add column if not exists telefone_do_buffet text not null default '';

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.whatsapp_conversa'::regclass
                    and conname = 'whatsapp_conversa_telefone_do_buffet_digitos') then
    alter table public.whatsapp_conversa
      add constraint whatsapp_conversa_telefone_do_buffet_digitos
      check (telefone_do_buffet = '' or telefone_do_buffet ~ '^[0-9]{5,15}$');
  end if;
end
$$;

comment on column public.whatsapp_conversa.telefone_do_buffet is
  'Dígitos do número do buffet em que a conversa aconteceu (o sender do evento). Cada número tem as suas conversas; vazio é número não identificado.';

-- As conversas que já existem são do número gravado agora (até 01/10/2026 o
-- buffet só tinha um). Só as que ainda estão vazias: rodar de novo não mexe
-- na conversa de outro número.
update public.whatsapp_conversa c
   set telefone_do_buffet = n.telefone
  from public.whatsapp_numero n
 where n.id = c.numero_id
   and c.telefone_do_buffet = ''
   and n.telefone is not null;

-- A conversa que nasce sem o número do buffet fica com o número gravado agora
-- (a mesma regra da whatsapp-entrada sem sender). É o que vale para a
-- whatsapp-entrada antiga (v2), que ainda não manda a coluna, entre aplicar
-- esta migração e publicar a nova: sem isto, as conversas criadas nesse meio
-- tempo cairiam no número não identificado.
create or replace function private.whatsapp_conversa_numero_do_buffet()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if coalesce(new.telefone_do_buffet, '') = '' then
    new.telefone_do_buffet := coalesce(
      (select n.telefone from public.whatsapp_numero n where n.id = new.numero_id), '');
  end if;
  return new;
end;
$fn$;

revoke execute on function private.whatsapp_conversa_numero_do_buffet() from public, anon, authenticated;

drop trigger if exists trg_whatsapp_conversa_numero_do_buffet on public.whatsapp_conversa;
create trigger trg_whatsapp_conversa_numero_do_buffet
  before insert on public.whatsapp_conversa
  for each row execute function private.whatsapp_conversa_numero_do_buffet();

-- As uniques de telefone e de lid passam a ser por número do buffet. Os nomes
-- antigos (whatsapp_conversa_telefone_unico e whatsapp_conversa_lid_unico) saem
-- e entram os novos, com o número do buffet no meio: a busca da
-- whatsapp-entrada (numero_id, telefone_do_buffet, telefone|lid) usa o índice
-- de cada uma.
alter table public.whatsapp_conversa drop constraint if exists whatsapp_conversa_telefone_unico;
alter table public.whatsapp_conversa drop constraint if exists whatsapp_conversa_lid_unico;

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.whatsapp_conversa'::regclass
                    and conname = 'whatsapp_conversa_telefone_por_numero') then
    alter table public.whatsapp_conversa
      add constraint whatsapp_conversa_telefone_por_numero unique (numero_id, telefone_do_buffet, telefone);
  end if;
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.whatsapp_conversa'::regclass
                    and conname = 'whatsapp_conversa_lid_por_numero') then
    alter table public.whatsapp_conversa
      add constraint whatsapp_conversa_lid_por_numero unique (numero_id, telefone_do_buffet, lid);
  end if;
end
$$;

-- A lista da tela passa a filtrar pelo número (o atual por padrão, os
-- anteriores no filtro): o índice da lista ganha o número do buffet depois do
-- buffet. O mesmo índice serve a RPC dos números (agrupa por número).
drop index if exists public.idx_whatsapp_conversa_lista;
create index if not exists idx_whatsapp_conversa_lista_por_numero
  on public.whatsapp_conversa (empresa_id, telefone_do_buffet, ultima_mensagem_em desc nulls last, id desc);

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. A FOTO DO CONTATO
-- ═══════════════════════════════════════════════════════════════════════════
-- A URL é do WhatsApp (pps.whatsapp.net) e vence (o parâmetro oe, uns 10
-- dias): foto_expira_em diz até quando ela vale. foto_buscada_em é a última
-- busca, com foto ou sem: quem esconde a foto pela privacidade só é procurado
-- de novo depois de 24 horas (a regra mora em
-- supabase/functions/_shared/foto-do-contato.ts). O check só aceita https: a
-- tela põe a URL direto num <img>.
alter table public.whatsapp_conversa
  add column if not exists foto_url text,
  add column if not exists foto_expira_em timestamptz,
  add column if not exists foto_buscada_em timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.whatsapp_conversa'::regclass
                    and conname = 'whatsapp_conversa_foto_https') then
    alter table public.whatsapp_conversa
      add constraint whatsapp_conversa_foto_https
      check (foto_url is null or (foto_url ~ '^https://' and char_length(foto_url) <= 2048));
  end if;
end
$$;

comment on column public.whatsapp_conversa.foto_url is
  'Foto de perfil do contato (URL https do WhatsApp, vence em foto_expira_em). Nula: sem foto ou ainda não buscada.';
comment on column public.whatsapp_conversa.foto_buscada_em is
  'Última busca da foto, com foto ou sem. Uma busca por conversa a cada 24 horas.';

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. A EDIÇÃO SEM O TEXTO NOVO
-- ═══════════════════════════════════════════════════════════════════════════
-- A edição cifrada que não deu para ler (sem o segredo da original, sem o @lid
-- do contato) marca a mensagem: editada_em com a hora e editada_sem_texto. O
-- texto continua o de antes e a tela mostra "Editada no celular". A edição
-- lida depois tira a marca.
alter table public.whatsapp_mensagem
  add column if not exists editada_sem_texto boolean not null default false;

comment on column public.whatsapp_mensagem.editada_sem_texto is
  'Editada no WhatsApp sem o texto novo (a edição cifrada não abriu). O texto é o de antes; veja no celular.';

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. O SEGREDO DE CADA MENSAGEM (só o servidor)
-- ═══════════════════════════════════════════════════════════════════════════
-- O messageSecret (32 bytes, guardado em base64) de cada mensagem nova: é com
-- ele que se decifra uma edição dela (HKDF e AES-GCM, ver
-- supabase/functions/_shared/segredo-da-mensagem.ts). Da sincronização do
-- histórico não se guarda (o WhatsApp só deixa editar por 15 minutos).
-- RLS ligada, sem política e sem grant para a tela: só o servidor lê. A
-- limpeza diária (supabase/agendador/whatsapp.sql, bloco D) apaga o de mais de
-- 30 dias; a margem cobre a fila atrasada. Sai junto com a mensagem
-- (cascade) e, portanto, com o número apagado.
create table if not exists public.whatsapp_mensagem_segredo (
  mensagem_id uuid primary key references public.whatsapp_mensagem(id) on delete cascade,
  empresa_id  uuid not null,
  segredo     text not null,
  criado_em   timestamptz not null default now(),
  constraint whatsapp_mensagem_segredo_formato check (segredo ~ '^[A-Za-z0-9+/]{43}=$')
);

create index if not exists idx_whatsapp_mensagem_segredo_criado
  on public.whatsapp_mensagem_segredo (criado_em);

comment on table public.whatsapp_mensagem_segredo is
  'messageSecret de cada mensagem nova (base64), para decifrar a edição. Só o servidor lê; a limpeza apaga o de mais de 30 dias.';

-- O buffet carimbado pela mensagem, como nas outras tabelas da central: o
-- servidor pode mandar o empresa_id ou não; mandando diferente, é erro.
create or replace function private.whatsapp_segredo_pela_mensagem()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  _empresa uuid;
begin
  select m.empresa_id into _empresa from public.whatsapp_mensagem m where m.id = new.mensagem_id;
  if _empresa is null then
    raise exception 'A mensagem % não existe', new.mensagem_id using errcode = 'foreign_key_violation';
  end if;
  if new.empresa_id is not null and new.empresa_id <> _empresa then
    raise exception 'O buffet % não é o da mensagem %', new.empresa_id, new.mensagem_id using errcode = 'check_violation';
  end if;
  new.empresa_id := _empresa;
  return new;
end;
$fn$;

revoke execute on function private.whatsapp_segredo_pela_mensagem() from public, anon, authenticated;

drop trigger if exists trg_whatsapp_mensagem_segredo_carimbo on public.whatsapp_mensagem_segredo;
create trigger trg_whatsapp_mensagem_segredo_carimbo
  before insert or update on public.whatsapp_mensagem_segredo
  for each row execute function private.whatsapp_segredo_pela_mensagem();

-- Os default privileges do Supabase dão tudo a anon e authenticated na
-- criação: o revoke tira. Nada de grant para a tela.
revoke all on public.whatsapp_mensagem_segredo from public, anon, authenticated;
grant select, insert, update, delete on public.whatsapp_mensagem_segredo to service_role;
alter table public.whatsapp_mensagem_segredo enable row level security;

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. SEM A TRAVA DE NÚMERO
-- ═══════════════════════════════════════════════════════════════════════════
-- numero_diferente era o status da trava. Ele fica no check por
-- compatibilidade (as funções antigas ainda publicadas gravam), mas as novas
-- não gravam mais. O número que estava travado vira desconectado sem motivo: a
-- tela oferece conectar de novo, com qualquer número.
update public.whatsapp_numero
   set status = 'desconectado', status_motivo = null, status_em = now()
 where status = 'numero_diferente';

comment on column public.whatsapp_numero.telefone is
  'Dígitos do número conectado agora (ownerJid). Muda quando o buffet troca de número; a troca vai para whatsapp_registro (troca_de_numero) com os 4 últimos dígitos.';

comment on table public.whatsapp_registro is
  'Erros das funções e ações no número (conectar, desconectar, trocar_numero, troca_de_numero, apagar, aceitar_checklist, vigia, definir_nivel, ignorar_conversa, segredo_recusado, historico_so_lid, edicao_sem_texto). Quem administra as conversas do buffet lê.';

-- ═══════════════════════════════════════════════════════════════════════════
-- 6. OS NÚMEROS DO BUFFET (o filtro de número da tela)
-- ═══════════════════════════════════════════════════════════════════════════
-- Os números do buffet de quem chama: o de cada conversa (telefone_do_buffet)
-- e o conectado agora, mesmo sem conversa ainda. atual diz qual é o conectado.
-- A tela só mostra o filtro quando há mais de um. A mesma regra de acesso das
-- políticas (private.empresa_conversas): quem não vê as conversas recebe a
-- lista vazia. O buffet nunca vem de parâmetro.
create or replace function public.whatsapp_numeros_do_buffet()
returns table (telefone text, atual boolean, conversas bigint, ultima_mensagem_em timestamptz)
language sql
stable
security definer
set search_path to 'public'
as $fn$
  with buffet as (
    select private.empresa_conversas() as empresa_id
  ),
  conectado as (
    select n.telefone
      from public.whatsapp_numero n
      join buffet b on b.empresa_id = n.empresa_id
     where n.telefone is not null
  ),
  por_numero as (
    select c.telefone_do_buffet as telefone,
           count(*) as conversas,
           max(c.ultima_mensagem_em) as ultima_mensagem_em
      from public.whatsapp_conversa c
      join buffet b on b.empresa_id = c.empresa_id
     group by c.telefone_do_buffet
  )
  select coalesce(p.telefone, a.telefone),
         a.telefone is not null,
         coalesce(p.conversas, 0)::bigint,
         p.ultima_mensagem_em
    from por_numero p
    full join conectado a on a.telefone = p.telefone
   order by (a.telefone is not null) desc, p.ultima_mensagem_em desc nulls last, 1;
$fn$;

comment on function public.whatsapp_numeros_do_buffet() is
  'Números do buffet de quem chama (o de cada conversa e o conectado), com o total de conversas e a última mensagem. atual = o conectado agora.';

revoke execute on function public.whatsapp_numeros_do_buffet() from public, anon;
grant execute on function public.whatsapp_numeros_do_buffet() to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 7. A FILA SEM O RUÍDO DO PROTOCOLO INTERNO
-- ═══════════════════════════════════════════════════════════════════════════
-- Conferido no banco em 01/10/2026 (contagem por corpo->'data'->>'type', sem
-- ler conteúdo): 24 linhas MESSAGES_EDITED, das quais 4
-- APP_STATE_SYNC_KEY_SHARE (com keyData, as chaves do aparelho), 11
-- HISTORY_SYNC_NOTIFICATION, 4 INITIAL_SECURITY_NOTIFICATION_SETTING_SYNC, 3
-- PEER_DATA_OPERATION_REQUEST_RESPONSE_MESSAGE e 2 REVOKE. Saem as 22 de
-- protocolo interno; ficam as de edição e apagada de verdade (o tipo vem como
-- nome no toJSON do protobuf; o número fica por garantia). Sai também qualquer
-- linha, de qualquer evento, com um dos campos do protocolo interno em
-- qualquer profundidade (o semBinarios da fila não pegava: chegam em base64).
-- A tabela é só do servidor e a linha já foi processada: nada some da tela.
delete from public.whatsapp_entrada e
 where (e.evento = 'MESSAGES_EDITED'
        and nullif(e.corpo -> 'data' ->> 'type', '') is not null
        and e.corpo -> 'data' ->> 'type' not in ('REVOKE', 'MESSAGE_EDIT', '0', '14'))
    or jsonb_path_exists(e.corpo, 'strict $.**.keyData')
    or jsonb_path_exists(e.corpo, 'strict $.**.appStateSyncKeyShare')
    or jsonb_path_exists(e.corpo, 'strict $.**.appStateSyncKeyRequest')
    or jsonb_path_exists(e.corpo, 'strict $.**.historySyncNotification')
    or jsonb_path_exists(e.corpo, 'strict $.**.initialSecurityNotificationSettingSync')
    or jsonb_path_exists(e.corpo, 'strict $.**.peerDataOperationRequestResponseMessage');

-- ═══════════════════════════════════════════════════════════════════════════
-- 8. A TRAVA FINAL
-- ═══════════════════════════════════════════════════════════════════════════
-- A conversa e a mensagem têm grant de tabela para a tela (20260930200000): as
-- colunas novas já entram nele. O segredo da mensagem nunca. Se algum default
-- privilege ou grant esquecido abrir o segredo, ou fechar as colunas novas
-- para a tela, melhor a migração não passar.
do $trava$
begin
  if has_table_privilege('authenticated', 'public.whatsapp_mensagem_segredo', 'select')
     or has_table_privilege('anon', 'public.whatsapp_mensagem_segredo', 'select') then
    raise exception 'whatsapp_mensagem_segredo não pode ser lida pela tela';
  end if;
  if not (select c.relrowsecurity from pg_class c where c.oid = 'public.whatsapp_mensagem_segredo'::regclass) then
    raise exception 'whatsapp_mensagem_segredo sem RLS';
  end if;
  if not has_column_privilege('authenticated', 'public.whatsapp_conversa', 'telefone_do_buffet', 'select')
     or not has_column_privilege('authenticated', 'public.whatsapp_conversa', 'foto_url', 'select')
     or not has_column_privilege('authenticated', 'public.whatsapp_conversa', 'foto_expira_em', 'select')
     or not has_column_privilege('authenticated', 'public.whatsapp_conversa', 'foto_buscada_em', 'select')
     or not has_column_privilege('authenticated', 'public.whatsapp_mensagem', 'editada_sem_texto', 'select') then
    raise exception 'As colunas novas da conversa e da mensagem precisam ser lidas pela tela';
  end if;
  if exists (select 1 from public.whatsapp_numero where status = 'numero_diferente') then
    raise exception 'Ainda há número com o status numero_diferente';
  end if;
end
$trava$;

notify pgrst, 'reload schema';

-- ═══════════════════════════════════════════════════════════════════════════
-- Conferência (rodar à mão, no SQL Editor, depois de aplicar)
-- ═══════════════════════════════════════════════════════════════════════════
-- 1. As uniques e o índice novos (três linhas; nenhuma com os nomes antigos):
-- select conname, pg_get_constraintdef(oid) from pg_constraint
--  where conrelid = 'public.whatsapp_conversa'::regclass and contype = 'u' order by 1;
-- select indexname from pg_indexes where schemaname = 'public' and tablename = 'whatsapp_conversa' order by 1;
--
-- 2. Nenhuma conversa sem número do buffet (zero):
-- select count(*) from public.whatsapp_conversa where telefone_do_buffet = '';
--
-- 3. O segredo só para o servidor (RLS true, sem política, sem grant para a tela):
-- select relrowsecurity from pg_class where oid = 'public.whatsapp_mensagem_segredo'::regclass;
-- select count(*) from pg_policies where schemaname = 'public' and tablename = 'whatsapp_mensagem_segredo';
-- select grantee, privilege_type from information_schema.role_table_grants
--  where table_schema = 'public' and table_name = 'whatsapp_mensagem_segredo' and grantee in ('anon', 'authenticated');
--
-- 4. A fila sem o ruído (só REVOKE e MESSAGE_EDIT, se houver):
-- select coalesce(corpo->'data'->>'type', '(sem type)'), count(*)
--   from public.whatsapp_entrada where evento = 'MESSAGES_EDITED' group by 1;
-- select count(*) from public.whatsapp_entrada where jsonb_path_exists(corpo, 'strict $.**.keyData');
--
-- 5. A RPC dos números (como uma pessoa do buffet, no app):
-- select * from public.whatsapp_numeros_do_buffet();
--
-- 6. Depois de aplicar: rodar de novo o bloco D de supabase/agendador/whatsapp.sql
--    (a limpeza passa a apagar o segredo de mais de 30 dias).
--
-- Para desfazer: supabase/migrations/ROLLBACK-20261001150000_central_conversas_troca_e_foto.sql

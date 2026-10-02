-- Desfaz 20261001150000_central_conversas_troca_e_foto.sql: a conversa volta a
-- ser uma por contato por número (sem o número do buffet no meio), sem a foto,
-- sem a marca de editada sem texto e sem o segredo das mensagens.
--
-- Antes de rodar:
--   1. Volte as Edge Functions whatsapp-entrada e whatsapp-instancia para as
--      versões de antes desta rodada (whatsapp-entrada v2 e whatsapp-instancia
--      v17; na lista de funções do Supabase aparecem como versão 6 e 21, as
--      duas publicadas em 01/10/2026 às 11:21 de Brasília): as novas gravam
--      telefone_do_buffet, foto_* e whatsapp_mensagem_segredo, que saem aqui.
--      As antigas voltam com a trava de número.
--   2. Se o buffet já trocou de número, o mesmo cliente pode ter uma conversa
--      em cada número. A unique antiga (uma por contato por número da
--      Evolution) não cabe nisso: o rollback para e diz quantas são. Junte ou
--      apague à mão as conversas do número anterior antes (as mensagens vão
--      junto, em cascata), com o dono olhando.
--
-- O QUE NÃO VOLTA:
--   . o ruído apagado da fila (as chaves do aparelho não devem voltar nunca);
--   . o status numero_diferente do número que estava travado (ficou
--     desconectado; conectar de novo resolve);
--   . o texto novo das edições que foram decifradas (fica o texto novo, com o
--     de antes em texto_original, como na edição de sempre).
set local lock_timeout = '5s';

-- ── A trava: o mesmo contato em dois números do buffet ──
do $pre$
declare
  _telefone bigint;
  _lid      bigint;
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'whatsapp_conversa' and column_name = 'telefone_do_buffet') then
    return;
  end if;
  select count(*) into _telefone from (
    select numero_id, telefone from public.whatsapp_conversa
     where telefone is not null group by 1, 2 having count(*) > 1) d;
  select count(*) into _lid from (
    select numero_id, lid from public.whatsapp_conversa
     where lid is not null group by 1, 2 having count(*) > 1) d;
  if _telefone > 0 or _lid > 0 then
    raise exception 'Há contato com conversa em mais de um número do buffet (% pelo telefone, % pelo lid). Junte ou apague as do número anterior antes de desfazer.', _telefone, _lid;
  end if;
end
$pre$;

-- ── A limpeza diária volta a não citar o segredo ──
-- O job whatsapp-limpeza (supabase/agendador/whatsapp.sql, bloco D) passou a
-- apagar de whatsapp_mensagem_segredo, que sai abaixo: sem isto ele daria erro
-- todo dia. Volta o comando de antes, se o job existir.
do $cron$
begin
  if to_regclass('cron.job') is null then
    return;
  end if;
  if exists (select 1 from cron.job where jobname = 'whatsapp-limpeza') then
    perform cron.schedule(
      'whatsapp-limpeza',
      '17 3 * * *',
      $job$
      delete from public.whatsapp_entrada where processado_em < now() - interval '7 days';
      delete from cron.job_run_details where end_time < now() - interval '7 days';
      delete from net._http_response where created < now() - interval '1 day';
      $job$
    );
    raise notice 'Job whatsapp-limpeza voltou ao comando de antes';
  end if;
end
$cron$;

-- ── A RPC dos números ──
drop function if exists public.whatsapp_numeros_do_buffet();

-- ── O segredo das mensagens ──
-- Sem cascade: se algo novo depender dela, o rollback para e diz o quê.
drop table if exists public.whatsapp_mensagem_segredo;
drop function if exists private.whatsapp_segredo_pela_mensagem();

-- ── A edição sem texto ──
alter table public.whatsapp_mensagem drop column if exists editada_sem_texto;

-- ── A conversa ──
-- As uniques por número do buffet saem e voltam as de antes, com os nomes de
-- antes (a trava acima garante que cabem). O índice da lista volta a ser o de
-- antes.
alter table public.whatsapp_conversa drop constraint if exists whatsapp_conversa_telefone_por_numero;
alter table public.whatsapp_conversa drop constraint if exists whatsapp_conversa_lid_por_numero;

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.whatsapp_conversa'::regclass and conname = 'whatsapp_conversa_telefone_unico') then
    alter table public.whatsapp_conversa add constraint whatsapp_conversa_telefone_unico unique (numero_id, telefone);
  end if;
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.whatsapp_conversa'::regclass and conname = 'whatsapp_conversa_lid_unico') then
    alter table public.whatsapp_conversa add constraint whatsapp_conversa_lid_unico unique (numero_id, lid);
  end if;
end
$$;

drop index if exists public.idx_whatsapp_conversa_lista_por_numero;
create index if not exists idx_whatsapp_conversa_lista
  on public.whatsapp_conversa (empresa_id, ultima_mensagem_em desc nulls last, id desc);

drop trigger if exists trg_whatsapp_conversa_numero_do_buffet on public.whatsapp_conversa;
drop function if exists private.whatsapp_conversa_numero_do_buffet();

alter table public.whatsapp_conversa drop constraint if exists whatsapp_conversa_foto_https;
alter table public.whatsapp_conversa drop constraint if exists whatsapp_conversa_telefone_do_buffet_digitos;
alter table public.whatsapp_conversa
  drop column if exists foto_url,
  drop column if exists foto_expira_em,
  drop column if exists foto_buscada_em,
  drop column if exists telefone_do_buffet;

-- ── Os comentários de antes ──
comment on column public.whatsapp_numero.telefone is
  'Dígitos do ownerJid, gravados na primeira conexão. A trava de número compara a conexão nova com ele.';
comment on table public.whatsapp_registro is
  'Erros das funções e ações no número (conectar, desconectar, apagar, aceitar_checklist, trava_numero, vigia, definir_nivel, ignorar_conversa, segredo_recusado, historico_so_lid). Quem administra as conversas do buffet lê.';

notify pgrst, 'reload schema';

-- Conferência (rodar à mão):
-- select to_regclass('public.whatsapp_mensagem_segredo');                                                   -- nulo
-- select count(*) from information_schema.columns
--  where table_schema = 'public' and table_name = 'whatsapp_conversa'
--    and column_name in ('telefone_do_buffet', 'foto_url', 'foto_expira_em', 'foto_buscada_em');           -- 0
-- select conname from pg_constraint where conrelid = 'public.whatsapp_conversa'::regclass and contype = 'u'; -- os dois de antes
-- select command from cron.job where jobname = 'whatsapp-limpeza';                                          -- sem whatsapp_mensagem_segredo

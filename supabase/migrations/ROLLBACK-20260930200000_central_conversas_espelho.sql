-- Desfaz 20260930200000_central_conversas_espelho.sql: a central de conversas
-- (marco 1, o espelho do WhatsApp) sai inteira.
--
-- APAGA DADOS: o número de cada buffet, as conversas, as mensagens, as
-- leituras, a fila do webhook e o registro guardados no Regra+. As conversas
-- continuam no celular do buffet; o que estava só aqui (quem leu até onde, o
-- registro de ações) se perde.
--
-- Antes de rodar:
--   1. Apague as instâncias na Evolution (tela Conversas, "Apagar conexão", ou
--      DELETE /instance/delete/<instance_name> com a chave global). Sem isso
--      a Evolution segue mandando webhook para a whatsapp-entrada, que passa a
--      responder erro para cada mensagem.
--   2. Despublique ou volte as Edge Functions whatsapp-entrada e
--      whatsapp-instancia: elas gravam nas tabelas que saem aqui.
--   3. O agendador (supabase/agendador/whatsapp.sql) é desligado aqui mesmo,
--      logo abaixo, porque os jobs leem tabelas que deixam de existir.
--
-- O DESENHO ANTIGO NÃO VOLTA. As tabelas do agente de 17/08/2026
-- (whatsapp_instancia, whatsapp_vinculo, whatsapp_conversa e
-- whatsapp_mensagem antigas e fato_atendimento_ia) foram apagadas de propósito
-- (decisão do dono de 30/09/2026: fazer do zero) e estavam vazias, fora a
-- linha semente 'regra3'. Quem precisar delas de novo recria pelo
-- 20260817120000_whatsapp_agente.sql (e fato_atendimento_ia pelo
-- supabase/schema.sql), depois deste rollback, porque whatsapp_conversa e
-- whatsapp_mensagem usam os mesmos nomes.
set local lock_timeout = '5s';

-- ── O agendador ──
-- Os jobs whatsapp-fila e whatsapp-vigia consultam whatsapp_entrada e
-- whatsapp_numero; a limpeza apaga de whatsapp_entrada. Sem as tabelas, cada
-- rodada daria erro.
do $cron$
declare
  _job text;
begin
  if to_regclass('cron.job') is null then
    return;
  end if;
  foreach _job in array array['whatsapp-fila', 'whatsapp-vigia', 'whatsapp-limpeza'] loop
    if exists (select 1 from cron.job where jobname = _job) then
      perform cron.unschedule(_job);
      raise notice 'Job % desligado', _job;
    end if;
  end loop;
end
$cron$;

-- ── Os arquivos ──
-- A política sai sempre (ela usa private.empresa_conversas, que sai abaixo).
-- O bucket só sai vazio: arquivo se apaga pela API do Storage ou pelo painel
-- (Storage, whatsapp-midia), não por SQL. Com arquivo, ou se o Storage recusar
-- o delete direto, ele fica privado e sem política (ninguém da tela lê) e o
-- aviso diz o que fazer.
drop policy if exists whatsapp_midia_leitura on storage.objects;

do $bucket$
begin
  if exists (select 1 from storage.objects where bucket_id = 'whatsapp-midia') then
    raise notice 'O bucket whatsapp-midia tem arquivos e ficou. Esvazie pelo painel (Storage) e apague o bucket por lá.';
    return;
  end if;
  begin
    delete from storage.buckets where id = 'whatsapp-midia';
  exception when others then
    raise notice 'O bucket whatsapp-midia ficou (%). Apague pelo painel (Storage).', sqlerrm;
  end;
end
$bucket$;

-- ── O nível de conversas na equipe ──
drop trigger if exists trg_membro_nivel_conversas on calendario.members;
drop function if exists private.nivel_conversas_so_pela_central();

-- A chave 'conversas' dentro de calendario.members.permissions fica: sem as
-- funções ela não vale nada. Para limpar (dispara o espelho da equipe, que não
-- muda nada além do updated_at):
-- update calendario.members set permissions = permissions - 'conversas' where permissions ? 'conversas';

-- ── As RPCs da tela ──
drop function if exists public.whatsapp_meu_acesso();
drop function if exists public.whatsapp_marcar_lida(uuid, timestamptz);
drop function if exists public.whatsapp_definir_nivel(uuid, text);
drop function if exists public.whatsapp_ignorar_conversa(uuid, boolean);
drop function if exists public.whatsapp_niveis_da_equipe();

-- ── As tabelas ──
-- Sem cascade: se algo novo depender delas, o rollback para e diz o quê.
-- Saem da publicação supabase_realtime junto com o drop.
drop table if exists public.whatsapp_leitura;
drop table if exists public.whatsapp_mensagem;
drop table if exists public.whatsapp_envio;
drop table if exists public.whatsapp_conversa;
drop table if exists public.whatsapp_numero_segredo;
drop table if exists public.whatsapp_entrada;
drop table if exists public.whatsapp_registro;
drop table if exists public.whatsapp_numero;

-- ── Os gatilhos e as funções das políticas ──
drop function if exists private.whatsapp_numero_fixo();
drop function if exists private.whatsapp_carimbo_pelo_numero();
drop function if exists private.whatsapp_carimbo_pela_conversa();
drop function if exists private.whatsapp_mensagem_na_conversa();
drop function if exists private.whatsapp_mensagem_mudou_na_conversa();
drop function if exists private.whatsapp_previa(text, text, boolean);
drop function if exists private.empresa_conversas();
drop function if exists private.nivel_conversas();
drop function if exists private.nivel_conversas_do_membro(jsonb);

-- ── A unique do cliente ──
-- Criada só para a chave composta da conversa. Sem cascade: se outra chave
-- estrangeira passou a usá-la, o rollback para aqui e ela fica.
alter table public.dim_cliente drop constraint if exists dim_cliente_id_empresa;

-- ── A funcionalidade 'conversas' ──
-- Volta a lista de 20260915100000. Grupo de acesso com 'conversas' em features
-- continua com a chave (sem tela ela não abre nada). Para ver quais:
-- select name, features from calendario.access_groups where 'conversas' = any (features);
create or replace function calendario.funcionalidades_com_tela()
returns text[]
language sql
immutable
set search_path to 'calendario', 'public'
as $$
  select array['eventos', 'proximas_acoes', 'operacoes', 'operacoes_acoes', 'crm',
               'financeiro', 'solucoes', 'meus_dados', 'equipe']::text[];
$$;

revoke all on function calendario.funcionalidades_com_tela() from public, anon, authenticated, service_role;

notify pgrst, 'reload schema';

-- Conferência (rodar à mão):
-- select to_regclass('public.whatsapp_numero'), to_regclass('public.whatsapp_conversa'), to_regclass('public.whatsapp_mensagem');  -- nulos
-- select tablename from pg_publication_tables where pubname = 'supabase_realtime' and tablename like 'whatsapp\_%';          -- nenhuma
-- select jobname from cron.job where jobname like 'whatsapp-%';                                                              -- nenhum
-- select id from storage.buckets where id = 'whatsapp-midia';                                                                -- nenhum (ou apagar pelo painel)
-- select 'conversas' = any (calendario.funcionalidades_com_tela());                                                          -- false

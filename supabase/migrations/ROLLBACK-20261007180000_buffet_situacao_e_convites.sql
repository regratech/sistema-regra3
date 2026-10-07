-- Desfaz 20261007180000_buffet_situacao_e_convites.sql.
--
-- O QUE VOLTA
--   . As 5 funções de acesso voltam às versões de antes, sem olhar bloqueio:
--     minhas_funcionalidades e meu_grupo_id (20260903180000), meu_acesso e
--     meu_status_de_acesso (20260916121000) e email_acesso_da_conta
--     (20260915100000). Os corpos abaixo são os daqueles arquivos, sem mudança.
--   . Saem as 13 políticas restritivas conta_bloqueada_fora, as funções novas
--     (leitura da tela, gravação pelo servidor, exclusão do buffet e a porta do
--     agendador), a trava do bloqueio do membro, as colunas
--     acesso_bloqueado_em/acesso_bloqueado_por de members e as tabelas
--     buffet_situacao e acesso_conta_log.
--
-- O QUE ESTE ARQUIVO NÃO DESFAZ (fazer à mão, nesta ordem, ANTES de rodar;
-- a trava logo abaixo recusa enquanto os dois primeiros não forem feitos)
--   . O ban do Auth. Quem foi bloqueado (buffet ou membro) continua banido no
--     Auth: ative cada buffet bloqueado e libere cada membro bloqueado pela
--     tela antes, ou tire o ban pelo painel. Para ver quem está bloqueado:
--       select owner_id, situacao from calendario.buffet_situacao;
--       select id, name from calendario.members where acesso_bloqueado_em is not null;
--   . O agendador. Se supabase/agendador/apagar-buffets-vencidos.sql já rodou:
--       select cron.unschedule('apagar-buffets-vencidos');
--     e apague os segredos buffet_exclusao_url e buffet_exclusao_secret do
--     Vault pelo painel.
--   . Buffet que o agendador já apagou não volta: os dados saíram de vez.
--   . As Edge Functions situacao-buffet, bloqueio-membro e
--     apagar-buffets-vencidos ficam publicadas, mas sem as RPCs só devolvem
--     erro. Volte também criar-membro, resetar-senha-membro e
--     revogar-acesso-membro à versão anterior (git), porque a criar-membro
--     nova chama membro_vincular_login, que sai aqui.
--
-- Rodar junto com o site anterior no ar: a tela nova chama admin_buffets e
-- admin_buffet_previa_exclusao.

set local lock_timeout = '5s';

-- A trava: recusa enquanto houver buffet bloqueado ou em exclusão, membro
-- bloqueado ou o agendador ligado (os passos à mão de cima ainda não feitos).
do $$
begin
  if exists (select 1 from calendario.buffet_situacao) then
    raise exception 'Há buffet bloqueado ou em exclusão. Ative ou desfaça antes do ROLLBACK.';
  end if;
  if exists (select 1 from calendario.members where acesso_bloqueado_em is not null) then
    raise exception 'Há membro bloqueado. Libere antes do ROLLBACK.';
  end if;
  if to_regclass('cron.job') is not null
     and exists (select 1 from cron.job where jobname = 'apagar-buffets-vencidos') then
    raise exception 'O agendador apagar-buffets-vencidos está ligado. Desligue antes do ROLLBACK.';
  end if;
end;
$$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. AS FUNÇÕES DE ACESSO VOLTAM (antes de sair conta_bloqueada, que elas chamam)
-- ═══════════════════════════════════════════════════════════════════════════

-- 1.1 minhas_funcionalidades, de 20260903180000_grupos_multiplos.
create or replace function calendario.minhas_funcionalidades()
returns text[]
language sql
stable                                    -- STABLE, nunca IMMUTABLE: usa now()
security definer
set search_path to 'calendario', 'public'
as $fn$
  select coalesce(
    (select array_agg(distinct f)
       from calendario.user_access_groups uag
       join calendario.access_groups ag on ag.id = uag.group_id
       cross join lateral unnest(ag.features) as f
      where uag.user_id = coalesce(calendario.meu_dono_id(), auth.uid())
        and (uag.data_fim is null or uag.data_fim > now())),
    array[]::text[]);
$fn$;

comment on function calendario.minhas_funcionalidades() is
  'A UNIÃO das funcionalidades de todos os grupos vigentes. Vínculo vencido não entra. Conjunto vazio = sem acesso: NÃO existe mais o fallback para o grupo is_default (ver docs/GURU.md).';

-- 1.2 meu_grupo_id, de 20260903180000_grupos_multiplos.
create or replace function calendario.meu_grupo_id()
returns uuid
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $fn$
  select uag.group_id
    from calendario.user_access_groups uag
    join calendario.access_groups ag on ag.id = uag.group_id
   where uag.user_id = coalesce(calendario.meu_dono_id(), auth.uid())
     and (uag.data_fim is null or uag.data_fim > now())
   order by cardinality(ag.features) desc, ag.sort_order asc
   limit 1;
$fn$;

comment on function calendario.meu_grupo_id() is
  'DEPRECIADA: com vários grupos por usuário, "o grupo" não existe mais. Devolve o que abre mais, só para rótulo. Use minhas_funcionalidades(). Removida no passo de faxina.';

-- 1.3 meu_status_de_acesso e meu_acesso, de 20260916121000_status_de_acesso_vencido.
create or replace function calendario.meu_status_de_acesso()
returns jsonb
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $fn$
  with alvo as (select coalesce(calendario.meu_dono_id(), auth.uid()) as id),
  -- Os vínculos da conta (ou do dono) a grupo que abre alguma tela. Vínculo a
  -- grupo sem tela não dá acesso nem explica perda de acesso.
  com_tela as (
    select uag.data_fim
      from calendario.user_access_groups uag
      join calendario.access_groups ag on ag.id = uag.group_id
      cross join alvo a
     where uag.user_id = a.id
       and ag.features && calendario.funcionalidades_com_tela()
  ),
  vigentes as (
    select 1 from com_tela t where t.data_fim is null or t.data_fim > now()
  ),
  vencidos as (
    select t.data_fim from com_tela t where t.data_fim is not null and t.data_fim <= now()
  )
  select case
    when auth.uid() is null then jsonb_build_object('tem_acesso', false, 'motivo', 'sem_sessao')
    when calendario.has_role(auth.uid(), 'admin'::calendario.app_role)
      then jsonb_build_object('tem_acesso', true, 'motivo', 'admin')
    when exists (select 1 from vigentes)
      then jsonb_build_object('tem_acesso', true, 'motivo', 'ok')
    when exists (select 1 from vencidos)
      then jsonb_build_object(
        -- `max`, não `limit 1` sobre a CTE: a ordenação de uma CTE não é
        -- garantida quando ela é reusada, e mostrar a data errada num recado de
        -- vencimento é pior do que não mostrar data nenhuma.
        'tem_acesso', false, 'motivo', 'vencido',
        'venceu_em', (select max(v.data_fim) from vencidos v),
        'grupos', (select jsonb_agg(jsonb_build_object('venceu_em', v.data_fim)
                                    order by v.data_fim desc) from vencidos v))
    else jsonb_build_object('tem_acesso', false, 'motivo', 'sem_acesso')
  end;
$fn$;

comment on function calendario.meu_status_de_acesso() is
  'Chamada pelo app no login e com a sessão aberta. Distingue "venceu em tal data" de "nunca teve", contando só grupo com tela (a mesma regra de email_acesso_da_conta). Sem nome de grupo.';

revoke execute on function calendario.meu_status_de_acesso() from public, anon;
grant  execute on function calendario.meu_status_de_acesso() to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- meu_acesso(): `grupos` e `expira_em` só com grupo que abre alguma tela
-- ═══════════════════════════════════════════════════════════════════════════
-- O aviso de vencimento do app compara `expira_em` com o fim de cada grupo em
-- `grupos` para dizer "parte do seu acesso vence, o restante continua valendo".
-- Um grupo sem tela vigente (o "Nenhum") contava como "o restante", mas pela
-- regra de cima ele não segura a sessão: no vencimento a conta sai por inteiro.
-- Com o mesmo filtro de meu_status_de_acesso, o aviso e o encerramento contam
-- os mesmos grupos. Pelo mesmo motivo `expira_em` ignora o fim de grupo sem
-- tela, que não tira tela nenhuma quando chega.
--
-- Todo o resto fica igual à definição no banco em 16/09/2026: o admin,
-- `funcionalidades` (a união de minhas_funcionalidades(), que já é o que
-- libera cada tela) e `grupo_id`, `grupo` e `slug`, escolhidos entre todos os
-- vínculos vigentes como antes. Mesma assinatura, `security definer` e grants
-- (só authenticated).
--
-- EFEITO HOJE (16/09/2026): nenhum. O admin sai pela regra do admin e as 3
-- contas comuns só têm vínculo vitalício a grupo com tela.
create or replace function calendario.meu_acesso()
returns jsonb
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $fn$
  select case
    when auth.uid() is null then null
    when calendario.has_role(auth.uid(), 'admin'::calendario.app_role)
      then jsonb_build_object('admin', true, 'grupo', 'Administrador', 'slug', 'admin',
                              'funcionalidades', to_jsonb(array[]::text[]),
                              'grupos', '[]'::jsonb, 'expira_em', null)
    else (
      with vigentes as (
        select ag.id, ag.name, ag.slug, ag.features, ag.sort_order, uag.data_fim
          from calendario.user_access_groups uag
          join calendario.access_groups ag on ag.id = uag.group_id
         where uag.user_id = coalesce(calendario.meu_dono_id(), auth.uid())
           and (uag.data_fim is null or uag.data_fim > now())
      ),
      -- Decisão do dono de 16/09/2026: só conta o grupo que abre alguma tela.
      com_tela as (
        select v.*
          from vigentes v
         where v.features && calendario.funcionalidades_com_tela()
      )
      select jsonb_build_object(
        'admin', false,
        'funcionalidades', to_jsonb(calendario.minhas_funcionalidades()),
        'grupos', coalesce((select jsonb_agg(jsonb_build_object(
                              'id', t.id, 'nome', t.name, 'slug', t.slug, 'expira_em', t.data_fim)
                              order by cardinality(t.features) desc, t.sort_order)
                             from com_tela t), '[]'::jsonb),
        'expira_em', (select min(t.data_fim) from com_tela t where t.data_fim is not null),
        'grupo_id', (select id   from vigentes order by cardinality(features) desc, sort_order limit 1),
        'grupo',    (select name from vigentes order by cardinality(features) desc, sort_order limit 1),
        'slug',     (select slug from vigentes order by cardinality(features) desc, sort_order limit 1)
      )
    )
  end;
$fn$;

comment on function calendario.meu_acesso() is
  'Chamada pelo app a cada tela. Funcionalidades da conta (ou do dono da equipe); grupos e expira_em só com grupo que abre alguma tela, a mesma regra de meu_status_de_acesso.';

-- Os mesmos grants de hoje (conferido no banco em 16/09/2026): só authenticated.
revoke execute on function calendario.meu_acesso() from public, anon, service_role;
grant  execute on function calendario.meu_acesso() to authenticated;

-- 1.4 email_acesso_da_conta, de 20260915100000_emails_validacao.
create or replace function calendario.email_acesso_da_conta(p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_dono   uuid;
  v_alvo   uuid;
  v_venceu timestamptz;
begin
  if p_user_id is null or not exists (select 1 from auth.users u where u.id = p_user_id) then
    return jsonb_build_object('tem_conta', false, 'tem_acesso', false, 'motivo', 'sem_conta',
                              'membro_de_equipe', false, 'venceu_em', null);
  end if;

  select m.owner_id into v_dono
    from calendario.members m
   where m.member_user_id = p_user_id
   limit 1;

  if calendario.has_role(p_user_id, 'admin'::calendario.app_role) then
    return jsonb_build_object('tem_conta', true, 'tem_acesso', true, 'motivo', 'admin',
                              'membro_de_equipe', v_dono is not null, 'venceu_em', null);
  end if;

  v_alvo := coalesce(v_dono, p_user_id);

  if exists (
    select 1
      from calendario.user_access_groups uag
      join calendario.access_groups ag on ag.id = uag.group_id
     where uag.user_id = v_alvo
       and (uag.data_fim is null or uag.data_fim > now())
       and ag.features && calendario.funcionalidades_com_tela()
  ) then
    return jsonb_build_object('tem_conta', true, 'tem_acesso', true, 'motivo', 'grupo',
                              'membro_de_equipe', v_dono is not null, 'venceu_em', null);
  end if;

  select max(uag.data_fim) into v_venceu
    from calendario.user_access_groups uag
    join calendario.access_groups ag on ag.id = uag.group_id
   where uag.user_id = v_alvo
     and uag.data_fim is not null
     and uag.data_fim <= now()
     and ag.features && calendario.funcionalidades_com_tela();

  return jsonb_build_object('tem_conta', true, 'tem_acesso', false,
                            'motivo', case when v_venceu is null then 'sem_acesso' else 'acesso_vencido' end,
                            'membro_de_equipe', v_dono is not null, 'venceu_em', v_venceu);
end;
$$;

comment on function calendario.email_acesso_da_conta(uuid) is
  'Servidor (email-auth-hook). A conta tem acesso a alguma tela? Mesma regra do App: admin ou grupo vigente (próprio ou do dono) com funcionalidade que abre tela.';

revoke all on function calendario.email_acesso_da_conta(uuid) from public, anon, authenticated;
grant execute on function calendario.email_acesso_da_conta(uuid) to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. AS POLÍTICAS RESTRITIVAS
-- ═══════════════════════════════════════════════════════════════════════════
drop policy if exists conta_bloqueada_fora on calendario.events;
drop policy if exists conta_bloqueada_fora on calendario.actions;
drop policy if exists conta_bloqueada_fora on calendario.acao_colunas;
drop policy if exists conta_bloqueada_fora on calendario.operacoes;
drop policy if exists conta_bloqueada_fora on calendario.operacao_acoes;
drop policy if exists conta_bloqueada_fora on calendario.ordem_propria;
drop policy if exists conta_bloqueada_fora on calendario.ordem_tabelas;
drop policy if exists conta_bloqueada_fora on calendario.members;
drop policy if exists conta_bloqueada_fora on calendario.cargos;
drop policy if exists conta_bloqueada_fora on calendario.profiles;
drop policy if exists conta_bloqueada_fora on calendario.assistente_conversa;
drop policy if exists conta_bloqueada_fora on calendario.assistente_mensagem;
drop policy if exists conta_bloqueada_fora on calendario.suporte_ticket;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. AS FUNÇÕES NOVAS
-- ═══════════════════════════════════════════════════════════════════════════
drop function if exists calendario.buffet_exclusao_segredo_confere(text);
drop function if exists calendario.buffet_exclusao_concluida(uuid);
drop function if exists calendario.buffet_exclusoes_pendentes();
drop function if exists calendario.buffet_apagar(uuid, boolean);
drop function if exists calendario.membro_vincular_login(uuid, uuid, uuid);
drop function if exists calendario.membro_definir_bloqueio(uuid, boolean, uuid);
drop function if exists calendario.buffet_definir_situacao(uuid, text, uuid);
drop function if exists calendario.admin_buffet_previa_exclusao(uuid);
drop function if exists calendario.admin_buffets();
drop function if exists calendario.minha_conta_bloqueada();
drop function if exists calendario.conta_bloqueada(uuid);

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. A TRAVA E AS COLUNAS DO BLOQUEIO DO MEMBRO
-- ═══════════════════════════════════════════════════════════════════════════
drop trigger if exists trg_membro_bloqueio_so_pelo_servico on calendario.members;
drop function if exists private.membro_bloqueio_so_pelo_servico();

alter table calendario.members
  drop constraint if exists members_bloqueio_coerente,
  drop column if exists acesso_bloqueado_por,
  drop column if exists acesso_bloqueado_em;

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. AS TABELAS (o histórico sai junto)
-- ═══════════════════════════════════════════════════════════════════════════
drop table if exists calendario.acesso_conta_log;
drop table if exists calendario.buffet_situacao;

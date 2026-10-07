-- Situação do buffet (ativo, bloqueado, em exclusão), bloqueio do membro um a
-- um e exclusão do buffet inteiro em 30 dias (pedido do dono, 07/10/2026).
--
-- O PEDIDO: "quero que o administrador tenha poder pra tirar ou dar acesso pra
-- um membro de um buffet, além disso ele pode ativar, bloquear ou excluir um
-- buffet; se ele optar por excluir coloca uma segurança que pergunte se tem
-- certeza, mostre a lista de membros que serão excluídos juntos e ele tem que
-- digitar uma frase que sempre muda".
--
-- AS DECISÕES DO DONO (07/10/2026)
--   . Excluir buffet: bloqueia agora e apaga em 30 dias. Na hora o buffet fica
--     bloqueado (dono e equipe sem acesso) e vai para "Em exclusão" com a data.
--     Até lá o admin desfaz e o buffet volta a ativo. Depois o agendador apaga
--     tudo de vez (buffet_apagar, chamada pela Edge Function
--     apagar-buffets-vencidos, que também apaga os arquivos e as contas do Auth).
--   . Bloquear e ativar: bloquear tira o acesso do dono e de toda a equipe sem
--     apagar nada; ativar devolve tudo como estava.
--   . Tirar o acesso de um membro: só bloquear. A conta e o calendário dele
--     ficam; liberar devolve o mesmo login, sem senha nova.
--   . Dar acesso: convite por e-mail para todos. O vínculo do login novo com o
--     membro passa a ser do servidor (membro_vincular_login), com papel
--     inicial editor.
--   . Proteções: o buffet de quem é admin (user_roles com role 'admin') e a
--     própria conta de quem chama nunca são bloqueados nem excluídos.
--
-- COMO O BLOQUEIO FECHA AS PORTAS
--   . O estado do buffet mora em calendario.buffet_situacao (sem linha = ativo).
--     O do membro mora em members.acesso_bloqueado_em. Os dois só mudam pelas
--     funções security definer desta migração, chamadas pela service_role.
--   . conta_bloqueada(uid) junta os dois: 'buffet' (dono ou membro de buffet
--     bloqueado ou em exclusão), 'membro' (bloqueado um a um) ou nulo. Admin
--     nunca fica bloqueado.
--   . As 5 funções de acesso olham o bloqueio antes dos grupos: a conta
--     bloqueada fica sem funcionalidades (cai tem_funcionalidade,
--     current_empresa_id, minha_empresa, as RLS do public e o link .ics),
--     meu_grupo_id nulo, meu_acesso e meu_status_de_acesso com 'bloqueado' e
--     email_acesso_da_conta com motivo 'bloqueado' (o gancho trata motivo
--     desconhecido como conta sem acesso: a recuperação de senha não sai).
--   . As RLS do calendario só olham auth.uid(). As 13 políticas restritivas
--     conta_bloqueada_fora fecham a janela do token que já foi emitido e ainda
--     não expirou.
--   . O login e a renovação do token caem pelo ban do Auth, que só a Edge
--     Function faz (situacao-buffet, bloqueio-membro). Este arquivo não mexe
--     no Auth: o banco muda antes e repetir a ação na tela tenta o ban de novo.
--
-- QUEM PASSA PELA TRAVA DO BLOQUEIO DO MEMBRO (trg_membro_bloqueio_so_pelo_servico)
--   . A função do gatilho é security invoker e olha current_user. Quem chega
--     pela API (authenticated, anon) não grava acesso_bloqueado_em nem
--     acesso_bloqueado_por, nem o admin. As RLS members_own e
--     members_teamadmin deixam o dono e o admin da equipe gravar a linha: sem o
--     gatilho eles se liberariam sozinhos.
--   . Passam: service_role (Edge Functions), postgres (migrações, painel, cron)
--     e as funções security definer desta migração (lá dentro current_user é
--     postgres). Com security definer na função do gatilho a trava nunca
--     dispararia, pelo mesmo motivo (como em calendario.trava_vinculo_de_compra).
--   . Os outros gatilhos de members não mudam. membro_vincular_login grava
--     member_user_id e permissions: trg_membro_login_so_pelo_servico e
--     trg_membro_nivel_conversas deixam passar quem não tem auth.uid() (a
--     service_role) e membro_espelha_no_crm atualiza a ficha do CRM como hoje.
--
-- QUEM GRAVA O RESTO: buffet_situacao e acesso_conta_log não têm grant de
-- escrita para ninguém. Só as funções desta migração gravam, todas com grant só
-- para a service_role. A tela só lê (admin_buffets e
-- admin_buffet_previa_exclusao, que conferem o admin antes de tudo).
--
-- EFEITO HOJE (simulado só com SELECT em 07/10/2026, projeto gfdabsaqhsupikvpcbge)
--   . Nenhum dado muda. As tabelas novas nascem vazias e as colunas novas
--     nascem nulas: nenhuma conta fica bloqueada e as funções de acesso
--     devolvem o mesmo de hoje para as 8 contas (o ramo novo só vale com linha
--     em buffet_situacao ou membro bloqueado). meu_acesso ganha a chave
--     'bloqueado' nula.
--   . A trava do passo 4 de buffet_apagar passa hoje: são 62 tabelas do public
--     com empresa_id, iguais à lista P1 + P2; são 24 tabelas do calendario com
--     user_id, owner_id ou member_user_id, todas em C1 + C2 ou na lista
--     ignorada (26 com as duas tabelas novas, que estão na lista ignorada).
--   . Ordem das folhas para a raiz conferida contra pg_constraint: nenhuma
--     chave estrangeira RESTRICT ou NO ACTION com a filha apagada depois da
--     mãe e nenhuma SET NULL para linha que fica viva. As cascatas que a ordem
--     usa: whatsapp_numero leva whatsapp_entrada e whatsapp_numero_segredo
--     (sem empresa_id); operacoes leva ordem_propria; events leva acao_colunas
--     e ordem_propria.
--   . Gatilhos no caminho: apagar crm_compromisso cancela a degustação
--     individual ativa e crm_degustacao_depois apaga a operação dela (por isso,
--     no ensaio da Casa de Arte, operacoes conta 1 e operacao_acoes 38, e não 2
--     e 68); apagar crm_interacao marca apagada_em no lead_evento, que sai
--     depois pela própria linha; apagar fin_recebimento recalcula a parcela;
--     apagar user_access_groups grava 1 "removido" no user_access_log, que sai
--     logo depois (por isso user_access_log conta 2). acao_trava_do_admin e
--     trava_vinculo_de_compra deixam passar a service_role.
--   . Ensaio esperado (contas feitas com SELECT, só as tabelas com linha):
--       Casa de Arte (dono ecc31093, empresa bfcce230): crm_compromisso_remarcacao
--         1, crm_compromisso 4, crm_degustacao 2, lead_equipe 12, crm_equipe 9,
--         fin_categoria_custo 4, fin_config 1, operacao_acoes 38, operacoes 1,
--         crm_interacao 23, crm_documento 13, cliente_contato 11, lead_ficha 8,
--         fato_lead_etapa 93, lead_evento 221, fato_lead 20, dim_tipo_evento 8,
--         dim_cliente 15, dim_fornecedor 14, usuario 6, empresa 1, actions 122,
--         events 3, email_envios 1, members 5, cargos 5, user_access_groups 1,
--         user_access_log 2, user_roles 1, profiles 1.
--       Marina Barbosa (dono e40bd180, empresa c3c5d3a0): crm_compromisso 3,
--         crm_equipe 9, fin_categoria_custo 4, fin_config 1, crm_interacao 21,
--         crm_documento 13, cliente_contato 11, lead_ficha 7, fato_lead_etapa
--         65, lead_evento 165, fato_lead 18, dim_tipo_evento 8, dim_cliente 17,
--         dim_fornecedor 11, usuario 4, empresa 1, actions 119, events 3,
--         email_lote_destinatarios 1, email_envios 2, members 3, cargos 5,
--         user_access_groups 1, user_access_log 2, user_roles 1, profiles 1.
--   . Membros que sairiam junto (a lista da confirmação):
--       Casa de Arte, 5: Elias Campolina, Nice Fontoura, Patrícia Nogueira,
--         Rafael Drummond e Sandra Vilela;
--       Marina Barbosa, 3: Bruna Salgado, Camila Rezende e Tiago Aoki.
--     Nenhum tem login (member_user_id nulo nos 8): nenhuma conta de membro sai
--     do Auth, contas_no_login = 1 nos dois (só o dono) e contas_auth = [dono].
--   . Prévia dos dois: Casa de Arte 3 eventos, 122 ações, 2 operações, 15
--     clientes e 20 negócios; Marina Barbosa 3 eventos, 119 ações, 0
--     operações, 17 clientes e 18 negócios.
--   . Storage (só pela Storage API): avatars do dono (2 arquivos na Casa de
--     Arte, 1 na Marina Barbosa), crm-documentos (1 arquivo da Casa de Arte),
--     whatsapp-midia vazio nos dois.
--   . O buffet do admin (bb6467b8, empresa be65ae62) é o único com
--     whatsapp_numero: fica protegido duas vezes (protegido_admin e
--     tem_whatsapp).
--
-- ORDEM COM AS FUNÇÕES E O SITE: esta migração primeiro. O site e as funções
-- de hoje continuam funcionando: as colunas e as funções são novas e as de
-- acesso só ganham o ramo do bloqueio, que ninguém aciona até as Edge
-- Functions novas entrarem. Depois as funções (criar-membro, bloqueio-membro,
-- revogar-acesso-membro, resetar-senha-membro, situacao-buffet e
-- apagar-buffets-vencidos), o site e por último o agendador
-- (supabase/agendador/apagar-buffets-vencidos.sql).
--
-- Roda numa transação só (a da migração): ou entra tudo ou nada.
--
-- Desfazer: ROLLBACK-20261007180000_buffet_situacao_e_convites.sql. Ele recusa
-- enquanto houver buffet bloqueado ou em exclusão, membro bloqueado ou o
-- agendador ligado, e apaga o histórico acesso_conta_log junto com a tabela.
set local lock_timeout = '5s';

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. A SITUAÇÃO DO BUFFET (sem linha = ativo)
-- ═══════════════════════════════════════════════════════════════════════════
-- Sem chave estrangeira para auth.users de propósito: a linha sobrevive à
-- exclusão da conta até a Edge Function terminar (buffet_exclusao_concluida).
create table calendario.buffet_situacao (
  owner_id            uuid primary key,
  situacao            text not null,
  definido_por        uuid not null,
  definido_em         timestamptz not null default now(),
  apagar_em           timestamptz,
  apagado_em          timestamptz,
  empresa_id          uuid,
  contas_para_apagar  uuid[] not null default '{}',
  constraint buffet_situacao_valida check (situacao in ('bloqueado', 'em_exclusao')),
  constraint buffet_situacao_apagar_em check ((situacao = 'em_exclusao') = (apagar_em is not null)),
  constraint buffet_situacao_apagado check (apagado_em is null or situacao = 'em_exclusao')
);

comment on table calendario.buffet_situacao is
  'Situação do buffet (20261007180000). Sem linha = ativo. bloqueado: dono e equipe sem acesso, nada apagado. em_exclusao: bloqueado e apagado de vez em apagar_em (30 dias). Só as funções do servidor gravam.';

alter table calendario.buffet_situacao enable row level security;
create policy buffet_situacao_admin_le on calendario.buffet_situacao
  for select to authenticated
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));
revoke all on table calendario.buffet_situacao from public, anon, authenticated, service_role;
grant select on table calendario.buffet_situacao to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. O HISTÓRICO (quem fez o quê)
-- ═══════════════════════════════════════════════════════════════════════════
-- feito_por nulo = agendador. nome e email são a foto do dono (ou do membro)
-- na hora: é por eles que o admin sabe o que foi apagado depois que o perfil
-- sumiu.
create table calendario.acesso_conta_log (
  id            bigint generated always as identity primary key,
  feito_em      timestamptz not null default now(),
  feito_por     uuid,
  owner_id      uuid not null,
  member_id     uuid,
  alvo_user_id  uuid,
  acao          text not null,
  nome          text,
  email         text,
  detalhe       jsonb not null default '{}'::jsonb,
  constraint acesso_conta_log_acao_valida check (acao in (
    'buffet_bloqueado', 'buffet_ativado', 'buffet_exclusao_marcada', 'buffet_exclusao_desfeita',
    'buffet_apagado', 'membro_bloqueado', 'membro_liberado', 'membro_convidado'))
);
create index acesso_conta_log_owner on calendario.acesso_conta_log (owner_id, feito_em desc);

comment on table calendario.acesso_conta_log is
  'Histórico do bloqueio, da exclusão de buffet e do convite de membro (20261007180000). feito_por nulo = agendador. nome e email são a foto da hora.';

alter table calendario.acesso_conta_log enable row level security;
create policy acesso_conta_log_admin_le on calendario.acesso_conta_log
  for select to authenticated
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));
revoke all on table calendario.acesso_conta_log from public, anon, authenticated, service_role;
grant select on table calendario.acesso_conta_log to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. O BLOQUEIO DO MEMBRO: COLUNAS EM members E A TRAVA
-- ═══════════════════════════════════════════════════════════════════════════
-- Colunas e não tabela: as funções de acesso já leem members pelo
-- member_user_id, o select('*') do TeamManager traz o estado sem consulta nova
-- e o bloqueio some junto quando a linha é excluída.
alter table calendario.members
  add column acesso_bloqueado_em  timestamptz,
  add column acesso_bloqueado_por uuid,
  add constraint members_bloqueio_coerente
    check (acesso_bloqueado_por is null or acesso_bloqueado_em is not null);

comment on column calendario.members.acesso_bloqueado_em is
  'Quando o membro foi bloqueado um a um (20261007180000). Nulo = livre. Só muda pelo servidor (membro_definir_bloqueio).';
comment on column calendario.members.acesso_bloqueado_por is
  'Quem bloqueou o membro (20261007180000).';

-- Security invoker de propósito: precisa ver quem fez o comando (current_user).
-- Com security definer o current_user aqui dentro seria postgres e a trava
-- nunca dispararia.
create or replace function private.membro_bloqueio_so_pelo_servico()
returns trigger
language plpgsql
security invoker
set search_path to ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.acesso_bloqueado_em is not null or new.acesso_bloqueado_por is not null then
      raise exception 'O bloqueio do membro só muda pelo botão da equipe.' using errcode = '42501';
    end if;
  elsif new.acesso_bloqueado_em is distinct from old.acesso_bloqueado_em
     or new.acesso_bloqueado_por is distinct from old.acesso_bloqueado_por then
    raise exception 'O bloqueio do membro só muda pelo botão da equipe.' using errcode = '42501';
  end if;
  return new;
end;
$$;

comment on function private.membro_bloqueio_so_pelo_servico() is
  'Gatilho de members (20261007180000). Quem chega pela API (authenticated, anon) não grava acesso_bloqueado_em nem acesso_bloqueado_por. A service_role e as funções do servidor passam.';

-- A função de gatilho não precisa de EXECUTE para disparar.
revoke execute on function private.membro_bloqueio_so_pelo_servico() from public, anon, authenticated;

drop trigger if exists trg_membro_bloqueio_so_pelo_servico on calendario.members;
create trigger trg_membro_bloqueio_so_pelo_servico
  before insert or update on calendario.members
  for each row execute function private.membro_bloqueio_so_pelo_servico();

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. QUEM ESTÁ BLOQUEADO
-- ═══════════════════════════════════════════════════════════════════════════
-- null = livre; 'buffet' = o buffet dele (como dono ou como membro) está
-- bloqueado ou em exclusão; 'membro' = bloqueado um a um. Uma conta membro de
-- dois buffets fica bloqueada se qualquer um deles estiver (na dúvida, fecha).
create or replace function calendario.conta_bloqueada(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $$
  select case
    when p_user_id is null then null
    when calendario.has_role(p_user_id, 'admin'::calendario.app_role) then null
    when exists (select 1 from calendario.buffet_situacao s where s.owner_id = p_user_id) then 'buffet'
    when exists (select 1 from calendario.members m
                   join calendario.buffet_situacao s on s.owner_id = m.owner_id
                  where m.member_user_id = p_user_id) then 'buffet'
    when exists (select 1 from calendario.members m
                  where m.member_user_id = p_user_id and m.acesso_bloqueado_em is not null) then 'membro'
    else null
  end;
$$;

comment on function calendario.conta_bloqueada(uuid) is
  'Servidor (20261007180000). null = livre, buffet = o buffet da conta (dono ou membro) está bloqueado ou em exclusão, membro = bloqueado um a um. Admin nunca.';

revoke all on function calendario.conta_bloqueada(uuid) from public, anon, authenticated;
grant execute on function calendario.conta_bloqueada(uuid) to service_role;

create or replace function calendario.minha_conta_bloqueada()
returns text
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $$
  select calendario.conta_bloqueada(auth.uid());
$$;

comment on function calendario.minha_conta_bloqueada() is
  'A conta logada está bloqueada? (20261007180000). Usada nas funções de acesso e nas políticas conta_bloqueada_fora.';

-- authenticated precisa: as políticas restritivas chamam esta função.
revoke all on function calendario.minha_conta_bloqueada() from public, anon;
grant execute on function calendario.minha_conta_bloqueada() to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. AS FUNÇÕES DE ACESSO OLHAM O BLOQUEIO PRIMEIRO
-- ═══════════════════════════════════════════════════════════════════════════
-- Texto vivo de pg_get_functiondef em 07/10/2026, sem mudar o resto. Mesma
-- assinatura, mesmo security definer e mesmos grants.

-- 5.1 Conta bloqueada não tem funcionalidade nenhuma: com isso caem
-- tem_funcionalidade, private.current_empresa_id, public.minha_empresa, as RLS
-- do public e o link .ics da agenda (dono bloqueado, todos os membros dele e o
-- membro bloqueado).
create or replace function calendario.minhas_funcionalidades()
returns text[]
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $$
  select case when calendario.minha_conta_bloqueada() is not null then array[]::text[] else
  coalesce(
    (select array_agg(distinct f)
       from calendario.user_access_groups uag
       join calendario.access_groups ag on ag.id = uag.group_id
       cross join lateral unnest(ag.features) as f
      where uag.user_id = coalesce(calendario.meu_dono_id(), auth.uid())
        and (uag.data_fim is null or uag.data_fim > now())),
    array[]::text[]) end;
$$;

comment on function calendario.minhas_funcionalidades() is
  'A união das funcionalidades de todos os grupos vigentes da conta (ou do dono da equipe). Vínculo vencido não entra. Conjunto vazio = sem acesso, sem fallback para o grupo is_default. Conta bloqueada (20261007180000) fica sem nenhuma.';

revoke all on function calendario.minhas_funcionalidades() from public, anon;
grant execute on function calendario.minhas_funcionalidades() to authenticated, service_role;

-- 5.2 meu_grupo_id: nulo para a conta bloqueada.
create or replace function calendario.meu_grupo_id()
returns uuid
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $$
  select case when calendario.minha_conta_bloqueada() is not null then null::uuid else (
  select uag.group_id
    from calendario.user_access_groups uag
    join calendario.access_groups ag on ag.id = uag.group_id
   where uag.user_id = coalesce(calendario.meu_dono_id(), auth.uid())
     and (uag.data_fim is null or uag.data_fim > now())
   order by cardinality(ag.features) desc, ag.sort_order asc
   limit 1) end;
$$;

comment on function calendario.meu_grupo_id() is
  'Depreciada: com vários grupos por usuário, "o grupo" não existe mais. Devolve o que abre mais, só para rótulo. Use minhas_funcionalidades(). Nula para a conta bloqueada (20261007180000).';

revoke all on function calendario.meu_grupo_id() from public, anon;
grant execute on function calendario.meu_grupo_id() to authenticated;

-- 5.3 meu_acesso: ramo novo depois do admin. No ramo comum entra a chave
-- 'bloqueado' nula.
create or replace function calendario.meu_acesso()
returns jsonb
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $$
  select case
    when auth.uid() is null then null
    when calendario.has_role(auth.uid(), 'admin'::calendario.app_role)
      then jsonb_build_object('admin', true, 'grupo', 'Administrador', 'slug', 'admin',
                              'funcionalidades', to_jsonb(array[]::text[]),
                              'grupos', '[]'::jsonb, 'expira_em', null)
    when calendario.minha_conta_bloqueada() is not null
      then jsonb_build_object('admin', false, 'funcionalidades', '[]'::jsonb,
                              'grupos', '[]'::jsonb, 'expira_em', null, 'grupo_id', null,
                              'grupo', null, 'slug', null,
                              'bloqueado', calendario.minha_conta_bloqueada())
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
        'slug',     (select slug from vigentes order by cardinality(features) desc, sort_order limit 1),
        'bloqueado', null
      )
    )
  end;
$$;

comment on function calendario.meu_acesso() is
  'Chamada pelo app a cada tela. Funcionalidades da conta (ou do dono da equipe); grupos e expira_em só com grupo que abre alguma tela, a mesma regra de meu_status_de_acesso. Conta bloqueada (20261007180000): sem funcionalidades e bloqueado = buffet ou membro.';

revoke all on function calendario.meu_acesso() from public, anon;
grant execute on function calendario.meu_acesso() to authenticated;

-- 5.4 meu_status_de_acesso: o ramo 'bloqueado' vem depois do admin e antes de
-- vigentes (a conta bloqueada com grupo vigente não entra). Motivos possíveis:
-- sem_sessao, admin, bloqueado, ok, vencido e sem_acesso.
create or replace function calendario.meu_status_de_acesso()
returns jsonb
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $$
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
    when calendario.minha_conta_bloqueada() is not null
      then jsonb_build_object('tem_acesso', false, 'motivo', 'bloqueado',
                              'bloqueio', calendario.minha_conta_bloqueada())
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
$$;

comment on function calendario.meu_status_de_acesso() is
  'Chamada pelo app no login e com a sessão aberta. Distingue "venceu em tal data" de "nunca teve", contando só grupo com tela (a mesma regra de email_acesso_da_conta). Sem nome de grupo. Conta bloqueada (20261007180000): motivo bloqueado com bloqueio = buffet ou membro.';

revoke all on function calendario.meu_status_de_acesso() from public, anon;
grant execute on function calendario.meu_status_de_acesso() to authenticated, service_role;

-- 5.5 email_acesso_da_conta: conta bloqueada não tem acesso, com motivo
-- 'bloqueado'. O gancho (checagemDaConta) e a email-fila tratam motivo
-- desconhecido como sem acesso: a recuperação de senha da conta bloqueada não
-- sai, calada, com linha "bloqueado" em Enviados. Nada muda em _shared/email.ts.
create or replace function calendario.email_acesso_da_conta(p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_dono     uuid;
  v_alvo     uuid;
  v_venceu   timestamptz;
  v_bloqueio text;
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

  v_bloqueio := calendario.conta_bloqueada(p_user_id);
  if v_bloqueio is not null then
    return jsonb_build_object('tem_conta', true, 'tem_acesso', false, 'motivo', 'bloqueado',
                              'membro_de_equipe', v_dono is not null, 'venceu_em', null,
                              'bloqueio', v_bloqueio);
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
  'Servidor (email-auth-hook). A conta tem acesso a alguma tela? Mesma regra do App: admin ou grupo vigente (próprio ou do dono) com funcionalidade que abre tela. Conta bloqueada (20261007180000): sem acesso, motivo bloqueado.';

revoke all on function calendario.email_acesso_da_conta(uuid) from public, anon, authenticated;
grant execute on function calendario.email_acesso_da_conta(uuid) to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 6. A JANELA DO TOKEN JÁ EMITIDO: POLÍTICAS RESTRITIVAS NO CALENDARIO
-- ═══════════════════════════════════════════════════════════════════════════
-- O ban corta o login e a renovação, mas o token já emitido vale até expirar e
-- as RLS do calendario só olham auth.uid(). Restritiva soma com as políticas
-- de hoje (todas precisam passar). O admin nunca é afetado (conta_bloqueada é
-- nula para ele); service_role e as funções security definer ignoram RLS. O
-- (select ...) faz a função rodar uma vez por consulta, não por linha.
drop policy if exists conta_bloqueada_fora on calendario.events;
create policy conta_bloqueada_fora on calendario.events
  as restrictive for all to authenticated
  using ((select calendario.minha_conta_bloqueada()) is null)
  with check ((select calendario.minha_conta_bloqueada()) is null);

drop policy if exists conta_bloqueada_fora on calendario.actions;
create policy conta_bloqueada_fora on calendario.actions
  as restrictive for all to authenticated
  using ((select calendario.minha_conta_bloqueada()) is null)
  with check ((select calendario.minha_conta_bloqueada()) is null);

drop policy if exists conta_bloqueada_fora on calendario.acao_colunas;
create policy conta_bloqueada_fora on calendario.acao_colunas
  as restrictive for all to authenticated
  using ((select calendario.minha_conta_bloqueada()) is null)
  with check ((select calendario.minha_conta_bloqueada()) is null);

drop policy if exists conta_bloqueada_fora on calendario.operacoes;
create policy conta_bloqueada_fora on calendario.operacoes
  as restrictive for all to authenticated
  using ((select calendario.minha_conta_bloqueada()) is null)
  with check ((select calendario.minha_conta_bloqueada()) is null);

drop policy if exists conta_bloqueada_fora on calendario.operacao_acoes;
create policy conta_bloqueada_fora on calendario.operacao_acoes
  as restrictive for all to authenticated
  using ((select calendario.minha_conta_bloqueada()) is null)
  with check ((select calendario.minha_conta_bloqueada()) is null);

drop policy if exists conta_bloqueada_fora on calendario.ordem_propria;
create policy conta_bloqueada_fora on calendario.ordem_propria
  as restrictive for all to authenticated
  using ((select calendario.minha_conta_bloqueada()) is null)
  with check ((select calendario.minha_conta_bloqueada()) is null);

drop policy if exists conta_bloqueada_fora on calendario.ordem_tabelas;
create policy conta_bloqueada_fora on calendario.ordem_tabelas
  as restrictive for all to authenticated
  using ((select calendario.minha_conta_bloqueada()) is null)
  with check ((select calendario.minha_conta_bloqueada()) is null);

drop policy if exists conta_bloqueada_fora on calendario.members;
create policy conta_bloqueada_fora on calendario.members
  as restrictive for all to authenticated
  using ((select calendario.minha_conta_bloqueada()) is null)
  with check ((select calendario.minha_conta_bloqueada()) is null);

drop policy if exists conta_bloqueada_fora on calendario.cargos;
create policy conta_bloqueada_fora on calendario.cargos
  as restrictive for all to authenticated
  using ((select calendario.minha_conta_bloqueada()) is null)
  with check ((select calendario.minha_conta_bloqueada()) is null);

drop policy if exists conta_bloqueada_fora on calendario.profiles;
create policy conta_bloqueada_fora on calendario.profiles
  as restrictive for all to authenticated
  using ((select calendario.minha_conta_bloqueada()) is null)
  with check ((select calendario.minha_conta_bloqueada()) is null);

drop policy if exists conta_bloqueada_fora on calendario.assistente_conversa;
create policy conta_bloqueada_fora on calendario.assistente_conversa
  as restrictive for all to authenticated
  using ((select calendario.minha_conta_bloqueada()) is null)
  with check ((select calendario.minha_conta_bloqueada()) is null);

drop policy if exists conta_bloqueada_fora on calendario.assistente_mensagem;
create policy conta_bloqueada_fora on calendario.assistente_mensagem
  as restrictive for all to authenticated
  using ((select calendario.minha_conta_bloqueada()) is null)
  with check ((select calendario.minha_conta_bloqueada()) is null);

drop policy if exists conta_bloqueada_fora on calendario.suporte_ticket;
create policy conta_bloqueada_fora on calendario.suporte_ticket
  as restrictive for all to authenticated
  using ((select calendario.minha_conta_bloqueada()) is null)
  with check ((select calendario.minha_conta_bloqueada()) is null);

-- ═══════════════════════════════════════════════════════════════════════════
-- 7. LEITURA PARA A TELA (authenticated; o admin é conferido antes de tudo)
-- ═══════════════════════════════════════════════════════════════════════════
-- Linhas: todo perfil que não é login de membro de ninguém (a mesma regra de
-- getAllOwners) e cada buffet em exclusão que já perdeu o perfil (nome e
-- e-mail da linha mais nova do histórico).
create or replace function calendario.admin_buffets()
returns table(owner_id uuid, nome text, email text, situacao text, definido_em timestamptz,
              definido_por_nome text, apagar_em timestamptz, apagado_em timestamptz,
              protegido boolean, membros integer, membros_com_login integer,
              membros_bloqueados integer)
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $$
#variable_conflict use_column
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas o administrador.' using errcode = '42501';
  end if;

  return query
  with donos as (
    select p.user_id as id, p.name as d_nome, p.email as d_email
      from calendario.profiles p
     where not exists (select 1 from calendario.members m where m.member_user_id = p.user_id)
    union all
    select s.owner_id, l.nome, l.email
      from calendario.buffet_situacao s
      left join lateral (
        select a.nome, a.email
          from calendario.acesso_conta_log a
         where a.owner_id = s.owner_id
         order by a.feito_em desc, a.id desc
         limit 1) l on true
     where not exists (select 1 from calendario.profiles p where p.user_id = s.owner_id)
  )
  select d.id,
         d.d_nome,
         d.d_email,
         coalesce(s.situacao, 'ativo'),
         s.definido_em,
         (select p.name from calendario.profiles p where p.user_id = s.definido_por limit 1),
         s.apagar_em,
         s.apagado_em,
         (calendario.has_role(d.id, 'admin'::calendario.app_role) or d.id = auth.uid()),
         (select count(*)::integer from calendario.members m where m.owner_id = d.id),
         (select count(*)::integer from calendario.members m
           where m.owner_id = d.id and m.member_user_id is not null),
         (select count(*)::integer from calendario.members m
           where m.owner_id = d.id and m.member_user_id is not null
             and m.acesso_bloqueado_em is not null)
    from donos d
    left join calendario.buffet_situacao s on s.owner_id = d.id
   order by d.d_nome nulls last;
end;
$$;

comment on function calendario.admin_buffets() is
  'Tela (20261007180000), só admin. Cada buffet com a situação (ativo, bloqueado, em_exclusao), se é protegido (admin ou você) e quantos membros têm login ou estão bloqueados.';

revoke all on function calendario.admin_buffets() from public, anon, service_role;
grant execute on function calendario.admin_buffets() to authenticated;

-- A prévia da confirmação de excluir: quem sai junto e o que vai junto.
create or replace function calendario.admin_buffet_previa_exclusao(p_owner uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_tem_perfil boolean;
  v_tem_linha  boolean;
  v_nome       text;
  v_email      text;
  v_situacao   text;
  v_apagar_em  timestamptz;
  v_motivo     text;
  v_empresas   uuid[];
  v_membros    jsonb;
  v_saem       integer;
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas o administrador.' using errcode = '42501';
  end if;

  select p.name, p.email into v_nome, v_email
    from calendario.profiles p
   where p.user_id = p_owner
   limit 1;
  v_tem_perfil := found;

  select s.situacao, s.apagar_em into v_situacao, v_apagar_em
    from calendario.buffet_situacao s
   where s.owner_id = p_owner;
  v_tem_linha := found;

  if p_owner is null
     or (not v_tem_perfil and not v_tem_linha)
     or exists (select 1 from calendario.members m where m.member_user_id = p_owner) then
    raise exception 'Buffet não encontrado.' using errcode = 'P0002';
  end if;

  if not v_tem_perfil then
    select a.nome, a.email into v_nome, v_email
      from calendario.acesso_conta_log a
     where a.owner_id = p_owner
     order by a.feito_em desc, a.id desc
     limit 1;
  end if;

  v_motivo := case
    when calendario.has_role(p_owner, 'admin'::calendario.app_role) then 'admin'
    when p_owner = auth.uid() then 'voce_mesmo'
    else null
  end;

  select coalesce(array_agg(e.id), '{}') into v_empresas
    from public.empresa e
   where e.dono_user_id = p_owner;

  with linhas as (
    select m.id, m.name, m.email, m.member_user_id, m.acesso_bloqueado_em,
           (m.member_user_id is not null) as tem_login,
           (m.member_user_id is not null and exists (
              select 1 from calendario.members o
               where o.member_user_id = m.member_user_id
                 and o.owner_id <> m.owner_id)) as em_outro_buffet
      from calendario.members m
     where m.owner_id = p_owner
  ),
  marcadas as (
    select l.*,
           (l.tem_login and not l.em_outro_buffet
            and not calendario.has_role(l.member_user_id, 'admin'::calendario.app_role)) as conta_sai
      from linhas l
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'member_id', k.id,
           'nome', k.name,
           'email', k.email,
           'tem_login', k.tem_login,
           'bloqueado', k.acesso_bloqueado_em is not null,
           'conta_sai', k.conta_sai,
           'em_outro_buffet', k.em_outro_buffet) order by k.name, k.id), '[]'::jsonb),
         (count(*) filter (where k.conta_sai))::integer
    into v_membros, v_saem
    from marcadas k;

  return jsonb_build_object(
    'owner_id', p_owner,
    'nome', v_nome,
    'email', v_email,
    'situacao', coalesce(v_situacao, 'ativo'),
    'apagar_em', v_apagar_em,
    'protegido', v_motivo is not null,
    'motivo_protecao', v_motivo,
    'tem_whatsapp', exists (select 1 from public.whatsapp_numero w where w.empresa_id = any(v_empresas)),
    'membros', v_membros,
    'contagens', jsonb_build_object(
      'eventos',   (select count(*) from calendario.events e where e.user_id = p_owner),
      'acoes',     (select count(*) from calendario.actions a where a.user_id = p_owner),
      'operacoes', (select count(*) from calendario.operacoes o where o.user_id = p_owner),
      'clientes',  (select count(*) from public.dim_cliente c where c.empresa_id = any(v_empresas)),
      'negocios',  (select count(*) from public.fato_lead l where l.empresa_id = any(v_empresas)),
      'contas_no_login', 1 + coalesce(v_saem, 0)));
end;
$$;

comment on function calendario.admin_buffet_previa_exclusao(uuid) is
  'Tela (20261007180000), só admin. A prévia da confirmação de excluir o buffet: situação, proteção, WhatsApp, os membros que saem junto e as contagens.';

revoke all on function calendario.admin_buffet_previa_exclusao(uuid) from public, anon, service_role;
grant execute on function calendario.admin_buffet_previa_exclusao(uuid) to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 8. GRAVAÇÃO PELO SERVIDOR (só service_role, nunca a tela)
-- ═══════════════════════════════════════════════════════════════════════════
-- Falha de regra não levanta erro: devolve {"ok": false, "codigo", "mensagem"}.
-- Erro inesperado levanta normalmente. As três funções travam o buffet com o
-- mesmo pg_advisory_xact_lock (e buffet_apagar também), para que bloquear,
-- liberar, convidar e apagar o mesmo buffet não se cruzem.

-- 8.1 Bloquear, ativar, excluir e desfazer a exclusão do buffet.
create or replace function calendario.buffet_definir_situacao(p_owner uuid, p_acao text, p_por uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_sit       calendario.buffet_situacao%rowtype;
  v_tem_linha boolean;
  v_antes     text;
  v_depois    text;
  v_apagar_em timestamptz;
  v_ja_estava boolean := false;
  v_nome      text;
  v_email     text;
  v_banir     uuid[] := '{}';
  v_liberar   uuid[] := '{}';
begin
  if p_acao is null or p_acao not in ('bloquear', 'ativar', 'excluir', 'desfazer_exclusao') then
    return jsonb_build_object('ok', false, 'codigo', 'acao_invalida', 'mensagem', 'Ação desconhecida.');
  end if;
  if not calendario.has_role(p_por, 'admin'::calendario.app_role) then
    return jsonb_build_object('ok', false, 'codigo', 'nao_admin',
                              'mensagem', 'Apenas o administrador pode fazer isso.');
  end if;
  -- É buffet: tem perfil e não é login de membro de ninguém, ou já tem linha
  -- em buffet_situacao (o buffet que está sendo apagado já perdeu o perfil e
  -- assim o Desfazer dele responde ja_apagando).
  if p_owner is null
     or not ((exists (select 1 from calendario.profiles p where p.user_id = p_owner)
              and not exists (select 1 from calendario.members m where m.member_user_id = p_owner))
             or exists (select 1 from calendario.buffet_situacao s where s.owner_id = p_owner)) then
    return jsonb_build_object('ok', false, 'codigo', 'nao_encontrado', 'mensagem', 'Buffet não encontrado.');
  end if;
  if calendario.has_role(p_owner, 'admin'::calendario.app_role) then
    return jsonb_build_object('ok', false, 'codigo', 'protegido_admin',
                              'mensagem', 'O buffet do administrador não pode ser bloqueado nem excluído.');
  end if;
  if p_owner = p_por then
    return jsonb_build_object('ok', false, 'codigo', 'protegido_voce',
                              'mensagem', 'Você não pode bloquear nem excluir a sua própria conta.');
  end if;

  perform pg_advisory_xact_lock(hashtextextended('buffet_situacao:' || p_owner::text, 0));
  select s.* into v_sit
    from calendario.buffet_situacao s
   where s.owner_id = p_owner
     for update;
  v_tem_linha := found;
  v_antes := case when v_tem_linha then v_sit.situacao else 'ativo' end;
  v_depois := v_antes;
  v_apagar_em := case when v_tem_linha then v_sit.apagar_em end;

  select p.name, p.email into v_nome, v_email
    from calendario.profiles p
   where p.user_id = p_owner
   limit 1;
  if not found then
    select a.nome, a.email into v_nome, v_email
      from calendario.acesso_conta_log a
     where a.owner_id = p_owner
     order by a.feito_em desc, a.id desc
     limit 1;
  end if;

  if p_acao = 'bloquear' then
    if v_antes = 'em_exclusao' then
      return jsonb_build_object('ok', false, 'codigo', 'em_exclusao',
                                'mensagem', 'Este buffet está em exclusão. Use Desfazer para trazê-lo de volta.');
    elsif v_antes = 'bloqueado' then
      v_ja_estava := true;
    else
      insert into calendario.buffet_situacao (owner_id, situacao, definido_por, definido_em)
      values (p_owner, 'bloqueado', p_por, now());
      v_depois := 'bloqueado';
      insert into calendario.acesso_conta_log (feito_por, owner_id, acao, nome, email)
      values (p_por, p_owner, 'buffet_bloqueado', v_nome, v_email);
    end if;

  elsif p_acao = 'ativar' then
    if v_antes = 'em_exclusao' then
      return jsonb_build_object('ok', false, 'codigo', 'em_exclusao',
                                'mensagem', 'Este buffet está em exclusão. Use Desfazer para trazê-lo de volta.');
    elsif v_antes = 'ativo' then
      v_ja_estava := true;
    else
      delete from calendario.buffet_situacao s where s.owner_id = p_owner;
      v_depois := 'ativo';
      v_apagar_em := null;
      insert into calendario.acesso_conta_log (feito_por, owner_id, acao, nome, email)
      values (p_por, p_owner, 'buffet_ativado', v_nome, v_email);
    end if;

  elsif p_acao = 'excluir' then
    if v_antes = 'em_exclusao' then
      -- Mantém a data: repetir a ação só tenta o ban de novo.
      v_ja_estava := true;
    else
      if exists (select 1
                   from public.whatsapp_numero w
                   join public.empresa e on e.id = w.empresa_id
                  where e.dono_user_id = p_owner) then
        return jsonb_build_object('ok', false, 'codigo', 'tem_whatsapp',
                                  'mensagem', 'Este buffet tem um número de WhatsApp. Apague o número antes de excluir o buffet.');
      end if;
      v_apagar_em := now() + interval '30 days';
      insert into calendario.buffet_situacao as s
        (owner_id, situacao, definido_por, definido_em, apagar_em)
      values (p_owner, 'em_exclusao', p_por, now(), v_apagar_em)
      on conflict (owner_id) do update
         set situacao = 'em_exclusao',
             definido_por = excluded.definido_por,
             definido_em = excluded.definido_em,
             apagar_em = excluded.apagar_em,
             apagado_em = null,
             empresa_id = null,
             contas_para_apagar = '{}';
      v_depois := 'em_exclusao';
      insert into calendario.acesso_conta_log (feito_por, owner_id, acao, nome, email, detalhe)
      values (p_por, p_owner, 'buffet_exclusao_marcada', v_nome, v_email,
              jsonb_build_object('apagar_em', v_apagar_em));
    end if;

  else -- desfazer_exclusao
    if v_antes <> 'em_exclusao' then
      return jsonb_build_object('ok', false, 'codigo', 'nao_esta_em_exclusao',
                                'mensagem', 'Este buffet não está em exclusão.');
    end if;
    if v_sit.apagado_em is not null then
      return jsonb_build_object('ok', false, 'codigo', 'ja_apagando',
                                'mensagem', 'Os dados deste buffet já estão sendo apagados. Não dá mais para desfazer.');
    end if;
    -- Volta a ativo, mesmo que antes estivesse bloqueado (decisão do dono).
    delete from calendario.buffet_situacao s where s.owner_id = p_owner;
    v_depois := 'ativo';
    v_apagar_em := null;
    insert into calendario.acesso_conta_log (feito_por, owner_id, acao, nome, email)
    values (p_por, p_owner, 'buffet_exclusao_desfeita', v_nome, v_email);
  end if;

  if p_acao in ('bloquear', 'excluir') then
    -- Também quando ja_estava: repetir a ação tenta o ban de novo.
    select coalesce(array_agg(distinct x.u), '{}') into v_banir
      from (select p_owner as u
            union
            select m.member_user_id
              from calendario.members m
             where m.owner_id = p_owner
               and m.member_user_id is not null) x
     where not calendario.has_role(x.u, 'admin'::calendario.app_role)
       and x.u is distinct from p_por;
  else
    -- Só quem fica livre depois da mudança: o membro bloqueado um a um
    -- continua banido.
    select coalesce(array_agg(distinct x.u), '{}') into v_liberar
      from (select p_owner as u
            union
            select m.member_user_id
              from calendario.members m
             where m.owner_id = p_owner
               and m.member_user_id is not null) x
     where calendario.conta_bloqueada(x.u) is null;
  end if;

  return jsonb_build_object(
    'ok', true,
    'owner_id', p_owner,
    'situacao_antes', v_antes,
    'situacao', v_depois,
    'apagar_em', case when v_depois = 'em_exclusao' then v_apagar_em end,
    'ja_estava', v_ja_estava,
    'contas_para_banir', to_jsonb(v_banir),
    'contas_para_liberar', to_jsonb(v_liberar));
end;
$$;

comment on function calendario.buffet_definir_situacao(uuid, text, uuid) is
  'Servidor (situacao-buffet, 20261007180000). bloquear, ativar, excluir (em_exclusao por 30 dias) e desfazer_exclusao, com o histórico e as contas para banir ou liberar no Auth.';

revoke all on function calendario.buffet_definir_situacao(uuid, text, uuid) from public, anon, authenticated;
grant execute on function calendario.buffet_definir_situacao(uuid, text, uuid) to service_role;

-- 8.2 Bloquear e liberar um membro um a um.
create or replace function calendario.membro_definir_bloqueio(p_member_id uuid, p_bloquear boolean, p_por uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_dono      uuid;
  v_m         calendario.members%rowtype;
  v_ja_estava boolean := false;
  v_desbanir  boolean := false;
begin
  if p_bloquear is null then
    return jsonb_build_object('ok', false, 'codigo', 'acao_invalida', 'mensagem', 'Ação desconhecida.');
  end if;

  select m.owner_id into v_dono from calendario.members m where m.id = p_member_id;
  if not found then
    return jsonb_build_object('ok', false, 'codigo', 'nao_encontrado', 'mensagem', 'Membro não encontrado.');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('buffet_situacao:' || v_dono::text, 0));
  select m.* into v_m from calendario.members m where m.id = p_member_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'codigo', 'nao_encontrado', 'mensagem', 'Membro não encontrado.');
  end if;

  -- Admin, ou o dono do membro com a própria conta livre.
  if not calendario.has_role(p_por, 'admin'::calendario.app_role) then
    if p_por is null or p_por <> v_m.owner_id then
      return jsonb_build_object('ok', false, 'codigo', 'sem_permissao',
                                'mensagem', 'Sem permissão para mexer na equipe deste buffet.');
    end if;
    if calendario.conta_bloqueada(p_por) is not null then
      return jsonb_build_object('ok', false, 'codigo', 'conta_bloqueada', 'mensagem', 'Esta conta está bloqueada.');
    end if;
  end if;
  if v_m.member_user_id is null then
    return jsonb_build_object('ok', false, 'codigo', 'sem_login',
                              'mensagem', 'Este membro ainda não tem login. Envie o convite primeiro.');
  end if;
  if calendario.has_role(v_m.member_user_id, 'admin'::calendario.app_role) then
    return jsonb_build_object('ok', false, 'codigo', 'protegido_admin',
                              'mensagem', 'A conta do administrador não pode ser bloqueada.');
  end if;
  if v_m.member_user_id = p_por then
    return jsonb_build_object('ok', false, 'codigo', 'protegido_voce',
                              'mensagem', 'Você não pode bloquear a sua própria conta.');
  end if;
  if not p_bloquear
     and exists (select 1 from calendario.buffet_situacao s where s.owner_id = v_m.owner_id) then
    return jsonb_build_object('ok', false, 'codigo', 'buffet_bloqueado',
                              'mensagem', 'O buffet está bloqueado. Ative o buffet antes de liberar alguém da equipe.');
  end if;

  if p_bloquear then
    if v_m.acesso_bloqueado_em is not null then
      v_ja_estava := true;
    else
      update calendario.members m
         set acesso_bloqueado_em = now(),
             acesso_bloqueado_por = p_por
       where m.id = v_m.id;
      insert into calendario.acesso_conta_log (feito_por, owner_id, member_id, alvo_user_id, acao, nome, email)
      values (p_por, v_m.owner_id, v_m.id, v_m.member_user_id, 'membro_bloqueado', v_m.name, v_m.email);
    end if;
  else
    if v_m.acesso_bloqueado_em is null then
      v_ja_estava := true;
    else
      update calendario.members m
         set acesso_bloqueado_em = null,
             acesso_bloqueado_por = null
       where m.id = v_m.id;
      insert into calendario.acesso_conta_log (feito_por, owner_id, member_id, alvo_user_id, acao, nome, email)
      values (p_por, v_m.owner_id, v_m.id, v_m.member_user_id, 'membro_liberado', v_m.name, v_m.email);
    end if;
    v_desbanir := calendario.conta_bloqueada(v_m.member_user_id) is null;
  end if;

  return jsonb_build_object(
    'ok', true,
    'member_id', v_m.id,
    'owner_id', v_m.owner_id,
    'user_id', v_m.member_user_id,
    'bloqueado', p_bloquear,
    'ja_estava', v_ja_estava,
    'banir', p_bloquear,
    'desbanir', v_desbanir);
end;
$$;

comment on function calendario.membro_definir_bloqueio(uuid, boolean, uuid) is
  'Servidor (bloqueio-membro e revogar-acesso-membro, 20261007180000). Bloqueia ou libera o login de um membro sem apagar nada. Admin ou o dono do membro.';

revoke all on function calendario.membro_definir_bloqueio(uuid, boolean, uuid) from public, anon, authenticated;
grant execute on function calendario.membro_definir_bloqueio(uuid, boolean, uuid) to service_role;

-- 8.3 Liga o login do convite ao membro. O papel inicial passa a ser do
-- servidor: editor quando o membro ainda não tem papel.
create or replace function calendario.membro_vincular_login(p_member_id uuid, p_user_id uuid, p_por uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_dono  uuid;
  v_m     calendario.members%rowtype;
  v_papel text;
begin
  if p_user_id is null then
    raise exception 'Falta a conta nova do membro.';
  end if;

  select m.owner_id into v_dono from calendario.members m where m.id = p_member_id;
  if not found then
    return jsonb_build_object('ok', false, 'codigo', 'nao_encontrado', 'mensagem', 'Membro não encontrado.');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('buffet_situacao:' || v_dono::text, 0));
  select m.* into v_m from calendario.members m where m.id = p_member_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'codigo', 'nao_encontrado', 'mensagem', 'Membro não encontrado.');
  end if;

  if not calendario.has_role(p_por, 'admin'::calendario.app_role) then
    if p_por is null or p_por <> v_m.owner_id then
      return jsonb_build_object('ok', false, 'codigo', 'sem_permissao',
                                'mensagem', 'Sem permissão para mexer na equipe deste buffet.');
    end if;
    if calendario.conta_bloqueada(p_por) is not null then
      return jsonb_build_object('ok', false, 'codigo', 'conta_bloqueada', 'mensagem', 'Esta conta está bloqueada.');
    end if;
  end if;
  if exists (select 1 from calendario.buffet_situacao s where s.owner_id = v_m.owner_id) then
    return jsonb_build_object('ok', false, 'codigo', 'buffet_bloqueado',
                              'mensagem', 'O buffet está bloqueado. Ative o buffet antes de convidar alguém da equipe.');
  end if;
  if v_m.member_user_id is not null then
    return jsonb_build_object('ok', false, 'codigo', 'ja_tem_login', 'mensagem', 'Este membro já tem login.');
  end if;

  update calendario.members m
     set member_user_id = p_user_id,
         permissions = case
           when coalesce(m.permissions ->> 'role', '') = ''
             then (case when jsonb_typeof(m.permissions) = 'object' then m.permissions else '{}'::jsonb end)
                  || '{"role":"editor"}'::jsonb
           else m.permissions
         end
   where m.id = v_m.id
  returning m.permissions ->> 'role' into v_papel;

  insert into calendario.acesso_conta_log (feito_por, owner_id, member_id, alvo_user_id, acao, nome, email, detalhe)
  values (p_por, v_m.owner_id, v_m.id, p_user_id, 'membro_convidado', v_m.name, v_m.email,
          jsonb_build_object('papel', v_papel));

  return jsonb_build_object('ok', true, 'member_id', v_m.id, 'user_id', p_user_id, 'papel', v_papel);
end;
$$;

comment on function calendario.membro_vincular_login(uuid, uuid, uuid) is
  'Servidor (criar-membro, 20261007180000). Liga o login do convite ao membro e põe o papel editor quando ele ainda não tem papel.';

revoke all on function calendario.membro_vincular_login(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function calendario.membro_vincular_login(uuid, uuid, uuid) to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 9. APAGAR O BUFFET INTEIRO
-- ═══════════════════════════════════════════════════════════════════════════
-- Das folhas para a raiz, no modelo de 20260911141000_limpeza_producao.sql. O
-- ensaio (p_ensaio, o padrão) roda os mesmos DELETEs e desfaz no fim com a
-- exceção ensaio_buffet_apagar: as variáveis guardam as contagens. O ensaio
-- roda antes do prazo, nunca fora de em_exclusao. Os arquivos do Storage e as
-- contas do Auth saem pela Edge Function, com as listas que esta função
-- devolve.
create or replace function calendario.buffet_apagar(p_owner uuid, p_ensaio boolean default true)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_ensaio         boolean := coalesce(p_ensaio, true);
  v_sit            calendario.buffet_situacao%rowtype;
  v_ja_apagado     boolean := false;
  v_empresas       uuid[] := '{}';
  v_contas         uuid[] := '{}';
  v_compartilhadas uuid[] := '{}';
  v_liberar        uuid[] := '{}';
  v_sem_regra      text[];
  v_n              bigint;
  v_contagens      jsonb := '{}'::jsonb;
  v_storage        jsonb;
  -- P1 + P2: as 62 tabelas do public com empresa_id (conferidas em 07/10/2026).
  v_publicas constant text[] := array[
    'public.whatsapp_registro', 'public.whatsapp_mensagem_segredo', 'public.whatsapp_leitura',
    'public.whatsapp_envio', 'public.whatsapp_mensagem', 'public.whatsapp_conversa',
    'public.whatsapp_numero', 'public.crm_compromisso_remarcacao', 'public.crm_compromisso',
    'public.crm_degustacao', 'public.lead_equipe', 'public.crm_equipe', 'public.fin_recebimento',
    'public.fin_parcela', 'public.fin_receita', 'public.fin_custo_mes', 'public.fin_custo_fixo',
    'public.fin_item_custo', 'public.fin_categoria_custo', 'public.fin_config',
    'public.fato_romaneio_item', 'public.fato_romaneio', 'public.fato_evento_staff',
    'public.fato_evento_checklist', 'public.fato_evento_cardapio', 'public.fato_dre_evento',
    'public.fato_nps', 'public.fato_lancamento_financeiro', 'public.fato_estoque_movimento',
    'public.fato_desperdicio', 'public.fato_compra_item', 'public.fato_compra', 'public.fato_evento',
    'public.contrato_parcela', 'public.fato_contrato', 'public.orcamento_item', 'public.fato_orcamento',
    'public.fato_indicacao', 'public.crm_interacao', 'public.crm_documento', 'public.cliente_contato',
    'public.lead_ficha', 'public.fato_lead_etapa', 'public.lead_evento', 'public.fato_lead',
    'public.fornecedor_insumo', 'public.receita_insumo', 'public.dim_per_capita', 'public.dim_receita',
    'public.dim_insumo', 'public.dim_material', 'public.dim_veiculo', 'public.dim_espaco',
    'public.dim_colaborador', 'public.dim_funcao_staff', 'public.dim_plano_contas',
    'public.dim_tipo_evento', 'public.dim_cliente', 'public.dim_fornecedor', 'public.crm_agenda_link',
    'public.unidade', 'public.usuario'];
  -- C1 + C2: as tabelas do calendario que esta função apaga.
  v_calendario constant text[] := array[
    'calendario.operacao_acoes', 'calendario.operacoes', 'calendario.actions', 'calendario.events',
    'calendario.ordem_propria', 'calendario.ordem_tabelas', 'calendario.suporte_ticket',
    'calendario.assistente_mensagem', 'calendario.assistente_conversa',
    'calendario.email_lote_destinatarios', 'calendario.email_envios', 'calendario.members',
    'calendario.cargos', 'calendario.user_access_groups', 'calendario.user_access_log',
    'calendario.user_roles', 'calendario.profiles'];
  -- Saem pela cascata ou pelo SET NULL de auth.users (guru_*) ou são desta
  -- migração.
  v_ignoradas constant text[] := array[
    'calendario.guru_base_manual', 'calendario.guru_compradores', 'calendario.guru_conta',
    'calendario.guru_direitos', 'calendario.guru_envio_email', 'calendario.guru_eventos',
    'calendario.guru_objeto', 'calendario.buffet_situacao', 'calendario.acesso_conta_log'];
begin
  -- 1. A linha travada; só em exclusão; nunca o admin; o prazo só fora do ensaio.
  perform pg_advisory_xact_lock(hashtextextended('buffet_situacao:' || coalesce(p_owner::text, ''), 0));
  select s.* into v_sit
    from calendario.buffet_situacao s
   where s.owner_id = p_owner
     for update;
  if not found or v_sit.situacao <> 'em_exclusao' then
    return jsonb_build_object('ok', false, 'codigo', 'nao_em_exclusao',
                              'mensagem', 'Este buffet não está marcado para exclusão.');
  end if;
  if calendario.has_role(p_owner, 'admin'::calendario.app_role) then
    return jsonb_build_object('ok', false, 'codigo', 'protegido_admin',
                              'mensagem', 'O buffet do administrador não pode ser bloqueado nem excluído.');
  end if;
  if not v_ensaio and v_sit.apagar_em > now() then
    return jsonb_build_object('ok', false, 'codigo', 'prazo_nao_venceu',
                              'mensagem', 'O prazo de 30 dias deste buffet ainda não venceu.');
  end if;

  if v_sit.apagado_em is not null then
    -- 2. Já apagado no banco: não apaga de novo. Devolve o que falta fora
    -- dele (arquivos e contas) para a Edge Function retomar.
    v_ja_apagado := true;
    v_contas := v_sit.contas_para_apagar;
    v_empresas := case when v_sit.empresa_id is null then '{}'::uuid[] else array[v_sit.empresa_id] end;
  else
    -- 3. As empresas do dono (pode não ter nenhuma: nunca abriu o CRM).
    select coalesce(array_agg(e.id order by e.id), '{}') into v_empresas
      from public.empresa e
     where e.dono_user_id = p_owner;
    if exists (select 1 from public.whatsapp_numero w where w.empresa_id = any(v_empresas)) then
      return jsonb_build_object('ok', false, 'codigo', 'tem_whatsapp',
                                'mensagem', 'Este buffet tem um número de WhatsApp. Apague o número antes de excluir o buffet.');
    end if;

    -- 4. A trava de esquema, antes de apagar qualquer coisa: tabela nova com
    -- empresa_id (ou com dono no calendario) sem regra aqui = nada é apagado.
    select coalesce(array_agg(d.t order by d.t), '{}') into v_sem_regra
      from (
        (select 'public.' || c.relname
           from pg_catalog.pg_class c
           join pg_catalog.pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public'
            and c.relkind in ('r', 'p')
            and not c.relispartition
            and exists (select 1 from pg_catalog.pg_attribute a
                         where a.attrelid = c.oid and a.attname = 'empresa_id'
                           and a.attnum > 0 and not a.attisdropped)
         except
         select unnest(v_publicas))
        union
        (select unnest(v_publicas)
         except
         select 'public.' || c.relname
           from pg_catalog.pg_class c
           join pg_catalog.pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public'
            and c.relkind in ('r', 'p')
            and not c.relispartition
            and exists (select 1 from pg_catalog.pg_attribute a
                         where a.attrelid = c.oid and a.attname = 'empresa_id'
                           and a.attnum > 0 and not a.attisdropped))
        union
        (select 'calendario.' || c.relname
           from pg_catalog.pg_class c
           join pg_catalog.pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'calendario'
            and c.relkind in ('r', 'p')
            and not c.relispartition
            and exists (select 1 from pg_catalog.pg_attribute a
                         where a.attrelid = c.oid
                           and a.attname in ('user_id', 'owner_id', 'member_user_id')
                           and a.attnum > 0 and not a.attisdropped)
         except
         select unnest(v_calendario || v_ignoradas))
      ) d(t);
    if cardinality(v_sem_regra) > 0 then
      return jsonb_build_object('ok', false, 'codigo', 'tabela_sem_regra',
                                'mensagem', 'Há tabela nova sem regra de exclusão. Nada foi apagado.',
                                'detalhe', to_jsonb(v_sem_regra));
    end if;

    -- 5. As contas: o dono e os logins de membro que não estão em outro buffet
    -- e não são admin. Os outros logins da equipe perdem só este vínculo.
    select coalesce(array_agg(x.u order by x.o, x.u), '{}') into v_contas
      from (select p_owner as u, 0 as o
            union
            select distinct m.member_user_id, 1
              from calendario.members m
             where m.owner_id = p_owner
               and m.member_user_id is not null
               and m.member_user_id <> p_owner
               and not exists (select 1 from calendario.members o
                                where o.member_user_id = m.member_user_id
                                  and o.owner_id <> p_owner)
               and not calendario.has_role(m.member_user_id, 'admin'::calendario.app_role)) x;
    select coalesce(array_agg(distinct m.member_user_id), '{}') into v_compartilhadas
      from calendario.members m
     where m.owner_id = p_owner
       and m.member_user_id is not null
       and not (m.member_user_id = any(v_contas));

    -- 6. Os DELETEs, na ordem conferida contra as chaves estrangeiras e os
    -- gatilhos. No ensaio o raise do fim desfaz tudo (só o bloco).
    begin
      -- P1: public, as folhas do WhatsApp, da agenda e do financeiro.
      delete from public.whatsapp_registro where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.whatsapp_registro', v_n);
      delete from public.whatsapp_mensagem_segredo where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.whatsapp_mensagem_segredo', v_n);
      delete from public.whatsapp_leitura where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.whatsapp_leitura', v_n);
      delete from public.whatsapp_envio where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.whatsapp_envio', v_n);
      delete from public.whatsapp_mensagem where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.whatsapp_mensagem', v_n);
      delete from public.whatsapp_conversa where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.whatsapp_conversa', v_n);
      delete from public.whatsapp_numero where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.whatsapp_numero', v_n);
      delete from public.crm_compromisso_remarcacao where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.crm_compromisso_remarcacao', v_n);
      delete from public.crm_compromisso where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.crm_compromisso', v_n);
      delete from public.crm_degustacao where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.crm_degustacao', v_n);
      delete from public.lead_equipe where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.lead_equipe', v_n);
      delete from public.crm_equipe where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.crm_equipe', v_n);
      delete from public.fin_recebimento where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.fin_recebimento', v_n);
      delete from public.fin_parcela where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.fin_parcela', v_n);
      delete from public.fin_receita where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.fin_receita', v_n);
      delete from public.fin_custo_mes where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.fin_custo_mes', v_n);
      delete from public.fin_custo_fixo where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.fin_custo_fixo', v_n);
      delete from public.fin_item_custo where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.fin_item_custo', v_n);
      delete from public.fin_categoria_custo where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.fin_categoria_custo', v_n);
      delete from public.fin_config where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.fin_config', v_n);

      -- C1: calendario, depois de crm_degustacao e fin_receita e antes de
      -- fato_lead e dim_cliente: nenhum SET NULL entre os schemas dispara
      -- gatilho de UPDATE em linha viva. Todas as contas que saem (não só o
      -- dono): a operação própria de um login de membro que sai também vai.
      delete from calendario.operacao_acoes where user_id = any(v_contas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('calendario.operacao_acoes', v_n);
      delete from calendario.operacoes where user_id = any(v_contas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('calendario.operacoes', v_n);

      -- P2: public, do evento e do negócio até a raiz.
      delete from public.fato_romaneio_item where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.fato_romaneio_item', v_n);
      delete from public.fato_romaneio where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.fato_romaneio', v_n);
      delete from public.fato_evento_staff where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.fato_evento_staff', v_n);
      delete from public.fato_evento_checklist where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.fato_evento_checklist', v_n);
      delete from public.fato_evento_cardapio where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.fato_evento_cardapio', v_n);
      delete from public.fato_dre_evento where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.fato_dre_evento', v_n);
      delete from public.fato_nps where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.fato_nps', v_n);
      delete from public.fato_lancamento_financeiro where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.fato_lancamento_financeiro', v_n);
      delete from public.fato_estoque_movimento where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.fato_estoque_movimento', v_n);
      delete from public.fato_desperdicio where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.fato_desperdicio', v_n);
      delete from public.fato_compra_item where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.fato_compra_item', v_n);
      delete from public.fato_compra where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.fato_compra', v_n);
      delete from public.fato_evento where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.fato_evento', v_n);
      delete from public.contrato_parcela where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.contrato_parcela', v_n);
      delete from public.fato_contrato where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.fato_contrato', v_n);
      delete from public.orcamento_item where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.orcamento_item', v_n);
      delete from public.fato_orcamento where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.fato_orcamento', v_n);
      delete from public.fato_indicacao where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.fato_indicacao', v_n);
      delete from public.crm_interacao where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.crm_interacao', v_n);
      delete from public.crm_documento where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.crm_documento', v_n);
      delete from public.cliente_contato where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.cliente_contato', v_n);
      delete from public.lead_ficha where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.lead_ficha', v_n);
      delete from public.fato_lead_etapa where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.fato_lead_etapa', v_n);
      delete from public.lead_evento where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.lead_evento', v_n);
      delete from public.fato_lead where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.fato_lead', v_n);
      delete from public.fornecedor_insumo where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.fornecedor_insumo', v_n);
      delete from public.receita_insumo where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.receita_insumo', v_n);
      delete from public.dim_per_capita where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.dim_per_capita', v_n);
      delete from public.dim_receita where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.dim_receita', v_n);
      delete from public.dim_insumo where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.dim_insumo', v_n);
      delete from public.dim_material where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.dim_material', v_n);
      delete from public.dim_veiculo where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.dim_veiculo', v_n);
      delete from public.dim_espaco where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.dim_espaco', v_n);
      delete from public.dim_colaborador where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.dim_colaborador', v_n);
      delete from public.dim_funcao_staff where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.dim_funcao_staff', v_n);
      delete from public.dim_plano_contas where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.dim_plano_contas', v_n);
      delete from public.dim_tipo_evento where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.dim_tipo_evento', v_n);
      delete from public.dim_cliente where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.dim_cliente', v_n);
      delete from public.dim_fornecedor where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.dim_fornecedor', v_n);
      delete from public.crm_agenda_link where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.crm_agenda_link', v_n);
      delete from public.unidade where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.unidade', v_n);
      delete from public.usuario where empresa_id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.usuario', v_n);
      delete from public.empresa where id = any(v_empresas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('public.empresa', v_n);

      -- C2: calendario, as contas que saem. events leva acao_colunas e
      -- ordem_propria pela cascata; user_access_groups grava "removido" no
      -- user_access_log, que por isso vem depois.
      delete from calendario.actions where user_id = any(v_contas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('calendario.actions', v_n);
      delete from calendario.events where user_id = any(v_contas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('calendario.events', v_n);
      delete from calendario.ordem_propria where user_id = any(v_contas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('calendario.ordem_propria', v_n);
      delete from calendario.ordem_tabelas where user_id = any(v_contas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('calendario.ordem_tabelas', v_n);
      delete from calendario.suporte_ticket where user_id = any(v_contas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('calendario.suporte_ticket', v_n);
      delete from calendario.assistente_mensagem where user_id = any(v_contas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('calendario.assistente_mensagem', v_n);
      delete from calendario.assistente_conversa where user_id = any(v_contas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('calendario.assistente_conversa', v_n);
      delete from calendario.email_lote_destinatarios where user_id = any(v_contas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('calendario.email_lote_destinatarios', v_n);
      delete from calendario.email_envios where user_id = any(v_contas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('calendario.email_envios', v_n);
      delete from calendario.members where owner_id = p_owner or member_user_id = any(v_contas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('calendario.members', v_n);
      delete from calendario.cargos where owner_id = p_owner;
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('calendario.cargos', v_n);
      delete from calendario.user_access_groups where user_id = any(v_contas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('calendario.user_access_groups', v_n);
      delete from calendario.user_access_log where user_id = any(v_contas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('calendario.user_access_log', v_n);
      delete from calendario.user_roles where user_id = any(v_contas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('calendario.user_roles', v_n);
      delete from calendario.profiles where user_id = any(v_contas);
      get diagnostics v_n = row_count;
      v_contagens := v_contagens || jsonb_build_object('calendario.profiles', v_n);

      -- Os logins compartilhados que ficam livres depois (no ensaio, como se
      -- tivesse apagado: é só informativo).
      select coalesce(array_agg(u.id order by u.id), '{}') into v_liberar
        from unnest(v_compartilhadas) as u(id)
       where calendario.conta_bloqueada(u.id) is null;

      if v_ensaio then
        raise exception 'ensaio_buffet_apagar';
      end if;
    exception when raise_exception then
      if sqlerrm <> 'ensaio_buffet_apagar' then
        raise;
      end if;
    end;

    -- 7. De verdade: a linha guarda o que falta fora do banco.
    if not v_ensaio then
      update calendario.buffet_situacao s
         set apagado_em = now(),
             empresa_id = v_empresas[1],
             contas_para_apagar = v_contas
       where s.owner_id = p_owner;
    end if;
  end if;

  -- 8. O que a Edge Function apaga fora do banco.
  v_storage := coalesce((select jsonb_agg(jsonb_build_object('bucket', 'avatars', 'prefixo', c.u::text || '/')
                                          order by c.o)
                           from unnest(v_contas) with ordinality as c(u, o)), '[]'::jsonb)
            || coalesce((select jsonb_agg(jsonb_build_object('bucket', b.bucket, 'prefixo', e.id::text || '/')
                                          order by e.o, b.o)
                           from unnest(v_empresas) with ordinality as e(id, o)
                          cross join (values (1, 'crm-documentos'), (2, 'whatsapp-midia')) as b(o, bucket)),
                         '[]'::jsonb);

  return jsonb_build_object(
    'ok', true,
    'ensaio', v_ensaio,
    'ja_apagado', v_ja_apagado,
    'owner_id', p_owner,
    'empresa_ids', to_jsonb(v_empresas),
    'contas_auth', to_jsonb(v_contas),
    'contas_compartilhadas', to_jsonb(v_compartilhadas),
    'contas_para_liberar', to_jsonb(v_liberar),
    'storage', v_storage,
    'contagens', v_contagens);
end;
$$;

comment on function calendario.buffet_apagar(uuid, boolean) is
  'Servidor (apagar-buffets-vencidos, 20261007180000). Apaga o buffet em exclusão das folhas para a raiz (ensaio por padrão, desfeito no fim) e devolve as contas do Auth e os prefixos do Storage que a Edge Function apaga.';

revoke all on function calendario.buffet_apagar(uuid, boolean) from public, anon, authenticated;
grant execute on function calendario.buffet_apagar(uuid, boolean) to service_role;

-- Os buffets que o agendador apaga nesta rodada: os que já começaram (para
-- retomar) e os que venceram o prazo.
create or replace function calendario.buffet_exclusoes_pendentes()
returns table(owner_id uuid, apagar_em timestamptz, apagado_em timestamptz)
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $$
  select s.owner_id, s.apagar_em, s.apagado_em
    from calendario.buffet_situacao s
   where s.situacao = 'em_exclusao'
     and (s.apagado_em is not null or s.apagar_em <= now())
   order by coalesce(s.apagado_em, s.apagar_em)
   limit 20;
$$;

comment on function calendario.buffet_exclusoes_pendentes() is
  'Servidor (apagar-buffets-vencidos, 20261007180000). Até 20 buffets em exclusão já começados ou com o prazo vencido.';

revoke all on function calendario.buffet_exclusoes_pendentes() from public, anon, authenticated;
grant execute on function calendario.buffet_exclusoes_pendentes() to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 10. O FECHAMENTO E A PORTA DO AGENDADOR
-- ═══════════════════════════════════════════════════════════════════════════
-- Depois que a Edge Function apagou os arquivos e as contas: grava o
-- histórico e tira o buffet da lista.
create or replace function calendario.buffet_exclusao_concluida(p_owner uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_sit   calendario.buffet_situacao%rowtype;
  v_nome  text;
  v_email text;
begin
  perform pg_advisory_xact_lock(hashtextextended('buffet_situacao:' || coalesce(p_owner::text, ''), 0));
  select s.* into v_sit
    from calendario.buffet_situacao s
   where s.owner_id = p_owner
     for update;
  if not found
     or v_sit.situacao <> 'em_exclusao'
     or v_sit.apagado_em is null
     or exists (select 1 from calendario.profiles p where p.user_id = p_owner) then
    return jsonb_build_object('ok', false, 'codigo', 'nao_apagado',
                              'mensagem', 'Os dados deste buffet ainda não foram apagados.');
  end if;

  select a.nome, a.email into v_nome, v_email
    from calendario.acesso_conta_log a
   where a.owner_id = p_owner
     and a.acao = 'buffet_exclusao_marcada'
   order by a.feito_em desc, a.id desc
   limit 1;

  insert into calendario.acesso_conta_log (feito_por, owner_id, acao, nome, email, detalhe)
  values (null, p_owner, 'buffet_apagado', v_nome, v_email,
          jsonb_build_object('contas', cardinality(v_sit.contas_para_apagar),
                             'empresa_id', v_sit.empresa_id));

  delete from calendario.buffet_situacao s where s.owner_id = p_owner;

  return jsonb_build_object('ok', true);
end;
$$;

comment on function calendario.buffet_exclusao_concluida(uuid) is
  'Servidor (apagar-buffets-vencidos, 20261007180000). Fecha a exclusão: grava buffet_apagado no histórico e apaga a linha de buffet_situacao.';

revoke all on function calendario.buffet_exclusao_concluida(uuid) from public, anon, authenticated;
grant execute on function calendario.buffet_exclusao_concluida(uuid) to service_role;

-- Cópia de guru_ofertas_segredo_confere lendo o segredo buffet_exclusao_secret
-- do Vault (bloco B de supabase/agendador/apagar-buffets-vencidos.sql).
create or replace function calendario.buffet_exclusao_segredo_confere(p_segredo text)
returns text
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_esperado text;
begin
  select s.decrypted_secret into v_esperado
    from vault.decrypted_secrets s
   where s.name = 'buffet_exclusao_secret'
   limit 1;
  if coalesce(v_esperado, '') = '' then
    return 'sem_segredo';
  end if;
  if coalesce(p_segredo, '') <> ''
     and sha256(convert_to(p_segredo, 'UTF8')) = sha256(convert_to(v_esperado, 'UTF8')) then
    return 'ok';
  end if;
  return 'diferente';
end;
$$;

comment on function calendario.buffet_exclusao_segredo_confere(text) is
  'Servidor (apagar-buffets-vencidos, 20261007180000). Confere o cabeçalho x-exclusao-secret do agendador contra o Vault (buffet_exclusao_secret): ok, diferente ou sem_segredo.';

revoke all on function calendario.buffet_exclusao_segredo_confere(text) from public, anon, authenticated;
grant execute on function calendario.buffet_exclusao_segredo_confere(text) to service_role;

-- Validação antes de enviar e lista de bloqueio: menos e-mail voltando.
--
-- PEDIDO DO DONO (15/09/2026): "Temos que evitar ao máximo que e-mails retornem,
-- então sempre valide o e-mail antes de enviar para o Resend. E faça uma
-- verificação para cada caso". O Resend grátis manda 100 por dia e pode pausar a
-- conta com devolução acima de 4%: com 100 envios, 4 devoluções no mesmo dia.
--
-- ONDE MORA CADA PARTE
--   . formato, domínio reservado e erro de digitação: lógica pura, igual na tela
--     e nas Edge Functions (validarEndereco, em src/lib/email-envio.ts e
--     supabase/functions/_shared/email.ts);
--   . domínio no DNS: supabase/functions/_shared/dns-email.ts;
--   . o que precisa do banco: ESTE ARQUIVO.
--
-- O QUE ESTE ARQUIVO CRIA OU MUDA
--   1. calendario.email_bloqueios                    lista de bloqueio (com histórico)
--   2. calendario.email_envios                       situações 'bloqueado' e 'devolvido',
--                                                    motivo_codigo, entregue_em, devolvido_em
--   3. calendario.email_eventos_provedor             eventos do webhook do Resend (dedupe)
--   4. calendario.email_trava_aviaozinho             a janela de 10 minutos do aviãozinho
--   5. calendario.funcionalidades_com_tela()         interna: as chaves que abrem tela
--      calendario.email_acesso_da_conta(uuid)        servidor: a conta tem acesso? (gancho)
--      calendario.email_conta_tem_acesso(uuid)       interna: o mesmo, em booleano
--   6. calendario.email_mensagem_do_retorno(text)    interna: a frase da devolução
--      gatilho email_envios_guarda_retorno            aplica evento que chegou antes da linha
--   7. calendario.email_registrar_evento_provedor(...) servidor: o webhook do Resend
--   8. calendario.email_bloqueio_ativo(text)         interna: o bloqueio ativo de um endereço
--   9. calendario.email_travar_aviaozinho(text, uuid) servidor: trava atômica de 10 min
--      calendario.email_destravar_aviaozinho(text)    servidor: solta quando nada saiu
--  10. calendario.guru_previa_acesso_interna(text)   servidor: a prévia, com os motivos
--      calendario.guru_previa_acesso(text)           tela (admin): a mesma, com a trava de admin
--  11. calendario.email_liberar_endereco(text)       tela (admin): tira da lista
--      calendario.email_bloquear_endereco(text, text) tela (admin): põe na lista à mão
--      calendario.email_listar_bloqueios(...)        tela (admin): a lista
--  12. calendario.email_listar_envios(...) e email_ver_envio(uuid): as colunas novas
--
-- ORDEM: depois de 20260914180000_aviaozinho_acesso_por_compras (usa
-- guru_resumo_por_compras, guru_acessos_por_compras e guru_user_por_email) e de
-- 20260914190000_emails_pelo_sistema (mexe em email_envios e troca as duas RPCs
-- da auditoria). As duas já estão aplicadas no banco (versões 20260915114501 e
-- 20260915114555). O número deste arquivo é menor que o delas porque elas foram
-- aplicadas com a hora da aplicação; o que vale é esta dependência.
--
-- NADA AQUI MANDA E-MAIL, CRIA CONTA OU MEXE NO AUTH.

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. A LISTA DE BLOQUEIO
-- ═══════════════════════════════════════════════════════════════════════════
-- Endereço que voltou (devolução definitiva), que marcou a mensagem como spam,
-- que o Resend já suprimia, ou que um admin bloqueou à mão. Enquanto a linha
-- estiver ATIVA (liberado_em nulo), nenhum caminho de envio manda nada para ele.
--
-- HISTÓRICO EM VEZ DE APAGAR. Liberar grava liberado_em e liberado_por, e a
-- linha fica. Assim a tela mostra quem liberou e quando, e se o endereço voltar
-- de novo depois de liberado nasce outra linha ativa (o índice único é só das
-- ativas). Apagar faria o segundo retorno parecer o primeiro.
--
-- `email` é o endereço normalizado (minúsculo, sem espaço nas pontas), igual a
-- `email_envios.para`. `ocorrencias` conta quantas vezes o provedor contou o
-- mesmo problema enquanto a linha estava ativa.
--
-- `motivo`:
--   devolucao   devolução definitiva (bounce Permanent)
--   reclamacao  a pessoa marcou como spam
--   supressao   o Resend não tentou porque o endereço já estava na supressão dele
--   manual      um admin bloqueou pela tela
-- `origem`: resend (webhook) ou admin (tela).
--
-- Sem chave estrangeira para auth.users em criado_por e liberado_por, pelo mesmo
-- motivo de email_envios: apagar a conta de um admin não apaga a história.
create table if not exists calendario.email_bloqueios (
  id            uuid primary key default gen_random_uuid(),
  email         text not null,
  motivo        text not null,
  detalhe       text,
  origem        text not null,
  provedor_id   text,
  evento_id     text,
  ocorrencias   integer not null default 1,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  criado_por    uuid,
  liberado_em   timestamptz,
  liberado_por  uuid,
  constraint email_bloqueios_motivo_valido check (motivo in ('devolucao', 'reclamacao', 'supressao', 'manual')),
  constraint email_bloqueios_origem_valida check (origem in ('resend', 'admin')),
  constraint email_bloqueios_email_normalizado check (email = lower(btrim(email)) and strpos(email, '@') > 1)
);

comment on table calendario.email_bloqueios is
  'Endereços que não recebem e-mail do sistema (voltaram, spam, supressão do provedor ou bloqueio manual). Liberar grava liberado_em; a linha fica como histórico.';

create unique index if not exists email_bloqueios_ativo_unico
  on calendario.email_bloqueios (email) where liberado_em is null;
create index if not exists email_bloqueios_criado_em_idx
  on calendario.email_bloqueios (criado_em desc, id desc);

alter table calendario.email_bloqueios enable row level security;

-- Só admin lê. Ninguém grava pela API: o webhook usa a service_role e a tela
-- passa pelas RPCs da seção 11, que conferem o admin primeiro.
drop policy if exists email_bloqueios_admin_le on calendario.email_bloqueios;
create policy email_bloqueios_admin_le on calendario.email_bloqueios
  for select
  to authenticated
  using ((select calendario.has_role((select auth.uid()), 'admin'::calendario.app_role)));

revoke all on calendario.email_bloqueios from public, anon, authenticated;
grant select on calendario.email_bloqueios to authenticated;
grant select, insert, update on calendario.email_bloqueios to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. A AUDITORIA GANHA 'bloqueado' E 'devolvido'
-- ═══════════════════════════════════════════════════════════════════════════
-- `situacao` (a lista também mora em src/lib/email-envio.ts, SituacaoDeEnvio):
--   enviado    o provedor aceitou
--   falhou     não saiu, `erro` diz por quê
--   ignorado   aviso do Auth sem modelo
--   bloqueado  o sistema recusou ANTES do provedor (nada saiu, nenhuma cota gasta)
--   devolvido  o provedor aceitou e depois contou que voltou, que virou spam ou
--              que suprimiu (webhook resend-webhook)
--
-- O MOTIVO. A frase simples fica em `erro`, que a subaba Enviados já mostra: um
-- bloqueio é, para quem lê, "por que não saiu", a mesma pergunta de uma falha.
-- O código estável fica em `motivo_codigo` (os valores de MotivoDeBloqueio em
-- src/lib/email-envio.ts), para filtrar e contar sem depender do texto. Sem
-- CHECK de lista no código, só no formato: um motivo novo não pode exigir
-- migração para a auditoria continuar gravando.
--
-- `entregue_em` vem do evento email.delivered e `devolvido_em` do retorno.
alter table calendario.email_envios
  add column if not exists motivo_codigo text,
  add column if not exists entregue_em   timestamptz,
  add column if not exists devolvido_em  timestamptz;

alter table calendario.email_envios drop constraint if exists email_envios_situacao_valida;
alter table calendario.email_envios
  add constraint email_envios_situacao_valida check (situacao in ('enviado', 'falhou', 'ignorado', 'bloqueado', 'devolvido'));

alter table calendario.email_envios drop constraint if exists email_envios_motivo_codigo_formato;
alter table calendario.email_envios
  add constraint email_envios_motivo_codigo_formato check (motivo_codigo is null or motivo_codigo ~ '^[a-z_]{1,40}$');

-- O webhook acha a linha pelo id do provedor.
create index if not exists email_envios_provedor_id_idx
  on calendario.email_envios (provedor_id) where provedor_id is not null;

comment on column calendario.email_envios.motivo_codigo is
  'Código estável do bloqueio ou da devolução (MotivoDeBloqueio em src/lib/email-envio.ts). A frase fica em erro.';

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. OS EVENTOS DO PROVEDOR
-- ═══════════════════════════════════════════════════════════════════════════
-- Um por evento do webhook do Resend, pelo svix-id (`evento_id`, único): a
-- entrega é "pelo menos uma vez" e o segundo aviso do mesmo evento não faz nada.
--
-- Guardar o evento resolve também a ORDEM: o gancho do Auth grava a linha de
-- email_envios depois de responder (waitUntil), e o aviso de devolução pode
-- chegar antes dela existir. O gatilho da seção 6 aplica o evento guardado
-- quando a linha aparece.
--
-- `efeito` é o que o evento quer dizer para o sistema:
--   devolucao, reclamacao, supressao   entram na lista e marcam 'devolvido'
--   devolucao_temporaria               só registra (caixa cheia hoje recebe amanhã)
--   entregue                           grava entregue_em
--   falhou, atrasado                   só registra
-- `para` guarda os destinatários do evento, para diagnóstico. Nunca o assunto.
-- Cresce com um evento de entrega por e-mail enviado (até 3.000 por mês no
-- plano grátis); se pesar, apagar os de mais de 90 dias não muda nada da tela.
create table if not exists calendario.email_eventos_provedor (
  id          uuid primary key default gen_random_uuid(),
  evento_id   text not null,
  tipo        text not null,
  efeito      text not null,
  provedor_id text,
  para        text[] not null default '{}',
  ocorrido_em timestamptz not null default now(),
  recebido_em timestamptz not null default now(),
  detalhe     text,
  constraint email_eventos_provedor_evento_unico unique (evento_id),
  constraint email_eventos_provedor_efeito_valido check (efeito in (
    'devolucao', 'reclamacao', 'supressao', 'devolucao_temporaria', 'entregue', 'falhou', 'atrasado'))
);

create index if not exists email_eventos_provedor_provedor_id_idx
  on calendario.email_eventos_provedor (provedor_id) where provedor_id is not null;

alter table calendario.email_eventos_provedor enable row level security;
revoke all on calendario.email_eventos_provedor from public, anon, authenticated;
grant select, insert on calendario.email_eventos_provedor to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. A TRAVA DE 10 MINUTOS DO AVIÃOZINHO
-- ═══════════════════════════════════════════════════════════════════════════
-- Uma linha por endereço, com a hora do último envio liberado. Conferir "saiu
-- nos últimos 10 minutos?" com SELECT e depois enviar deixa passar dois cliques
-- ao mesmo tempo; a trava é um INSERT com ON CONFLICT (seção 9), que o banco
-- serializa pela chave primária. Tamanho: um por cliente que já recebeu.
create table if not exists calendario.email_trava_aviaozinho (
  email         text primary key,
  travado_em    timestamptz not null default now(),
  disparado_por uuid,
  constraint email_trava_aviaozinho_email_normalizado check (email = lower(btrim(email)) and strpos(email, '@') > 1)
);

alter table calendario.email_trava_aviaozinho enable row level security;
revoke all on calendario.email_trava_aviaozinho from public, anon, authenticated;
grant select, insert, update, delete on calendario.email_trava_aviaozinho to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. A CONTA TEM ACESSO?
-- ═══════════════════════════════════════════════════════════════════════════
-- As chaves de funcionalidade que ABREM TELA: as de FUNCIONALIDADES com rota
-- (src/lib/permissoes.ts). 'assistente' não tem rota: um grupo só com ela não
-- mostra nada. Conferido por teste contra o arquivo da tela.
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

-- A MESMA regra do App (meu_acesso, minhas_funcionalidades, rotaInicial), mas
-- para uma conta qualquer: o gancho roda com a service_role, sem auth.uid(), e
-- por isso não dá para chamar meu_acesso() nem meu_dono_id().
--   . admin (user_roles 'admin'): tem acesso;
--   . senão, algum vínculo VIGENTE (data_fim nula ou futura), próprio ou do dono
--     da equipe quando é membro, com um grupo que tenha ao menos uma chave com
--     tela. Só o grupo "Nenhum" não conta: o App manda essa pessoa para
--     /sem-acesso.
-- NÃO copia meu_status_de_acesso(), que dá tem_acesso para qualquer vínculo
-- vigente, inclusive o "Nenhum".
--
-- Devolve { tem_conta, tem_acesso, motivo, membro_de_equipe, venceu_em }.
-- `motivo`: sem_conta, admin, grupo, acesso_vencido (teve grupo com tela e
-- venceu) ou sem_acesso.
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

create or replace function calendario.email_conta_tem_acesso(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $$
  select coalesce((calendario.email_acesso_da_conta(p_user_id) ->> 'tem_acesso')::boolean, false);
$$;

revoke all on function calendario.email_conta_tem_acesso(uuid) from public, anon, authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 6. O RETORNO DO PROVEDOR NA LINHA DA AUDITORIA
-- ═══════════════════════════════════════════════════════════════════════════
-- A frase de cada retorno. É a mesma de MENSAGEM_DO_MOTIVO em
-- src/lib/email-envio.ts (conferido por teste).
create or replace function calendario.email_mensagem_do_retorno(p_efeito text)
returns text
language sql
immutable
set search_path to 'calendario', 'public'
as $$
  select case p_efeito
    when 'devolucao'  then 'A mensagem voltou: o endereço não existe ou não aceita mensagens (devolução definitiva). O endereço entrou na lista de bloqueio.'
    when 'reclamacao' then 'A pessoa marcou a mensagem como spam. O endereço entrou na lista de bloqueio.'
    when 'supressao'  then 'O Resend não entregou porque o endereço já estava na lista de supressão dele. O endereço entrou na lista de bloqueio.'
  end;
$$;

revoke all on function calendario.email_mensagem_do_retorno(text) from public, anon, authenticated, service_role;

-- O gatilho faz duas coisas:
--   a) NA RETENTATIVA DO GANCHO. O gancho grava por upsert em (evento_id, para);
--      se o Auth repetir o pedido depois de o Resend já ter contado que voltou,
--      o upsert escreveria 'enviado' por cima de 'devolvido'. O retorno do
--      provedor é mais novo que qualquer tentativa: fica. As datas de entrega e
--      de devolução nunca voltam a nulo;
--   b) EVENTO QUE CHEGOU ANTES DA LINHA. Quando a linha ganha um provedor_id
--      (inserida ou atualizada), o que já estiver guardado para ele em
--      email_eventos_provedor é aplicado na hora. Se o evento veio sem
--      destinatário (`to` vazio), a função do webhook não tinha endereço para
--      pôr na lista de bloqueio; o endereço só aparece agora, com a linha, e
--      entra na lista aqui. Sem isto a linha ficava "devolvido" e o endereço
--      seguia recebendo (conferido no ensaio de 15/09/2026). Quando o evento
--      trouxe o endereço ele já entrou na lista, e se um admin liberou depois
--      não volta por este caminho.
create or replace function calendario.email_envios_guarda_retorno()
returns trigger
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_efeito   text;
  v_quando   timestamptz;
  v_evento   text;
  v_para     text := lower(btrim(coalesce(new.para, '')));
  v_entregue timestamptz;
begin
  if tg_op = 'UPDATE' then
    if old.situacao = 'devolvido' and new.situacao is distinct from 'devolvido' then
      new.situacao      := old.situacao;
      new.motivo_codigo := old.motivo_codigo;
      new.erro          := old.erro;
    end if;
    new.devolvido_em := coalesce(new.devolvido_em, old.devolvido_em);
    new.entregue_em  := coalesce(new.entregue_em, old.entregue_em);
  end if;

  if new.provedor_id is not null
     and (tg_op = 'INSERT' or new.provedor_id is distinct from old.provedor_id) then
    select ev.efeito, ev.ocorrido_em, ev.evento_id
      into v_efeito, v_quando, v_evento
      from calendario.email_eventos_provedor ev
     where ev.provedor_id = new.provedor_id
       and ev.efeito in ('devolucao', 'reclamacao', 'supressao')
     order by ev.ocorrido_em
     limit 1;
    if v_efeito is not null then
      new.situacao      := 'devolvido';
      new.motivo_codigo := v_efeito;
      new.erro          := calendario.email_mensagem_do_retorno(v_efeito);
      new.devolvido_em  := coalesce(new.devolvido_em, v_quando);

      if strpos(v_para, '@') > 1
         and not exists (
           select 1
             from calendario.email_eventos_provedor ev
            where ev.provedor_id = new.provedor_id
              and ev.efeito in ('devolucao', 'reclamacao', 'supressao')
              and v_para = any (ev.para)
         ) then
        insert into calendario.email_bloqueios (email, motivo, origem, provedor_id, evento_id)
        values (v_para, v_efeito, 'resend', new.provedor_id, v_evento)
        on conflict (email) where liberado_em is null do nothing;
      end if;
    end if;

    select min(ev.ocorrido_em)
      into v_entregue
      from calendario.email_eventos_provedor ev
     where ev.provedor_id = new.provedor_id
       and ev.efeito = 'entregue';
    new.entregue_em := coalesce(new.entregue_em, v_entregue);
  end if;

  return new;
end;
$$;

revoke all on function calendario.email_envios_guarda_retorno() from public, anon, authenticated, service_role;

drop trigger if exists email_envios_guarda_retorno on calendario.email_envios;
create trigger email_envios_guarda_retorno
  before insert or update on calendario.email_envios
  for each row execute function calendario.email_envios_guarda_retorno();

-- ═══════════════════════════════════════════════════════════════════════════
-- 7. O WEBHOOK DO RESEND
-- ═══════════════════════════════════════════════════════════════════════════
-- Tudo de um evento numa transação: registra (ou reconhece a repetição pelo
-- svix-id), põe na lista de bloqueio e marca a linha da auditoria.
--
-- Só `p_devolucao_tipo = 'Permanent'` é devolução definitiva. As páginas do
-- Resend escrevem o tipo temporário de dois jeitos (Temporary e Transient), e o
-- Undetermined não diz o motivo: nenhum deles bloqueia.
--
-- Os endereços bloqueados são os do evento (`to`) mais o `para` das linhas da
-- auditoria com o mesmo provedor_id, para o caso de o evento vir sem `to`.
-- Os dois passam pela mesma normalização da lista (minúsculo, sem espaço nas
-- pontas) e o `to` no formato "Nome <endereco>" vira só o endereço. Sem isso
-- uma linha antiga com maiúscula derrubava o evento inteiro no CHECK da lista,
-- a função respondia 500 e o Resend repetia o mesmo aviso sem fim; e o nome
-- entrava na lista junto com o endereço, que nunca casava com nada (os dois
-- casos conferidos no ensaio de 15/09/2026).
--
-- Devolve { registrado, motivo?, efeito, bloqueados, envios_marcados }.
-- `motivo` 'duplicado' (já recebido) ou 'tipo_ignorado'.
--
-- Execute só para service_role, com a segunda tranca de auth.uid() (sessão de
-- usuário tem uid; servidor não tem), como guru_liberar_por_compras.
create or replace function calendario.email_registrar_evento_provedor(
  p_evento_id      text,
  p_tipo           text,
  p_provedor_id    text        default null,
  p_para           text[]      default null,
  p_ocorrido_em    timestamptz default null,
  p_devolucao_tipo text        default null,
  p_detalhe        text        default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_evento     text        := nullif(btrim(coalesce(p_evento_id, '')), '');
  v_provedor   text        := nullif(btrim(coalesce(p_provedor_id, '')), '');
  v_quando     timestamptz := coalesce(p_ocorrido_em, now());
  v_detalhe    text        := left(nullif(btrim(coalesce(p_detalhe, '')), ''), 500);
  v_para       text[];
  v_efeito     text;
  v_id         uuid;
  v_emails     text[];
  v_bloqueados integer := 0;
  v_marcados   integer := 0;
begin
  if auth.uid() is not null then
    raise exception 'Só o servidor registra eventos do provedor' using errcode = '42501';
  end if;
  if v_evento is null then
    raise exception 'Evento sem id' using errcode = '22023';
  end if;

  v_efeito := case p_tipo
    when 'email.bounced'          then case when p_devolucao_tipo = 'Permanent' then 'devolucao'
                                            else 'devolucao_temporaria' end
    when 'email.complained'       then 'reclamacao'
    when 'email.suppressed'       then 'supressao'
    when 'email.delivered'        then 'entregue'
    when 'email.failed'           then 'falhou'
    when 'email.delivery_delayed' then 'atrasado'
  end;
  if v_efeito is null then
    return jsonb_build_object('registrado', false, 'motivo', 'tipo_ignorado');
  end if;

  select coalesce(array_agg(distinct s.e), '{}')
    into v_para
    from (
      select lower(btrim(coalesce(substring(x from '<([^<>]*)>'), x))) as e
        from unnest(coalesce(p_para, '{}')) x
    ) s
   where strpos(s.e, '@') > 1;

  insert into calendario.email_eventos_provedor (evento_id, tipo, efeito, provedor_id, para, ocorrido_em, detalhe)
  values (v_evento, p_tipo, v_efeito, v_provedor, v_para, v_quando, v_detalhe)
  on conflict (evento_id) do nothing
  returning id into v_id;

  if v_id is null then
    return jsonb_build_object('registrado', false, 'motivo', 'duplicado', 'efeito', v_efeito);
  end if;

  if v_efeito in ('devolucao', 'reclamacao', 'supressao') then
    select coalesce(array_agg(distinct e), '{}')
      into v_emails
      from (
        select unnest(v_para) as e
        union
        select lower(btrim(en.para)) from calendario.email_envios en
         where v_provedor is not null and en.provedor_id = v_provedor
      ) s
     where strpos(e, '@') > 1;

    insert into calendario.email_bloqueios as b (email, motivo, detalhe, origem, provedor_id, evento_id)
    select e, v_efeito, v_detalhe, 'resend', v_provedor, v_evento
      from unnest(v_emails) e
    on conflict (email) where liberado_em is null
    do update set ocorrencias   = b.ocorrencias + 1,
                  atualizado_em = now(),
                  detalhe       = coalesce(excluded.detalhe, b.detalhe);
    get diagnostics v_bloqueados = row_count;

    if v_provedor is not null then
      update calendario.email_envios en
         set situacao      = 'devolvido',
             motivo_codigo = v_efeito,
             erro          = calendario.email_mensagem_do_retorno(v_efeito),
             devolvido_em  = coalesce(en.devolvido_em, v_quando)
       where en.provedor_id = v_provedor;
      get diagnostics v_marcados = row_count;
    end if;
  elsif v_efeito = 'entregue' and v_provedor is not null then
    update calendario.email_envios en
       set entregue_em = coalesce(en.entregue_em, v_quando)
     where en.provedor_id = v_provedor;
    get diagnostics v_marcados = row_count;
  end if;

  return jsonb_build_object('registrado', true, 'efeito', v_efeito,
                            'bloqueados', v_bloqueados, 'envios_marcados', v_marcados);
end;
$$;

comment on function calendario.email_registrar_evento_provedor(text, text, text, text[], timestamptz, text, text) is
  'Servidor (resend-webhook). Registra um evento do Resend sem repetir, põe devolução definitiva, spam e supressão na lista de bloqueio e marca a auditoria.';

revoke all on function calendario.email_registrar_evento_provedor(text, text, text, text[], timestamptz, text, text)
  from public, anon, authenticated;
grant execute on function calendario.email_registrar_evento_provedor(text, text, text, text[], timestamptz, text, text)
  to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 8. O BLOQUEIO ATIVO DE UM ENDEREÇO
-- ═══════════════════════════════════════════════════════════════════════════
-- { id, motivo, detalhe, criado_em, atualizado_em, ocorrencias } ou null.
create or replace function calendario.email_bloqueio_ativo(p_email text)
returns jsonb
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $$
  select jsonb_build_object('id', b.id, 'motivo', b.motivo, 'detalhe', b.detalhe,
                            'criado_em', b.criado_em, 'atualizado_em', b.atualizado_em,
                            'ocorrencias', b.ocorrencias)
    from calendario.email_bloqueios b
   where b.email = lower(btrim(coalesce(p_email, '')))
     and b.liberado_em is null
   limit 1;
$$;

revoke all on function calendario.email_bloqueio_ativo(text) from public, anon, authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 9. A TRAVA DO AVIÃOZINHO
-- ═══════════════════════════════════════════════════════════════════════════
-- Pega a trava de 10 minutos do endereço, ou diz que ela está ocupada.
-- Devolve { travado, desde }. `travado` false = houve envio liberado há menos de
-- 10 minutos (ou outro clique pegou a trava agora).
--
-- Dois cliques ao mesmo tempo: o segundo INSERT espera o primeiro terminar e,
-- no ON CONFLICT, enxerga a linha nova, cuja hora não tem 10 minutos: não
-- atualiza, não devolve linha, e o segundo clique é recusado.
create or replace function calendario.email_travar_aviaozinho(p_email text, p_disparado_por uuid default null)
returns jsonb
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_desde timestamptz;
begin
  if auth.uid() is not null then
    raise exception 'Só o servidor trava o envio' using errcode = '42501';
  end if;
  if v_email = '' or strpos(v_email, '@') < 2 then
    raise exception 'E-mail inválido' using errcode = '22023';
  end if;

  insert into calendario.email_trava_aviaozinho as t (email, travado_em, disparado_por)
  values (v_email, now(), p_disparado_por)
  on conflict (email) do update
     set travado_em = excluded.travado_em, disparado_por = excluded.disparado_por
   where t.travado_em <= now() - interval '10 minutes'
  returning t.travado_em into v_desde;

  if v_desde is not null then
    return jsonb_build_object('travado', true, 'desde', v_desde);
  end if;

  select t.travado_em into v_desde from calendario.email_trava_aviaozinho t where t.email = v_email;
  return jsonb_build_object('travado', false, 'desde', v_desde);
end;
$$;

revoke all on function calendario.email_travar_aviaozinho(text, uuid) from public, anon, authenticated;
grant execute on function calendario.email_travar_aviaozinho(text, uuid) to service_role;

-- Solta a trava quando nada saiu (link não gerado, provedor recusou). Quando o
-- provedor não respondeu a tempo a Edge Function NÃO solta: pode ter saído.
create or replace function calendario.email_destravar_aviaozinho(p_email text)
returns boolean
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_n integer;
begin
  if auth.uid() is not null then
    raise exception 'Só o servidor solta a trava do envio' using errcode = '42501';
  end if;
  delete from calendario.email_trava_aviaozinho t where t.email = lower(btrim(coalesce(p_email, '')));
  get diagnostics v_n = row_count;
  return v_n > 0;
end;
$$;

revoke all on function calendario.email_destravar_aviaozinho(text) from public, anon, authenticated;
grant execute on function calendario.email_destravar_aviaozinho(text) to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 10. A PRÉVIA DO AVIÃOZINHO PASSA A TRAVAR
-- ═══════════════════════════════════════════════════════════════════════════
-- Até aqui a prévia só avisava. Agora ela diz se o envio está BLOQUEADO e por
-- quê, e a Edge Function enviar-email recusa pelos mesmos motivos: o que a
-- janela mostra é o que o servidor faz.
--
-- Separada em duas: a INTERNA faz a conta e só roda com a service_role (a Edge
-- Function não tem auth.uid(), e a trava de admin a recusaria); a da TELA
-- confere o admin e chama a interna.
--
-- Os campos de antes continuam iguais. Os novos:
--   bloqueado              true quando há pelo menos um motivo
--   motivos_bloqueio       lista de códigos, nesta ordem:
--     endereco_bloqueado   o endereço está na lista de bloqueio
--     membro_de_equipe     o acesso vem do dono da equipe
--     nao_e_comprador      nenhuma venda paga para este e-mail
--     compras_canceladas   há venda paga, mas todas foram reembolsadas,
--                          canceladas ou estão em contestação (lápide)
--     sem_grupo            as compras não dão nenhuma tela e a conta (se existe)
--                          também não tem acesso por outro caminho
--     sem_acesso_novo      a conta já tem senha e as compras não liberam
--                          nenhuma tela que ela ainda não tenha
--     envio_recente        o aviãozinho mandou para este endereço há menos de
--                          10 minutos
--   endereco_bloqueado     o bloqueio ativo (motivo, detalhe, criado_em) ou null
--   tem_acesso_hoje        a conta já abre alguma tela (email_acesso_da_conta)
--   funcionalidades_novas  chaves com tela que as compras dão e a conta ainda não tem
--   envio_recente_em       a hora do envio recente, ou null
-- Formato, DNS e digitação NÃO estão aqui: ficam na tela e na Edge Function.
--
-- "Sem grupo" olha a TELA, e não só a existência de grupo: um produto ligado ao
-- grupo "Nenhum" dá grupo mas não abre nada. Hoje (15/09/2026) nenhum dos 138
-- produtos está ativo com grupo, então todo envio sai com `sem_grupo` até os
-- produtos serem ligados a um grupo. É o comportamento pedido, e a frase da
-- tela (MENSAGEM_DO_MOTIVO.sem_grupo) diz o que fazer.
create or replace function calendario.guru_previa_acesso_interna(p_email text)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_email          text;
  v_user_id        uuid;
  v_sem_senha      boolean := false;
  v_membro         boolean := false;
  v_tem_acesso     boolean := false;
  v_admin          boolean := false;
  v_resumo         jsonb;
  v_pagas          integer;
  v_validas        integer;
  v_funcs_compras  text[];
  v_funcs_atuais   text[] := '{}';
  v_funcs_novas    text[];
  v_bloqueio       jsonb;
  v_recente        timestamptz;
  v_motivos        text[] := '{}';
begin
  v_email := lower(btrim(coalesce(p_email, '')));
  if v_email = '' or strpos(v_email, '@') = 0 then
    raise exception 'E-mail inválido' using errcode = '22023';
  end if;

  v_user_id := calendario.guru_user_por_email(v_email);

  if v_user_id is not null then
    select coalesce(u.raw_user_meta_data -> 'precisa_definir_senha' = 'true'::jsonb, false)
      into v_sem_senha
      from auth.users u
     where u.id = v_user_id;

    v_membro := exists (select 1 from calendario.members m where m.member_user_id = v_user_id);
    v_tem_acesso := calendario.email_conta_tem_acesso(v_user_id);
    v_admin := calendario.has_role(v_user_id, 'admin'::calendario.app_role);

    -- O que a conta já enxerga hoje. Admin enxerga tudo.
    if v_admin then
      v_funcs_atuais := calendario.funcionalidades_com_tela();
    else
      select coalesce(array_agg(distinct f), '{}')
        into v_funcs_atuais
        from calendario.user_access_groups uag
        join calendario.access_groups ag on ag.id = uag.group_id
        cross join lateral unnest(ag.features) f
       where uag.user_id = v_user_id
         and (uag.data_fim is null or uag.data_fim > now());
    end if;

    -- As embutidas (comEmbutidas, em src/lib/permissoes.ts): quem já tem o
    -- Calendário já tem as Próximas ações, e quem tem Operações já tem as ações
    -- das operações. Sem isto, uma compra que dá "Calendário" para quem já tem
    -- Calendário contava "Próximas ações" como tela nova e o aviãozinho mandava
    -- o aviso de acesso ampliado sem nada ampliado (conferido no ensaio de
    -- 15/09/2026). Só o que a conta JÁ TEM ganha as embutidas: a lista de
    -- novas continua mostrando só as chaves que os grupos das compras gravam.
    if 'eventos' = any (v_funcs_atuais) then
      v_funcs_atuais := array_append(v_funcs_atuais, 'proximas_acoes');
    end if;
    if 'operacoes' = any (v_funcs_atuais) then
      v_funcs_atuais := array_append(v_funcs_atuais, 'operacoes_acoes');
    end if;
  end if;

  v_resumo := calendario.guru_resumo_por_compras(v_email, v_user_id);

  select count(*)
    into v_pagas
    from calendario.guru_compradores c
    join calendario.guru_vendas v on v.comprador_id = c.comprador_id
   where c.email_norm = v_email
     and v.pagou;

  select count(*) into v_validas from calendario.guru_acessos_por_compras(v_email, v_user_id);

  select coalesce(array_agg(distinct f), '{}')
    into v_funcs_compras
    from calendario.access_groups ag
    cross join lateral unnest(ag.features) f
   where ag.id in (select (g ->> 'id')::uuid from jsonb_array_elements(v_resumo -> 'grupos') g)
     and f = any (calendario.funcionalidades_com_tela());

  select coalesce(array_agg(f order by f), '{}')
    into v_funcs_novas
    from unnest(v_funcs_compras) f
   where not (f = any (v_funcs_atuais));

  v_bloqueio := calendario.email_bloqueio_ativo(v_email);

  -- Maior entre a trava e a última linha "enviado" do aviãozinho. `greatest`
  -- ignora nulo.
  select greatest(
           (select t.travado_em from calendario.email_trava_aviaozinho t
             where t.email = v_email and t.travado_em > now() - interval '10 minutes'),
           (select max(e.criado_em) from calendario.email_envios e
             where e.para = v_email and e.origem = 'aviaozinho'
               and e.situacao in ('enviado', 'devolvido')
               and e.criado_em > now() - interval '10 minutes'))
    into v_recente;

  if v_bloqueio is not null then v_motivos := array_append(v_motivos, 'endereco_bloqueado'); end if;
  if v_membro then v_motivos := array_append(v_motivos, 'membro_de_equipe'); end if;
  if v_pagas = 0 then
    v_motivos := array_append(v_motivos, 'nao_e_comprador');
  elsif v_validas = 0 then
    v_motivos := array_append(v_motivos, 'compras_canceladas');
  elsif cardinality(v_funcs_compras) = 0 and not v_tem_acesso then
    v_motivos := array_append(v_motivos, 'sem_grupo');
  elsif v_user_id is not null and not v_sem_senha and not v_membro and cardinality(v_funcs_novas) = 0 then
    v_motivos := array_append(v_motivos, 'sem_acesso_novo');
  end if;
  if v_recente is not null then v_motivos := array_append(v_motivos, 'envio_recente'); end if;

  return jsonb_build_object(
    'email',                 v_email,
    'tem_conta',             v_user_id is not null,
    'tem_senha',             v_user_id is not null and not v_sem_senha,
    'eh_membro_de_equipe',   v_membro,
    -- A mesma decisão da Edge Function no modo automatico.
    'modelo',                case when v_user_id is null or v_sem_senha then 'convite' else 'ampliado' end,
    'bloqueado',             cardinality(v_motivos) > 0,
    'motivos_bloqueio',      to_jsonb(v_motivos),
    'endereco_bloqueado',    v_bloqueio,
    'tem_acesso_hoje',       v_tem_acesso,
    'funcionalidades_novas', to_jsonb(v_funcs_novas),
    'envio_recente_em',      v_recente
  ) || v_resumo;
end;
$$;

comment on function calendario.guru_previa_acesso_interna(text) is
  'Servidor (enviar-email). A prévia do aviãozinho com os motivos de bloqueio. A tela usa guru_previa_acesso, que confere o admin e chama esta.';

revoke all on function calendario.guru_previa_acesso_interna(text) from public, anon, authenticated;
grant execute on function calendario.guru_previa_acesso_interna(text) to service_role;

-- A da tela: mesma assinatura e mesmos grants de 20260914180000, trava de admin
-- como PRIMEIRA instrução.
create or replace function calendario.guru_previa_acesso(p_email text)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $$
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas administradores podem ver a prévia de acesso'
      using errcode = '42501';
  end if;
  return calendario.guru_previa_acesso_interna(p_email);
end;
$$;

comment on function calendario.guru_previa_acesso(text) is
  'Tela (admin). Prévia do aviãozinho da lista de clientes: conta, senha, membro de equipe, grupos que as compras dão, modelo de e-mail e se o envio está bloqueado (motivos_bloqueio).';

revoke all on function calendario.guru_previa_acesso(text) from public, anon, service_role;
grant execute on function calendario.guru_previa_acesso(text) to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 11. A LISTA DE BLOQUEIO NA TELA (admin)
-- ═══════════════════════════════════════════════════════════════════════════
-- LIBERAR. Tira o endereço da lista (grava liberado_em e liberado_por na linha
-- ativa). Devolve { email, liberado, recado }.
--
-- ATENÇÃO, escrito no recado: o Resend guarda a PRÓPRIA lista de supressão
-- (vale para o time inteiro e não expira). Liberar aqui não tira de lá, e o
-- Resend continuaria pulando o envio. Quem libera precisa remover também na
-- página Suppressions do painel do Resend.
create or replace function calendario.email_liberar_endereco(p_email text)
returns jsonb
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_email   text;
  v_n       integer;
  v_motivos text[];
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas administradores podem liberar endereços' using errcode = '42501';
  end if;

  v_email := lower(btrim(coalesce(p_email, '')));
  if v_email = '' or strpos(v_email, '@') < 2 then
    raise exception 'E-mail inválido' using errcode = '22023';
  end if;

  with liberados as (
    update calendario.email_bloqueios b
       set liberado_em = now(), liberado_por = auth.uid(), atualizado_em = now()
     where b.email = v_email
       and b.liberado_em is null
    returning b.motivo
  )
  select count(*), coalesce(array_agg(l.motivo), '{}')
    into v_n, v_motivos
    from liberados l;

  return jsonb_build_object(
    'email',    v_email,
    'liberado', v_n > 0,
    'recado',   case
                  when v_n = 0 then 'Este endereço não estava na lista de bloqueio.'
                  when v_motivos && array['devolucao', 'reclamacao', 'supressao'] then
                    'Endereço liberado no sistema. O Resend também guarda este endereço na lista de supressão dele: para a mensagem sair de verdade, remova o endereço na página Suppressions do painel do Resend.'
                  else 'Endereço liberado.'
                end
  );
end;
$$;

revoke all on function calendario.email_liberar_endereco(text) from public, anon, service_role;
grant execute on function calendario.email_liberar_endereco(text) to authenticated;

-- BLOQUEAR À MÃO. Para o endereço que o admin sabe que não recebe (a pessoa
-- avisou, o domínio fechou). Devolve { email, bloqueado, ja_estava }.
create or replace function calendario.email_bloquear_endereco(p_email text, p_detalhe text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_email text;
  v_id    uuid;
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas administradores podem bloquear endereços' using errcode = '42501';
  end if;

  v_email := lower(btrim(coalesce(p_email, '')));
  if v_email = '' or strpos(v_email, '@') < 2 then
    raise exception 'E-mail inválido' using errcode = '22023';
  end if;

  insert into calendario.email_bloqueios (email, motivo, detalhe, origem, criado_por)
  values (v_email, 'manual', left(nullif(btrim(coalesce(p_detalhe, '')), ''), 500), 'admin', auth.uid())
  on conflict (email) where liberado_em is null do nothing
  returning id into v_id;

  return jsonb_build_object('email', v_email, 'bloqueado', true, 'ja_estava', v_id is null);
end;
$$;

revoke all on function calendario.email_bloquear_endereco(text, text) from public, anon, service_role;
grant execute on function calendario.email_bloquear_endereco(text, text) to authenticated;

-- A LISTA. Devolve { total, linhas }, mais novo primeiro.
--   p_mostrar  'ativos' (padrão), 'liberados' ou 'todos'
--   p_busca    pedaço do endereço, sem diferença de maiúscula (% e _ contam como texto)
--   p_limite   1 a 200, padrão 50;  p_offset a partir de 0
-- Cada linha: id, email, motivo, detalhe, origem, ocorrencias, criado_em,
-- atualizado_em, criado_por_nome, liberado_em, liberado_por_nome.
create or replace function calendario.email_listar_bloqueios(
  p_mostrar text    default 'ativos',
  p_busca   text    default null,
  p_limite  integer default 50,
  p_offset  integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_limite  integer := least(greatest(coalesce(p_limite, 50), 1), 200);
  v_offset  integer := greatest(coalesce(p_offset, 0), 0);
  v_mostrar text    := coalesce(nullif(btrim(coalesce(p_mostrar, '')), ''), 'ativos');
  v_busca   text    := nullif(btrim(coalesce(p_busca, '')), '');
  v_padrao  text;
  v_total   bigint;
  v_linhas  jsonb;
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas administradores podem ver a lista de bloqueio' using errcode = '42501';
  end if;
  if v_mostrar not in ('ativos', 'liberados', 'todos') then
    raise exception 'Filtro inválido' using errcode = '22023';
  end if;

  if v_busca is not null then
    v_padrao := '%' || replace(replace(replace(lower(v_busca), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with filtrados as (
    select b.*
      from calendario.email_bloqueios b
     where (v_mostrar = 'todos'
            or (v_mostrar = 'ativos' and b.liberado_em is null)
            or (v_mostrar = 'liberados' and b.liberado_em is not null))
       and (v_padrao is null or b.email like v_padrao escape '\')
  ),
  pagina as (
    select f.* from filtrados f order by f.criado_em desc, f.id desc limit v_limite offset v_offset
  )
  select (select count(*) from filtrados),
         coalesce((
           select jsonb_agg(
                    jsonb_build_object(
                      'id', p.id, 'email', p.email, 'motivo', p.motivo, 'detalhe', p.detalhe,
                      'origem', p.origem, 'ocorrencias', p.ocorrencias,
                      'criado_em', p.criado_em, 'atualizado_em', p.atualizado_em,
                      'criado_por_nome', coalesce(nullif(btrim(pc.name), ''), pc.email),
                      'liberado_em', p.liberado_em,
                      'liberado_por_nome', coalesce(nullif(btrim(pl.name), ''), pl.email))
                    order by p.criado_em desc, p.id desc)
             from pagina p
             left join lateral (select x.name, x.email from calendario.profiles x
                                 where x.user_id = p.criado_por limit 1) pc on true
             left join lateral (select x.name, x.email from calendario.profiles x
                                 where x.user_id = p.liberado_por limit 1) pl on true
         ), '[]'::jsonb)
    into v_total, v_linhas;

  return jsonb_build_object('total', v_total, 'linhas', v_linhas);
end;
$$;

revoke all on function calendario.email_listar_bloqueios(text, text, integer, integer) from public, anon, service_role;
grant execute on function calendario.email_listar_bloqueios(text, text, integer, integer) to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 12. A AUDITORIA NA TELA COM AS COLUNAS NOVAS
-- ═══════════════════════════════════════════════════════════════════════════
-- email_listar_envios: mesma assinatura e mesmos filtros de 20260914190000. O
-- p_situacao passa a aceitar 'bloqueado' e 'devolvido' sem mudar nada (é
-- comparação simples). Cada linha ganha motivo_codigo, entregue_em,
-- devolvido_em e endereco_bloqueado (o endereço está AGORA na lista).
create or replace function calendario.email_listar_envios(
  p_de       timestamptz default null,
  p_ate      timestamptz default null,
  p_origem   text        default null,
  p_situacao text        default null,
  p_busca    text        default null,
  p_limite   integer     default 50,
  p_offset   integer     default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_limite   integer := least(greatest(coalesce(p_limite, 50), 1), 200);
  v_offset   integer := greatest(coalesce(p_offset, 0), 0);
  v_origem   text    := nullif(btrim(coalesce(p_origem, '')), '');
  v_situacao text    := nullif(btrim(coalesce(p_situacao, '')), '');
  v_busca    text    := nullif(btrim(coalesce(p_busca, '')), '');
  v_padrao   text;
  v_total    bigint;
  v_linhas   jsonb;
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas administradores podem ver os e-mails enviados'
      using errcode = '42501';
  end if;

  if v_busca is not null then
    v_padrao := '%' || replace(replace(replace(lower(v_busca), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with filtrados as (
    select e.id, e.criado_em, e.para, e.para_nome, e.user_id, e.modelo, e.assunto,
           e.origem, e.tipo_auth, e.disparado_por, e.situacao, e.erro, e.provedor,
           e.provedor_id, e.link_tipo, (e.html is not null and e.html <> '') as tem_html,
           e.motivo_codigo, e.entregue_em, e.devolvido_em
      from calendario.email_envios e
     where (p_de is null or e.criado_em >= p_de)
       and (p_ate is null or e.criado_em < date_trunc('milliseconds', p_ate) + interval '1 millisecond')
       and (v_origem is null or e.origem = v_origem)
       and (v_situacao is null or e.situacao = v_situacao)
       and (v_padrao is null
            or lower(e.para) like v_padrao escape '\'
            or lower(coalesce(e.para_nome, '')) like v_padrao escape '\')
  ),
  pagina as (
    select f.*
      from filtrados f
     order by f.criado_em desc, f.id desc
     limit v_limite offset v_offset
  )
  select (select count(*) from filtrados),
         coalesce((
           select jsonb_agg(
                    to_jsonb(p) || jsonb_build_object(
                      'modelo_nome', m.nome,
                      'disparado_por_nome', coalesce(nullif(btrim(pr.name), ''), pr.email),
                      'endereco_bloqueado', exists (
                        select 1 from calendario.email_bloqueios b
                         where b.email = p.para and b.liberado_em is null)
                    )
                    order by p.criado_em desc, p.id desc)
             from pagina p
             left join calendario.email_modelos m on m.chave = p.modelo
             left join lateral (
               select x.name, x.email
                 from calendario.profiles x
                where x.user_id = p.disparado_por
                limit 1
             ) pr on true
         ), '[]'::jsonb)
    into v_total, v_linhas;

  return jsonb_build_object('total', v_total, 'linhas', v_linhas);
end;
$$;

revoke all on function calendario.email_listar_envios(timestamptz, timestamptz, text, text, text, integer, integer)
  from public, anon, service_role;
grant execute on function calendario.email_listar_envios(timestamptz, timestamptz, text, text, text, integer, integer)
  to authenticated;

-- email_ver_envio: as colunas novas já vêm pelo to_jsonb(e); ganha também
-- `endereco_bloqueado` (booleano) e `bloqueio` (o bloqueio ativo, ou null), para
-- o detalhe oferecer o Liberar.
create or replace function calendario.email_ver_envio(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_linha jsonb;
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas administradores podem ver os e-mails enviados'
      using errcode = '42501';
  end if;

  select to_jsonb(e) - 'evento_id' || jsonb_build_object(
           'tem_html', (e.html is not null and e.html <> ''),
           'modelo_nome', m.nome,
           'disparado_por_nome', coalesce(nullif(btrim(pr.name), ''), pr.email),
           'endereco_bloqueado', calendario.email_bloqueio_ativo(e.para) is not null,
           'bloqueio', calendario.email_bloqueio_ativo(e.para)
         )
    into v_linha
    from calendario.email_envios e
    left join calendario.email_modelos m on m.chave = e.modelo
    left join lateral (
      select x.name, x.email
        from calendario.profiles x
       where x.user_id = e.disparado_por
       limit 1
    ) pr on true
   where e.id = p_id;

  return v_linha;
end;
$$;

revoke all on function calendario.email_ver_envio(uuid) from public, anon, service_role;
grant execute on function calendario.email_ver_envio(uuid) to authenticated;

-- CONFERÊNCIA DEPOIS DE APLICAR (rodar à mão, nada aqui executa)
-- select pg_get_constraintdef(oid) from pg_constraint where conname = 'email_envios_situacao_valida';
--   os cinco valores
-- select c.relname, c.relrowsecurity from pg_class c
--  where c.oid in ('calendario.email_bloqueios'::regclass, 'calendario.email_eventos_provedor'::regclass,
--                  'calendario.email_trava_aviaozinho'::regclass);   -- as três true
-- select p.oid::regprocedure, p.prosecdef, p.proacl from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--  where n.nspname = 'calendario' and (p.proname like 'email_%' or p.proname like 'guru_previa%');
--   servidor (email_acesso_da_conta, email_registrar_evento_provedor, email_travar_aviaozinho,
--   email_destravar_aviaozinho, guru_previa_acesso_interna): execute só service_role;
--   tela (email_liberar_endereco, email_bloquear_endereco, email_listar_bloqueios,
--   email_listar_envios, email_ver_envio, guru_previa_acesso): só authenticated;
--   internas (email_conta_tem_acesso, email_bloqueio_ativo, email_mensagem_do_retorno,
--   email_envios_guarda_retorno): ninguém.
-- select calendario.guru_previa_acesso_interna('alguem@gmail.com');   -- como postgres, só leitura

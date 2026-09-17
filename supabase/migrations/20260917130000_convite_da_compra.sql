-- Convite da compra: a fila manda sozinha o e-mail de acesso de quem comprou.
--
-- DECISÃO DO DONO (17/09/2026): "a partir de agora, quem tem grupo de acesso e
-- comprar, quero que receba o e-mail" e "não quero liberar e-mail para os que
-- existem de forma automática agora". Até aqui o guru-processador criava a conta
-- de quem comprou e deixava o e-mail anotado em `guru_envio_email` (enviado_em
-- nulo), sem nada que mandasse. Agora a Edge Function email-fila manda essas
-- linhas, mas SÓ AS DAS COMPRAS NOVAS:
--   . o CORTE é `email_config.convites_desde`: nulo, o convite automático está
--     desligado; com data, vale para as compras feitas dali em diante
--     (email_compra_nova). Compra anterior, renovação de assinatura e venda que
--     já tinha chegado antes do corte não recebem nada automático: a linha fica
--     parada na tabela, fora da fila e fora da contagem;
--   . NÃO depende da trava do envio em massa (massa_liberada), que continua
--     valendo só para o envio para grupo;
--   . a mesma PAUSA e o mesmo disjuntor de devolução do envio para grupo;
--   . a mesma COTA do Resend, com uma diferença: o convite da compra é e-mail de
--     acesso, da mesma classe do "Esqueci minha senha", e pode usar a reserva
--     dos e-mails de senha. Só deixa uma sobra mínima (10 por dia, 100 no mês)
--     para quem precisa trocar a senha. O envio para grupo continua sem tocar
--     na reserva;
--   . as mesmas conferências antes do provedor (endereço, DNS, lista de
--     bloqueio, membro de equipe, acesso ao sistema), repetidas logo antes de
--     chamar o provedor.
--
-- O ESTADO DE CADA LINHA. Sem coluna nova de situação: `enviado_em` e `erro` já
-- são lidos pela lista de clientes (a bolinha verde) e pelo aviãozinho.
--   pendente   enviado_em nulo, erro nulo, reservado_em nulo
--   enviando   reservado_em preenchido (a fila pegou); chamou_provedor_em marca
--              que o pedido ao provedor começou e o convite pode ter saído
--   enviado    enviado_em preenchido
--   encerrado  erro preenchido: bloqueado, falhou ou incerto (motivo_codigo diz qual)
-- O aviãozinho (enviar-email) grava a linha já com enviado_em ou com erro: ela
-- nunca nasce pendente, então a fila nunca pega linha dele.
--
-- SÓ ENTRA NA FILA o tipo 'convite' ou 'ampliado'. O modelo que sai é escolhido
-- na hora, pelo estado da conta (sem senha: convite; com senha: ampliado), como
-- no envio para grupo.
--
-- A ESPERA DE 2 MINUTOS. O processador grava o convite da conta nova ANTES de
-- dar o grupo (guru_sincronizar_grupos). Pegar a linha no mesmo segundo poderia
-- ver a conta ainda sem acesso. Conta que continua sem acesso espera mais (a
-- Edge Function adia de 15 em 15 minutos) e só é barrada 24 horas depois da compra.
--
-- O QUE ESTE ARQUIVO CRIA OU MUDA
--   1. calendario.guru_envio_email            colunas da fila, CHECKs e índices
--      calendario.email_config                coluna convites_desde (nasce nula: desligado)
--      calendario.email_compra_nova()         nova, interna: a compra é depois do corte?
--   2. calendario.email_cota_usados()         conta também o convite que saiu sem auditoria
--      calendario.email_cota_disponivel()     desconta também os convites saindo
--      calendario.email_cota_compras()        nova, interna: a cota do convite
--   3. calendario.email_config_ler()          `pendentes` soma os convites; nova chave `convites_pendentes`
--   4. servidor (email-fila): email_compra_pegar, email_compra_conferir,
--      email_compra_marcar_chamada, email_compra_concluir, email_compra_destravar
--   5. calendario.email_fila_pegar()          não pega item de lote da conta que está
--                                             recebendo um convite em outra rodada
--
-- UMA CONTA POR VEZ. O agendador roda o convite de 5 em 5 minutos e a fila
-- inteira de hora em hora, e o admin pode clicar em "Processar agora": duas
-- rodadas podem andar juntas. Um link de senha novo invalida o anterior da mesma
-- pessoa, então nenhuma rodada pega convite nem item de lote de uma conta que já
-- tem algo saindo em outra. As duas funções de pegar prendem a linha de
-- email_config antes de escolher: uma espera a outra e enxerga as reservas dela.
--
-- ORDEM: depois de 20260915235000_email_para_grupo (email_config, as funções da
-- cota e email_config_ler) e de 20260915100000_emails_validacao
-- (email_bloqueio_ativo, email_acesso_da_conta).
--
-- NADA AQUI MANDA E-MAIL, CRIA CONTA OU MEXE NO AUTH. O convite automático nasce
-- DESLIGADO: ligar é um passo à parte, na publicação (ver o fim do arquivo).

-- Espera por trava com teto, como na 20260915235000: o ALTER em
-- guru_envio_email não pode ficar parado atrás de uma transação aberta do
-- processador. Passados 5 s a migração falha e pode ser rodada de novo.
set local lock_timeout = '5s';

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. A FILA DO CONVITE
-- ═══════════════════════════════════════════════════════════════════════════
--   tentativas          reservas, contando a atual
--   erros               só as tentativas que terminaram em erro interno: é ele
--                       que corta a linha em 'falhou' (a Edge Function conta)
--   proxima_em          a linha adiada só volta a ser pega a partir daqui
--   reservado_em        a fila pegou a linha (estado "enviando")
--   chamou_provedor_em  o pedido ao provedor começou
--   motivo_codigo       o código do último adiamento ou do encerramento
--   atualizado_em       a última mudança feita pela fila
alter table calendario.guru_envio_email
  add column if not exists tentativas         integer not null default 0,
  add column if not exists erros              integer not null default 0,
  add column if not exists proxima_em         timestamptz,
  add column if not exists reservado_em       timestamptz,
  add column if not exists chamou_provedor_em timestamptz,
  add column if not exists motivo_codigo      text,
  add column if not exists atualizado_em      timestamptz;

alter table calendario.guru_envio_email drop constraint if exists guru_envio_email_contadores_validos;
alter table calendario.guru_envio_email
  add constraint guru_envio_email_contadores_validos check (tentativas >= 0 and erros >= 0);

alter table calendario.guru_envio_email drop constraint if exists guru_envio_email_motivo_codigo_formato;
alter table calendario.guru_envio_email
  add constraint guru_envio_email_motivo_codigo_formato check (motivo_codigo is null or motivo_codigo ~ '^[a-z_]{1,40}$');

comment on column calendario.guru_envio_email.reservado_em is
  'A fila (email-fila) pegou o convite e está mandando. Nulo fora desse momento.';
comment on column calendario.guru_envio_email.chamou_provedor_em is
  'O pedido ao provedor começou: se a rodada cair daqui em diante, o convite vira incerto e não é reenviado.';
comment on column calendario.guru_envio_email.motivo_codigo is
  'O código do último adiamento ou do encerramento do convite pela fila.';

-- A fila procura as pendentes; o destravar, as presas. As duas listas são
-- pequenas perto da tabela.
create index if not exists guru_envio_email_pendentes_idx
  on calendario.guru_envio_email (criado_em)
  where enviado_em is null and erro is null and reservado_em is null;
create index if not exists guru_envio_email_enviando_idx
  on calendario.guru_envio_email (reservado_em)
  where reservado_em is not null;

-- O CORTE DO CONVITE AUTOMÁTICO. Nulo = desligado (a fila não pega nenhum
-- convite). Com data = vale para as compras feitas a partir dela. Nenhuma tela
-- muda: ligar e desligar é pelo SQL, na publicação.
alter table calendario.email_config
  add column if not exists convites_desde timestamptz;

comment on column calendario.email_config.convites_desde is
  'Convite automático da compra: nulo = desligado; com data = só as compras feitas a partir dela recebem o e-mail de acesso sozinhas.';

-- A COMPRA DO CONVITE É NOVA? Verdadeiro só quando tudo vale:
--   . o evento existe e chegou depois do corte;
--   . não é renovação: o ciclo, quando é número, é no máximo 1;
--   . a mesma venda (a mesma transação, ou a mesma assinatura) não tinha
--     nenhum evento antes do corte;
--   . a venda foi criada depois do corte, com 3 dias de folga para o boleto e o
--     Pix pagos depois do pedido. A data é a da base de análise (guru_vendas,
--     onde a importação do histórico também grava); sem ela, a do pedido no
--     corpo do evento; sem as duas, a chegada do evento.
-- Sem evento (a linha do aviãozinho, ou evento apagado) ou sem corte: falso.
create or replace function calendario.email_compra_nova(p_evento_id uuid, p_desde timestamptz)
returns boolean
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_ev    calendario.guru_eventos%rowtype;
  v_data  timestamptz;
  v_texto text;
begin
  if p_evento_id is null or p_desde is null then
    return false;
  end if;

  select e.* into v_ev from calendario.guru_eventos e where e.id = p_evento_id;
  if not found or v_ev.recebido_em < p_desde then
    return false;
  end if;

  if coalesce(v_ev.ciclo, '') ~ '^[0-9]{1,6}$' and v_ev.ciclo::integer > 1 then
    return false;
  end if;

  if exists (
    select 1
      from calendario.guru_eventos o
     where o.id <> v_ev.id
       and o.recebido_em < p_desde
       and (o.transacao_id = v_ev.transacao_id
            or (v_ev.assinatura_id is not null and o.assinatura_id = v_ev.assinatura_id))
  ) then
    return false;
  end if;

  select v.criada_em into v_data
    from calendario.guru_vendas v
   where v.transacao_id = v_ev.transacao_id
   limit 1;
  if v_data is null then
    v_texto := coalesce(nullif(btrim(v_ev.payload #>> '{dates,ordered_at}'), ''),
                        nullif(btrim(v_ev.payload #>> '{dates,created_at}'), ''));
    if v_texto ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' then
      begin
        v_data := v_texto::timestamptz;
      exception when others then
        v_data := null;
      end;
    end if;
  end if;

  return coalesce(v_data, v_ev.recebido_em) >= p_desde - interval '3 days';
end;
$$;

comment on function calendario.email_compra_nova(uuid, timestamptz) is
  'Interna. A compra do evento é depois do corte do convite automático: chegou depois, não é renovação, a venda não tinha evento antes e foi criada depois (3 dias de folga).';

revoke all on function calendario.email_compra_nova(uuid, timestamptz) from public, anon, authenticated;
grant execute on function calendario.email_compra_nova(uuid, timestamptz) to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. A COTA
-- ═══════════════════════════════════════════════════════════════════════════
-- QUANTOS E-MAILS O PROVEDOR JÁ CONTOU. A mesma conta da 20260915235000, mais o
-- convite da compra que saiu sem linha contada na auditoria (evento_id
-- 'compra:<id da linha>'): quando o provedor aceita e a gravação da auditoria
-- falha, o e-mail saiu e precisa pesar na cota. `tentativas > 0` separa a linha
-- que a fila mandou da linha do aviãozinho, que tem auditoria própria com outro
-- evento_id e seria contada duas vezes.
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
  ),
  compras_sem_auditoria as (
    select count(*) filter (where g.enviado_em > j.desde_24h
                              and (r.ultima is null or r.ultima <= j.desde_24h))::integer as n_24h,
           count(*) filter (where g.enviado_em >= j.desde_mes
                              and (r.ultima is null or r.ultima < j.desde_mes))::integer  as n_mes
      from calendario.guru_envio_email g
     cross join janela j
      left join lateral (
        select max(e.criado_em) as ultima
          from calendario.email_envios e
         where e.evento_id = 'compra:' || g.id::text
           and (e.situacao in ('enviado', 'devolvido') or e.provedor_id is not null)
      ) r on true
     where g.enviado_em is not null
       and g.tentativas > 0
       and g.enviado_em >= least(j.desde_24h, j.desde_mes)
  )
  -- O 'incerto' fica de fora de propósito, como na 20260915235000.
  select pa.n_24h + sa.n_24h + ca.n_24h, pa.n_mes + sa.n_mes + ca.n_mes
    from pela_auditoria pa
   cross join sem_auditoria sa
   cross join compras_sem_auditoria ca;
$$;

comment on function calendario.email_cota_usados() is
  'Interna. E-mails que o provedor já contou em 24 h e no mês: auditoria mais enviados da fila (grupos e convites das compras) sem linha contada na auditoria.';

revoke all on function calendario.email_cota_usados() from public, anon, authenticated;
grant execute on function calendario.email_cota_usados() to service_role;

-- QUANTO O ENVIO PARA GRUPO AINDA PODE MANDAR AGORA. A mesma conta da
-- 20260915235000, e `em_voo` passa a contar também os convites saindo.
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

  select (select count(*) from calendario.email_lote_destinatarios d where d.situacao = 'enviando')
       + (select count(*) from calendario.guru_envio_email g where g.reservado_em is not null)
    into v_em_voo;

  return greatest(0, least(v_cfg.cota_24h - v_cfg.reserva_transacional - v_24h - v_em_voo,
                           v_cfg.cota_mensal - v_cfg.reserva_mensal - v_mes - v_em_voo));
end;
$$;

comment on function calendario.email_cota_disponivel() is
  'Interna. Quantos e-mails o envio para grupo ainda pode mandar agora: cota de 24 h e do mês menos reservas, usados e itens saindo (grupos e convites).';

revoke all on function calendario.email_cota_disponivel() from public, anon, authenticated;
grant execute on function calendario.email_cota_disponivel() to service_role;

-- QUANTOS CONVITES DE COMPRA AINDA PODEM SAIR AGORA. A cota inteira menos usados
-- e itens saindo, deixando uma sobra mínima para os e-mails de senha: a menor
-- entre a reserva e 10 por dia, e entre a reserva do mês e 100.
create or replace function calendario.email_cota_compras()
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

  select (select count(*) from calendario.email_lote_destinatarios d where d.situacao = 'enviando')
       + (select count(*) from calendario.guru_envio_email g where g.reservado_em is not null)
    into v_em_voo;

  return greatest(0, least(v_cfg.cota_24h - least(v_cfg.reserva_transacional, 10) - v_24h - v_em_voo,
                           v_cfg.cota_mensal - least(v_cfg.reserva_mensal, 100) - v_mes - v_em_voo));
end;
$$;

comment on function calendario.email_cota_compras() is
  'Interna. Quantos convites de compra ainda podem sair agora: cota de 24 h e do mês menos usados, itens saindo e uma sobra mínima para os e-mails de senha.';

revoke all on function calendario.email_cota_compras() from public, anon, authenticated;
grant execute on function calendario.email_cota_compras() to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. A CONFIGURAÇÃO NA TELA
-- ═══════════════════════════════════════════════════════════════════════════
-- A mesma de 20260915235000, com `pendentes` somando os convites de compra que
-- esperam a vez, a chave nova `convites_pendentes` só com eles (só compras
-- depois do corte: as anteriores nunca vão sair sozinhas) e `convites_desde`, o
-- corte (nulo = convite automático desligado).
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
  v_convites   integer;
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

  select count(*)::integer into v_convites
    from calendario.guru_envio_email g
   where g.enviado_em is null
     and g.erro is null
     and g.user_id is not null
     and g.tipo in ('convite', 'ampliado')
     and calendario.email_compra_nova(g.evento_id, v_cfg.convites_desde);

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
    'pendentes',            v_pendentes + v_convites,
    'convites_pendentes',   v_convites,
    'convites_desde',       v_cfg.convites_desde
  );
end;
$$;

revoke all on function calendario.email_config_ler() from public, anon, service_role;
grant execute on function calendario.email_config_ler() to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. FUNÇÕES DO SERVIDOR (Edge Function email-fila)
-- ═══════════════════════════════════════════════════════════════════════════
-- Execute só para service_role, com a segunda tranca de auth.uid() (sessão de
-- usuário tem uid; servidor não tem), como as email_fila_*.
--
-- ORDEM DAS TRAVAS: pegar prende a linha de email_config e depois os convites
-- (skip locked), como email_fila_pegar. As outras só prendem o próprio convite.

-- PEGAR CONVITES. Marca até N linhas pendentes como "enviando" e devolve cada
-- uma. N = o menor entre o pedido, 20 e email_cota_compras(). Só entram:
--   . tipo 'convite' ou 'ampliado', com conta (user_id);
--   . depois de `proxima_em`, ou 2 minutos depois da compra na primeira vez;
--   . com o convite automático ligado e a compra depois do corte
--     (email_compra_nova); a trava do envio em massa não entra aqui;
--   . de conta sem nada saindo em outra rodada (outro convite reservado ou
--     item de lote "enviando").
-- A fila pausada não entrega nada.
create or replace function calendario.email_compra_pegar(p_limite integer)
returns table (
  id          uuid,
  user_id     uuid,
  email       text,
  tipo        text,
  tentativas  integer,
  erros       integer,
  criado_em   timestamptz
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
    raise exception 'Só o servidor pega convites da fila.' using errcode = '42501';
  end if;

  select c.* into v_cfg from calendario.email_config c where c.id for update;
  if not found then
    return;
  end if;
  if v_cfg.pausado_ate is not null and v_cfg.pausado_ate > now() then
    return;
  end if;

  v_n := least(coalesce(p_limite, 0), 20, calendario.email_cota_compras());
  if v_n <= 0 then
    return;
  end if;

  return query
  with pegos as (
    select g.id as item_id
      from calendario.guru_envio_email g
     where g.enviado_em is null
       and g.erro is null
       and g.reservado_em is null
       and g.user_id is not null
       and g.tipo in ('convite', 'ampliado')
       and coalesce(g.proxima_em, g.criado_em + interval '2 minutes') <= now()
       and v_cfg.convites_desde is not null
       and calendario.email_compra_nova(g.evento_id, v_cfg.convites_desde)
       and not exists (select 1 from calendario.guru_envio_email r
                        where r.user_id = g.user_id and r.reservado_em is not null)
       and not exists (select 1 from calendario.email_lote_destinatarios d
                        where d.user_id = g.user_id and d.situacao = 'enviando')
     order by g.criado_em, g.id
     limit v_n
       for update of g skip locked
  ),
  marcados as (
    update calendario.guru_envio_email g
       set reservado_em       = now(),
           chamou_provedor_em = null,
           motivo_codigo      = null,
           tentativas         = g.tentativas + 1,
           atualizado_em      = now()
      from pegos pg
     where g.id = pg.item_id
    returning g.id as item_id, g.user_id as item_user, lower(btrim(g.email)) as item_email,
              g.tipo as item_tipo, g.tentativas as item_tentativas, g.erros as item_erros,
              g.criado_em as item_criado
  )
  select m.item_id, m.item_user, m.item_email, m.item_tipo, m.item_tentativas, m.item_erros, m.item_criado
    from marcados m
   order by m.item_criado, m.item_id;
end;
$$;

comment on function calendario.email_compra_pegar(integer) is
  'Servidor (email-fila). Reserva convites de compras novas (depois do corte) que já podem sair, dentro da cota e da pausa.';

revoke all on function calendario.email_compra_pegar(integer) from public, anon, authenticated;
grant execute on function calendario.email_compra_pegar(integer) to service_role;

-- CONFERIR UM CONVITE ANTES DE MANDAR. A foto de agora:
--   reservado          a linha ainda está "enviando" (ninguém concluiu nem devolveu)
--   ligado             o convite automático está ligado (convites_desde preenchido)
--   compra_nova        a compra é depois do corte (email_compra_nova)
--   email_atual        o endereço da conta hoje (null se a conta sumiu)
--   nome               o nome da conta ('' sem nome ou quando o nome é o próprio e-mail)
--   tem_senha          a conta já criou a senha (sem a marca precisa_definir_senha)
--   membro             a conta é membro de equipe de outro buffet
--   bloqueio           o bloqueio ativo do endereço (email_bloqueio_ativo) ou null
--   link_recente_em    último convite ou recuperação que saiu para o endereço nas
--                      últimas 24 h: um convite novo invalidaria aquele link
--   avisado_em         último e-mail de acesso (modelo convite ou ampliado) que
--                      saiu para o endereço depois desta compra, por outro caminho
--                      (aviãozinho, envio para grupo, outro convite): a pessoa já
--                      foi avisada
--   mesma_compra       outra linha desta conta, anterior a esta, de um evento da
--                      mesma venda (a mesma transação ou a mesma assinatura), está
--                      na fila, saiu ou foi encerrada por aviso já dado: a
--                      confirmação ou a renovação da venda não manda outro e-mail
--   acesso             email_acesso_da_conta da conta (tem_conta, tem_acesso,
--                      motivo) ou null quando a conta não tem e-mail
-- A Edge Function chama esta função de novo logo antes do provedor.
create or replace function calendario.email_compra_conferir(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_g         calendario.guru_envio_email%rowtype;
  v_endereco  text;
  v_desde     timestamptz;
  v_email     text;
  v_nome      text;
  v_tem_senha boolean;
  v_link      timestamptz;
  v_avisado   timestamptz;
  v_mesma     boolean;
begin
  if auth.uid() is not null then
    raise exception 'Só o servidor confere convites da fila.' using errcode = '42501';
  end if;

  select g.* into v_g from calendario.guru_envio_email g where g.id = p_id;
  if not found then
    raise exception 'Convite da fila não encontrado.' using errcode = 'P0002';
  end if;
  v_endereco := lower(btrim(v_g.email));

  select c.convites_desde into v_desde from calendario.email_config c where c.id;

  select nullif(lower(btrim(coalesce(au.email, ''))), ''),
         coalesce(nullif(btrim(pr.name), ''), nullif(btrim(au.raw_user_meta_data ->> 'nome'), ''), ''),
         not coalesce(au.raw_user_meta_data -> 'precisa_definir_senha' = 'true'::jsonb, false)
    into v_email, v_nome, v_tem_senha
    from auth.users au
    left join calendario.profiles pr on pr.user_id = au.id
   where au.id = v_g.user_id;
  -- O processador cria a conta com o e-mail no lugar do nome quando a compra
  -- vem sem nome: o e-mail não diria "Olá, fulano@...".
  if strpos(coalesce(v_nome, ''), '@') > 0 then
    v_nome := '';
  end if;

  if v_email is not null then
    select max(e.criado_em) into v_link
      from calendario.email_envios e
     where e.para = v_email
       and e.link_tipo in ('convite', 'recuperacao')
       and e.situacao in ('enviado', 'devolvido')
       and e.criado_em > now() - interval '24 hours';

    select max(e.criado_em) into v_avisado
      from calendario.email_envios e
     where e.para = v_email
       and e.modelo in ('convite', 'ampliado')
       and e.situacao in ('enviado', 'devolvido')
       and e.criado_em >= v_g.criado_em
       and e.evento_id is distinct from 'compra:' || v_g.id::text;
  end if;

  -- O processador anota um e-mail a cada evento que libera uma conta que já
  -- existe, e a mesma venda manda vários (aprovada e depois concluída, cada
  -- renovação). Só a primeira linha da venda conta.
  select exists (
    select 1
      from calendario.guru_eventos ev
      join calendario.guru_eventos eo
        on eo.transacao_id = ev.transacao_id
        or (ev.assinatura_id is not null and eo.assinatura_id = ev.assinatura_id)
      join calendario.guru_envio_email o on o.evento_id = eo.id
     where ev.id = v_g.evento_id
       and o.user_id = v_g.user_id
       and o.id <> v_g.id
       and o.tipo in ('convite', 'ampliado')
       and (o.erro is null or o.motivo_codigo in ('ja_avisado', 'mesma_compra'))
       and (o.criado_em, o.id) < (v_g.criado_em, v_g.id)
  ) into v_mesma;

  return jsonb_build_object(
    'reservado',         v_g.reservado_em is not null and v_g.enviado_em is null and v_g.erro is null,
    'ligado',            v_desde is not null,
    'compra_nova',       calendario.email_compra_nova(v_g.evento_id, v_desde),
    'email_atual',       v_email,
    'nome',              coalesce(v_nome, ''),
    'tem_senha',         coalesce(v_tem_senha, false),
    'membro',            exists (select 1 from calendario.members m where m.member_user_id = v_g.user_id),
    'bloqueio',          calendario.email_bloqueio_ativo(v_endereco),
    'link_recente_em',   v_link,
    'avisado_em',        v_avisado,
    'mesma_compra',      coalesce(v_mesma, false),
    'acesso',            case when v_email is null then null
                              else calendario.email_acesso_da_conta(v_g.user_id) end
  );
end;
$$;

comment on function calendario.email_compra_conferir(uuid) is
  'Servidor (email-fila). A foto de agora de um convite de compra: reserva, corte, conta, senha, equipe, bloqueio, link recente, aviso já dado, mesma compra e acesso ao sistema.';

revoke all on function calendario.email_compra_conferir(uuid) from public, anon, authenticated;
grant execute on function calendario.email_compra_conferir(uuid) to service_role;

-- MARCAR QUE O PEDIDO AO PROVEDOR COMEÇOU. Devolve true quando marcou: a linha
-- ainda estava "enviando". Com false a Edge Function não chama o provedor (outra
-- rodada ou o destravar já mexeram na linha).
create or replace function calendario.email_compra_marcar_chamada(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_mudou integer;
begin
  if auth.uid() is not null then
    raise exception 'Só o servidor marca convites da fila.' using errcode = '42501';
  end if;

  update calendario.guru_envio_email g
     set chamou_provedor_em = now(), atualizado_em = now()
   where g.id = p_id
     and g.reservado_em is not null
     and g.enviado_em is null
     and g.erro is null;
  get diagnostics v_mudou = row_count;
  return v_mudou > 0;
end;
$$;

revoke all on function calendario.email_compra_marcar_chamada(uuid) from public, anon, authenticated;
grant execute on function calendario.email_compra_marcar_chamada(uuid) to service_role;

-- CONCLUIR UM CONVITE. Só a partir de "enviando": linha que o destravar já
-- devolveu ou que outra rodada concluiu não muda (a chamada vira nada).
--   pendente   volta para a fila a partir de `p_proxima_em` (nulo = já)
--   enviado    grava enviado_em e o id do provedor
--   bloqueado, falhou, incerto
--              grava `erro` (a frase; sem ela, uma frase padrão), que encerra a linha
-- `p_motivo` 'erro_interno' soma 1 em `erros`. A reserva sempre sai.
create or replace function calendario.email_compra_concluir(
  p_id          uuid,
  p_situacao    text,
  p_motivo      text        default null,
  p_erro        text        default null,
  p_provedor_id text        default null,
  p_proxima_em  timestamptz default null
)
returns void
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_erro   text := left(nullif(btrim(coalesce(p_erro, '')), ''), 500);
begin
  if auth.uid() is not null then
    raise exception 'Só o servidor conclui convites da fila.' using errcode = '42501';
  end if;
  if p_situacao is null
     or p_situacao not in ('pendente', 'enviado', 'falhou', 'bloqueado', 'incerto') then
    raise exception 'Situação inválida para concluir o convite da fila.' using errcode = '22023';
  end if;
  if v_motivo is not null and v_motivo !~ '^[a-z_]{1,40}$' then
    raise exception 'Código de motivo inválido.' using errcode = '22023';
  end if;

  if p_situacao in ('falhou', 'bloqueado', 'incerto') and v_erro is null then
    v_erro := case p_situacao
                when 'bloqueado' then 'O sistema não mandou o convite.'
                when 'falhou'    then 'O provedor recusou o convite.'
                else 'O envio parou no meio: o convite pode ter saído e não será reenviado.'
              end;
  end if;

  update calendario.guru_envio_email g
     set enviado_em         = case when p_situacao = 'enviado' then now() else g.enviado_em end,
         provedor_id        = coalesce(nullif(btrim(coalesce(p_provedor_id, '')), ''), g.provedor_id),
         erro               = case when p_situacao in ('falhou', 'bloqueado', 'incerto') then v_erro end,
         motivo_codigo      = case when p_situacao = 'enviado' then null else v_motivo end,
         proxima_em         = case when p_situacao = 'pendente' then p_proxima_em else g.proxima_em end,
         reservado_em       = null,
         chamou_provedor_em = case when p_situacao = 'pendente' then null else g.chamou_provedor_em end,
         erros              = g.erros + case when v_motivo = 'erro_interno' then 1 else 0 end,
         atualizado_em      = now()
   where g.id = p_id
     and g.reservado_em is not null
     and g.enviado_em is null
     and g.erro is null;
end;
$$;

revoke all on function calendario.email_compra_concluir(uuid, text, text, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function calendario.email_compra_concluir(uuid, text, text, text, text, timestamptz)
  to service_role;

-- DESTRAVAR CONVITES PRESOS. Rodada que caiu deixa a linha "enviando". Mais
-- velha que N minutos (padrão 15, mínimo 1):
--   sem chamou_provedor_em  volta para pendente (nada saiu)
--   com chamou_provedor_em  encerra como incerto (pode ter saído; não reenvia sozinho)
-- Devolve { voltaram, incertos }.
create or replace function calendario.email_compra_destravar(p_minutos integer default 15)
returns jsonb
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_limite    timestamptz := now() - make_interval(mins => greatest(coalesce(p_minutos, 15), 1));
  v_voltaram  integer := 0;
  v_incertos  integer := 0;
begin
  if auth.uid() is not null then
    raise exception 'Só o servidor destrava convites da fila.' using errcode = '42501';
  end if;

  update calendario.guru_envio_email g
     set reservado_em = null, atualizado_em = now()
   where g.reservado_em < v_limite
     and g.enviado_em is null
     and g.erro is null
     and g.chamou_provedor_em is null;
  get diagnostics v_voltaram = row_count;

  update calendario.guru_envio_email g
     set reservado_em  = null,
         motivo_codigo = 'envio_interrompido',
         erro          = 'O envio parou depois de chamar o provedor: o convite pode ter saído. Confira em Enviados antes de mandar de novo.',
         atualizado_em = now()
   where g.reservado_em < v_limite
     and g.enviado_em is null
     and g.erro is null
     and g.chamou_provedor_em is not null;
  get diagnostics v_incertos = row_count;

  return jsonb_build_object('voltaram', v_voltaram, 'incertos', v_incertos);
end;
$$;

revoke all on function calendario.email_compra_destravar(integer) from public, anon, authenticated;
grant execute on function calendario.email_compra_destravar(integer) to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. A FILA DOS LOTES RESPEITA O CONVITE
-- ═══════════════════════════════════════════════════════════════════════════
-- A mesma email_fila_pegar da 20260915235000, com uma condição a mais: não pega
-- item de conta que tem convite de compra saindo em outra rodada (ver UMA CONTA
-- POR VEZ no cabeçalho). O resto, inclusive os grants, é igual.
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
       -- A conta não está recebendo um convite de compra em outra rodada
       -- (migração 20260917130000): um link novo invalidaria o dela.
       and not exists (select 1 from calendario.guru_envio_email r
                        where r.user_id = d.user_id and r.reservado_em is not null)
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

-- CONFERÊNCIA DEPOIS DE APLICAR (rodar à mão, nada aqui executa)
-- select column_name, data_type, is_nullable, column_default from information_schema.columns
--  where table_schema = 'calendario' and table_name = 'guru_envio_email' order by ordinal_position;
--   as sete colunas novas; tentativas e erros not null com default 0
-- select convites_desde from calendario.email_config;
--   nulo logo depois de aplicar: o convite automático nasce desligado
-- select p.oid::regprocedure, p.prosecdef, p.proacl from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--  where n.nspname = 'calendario' and (p.proname like 'email_compra%' or p.proname like 'email_cota%'
--        or p.proname = 'email_config_ler');
--   servidor (email_compra_*) e internas (email_cota_*, email_compra_nova): execute só service_role;
--   email_config_ler: só authenticated
--
-- LIGAR O CONVITE AUTOMÁTICO (na publicação, depois da email-fila publicada):
-- update calendario.email_config set convites_desde = now(), atualizado_em = now()
--  where id and convites_desde is null;
-- DESLIGAR (os convites novos ficam na tabela e não saem):
-- update calendario.email_config set convites_desde = null, atualizado_em = now() where id;

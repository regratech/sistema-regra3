-- ════════════════════════════════════════════════════════════════════════════
-- GURU — provisionamento automático de acesso a partir da venda (fase 1)
-- ════════════════════════════════════════════════════════════════════════════
-- Quem compra o produto no Digital Manager Guru entra no sistema sozinho, com
-- as telas que aquele produto libera. Parecer e desenho completos em
-- docs/GURU.md; aqui fica só o que o banco precisa saber.
--
--   guru-webhook  ─INSERT─▶  guru_eventos (a fila)
--                                  │
--   guru-processador ◀──lote───────┘   confere na API do Guru, resolve
--        │                             produto → grupo, cria ou migra a conta
--        ├──▶ guru_direitos     um por (usuário, produto, transação)
--        └──▶ guru_aplicar_grupo(user_id) ──▶ user_access_groups
--
-- Decisões que o esquema abaixo materializa:
--
-- 1. A FILA GUARDA O PAYLOAD ANTES DE INTERPRETAR. A documentação do Guru se
--    contradiz em vários pontos e ninguém viu ainda um POST real da conta da
--    Regra 3. O primeiro parser errado tem que custar um clique de
--    reprocessamento, não uma venda perdida.
--
-- 2. DIREITOS, NÃO GRUPO DIRETO. `user_access_groups` tem PRIMARY KEY em
--    user_id: um usuário, um grupo. Sem uma camada intermediária, quem comprou
--    o produto grande e depois compra um pequeno PERDE o acesso maior no
--    minuto em que paga. Cada compra vira um direito, e `guru_aplicar_grupo`
--    escolhe o de maior prioridade entre os direitos ativos E a base manual.
--
-- 3. A BASE MANUAL É CONGELADA (`guru_base_manual`). O que o admin deu à mão
--    antes da primeira compra é piso, não teto — compra nunca rebaixa ninguém,
--    e reembolso devolve para o que o admin tinha dado, não para zero.
--
-- 4. O CATÁLOGO DE STATUS É UMA TABELA (`guru_status`), não um CASE no código.
--    A lista abaixo é provisória: quando o Guru acrescentar ou renomear um
--    status, corrige-se uma linha em vez de fazer deploy. Status DESCONHECIDO
--    nunca libera — cai em revisão (regra no código do processador).
--
-- 5. PRODUTO NOVO NASCE DESLIGADO (`guru_produtos.ativo = false`,
--    `group_id = null`). O sistema aprende o id do produto sozinho na primeira
--    venda, mas não provisiona nada até o admin dizer o que aquele produto
--    libera. Mesma disciplina da tela de criar usuário, que já recusa cadastro
--    sem grupo.
--
-- 6. `is_default` SAI DE "Todos" E VAI PARA "Nenhum". `meu_grupo_id()` cai no
--    grupo padrão quando não acha vínculo, e o padrão de hoje tem as 10
--    funcionalidades. Numa fila, a conta nasce num passo e o grupo é aplicado
--    em outro: sem essa virada existe uma janela em que a conta nova enxerga
--    CRM e Financeiro. Medido em 03/09/2026: 23 donos, todos com vínculo —
--    a virada não muda nada para quem já usa (e a seção 0 aborta se mudou).
--
-- 7. NENHUMA DAS TABELAS NOVAS É LEGÍVEL PELO CLIENTE. `access_groups` é lida
--    por todo logado (policy `access_groups_leitura`), mas o de-para
--    produto → grupo é mapa comercial da Regra 3: fica só para admin.
-- ════════════════════════════════════════════════════════════════════════════


-- ─────────────────────────────────────────────────────────────── 0. Precondições
-- Três coisas foram MEDIDAS antes de escrever esta migration. Se alguma mudou
-- entre a medição e o deploy, é melhor abortar do que descobrir depois: as
-- correções da seção 8 mexem em tabela viva.
do $pre$
declare
  v_donos_sem_vinculo int;
  v_emails_duplicados int;
begin
  select count(*) into v_donos_sem_vinculo
    from auth.users u
   where not exists (select 1 from calendario.members m where m.member_user_id = u.id)
     and not exists (select 1 from calendario.user_roles r
                      where r.user_id = u.id and r.role = 'admin')
     and not exists (select 1 from calendario.user_access_groups g where g.user_id = u.id);

  if v_donos_sem_vinculo > 0 then
    raise exception
      'ABORTADO: % dono(s) sem vínculo em user_access_groups. Virar o is_default para "Nenhum" tiraria o acesso dessas contas. Classifique-as no /admin antes de rodar.',
      v_donos_sem_vinculo;
  end if;

  select count(*) into v_emails_duplicados
    from (select lower(btrim(email)) as e
            from calendario.profiles
           where coalesce(btrim(email), '') <> ''
           group by 1 having count(*) > 1) d;

  if v_emails_duplicados > 0 then
    raise exception
      'ABORTADO: % e-mail(s) repetidos em calendario.profiles. O índice único da seção 8 não passaria. Resolva as duplicatas antes.',
      v_emails_duplicados;
  end if;

  if not exists (select 1 from calendario.access_groups where slug = 'nenhum') then
    raise exception 'ABORTADO: o grupo de sistema "nenhum" não existe — ele é o destino de quem perde o direito.';
  end if;
end;
$pre$;


-- ─────────────────────────────────────── 1. Prioridade dos grupos de acesso
-- É o que ordena os direitos, e por isso vem ANTES das funções que a leem.
-- O valor inicial sai da quantidade de funcionalidades, boa aproximação de
-- "quanto este grupo abre"; o admin ajusta depois na tela.
--
-- A semente roda UMA vez. Um `update ... where prioridade = 0` reexecutado
-- sobrescreveria justamente os grupos que o admin tivesse zerado de propósito.
do $prio$
declare v_primeira_vez boolean;
begin
  v_primeira_vez := not exists (
    select 1 from information_schema.columns
     where table_schema = 'calendario'
       and table_name   = 'access_groups'
       and column_name  = 'prioridade');

  alter table calendario.access_groups
    add column if not exists prioridade smallint not null default 0;

  if v_primeira_vez then
    update calendario.access_groups set prioridade = cardinality(features) * 10;
  end if;
end;
$prio$;

comment on column calendario.access_groups.prioridade is
  'Quanto este grupo abre. Usada por guru_aplicar_grupo para escolher entre vários direitos: comprar um produto menor nunca rebaixa quem já tem o maior.';


-- ──────────────────────────────────────────── 2. Catálogo de status do Guru
-- `acao` é o que o processador faz quando aquele status chega:
--   liberar   concede o direito e provisiona
--   revogar   derruba o direito e recalcula o grupo
--   aguardar  registra e não faz nada (boleto/Pix esperando pagamento)
--   ignorar   registra e encerra (abandono, recusa)
--   revisar   abre pendência para humano (antifraude, disputa)
--
-- `rank` é a PRECEDÊNCIA para o estado por objeto (seção 4): evento com rank
-- menor nunca sobrescreve um estado de rank maior, e é isso que impede um
-- "aprovado" atrasado de passar por cima de um reembolso.
--
-- `terminal` marca o fim da vida daquela venda. Só as revogações entram:
-- `rejected`/`failed` NÃO são terminais de propósito, porque uma nova tentativa
-- de pagamento da mesma transação ainda pode aprovar.
create table if not exists calendario.guru_status (
  status      text primary key,
  rank        smallint not null default 0,
  acao        text     not null check (acao in ('liberar','revogar','aguardar','ignorar','revisar')),
  terminal    boolean  not null default false,
  escopo      text     not null default 'transaction' check (escopo in ('transaction','subscription','ambos')),
  descricao   text     not null default ''
);

insert into calendario.guru_status (status, rank, acao, terminal, escopo, descricao) values
  ('chargeback',      100, 'revogar',  true,  'ambos',        'Contestação no cartão — revoga e marca o contato'),
  ('refunded',         90, 'revogar',  true,  'ambos',        'Reembolso efetivado'),
  ('canceled',         80, 'revogar',  true,  'ambos',        'Cancelamento'),
  ('expired',          70, 'revogar',  true,  'ambos',        'Assinatura vencida'),
  ('completed',        50, 'liberar',  false, 'transaction',  'Venda concluída'),
  ('dispute',          45, 'revisar',  false, 'transaction',  'Reembolso SOLICITADO — não revoga, marca em risco'),
  ('blocked',          44, 'revisar',  false, 'transaction',  'Bloqueada pelo antifraude'),
  ('active',           42, 'liberar',  false, 'subscription', 'Assinatura ativa / renovada'),
  ('approved',         40, 'liberar',  false, 'transaction',  'Pagamento aprovado — o caminho feliz'),
  ('pastdue',          35, 'revisar',  false, 'subscription', 'Renovação falhou — entra em carência'),
  ('trial',            30, 'liberar',  false, 'subscription', 'Período de teste'),
  ('waiting_payment',  10, 'aguardar', false, 'transaction',  'Boleto/Pix emitido, esperando pagamento'),
  ('billet_printed',   10, 'aguardar', false, 'transaction',  'Boleto impresso'),
  ('pending',          10, 'aguardar', false, 'transaction',  'Pendente'),
  ('analysis',         10, 'aguardar', false, 'transaction',  'Em análise'),
  ('processing',       10, 'aguardar', false, 'transaction',  'Em processamento'),
  ('scheduled',        10, 'aguardar', false, 'transaction',  'Agendada'),
  ('started',           5, 'ignorar',  false, 'transaction',  'Checkout iniciado'),
  ('abandoned',         5, 'ignorar',  false, 'transaction',  'Carrinho abandonado'),
  ('rejected',          5, 'ignorar',  false, 'transaction',  'Pagamento recusado'),
  ('failed',            5, 'ignorar',  false, 'ambos',        'Falha no processamento'),
  ('transferred',       5, 'ignorar',  false, 'transaction',  'Transferida')
on conflict (status) do nothing;

comment on table calendario.guru_status is
  'Catálogo de status do Guru. LISTA PROVISÓRIA — conferir contra um POST real da conta (docs/GURU.md, pré-requisitos). Status ausente daqui nunca libera: o processador abre pendência.';


-- ──────────────────────────────────────── 2. De-para produto → grupo de acesso
create table if not exists calendario.guru_produtos (
  produto_id            text primary key,
  nome                  text not null default '',
  group_id              uuid references calendario.access_groups(id) on delete set null,
  prioridade            smallint not null default 0,
  ativo                 boolean  not null default false,
  exige_oferta_mapeada  boolean  not null default false,
  ao_reembolsar         text     not null default 'revogar'
                          check (ao_reembolsar in ('revogar','manter','revisar')),
  senha_inicial         text     not null default 'convite'
                          check (senha_inicial in ('convite','telefone')),
  visto_em              timestamptz not null default now(),
  vendas                integer  not null default 0,
  criado_em             timestamptz not null default now(),
  atualizado_em         timestamptz not null default now()
);

comment on column calendario.guru_produtos.produto_id is
  'product.internal_id do Guru. NUNCA marketplace_id, que muda se a Regra 3 trocar de gateway.';
comment on column calendario.guru_produtos.ativo is
  'Nasce false: o sistema aprende o produto na primeira venda, mas não provisiona até o admin dizer o que ele libera.';
comment on column calendario.guru_produtos.senha_inicial is
  'convite (recomendado) ou telefone. O modo telefone é IGNORADO pelo processador quando o grupo tem crm ou financeiro — ver docs/GURU.md, decisão 5.';

create table if not exists calendario.guru_ofertas (
  oferta_id     text primary key,
  produto_id    text not null references calendario.guru_produtos(produto_id) on delete cascade,
  nome          text not null default '',
  group_id      uuid references calendario.access_groups(id) on delete set null,
  prioridade    smallint not null default 0,
  visto_em      timestamptz not null default now(),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index if not exists idx_guru_ofertas_produto on calendario.guru_ofertas(produto_id);


-- ─────────────────────────────────────────────────────────── 3. A fila de eventos
create table if not exists calendario.guru_eventos (
  id                       uuid primary key default gen_random_uuid(),

  -- Chave de idempotência DE NEGÓCIO: tipo + id do objeto + status + ciclo.
  -- O identificador que o Guru manda no cabeçalho de cada disparo é gerado a
  -- CADA envio — retentativa e reenvio manual pelo painel chegam com id novo,
  -- então ancorar a deduplicação nele produziria dois convites (e o segundo
  -- invalida o link do primeiro, que é justamente o que o cliente abriu).
  evento_chave             text not null unique,
  request_id               text,

  webhook_type             text not null default 'transaction',
  status_guru              text,

  transacao_id             text,
  assinatura_id            text,
  ciclo                    text,
  produto_id               text,
  produto_nome             text,
  oferta_id                text,

  contato_email            text,
  contato_email_norm       text generated always as (lower(btrim(contato_email))) stored,
  contato_nome             text,
  contato_telefone         text,   -- E.164 com "+", como em src/lib/telefone.ts
  contato_doc_hash         text,   -- sha256(doc + pepper). NUNCA o documento em claro

  carimbo_origem           timestamptz,  -- dates.* DO GURU, não a hora de chegada
  confirmado_em            timestamptz,
  garantia_ate             timestamptz,

  aceite_termos_url        text,
  aceite_privacidade_url   text,

  payload                  jsonb not null default '{}'::jsonb,  -- já podado
  origem_dados             text  not null default 'corpo'
                             check (origem_dados in ('corpo','api')),

  situacao                 text  not null default 'pendente'
                             check (situacao in ('pendente','processando','concluido',
                                                 'ignorado','erro','revisao','cancelado')),
  erro_tipo                text  check (erro_tipo is null or erro_tipo in ('transitorio','permanente')),
  erro                     text,
  tentativas               integer not null default 0,
  proxima_em               timestamptz,

  user_id                  uuid references auth.users(id) on delete set null,
  resolucao                text,
  resolvido_por            uuid references auth.users(id) on delete set null,
  resolvido_em             timestamptz,

  recebido_em              timestamptz not null default now(),
  processado_em            timestamptz,
  expurgar_em              timestamptz
);

-- O processador pega o lote por aqui.
create index if not exists idx_guru_eventos_fila
  on calendario.guru_eventos(situacao, coalesce(proxima_em, recebido_em))
  where situacao in ('pendente','erro');
-- A primeira pergunta do suporte é sempre o e-mail do cliente.
create index if not exists idx_guru_eventos_email on calendario.guru_eventos(contato_email_norm);
create index if not exists idx_guru_eventos_transacao on calendario.guru_eventos(transacao_id);
create index if not exists idx_guru_eventos_produto on calendario.guru_eventos(produto_id);

comment on column calendario.guru_eventos.origem_dados is
  'corpo = veio do POST; api = confirmado em GET /transactions/{id}. O processador exige api para provisionar, MENOS quando guru_config.conferir_na_api está desligado — e aí abre pendência. A degradação é escrita de propósito: token de API é pessoal e pode morrer, e nesse caso é melhor provisionar sob revisão do que parar as vendas de todo mundo.';


-- ───────────────────────────────────── 4. Estado por objeto (a "lápide")
-- Escrita por TODO evento, inclusive os que não encontram usuário — é isso que
-- faz o reembolso de uma venda que nunca virou direito deixar rastro em vez de
-- morrer em silêncio, e é o que barra o "aprovado" atrasado depois dele.
create table if not exists calendario.guru_objeto (
  tipo               text not null,
  objeto_id          text not null,
  status_guru        text,
  status_rank        smallint not null default 0,
  evento_em          timestamptz,
  terminal           boolean not null default false,
  produto_id         text,
  user_id            uuid references auth.users(id) on delete set null,
  contato_email_norm text,
  atualizado_em      timestamptz not null default now(),
  primary key (tipo, objeto_id)
);

-- Avança o estado do objeto SÓ para frente. Devolve true quando o evento é o
-- mais novo (e portanto manda), false quando é entrega atrasada.
--
-- Duas regras, e a segunda é mais forte que o relógio:
--   a) o par (carimbo do Guru, precedência do status) tem que ser maior;
--   b) `approved` NUNCA sobrescreve um objeto já terminal do mesmo id — no
--      Guru o reembolso de uma transação é sempre posterior à aprovação dela,
--      logo um approved depois de um refunded do MESMO id é, por definição,
--      entrega atrasada. Recompra legítima vem com id novo e passa normal.
create or replace function calendario.guru_avancar_objeto(
  p_tipo       text,
  p_objeto_id  text,
  p_status     text,
  p_evento_em  timestamptz,
  p_produto_id text default null,
  p_user_id    uuid default null,
  p_email_norm text default null
) returns boolean
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $fn$
declare
  v_status   text;
  v_rank     smallint;
  v_terminal boolean;
  v_avancou  boolean;
begin
  if p_objeto_id is null or btrim(p_objeto_id) = '' then return false; end if;

  -- O status normalizado, como em todo o resto da integração: o payload já
  -- chegou com espaço sobrando uma vez, e "Approved" não pode ser um status
  -- diferente de "approved".
  v_status := lower(btrim(coalesce(p_status, '')));

  select s.rank, s.terminal into v_rank, v_terminal
    from calendario.guru_status s where s.status = v_status;
  -- Status fora do catálogo: registra sem precedência e deixa a decisão para o
  -- processador, que abre pendência. Nunca libera por omissão.
  v_rank     := coalesce(v_rank, 0);
  v_terminal := coalesce(v_terminal, false);

  -- UM comando só, de propósito. Ler-e-depois-escrever não serve aqui: o
  -- `select ... for update` não tranca linha que ainda não existe, então dois
  -- eventos do mesmo objeto chegando juntos (a compra e o order bump, ou uma
  -- retentativa em cima do envio original) cairiam os dois no INSERT e o
  -- segundo morreria com unique_violation, derrubando o lote inteiro do
  -- processador. Com ON CONFLICT o segundo vira update e a regra decide.
  insert into calendario.guru_objeto as o
    (tipo, objeto_id, status_guru, status_rank, evento_em, terminal,
     produto_id, user_id, contato_email_norm)
  values
    (p_tipo, p_objeto_id, v_status, v_rank, p_evento_em, v_terminal,
     p_produto_id, p_user_id, p_email_norm)
  on conflict (tipo, objeto_id) do update
     set status_guru        = excluded.status_guru,
         status_rank        = excluded.status_rank,
         evento_em          = coalesce(excluded.evento_em, o.evento_em),
         terminal           = excluded.terminal or o.terminal,
         produto_id         = coalesce(excluded.produto_id, o.produto_id),
         user_id            = coalesce(excluded.user_id, o.user_id),
         contato_email_norm = coalesce(excluded.contato_email_norm, o.contato_email_norm),
         atualizado_em      = now()
   -- (b) a lápide: nada que não seja revogação passa por cima de um objeto
   --     que já morreu. É o que barra o "aprovado" atrasado depois do
   --     reembolso — recompra legítima vem com id novo e passa normal.
   where not (o.terminal and not excluded.terminal)
   -- (a) só para frente. No empate de precedência, vence o carimbo mais novo —
   --     e evento SEM carimbo não vence carimbo existente, porque "sem data"
   --     não é sinônimo de "mais recente".
     and (excluded.status_rank > o.status_rank
          or (excluded.status_rank = o.status_rank
              and (o.evento_em is null
                   or (excluded.evento_em is not null
                       and excluded.evento_em > o.evento_em))))
  returning true into v_avancou;

  -- Sem linha devolvida = o WHERE do ON CONFLICT recusou: entrega atrasada.
  return coalesce(v_avancou, false);
end;
$fn$;


-- ──────────────────────────────────── 5. Direitos e a base manual congelada
create table if not exists calendario.guru_direitos (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  produto_id     text not null references calendario.guru_produtos(produto_id) on delete restrict,
  origem         text not null default 'guru',
  origem_id      text not null,            -- id da transação ou da assinatura
  status         text not null default 'ativo'
                   check (status in ('ativo','carencia','em_risco','revogado')),
  motivo         text,
  inicio         timestamptz not null default now(),
  fim            timestamptz,
  origem_status  text,
  verificado_em  timestamptz,
  auditar_ate    timestamptz,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  unique (user_id, produto_id, origem_id)
);

create index if not exists idx_guru_direitos_user on calendario.guru_direitos(user_id);
create index if not exists idx_guru_direitos_auditar
  on calendario.guru_direitos(auditar_ate)
  where status in ('ativo','carencia','em_risco');

comment on column calendario.guru_direitos.status is
  'em_risco = reembolso apenas SOLICITADO (dispute): continua dando acesso, mas é auditado todo dia — é a janela em que a venda ainda se reverte conversando.';

-- O que o admin deu à mão antes da primeira compra. Fotografado uma vez só.
create table if not exists calendario.guru_base_manual (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  group_id   uuid references calendario.access_groups(id) on delete set null,
  gravado_em timestamptz not null default now()
);

comment on table calendario.guru_base_manual is
  'Piso de acesso: o vínculo que existia antes de o Guru tocar nesta conta. Sem isso, uma aluna com acesso manual ao grupo completo que compra um produto de R$ 97 perderia CRM e Financeiro no minuto em que pagasse.';

-- Chamada UMA vez por usuário, antes do primeiro direito. Idempotente.
create or replace function calendario.guru_snapshot_base(p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $fn$
declare v_group uuid;
begin
  if p_user_id is null then return null; end if;

  select group_id into v_group
    from calendario.user_access_groups where user_id = p_user_id;

  insert into calendario.guru_base_manual (user_id, group_id)
  values (p_user_id, v_group)
  on conflict (user_id) do nothing;

  return (select group_id from calendario.guru_base_manual where user_id = p_user_id);
end;
$fn$;

-- O grupo efetivo: o de MAIOR prioridade entre os direitos ativos e a base
-- manual. Devolve o nome do grupo aplicado, ou o motivo de não ter aplicado.
create or replace function calendario.guru_aplicar_grupo(p_user_id uuid)
returns text
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $fn$
declare
  v_grupo uuid;
  v_nome  text;
begin
  if p_user_id is null then return 'sem_usuario'; end if;

  -- QUEM PODE CHAMAR. A função é SECURITY DEFINER e recebe um user_id
  -- arbitrário: sem esta trava, qualquer pessoa logada chamaria
  -- `rpc('guru_aplicar_grupo', { p_user_id: <uuid de outro buffet> })` e
  -- derrubaria o acesso do dono — hoje, com guru_direitos e guru_base_manual
  -- vazias, a função cai direto no ramo do grupo "nenhum". O grant para
  -- `authenticated` existe para a tela do admin; a decisão de QUEM é admin é
  -- daqui, não do grant.
  --
  -- auth.uid() é NULL quando quem chama é o processador (service_role), que
  -- precisa continuar passando.
  if auth.uid() is not null
     and not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'guru_aplicar_grupo: apenas admin';
  end if;

  -- Membro de equipe não tem grupo próprio: `meu_grupo_id()` resolve pelo
  -- dono (via meu_dono_id()). Gravar aqui não teria efeito NENHUM e daria a
  -- falsa sensação de acesso liberado — a pessoa pagaria, receberia o e-mail e
  -- continuaria vendo o que o dono dela libera. Vai para pendência no
  -- processador, com as duas saídas possíveis nomeadas.
  if exists (select 1 from calendario.members m where m.member_user_id = p_user_id) then
    return 'e_membro_de_equipe';
  end if;

  select ag.id, ag.name into v_grupo, v_nome
    from calendario.access_groups ag
   where ag.id in (
           select p.group_id
             from calendario.guru_direitos d
             join calendario.guru_produtos p on p.produto_id = d.produto_id
            where d.user_id = p_user_id
              and d.status in ('ativo','carencia','em_risco')
              and p.group_id is not null
           union
           select b.group_id
             from calendario.guru_base_manual b
            where b.user_id = p_user_id
              and b.group_id is not null
         )
   order by ag.prioridade desc, cardinality(ag.features) desc, ag.sort_order asc
   limit 1;

  -- Nenhum direito e nenhuma base: vai para o grupo de sistema "nenhum" — a
  -- conta entra e cai em /sem-acesso. NUNCA apaga o vínculo: linha ausente
  -- cairia no grupo is_default e viraria acesso indevido.
  if v_grupo is null then
    select ag.id, ag.name into v_grupo, v_nome
      from calendario.access_groups ag where ag.slug = 'nenhum';
    -- `is_system` só protege o grupo na TELA; pela API um admin ainda consegue
    -- apagá-lo. Sem esta guarda o insert abaixo morreria com not-null violation
    -- e o erro chegaria como "null value in column group_id", que não diz nada
    -- a quem estiver de plantão.
    if v_grupo is null then
      raise exception 'guru_aplicar_grupo: o grupo de sistema "nenhum" não existe — recrie-o antes de processar (é o destino de quem perde o direito).';
    end if;
  end if;

  insert into calendario.user_access_groups (user_id, group_id, updated_at)
  values (p_user_id, v_grupo, now())
  on conflict (user_id) do update
    set group_id = excluded.group_id, updated_at = now();

  return coalesce(v_nome, 'nenhum');
end;
$fn$;

-- Identidade resolvida em auth.users, NUNCA em calendario.profiles: a policy
-- `profiles_own` é ALL, então até a seção 8 o próprio cliente podia reescrever
-- o e-mail do seu perfil — usar aquela coluna como chave permitiria sequestrar
-- a compra de um concorrente.
create or replace function calendario.guru_user_por_email(p_email text)
returns uuid
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $fn$
  select u.id
    from auth.users u
   where lower(btrim(u.email)) = lower(btrim(p_email))
   order by u.created_at asc
   limit 1;
$fn$;


-- ────────────────────────────── 6. Pendências, e-mail, trava de conta, config
create table if not exists calendario.guru_pendencias (
  id            uuid primary key default gen_random_uuid(),
  evento_id     uuid references calendario.guru_eventos(id) on delete cascade,
  tipo          text not null,
  resumo        text not null default '',
  sugestao      jsonb not null default '{}'::jsonb,
  situacao      text not null default 'aberta'
                  check (situacao in ('aberta','resolvida','descartada')),
  resolvido_por uuid references auth.users(id) on delete set null,
  resolvido_em  timestamptz,
  criado_em     timestamptz not null default now()
);

create index if not exists idx_guru_pendencias_abertas
  on calendario.guru_pendencias(criado_em) where situacao = 'aberta';

create table if not exists calendario.guru_envio_email (
  id          uuid primary key default gen_random_uuid(),
  evento_id   uuid references calendario.guru_eventos(id) on delete set null,
  user_id     uuid references auth.users(id) on delete cascade,
  email       text not null,
  tipo        text not null check (tipo in ('convite','ampliado','preparando','senha','alerta')),
  provedor_id text,
  enviado_em  timestamptz,
  erro        text,
  criado_em   timestamptz not null default now()
);

-- Um convite automático por pessoa, para sempre. O link do convite é
-- credencial de uso único: mandar o segundo INVALIDA o primeiro, e o cliente
-- costuma abrir justamente o e-mail mais antigo.
create unique index if not exists uniq_guru_convite_por_usuario
  on calendario.guru_envio_email(user_id) where tipo = 'convite';

-- Trava anti-corrida por comprador: quem ganha esta linha é o único que cria
-- a conta e manda o convite. Dois eventos do mesmo e-mail chegando juntos
-- (compra + order bump) não viram duas contas.
create table if not exists calendario.guru_conta (
  email_norm text primary key,
  user_id    uuid references auth.users(id) on delete cascade,
  criado_em  timestamptz not null default now()
);

create table if not exists calendario.guru_config (
  id                     boolean primary key default true check (id),
  processar              boolean not null default true,
  conferir_na_api        boolean not null default true,
  modo_seguro            boolean not null default false,
  emails_por_hora        integer not null default 100,
  contas_por_hora        integer not null default 50,
  divergencias_por_hora  integer not null default 10,
  senha_valida_horas     integer not null default 72,
  carencia_dias          integer not null default 7,
  alerta_email           text,
  atualizado_em          timestamptz not null default now()
);

insert into calendario.guru_config (id) values (true) on conflict (id) do nothing;

comment on table calendario.guru_config is
  'Volante do operador durante um incidente: desligar o processamento, desligar a conferência na API se ela estiver fora, baixar os tetos do disjuntor — sem deploy e sem dev.';


-- ──────────────────────────────── 7. Correções no que já existe (obrigatórias)

-- (A coluna `access_groups.prioridade` é criada lá na seção 1, antes das
-- funções que a usam.)

-- O grupo padrão passa a ser o "Nenhum" (decisão 6 do cabeçalho).
--
-- EM DOIS PASSOS, e a ordem é obrigatória. Já existe em produção o índice
-- `access_groups_um_padrao` — unique (is_default) where is_default — e ele é
-- verificado LINHA A LINHA durante o UPDATE, não no fim do comando. Um
-- `set is_default = (slug = 'nenhum')` de uma tacada só aborta a migration
-- inteira se o Postgres marcar o "nenhum" antes de desmarcar o "todos": os dois
-- ficam com is_default no meio do caminho e o índice recusa.
--
-- Limpar primeiro, marcar depois. De quebra fica idempotente: numa segunda
-- execução os dois comandos afetam zero linhas.
update calendario.access_groups
   set is_default = false
 where is_default and slug <> 'nenhum';

update calendario.access_groups
   set is_default = true
 where slug = 'nenhum' and not is_default;

-- Não é preciso criar índice de unicidade do padrão: `access_groups_um_padrao`
-- já faz isso desde 20260807120000_grupos_de_acesso.sql.

-- profiles.email deixa de ser escrita pelo cliente. Em Postgres, revogar um
-- privilégio de COLUNA não anula o privilégio de TABELA — por isso o update é
-- revogado inteiro e devolvido só nas colunas que a tela Meus Dados usa
-- (conferido: src/pages/MeusDadosPage.tsx só escreve name e avatar_url).
revoke update on calendario.profiles from authenticated;
grant  update (name, avatar_url, updated_at) on calendario.profiles to authenticated;
grant  update on calendario.profiles to service_role;

-- Fechar o update sozinho não bastaria: a policy `profiles_own` é FOR ALL, então
-- o cliente ainda podia APAGAR o próprio perfil e INSERIR outro com o e-mail que
-- quisesse — o mesmo sequestro, por outra porta, e agora com um índice único
-- para garantir que a vítima não conseguisse o e-mail de volta. Quem cria o
-- perfil é o trigger `handle_new_user` (SECURITY DEFINER), e a tela Meus Dados
-- só edita nome e foto: ninguém do lado do cliente precisa de insert ou delete.
revoke insert, delete on calendario.profiles from authenticated;
grant  insert, delete on calendario.profiles to service_role;

create unique index if not exists uniq_profiles_email
  on calendario.profiles(lower(btrim(email)))
  where coalesce(btrim(email), '') <> '';


-- ─────────────────────────────────────────────────────────────── 8. RLS e grants
alter table calendario.guru_status      enable row level security;
alter table calendario.guru_produtos    enable row level security;
alter table calendario.guru_ofertas     enable row level security;
alter table calendario.guru_eventos     enable row level security;
alter table calendario.guru_objeto      enable row level security;
alter table calendario.guru_direitos    enable row level security;
alter table calendario.guru_base_manual enable row level security;
alter table calendario.guru_pendencias  enable row level security;
alter table calendario.guru_envio_email enable row level security;
alter table calendario.guru_conta       enable row level security;
alter table calendario.guru_config      enable row level security;

-- SÓ admin, em todas. Nenhuma policy de leitura para o cliente: o de-para
-- produto → grupo é o mapa comercial da Regra 3, e a fila carrega e-mail,
-- telefone e hash de documento de todos os compradores.
do $rls$
declare t text;
begin
  foreach t in array array[
    'guru_status','guru_produtos','guru_ofertas','guru_eventos','guru_objeto',
    'guru_direitos','guru_base_manual','guru_pendencias','guru_envio_email',
    'guru_conta','guru_config'
  ] loop
    execute format('drop policy if exists %I on calendario.%I', t || '_admin', t);
    execute format(
      'create policy %I on calendario.%I for all to authenticated
         using ((select calendario.has_role(auth.uid(), ''admin''::calendario.app_role)))
         with check ((select calendario.has_role(auth.uid(), ''admin''::calendario.app_role)))',
      t || '_admin', t);
    execute format('grant select, insert, update, delete on calendario.%I to authenticated', t);
    execute format('grant select, insert, update, delete on calendario.%I to service_role', t);
  end loop;
end;
$rls$;

-- FECHAR ANTES DE CONCEDER. `create function` já concede execute a PUBLIC por
-- padrão, e um grant posterior NÃO remove essa entrada do ACL — a função nasce
-- chamável por `anon`, com a chave anônima que está no bundle do site. O schema
-- `calendario` é exposto no PostgREST e `anon` tem USAGE nele, então isso é
-- endpoint de internet, não teoria. Mesmo cuidado da
-- 20260811120000_fechar_execute_anon_nas_security_definer.sql.
--
-- Sem este revoke, qualquer pessoa sem login poderia:
--   • descobrir o id de qualquer conta a partir do e-mail (guru_user_por_email);
--   • plantar uma lápide terminal numa venda real (guru_avancar_objeto), e com
--     isso fazer o `approved` legítimo ser descartado para sempre — o cliente
--     paga e nunca recebe acesso.
revoke execute on function calendario.guru_avancar_objeto(text, text, text, timestamptz, text, uuid, text) from public, anon;
revoke execute on function calendario.guru_snapshot_base(uuid)   from public, anon;
revoke execute on function calendario.guru_aplicar_grupo(uuid)   from public, anon;
revoke execute on function calendario.guru_user_por_email(text)  from public, anon;

-- As funções rodam pelo processador (service_role). `guru_user_por_email` NÃO
-- vai para authenticated: ela lê auth.users.
grant execute on function calendario.guru_avancar_objeto(text, text, text, timestamptz, text, uuid, text) to service_role;
grant execute on function calendario.guru_snapshot_base(uuid)   to service_role;
grant execute on function calendario.guru_aplicar_grupo(uuid)   to service_role;
grant execute on function calendario.guru_user_por_email(text)  to service_role;

-- O admin recalcula o grupo pela tela quando resolve uma pendência ou troca o
-- grupo de um produto. O grant sozinho não bastaria: a função é SECURITY
-- DEFINER e recebe um user_id qualquer, então a checagem de papel mora DENTRO
-- dela (ver o corpo de guru_aplicar_grupo).
grant execute on function calendario.guru_aplicar_grupo(uuid) to authenticated;

-- Agenda no celular: o link de assinatura, do Regra+ para a agenda do celular.
--
-- SÓ DE IDA. A pessoa gera um link secreto e assina na agenda do iPhone, do
-- Google ou do Outlook. O aplicativo da agenda busca o arquivo .ics de tempos
-- em tempos na Edge Function agenda-feed, que lê daqui. Mudar ou apagar o
-- compromisso lá não muda nada no Regra+.
--
-- O LINK É A SENHA. Quem tem o endereço lê a agenda da pessoa sem login (é
-- assim que toda agenda assina calendário). Por isso:
--   · o banco guarda só o hash do token (sha256 em hex), nunca o token; ele
--     aparece uma vez só, na resposta de crm_agenda_link_gerar;
--   · um link ativo por pessoa: gerar outro revoga o anterior na mesma
--     transação, e o índice único parcial garante isso mesmo com dois cliques;
--   · a tabela não tem política nem grant para anon ou authenticated: tudo
--     passa pelas RPCs abaixo. A leitura do calendário (crm_agenda_feed_ler)
--     só roda com a chave de serviço, que só a Edge Function tem;
--   · a cada leitura o banco confere de novo que a conta existe e ainda tem
--     acesso ao CRM do mesmo buffet. Login apagado, vencido, bloqueado ou
--     trocado de buffet recebe calendário vazio (para o celular limpar) e
--     volta a receber a agenda se o acesso voltar, sem gerar outro link.
--
-- O detalhe escolhido vale para o link todo:
--   reservado: só o tipo e o primeiro nome com a inicial ("Degustação · Maria S.");
--   completo:  nome inteiro, telefone e local.
-- Nunca vão valores, restrições, observações nem o motivo do compromisso.
-- O título do evento é montado na Edge Function (supabase/functions/_shared/ics.ts).
set local lock_timeout = '5s';

create table if not exists public.crm_agenda_link (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null references public.empresa(id) on delete cascade,
  -- set null, e não cascade: quando o login é apagado (Excluir membro, Revogar
  -- acesso), a linha fica e a leitura responde "sem acesso" com calendário
  -- vazio. Sumir com a linha daria 404, e o celular guardaria a última cópia
  -- da agenda para sempre.
  usuario_id        uuid references public.usuario(id) on delete set null,
  auth_user_id      uuid references auth.users(id) on delete set null,
  token_hash        text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  detalhe           text not null default 'reservado' check (detalhe in ('reservado', 'completo')),
  incluir_follow_up boolean not null default true,
  criado_em         timestamptz not null default now(),
  revogado_em       timestamptz,
  ultimo_acesso_em  timestamptz,
  acessos           integer not null default 0
);

comment on table public.crm_agenda_link is
  'Link de assinatura da agenda comercial no celular: só o hash do token, um ativo por pessoa. Acesso só pelas RPCs crm_agenda_link_* e crm_agenda_feed_ler.';

create unique index if not exists uq_crm_agenda_link_ativo on public.crm_agenda_link (usuario_id)
  where revogado_em is null;

-- RLS ligado e nenhuma política: pela API ninguém lê nem escreve direto.
alter table public.crm_agenda_link enable row level security;
revoke all on public.crm_agenda_link from public, anon, authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. QUEM SOU EU: o usuario do CRM de quem chamou, no buffet de quem chamou
-- ═══════════════════════════════════════════════════════════════════════════
-- Só é chamada de dentro das RPCs abaixo (que rodam como dono), por isso não
-- tem grant para ninguém.
create or replace function private.crm_agenda_link_eu(out _usuario uuid, out _empresa uuid)
language plpgsql
stable
set search_path to ''
as $fn$
begin
  if auth.uid() is null then
    raise exception 'Entre no Regra+ para ligar a agenda no celular' using errcode = 'insufficient_privilege';
  end if;
  _empresa := private.current_empresa_id();
  if _empresa is null then
    raise exception 'Sua conta não tem acesso ao CRM de um buffet, então não há agenda para ligar no celular'
      using errcode = 'insufficient_privilege';
  end if;
  select u.id into _usuario
    from public.usuario u
   where u.auth_user_id = auth.uid() and u.empresa_id = _empresa;
  if _usuario is null then
    raise exception 'Sua conta não está cadastrada no CRM deste buffet' using errcode = 'insufficient_privilege';
  end if;
end;
$fn$;

revoke execute on function private.crm_agenda_link_eu() from public, anon, authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. GERAR: token novo, só o hash gravado, o anterior revogado
-- ═══════════════════════════════════════════════════════════════════════════
-- 32 bytes aleatórios em base64url sem "=" (43 caracteres). O token volta uma
-- vez só; a tela monta o endereço da Edge Function com ele.
create or replace function public.crm_agenda_link_gerar(
  _detalhe text default 'reservado',
  _incluir_follow_up boolean default true
)
returns text
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  _usuario uuid;
  _empresa uuid;
  _token   text;
begin
  select e._usuario, e._empresa into _usuario, _empresa from private.crm_agenda_link_eu() e;

  if _detalhe is null or _detalhe not in ('reservado', 'completo') then
    raise exception 'Escolha o que aparece na agenda: só o tipo e o primeiro nome, ou com nome e telefone do cliente'
      using errcode = 'check_violation';
  end if;

  -- Dois cliques ao mesmo tempo: o segundo espera o primeiro e revoga o dele.
  perform pg_advisory_xact_lock(hashtextextended('crm_agenda_link:' || _usuario::text, 0));

  update public.crm_agenda_link l
     set revogado_em = now()
   where l.usuario_id = _usuario and l.revogado_em is null;

  _token := translate(encode(extensions.gen_random_bytes(32), 'base64'), E'+/=\n', '-_');

  insert into public.crm_agenda_link (empresa_id, usuario_id, auth_user_id, token_hash, detalhe, incluir_follow_up)
  values (_empresa, _usuario, auth.uid(), encode(extensions.digest(_token, 'sha256'), 'hex'),
          _detalhe, coalesce(_incluir_follow_up, true));

  return _token;
end;
$fn$;

revoke execute on function public.crm_agenda_link_gerar(text, boolean) from public, anon;
grant execute on function public.crm_agenda_link_gerar(text, boolean) to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. DESLIGAR: o link ativo para de funcionar
-- ═══════════════════════════════════════════════════════════════════════════
-- A linha fica, com revogado_em: o celular que ainda busca recebe calendário
-- vazio e limpa a agenda assinada.
create or replace function public.crm_agenda_link_desligar()
returns void
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  _usuario uuid;
  _empresa uuid;
begin
  select e._usuario, e._empresa into _usuario, _empresa from private.crm_agenda_link_eu() e;
  update public.crm_agenda_link l
     set revogado_em = now()
   where l.usuario_id = _usuario and l.revogado_em is null;
end;
$fn$;

revoke execute on function public.crm_agenda_link_desligar() from public, anon;
grant execute on function public.crm_agenda_link_desligar() to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. SITUAÇÃO: sempre uma linha; desligado vem com ligado = false
-- ═══════════════════════════════════════════════════════════════════════════
create or replace function public.crm_agenda_link_situacao()
returns table (
  ligado boolean,
  criado_em timestamptz,
  ultimo_acesso_em timestamptz,
  detalhe text,
  incluir_follow_up boolean
)
language plpgsql
stable
security definer
set search_path to ''
as $fn$
#variable_conflict use_column
declare
  _usuario uuid;
  _empresa uuid;
begin
  select e._usuario, e._empresa into _usuario, _empresa from private.crm_agenda_link_eu() e;

  return query
    select true, l.criado_em, l.ultimo_acesso_em, l.detalhe, l.incluir_follow_up
      from public.crm_agenda_link l
     where l.usuario_id = _usuario and l.revogado_em is null;

  if not found then
    ligado := false;
    return next;
  end if;
end;
$fn$;

revoke execute on function public.crm_agenda_link_situacao() from public, anon;
grant execute on function public.crm_agenda_link_situacao() to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. O CALENDÁRIO: o que a Edge Function agenda-feed lê
-- ═══════════════════════════════════════════════════════════════════════════
-- Só a chave de serviço chama. A Edge Function manda o sha256 do token (nunca
-- o token) e recebe linhas com a coluna `situacao` na frente:
--   'desconhecido'  nenhum link com esse hash: uma linha só, o resto nulo
--                   (a Edge Function responde 404);
--   'revogado'      o link foi desligado ou trocado: uma linha só
--                   (200 com calendário vazio, para o celular limpar);
--   'sem_acesso'    a conta não existe mais, está bloqueada, venceu ou saiu do
--                   buffet: uma linha só (200 com calendário vazio);
--   'ok'            uma linha por compromisso; sem compromisso nenhum, uma
--                   linha com id nulo, só para dizer que está tudo certo.
-- Toda linha traz o `detalhe` do link. O nome vem inteiro (a Edge Function
-- abrevia no modo reservado); telefone e local só no modo completo.
--
-- O acesso ao CRM se confere como a própria pessoa: as claims do JWT são
-- trocadas pelas dela só aqui dentro (set_config local) e devolvidas antes de
-- ler os compromissos, e private.current_empresa_id() tem de dar o buffet do
-- link. É a mesma regra que a tela usa, inclusive o vencimento do grupo.
--
-- Janela: de 30 dias atrás a 180 à frente, no máximo 500. Entram solicitado
-- (menos o pedido da IA, que a equipe ainda não viu), confirmado, realizado,
-- não compareceu e o cancelado dos últimos 7 dias (vai como CANCELLED para o
-- celular riscar; depois disso some do arquivo).
--
-- ultimo_acesso_em e acessos sobem no máximo uma vez por hora: o celular busca
-- muitas vezes por dia e não precisa de uma escrita a cada busca.
create or replace function public.crm_agenda_feed_ler(_token_hash text)
returns table (
  situacao text,
  detalhe text,
  id uuid,
  inicio timestamptz,
  fim timestamptz,
  tipo text,
  meio text,
  status text,
  sequencia integer,
  atualizado_em timestamptz,
  local text,
  lead_id uuid,
  responsavel boolean,
  nome text,
  telefone text
)
language plpgsql
security definer
set search_path to ''
as $fn$
#variable_conflict use_column
declare
  _l            public.crm_agenda_link%rowtype;
  _claims_antes text := current_setting('request.jwt.claims', true);
  _sub_antes    text := current_setting('request.jwt.claim.sub', true);
  _empresa_hoje uuid;
  _tem_acesso   boolean;
begin
  if _token_hash is null or _token_hash !~ '^[0-9a-f]{64}$' then
    situacao := 'desconhecido';
    return next;
    return;
  end if;

  select * into _l from public.crm_agenda_link l where l.token_hash = _token_hash;
  if not found then
    situacao := 'desconhecido';
    return next;
    return;
  end if;
  if _l.revogado_em is not null then
    situacao := 'revogado';
    return next;
    return;
  end if;

  update public.crm_agenda_link l
     set ultimo_acesso_em = now(), acessos = l.acessos + 1
   where l.id = _l.id
     and (l.ultimo_acesso_em is null or l.ultimo_acesso_em < now() - interval '1 hour');

  _tem_acesso :=
    exists (
      select 1 from auth.users a
       where a.id = _l.auth_user_id
         and a.deleted_at is null
         and (a.banned_until is null or a.banned_until <= now()))
    and exists (
      select 1 from public.usuario u
       where u.id = _l.usuario_id and u.auth_user_id = _l.auth_user_id and u.empresa_id = _l.empresa_id);

  if _tem_acesso then
    perform set_config('request.jwt.claims',
      json_build_object('sub', _l.auth_user_id, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', _l.auth_user_id::text, true);
    _empresa_hoje := private.current_empresa_id();
    perform set_config('request.jwt.claims', coalesce(_claims_antes, ''), true);
    perform set_config('request.jwt.claim.sub', coalesce(_sub_antes, ''), true);
    _tem_acesso := coalesce(_empresa_hoje = _l.empresa_id, false);
  end if;

  if not _tem_acesso then
    situacao := 'sem_acesso';
    return next;
    return;
  end if;

  return query
    select 'ok'::text,
           _l.detalhe,
           c.id, c.inicio, c.fim, c.tipo, c.meio, c.status, c.sequencia, c.atualizado_em,
           case when _l.detalhe = 'completo' then c.local end,
           c.lead_id,
           coalesce(c.responsavel_usuario_id = _l.usuario_id, false),
           coalesce(cl.nome, f.nome, fl.titulo),
           case when _l.detalhe = 'completo' then coalesce(cl.telefone, f.telefone) end
      from public.crm_compromisso c
      left join public.dim_cliente cl on cl.id = c.cliente_id
      left join public.dim_fornecedor f on f.id = c.fornecedor_id
      left join public.fato_lead fl on fl.id = c.lead_id
     where c.empresa_id = _l.empresa_id
       and (c.responsavel_usuario_id = _l.usuario_id or _l.usuario_id = any (c.participantes_usuario_ids))
       and c.inicio >= now() - interval '30 days'
       and c.inicio <  now() + interval '180 days'
       and (_l.incluir_follow_up or c.tipo <> 'follow_up')
       and (
         (c.status = 'solicitado' and c.origem <> 'ia')
         or c.status in ('confirmado', 'realizado', 'nao_compareceu')
         or (c.status = 'cancelado' and coalesce(c.cancelado_em, c.atualizado_em) >= now() - interval '7 days')
       )
     order by c.inicio
     limit 500;

  if not found then
    situacao := 'ok';
    detalhe := _l.detalhe;
    return next;
  end if;
end;
$fn$;

revoke execute on function public.crm_agenda_feed_ler(text) from public, anon, authenticated;
grant execute on function public.crm_agenda_feed_ler(text) to service_role;

-- Conferência (rodar à mão, logado como alguém do CRM):
-- select public.crm_agenda_link_gerar('reservado', true);      -- devolve o token (43 caracteres)
-- select * from public.crm_agenda_link_situacao();              -- ligado = true
-- select public.crm_agenda_link_gerar('completo', false);       -- o anterior fica com revogado_em
-- como service_role:
-- select * from public.crm_agenda_feed_ler(encode(extensions.digest('<token>', 'sha256'), 'hex'));
-- select * from public.crm_agenda_feed_ler(repeat('0', 64));    -- desconhecido

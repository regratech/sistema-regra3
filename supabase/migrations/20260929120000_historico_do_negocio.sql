-- O histórico do negócio: tudo o que acontece numa negociação, com data,
-- hora, quem fez e o cargo de quem fez.
--
-- Pedido do dono (29/09/2026): uma aba Histórico no negócio, "tipo um SDR".
-- Toda atualização do negócio aparece lá sozinha (a etapa, o valor e os
-- dados, a agenda, as interações do cliente) e a equipe registra à mão o que
-- o banco não enxerga: a anotação, o contato feito e a proposta enviada.
--
-- UMA TABELA SÓ, QUE SÓ CRESCE. public.lead_evento guarda cada acontecimento
-- como ele foi na hora: o nome e o cargo do autor são uma foto (quem troca de
-- cargo amanhã não reescreve o passado). Ninguém edita nem apaga: a tela tem
-- só select e insert; o insert da tela só aceita os três tipos manuais, com
-- o autor, a origem e a transação carimbados pelo banco. O resto nasce dos
-- gatilhos, que gravam como postgres.
--
-- DE ONDE VEM CADA TIPO
--   etapa        fato_lead_etapa, o registro de etapa de sempre (registrar_etapa_lead não muda)
--   campo        fato_lead: um evento por dado que mudou de verdade
--   compromisso  crm_compromisso do negócio: marcado, pedido, confirmado, remarcado, baixa e cancelado
--   interacao    crm_interacao do negócio; apagar a interação não apaga o evento, só marca
--   nota, contato e proposta   a tela
--
-- A ORIGEM diz quem mexeu: 'equipe' (alguém logado), 'automatico' (o banco
-- mexeu por causa do que alguém logado fez, como confirmar a degustação e o
-- negócio ir sozinho para Degustação ou visita), 'ia' (o agente de WhatsApp,
-- que entra como service_role e sem usuário) e 'sistema' (o resto: migração,
-- rotina agendada). No automático o autor é quem disparou.
--
-- O PASSADO. A etapa, as interações e a agenda já tinham registro e entram
-- aqui (seção 5). A mudança de valor e de dados não tinha: ela aparece a
-- partir de 29/09/2026. Medido em 29/09/2026: 156 etapas, 31 interações com
-- negócio e 5 compromissos com negócio (todos nasceram confirmados).
set local lock_timeout = '5s';

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. A TABELA
-- ═══════════════════════════════════════════════════════════════════════════
-- O negócio entra pela chave composta (id, empresa_id), como em lead_equipe:
-- o evento fica sempre no buffet do negócio (é por empresa_id que o RLS
-- decide quem lê). Apagar o negócio leva o histórico junto.
create table if not exists public.lead_evento (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null,
  lead_id          uuid not null,
  tipo             text not null check (tipo in ('etapa', 'campo', 'nota', 'contato', 'proposta', 'compromisso', 'interacao')),
  subtipo          text,
  texto            text check (char_length(texto) <= 4000),
  dados            jsonb not null default '{}'::jsonb check (jsonb_typeof(dados) = 'object'),
  origem           text not null default 'equipe' check (origem in ('equipe', 'automatico', 'ia', 'sistema')),
  ocorrida_em      timestamptz not null default now(),
  autor_usuario_id uuid references public.usuario(id) on delete set null,
  autor_nome       text,
  autor_cargo      text,
  transacao        bigint,
  fonte            text check (fonte in ('fato_lead_etapa', 'crm_interacao', 'crm_compromisso', 'fato_lead')),
  fonte_id         uuid,
  criado_em        timestamptz not null default now(),
  constraint lead_evento_negocio_fk foreign key (lead_id, empresa_id)
    references public.fato_lead (id, empresa_id) on delete cascade,
  -- O subtipo que cada tipo aceita. A interação leva o tipo da crm_interacao,
  -- que tem a trava dela.
  constraint lead_evento_subtipo_check check (case tipo
    when 'etapa'       then subtipo is null
    when 'nota'        then subtipo is null
    when 'campo'       then coalesce(subtipo in ('valor_estimado', 'data_desejada', 'pax_estimado', 'responsavel_usuario_id',
                                                 'titulo', 'tipo_evento', 'local_evento', 'observacoes'), false)
    when 'contato'     then coalesce(subtipo in ('ligacao', 'whatsapp', 'email', 'reuniao', 'visita'), false)
    when 'proposta'    then coalesce(subtipo in ('whatsapp', 'email', 'presencial', 'outro'), false)
    when 'compromisso' then coalesce(subtipo in ('marcado', 'pedido', 'confirmado', 'remarcado', 'realizado',
                                                 'nao_compareceu', 'cancelado'), false)
    when 'interacao'   then subtipo is not null
    else false
  end),
  constraint lead_evento_texto_obrigatorio check (tipo not in ('nota', 'contato') or nullif(btrim(texto), '') is not null)
);

comment on table public.lead_evento is
  'Histórico do negócio (aba Histórico): cada acontecimento com data, hora, autor e cargo. Só cresce: a tela registra anotação, contato e proposta; o resto vem dos gatilhos.';
comment on column public.lead_evento.dados is
  'O detalhe de cada tipo: etapa {de, para, motivo_perda}; campo {de, para}; proposta {valor}; compromisso {compromisso_id, tipo, meio, inicio, fim, status, degustacao_id, classificacao, de_inicio}; interacao {interacao_id, apagada_em, apagada_por_nome}.';
comment on column public.lead_evento.autor_nome is
  'Foto do nome do autor no momento do evento. Não acompanha mudanças do cadastro.';
comment on column public.lead_evento.autor_cargo is
  'Foto do cargo do autor no momento: o cargo da equipe, o rótulo do perfil ou Suporte Regra 3 (admin de outro buffet).';
comment on column public.lead_evento.transacao is
  'txid_current() de quem gravou: eventos da mesma transação e do mesmo autor viram um cartão só na tela. Nulo no que veio do passado.';

create index if not exists idx_lead_evento_lead on public.lead_evento (lead_id, ocorrida_em desc);
create index if not exists idx_lead_evento_empresa on public.lead_evento (empresa_id);
-- Uma linha de etapa ou de interação vira um evento só: é o que deixa o
-- passado entrar de novo (on conflict) sem duplicar o que o gatilho já gravou.
create unique index if not exists uq_lead_evento_fonte on public.lead_evento (fonte, fonte_id)
  where fonte in ('fato_lead_etapa', 'crm_interacao');
-- Para o "on delete set null" do usuário não varrer a tabela inteira.
create index if not exists idx_lead_evento_autor on public.lead_evento (autor_usuario_id)
  where autor_usuario_id is not null;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. QUEM LÊ E QUEM ESCREVE
-- ═══════════════════════════════════════════════════════════════════════════
-- A tela lê e registra; editar, apagar e truncar, ninguém (o service_role
-- também não: o agente só acrescenta). Os gatilhos gravam como postgres (o
-- dono da tabela) e o apagar do negócio passa pela cascata da chave.
alter table public.lead_evento enable row level security;
revoke all on public.lead_evento from anon, authenticated;
grant select, insert on public.lead_evento to authenticated;
revoke update, delete, truncate on public.lead_evento from service_role;

drop policy if exists crm_leitura on public.lead_evento;
create policy crm_leitura on public.lead_evento for select to authenticated
  using (empresa_id = private.current_empresa_id() or private.e_admin());

drop policy if exists crm_registro on public.lead_evento;
create policy crm_registro on public.lead_evento for insert to authenticated
  with check ((empresa_id = private.current_empresa_id() and private.pode_editar_crm()) or private.e_admin());

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. O AUTOR, O CARGO E A ORIGEM
-- ═══════════════════════════════════════════════════════════════════════════
-- O rótulo de cada perfil, como a tela da equipe mostra.
create or replace function private.rotulo_do_perfil(p_perfil text)
returns text
language sql
immutable
security definer
set search_path = ''
as $fn$
  select case p_perfil
    when 'dono'        then 'Dono'
    when 'gerente'     then 'Gerente'
    when 'comercial'   then 'Comercial'
    when 'cozinha'     then 'Cozinha'
    when 'logistica'   then 'Logística'
    when 'financeiro'  then 'Financeiro'
    when 'operacional' then 'Operacional'
  end;
$fn$;

revoke execute on function private.rotulo_do_perfil(text) from public, anon, authenticated;

-- O nome e o cargo de um usuário no buffet do negócio. O cargo é o da equipe
-- (calendario.cargos, pelo membro ligado ao usuário) e, sem cargo, o rótulo
-- do perfil. Usuário de outro buffet mexendo aqui é o admin: Suporte Regra 3.
create or replace function private.autor_por_usuario(p_usuario uuid, p_empresa uuid)
returns table (usuario_id uuid, nome text, cargo text)
language sql
stable
security definer
set search_path = ''
as $fn$
  select u.id,
         nullif(btrim(u.nome), ''),
         case
           when u.empresa_id <> p_empresa then 'Suporte Regra 3'
           else coalesce(nullif(btrim(c.nome), ''), private.rotulo_do_perfil(u.perfil))
         end
    from public.usuario u
    left join calendario.members m on m.id = u.member_id
    left join calendario.cargos c on c.id = m.cargo_id
   where u.id = p_usuario;
$fn$;

revoke execute on function private.autor_por_usuario(uuid, uuid) from public, anon, authenticated;

-- O mesmo para quem está logado. Sem login (o agente, uma rotina) não há linha.
-- A tela precisa (o gatilho do registro roda como quem grava) e só descobre
-- o próprio nome e cargo.
create or replace function private.autor_agora(p_empresa uuid)
returns table (usuario_id uuid, nome text, cargo text)
language sql
stable
security definer
set search_path = ''
as $fn$
  select a.usuario_id, a.nome, a.cargo
    from public.usuario u
   cross join lateral private.autor_por_usuario(u.id, p_empresa) a
   where u.auth_user_id = auth.uid()
   order by (u.empresa_id = p_empresa) desc, u.criado_em
   limit 1;
$fn$;

revoke execute on function private.autor_agora(uuid) from public, anon;
grant execute on function private.autor_agora(uuid) to authenticated;

-- De onde veio a mudança. p_profundidade_normal é o nível de gatilho em que o
-- evento nasce quando alguém mexe direto (1 no fato_lead, no compromisso e na
-- interação; 2 na etapa, que já vem do gatilho registrar_etapa_lead). Mais
-- fundo que isso, foi o banco reagindo: 'automatico'.
create or replace function private.historico_origem(p_profundidade_normal integer)
returns text
language sql
security definer
set search_path = ''
as $fn$
  select case
    when auth.uid() is not null then
      case when pg_trigger_depth() > p_profundidade_normal then 'automatico' else 'equipe' end
    when coalesce(nullif(current_setting('request.jwt.claim.role', true), ''),
                  nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role') = 'service_role' then 'ia'
    else 'sistema'
  end;
$fn$;

revoke execute on function private.historico_origem(integer) from public, anon, authenticated;

-- O motivo da perda como a tela mostra: o texto livre quando o motivo é "Outro".
create or replace function private.historico_motivo_perda(p_motivo text, p_outro text)
returns text
language sql
immutable
set search_path = ''
as $fn$
  select case
    when lower(btrim(p_motivo)) = 'outro' and nullif(btrim(p_outro), '') is not null then btrim(p_outro)
    else nullif(btrim(p_motivo), '')
  end;
$fn$;

revoke execute on function private.historico_motivo_perda(text, text) from public, anon, authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. OS GATILHOS
-- ═══════════════════════════════════════════════════════════════════════════
-- ── O registro pela tela ──
-- Roda como quem grava (security invoker): é o current_user que separa a
-- tela (authenticated) dos gatilhos abaixo (security definer, gravam como
-- postgres). Da tela só entram anotação, contato e proposta; o banco
-- carimba o resto: a tela não forja autor, cargo, origem nem tipo automático.
-- O negócio é lido com o RLS de quem grava: negócio de outro buffet não existe.
create or replace function public.lead_evento_da_tela()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  _empresa uuid;
  _valor   jsonb;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if new.tipo is null or new.tipo not in ('nota', 'contato', 'proposta') then
    raise exception 'Pela tela só se registra anotação, contato ou proposta enviada'
      using errcode = 'check_violation';
  end if;

  new.subtipo := nullif(btrim(new.subtipo), '');
  if new.tipo = 'nota' and new.subtipo is not null then
    raise exception 'Anotação não tem canal' using errcode = 'check_violation';
  end if;
  if new.tipo = 'contato' and coalesce(new.subtipo not in ('ligacao', 'whatsapp', 'email', 'reuniao', 'visita'), true) then
    raise exception 'Escolha o canal do contato: ligação, WhatsApp, e-mail, reunião ou visita'
      using errcode = 'check_violation';
  end if;
  if new.tipo = 'proposta' and coalesce(new.subtipo not in ('whatsapp', 'email', 'presencial', 'outro'), true) then
    raise exception 'Escolha como a proposta foi enviada: WhatsApp, e-mail, em mãos ou outro'
      using errcode = 'check_violation';
  end if;

  new.texto := nullif(btrim(new.texto), '');
  if new.tipo in ('nota', 'contato') and new.texto is null then
    raise exception 'Escreva o que aconteceu antes de registrar' using errcode = 'check_violation';
  end if;
  if char_length(new.texto) > 4000 then
    raise exception 'O texto passa de 4000 caracteres' using errcode = 'check_violation';
  end if;

  -- Os dados da tela são só o valor da proposta: qualquer outra chave sai.
  if new.tipo = 'proposta' then
    _valor := case when jsonb_typeof(new.dados) = 'object' then new.dados -> 'valor' end;
    if _valor is null or jsonb_typeof(_valor) = 'null' then
      new.dados := jsonb_build_object('valor', null);
    elsif jsonb_typeof(_valor) <> 'number' then
      raise exception 'O valor da proposta é um número a partir de zero' using errcode = 'check_violation';
    elsif (_valor #>> '{}')::numeric < 0 then
      raise exception 'O valor da proposta é um número a partir de zero' using errcode = 'check_violation';
    else
      new.dados := jsonb_build_object('valor', _valor);
    end if;
  else
    new.dados := '{}'::jsonb;
  end if;

  select l.empresa_id into _empresa from public.fato_lead l where l.id = new.lead_id;
  if _empresa is null then
    raise exception 'Negócio não encontrado' using errcode = 'no_data_found';
  end if;
  new.empresa_id := _empresa;

  new.origem := 'equipe';
  select a.usuario_id, a.nome, a.cargo
    into new.autor_usuario_id, new.autor_nome, new.autor_cargo
    from private.autor_agora(_empresa) a;
  new.transacao := txid_current();
  new.fonte := null;
  new.fonte_id := null;
  new.criado_em := now();

  -- "Outra data e hora" vale para o que aconteceu há pouco (o contato de
  -- ontem registrado hoje), não para reescrever o mês passado nem o futuro.
  new.ocorrida_em := coalesce(new.ocorrida_em, now());
  if new.ocorrida_em < now() - interval '90 days' or new.ocorrida_em > now() + interval '5 minutes' then
    raise exception 'O registro vale para até 90 dias atrás e não pode ficar no futuro'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$fn$;

revoke execute on function public.lead_evento_da_tela() from public, anon, authenticated;

drop trigger if exists trg_lead_evento_da_tela on public.lead_evento;
create trigger trg_lead_evento_da_tela
  before insert on public.lead_evento
  for each row execute function public.lead_evento_da_tela();

-- ── A etapa ──
-- Espelha fato_lead_etapa, que registrar_etapa_lead grava a cada troca. O
-- autor é o usuario_id da linha; o motivo da perda sai com o texto de "Outro".
create or replace function public.lead_evento_da_etapa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  _outro       text;
  _motivo      text;
  _dados       jsonb;
  _autor_id    uuid;
  _autor_nome  text;
  _autor_cargo text;
begin
  -- A troca de etapa de verdade chega aqui um nível abaixo do gatilho de
  -- fato_lead (registrar_etapa_lead). A política crm_escrita deixa quem está
  -- logado gravar direto em fato_lead_etapa: essa linha não trocou etapa
  -- nenhuma e, se virasse evento, a tela forjaria a etapa, a data e o autor
  -- (qualquer usuario_id, até o de outro buffet saindo como Suporte Regra 3).
  if auth.uid() is not null and pg_trigger_depth() < 2 then
    return null;
  end if;

  select l.motivo_perda_outro into _outro
    from public.fato_lead l
   where l.id = new.lead_id and l.empresa_id = new.empresa_id;
  if not found then
    return null;
  end if;

  _dados := jsonb_build_object('de', new.etapa_de, 'para', new.etapa_para);
  if new.etapa_para = 'perdido' then
    _motivo := private.historico_motivo_perda(new.motivo_perda, _outro);
    if _motivo is not null then
      _dados := _dados || jsonb_build_object('motivo_perda', _motivo);
    end if;
  end if;

  select a.usuario_id, a.nome, a.cargo into _autor_id, _autor_nome, _autor_cargo
    from private.autor_por_usuario(new.usuario_id, new.empresa_id) a;

  insert into public.lead_evento
    (empresa_id, lead_id, tipo, dados, origem, ocorrida_em,
     autor_usuario_id, autor_nome, autor_cargo, transacao, fonte, fonte_id)
  values
    (new.empresa_id, new.lead_id, 'etapa', _dados, private.historico_origem(2), new.ocorrida_em,
     _autor_id, _autor_nome, _autor_cargo, txid_current(), 'fato_lead_etapa', new.id)
  on conflict (fonte, fonte_id) where fonte in ('fato_lead_etapa', 'crm_interacao') do nothing;
  return null;
end;
$fn$;

revoke execute on function public.lead_evento_da_etapa() from public, anon, authenticated;

drop trigger if exists trg_lead_etapa_historico on public.fato_lead_etapa;
create trigger trg_lead_etapa_historico
  after insert on public.fato_lead_etapa
  for each row execute function public.lead_evento_da_etapa();

-- ── Os dados do negócio ──
-- Um evento por dado que mudou de verdade. Texto vazio conta como nulo (o
-- salvar da tela manda '' onde o banco tinha nulo). Fora daqui de propósito:
-- ordem e atualizado_em (mexem a cada arrasto), a etapa (vem pela etapa) e o
-- motivo da perda (vem junto com a etapa).
create or replace function public.lead_evento_dos_campos()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  _m           jsonb := '[]'::jsonb;
  _tipo_de     text;
  _tipo_para   text;
  _origem      text;
  _autor_id    uuid;
  _autor_nome  text;
  _autor_cargo text;
begin
  if old.valor_estimado is distinct from new.valor_estimado then
    _m := _m || jsonb_build_array(jsonb_build_object(
      'subtipo', 'valor_estimado', 'de', old.valor_estimado, 'para', new.valor_estimado));
  end if;
  if old.data_desejada is distinct from new.data_desejada then
    _m := _m || jsonb_build_array(jsonb_build_object(
      'subtipo', 'data_desejada',
      'de', to_char(old.data_desejada, 'YYYY-MM-DD'), 'para', to_char(new.data_desejada, 'YYYY-MM-DD')));
  end if;
  if old.pax_estimado is distinct from new.pax_estimado then
    _m := _m || jsonb_build_array(jsonb_build_object(
      'subtipo', 'pax_estimado', 'de', old.pax_estimado, 'para', new.pax_estimado));
  end if;
  -- O nome do responsável só sai quando ele é deste buffet: a chave de
  -- fato_lead aceita qualquer usuário e o histórico não pode mostrar o nome
  -- de alguém de outro buffet.
  if old.responsavel_usuario_id is distinct from new.responsavel_usuario_id then
    _m := _m || jsonb_build_array(jsonb_build_object(
      'subtipo', 'responsavel_usuario_id',
      'de', case when old.responsavel_usuario_id is not null then jsonb_build_object(
              'id', old.responsavel_usuario_id,
              'nome', (select u.nome from public.usuario u
                        where u.id = old.responsavel_usuario_id and u.empresa_id = new.empresa_id)) end,
      'para', case when new.responsavel_usuario_id is not null then jsonb_build_object(
              'id', new.responsavel_usuario_id,
              'nome', (select u.nome from public.usuario u
                        where u.id = new.responsavel_usuario_id and u.empresa_id = new.empresa_id)) end));
  end if;
  if nullif(btrim(old.titulo), '') is distinct from nullif(btrim(new.titulo), '') then
    _m := _m || jsonb_build_array(jsonb_build_object(
      'subtipo', 'titulo', 'de', nullif(btrim(old.titulo), ''), 'para', nullif(btrim(new.titulo), '')));
  end if;
  -- O tipo de evento é o par (tipo, texto de "Outro") e sai como a tela
  -- mostra: o nome do cadastro, ou o texto livre quando o nome é "Outro".
  -- O texto de "Outro" esquecido num tipo da lista não muda nada na tela e
  -- por isso não vira evento.
  if (old.tipo_evento_id, nullif(btrim(old.tipo_evento_outro), ''))
     is distinct from (new.tipo_evento_id, nullif(btrim(new.tipo_evento_outro), '')) then
    select case when lower(btrim(t.nome)) = 'outro'
                then coalesce(nullif(btrim(old.tipo_evento_outro), ''), t.nome) else t.nome end
      into _tipo_de
      from public.dim_tipo_evento t where t.id = old.tipo_evento_id;
    select case when lower(btrim(t.nome)) = 'outro'
                then coalesce(nullif(btrim(new.tipo_evento_outro), ''), t.nome) else t.nome end
      into _tipo_para
      from public.dim_tipo_evento t where t.id = new.tipo_evento_id;
    if _tipo_de is distinct from _tipo_para then
      _m := _m || jsonb_build_array(jsonb_build_object('subtipo', 'tipo_evento', 'de', _tipo_de, 'para', _tipo_para));
    end if;
  end if;
  if nullif(btrim(old.local_evento), '') is distinct from nullif(btrim(new.local_evento), '') then
    _m := _m || jsonb_build_array(jsonb_build_object(
      'subtipo', 'local_evento', 'de', nullif(btrim(old.local_evento), ''), 'para', nullif(btrim(new.local_evento), '')));
  end if;
  if nullif(btrim(old.observacoes), '') is distinct from nullif(btrim(new.observacoes), '') then
    _m := _m || jsonb_build_array(jsonb_build_object(
      'subtipo', 'observacoes', 'de', nullif(btrim(old.observacoes), ''), 'para', nullif(btrim(new.observacoes), '')));
  end if;

  if jsonb_array_length(_m) = 0 then
    return null;
  end if;

  _origem := private.historico_origem(1);
  select a.usuario_id, a.nome, a.cargo into _autor_id, _autor_nome, _autor_cargo
    from private.autor_agora(new.empresa_id) a;

  insert into public.lead_evento
    (empresa_id, lead_id, tipo, subtipo, dados, origem,
     autor_usuario_id, autor_nome, autor_cargo, transacao, fonte, fonte_id)
  select new.empresa_id, new.id, 'campo', x.c ->> 'subtipo',
         jsonb_build_object('de', x.c -> 'de', 'para', x.c -> 'para'), _origem,
         _autor_id, _autor_nome, _autor_cargo, txid_current(), 'fato_lead', new.id
    from jsonb_array_elements(_m) with ordinality as x (c, n)
   order by x.n;
  return null;
end;
$fn$;

revoke execute on function public.lead_evento_dos_campos() from public, anon, authenticated;

drop trigger if exists trg_lead_historico on public.fato_lead;
create trigger trg_lead_historico
  after update on public.fato_lead
  for each row execute function public.lead_evento_dos_campos();

-- ── A agenda do negócio ──
-- Nasceu (ou entrou no negócio): 'pedido' quando é pedido da IA ou de alguém
-- (solicitado), senão 'marcado'. Depois: a mudança de status para confirmado,
-- realizado, nao_compareceu ou cancelado; a troca do início que não seja o
-- próprio cancelamento ('remarcado', com o início de antes). O nome começa
-- com z para rodar depois dos gatilhos que já existem: a etapa que o
-- confirmar move (trg_crm_compromisso_move_negocio) entra primeiro, na mesma
-- transação. Sem login (o agente), o autor é quem a linha diz que fez.
create or replace function public.lead_evento_do_compromisso()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  _subtipos    text[] := '{}';
  _s           text;
  _origem      text;
  _logado_id   uuid;
  _logado_nome text;
  _logado_cargo text;
  _autor_id    uuid;
  _autor_nome  text;
  _autor_cargo text;
  _quem        uuid;
  _dados       jsonb;
begin
  if new.lead_id is null then
    return null;
  end if;

  if tg_op = 'INSERT' or old.lead_id is distinct from new.lead_id then
    _subtipos := array[case when new.status = 'solicitado' then 'pedido' else 'marcado' end];
  else
    if new.status is distinct from old.status
       and new.status in ('confirmado', 'realizado', 'nao_compareceu', 'cancelado') then
      _subtipos := _subtipos || new.status;
    end if;
    if new.inicio is distinct from old.inicio and new.status <> 'cancelado' then
      _subtipos := _subtipos || 'remarcado'::text;
    end if;
  end if;
  if cardinality(_subtipos) = 0 then
    return null;
  end if;
  if not exists (select 1 from public.fato_lead l where l.id = new.lead_id and l.empresa_id = new.empresa_id) then
    return null;
  end if;

  _origem := private.historico_origem(1);
  select a.usuario_id, a.nome, a.cargo into _logado_id, _logado_nome, _logado_cargo
    from private.autor_agora(new.empresa_id) a;

  foreach _s in array _subtipos loop
    _autor_id := _logado_id;
    _autor_nome := _logado_nome;
    _autor_cargo := _logado_cargo;
    if _autor_id is null and auth.uid() is null then
      _quem := case _s
        when 'marcado'        then new.criado_por
        when 'pedido'         then new.criado_por
        when 'confirmado'     then new.confirmado_por
        when 'realizado'      then new.baixa_por
        when 'nao_compareceu' then new.baixa_por
      end;
      if _quem is not null then
        select a.usuario_id, a.nome, a.cargo into _autor_id, _autor_nome, _autor_cargo
          from private.autor_por_usuario(_quem, new.empresa_id) a;
      end if;
    end if;

    _dados := jsonb_build_object(
      'compromisso_id', new.id, 'tipo', new.tipo, 'meio', new.meio,
      'inicio', new.inicio, 'fim', new.fim, 'status', new.status, 'degustacao_id', new.degustacao_id);
    if new.classificacao is not null then
      _dados := _dados || jsonb_build_object('classificacao', new.classificacao);
    end if;
    if _s = 'remarcado' then
      _dados := _dados || jsonb_build_object('de_inicio', old.inicio);
    end if;

    insert into public.lead_evento
      (empresa_id, lead_id, tipo, subtipo, texto, dados, origem,
       autor_usuario_id, autor_nome, autor_cargo, transacao, fonte, fonte_id)
    values
      (new.empresa_id, new.lead_id, 'compromisso', _s,
       case when _s = 'realizado' then left(nullif(btrim(new.resultado), ''), 4000) end,
       _dados, _origem, _autor_id, _autor_nome, _autor_cargo, txid_current(), 'crm_compromisso', new.id);
  end loop;
  return null;
end;
$fn$;

revoke execute on function public.lead_evento_do_compromisso() from public, anon, authenticated;

drop trigger if exists trg_crm_compromisso_z_historico on public.crm_compromisso;
create trigger trg_crm_compromisso_z_historico
  after insert or update on public.crm_compromisso
  for each row when (new.lead_id is not null)
  execute function public.lead_evento_do_compromisso();

-- ── As interações do cliente no negócio ──
-- A interação entra com a data dela. Apagar a interação no cadastro do
-- cliente não apaga o que aconteceu: o evento fica, marcado com quando e por
-- quem foi apagada. O nome do gatilho vem antes de
-- trg_crm_interacao_vira_compromisso: a interação entra antes do follow up
-- que ela marca.
create or replace function public.lead_evento_da_interacao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  _autor_id    uuid;
  _autor_nome  text;
  _autor_cargo text;
begin
  if tg_op = 'DELETE' then
    if old.lead_id is null then
      return null;
    end if;
    select a.nome into _autor_nome from private.autor_agora(old.empresa_id) a;
    update public.lead_evento
       set dados = dados || jsonb_build_object('apagada_em', now(), 'apagada_por_nome', _autor_nome)
     where fonte = 'crm_interacao' and fonte_id = old.id;
    return null;
  end if;

  if new.lead_id is null
     or not exists (select 1 from public.fato_lead l where l.id = new.lead_id and l.empresa_id = new.empresa_id) then
    return null;
  end if;

  -- Quem está logado assina o que grava: a tela nem manda usuario_id; um
  -- usuario_id de outra pessoa seria assinatura forjada (até de outro buffet,
  -- saindo como Suporte Regra 3). O usuario_id da linha só vale sem login:
  -- é o agente de WhatsApp assinando pela gestora que pediu.
  if auth.uid() is not null then
    select a.usuario_id, a.nome, a.cargo into _autor_id, _autor_nome, _autor_cargo
      from private.autor_agora(new.empresa_id) a;
  elsif new.usuario_id is not null then
    select a.usuario_id, a.nome, a.cargo into _autor_id, _autor_nome, _autor_cargo
      from private.autor_por_usuario(new.usuario_id, new.empresa_id) a;
  end if;

  insert into public.lead_evento
    (empresa_id, lead_id, tipo, subtipo, texto, dados, origem, ocorrida_em,
     autor_usuario_id, autor_nome, autor_cargo, transacao, fonte, fonte_id)
  values
    (new.empresa_id, new.lead_id, 'interacao', new.tipo, left(nullif(btrim(new.descricao), ''), 4000),
     jsonb_build_object('interacao_id', new.id), private.historico_origem(1), new.ocorrida_em,
     _autor_id, _autor_nome, _autor_cargo, txid_current(), 'crm_interacao', new.id)
  on conflict (fonte, fonte_id) where fonte in ('fato_lead_etapa', 'crm_interacao') do nothing;
  return null;
end;
$fn$;

revoke execute on function public.lead_evento_da_interacao() from public, anon, authenticated;

drop trigger if exists trg_crm_interacao_historico on public.crm_interacao;
create trigger trg_crm_interacao_historico
  after insert or delete on public.crm_interacao
  for each row execute function public.lead_evento_da_interacao();

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. O PASSADO
-- ═══════════════════════════════════════════════════════════════════════════
-- Roda de novo sem duplicar: a etapa e a interação pelo índice único, o
-- compromisso conferindo o que já está lá. O criado_em é o de quando a linha
-- de origem foi gravada (sem isso tudo diria "registrado em 29/09/2026").

-- As etapas: o autor é o usuario_id da linha; sem ele, foi o sistema. O texto
-- de "Outro" do motivo só é conhecido na última perda de quem ainda está
-- perdido; nas outras fica o motivo gravado.
insert into public.lead_evento
  (empresa_id, lead_id, tipo, subtipo, texto, dados, origem, ocorrida_em,
   autor_usuario_id, autor_nome, autor_cargo, transacao, fonte, fonte_id, criado_em)
select e.empresa_id, e.lead_id, 'etapa', null, null,
       jsonb_build_object('de', e.etapa_de, 'para', e.etapa_para)
         || case when e.etapa_para = 'perdido' and m.motivo is not null
                 then jsonb_build_object('motivo_perda', m.motivo) else '{}'::jsonb end,
       case when e.usuario_id is null then 'sistema' else 'equipe' end,
       e.ocorrida_em, a.usuario_id, a.nome, a.cargo, null, 'fato_lead_etapa', e.id, e.ocorrida_em
  from public.fato_lead_etapa e
  join public.fato_lead l on l.id = e.lead_id and l.empresa_id = e.empresa_id
  left join lateral private.autor_por_usuario(e.usuario_id, e.empresa_id) a on true
 cross join lateral (
   select private.historico_motivo_perda(e.motivo_perda,
            case when l.etapa_funil = 'perdido'
                  and not exists (select 1 from public.fato_lead_etapa p
                                   where p.lead_id = e.lead_id and p.etapa_para = 'perdido'
                                     and p.ocorrida_em > e.ocorrida_em)
                 then l.motivo_perda_outro end) as motivo) m
on conflict (fonte, fonte_id) where fonte in ('fato_lead_etapa', 'crm_interacao') do nothing;

-- As interações com negócio, na data delas.
insert into public.lead_evento
  (empresa_id, lead_id, tipo, subtipo, texto, dados, origem, ocorrida_em,
   autor_usuario_id, autor_nome, autor_cargo, transacao, fonte, fonte_id, criado_em)
select i.empresa_id, i.lead_id, 'interacao', i.tipo, left(nullif(btrim(i.descricao), ''), 4000),
       jsonb_build_object('interacao_id', i.id),
       case when i.usuario_id is null then 'sistema' else 'equipe' end,
       i.ocorrida_em, a.usuario_id, a.nome, a.cargo, null, 'crm_interacao', i.id, i.criado_em
  from public.crm_interacao i
  join public.fato_lead l on l.id = i.lead_id and l.empresa_id = i.empresa_id
  left join lateral private.autor_por_usuario(i.usuario_id, i.empresa_id) a on true
on conflict (fonte, fonte_id) where fonte in ('fato_lead_etapa', 'crm_interacao') do nothing;

-- A agenda, pelos carimbos de cada compromisso: nasceu (criado_por), foi
-- confirmado (confirmado_por), teve baixa (baixa_por, com o resultado) e foi
-- cancelado (ninguém guardou quem: autor não registrado). Nascer confirmado
-- carimba confirmado_em no mesmo instante do criado_em: isso é marcar (não
-- confirmar) e vira um evento só, como o gatilho faz daqui para a frente.
-- Confirmado depois de nascer quer dizer que nasceu pedido.
insert into public.lead_evento
  (empresa_id, lead_id, tipo, subtipo, texto, dados, origem, ocorrida_em,
   autor_usuario_id, autor_nome, autor_cargo, transacao, fonte, fonte_id, criado_em)
select c.empresa_id, c.lead_id, 'compromisso', ev.subtipo, ev.texto,
       jsonb_build_object('compromisso_id', c.id, 'tipo', c.tipo, 'meio', c.meio, 'inicio', c.inicio,
                          'fim', c.fim, 'status', c.status, 'degustacao_id', c.degustacao_id)
         || case when c.classificacao is not null
                 then jsonb_build_object('classificacao', c.classificacao) else '{}'::jsonb end,
       case when ev.subtipo in ('marcado', 'pedido') and c.origem = 'ia' then 'ia'
            when ev.subtipo = 'cancelado' or ev.quem is not null then 'equipe'
            else 'sistema' end,
       ev.quando, a.usuario_id, a.nome, a.cargo, null, 'crm_compromisso', c.id, ev.quando
  from public.crm_compromisso c
  join public.fato_lead l on l.id = c.lead_id and l.empresa_id = c.empresa_id
 cross join lateral (values
   (case when c.status = 'solicitado' or c.origem = 'ia' or c.confirmado_em > c.criado_em
         then 'pedido' else 'marcado' end,
    c.criado_em, c.criado_por, null::text),
   ('confirmado', case when c.confirmado_em > c.criado_em then c.confirmado_em end, c.confirmado_por, null),
   (c.status, case when c.status in ('realizado', 'nao_compareceu') then c.baixa_em end, c.baixa_por,
    case when c.status = 'realizado' then left(nullif(btrim(c.resultado), ''), 4000) end),
   ('cancelado', c.cancelado_em, null, null)
 ) as ev (subtipo, quando, quem, texto)
  left join lateral private.autor_por_usuario(ev.quem, c.empresa_id) a on true
 where ev.quando is not null
   and not exists (
     select 1 from public.lead_evento x
      where x.fonte = 'crm_compromisso' and x.fonte_id = c.id
        and (x.subtipo = ev.subtipo
             or (x.subtipo in ('marcado', 'pedido') and ev.subtipo in ('marcado', 'pedido'))));

notify pgrst, 'reload schema';

-- Conferência (rodar à mão):
-- select tipo, origem, count(*) from public.lead_evento group by 1, 2 order by 1, 2;
--   -- etapa = fato_lead_etapa inteira; interacao = crm_interacao com negócio
-- select * from public.lead_evento where lead_id = '<negócio>' order by ocorrida_em desc, criado_em desc;
-- select has_table_privilege('authenticated', 'public.lead_evento', 'update');   -- false
--
-- Para desfazer: drop dos gatilhos trg_lead_evento_da_tela, trg_lead_etapa_historico,
-- trg_lead_historico, trg_crm_compromisso_z_historico e trg_crm_interacao_historico;
-- drop das funções public.lead_evento_da_tela, lead_evento_da_etapa,
-- lead_evento_dos_campos, lead_evento_do_compromisso e lead_evento_da_interacao
-- e das private rotulo_do_perfil, autor_por_usuario, autor_agora,
-- historico_origem e historico_motivo_perda; e drop table public.lead_evento
-- (leva o histórico junto: o que não veio do passado não volta).

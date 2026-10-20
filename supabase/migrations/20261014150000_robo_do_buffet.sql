-- Robô do buffet: o perfil e o que ele sabe (14/10/2026).
--
-- Primeira peça do robô de atendimento do WhatsApp. Pedido da dona: cada
-- buffet tem o próprio número e o robô tem de falar como AQUELE buffet (nome,
-- um pouco da história, o que faz e o que não faz), sem nunca confundir um
-- buffet com outro, e tem de ir aprendendo. O que um buffet ensina vale só
-- para ele.
--
-- Duas tabelas, as duas presas ao buffet por empresa_id:
--   robo_perfil       uma linha por buffet: quem o buffet é, como o robô fala;
--   robo_conhecimento perguntas e respostas do buffet. A equipe sugere (da
--                     conversa, ou corrigindo o robô) e quem administra as
--                     conversas aprova antes de o robô usar. Sugestão não vale
--                     até ser aprovada: um erro da equipe não vira regra para
--                     todo cliente.
--
-- Isolamento: a tela só lê o próprio buffet (private.empresa_conversas, o
-- mesmo das conversas) e grava só pelas RPCs, que tiram o buffet de quem
-- chama, nunca de um parâmetro. O robô (servidor) vai ler pelo buffet do
-- número que recebeu a mensagem, nunca pelo que o cliente escreve.
--
-- A disponibilidade de datas e os cardápios com preço NÃO moram aqui: o robô
-- consulta o sistema (agenda, operações, cardápios) na hora.
set local lock_timeout = '5s';

-- ═══════════════════════════════════════════════════════════════════════════
-- 0. O QUE ESTA MIGRAÇÃO PRESSUPÕE
-- ═══════════════════════════════════════════════════════════════════════════
do $pre$
declare
  _falta text[] := array[]::text[];
begin
  if to_regclass('public.whatsapp_conversa') is null
     or to_regprocedure('private.empresa_conversas()') is null
     or to_regprocedure('private.nivel_conversas()') is null then
    _falta := _falta || '20260930200000_central_conversas_espelho'::text;
  end if;
  if to_regprocedure('public.crm_touch()') is null then
    _falta := _falta || '20260803121000_crm_clientes_fornecedores (public.crm_touch)'::text;
  end if;
  if cardinality(_falta) > 0 then
    raise exception 'Aplique antes: %', array_to_string(_falta, '; ');
  end if;
end
$pre$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. O PERFIL
-- ═══════════════════════════════════════════════════════════════════════════
-- Tudo texto livre e opcional: o buffet escreve do jeito dele e o robô lê.
-- Os limites de tamanho seguram o texto que vai para o robô a cada mensagem
-- (custo e tempo de resposta).
create table if not exists public.robo_perfil (
  empresa_id          uuid primary key references public.empresa(id) on delete cascade,
  nome_do_assistente  text,
  nome_do_buffet      text,
  historia            text,
  jeito_de_falar      text,
  usa_emoji           boolean not null default true,
  endereco            text,
  regiao_atendida     text,
  tipos_de_evento     text,
  capacidade          text,
  horario_atendimento text,
  diferenciais        text,
  nao_fazemos         text,
  atualizado_por      uuid references auth.users(id) on delete set null,
  criado_em           timestamptz not null default now(),
  atualizado_em       timestamptz not null default now(),
  constraint robo_perfil_tamanhos check (
        char_length(coalesce(nome_do_assistente, '')) <= 40
    and char_length(coalesce(nome_do_buffet, '')) <= 80
    and char_length(coalesce(historia, '')) <= 1500
    and char_length(coalesce(jeito_de_falar, '')) <= 500
    and char_length(coalesce(endereco, '')) <= 300
    and char_length(coalesce(regiao_atendida, '')) <= 500
    and char_length(coalesce(tipos_de_evento, '')) <= 500
    and char_length(coalesce(capacidade, '')) <= 300
    and char_length(coalesce(horario_atendimento, '')) <= 300
    and char_length(coalesce(diferenciais, '')) <= 1000
    and char_length(coalesce(nao_fazemos, '')) <= 500)
);

comment on table public.robo_perfil is
  'Quem o buffet é para o robô de atendimento do WhatsApp: uma linha por buffet. Grava só por public.robo_salvar_perfil.';

drop trigger if exists trg_robo_perfil_touch on public.robo_perfil;
create trigger trg_robo_perfil_touch before update on public.robo_perfil
  for each row execute function public.crm_touch();

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. O QUE O ROBÔ SABE
-- ═══════════════════════════════════════════════════════════════════════════
-- situacao: sugerido (espera aprovação), aprovado (o robô usa), recusado
-- (fica guardado para não ser sugerido de novo sem ninguém ver).
-- origem: manual (quem administra escreveu), equipe (resposta da equipe numa
-- conversa), correcao (a equipe corrigiu o que o robô ia dizer).
create table if not exists public.robo_conhecimento (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references public.empresa(id) on delete cascade,
  pergunta      text not null,
  resposta      text not null,
  situacao      text not null default 'sugerido',
  origem        text not null default 'manual',
  conversa_id   uuid references public.whatsapp_conversa(id) on delete set null,
  criado_por    uuid references auth.users(id) on delete set null,
  decidido_por  uuid references auth.users(id) on delete set null,
  decidido_em   timestamptz,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint robo_conhecimento_situacao_check check (situacao in ('sugerido', 'aprovado', 'recusado')),
  constraint robo_conhecimento_origem_check check (origem in ('manual', 'equipe', 'correcao')),
  constraint robo_conhecimento_pergunta check (char_length(btrim(pergunta)) between 3 and 300),
  constraint robo_conhecimento_resposta check (char_length(btrim(resposta)) between 1 and 1000)
);

create index if not exists idx_robo_conhecimento_empresa
  on public.robo_conhecimento (empresa_id, situacao, criado_em desc);

comment on table public.robo_conhecimento is
  'Perguntas e respostas de um buffet para o robô. Só as aprovadas valem para o robô. Grava só pelas RPCs robo_*.';

drop trigger if exists trg_robo_conhecimento_touch on public.robo_conhecimento;
create trigger trg_robo_conhecimento_touch before update on public.robo_conhecimento
  for each row execute function public.crm_touch();

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. LEITURA PELA TELA
-- ═══════════════════════════════════════════════════════════════════════════
-- Quem vê as conversas do buffet vê o perfil e o que o robô sabe (é o que o
-- robô vai dizer em nome do buffet). Escrever: nenhum grant, só as RPCs.
alter table public.robo_perfil enable row level security;
alter table public.robo_conhecimento enable row level security;

drop policy if exists robo_perfil_leitura on public.robo_perfil;
create policy robo_perfil_leitura on public.robo_perfil for select to authenticated
  using (empresa_id = (select private.empresa_conversas()));

drop policy if exists robo_conhecimento_leitura on public.robo_conhecimento;
create policy robo_conhecimento_leitura on public.robo_conhecimento for select to authenticated
  using (empresa_id = (select private.empresa_conversas()));

revoke all on public.robo_perfil, public.robo_conhecimento from anon, authenticated;
grant select on public.robo_perfil, public.robo_conhecimento to authenticated;
grant all on public.robo_perfil, public.robo_conhecimento to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. AS RPCs
-- ═══════════════════════════════════════════════════════════════════════════
-- O buffet é sempre o de quem chama. Mudar o perfil e decidir o que o robô
-- sabe: só quem administra as conversas. Sugerir: quem responde ou administra.

-- O texto da tela: espaços das pontas fora e vazio vira nulo.
create or replace function private.robo_texto(p jsonb, p_chave text)
returns text
language sql
immutable
set search_path to ''
as $fn$
  select nullif(btrim(p ->> p_chave), '');
$fn$;

revoke execute on function private.robo_texto(jsonb, text) from public, anon, authenticated;

-- Grava o perfil inteiro de uma vez (a tela manda todos os campos). Chave fora
-- da lista é ignorada.
create or replace function public.robo_salvar_perfil(p_perfil jsonb)
returns void
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_empresa uuid := private.empresa_conversas();
begin
  if v_empresa is null or private.nivel_conversas() <> 'administra' then
    raise exception 'Só quem administra as conversas do buffet muda o perfil do robô'
      using errcode = 'insufficient_privilege';
  end if;
  if p_perfil is null or jsonb_typeof(p_perfil) <> 'object' then
    raise exception 'Perfil inválido' using errcode = 'invalid_parameter_value';
  end if;

  insert into public.robo_perfil as r (
    empresa_id, nome_do_assistente, nome_do_buffet, historia, jeito_de_falar, usa_emoji,
    endereco, regiao_atendida, tipos_de_evento, capacidade, horario_atendimento,
    diferenciais, nao_fazemos, atualizado_por)
  values (
    v_empresa,
    private.robo_texto(p_perfil, 'nome_do_assistente'),
    private.robo_texto(p_perfil, 'nome_do_buffet'),
    private.robo_texto(p_perfil, 'historia'),
    private.robo_texto(p_perfil, 'jeito_de_falar'),
    coalesce((p_perfil ->> 'usa_emoji')::boolean, true),
    private.robo_texto(p_perfil, 'endereco'),
    private.robo_texto(p_perfil, 'regiao_atendida'),
    private.robo_texto(p_perfil, 'tipos_de_evento'),
    private.robo_texto(p_perfil, 'capacidade'),
    private.robo_texto(p_perfil, 'horario_atendimento'),
    private.robo_texto(p_perfil, 'diferenciais'),
    private.robo_texto(p_perfil, 'nao_fazemos'),
    auth.uid())
  on conflict (empresa_id) do update set
    nome_do_assistente  = excluded.nome_do_assistente,
    nome_do_buffet      = excluded.nome_do_buffet,
    historia            = excluded.historia,
    jeito_de_falar      = excluded.jeito_de_falar,
    usa_emoji           = excluded.usa_emoji,
    endereco            = excluded.endereco,
    regiao_atendida     = excluded.regiao_atendida,
    tipos_de_evento     = excluded.tipos_de_evento,
    capacidade          = excluded.capacidade,
    horario_atendimento = excluded.horario_atendimento,
    diferenciais        = excluded.diferenciais,
    nao_fazemos         = excluded.nao_fazemos,
    atualizado_por      = excluded.atualizado_por;
end;
$fn$;

revoke execute on function public.robo_salvar_perfil(jsonb) from public, anon;
grant execute on function public.robo_salvar_perfil(jsonb) to authenticated;

-- Quantas respostas aprovadas um buffet pode ter: todas vão para o robô a
-- cada mensagem, então o limite segura custo e tempo de resposta.
create or replace function private.robo_limite_conhecimento()
returns integer
language sql
immutable
set search_path to ''
as $fn$ select 300 $fn$;

revoke execute on function private.robo_limite_conhecimento() from public, anon, authenticated;

-- Quem administra escreve ou corrige uma resposta. Nova já nasce aprovada (foi
-- quem aprova que escreveu). Editar não muda a situação: corrigir uma
-- sugestão não a aprova sozinho. Devolve o id.
create or replace function public.robo_salvar_conhecimento(p_id uuid, p_pergunta text, p_resposta text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_empresa uuid := private.empresa_conversas();
  v_id      uuid;
begin
  if v_empresa is null or private.nivel_conversas() <> 'administra' then
    raise exception 'Só quem administra as conversas do buffet muda o que o robô sabe'
      using errcode = 'insufficient_privilege';
  end if;

  if p_id is null then
    if (select count(*) from public.robo_conhecimento k
         where k.empresa_id = v_empresa and k.situacao = 'aprovado') >= private.robo_limite_conhecimento() then
      raise exception 'O robô já sabe % respostas, o máximo. Apague as que não servem mais', private.robo_limite_conhecimento()
        using errcode = 'check_violation';
    end if;
    insert into public.robo_conhecimento (empresa_id, pergunta, resposta, situacao, origem, criado_por, decidido_por, decidido_em)
    values (v_empresa, btrim(p_pergunta), btrim(p_resposta), 'aprovado', 'manual', auth.uid(), auth.uid(), now())
    returning id into v_id;
  else
    update public.robo_conhecimento k
       set pergunta = btrim(p_pergunta),
           resposta = btrim(p_resposta)
     where k.id = p_id
       and k.empresa_id = v_empresa
    returning k.id into v_id;
    if v_id is null then
      raise exception 'Resposta não encontrada' using errcode = 'no_data_found';
    end if;
  end if;
  return v_id;
end;
$fn$;

revoke execute on function public.robo_salvar_conhecimento(uuid, text, text) from public, anon;
grant execute on function public.robo_salvar_conhecimento(uuid, text, text) to authenticated;

-- A equipe sugere o que o robô deveria saber. Nasce sugerido e só vale
-- depois de aprovado. A conversa, quando vem, tem de ser do mesmo buffet.
create or replace function public.robo_sugerir_conhecimento(
  p_pergunta text, p_resposta text, p_conversa uuid default null, p_origem text default 'equipe')
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_empresa uuid := private.empresa_conversas();
  v_id      uuid;
begin
  if v_empresa is null or private.nivel_conversas() not in ('responde', 'administra') then
    raise exception 'Só quem responde as conversas do buffet sugere o que o robô deve saber'
      using errcode = 'insufficient_privilege';
  end if;
  if coalesce(p_origem, '') not in ('equipe', 'correcao') then
    raise exception 'Origem inválida' using errcode = 'invalid_parameter_value';
  end if;
  if p_conversa is not null
     and not exists (select 1 from public.whatsapp_conversa c where c.id = p_conversa and c.empresa_id = v_empresa) then
    raise exception 'Conversa não encontrada' using errcode = 'no_data_found';
  end if;

  insert into public.robo_conhecimento (empresa_id, pergunta, resposta, situacao, origem, conversa_id, criado_por)
  values (v_empresa, btrim(p_pergunta), btrim(p_resposta), 'sugerido', p_origem, p_conversa, auth.uid())
  returning id into v_id;
  return v_id;
end;
$fn$;

revoke execute on function public.robo_sugerir_conhecimento(text, text, uuid, text) from public, anon;
grant execute on function public.robo_sugerir_conhecimento(text, text, uuid, text) to authenticated;

-- Aprovar ou recusar uma sugestão. Só sugestão: o que já foi decidido se
-- muda editando ou apagando.
create or replace function public.robo_decidir_conhecimento(p_id uuid, p_aprovar boolean)
returns void
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_empresa uuid := private.empresa_conversas();
begin
  if v_empresa is null or private.nivel_conversas() <> 'administra' then
    raise exception 'Só quem administra as conversas do buffet aprova o que o robô aprende'
      using errcode = 'insufficient_privilege';
  end if;
  if p_aprovar is null then
    raise exception 'Diga se aprova ou recusa' using errcode = 'invalid_parameter_value';
  end if;
  if p_aprovar and (select count(*) from public.robo_conhecimento k
                     where k.empresa_id = v_empresa and k.situacao = 'aprovado') >= private.robo_limite_conhecimento() then
    raise exception 'O robô já sabe % respostas, o máximo. Apague as que não servem mais', private.robo_limite_conhecimento()
      using errcode = 'check_violation';
  end if;

  update public.robo_conhecimento k
     set situacao     = case when p_aprovar then 'aprovado' else 'recusado' end,
         decidido_por = auth.uid(),
         decidido_em  = now()
   where k.id = p_id
     and k.empresa_id = v_empresa
     and k.situacao = 'sugerido';
  if not found then
    raise exception 'Sugestão não encontrada ou já decidida' using errcode = 'no_data_found';
  end if;
end;
$fn$;

revoke execute on function public.robo_decidir_conhecimento(uuid, boolean) from public, anon;
grant execute on function public.robo_decidir_conhecimento(uuid, boolean) to authenticated;

create or replace function public.robo_apagar_conhecimento(p_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_empresa uuid := private.empresa_conversas();
begin
  if v_empresa is null or private.nivel_conversas() <> 'administra' then
    raise exception 'Só quem administra as conversas do buffet apaga o que o robô sabe'
      using errcode = 'insufficient_privilege';
  end if;
  delete from public.robo_conhecimento k where k.id = p_id and k.empresa_id = v_empresa;
  if not found then
    raise exception 'Resposta não encontrada' using errcode = 'no_data_found';
  end if;
end;
$fn$;

revoke execute on function public.robo_apagar_conhecimento(uuid) from public, anon;
grant execute on function public.robo_apagar_conhecimento(uuid) to authenticated;

notify pgrst, 'reload schema';

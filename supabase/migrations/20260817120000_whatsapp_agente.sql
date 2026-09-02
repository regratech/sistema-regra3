-- ════════════════════════════════════════════════════════════════════════════
-- Agente WhatsApp — instância, vínculos, conversas e mensagens (fase 1)
-- ════════════════════════════════════════════════════════════════════════════
-- Quatro tabelas no schema `public` para o agente de WhatsApp (Evolution API +
-- n8n como transporte, Edge Functions como cérebro):
--
--   whatsapp_instancia  a conexão com a Evolution + configuração do agente
--   whatsapp_vinculo    telefones da equipe autorizados (modo gestor)
--   whatsapp_conversa   uma thread por telefone na instância (gestor|atendimento)
--   whatsapp_mensagem   cada turno da conversa (+ ferramentas e tokens)
--
-- O canal WhatsApp NÃO tem JWT de usuário: as Edge Functions do agente usam
-- service_role (bypassa RLS) e TODO acesso a dado de negócio é escopado por
-- `empresa_id` resolvido a partir do vínculo/instância, em código versionado
-- (decisão de 17/08/2026, registrada em docs/AGENTE-WHATSAPP.md). O RLS aqui
-- serve ao painel /admin: só o admin da plataforma enxerga e edita estas
-- tabelas pelo front.
--
-- `empresa_id` nulo na instância = instância global da plataforma (número da
-- Regra 3); os leads do modo atendimento dela caem na empresa configurada em
-- `empresa_atendimento_id`. Multi-instância (número por buffet) fica suportado
-- pelo schema para o futuro.

-- ── Instância ───────────────────────────────────────────────────────────────
create table if not exists public.whatsapp_instancia (
  id                     uuid primary key default gen_random_uuid(),
  empresa_id             uuid references public.empresa(id) on delete set null,
  empresa_atendimento_id uuid references public.empresa(id),
  instance_name          text not null unique,          -- nome na Evolution (ex.: 'regra3')
  apelido                text not null default 'Principal',
  telefone               text,                          -- número conectado (preenchido no status)
  status                 text not null default 'desconectada',
  status_em              timestamptz,                   -- quando o status foi checado
  agente_ativo           boolean not null default false,-- liga/desliga o agente todo
  atendimento_ativo      boolean not null default false,-- responder números desconhecidos (leads)
  nome_agente            text not null default 'Assistente Regra 3',
  instrucoes_extra       text,                          -- tom de voz/orientações extras do prompt
  notificacoes           jsonb not null default '{"agenda_diaria": true, "contas_a_vencer": true, "leads_parados": true, "dias_lead_parado": 3}',
  criado_em              timestamptz not null default now(),
  atualizado_em          timestamptz not null default now(),
  constraint whatsapp_instancia_status_check check (status in (
    'desconectada', 'conectando', 'conectada', 'erro'
  ))
);

-- ── Vínculos: telefones da equipe autorizados a usar o modo gestor ──────────
-- Telefone só dígitos com DDI (ex.: 5511999999999). É a chave de identificação
-- do canal: quem chega por um telefone vinculado e ativo entra como gestor da
-- empresa do vínculo; os demais caem no modo atendimento.
create table if not exists public.whatsapp_vinculo (
  id                   uuid primary key default gen_random_uuid(),
  empresa_id           uuid not null references public.empresa(id) on delete cascade,
  user_id              uuid references auth.users(id) on delete set null,
  telefone             text not null unique,
  nome                 text not null,
  papel                text not null default 'gestor',  -- gestor: todas as tools; equipe: só consulta
  recebe_notificacoes  boolean not null default true,
  ativo                boolean not null default true,
  criado_em            timestamptz not null default now(),
  atualizado_em        timestamptz not null default now(),
  constraint whatsapp_vinculo_telefone_check check (telefone ~ '^[0-9]{10,15}$'),
  constraint whatsapp_vinculo_papel_check check (papel in ('gestor', 'equipe'))
);

-- Digest de notificações agrupa vínculos ativos por empresa.
create index if not exists idx_whatsapp_vinculo_empresa
  on public.whatsapp_vinculo (empresa_id) where ativo;

-- ── Conversas ───────────────────────────────────────────────────────────────
create table if not exists public.whatsapp_conversa (
  id             uuid primary key default gen_random_uuid(),
  instancia_id   uuid not null references public.whatsapp_instancia(id) on delete cascade,
  telefone       text not null,
  nome_contato   text,
  modo           text not null,
  empresa_id     uuid references public.empresa(id),
  lead_id        uuid references public.fato_lead(id) on delete set null,
  transferida_em timestamptz,                 -- quando pediu atendimento humano
  encerrada_em   timestamptz,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  constraint whatsapp_conversa_modo_check check (modo in ('gestor', 'atendimento'))
);

-- No máximo UMA conversa aberta por telefone em cada instância: a Edge Function
-- busca/reaproveita a aberta e encerra por inatividade (>24h) antes de criar outra.
create unique index if not exists idx_whatsapp_conversa_aberta
  on public.whatsapp_conversa (instancia_id, telefone) where encerrada_em is null;

-- ── Mensagens ───────────────────────────────────────────────────────────────
-- Sem atualizado_em: mensagens são imutáveis. `ferramentas` loga as tool calls
-- do turno ([{nome, argumentos, resultado_resumo}]) — guarda-corpo da decisão
-- de permitir escrita pelo agente.
create table if not exists public.whatsapp_mensagem (
  id             uuid primary key default gen_random_uuid(),
  conversa_id    uuid not null references public.whatsapp_conversa(id) on delete cascade,
  papel          text not null,
  conteudo       text not null,
  ferramentas    jsonb,
  tokens_entrada integer,
  tokens_saida   integer,
  modelo         text,
  wa_message_id  text,
  criado_em      timestamptz not null default now(),
  constraint whatsapp_mensagem_papel_check check (papel in ('user', 'assistant', 'sistema'))
);

create index if not exists idx_whatsapp_mensagem_conversa
  on public.whatsapp_mensagem (conversa_id, criado_em);

-- ── Triggers de atualizado_em ───────────────────────────────────────────────
drop trigger if exists trg_whatsapp_instancia_touch on public.whatsapp_instancia;
create trigger trg_whatsapp_instancia_touch before update on public.whatsapp_instancia
  for each row execute function public.crm_touch();

drop trigger if exists trg_whatsapp_vinculo_touch on public.whatsapp_vinculo;
create trigger trg_whatsapp_vinculo_touch before update on public.whatsapp_vinculo
  for each row execute function public.crm_touch();

drop trigger if exists trg_whatsapp_conversa_touch on public.whatsapp_conversa;
create trigger trg_whatsapp_conversa_touch before update on public.whatsapp_conversa
  for each row execute function public.crm_touch();

-- ── RLS ─────────────────────────────────────────────────────────────────────
-- Uma política só por tabela: admin da plataforma faz tudo (é quem opera o
-- painel /admin). As Edge Functions entram por service_role, que bypassa RLS —
-- por isso o escopo por empresa_id é obrigatório no código delas. Predicados
-- em (select ...) pelo mesmo motivo de 20260730110000_rls_initplan_otimizacao.
do $$
declare t text;
begin
  foreach t in array array[
    'whatsapp_instancia', 'whatsapp_vinculo', 'whatsapp_conversa', 'whatsapp_mensagem'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists wa_admin on public.%I', t);
    execute format(
      'create policy wa_admin on public.%I for all to authenticated
         using ((select private.e_admin()))
         with check ((select private.e_admin()))', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);
    -- Canal sem sessão anônima legítima: nada para `anon` (nem o que os
    -- default privileges do Supabase possam ter concedido na criação).
    execute format('revoke all on public.%I from anon', t);
  end loop;
end;
$$;

-- ── Seed: a instância global da plataforma ──────────────────────────────────
-- `instance_name` é unique: rodar de novo não duplica.
insert into public.whatsapp_instancia (instance_name, apelido)
values ('regra3', 'Regra 3 — número principal')
on conflict do nothing;

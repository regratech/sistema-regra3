-- ════════════════════════════════════════════════════════════════════════════
-- CRM — Clientes, Fornecedores/Parceiros, Contatos, Interações e Funil
-- ════════════════════════════════════════════════════════════════════════════
-- Expande as dimensões que já existiam (cruas) no modelo fato/dimensão e cria
-- as tabelas que faltavam para o cadastro virar CRM de verdade: múltiplos
-- contatos por cliente, linha do tempo de interações e catálogo do fornecedor.

-- ── Clientes ────────────────────────────────────────────────────────────────
alter table public.dim_cliente
  add column if not exists tipo_pessoa               text not null default 'pf',
  add column if not exists razao_social              text,
  add column if not exists documento                 text,
  add column if not exists inscricao_estadual        text,
  add column if not exists data_nascimento           date,
  add column if not exists telefone_alt              text,
  add column if not exists instagram                 text,
  add column if not exists cep                       text,
  add column if not exists logradouro                text,
  add column if not exists numero                    text,
  add column if not exists complemento               text,
  add column if not exists bairro                    text,
  add column if not exists cidade                    text,
  add column if not exists uf                        text,
  add column if not exists indicado_por_cliente_id   uuid references public.dim_cliente(id) on delete set null,
  add column if not exists indicado_por_parceiro_id  uuid references public.dim_fornecedor(id) on delete set null,
  add column if not exists responsavel_usuario_id    uuid references public.usuario(id) on delete set null,
  add column if not exists status                    text not null default 'lead',
  add column if not exists tags                      text[] not null default '{}',
  add column if not exists restricoes_alimentares    text,
  add column if not exists preferencias              text,
  add column if not exists observacoes               text,
  add column if not exists consentimento_contato     boolean not null default false,
  add column if not exists consentimento_contato_em  timestamptz,
  add column if not exists consentimento_imagem      boolean not null default false,
  add column if not exists consentimento_imagem_em   timestamptz,
  add column if not exists ativo                     boolean not null default true,
  add column if not exists atualizado_em             timestamptz not null default now();

alter table public.dim_cliente drop constraint if exists dim_cliente_tipo_pessoa_check;
alter table public.dim_cliente add  constraint dim_cliente_tipo_pessoa_check
  check (tipo_pessoa in ('pf', 'pj'));

alter table public.dim_cliente drop constraint if exists dim_cliente_status_check;
alter table public.dim_cliente add  constraint dim_cliente_status_check
  check (status in ('lead', 'negociacao', 'ativo', 'ex_cliente', 'perdido'));

alter table public.dim_cliente drop constraint if exists dim_cliente_origem_check;
alter table public.dim_cliente add  constraint dim_cliente_origem_check
  check (origem is null or origem in (
    'instagram', 'google', 'site', 'whatsapp', 'indicacao_cliente',
    'indicacao_parceiro', 'feira', 'ex_cliente', 'passou_na_porta', 'outro'
  ));

create index if not exists idx_cliente_empresa_nome on public.dim_cliente (empresa_id, nome);
create index if not exists idx_cliente_telefone     on public.dim_cliente (empresa_id, telefone);
create index if not exists idx_cliente_documento    on public.dim_cliente (empresa_id, documento);

-- Contatos do cliente: em casamento se fala com 4 pessoas e se cobra de uma quinta.
create table if not exists public.cliente_contato (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresa(id) on delete cascade,
  cliente_id  uuid not null references public.dim_cliente(id) on delete cascade,
  nome        text not null,
  papel       text,
  telefone    text,
  email       text,
  principal   boolean not null default false,
  observacoes text,
  criado_em   timestamptz not null default now()
);
create index if not exists idx_cliente_contato_cliente on public.cliente_contato (cliente_id);

-- ── Linha do tempo: é o que separa "cadastro" de CRM ────────────────────────
create table if not exists public.crm_interacao (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresa(id) on delete cascade,
  cliente_id     uuid references public.dim_cliente(id) on delete cascade,
  fornecedor_id  uuid references public.dim_fornecedor(id) on delete cascade,
  lead_id        uuid references public.fato_lead(id) on delete cascade,
  tipo           text not null default 'nota',
  descricao      text not null,
  ocorrida_em    timestamptz not null default now(),
  usuario_id     uuid references public.usuario(id) on delete set null,
  proxima_acao   text,
  proxima_acao_em date,
  criado_em      timestamptz not null default now(),
  constraint crm_interacao_tipo_check check (tipo in (
    'ligacao', 'whatsapp', 'email', 'visita', 'degustacao', 'proposta', 'reuniao', 'nota'
  )),
  constraint crm_interacao_alvo_check check (
    num_nonnulls(cliente_id, fornecedor_id, lead_id) >= 1
  )
);
create index if not exists idx_interacao_cliente    on public.crm_interacao (cliente_id, ocorrida_em desc);
create index if not exists idx_interacao_fornecedor on public.crm_interacao (fornecedor_id, ocorrida_em desc);
create index if not exists idx_interacao_lead       on public.crm_interacao (lead_id, ocorrida_em desc);
create index if not exists idx_interacao_proxima    on public.crm_interacao (empresa_id, proxima_acao_em)
  where proxima_acao_em is not null;

-- ── Fornecedores e parceiros ────────────────────────────────────────────────
-- `tipo = 'parceiro'` + `indica_clientes` cobrem o cerimonialista/decorador:
-- você contrata ele E ele te manda cliente, sem precisar de cadastro duplicado.
alter table public.dim_fornecedor
  add column if not exists tipo                    text not null default 'insumo',
  add column if not exists categoria               text,
  add column if not exists indica_clientes         boolean not null default false,
  add column if not exists razao_social            text,
  add column if not exists cpf                     text,
  add column if not exists inscricao_estadual      text,
  add column if not exists email                   text,
  add column if not exists contato_nome            text,
  add column if not exists contato_telefone        text,
  add column if not exists contato_email           text,
  add column if not exists financeiro_nome         text,
  add column if not exists financeiro_telefone     text,
  add column if not exists financeiro_email        text,
  add column if not exists prazo_pagamento_dias    integer,
  add column if not exists forma_pagamento         text,
  add column if not exists pix_chave               text,
  add column if not exists banco                   text,
  add column if not exists agencia                 text,
  add column if not exists conta                   text,
  add column if not exists pedido_minimo           numeric,
  add column if not exists valor_frete             numeric,
  add column if not exists dias_entrega            text[] not null default '{}',
  add column if not exists horario_entrega         text,
  add column if not exists cep                     text,
  add column if not exists logradouro              text,
  add column if not exists numero                  text,
  add column if not exists bairro                  text,
  add column if not exists cidade                  text,
  add column if not exists uf                      text,
  add column if not exists avaliacao_pontualidade  numeric,
  add column if not exists avaliacao_qualidade     numeric,
  add column if not exists avaliacao_preco         numeric,
  add column if not exists observacoes             text,
  add column if not exists criado_em               timestamptz not null default now(),
  add column if not exists atualizado_em           timestamptz not null default now();

alter table public.dim_fornecedor drop constraint if exists dim_fornecedor_tipo_check;
alter table public.dim_fornecedor add  constraint dim_fornecedor_tipo_check
  check (tipo in ('insumo', 'servico', 'terceiro_evento', 'parceiro'));

create index if not exists idx_fornecedor_empresa_tipo on public.dim_fornecedor (empresa_id, tipo);
create index if not exists idx_fornecedor_empresa_nome on public.dim_fornecedor (empresa_id, nome);

-- Alvará sanitário e licenças com validade: a vigilância cobra a procedência do buffet.
create table if not exists public.fornecedor_documento (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references public.empresa(id) on delete cascade,
  fornecedor_id uuid not null references public.dim_fornecedor(id) on delete cascade,
  tipo          text not null default 'outro',
  numero        text,
  validade      date,
  arquivo_url   text,
  observacoes   text,
  criado_em     timestamptz not null default now(),
  constraint fornecedor_documento_tipo_check check (tipo in (
    'alvara_sanitario', 'licenca', 'contrato', 'certidao', 'outro'
  ))
);
create index if not exists idx_forn_doc_fornecedor on public.fornecedor_documento (fornecedor_id);
create index if not exists idx_forn_doc_validade   on public.fornecedor_documento (empresa_id, validade)
  where validade is not null;

-- Catálogo por fornecedor: base da cotação comparativa do Módulo 6.
create table if not exists public.fornecedor_insumo (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references public.empresa(id) on delete cascade,
  fornecedor_id uuid not null references public.dim_fornecedor(id) on delete cascade,
  insumo_id     uuid not null references public.dim_insumo(id) on delete cascade,
  preco         numeric,
  unidade       text,
  preferencial  boolean not null default false,
  atualizado_em timestamptz not null default now(),
  unique (fornecedor_id, insumo_id)
);

-- ── Funil (kanban) ──────────────────────────────────────────────────────────
alter table public.fato_lead
  add column if not exists titulo                 text,
  add column if not exists valor_estimado         numeric,
  add column if not exists responsavel_usuario_id uuid references public.usuario(id) on delete set null,
  add column if not exists local_evento           text,
  add column if not exists observacoes            text,
  add column if not exists ordem                  integer not null default 0,
  add column if not exists etapa_alterada_em      timestamptz not null default now(),
  add column if not exists atualizado_em          timestamptz not null default now();

create index if not exists idx_lead_empresa_etapa on public.fato_lead (empresa_id, etapa_funil, ordem);

-- ── Triggers de auditoria leve ──────────────────────────────────────────────
create or replace function public.crm_touch()
returns trigger language plpgsql set search_path to '' as $$
begin
  new.atualizado_em = now();
  return new;
end;
$$;

-- "Dias parado na etapa" só é confiável se a data mudar quando a etapa muda.
create or replace function public.crm_lead_touch()
returns trigger language plpgsql set search_path to '' as $$
begin
  new.atualizado_em = now();
  if new.etapa_funil is distinct from old.etapa_funil then
    new.etapa_alterada_em = now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_cliente_touch on public.dim_cliente;
create trigger trg_cliente_touch before update on public.dim_cliente
  for each row execute function public.crm_touch();

drop trigger if exists trg_fornecedor_touch on public.dim_fornecedor;
create trigger trg_fornecedor_touch before update on public.dim_fornecedor
  for each row execute function public.crm_touch();

drop trigger if exists trg_lead_touch on public.fato_lead;
create trigger trg_lead_touch before update on public.fato_lead
  for each row execute function public.crm_lead_touch();

-- ── RLS ─────────────────────────────────────────────────────────────────────
-- Todo mundo da empresa lê; só quem tem perfil de edição escreve.
do $$
declare t text;
begin
  foreach t in array array[
    'dim_cliente', 'dim_fornecedor', 'fato_lead', 'dim_tipo_evento',
    'cliente_contato', 'crm_interacao', 'fornecedor_documento', 'fornecedor_insumo'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists tenant_isolation on public.%I', t);
    execute format('drop policy if exists crm_leitura on public.%I', t);
    execute format('drop policy if exists crm_escrita on public.%I', t);
    execute format(
      'create policy crm_leitura on public.%I for select to authenticated
         using (empresa_id = private.current_empresa_id())', t);
    execute format(
      'create policy crm_escrita on public.%I for all to authenticated
         using (empresa_id = private.current_empresa_id() and private.pode_editar_crm())
         with check (empresa_id = private.current_empresa_id() and private.pode_editar_crm())', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end;
$$;

-- ============================================================================
-- SISTEMA REGRA 3 — SCHEMA DO BANCO DE DADOS (Supabase / PostgreSQL)
-- Versão 1.0 — Modelo fato/dimensão conforme ERD no Miro
-- https://miro.com/app/board/uXjVH7TSZo0=/
--
-- COMO EXECUTAR: Supabase Dashboard → SQL Editor → New query → colar tudo → Run
--
-- Convenções:
--   * PK uuid com gen_random_uuid() | dinheiro numeric(12,2) | qtde numeric(12,3)
--   * empresa_id em TODAS as tabelas de negócio (denormalização intencional
--     para isolamento multi-tenant via RLS com performance)
--   * dim_* = cadastros/mestres | fato_* = transações mensuráveis
-- ============================================================================

-- ============================================================
-- 1. CORE / TENANT
-- ============================================================

create table public.empresa (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null,
  cnpj        text unique,
  plano       text not null default 'essencial'
              check (plano in ('essencial','profissional','premium')),
  criada_em   timestamptz not null default now()
);

create table public.unidade (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresa(id) on delete restrict,
  nome        text not null,
  criada_em   timestamptz not null default now()
);
create index idx_unidade_empresa on public.unidade(empresa_id);

create table public.usuario (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references public.empresa(id) on delete restrict,
  auth_user_id  uuid unique references auth.users(id) on delete set null,
  nome          text not null,
  perfil        text not null default 'operacional'
                check (perfil in ('dono','gerente','comercial','cozinha','logistica','financeiro','operacional')),
  criado_em     timestamptz not null default now()
);
create index idx_usuario_empresa on public.usuario(empresa_id);

-- Dimensão calendário (global, compartilhada entre tenants)
create table public.dim_tempo (
  data        date primary key,
  ano         int not null,
  mes         int not null,
  dia         int not null,
  dia_semana  int not null,          -- 0=domingo … 6=sábado
  eh_fim_de_semana boolean not null,
  eh_feriado  boolean not null default false
);

create table public.dim_espaco (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresa(id) on delete restrict,
  unidade_id  uuid not null references public.unidade(id) on delete restrict,
  nome        text not null,
  capacidade  int
);
create index idx_espaco_unidade on public.dim_espaco(unidade_id);
create index idx_espaco_empresa on public.dim_espaco(empresa_id);

-- ============================================================
-- 2. PRECIFICAÇÃO (dimensões do método)
-- ============================================================

create table public.dim_tipo_evento (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null references public.empresa(id) on delete restrict,
  nome            text not null,   -- casamento, infantil, corporativo…
  duracao_h       numeric(4,1),
  margem_alvo_pct numeric(5,2)     -- margem de contribuição alvo (%)
);
create index idx_tipo_evento_empresa on public.dim_tipo_evento(empresa_id);

-- Categorias de cardápio (global — padrão do método Regra 3)
create table public.dim_categoria_cardapio (
  id     uuid primary key default gen_random_uuid(),
  nome   text not null unique,
  grupo  text not null check (grupo in ('alimento','bebida','gelo','descartavel'))
);

create table public.dim_per_capita (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null references public.empresa(id) on delete restrict,
  tipo_evento_id  uuid not null references public.dim_tipo_evento(id) on delete cascade,
  categoria_id    uuid not null references public.dim_categoria_cardapio(id) on delete restrict,
  gramas_pax      numeric(8,2),
  ml_pax          numeric(8,2),
  unique (tipo_evento_id, categoria_id)
);
create index idx_per_capita_empresa on public.dim_per_capita(empresa_id);
create index idx_per_capita_categoria on public.dim_per_capita(categoria_id);

create table public.dim_insumo (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null references public.empresa(id) on delete restrict,
  nome            text not null,
  categoria       text,             -- hortifrúti, proteínas, laticínios, bebidas…
  unid_compra     text not null default 'KG',   -- KG, UND, CX, LT, BDJ, PCT…
  unid_uso        text not null default 'G',    -- G, ML, UND…
  fator_conversao numeric(12,4) not null default 1000, -- 1 unid_compra = N unid_uso
  fator_correcao  numeric(6,3) not null default 1.0,   -- perda na limpeza/preparo (>= 1)
  custo_atual     numeric(12,4) not null default 0,    -- por unid_compra
  estoque_minimo  numeric(12,3) default 0,
  ativo           boolean not null default true
);
create index idx_insumo_empresa on public.dim_insumo(empresa_id);

create table public.dim_receita (
  id                 uuid primary key default gen_random_uuid(),
  empresa_id         uuid not null references public.empresa(id) on delete restrict,
  categoria_id       uuid not null references public.dim_categoria_cardapio(id) on delete restrict,
  nome               text not null,
  rendimento_porcoes int,
  peso_porcao_g      numeric(8,2),
  custo_porcao       numeric(12,4) not null default 0,  -- recalculado a partir dos insumos
  alergenicos        text,
  modo_preparo       text,
  foto_url           text,
  ativa              boolean not null default true
);
create index idx_receita_empresa on public.dim_receita(empresa_id);
create index idx_receita_categoria on public.dim_receita(categoria_id);

create table public.receita_insumo (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresa(id) on delete restrict,
  receita_id  uuid not null references public.dim_receita(id) on delete cascade,
  insumo_id   uuid not null references public.dim_insumo(id) on delete restrict,
  qtd_uso     numeric(12,3) not null,  -- na unid_uso do insumo
  unique (receita_id, insumo_id)
);
create index idx_receita_insumo_receita on public.receita_insumo(receita_id);
create index idx_receita_insumo_insumo on public.receita_insumo(insumo_id);

-- ============================================================
-- 3. CRM / COMERCIAL
-- ============================================================

create table public.dim_cliente (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresa(id) on delete restrict,
  nome        text not null,
  telefone    text,
  email       text,
  origem      text,   -- instagram, google, indicação, feira…
  criado_em   timestamptz not null default now(),
  unique (empresa_id, telefone)
);
create index idx_cliente_empresa on public.dim_cliente(empresa_id);

create table public.fato_lead (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null references public.empresa(id) on delete restrict,
  cliente_id      uuid not null references public.dim_cliente(id) on delete restrict,
  tipo_evento_id  uuid references public.dim_tipo_evento(id) on delete set null,
  etapa_funil     text not null default 'novo'
                  check (etapa_funil in ('novo','qualificado','visita','proposta','negociacao','fechado','perdido')),
  data_desejada   date,
  pax_estimado    int,
  motivo_perda    text,
  criado_em       timestamptz not null default now()
);
create index idx_lead_empresa_etapa on public.fato_lead(empresa_id, etapa_funil);
create index idx_lead_cliente on public.fato_lead(cliente_id);

create table public.fato_orcamento (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresa(id) on delete restrict,
  lead_id        uuid not null references public.fato_lead(id) on delete restrict,
  versao         int not null default 1,
  pax            int not null,
  custo_total    numeric(12,2) not null default 0,
  preco_minimo   numeric(12,2) not null default 0,
  preco_sugerido numeric(12,2) not null default 0,
  preco_final    numeric(12,2),
  status         text not null default 'rascunho'
                 check (status in ('rascunho','enviado','aceito','recusado','expirado')),
  criado_em      timestamptz not null default now(),
  unique (lead_id, versao)
);
create index idx_orcamento_empresa_status on public.fato_orcamento(empresa_id, status);
create index idx_orcamento_lead on public.fato_orcamento(lead_id);

create table public.orcamento_item (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null references public.empresa(id) on delete restrict,
  orcamento_id uuid not null references public.fato_orcamento(id) on delete cascade,
  receita_id   uuid references public.dim_receita(id) on delete set null,
  tipo         text not null default 'cardapio'
               check (tipo in ('cardapio','servico_adicional','pacote_bebidas','taxa')),
  descricao    text not null,
  qtd          numeric(12,3) not null default 1,
  valor_unit   numeric(12,2) not null default 0
);
create index idx_orcamento_item_orcamento on public.orcamento_item(orcamento_id);

create table public.fato_contrato (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null references public.empresa(id) on delete restrict,
  orcamento_id uuid not null unique references public.fato_orcamento(id) on delete restrict,
  cliente_id   uuid not null references public.dim_cliente(id) on delete restrict,
  valor_total  numeric(12,2) not null,
  assinado_em  timestamptz,
  status       text not null default 'pendente'
               check (status in ('pendente','assinado','aditivado','cancelado','concluido'))
);
create index idx_contrato_empresa_status on public.fato_contrato(empresa_id, status);
create index idx_contrato_cliente on public.fato_contrato(cliente_id);

create table public.contrato_parcela (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresa(id) on delete restrict,
  contrato_id uuid not null references public.fato_contrato(id) on delete cascade,
  num         int not null,
  vencimento  date not null,
  valor       numeric(12,2) not null,
  status      text not null default 'aberta'
              check (status in ('aberta','paga','atrasada','cancelada')),
  unique (contrato_id, num)
);
create index idx_parcela_empresa_venc on public.contrato_parcela(empresa_id, vencimento);
create index idx_parcela_contrato on public.contrato_parcela(contrato_id);

-- ============================================================
-- 4. EVENTOS / OPERAÇÃO
-- ============================================================

create table public.fato_evento (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null references public.empresa(id) on delete restrict,
  contrato_id     uuid references public.fato_contrato(id) on delete restrict,
  unidade_id      uuid not null references public.unidade(id) on delete restrict,
  tipo_evento_id  uuid not null references public.dim_tipo_evento(id) on delete restrict,
  espaco_id       uuid references public.dim_espaco(id) on delete set null,
  data            date not null references public.dim_tempo(data),
  pax_previsto    int not null,
  pax_realizado   int,
  status          text not null default 'confirmado'
                  check (status in ('confirmado','em_producao','realizado','fechado','cancelado'))
);
create index idx_evento_empresa_data on public.fato_evento(empresa_id, data);
create index idx_evento_contrato on public.fato_evento(contrato_id);
create index idx_evento_tipo on public.fato_evento(tipo_evento_id);
create index idx_evento_espaco on public.fato_evento(espaco_id);

-- Cardápio do evento: previsto × consumido × retorno (aba "Custo de Alimentos")
create table public.fato_evento_cardapio (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null references public.empresa(id) on delete restrict,
  evento_id         uuid not null references public.fato_evento(id) on delete cascade,
  receita_id        uuid not null references public.dim_receita(id) on delete restrict,
  qtd_prevista      numeric(12,3) not null default 0,
  g_previstas       numeric(12,2) not null default 0,
  g_consumidas      numeric(12,2),
  retorno_estoque_g numeric(12,2),
  custo_previsto    numeric(12,2) not null default 0,
  custo_real        numeric(12,2),
  unique (evento_id, receita_id)
);
create index idx_evento_cardapio_evento on public.fato_evento_cardapio(evento_id);
create index idx_evento_cardapio_receita on public.fato_evento_cardapio(receita_id);

-- ============================================================
-- 5. RH (dimensões antes do fato de escala)
-- ============================================================

create table public.dim_funcao_staff (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references public.empresa(id) on delete restrict,
  nome          text not null,      -- garçom, copeiro, cozinheiro, maître…
  razao_pax     int,                -- 1 profissional a cada N convidados
  diaria_padrao numeric(12,2) not null default 0
);
create index idx_funcao_empresa on public.dim_funcao_staff(empresa_id);

create table public.dim_colaborador (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null references public.empresa(id) on delete restrict,
  nome            text not null,
  tipo            text not null default 'freela' check (tipo in ('fixo','freela')),
  telefone        text,
  chave_pix       text,
  avaliacao_media numeric(3,2),
  status          text not null default 'ativo' check (status in ('ativo','inativo','bloqueado'))
);
create index idx_colaborador_empresa on public.dim_colaborador(empresa_id);

create table public.fato_evento_staff (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresa(id) on delete restrict,
  evento_id      uuid not null references public.fato_evento(id) on delete cascade,
  funcao_id      uuid not null references public.dim_funcao_staff(id) on delete restrict,
  colaborador_id uuid references public.dim_colaborador(id) on delete set null,
  diarias        int not null default 1,
  valor_diaria   numeric(12,2) not null,
  custo_total    numeric(12,2) generated always as (diarias * valor_diaria) stored,
  presente       boolean,
  nota_avaliacao int check (nota_avaliacao between 1 and 5)
);
create index idx_evento_staff_evento on public.fato_evento_staff(evento_id);
create index idx_evento_staff_colaborador on public.fato_evento_staff(colaborador_id);
create index idx_evento_staff_funcao on public.fato_evento_staff(funcao_id);

create table public.fato_evento_checklist (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresa(id) on delete restrict,
  evento_id      uuid not null references public.fato_evento(id) on delete cascade,
  responsavel_id uuid references public.usuario(id) on delete set null,
  etapa          text not null
                 check (etapa in ('d7','d1','montagem','servico','desmontagem','pos_evento')),
  item           text not null,
  concluido_em   timestamptz,
  foto_url       text
);
create index idx_checklist_evento on public.fato_evento_checklist(evento_id);

-- ============================================================
-- 6. LOGÍSTICA (checklist de louças e equipamentos)
-- ============================================================

create table public.dim_material (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null references public.empresa(id) on delete restrict,
  nome            text not null,     -- copo caldereta, taça, bandeja inox, rechaud…
  categoria       text,              -- copos/taças, bandejas, pratos, tecido, equipamento…
  indice_por_pax  numeric(8,3),      -- ex.: 0.6 copo caldereta por convidado
  valor_reposicao numeric(12,2) not null default 0,
  qtd_total       int not null default 0,
  ativo           boolean not null default true
);
create index idx_material_empresa on public.dim_material(empresa_id);

create table public.dim_veiculo (
  id         uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresa(id) on delete restrict,
  descricao  text not null,
  custo_km   numeric(8,2) not null default 0
);
create index idx_veiculo_empresa on public.dim_veiculo(empresa_id);

create table public.fato_romaneio (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references public.empresa(id) on delete restrict,
  evento_id     uuid not null references public.fato_evento(id) on delete cascade,
  veiculo_id    uuid references public.dim_veiculo(id) on delete set null,
  conferido_por uuid references public.usuario(id) on delete set null,
  tipo          text not null check (tipo in ('saida','retorno')),
  data          timestamptz not null default now(),
  unique (evento_id, tipo)
);
create index idx_romaneio_evento on public.fato_romaneio(evento_id);

create table public.fato_romaneio_item (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references public.empresa(id) on delete restrict,
  romaneio_id   uuid not null references public.fato_romaneio(id) on delete cascade,
  material_id   uuid not null references public.dim_material(id) on delete restrict,
  qtd_enviada   int not null default 0,
  qtd_retornada int,
  qtd_perdida   int,
  custo_perda   numeric(12,2),
  unique (romaneio_id, material_id)
);
create index idx_romaneio_item_romaneio on public.fato_romaneio_item(romaneio_id);
create index idx_romaneio_item_material on public.fato_romaneio_item(material_id);

-- ============================================================
-- 7. COMPRAS / ESTOQUE
-- ============================================================

create table public.dim_fornecedor (
  id                 uuid primary key default gen_random_uuid(),
  empresa_id         uuid not null references public.empresa(id) on delete restrict,
  nome               text not null,
  cnpj               text,
  telefone           text,
  prazo_entrega_dias int,
  avaliacao          numeric(3,2),
  ativo              boolean not null default true,
  unique (empresa_id, cnpj)
);
create index idx_fornecedor_empresa on public.dim_fornecedor(empresa_id);

-- Pedido/compra (planilha "Aniversário Maitê")
create table public.fato_compra (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresa(id) on delete restrict,
  fornecedor_id  uuid not null references public.dim_fornecedor(id) on delete restrict,
  evento_id      uuid references public.fato_evento(id) on delete set null,
  data_entrega   date,
  num_nf         text,
  status_entrega text not null default 'pendente'
                 check (status_entrega in ('pendente','recebido','parcial','divergente','cancelado')),
  valor_total    numeric(12,2) not null default 0
);
create index idx_compra_empresa_data on public.fato_compra(empresa_id, data_entrega);
create index idx_compra_fornecedor on public.fato_compra(fornecedor_id);
create index idx_compra_evento on public.fato_compra(evento_id);

create table public.fato_compra_item (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresa(id) on delete restrict,
  compra_id      uuid not null references public.fato_compra(id) on delete cascade,
  insumo_id      uuid not null references public.dim_insumo(id) on delete restrict,
  qtd_solicitada numeric(12,3) not null,
  qtd_recebida   numeric(12,3),
  preco_unit     numeric(12,4) not null,
  preco_total    numeric(12,2) not null default 0
);
create index idx_compra_item_compra on public.fato_compra_item(compra_id);
create index idx_compra_item_insumo on public.fato_compra_item(insumo_id);

create table public.fato_estoque_movimento (
  id         uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresa(id) on delete restrict,
  insumo_id  uuid not null references public.dim_insumo(id) on delete restrict,
  evento_id  uuid references public.fato_evento(id) on delete set null,
  tipo_mov   text not null
             check (tipo_mov in ('entrada','saida_producao','retorno_evento','descarte','ajuste_inventario')),
  qtd        numeric(12,3) not null,   -- positivo entra, negativo sai
  custo      numeric(12,2),
  lote       text,
  validade   date,
  data       timestamptz not null default now()
);
create index idx_estoque_mov_insumo_data on public.fato_estoque_movimento(insumo_id, data);
create index idx_estoque_mov_empresa_tipo on public.fato_estoque_movimento(empresa_id, tipo_mov);
create index idx_estoque_mov_validade on public.fato_estoque_movimento(validade) where validade is not null;
create index idx_estoque_mov_evento on public.fato_estoque_movimento(evento_id);

create table public.fato_desperdicio (
  id         uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresa(id) on delete restrict,
  insumo_id  uuid not null references public.dim_insumo(id) on delete restrict,
  evento_id  uuid references public.fato_evento(id) on delete set null,
  motivo     text not null
             check (motivo in ('vencido','erro_producao','sobra_evento','avaria_transporte','qualidade_fornecedor','erro_armazenamento','outro')),
  qtd        numeric(12,3) not null,
  custo      numeric(12,2) not null default 0,
  foto_url   text,
  data       date not null default current_date
);
create index idx_desperdicio_empresa_data on public.fato_desperdicio(empresa_id, data);
create index idx_desperdicio_insumo on public.fato_desperdicio(insumo_id);
create index idx_desperdicio_evento on public.fato_desperdicio(evento_id);

-- ============================================================
-- 8. FINANCEIRO
-- ============================================================

create table public.dim_plano_contas (
  id         uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresa(id) on delete restrict,
  codigo     text not null,
  nome       text not null,
  tipo       text not null check (tipo in ('receita','custo','despesa')),
  unique (empresa_id, codigo)
);
create index idx_plano_contas_empresa on public.dim_plano_contas(empresa_id);

create table public.fato_lancamento_financeiro (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references public.empresa(id) on delete restrict,
  conta_id      uuid not null references public.dim_plano_contas(id) on delete restrict,
  evento_id     uuid references public.fato_evento(id) on delete set null,   -- centro de custo
  parcela_id    uuid references public.contrato_parcela(id) on delete set null,
  fornecedor_id uuid references public.dim_fornecedor(id) on delete set null,
  tipo          text not null check (tipo in ('pagar','receber')),
  descricao     text,
  valor         numeric(12,2) not null,
  vencimento    date not null,
  pago_em       date,
  status        text not null default 'aberto'
                check (status in ('aberto','pago','atrasado','cancelado'))
);
create index idx_lancamento_empresa_venc on public.fato_lancamento_financeiro(empresa_id, vencimento);
create index idx_lancamento_empresa_status on public.fato_lancamento_financeiro(empresa_id, status);
create index idx_lancamento_evento on public.fato_lancamento_financeiro(evento_id);
create index idx_lancamento_conta on public.fato_lancamento_financeiro(conta_id);
create index idx_lancamento_parcela on public.fato_lancamento_financeiro(parcela_id);
create index idx_lancamento_fornecedor on public.fato_lancamento_financeiro(fornecedor_id);

-- DRE por evento: previsto × realizado por categoria de custo
create table public.fato_dre_evento (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null references public.empresa(id) on delete restrict,
  evento_id       uuid not null references public.fato_evento(id) on delete cascade,
  categoria       text not null
                  check (categoria in ('insumos','bebidas','gelo','descartaveis','mao_de_obra','logistica','loucas_materiais','locacao','extra','degustacao','comissao','imposto')),
  valor_previsto  numeric(12,2) not null default 0,
  valor_realizado numeric(12,2),
  unique (evento_id, categoria)
);
create index idx_dre_evento on public.fato_dre_evento(evento_id);

-- ============================================================
-- 9. PÓS-VENDA / IA
-- ============================================================

create table public.fato_nps (
  id                    uuid primary key default gen_random_uuid(),
  empresa_id            uuid not null references public.empresa(id) on delete restrict,
  evento_id             uuid not null unique references public.fato_evento(id) on delete cascade,
  cliente_id            uuid not null references public.dim_cliente(id) on delete restrict,
  nota                  int not null check (nota between 0 and 10),
  comentario            text,
  autorizou_depoimento  boolean not null default false,
  respondido_em         timestamptz not null default now()
);
create index idx_nps_empresa on public.fato_nps(empresa_id);
create index idx_nps_cliente on public.fato_nps(cliente_id);

create table public.fato_indicacao (
  id                   uuid primary key default gen_random_uuid(),
  empresa_id           uuid not null references public.empresa(id) on delete restrict,
  cliente_indicador_id uuid not null references public.dim_cliente(id) on delete restrict,
  lead_id              uuid references public.fato_lead(id) on delete set null,
  recompensa           text,
  status               text not null default 'pendente'
                       check (status in ('pendente','lead_criado','convertida','recompensada'))
);
create index idx_indicacao_empresa on public.fato_indicacao(empresa_id);
create index idx_indicacao_cliente on public.fato_indicacao(cliente_indicador_id);
create index idx_indicacao_lead on public.fato_indicacao(lead_id);

create table public.fato_atendimento_ia (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresa(id) on delete restrict,
  lead_id        uuid not null references public.fato_lead(id) on delete cascade,
  canal          text not null default 'whatsapp',
  qualificado    boolean,
  transferido_em timestamptz,
  criado_em      timestamptz not null default now()
);
create index idx_atendimento_ia_lead on public.fato_atendimento_ia(lead_id);
create index idx_atendimento_ia_empresa on public.fato_atendimento_ia(empresa_id);

-- ============================================================
-- 10. SEGURANÇA — RLS (Row Level Security) multi-tenant
-- ============================================================

-- Função: empresa do usuário logado (security definer para não recursionar RLS)
create or replace function public.current_empresa_id()
returns uuid
language sql stable security definer
set search_path = public
as $$
  select empresa_id from public.usuario where auth_user_id = auth.uid()
$$;

-- Tabela empresa: o usuário só vê a própria empresa
alter table public.empresa enable row level security;
create policy tenant_isolation on public.empresa
  for all to authenticated
  using (id = public.current_empresa_id())
  with check (id = public.current_empresa_id());

-- Dimensões globais (compartilhadas): leitura para todos, escrita só via service_role
alter table public.dim_tempo enable row level security;
create policy leitura_global on public.dim_tempo for select to authenticated using (true);

alter table public.dim_categoria_cardapio enable row level security;
create policy leitura_global on public.dim_categoria_cardapio for select to authenticated using (true);

-- Todas as demais tabelas: isolamento por empresa_id
do $$
declare t text;
begin
  foreach t in array array[
    'unidade','usuario','dim_espaco',
    'dim_tipo_evento','dim_per_capita','dim_insumo','dim_receita','receita_insumo',
    'dim_cliente','fato_lead','fato_orcamento','orcamento_item','fato_contrato','contrato_parcela',
    'fato_evento','fato_evento_cardapio','fato_evento_checklist',
    'dim_funcao_staff','dim_colaborador','fato_evento_staff',
    'dim_material','dim_veiculo','fato_romaneio','fato_romaneio_item',
    'dim_fornecedor','fato_compra','fato_compra_item','fato_estoque_movimento','fato_desperdicio',
    'dim_plano_contas','fato_lancamento_financeiro','fato_dre_evento',
    'fato_nps','fato_indicacao','fato_atendimento_ia'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy tenant_isolation on public.%I for all to authenticated
       using (empresa_id = public.current_empresa_id())
       with check (empresa_id = public.current_empresa_id())', t);
  end loop;
end $$;

-- NOTA: o cadastro inicial (primeira empresa + primeiro usuário no signup)
-- será feito pelo backend com service_role ou por trigger em auth.users — fase de app.

-- ============================================================
-- 11. SEEDS — dados iniciais
-- ============================================================

-- Calendário 2026–2030
insert into public.dim_tempo (data, ano, mes, dia, dia_semana, eh_fim_de_semana)
select d::date,
       extract(year from d)::int,
       extract(month from d)::int,
       extract(day from d)::int,
       extract(dow from d)::int,
       extract(dow from d) in (0, 6)
from generate_series('2026-01-01'::date, '2030-12-31'::date, '1 day') as d
on conflict (data) do nothing;

-- Categorias de cardápio do método Regra 3 (da planilha de custo)
insert into public.dim_categoria_cardapio (nome, grupo) values
  ('Canapé Frio', 'alimento'),
  ('Canapé Quente', 'alimento'),
  ('Sanduíches / Matinais', 'alimento'),
  ('Finger Food', 'alimento'),
  ('Ilha de Antepasto', 'alimento'),
  ('Saladas / Entradas Frias', 'alimento'),
  ('Acompanhamentos', 'alimento'),
  ('Massas', 'alimento'),
  ('Carnes Brancas - Aves', 'alimento'),
  ('Carnes Brancas - Peixes e Frutos do Mar', 'alimento'),
  ('Carnes Vermelhas', 'alimento'),
  ('Sobremesas', 'alimento'),
  ('Lanche da Madrugada', 'alimento'),
  ('Alimentação Staff', 'alimento'),
  ('Bebidas Não Alcoólicas', 'bebida'),
  ('Bebidas Alcoólicas', 'bebida'),
  ('Sucos', 'bebida'),
  ('Gelo', 'gelo'),
  ('Descartáveis - Serviço', 'descartavel'),
  ('Descartáveis - Armazenamento', 'descartavel'),
  ('Descartáveis - Higiene', 'descartavel'),
  ('Descartáveis - Limpeza', 'descartavel')
on conflict (nome) do nothing;

-- ============================================================
-- FIM — 38 tabelas, RLS ativo em todas, índices em FKs e consultas por período.
--
-- Futuro (bot de preços regionais — não incluído nesta versão):
--   dim_regiao, fato_preco_mercado (fonte CONAB/CEASA), insumo_alias
-- ============================================================

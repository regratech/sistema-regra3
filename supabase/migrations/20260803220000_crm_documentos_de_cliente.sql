-- ════════════════════════════════════════════════════════════════════════════
-- CRM — Documentos também para clientes
-- ════════════════════════════════════════════════════════════════════════════
-- `fornecedor_documento` vira `crm_documento` e passa a aceitar dois donos:
-- cliente OU fornecedor, exatamente um por linha — mesmo desenho de
-- `crm_interacao`. Renomear preserva os documentos que já existem; criar uma
-- segunda tabela espelhada duplicaria schema, RLS e tela sem ganho nenhum.
--
-- As policies acompanham a tabela no rename, então o isolamento por empresa e
-- a permissão do admin continuam valendo sem precisar recriar nada.

alter table if exists public.fornecedor_documento rename to crm_documento;

alter table public.crm_documento
  alter column fornecedor_id drop not null;

alter table public.crm_documento
  add column if not exists cliente_id uuid references public.dim_cliente(id) on delete cascade;

alter table public.crm_documento drop constraint if exists crm_documento_alvo_check;
alter table public.crm_documento add  constraint crm_documento_alvo_check
  check (num_nonnulls(cliente_id, fornecedor_id) = 1);

create index if not exists idx_crm_doc_cliente on public.crm_documento (cliente_id);

-- Tipos que fazem sentido para cliente entram na lista (contrato e certidão
-- já serviam aos dois).
alter table public.crm_documento drop constraint if exists fornecedor_documento_tipo_check;
alter table public.crm_documento drop constraint if exists crm_documento_tipo_check;
alter table public.crm_documento add  constraint crm_documento_tipo_check
  check (tipo in (
    'alvara_sanitario', 'licenca', 'certidao',        -- fornecedor
    'documento_pessoal', 'comprovante_endereco',      -- cliente
    'contrato', 'proposta', 'outro'                   -- ambos
  ));

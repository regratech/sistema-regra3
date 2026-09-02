-- Colunas personalizadas nas tabelas de ações (etapas).
--
-- O admin define uma coluna nova — nome, tipo (texto, número, data, sim/não ou
-- dropdown com opções) e EM QUAIS ETAPAS ela aparece ("Pré-produção" sim,
-- "Comercial" não). A coluna vale para todos os buffets; cada ação guarda o
-- seu valor.
--
-- Duas decisões de desenho:
--
-- 1. A DEFINIÇÃO fica numa tabela própria (acao_colunas), mas o VALOR fica em
--    um jsonb na própria ação (campos_extras, chaveado pelo id da coluna).
--    Assim o valor herda o RLS da linha da ação — quem pode editar a ação pode
--    editar o valor, sem uma segunda malha de policies para manter.
--
-- 2. A etapa é referenciada POR NOME (o category_key das campanhas e o bloco
--    das operações são texto livre e são o próprio título na tela). A
--    comparação no front normaliza acento e caixa.
--
-- Excluir uma coluna deixa valores órfãos no jsonb — inofensivo: só se
-- renderiza o que existe em acao_colunas.

create table calendario.acao_colunas (
  id          uuid primary key default gen_random_uuid(),
  label       text not null,
  tipo        text not null check (tipo in ('texto', 'numero', 'data', 'sim_nao', 'dropdown')),
  -- Só para dropdown; nos outros tipos fica vazio.
  opcoes      text[] not null default '{}',
  escopo      text not null default 'ambos' check (escopo in ('campanha', 'operacao', 'ambos')),
  -- Nomes das etapas (blocos) onde a coluna aparece.
  etapas      text[] not null default '{}',
  sort_order  integer not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

alter table calendario.acao_colunas enable row level security;

-- Todo usuário logado lê (precisa para desenhar a tabela); só admin escreve.
create policy acao_colunas_leitura on calendario.acao_colunas
  for select to authenticated
  using (true);

create policy acao_colunas_admin on calendario.acao_colunas
  for all to authenticated
  using (calendario.has_role(auth.uid(), 'admin'::calendario.app_role))
  with check (calendario.has_role(auth.uid(), 'admin'::calendario.app_role));

grant select on calendario.acao_colunas to authenticated;
grant insert, update, delete on calendario.acao_colunas to authenticated;
grant all on calendario.acao_colunas to service_role;

-- Valores: um objeto { coluna_id: valor } por ação.
alter table calendario.actions
  add column if not exists campos_extras jsonb not null default '{}'::jsonb;

alter table calendario.operacao_acoes
  add column if not exists campos_extras jsonb not null default '{}'::jsonb;

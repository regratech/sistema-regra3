-- Cadastro de itens (passo 1): as tabelas novas `cad_item` e `cad_item_fornecedor`.
--
-- O que guardam: os ITENS COMPRADOS do buffet (alimentos, bebidas e
-- suprimentos), com o preço da EMBALAGEM e o fator de correção, e a ligação
-- de cada item com os fornecedores que o vendem.
--
-- Decisões do dono (24/11/2026):
--
-- 1. A lista é da Regra 3 E do buffet, como em `prod_produto`. `empresa_id`
--    nulo é a BIBLIOTECA da Regra 3, que todo buffet com a funcionalidade
--    `produtos` enxerga e só o admin edita. Com `empresa_id` preenchido o
--    item é só daquele buffet.
--
-- 2. O buffet COPIA um item da biblioteca para a lista dele. A cópia guarda de
--    onde veio (`origem_id`) e em que versão (`origem_versao`). Quando a
--    Regra 3 corrige um campo copiável, a `versao` do item da biblioteca
--    sobe sozinha (trigger abaixo) e a tela avisa o buffet que há novidade.
--    Não sobem a versão: `ativo`, `observacoes`, `atualizado_em`, `criado_em`, `origem_*`, `legado_produto_id`
--    e `versao`, que não são do cadastro do item.
--
-- 3. O preço guardado é o da embalagem (`preco_embalagem` para
--    `quantidade_embalagem` na unidade do item). O preço por unidade é conta
--    do código. Sem preço = `preco_embalagem` nulo. Preço de base da Regra 3
--    = `preco_base_fonte` e `preco_base_data` preenchidos.
--
-- 4. Suprimento não tem fator de correção (`fc` nulo). Em alimento e bebida
--    `fc` nulo quer dizer "sem FC" e só vale para item novo sem valor.
--
-- 5. `cad_item` NÃO substitui `prod_produto` neste passo: é tabela nova, e
--    `legado_produto_id` guarda de qual produto antigo o item veio, para a
--    migração da base rodar mais de uma vez sem duplicar. Nada de `prod_*`
--    é alterado ou apagado aqui.
--
-- Um buffet NÃO lê o vínculo de item e fornecedor de outro: a leitura de
-- `cad_item_fornecedor` devolve só os da própria empresa.
set local lock_timeout = '5s';

do $pre$
declare _falta text[] := '{}';
begin
  if to_regprocedure('private.empresa_produtos()') is null then
    _falta := _falta || '20261013150000_produtos_e_precos (private.empresa_produtos)'::text;
  end if;
  if to_regprocedure('private.pode_editar_crm()') is null then
    _falta := _falta || '20260803120000_crm_fundacao_empresa (private.pode_editar_crm)'::text;
  end if;
  if to_regprocedure('private.e_admin()') is null then
    _falta := _falta || '20260803140000_crm_admin_ve_todos (private.e_admin)'::text;
  end if;
  if to_regprocedure('public.crm_touch()') is null then
    _falta := _falta || '20260803121000_crm_clientes_fornecedores (public.crm_touch)'::text;
  end if;
  if to_regclass('public.prod_produto') is null then
    _falta := _falta || '20261013150000_produtos_e_precos (public.prod_produto)'::text;
  end if;
  if to_regclass('public.dim_fornecedor') is null then
    _falta := _falta || 'schema base (public.dim_fornecedor)'::text;
  end if;
  if cardinality(_falta) > 0 then
    raise exception 'Aplique antes: %', array_to_string(_falta, '; ');
  end if;
end
$pre$;

-- ════════════════════════════════════════════════════════════════════════════
-- 1. Itens
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.cad_item (
  id                   uuid primary key default gen_random_uuid(),
  -- NULL = biblioteca da Regra 3 (todo buffet vê, só o admin edita).
  empresa_id           uuid references public.empresa(id) on delete restrict,
  tipo                 text not null,
  codigo               text,
  nome                 text not null,
  categoria            text not null,
  subcategoria         text,
  -- A unidade em que o item é medido; o preço por unidade sai nela.
  unidade              text not null,
  -- Fator de correção: quanto se compra para ter 1 limpo (1,25 = 20% de perda).
  -- NULL = sem FC. Suprimento nunca tem.
  fc                   numeric,
  tipo_embalagem       text,
  -- O valor pago pela embalagem inteira. NULL = sem preço.
  preco_embalagem      numeric,
  -- O tamanho da embalagem, na unidade do item (lata de 395 g: 395 em 'g').
  quantidade_embalagem numeric not null default 1,
  -- Fonte e data preenchidas = preço de base da Regra 3.
  preco_base_fonte     text,
  preco_base_data      date,
  marca                text,
  codigo_barras        text,
  observacoes          text,
  ativo                boolean not null default true,
  -- Sobe sozinha na biblioteca quando um campo copiável muda.
  versao               integer not null default 1,
  -- Item copiado da biblioteca: de qual item e em que versão dele.
  origem_id            uuid references public.cad_item(id) on delete set null,
  origem_versao        integer,
  -- O produto antigo de que este item veio (migração da base). Único: o item
  -- novo de um produto só nasce uma vez.
  legado_produto_id    uuid unique references public.prod_produto(id) on delete set null,
  criado_em            timestamptz not null default now(),
  atualizado_em        timestamptz not null default now(),
  constraint cad_item_tipo_check         check (tipo in ('alimento', 'bebida', 'suprimento')),
  constraint cad_item_unidade_check      check (unidade in ('g', 'kg', 'ml', 'L', 'und')),
  constraint cad_item_nome_check         check (btrim(nome) <> ''),
  constraint cad_item_categoria_check    check (btrim(categoria) <> ''),
  constraint cad_item_quantidade_check   check (quantidade_embalagem > 0),
  constraint cad_item_preco_check        check (preco_embalagem is null or preco_embalagem > 0),
  constraint cad_item_fc_check           check (fc is null or fc > 0),
  constraint cad_item_suprimento_sem_fc  check (tipo <> 'suprimento' or fc is null),
  -- O elo com o produto antigo só existe na biblioteca; a cópia do buffet não o leva.
  constraint cad_item_legado_so_na_biblioteca check (legado_produto_id is null or empresa_id is null)
);

comment on table public.cad_item is
  'Itens comprados (alimento, bebida, suprimento) com preço da embalagem e FC. empresa_id nulo = biblioteca da Regra 3, vista por todo buffet com a funcionalidade produtos.';

-- A tela lista a biblioteca e os do buffet, por tipo e nome.
create index if not exists idx_cad_item_lista on public.cad_item (empresa_id, tipo, nome);
-- "Há novidade na biblioteca?": acha as cópias de um item.
create index if not exists idx_cad_item_origem on public.cad_item (origem_id) where origem_id is not null;

drop trigger if exists trg_cad_item_touch on public.cad_item;
create trigger trg_cad_item_touch before update on public.cad_item
  for each row execute function public.crm_touch();

-- ════════════════════════════════════════════════════════════════════════════
-- 2. A versão do item da biblioteca
-- ════════════════════════════════════════════════════════════════════════════
-- Só na biblioteca (empresa_id nulo) e só quando muda um campo que o buffet
-- copia: tudo, menos ativo, observacoes, atualizado_em, criado_em, versao e id.
create or replace function private.cad_item_versao()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if new.empresa_id is null and (
       new.tipo                 is distinct from old.tipo
    or new.codigo               is distinct from old.codigo
    or new.nome                 is distinct from old.nome
    or new.categoria            is distinct from old.categoria
    or new.subcategoria         is distinct from old.subcategoria
    or new.unidade              is distinct from old.unidade
    or new.fc                   is distinct from old.fc
    or new.tipo_embalagem       is distinct from old.tipo_embalagem
    or new.preco_embalagem      is distinct from old.preco_embalagem
    or new.quantidade_embalagem is distinct from old.quantidade_embalagem
    or new.preco_base_fonte     is distinct from old.preco_base_fonte
    or new.preco_base_data      is distinct from old.preco_base_data
    or new.marca                is distinct from old.marca
    or new.codigo_barras        is distinct from old.codigo_barras
  ) then
    new.versao := old.versao + 1;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_cad_item_versao on public.cad_item;
create trigger trg_cad_item_versao before update on public.cad_item
  for each row execute function private.cad_item_versao();

-- ════════════════════════════════════════════════════════════════════════════
-- 3. Item e fornecedor
-- ════════════════════════════════════════════════════════════════════════════
-- Quem vende o item, a que preço e em que unidade. Sempre do buffet: a
-- biblioteca da Regra 3 não tem fornecedor.
create table if not exists public.cad_item_fornecedor (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references public.empresa(id) on delete cascade,
  item_id       uuid not null references public.cad_item(id) on delete cascade,
  fornecedor_id uuid not null references public.dim_fornecedor(id) on delete cascade,
  preco         numeric,
  unidade       text,
  preferencial  boolean not null default false,
  atualizado_em timestamptz not null default now(),
  constraint cad_item_fornecedor_unico unique (item_id, fornecedor_id),
  constraint cad_item_fornecedor_preco_check check (preco is null or preco > 0)
);

comment on table public.cad_item_fornecedor is
  'Fornecedores de cada item do buffet, com preço e unidade. No máximo um preferencial por item.';

-- Um só fornecedor preferencial por item.
create unique index if not exists uq_cad_item_fornecedor_preferencial
  on public.cad_item_fornecedor (item_id) where preferencial;
-- Os itens de um fornecedor.
create index if not exists idx_cad_item_fornecedor_fornecedor
  on public.cad_item_fornecedor (fornecedor_id);

drop trigger if exists trg_cad_item_fornecedor_touch on public.cad_item_fornecedor;
create trigger trg_cad_item_fornecedor_touch before update on public.cad_item_fornecedor
  for each row execute function public.crm_touch();

-- ════════════════════════════════════════════════════════════════════════════
-- 4. RLS
-- ════════════════════════════════════════════════════════════════════════════
-- Mesmo desenho de prod_produto: a porta é a funcionalidade `produtos` e
-- `private.pode_editar_crm()` responde "este perfil escreve no ERP?".
alter table public.cad_item enable row level security;
alter table public.cad_item_fornecedor enable row level security;

grant select, insert, update, delete on public.cad_item, public.cad_item_fornecedor to authenticated;
revoke all on public.cad_item, public.cad_item_fornecedor from anon;

-- Item: lê a biblioteca e os do próprio buffet; escreve só nos do próprio buffet.
drop policy if exists cad_leitura on public.cad_item;
create policy cad_leitura on public.cad_item for select to authenticated
  using (
    (empresa_id is null and calendario.tem_funcionalidade('produtos'))
    or empresa_id = private.empresa_produtos()
  );

drop policy if exists cad_escrita on public.cad_item;
create policy cad_escrita on public.cad_item for all to authenticated
  using (empresa_id = private.empresa_produtos() and private.pode_editar_crm())
  with check (empresa_id = private.empresa_produtos() and private.pode_editar_crm());

-- A biblioteca (empresa_id nulo) é do admin da Regra 3, que também corrige o
-- cadastro dos buffets.
drop policy if exists cad_admin on public.cad_item;
create policy cad_admin on public.cad_item for all to authenticated
  using (private.e_admin()) with check (private.e_admin());

-- Item e fornecedor: cada buffet lê e escreve os próprios. O item e o
-- fornecedor precisam ser da MESMA empresa do vínculo: o id de um item ou de
-- um fornecedor de outro buffet não entra.
drop policy if exists cad_leitura on public.cad_item_fornecedor;
create policy cad_leitura on public.cad_item_fornecedor for select to authenticated
  using (empresa_id = private.empresa_produtos());

drop policy if exists cad_escrita on public.cad_item_fornecedor;
create policy cad_escrita on public.cad_item_fornecedor for all to authenticated
  using (empresa_id = private.empresa_produtos() and private.pode_editar_crm())
  with check (
    empresa_id = private.empresa_produtos() and private.pode_editar_crm()
    and exists (select 1 from public.cad_item i where i.id = item_id and i.empresa_id = cad_item_fornecedor.empresa_id)
    and exists (select 1 from public.dim_fornecedor f where f.id = fornecedor_id and f.empresa_id = cad_item_fornecedor.empresa_id)
  );

drop policy if exists cad_admin on public.cad_item_fornecedor;
create policy cad_admin on public.cad_item_fornecedor for all to authenticated
  using (private.e_admin()) with check (private.e_admin());

-- Conferência (rodar à mão):
-- select count(*) from public.cad_item;                               -- 0 no começo
-- select count(*) from public.cad_item_fornecedor;                    -- 0 no começo
-- select tablename, policyname from pg_policies
--  where tablename in ('cad_item', 'cad_item_fornecedor') order by 1, 2;  -- 6
-- select tgname from pg_trigger
--  where tgrelid = 'public.cad_item'::regclass and not tgisinternal order by 1;  -- trg_cad_item_touch, trg_cad_item_versao
-- select indexname from pg_indexes
--  where tablename in ('cad_item', 'cad_item_fornecedor') order by 1;

-- Produtos e preços: o grupo novo do menu, com a aba Produtos.
--
-- O que a aba guarda: as MERCADORIAS que o buffet compra para montar as
-- receitas (filé, creme de leite, refrigerante, descartável) e o preço pago
-- por elas. É a base de cálculo dos cardápios, que vêm depois.
--
-- Decisões do dono (13/10/2026):
--
-- 1. A lista é da Regra 3 E do buffet. `empresa_id` nulo é a base da Regra 3,
--    que todo buffet com a funcionalidade enxerga e só o admin edita; com
--    `empresa_id` preenchido o produto é só daquele buffet.
--
-- 2. A separação é por CATEGORIA (hortifrúti, carnes, laticínios...). A lista
--    de categorias mora no código (src/lib/produtos.ts), como a de fornecedor.
--
-- 3. O preço é por REGIÃO: cidade e estado. Cada preço registrado guarda onde
--    foi pago. Na conta do cardápio vale o preço do próprio buffet; sem ele, a
--    mediana da cidade; sem ela, a do estado; sem ela, a geral. Mediana e não
--    média: um preço digitado errado (849 no lugar de 8,49) não arrasta o
--    número de todo mundo.
--
-- 4. O preço mora FORA do produto (`prod_preco`) e só cresce: é o histórico
--    que mostra a inflação do insumo, e é onde a leitura do QR code da nota do
--    mercado vai gravar depois (`origem = 'nota'`).
--
-- Por que tabela nova e não `dim_insumo`: ela é do desenho dimensional antigo,
-- está vazia, não tem uma linha de código no app, exige `empresa_id` (não cabe
-- a base da Regra 3) e guarda um custo só, sem data nem região. O mesmo motivo
-- que deixou `dim_colaborador` de fora em 20260923180000_crm_equipe.sql.
--
-- Um buffet NÃO lê o preço que outro registrou: a política de leitura devolve
-- só os próprios, e a referência da região sai pela função
-- `prod_referencias`, que entrega a mediana e a contagem, nunca a linha.
set local lock_timeout = '5s';

do $pre$
declare _falta text[] := '{}';
begin
  if to_regprocedure('public.provisionar_empresa()') is null then
    _falta := _falta || '20260825120000_financeiro (public.provisionar_empresa)'::text;
  end if;
  if to_regprocedure('calendario.tem_funcionalidade(text)') is null then
    _falta := _falta || '20260903180000_grupos_multiplos (calendario.tem_funcionalidade)'::text;
  end if;
  if to_regprocedure('calendario.funcionalidades_com_tela()') is null then
    _falta := _falta || '20260915100000_emails_validacao (calendario.funcionalidades_com_tela)'::text;
  end if;
  if to_regprocedure('public.crm_touch()') is null then
    _falta := _falta || '20260803121000_crm_clientes_fornecedores (public.crm_touch)'::text;
  end if;
  if cardinality(_falta) > 0 then
    raise exception 'Aplique antes: %', array_to_string(_falta, '; ');
  end if;
end
$pre$;

-- ════════════════════════════════════════════════════════════════════════════
-- 1. As portas do módulo
-- ════════════════════════════════════════════════════════════════════════════
-- Funcionalidade própria (`produtos`) e não dentro de `crm`: quem mexe em
-- produto e preço é a cozinha e as compras, não só o vendedor. O admin liga
-- nos grupos de acesso para quem vai usar.

-- Espelho de private.empresa_financeiro(): devolver NULL derruba leitura e
-- escrita do módulo para quem não tem a tela liberada.
create or replace function private.empresa_produtos()
returns uuid
language sql
stable
security definer
set search_path to 'public'
as $$
  select u.empresa_id
    from public.usuario u
   where u.auth_user_id = auth.uid()
     and calendario.tem_funcionalidade('produtos')
$$;

-- Porta da tela: cria a empresa do buffet na primeira visita, como o CRM e o
-- Financeiro fazem. Um buffet pode ter Produtos sem ter nenhum dos dois.
create or replace function public.minha_empresa_produtos()
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if not calendario.tem_funcionalidade('produtos') then
    return null;
  end if;
  return public.provisionar_empresa();
end;
$$;
revoke execute on function public.minha_empresa_produtos() from public, anon;
grant execute on function public.minha_empresa_produtos() to authenticated;

-- A cidade como CHAVE de comparação: sem acento, minúscula e com um espaço só.
-- "São Paulo", "sao paulo" e "SÃO  PAULO" são a mesma região. Imutável porque
-- alimenta uma coluna gerada.
create or replace function private.prod_chave_cidade(p_cidade text)
returns text
language sql
immutable
set search_path to ''
as $$
  select regexp_replace(
           translate(lower(btrim(coalesce(p_cidade, ''))),
                     'áàâãäéèêëíìîïóòôõöúùûüçñ',
                     'aaaaaeeeeiiiiooooouuuucn'),
           '\s+', ' ', 'g')
$$;

-- ════════════════════════════════════════════════════════════════════════════
-- 2. Produtos
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.prod_produto (
  id             uuid primary key default gen_random_uuid(),
  -- NULL = base da Regra 3 (todo buffet vê, só o admin edita).
  empresa_id     uuid references public.empresa(id) on delete restrict,
  nome           text not null,
  categoria      text not null,
  marca          text,
  -- Como o produto é medido: peso (g), volume (ml) ou unidade (un). O preço
  -- de referência sai por kg, por litro ou por unidade.
  medida         text not null default 'g',
  -- Tamanho da embalagem em que costuma ser comprado, na medida acima
  -- (395 = lata de 395 g; 2000 = garrafa de 2 L; 12 = dúzia).
  embalagem      numeric not null default 1000,
  -- Quanto se compra para ter 1 de produto limpo (1 kg de filé comprado rende
  -- 800 g: fator 1,25). 1 = sem perda.
  fator_correcao numeric not null default 1,
  -- EAN da embalagem. É por ele que a nota do mercado vai achar o produto.
  codigo_barras  text,
  observacoes    text,
  ativo          boolean not null default true,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  constraint prod_produto_nome_check      check (btrim(nome) <> ''),
  constraint prod_produto_categoria_check check (btrim(categoria) <> ''),
  constraint prod_produto_medida_check    check (medida in ('g', 'ml', 'un')),
  constraint prod_produto_embalagem_check check (embalagem > 0),
  constraint prod_produto_fc_check        check (fator_correcao > 0)
);

comment on table public.prod_produto is
  'Mercadorias usadas nas receitas e nos cardápios. empresa_id nulo = base da Regra 3, vista por todo buffet com a funcionalidade produtos.';

-- A tela lista a base e os do buffet, por nome.
create index if not exists idx_prod_produto_empresa on public.prod_produto (empresa_id, nome);

drop trigger if exists trg_prod_produto_touch on public.prod_produto;
create trigger trg_prod_produto_touch before update on public.prod_produto
  for each row execute function public.crm_touch();

-- ════════════════════════════════════════════════════════════════════════════
-- 3. Preços
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.prod_preco (
  id            uuid primary key default gen_random_uuid(),
  -- `restrict`: produto com preço registrado não se apaga, marca-se inativo.
  -- Apagar um produto da base levaria junto o histórico de todos os buffets.
  produto_id    uuid not null references public.prod_produto(id) on delete restrict,
  -- Quem registrou. NULL = a Regra 3 (admin).
  empresa_id    uuid references public.empresa(id) on delete cascade,
  -- O valor pago e o tamanho da embalagem comprada, na medida do produto.
  preco         numeric not null,
  embalagem     numeric not null,
  -- Reais por grama, por ml ou por unidade: é o que se compara e o que a
  -- conta do cardápio usa. A tela mostra por kg, por litro ou por unidade.
  preco_base    numeric generated always as (preco / embalagem) stored,
  data          date not null default current_date,
  cidade        text not null,
  uf            text not null,
  cidade_chave  text generated always as (private.prod_chave_cidade(cidade)) stored,
  mercado       text,
  -- 'manual' = digitado na tela; 'nota' = lido do QR code da nota do mercado
  -- (ainda não existe); 'importacao' = veio de planilha.
  origem        text not null default 'manual',
  registrado_por uuid default auth.uid() references auth.users(id) on delete set null,
  criado_em     timestamptz not null default now(),
  constraint prod_preco_preco_check     check (preco > 0),
  constraint prod_preco_embalagem_check check (embalagem > 0),
  constraint prod_preco_cidade_check    check (btrim(cidade) <> ''),
  constraint prod_preco_uf_check        check (uf ~ '^[A-Z]{2}$'),
  constraint prod_preco_origem_check    check (origem in ('manual', 'nota', 'importacao'))
);

comment on table public.prod_preco is
  'Preço pago por um produto, com data, cidade e estado. Só cresce. Cada buffet lê os próprios; a referência da região sai por prod_referencias.';

-- O histórico de um produto na tela, do mais novo para o mais antigo.
create index if not exists idx_prod_preco_produto on public.prod_preco (produto_id, data desc);
-- A lista "meus preços" do buffet.
create index if not exists idx_prod_preco_empresa on public.prod_preco (empresa_id, produto_id, data desc);
-- A referência por região.
create index if not exists idx_prod_preco_regiao on public.prod_preco (uf, cidade_chave, produto_id);

-- ════════════════════════════════════════════════════════════════════════════
-- 4. A região do buffet
-- ════════════════════════════════════════════════════════════════════════════
-- Onde o buffet compra. Preenche o preço novo e escolhe a referência. Tabela
-- do módulo, como `fin_config`: `public.empresa` não tem endereço e só tem
-- política de leitura.
create table if not exists public.prod_config (
  empresa_id    uuid primary key references public.empresa(id) on delete cascade,
  cidade        text,
  uf            text,
  atualizado_em timestamptz not null default now(),
  constraint prod_config_uf_check check (uf is null or uf ~ '^[A-Z]{2}$')
);

comment on table public.prod_config is
  'Região em que o buffet compra (cidade e estado): preenche o preço novo e escolhe a referência de preço.';

drop trigger if exists trg_prod_config_touch on public.prod_config;
create trigger trg_prod_config_touch before update on public.prod_config
  for each row execute function public.crm_touch();

-- ════════════════════════════════════════════════════════════════════════════
-- 5. RLS
-- ════════════════════════════════════════════════════════════════════════════
-- Mesmo desenho do Financeiro, trocando a porta. `private.pode_editar_crm()` é
-- reaproveitada de propósito: ela responde "este perfil escreve no ERP?".
alter table public.prod_produto enable row level security;
alter table public.prod_preco   enable row level security;
alter table public.prod_config  enable row level security;

grant select, insert, update, delete on public.prod_produto, public.prod_preco, public.prod_config to authenticated;
revoke all on public.prod_produto, public.prod_preco, public.prod_config from anon;

-- Produto: lê a base e os do próprio buffet; escreve só nos do próprio buffet.
drop policy if exists prod_leitura on public.prod_produto;
create policy prod_leitura on public.prod_produto for select to authenticated
  using (
    (empresa_id is null and calendario.tem_funcionalidade('produtos'))
    or empresa_id = private.empresa_produtos()
  );

drop policy if exists prod_escrita on public.prod_produto;
create policy prod_escrita on public.prod_produto for all to authenticated
  using (empresa_id = private.empresa_produtos() and private.pode_editar_crm())
  with check (empresa_id = private.empresa_produtos() and private.pode_editar_crm());

-- A base (empresa_id nulo) é do admin da Regra 3, que também corrige o
-- cadastro dos buffets, como no CRM e no Financeiro.
drop policy if exists prod_admin on public.prod_produto;
create policy prod_admin on public.prod_produto for all to authenticated
  using (private.e_admin()) with check (private.e_admin());

-- Preço: cada buffet lê e escreve os próprios. O produto precisa ser um que o
-- buffet enxerga: o `exists` passa pela política de leitura acima, então o id
-- de um produto de outro buffet não entra.
drop policy if exists prod_leitura on public.prod_preco;
create policy prod_leitura on public.prod_preco for select to authenticated
  using (empresa_id = private.empresa_produtos());

drop policy if exists prod_escrita on public.prod_preco;
create policy prod_escrita on public.prod_preco for all to authenticated
  using (empresa_id = private.empresa_produtos() and private.pode_editar_crm())
  with check (
    empresa_id = private.empresa_produtos() and private.pode_editar_crm()
    and exists (select 1 from public.prod_produto p where p.id = produto_id)
  );

drop policy if exists prod_admin on public.prod_preco;
create policy prod_admin on public.prod_preco for all to authenticated
  using (private.e_admin()) with check (private.e_admin());

drop policy if exists prod_leitura on public.prod_config;
create policy prod_leitura on public.prod_config for select to authenticated
  using (empresa_id = private.empresa_produtos());

drop policy if exists prod_escrita on public.prod_config;
create policy prod_escrita on public.prod_config for all to authenticated
  using (empresa_id = private.empresa_produtos() and private.pode_editar_crm())
  with check (empresa_id = private.empresa_produtos() and private.pode_editar_crm());

drop policy if exists prod_admin on public.prod_config;
create policy prod_admin on public.prod_config for all to authenticated
  using (private.e_admin()) with check (private.e_admin());

-- ════════════════════════════════════════════════════════════════════════════
-- 6. A referência de preço da região
-- ════════════════════════════════════════════════════════════════════════════
-- Para cada produto DA BASE, a mediana do preço (por g, ml ou unidade) na
-- cidade, no estado e no geral, com quantos preços entraram em cada uma.
--
-- Entra o preço MAIS RECENTE de cada buffet em cada cidade, dos últimos 180
-- dias: quem registra toda semana não pesa mais do que quem registra uma vez
-- e preço velho não segura a referência. Produto que é só de um buffet fica
-- de fora: não tem com quem comparar.
--
-- `security definer` porque lê os preços de todos os buffets; por isso só
-- devolve o número agregado, e só para quem tem a funcionalidade.
create or replace function public.prod_referencias(p_uf text default null, p_cidade text default null)
returns table (
  produto_id   uuid,
  cidade_preco numeric, cidade_n integer,
  uf_preco     numeric, uf_n     integer,
  geral_preco  numeric, geral_n  integer
)
language sql
stable
security definer
set search_path to 'public'
as $$
  with ultimos as (
    select distinct on (pr.produto_id, pr.empresa_id, pr.uf, pr.cidade_chave)
           pr.produto_id, pr.preco_base, pr.uf, pr.cidade_chave
      from public.prod_preco pr
      join public.prod_produto p on p.id = pr.produto_id and p.empresa_id is null
     where calendario.tem_funcionalidade('produtos')
       and pr.data >= current_date - 180
     order by pr.produto_id, pr.empresa_id, pr.uf, pr.cidade_chave, pr.data desc, pr.criado_em desc
  ),
  alvo as (
    select upper(btrim(coalesce(p_uf, ''))) as uf,
           private.prod_chave_cidade(p_cidade) as cidade
  )
  select u.produto_id,
         (percentile_cont(0.5) within group (order by u.preco_base)
            filter (where u.uf = a.uf and u.cidade_chave = a.cidade and a.cidade <> ''))::numeric,
         (count(*) filter (where u.uf = a.uf and u.cidade_chave = a.cidade and a.cidade <> ''))::integer,
         (percentile_cont(0.5) within group (order by u.preco_base)
            filter (where u.uf = a.uf))::numeric,
         (count(*) filter (where u.uf = a.uf))::integer,
         (percentile_cont(0.5) within group (order by u.preco_base))::numeric,
         count(*)::integer
    from ultimos u cross join alvo a
   group by u.produto_id, a.uf, a.cidade;
$$;
revoke execute on function public.prod_referencias(text, text) from public, anon;
grant execute on function public.prod_referencias(text, text) to authenticated;

-- ════════════════════════════════════════════════════════════════════════════
-- 7. A funcionalidade nova entre as que abrem tela
-- ════════════════════════════════════════════════════════════════════════════
-- Sem isto a conta que só tem `produtos` é tratada como conta sem tela. A
-- chave é a de src/lib/permissoes.ts (rota /produtos/lista), conferida por
-- teste contra FUNCIONALIDADES. Ninguém ganha a funcionalidade aqui: o admin
-- liga nos grupos de acesso.
create or replace function calendario.funcionalidades_com_tela()
returns text[]
language sql
immutable
set search_path to 'calendario', 'public'
as $$
  select array['eventos', 'proximas_acoes', 'operacoes', 'operacoes_acoes', 'crm',
               'financeiro', 'solucoes', 'meus_dados', 'equipe', 'conversas',
               'produtos']::text[];
$$;

revoke all on function calendario.funcionalidades_com_tela() from public, anon, authenticated, service_role;

-- Conferência (rodar à mão):
-- select count(*) from public.prod_produto;                          -- 0 no começo
-- select tablename, policyname from pg_policies
--  where tablename in ('prod_produto', 'prod_preco', 'prod_config') order by 1, 2;  -- 9
-- select 'produtos' = any (calendario.funcionalidades_com_tela());   -- true
-- select private.prod_chave_cidade('  São   Paulo ');                 -- sao paulo

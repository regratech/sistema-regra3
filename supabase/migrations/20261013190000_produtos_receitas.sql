-- Receitas: os itens de cardápio saem de Produtos e ganham tabela própria.
--
-- Correção do dono (13/10/2026): o que foi carregado em Produtos por
-- 20261013171000 (risoto, filé ao molho, sobremesa) são RECEITAS. Produto é a
-- mercadoria que se compra (arroz, feijão, filé cru), e a receita é feita
-- deles. As duas listas ficam no mesmo grupo do menu, em abas separadas.
--
-- O que muda:
--
-- 1. `prod_receita` guarda o que a planilha das bases de cardápio traz de cada
--    item: seção (categoria), unidade, peso por convidado (porção), fator de
--    correção e o "preço unitário (média)", que aqui é o CUSTO MÉDIO da
--    receita para a quantidade de `embalagem` (1000 = por kg). Quando a ficha
--    técnica existir (os produtos e as quantidades de cada receita), o custo
--    passa a sair do preço dos produtos; até lá vale o custo médio informado.
--
-- 2. As 169 linhas carregadas mudam de tabela com o mesmo id, e o preço delas
--    vira o custo médio da receita. Produtos fica vazio, à espera da
--    mercadoria.
--
-- 3. A porção sai de `prod_produto`: mercadoria não tem peso por convidado,
--    quem tem é a receita. O preço geral da Regra 3 (sem região), criado por
--    20261013170000, continua valendo para a mercadoria da base.
set local lock_timeout = '5s';

do $pre$
begin
  if to_regclass('public.prod_produto') is null
     or not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'prod_produto' and column_name = 'porcao') then
    raise exception 'Aplique antes: 20261013170000_produtos_porcao_e_preco_geral';
  end if;
end
$pre$;

create table if not exists public.prod_receita (
  id             uuid primary key default gen_random_uuid(),
  -- NULL = base da Regra 3 (todo buffet vê, só o admin edita).
  empresa_id     uuid references public.empresa(id) on delete restrict,
  nome           text not null,
  categoria      text not null,
  medida         text not null default 'g',
  -- Quanto vai por convidado, na medida da receita (60 = 60 g).
  porcao         numeric,
  fator_correcao numeric not null default 1,
  -- O custo médio vale para esta quantidade, na medida (1000 = por kg ou por litro).
  embalagem      numeric not null default 1000,
  custo_medio    numeric,
  -- De quando é o custo médio (a data da planilha, ou de quando foi digitado).
  custo_em       date,
  observacoes    text,
  ativo          boolean not null default true,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  constraint prod_receita_nome_check      check (btrim(nome) <> ''),
  constraint prod_receita_categoria_check check (btrim(categoria) <> ''),
  constraint prod_receita_medida_check    check (medida in ('g', 'ml', 'un')),
  constraint prod_receita_porcao_check    check (porcao is null or porcao > 0),
  constraint prod_receita_fc_check        check (fator_correcao > 0),
  constraint prod_receita_embalagem_check check (embalagem > 0),
  constraint prod_receita_custo_check     check (custo_medio is null or custo_medio > 0)
);

comment on table public.prod_receita is
  'Receitas e itens prontos de cardápio (risoto, filé ao molho, sobremesa), com porção por convidado e custo médio. empresa_id nulo = base da Regra 3.';

create index if not exists idx_prod_receita_empresa on public.prod_receita (empresa_id, nome);

drop trigger if exists trg_prod_receita_touch on public.prod_receita;
create trigger trg_prod_receita_touch before update on public.prod_receita
  for each row execute function public.crm_touch();

-- RLS: as mesmas três políticas de prod_produto.
alter table public.prod_receita enable row level security;
grant select, insert, update, delete on public.prod_receita to authenticated;
revoke all on public.prod_receita from anon;

drop policy if exists prod_leitura on public.prod_receita;
create policy prod_leitura on public.prod_receita for select to authenticated
  using (
    (empresa_id is null and calendario.tem_funcionalidade('produtos'))
    or empresa_id = private.empresa_produtos()
  );

drop policy if exists prod_escrita on public.prod_receita;
create policy prod_escrita on public.prod_receita for all to authenticated
  using (empresa_id = private.empresa_produtos() and private.pode_editar_crm())
  with check (empresa_id = private.empresa_produtos() and private.pode_editar_crm());

drop policy if exists prod_admin on public.prod_receita;
create policy prod_admin on public.prod_receita for all to authenticated
  using (private.e_admin()) with check (private.e_admin());

-- ── A mudança de tabela ────────────────────────────────────────────────────
-- Receita é o que tem porção: só a carga das bases de cardápio preencheu essa
-- coluna. O custo médio é o preço mais recente de quem é dono da linha.
insert into public.prod_receita (
  id, empresa_id, nome, categoria, medida, porcao, fator_correcao, embalagem,
  custo_medio, custo_em, observacoes, ativo, criado_em
)
select p.id, p.empresa_id, p.nome, p.categoria, p.medida, p.porcao, p.fator_correcao,
       coalesce(pr.embalagem, p.embalagem), pr.preco, pr.data, p.observacoes, p.ativo, p.criado_em
  from public.prod_produto p
  left join lateral (
    select x.preco, x.embalagem, x.data
      from public.prod_preco x
     where x.produto_id = p.id and x.empresa_id is not distinct from p.empresa_id
     order by x.data desc, x.criado_em desc
     limit 1
  ) pr on true
 where p.porcao is not null
on conflict (id) do nothing;

delete from public.prod_preco
 where produto_id in (select id from public.prod_produto where porcao is not null);
delete from public.prod_produto where porcao is not null;

alter table public.prod_produto drop constraint if exists prod_produto_porcao_check;
alter table public.prod_produto drop column if exists porcao;

-- Conferência (rodar à mão):
-- select count(*), round(sum(custo_medio), 2) from public.prod_receita;  -- 169 e 6432.09
-- select count(*) from public.prod_produto;                              -- 0 logo depois da mudança

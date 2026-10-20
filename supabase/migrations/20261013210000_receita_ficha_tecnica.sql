-- Ficha técnica: a receita passa a ser feita de PRODUTOS, e o custo dela sai
-- do preço deles.
--
-- A lógica do dono (13/10/2026): a equipe da Regra 3 cadastra os produtos (o
-- buffet também pode, com os preços da região e dos fornecedores dele); a
-- receita lista obrigatoriamente cada produto e a quantidade; o custo é
-- calculado pela tabela de produtos. É a base da precificação do buffet.
--
-- O que muda:
--
-- 1. `prod_receita_item`: os produtos de cada receita, com a quantidade
--    LÍQUIDA (já limpa) na medida do produto. O que se compra a mais por causa
--    da perda é o fator de correção do produto, que entra na conta do custo.
--
-- 2. `prod_receita.embalagem` vira `rendimento`: quanto de receita pronta os
--    produtos da ficha rendem (1000 = 1 kg ou 1 litro). O custo da ficha
--    dividido pelo rendimento é o custo por kg. As receitas que vieram com
--    outra quantidade (o café em pacote de 500 g, o refrigerante de 2 litros)
--    passam para 1000, com o custo da planilha ajustado na mesma proporção: o
--    tamanho da embalagem é coisa do produto, não da receita.
--
-- 3. `custo_medio` continua guardado, agora só como o custo que veio da
--    planilha, para comparar com o calculado.
--
-- 4. `ficha_estimada`: a ficha foi montada por engenharia reversa (estimativa
--    dos produtos e das quantidades) e ainda não foi conferida pela equipe.
--
-- 5. Preço ESTIMADO (`origem = 'estimativa'`): o preço que a Regra 3 estimou
--    enquanto ninguém registrou o preço de verdade. `prod_referencias` passa a
--    dizer quando a mediana é feita só de estimativa, para a tela avisar.
--
-- 6. `prod_salvar_receita` grava a receita e a ficha de uma vez, e recusa
--    receita sem produto. Roda com a permissão de quem chama: as políticas das
--    tabelas continuam mandando.
set local lock_timeout = '5s';

do $pre$
begin
  if to_regclass('public.prod_receita') is null then
    raise exception 'Aplique antes: 20261013190000_produtos_receitas';
  end if;
end
$pre$;

-- ── 1. Rendimento e ficha estimada ─────────────────────────────────────────
do $ren$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'prod_receita' and column_name = 'embalagem') then
    alter table public.prod_receita rename column embalagem to rendimento;
    alter table public.prod_receita rename constraint prod_receita_embalagem_check to prod_receita_rendimento_check;
  end if;
end
$ren$;

alter table public.prod_receita add column if not exists ficha_estimada boolean not null default false;

comment on column public.prod_receita.rendimento is
  'Quanto de receita pronta os produtos da ficha rendem, na medida da receita (1000 = 1 kg ou 1 litro).';
comment on column public.prod_receita.custo_medio is
  'O custo que veio da planilha, para o rendimento. Só referência: o custo que vale sai da ficha técnica.';
comment on column public.prod_receita.ficha_estimada is
  'A ficha técnica foi estimada (engenharia reversa) e ainda não foi conferida.';

update public.prod_receita
   set custo_medio = round(custo_medio / rendimento * 1000, 2),
       rendimento = 1000
 where medida <> 'un' and rendimento <> 1000;

-- ── 2. Os produtos da receita ──────────────────────────────────────────────
create table if not exists public.prod_receita_item (
  id          uuid primary key default gen_random_uuid(),
  receita_id  uuid not null references public.prod_receita(id) on delete cascade,
  -- `restrict`: produto que está em ficha não se apaga, marca-se inativo.
  produto_id  uuid not null references public.prod_produto(id) on delete restrict,
  -- Quantidade líquida, na medida do produto (g, ml ou unidades).
  quantidade  numeric not null,
  ordem       integer not null default 0,
  constraint prod_receita_item_quantidade_check check (quantidade > 0),
  constraint prod_receita_item_unico unique (receita_id, produto_id)
);

comment on table public.prod_receita_item is
  'Ficha técnica: os produtos de cada receita, com a quantidade líquida na medida do produto.';

create index if not exists idx_prod_receita_item_produto on public.prod_receita_item (produto_id);

-- Receita da base só usa produto da base: o produto de um buffet não aparece
-- para os outros, e a receita ficaria sem custo para eles. Receita de buffet
-- usa a base e os produtos do próprio buffet.
create or replace function public.prod_receita_item_confere()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_receita uuid;
  v_produto uuid;
begin
  select r.empresa_id into v_receita from public.prod_receita r where r.id = new.receita_id;
  select p.empresa_id into v_produto from public.prod_produto p where p.id = new.produto_id;
  if v_produto is not null and v_produto is distinct from v_receita then
    raise exception 'O produto não pertence à mesma lista da receita' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function public.prod_receita_item_confere() from public, anon, authenticated;

drop trigger if exists trg_prod_receita_item_confere on public.prod_receita_item;
create trigger trg_prod_receita_item_confere before insert or update on public.prod_receita_item
  for each row execute function public.prod_receita_item_confere();

alter table public.prod_receita_item enable row level security;
grant select, insert, update, delete on public.prod_receita_item to authenticated;
revoke all on public.prod_receita_item from anon;

-- Quem lê a receita lê a ficha: o `exists` passa pela política da receita.
drop policy if exists prod_leitura on public.prod_receita_item;
create policy prod_leitura on public.prod_receita_item for select to authenticated
  using (exists (select 1 from public.prod_receita r where r.id = receita_id));

drop policy if exists prod_escrita on public.prod_receita_item;
create policy prod_escrita on public.prod_receita_item for all to authenticated
  using (
    private.pode_editar_crm()
    and exists (select 1 from public.prod_receita r
                 where r.id = receita_id and r.empresa_id = private.empresa_produtos())
  )
  with check (
    private.pode_editar_crm()
    and exists (select 1 from public.prod_receita r
                 where r.id = receita_id and r.empresa_id = private.empresa_produtos())
    and exists (select 1 from public.prod_produto p where p.id = produto_id)
  );

drop policy if exists prod_admin on public.prod_receita_item;
create policy prod_admin on public.prod_receita_item for all to authenticated
  using (private.e_admin()) with check (private.e_admin());

-- ── 3. Preço estimado ──────────────────────────────────────────────────────
alter table public.prod_preco drop constraint if exists prod_preco_origem_check;
alter table public.prod_preco add constraint prod_preco_origem_check
  check (origem in ('manual', 'nota', 'importacao', 'estimativa'));

-- A mesma função de 20261013150000, com três colunas a mais: a mediana é feita
-- SÓ de estimativa? O tipo de retorno muda, então a função é recriada.
drop function if exists public.prod_referencias(text, text);
create function public.prod_referencias(p_uf text default null, p_cidade text default null)
returns table (
  produto_id   uuid,
  cidade_preco numeric, cidade_n integer,
  uf_preco     numeric, uf_n     integer,
  geral_preco  numeric, geral_n  integer,
  cidade_estimado boolean, uf_estimado boolean, geral_estimado boolean
)
language sql
stable
security definer
set search_path to 'public'
as $$
  with ultimos as (
    select distinct on (pr.produto_id, pr.empresa_id, pr.uf, pr.cidade_chave)
           pr.produto_id, pr.preco_base, pr.uf, pr.cidade_chave, (pr.origem = 'estimativa') as estimado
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
         count(*)::integer,
         coalesce(bool_and(u.estimado) filter (where u.uf = a.uf and u.cidade_chave = a.cidade and a.cidade <> ''), false),
         coalesce(bool_and(u.estimado) filter (where u.uf = a.uf), false),
         coalesce(bool_and(u.estimado), false)
    from ultimos u cross join alvo a
   group by u.produto_id, a.uf, a.cidade;
$$;
revoke execute on function public.prod_referencias(text, text) from public, anon;
grant execute on function public.prod_referencias(text, text) to authenticated;

-- ── 4. Gravar a receita com a ficha ────────────────────────────────────────
-- Uma transação só: a receita nunca fica gravada sem os produtos. `invoker`:
-- quem não pode escrever na receita ou na ficha é barrado pelas políticas.
create or replace function public.prod_salvar_receita(p_receita jsonb, p_itens jsonb)
returns uuid
language plpgsql
security invoker
set search_path to 'public'
as $$
declare
  v_id uuid := nullif(p_receita->>'id', '')::uuid;
begin
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'A receita precisa de pelo menos um produto na ficha técnica' using errcode = 'check_violation';
  end if;

  if v_id is null then
    insert into public.prod_receita (
      empresa_id, nome, categoria, medida, porcao, fator_correcao, rendimento,
      custo_medio, custo_em, observacoes, ativo, ficha_estimada
    ) values (
      nullif(p_receita->>'empresa_id', '')::uuid,
      p_receita->>'nome',
      p_receita->>'categoria',
      coalesce(p_receita->>'medida', 'g'),
      nullif(p_receita->>'porcao', '')::numeric,
      coalesce(nullif(p_receita->>'fator_correcao', '')::numeric, 1),
      coalesce(nullif(p_receita->>'rendimento', '')::numeric, 1000),
      nullif(p_receita->>'custo_medio', '')::numeric,
      nullif(p_receita->>'custo_em', '')::date,
      nullif(p_receita->>'observacoes', ''),
      coalesce((p_receita->>'ativo')::boolean, true),
      coalesce((p_receita->>'ficha_estimada')::boolean, false)
    ) returning id into v_id;
  else
    -- A empresa da receita não muda na edição.
    update public.prod_receita set
      nome           = p_receita->>'nome',
      categoria      = p_receita->>'categoria',
      medida         = coalesce(p_receita->>'medida', 'g'),
      porcao         = nullif(p_receita->>'porcao', '')::numeric,
      fator_correcao = coalesce(nullif(p_receita->>'fator_correcao', '')::numeric, 1),
      rendimento     = coalesce(nullif(p_receita->>'rendimento', '')::numeric, 1000),
      observacoes    = nullif(p_receita->>'observacoes', ''),
      ativo          = coalesce((p_receita->>'ativo')::boolean, true),
      ficha_estimada = coalesce((p_receita->>'ficha_estimada')::boolean, false)
    where id = v_id;
    if not found then
      raise exception 'Receita não encontrada ou sem permissão para alterar' using errcode = 'insufficient_privilege';
    end if;
    delete from public.prod_receita_item where receita_id = v_id;
  end if;

  insert into public.prod_receita_item (receita_id, produto_id, quantidade, ordem)
  select v_id, (i->>'produto_id')::uuid, (i->>'quantidade')::numeric, ord::integer
    from jsonb_array_elements(p_itens) with ordinality as t(i, ord);

  return v_id;
end;
$$;
revoke execute on function public.prod_salvar_receita(jsonb, jsonb) from public, anon;
grant execute on function public.prod_salvar_receita(jsonb, jsonb) to authenticated;

-- Conferência (rodar à mão):
-- select count(*) from public.prod_receita where rendimento <> 1000;         -- só as medidas em unidade
-- select count(*) from pg_policies where tablename = 'prod_receita_item';    -- 3

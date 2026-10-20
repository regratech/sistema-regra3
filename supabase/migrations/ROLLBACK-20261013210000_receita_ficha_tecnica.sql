-- Desfaz 20261013210000_receita_ficha_tecnica.sql: sai a ficha técnica das
-- receitas, o preço estimado e a gravação da receita com a ficha.
--
-- Antes de rodar, volte o site para a versão anterior: o site novo grava a
-- receita por `prod_salvar_receita` e lê `rendimento`.
--
-- APAGA DADO: a ficha técnica de todas as receitas e todo preço estimado. O
-- custo da planilha (`custo_medio`) fica, e volta a ser o custo da receita. As
-- receitas que tinham outra embalagem (café, refrigerante) continuam em 1000,
-- com o custo já ajustado. Para guardar antes:
-- select * from public.prod_receita_item;
-- select * from public.prod_preco where origem = 'estimativa';
set local lock_timeout = '5s';

drop function if exists public.prod_salvar_receita(jsonb, jsonb);

drop table if exists public.prod_receita_item;
drop function if exists public.prod_receita_item_confere();

delete from public.prod_preco where origem = 'estimativa';
alter table public.prod_preco drop constraint if exists prod_preco_origem_check;
alter table public.prod_preco add constraint prod_preco_origem_check
  check (origem in ('manual', 'nota', 'importacao'));

alter table public.prod_receita drop column if exists ficha_estimada;
alter table public.prod_receita rename column rendimento to embalagem;
alter table public.prod_receita rename constraint prod_receita_rendimento_check to prod_receita_embalagem_check;

-- prod_referencias volta ao retorno de 20261013150000, sem as colunas de estimativa.
drop function if exists public.prod_referencias(text, text);
create function public.prod_referencias(p_uf text default null, p_cidade text default null)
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

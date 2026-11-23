-- Cadastro de itens (passo 1): a base da Regra 3 passa para o cadastro novo.
--
-- Copia cada produto da BASE (`prod_produto` com `empresa_id` nulo) para a
-- biblioteca da Regra 3 em `cad_item`, com o preço da embalagem do último
-- preço da base. Os produtos de buffet (`empresa_id` preenchido) não entram:
-- hoje não existe nenhum e a cópia deles é assunto de outro passo.
--
-- Decisões:
--
-- 1. Só ACRESCENTA. O item de um produto nasce uma vez (`legado_produto_id` é
--    único; `on conflict ... do nothing`), então a migração pode rodar de
--    novo sem duplicar e sem desfazer o que o admin já corrigiu em `cad_item`.
--    Nada é alterado ou apagado, nem em `cad_item` nem em `prod_*`.
--
-- 2. Medida: g vira kg, ml vira L, un vira und. A embalagem acompanha:
--    1000 g = 1 kg; 2000 ml = 2 L; 12 un = 12 und.
--
-- 3. Tipo: as categorias "Bebidas sem álcool" e "Bebidas com álcool" viram
--    `bebida`; o resto, `alimento`. Suprimento não existe na base antiga.
--
-- 4. Preço: vale o último preço da base de cada produto (maior `data`, depois
--    `criado_em`). O preço antigo vem para uma embalagem (`prod_preco.embalagem`)
--    que pode ser diferente da do produto; por isso o preço da embalagem do
--    item é preço x (embalagem do produto / embalagem do preço), com 2 casas.
--    Resultado que não passa de zero, ou produto sem preço, fica sem preço
--    (nulo). A fonte guarda de onde veio: 'Regra 3 (estimativa)',
--    'Regra 3 (planilha)' ou 'Regra 3'; a data é a do preço. Preço que arredonda para
--    zero deixa preço, fonte e data nulos.
--
-- 5. `fc` leva o fator de correção real do produto (nunca nulo na origem).
--    `codigo`, `subcategoria` e `tipo_embalagem` ficam nulos.
set local lock_timeout = '5s';

do $pre$
begin
  if to_regclass('public.cad_item') is null then
    raise exception 'Aplique antes: 20261124120000_cadastro_itens (public.cad_item)';
  end if;
  if to_regclass('public.prod_preco') is null then
    raise exception 'Aplique antes: 20261013150000_produtos_e_precos (public.prod_preco)';
  end if;
end
$pre$;

with ultimo_preco as (
  select distinct on (produto_id)
         produto_id, preco, embalagem, data, origem
    from public.prod_preco
   where empresa_id is null
   order by produto_id, data desc, criado_em desc, id
)
insert into public.cad_item (
  empresa_id, tipo, nome, categoria, unidade, fc, quantidade_embalagem,
  preco_embalagem, preco_base_fonte, preco_base_data,
  marca, codigo_barras, observacoes, ativo, legado_produto_id
)
select
  null,
  case when p.categoria in ('Bebidas sem álcool', 'Bebidas com álcool') then 'bebida' else 'alimento' end,
  p.nome,
  p.categoria,
  case p.medida when 'g' then 'kg' when 'ml' then 'L' else 'und' end,
  p.fator_correcao,
  case when p.medida in ('g', 'ml') then trim_scale(p.embalagem / 1000) else trim_scale(p.embalagem) end,
  case when round(pr.preco * p.embalagem / pr.embalagem, 2) > 0
       then round(pr.preco * p.embalagem / pr.embalagem, 2) end,
  case when round(pr.preco * p.embalagem / pr.embalagem, 2) > 0
       then case pr.origem
              when 'estimativa' then 'Regra 3 (estimativa)'
              when 'importacao' then 'Regra 3 (planilha)'
              else 'Regra 3'
            end
  end,
  case when round(pr.preco * p.embalagem / pr.embalagem, 2) > 0 then pr.data end,
  p.marca,
  p.codigo_barras,
  p.observacoes,
  p.ativo,
  p.id
  from public.prod_produto p
  left join ultimo_preco pr on pr.produto_id = p.id
 where p.empresa_id is null
on conflict (legado_produto_id) do nothing;

-- ════════════════════════════════════════════════════════════════════════════
-- Conferência (rodar à mão):
-- select (select count(*) from public.cad_item where legado_produto_id is not null) as itens,
--        (select count(*) from public.prod_produto where empresa_id is null) as produtos;
--   -- iguais (256 em 23/11/2026)
-- select tipo, count(*) from public.cad_item where legado_produto_id is not null
--  group by 1 order by 1;                                  -- alimento / bebida
-- select count(*) from public.cad_item
--  where legado_produto_id is not null and preco_embalagem is null;  -- sem preço
-- select p.nome, p.medida, p.embalagem, pr.preco, pr.embalagem as emb_preco,
--        i.unidade, i.quantidade_embalagem, i.fc, i.preco_embalagem, i.preco_base_fonte, i.preco_base_data
--   from public.cad_item i
--   join public.prod_produto p on p.id = i.legado_produto_id
--   left join lateral (select * from public.prod_preco x
--                       where x.produto_id = p.id and x.empresa_id is null
--                       order by x.data desc, x.criado_em desc, x.id limit 1) pr on true
--  order by random() limit 5;                              -- 5 lado a lado
-- select categoria, count(*) from public.cad_item
--  where legado_produto_id is not null
--    and categoria in ('Embalagens e descartáveis','Limpeza','Decoração') group by 1;
--   -- esperado 0 (conferido em 23/11: a base não tem essas categorias)

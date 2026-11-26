-- Cadastro de itens (passo 2): as receitas da base da Regra 3 passam para as
-- fichas técnicas novas.
--
-- Copia cada receita da BASE (`prod_receita` com `empresa_id` nulo) para a
-- biblioteca da Regra 3 em `cad_ficha`, como PRATO, e as linhas dela
-- (`prod_receita_item`) para `cad_ficha_componente`, apontando para o item que
-- o passo 1 criou de cada produto (`cad_item.legado_produto_id`). Em 26/11/2026:
-- 342 receitas, todas da base (311 em g, 17 em ml, 14 em un), 1.757 linhas.
--
-- Decisões:
--
-- 1. O MESMO id: `cad_ficha.id` = `prod_receita.id`, e `legado_receita_id`
--    também. Os `receita_id` já gravados (orçamentos, cardápios prontos, selos
--    da proposta) continuam apontando para o prato certo.
--
-- 2. Só ACRESCENTA. A ficha de uma receita nasce uma vez (`on conflict (id) do
--    nothing`, e a receita que já tem ficha pelo `legado_receita_id` fica de
--    fora); as linhas só entram na ficha da carga que ainda não tem nenhuma.
--    Rodar de novo não duplica nada e não desfaz o que o admin já corrigiu.
--    Nada é alterado ou apagado, nem em `cad_*` nem em `prod_*`.
--
-- 3. A ficha e as linhas entram nesta MESMA transação, e `criado_em` fica no
--    padrão (`now()`): o gatilho dos componentes não sobe a versão de ficha
--    criada na mesma transação, então as 342 começam na versão 1.
--    Aplicar o arquivo inteiro numa transação só (SQL Editor do Supabase, ou `psql -1 -f`): é isso que deixa as 342 fichas na versão 1.
--
-- 4. Campos: `medida` g / ml / un vira a unidade do rendimento g / ml / und;
--    `rendimento`, `porcao` (na mesma unidade), `fator_correcao`, `nome`,
--    `categoria`, `observacoes` e `ativo` vêm iguais; `ficha_estimada` vira
--    `estimada`; `descricao` nula e `passos` vazio. `custo_medio` (o custo da
--    planilha, para o rendimento) vira `custo_informado` só quando passa de
--    zero.
--
-- 5. Linhas: a quantidade é a LÍQUIDA, na medida do produto antigo, e vem
--    igual; a `unidade` é essa medida (g, ml; un vira und). O item novo está
--    em kg / L / und: a conta do código converte. A `ordem` é 1, 2, 3... na
--    ordem antiga (empate pelo produto), a mesma que a tela grava, para o
--    primeiro "Salvar" sem mudança não regravar as linhas.
--
-- 6. Tudo ou nada por ficha: se algum produto de uma receita não tem item na
--    biblioteca (o passo 1 não rodou para ele), a ficha entra SEM linhas, nunca
--    pela metade. Depois de criar o item, rodar de novo completa a ficha.
set local lock_timeout = '5s';

do $pre$
declare _falta text[] := '{}';
begin
  if to_regclass('public.cad_ficha') is null then
    _falta := _falta || '20261126120000_cadastro_fichas (public.cad_ficha)'::text;
  end if;
  if to_regclass('public.cad_ficha_componente') is null then
    _falta := _falta || '20261126120000_cadastro_fichas (public.cad_ficha_componente)'::text;
  end if;
  if to_regclass('public.cad_item') is null then
    _falta := _falta || '20261124120000_cadastro_itens (public.cad_item)'::text;
  end if;
  if cardinality(_falta) > 0 then
    raise exception 'Aplique antes: %', array_to_string(_falta, '; ');
  end if;
end
$pre$;

-- ════════════════════════════════════════════════════════════════════════════
-- 1. As fichas (uma por receita da base, com o mesmo id)
-- ════════════════════════════════════════════════════════════════════════════
insert into public.cad_ficha (
  id, empresa_id, tipo, nome, categoria, descricao,
  rendimento_quantidade, rendimento_unidade, porcao_quantidade, fator_correcao,
  passos, observacoes, estimada, ativo, custo_informado, legado_receita_id
)
select r.id, null, 'prato', r.nome, r.categoria, null,
       r.rendimento,
       case r.medida when 'g' then 'g' when 'ml' then 'ml' else 'und' end,
       r.porcao,
       r.fator_correcao,
       '{}'::text[],
       r.observacoes,
       r.ficha_estimada,
       r.ativo,
       case when r.custo_medio > 0 then r.custo_medio end,
       r.id
  from public.prod_receita r
 where r.empresa_id is null
   -- a receita que já virou ficha (por outro caminho) não entra de novo
   and not exists (select 1 from public.cad_ficha f where f.legado_receita_id = r.id)
on conflict (id) do nothing;

-- ════════════════════════════════════════════════════════════════════════════
-- 2. As linhas (só nas fichas da carga que ainda não têm nenhuma)
-- ════════════════════════════════════════════════════════════════════════════
insert into public.cad_ficha_componente (ficha_id, ordem, item_id, quantidade, unidade)
select f.id,
       row_number() over (partition by i.receita_id order by i.ordem, i.produto_id),
       ci.id,
       i.quantidade,
       case p.medida when 'g' then 'g' when 'ml' then 'ml' else 'und' end
  from public.prod_receita_item i
  join public.cad_ficha f on f.id = i.receita_id
                         and f.legado_receita_id = i.receita_id
                         and f.empresa_id is null
  join public.prod_produto p on p.id = i.produto_id
  join public.cad_item ci on ci.legado_produto_id = i.produto_id and ci.empresa_id is null
 where not exists (select 1 from public.cad_ficha_componente c where c.ficha_id = f.id)
   -- tudo ou nada: todo produto da receita precisa ter o item dele na biblioteca
   and not exists (
     select 1
       from public.prod_receita_item x
       left join public.cad_item y on y.legado_produto_id = x.produto_id and y.empresa_id is null
      where x.receita_id = i.receita_id and y.id is null
   );

-- ════════════════════════════════════════════════════════════════════════════
-- Conferência (rodar à mão):
-- select count(*) from public.cad_ficha where legado_receita_id is not null;  -- 342
-- select count(*) from public.cad_ficha_componente c join public.cad_ficha f on f.id = c.ficha_id
--  where f.legado_receita_id is not null;  -- 1757
-- select count(*) from public.cad_ficha_componente
--  where item_id is null and preparo_id is null;  -- 0 (componente sem item)
-- select count(*) from public.cad_ficha f
--  where f.legado_receita_id is not null
--    and not exists (select 1 from public.cad_ficha_componente c where c.ficha_id = f.id);
--   -- 0 (ficha da carga sem linha = algum produto dela ficou sem item no passo 1)
-- select count(*) from public.cad_ficha
--  where legado_receita_id is not null and (id <> legado_receita_id or versao <> 1);  -- 0
-- select rendimento_unidade, count(*) from public.cad_ficha
--  where legado_receita_id is not null group by 1 order by 1;  -- g 311, ml 17, und 14
--
-- O custo antigo e o novo de cada ficha, lado a lado; as diferenças acima de
-- R$ 0,01 vêm primeiro, marcadas '** DIFERENTE **' (esperado: nenhuma).
-- Antigo: quantidade × FC do produto × preço por g / ml / un do último preço
-- da base (`prod_preco.preco_base` = preço ÷ embalagem). Novo: quantidade
-- convertida para a unidade do item × preço da embalagem ÷ tamanho da
-- embalagem × FC do item. Linha sem preço de um lado ou do outro sai
-- '** SEM PREÇO **' (a soma dela fica incompleta).
-- with antigo as (
--   select i.receita_id,
--          sum(i.quantidade * p.fator_correcao * pr.preco_base) as custo,
--          count(*) filter (where pr.preco_base is null) as sem_preco
--     from public.prod_receita_item i
--     join public.prod_produto p on p.id = i.produto_id
--     left join lateral (select x.preco_base from public.prod_preco x
--                         where x.produto_id = p.id and x.empresa_id is null
--                         order by x.data desc, x.criado_em desc, x.id limit 1) pr on true
--    group by i.receita_id
-- ), novo as (
--   select c.ficha_id,
--          sum(c.quantidade
--                * (case c.unidade when 'kg' then 1000 when 'L' then 1000 else 1 end)
--                / (case ci.unidade when 'kg' then 1000 when 'L' then 1000 else 1 end)
--                * ci.preco_embalagem / ci.quantidade_embalagem * coalesce(ci.fc, 1)) as custo,
--          count(*) filter (where ci.preco_embalagem is null) as sem_preco
--     from public.cad_ficha_componente c
--     join public.cad_item ci on ci.id = c.item_id
--    group by c.ficha_id
-- )
-- select f.nome, f.rendimento_quantidade, f.rendimento_unidade,
--        round(a.custo, 2) as custo_antigo, round(n.custo, 2) as custo_novo,
--        round(n.custo - a.custo, 4) as diferenca,
--        a.sem_preco as antigo_sem_preco, n.sem_preco as novo_sem_preco,
--        case when abs(coalesce(n.custo, 0) - coalesce(a.custo, 0)) > 0.01 then '** DIFERENTE **'
--             when a.sem_preco > 0 or n.sem_preco > 0 then '** SEM PREÇO **'
--             else 'ok' end as conferencia
--   from public.cad_ficha f
--   left join antigo a on a.receita_id = f.legado_receita_id
--   left join novo n on n.ficha_id = f.id
--  where f.legado_receita_id is not null
--  order by abs(coalesce(n.custo, 0) - coalesce(a.custo, 0)) desc, f.nome;

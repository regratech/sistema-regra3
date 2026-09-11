-- Filtros da lista de vendas do Guru (produto, oferta, forma de pagamento) e
-- fechamento das RPCs do painel para administradores.
--
-- Duas coisas em uma migration porque saíram do mesmo lugar: ao acrescentar os
-- filtros vi que as funções que a aba Guru usa são SECURITY DEFINER e estavam
-- liberadas para `authenticated`. Elas passam por cima do RLS das tabelas
-- guru_*, que é só de admin — ou seja, qualquer usuário logado do sistema
-- conseguia ler a base inteira de clientes e vendas chamando a RPC direto.
-- O padrão da casa (calendario.suporte_tickets_admin) é conferir o papel
-- DENTRO da função e devolver vazio para quem não é admin.

-- ── Opções dos filtros ────────────────────────────────────────────────────
-- Uma chamada só devolve as três listas. As ofertas acompanham o produto
-- escolhido: são 342 no total e ninguém procura oferta sem saber o produto.
-- Ordem por volume de vendas, não alfabética — o dropdown já tem busca, e
-- quem abre a lista quase sempre quer um dos campeões de venda.
create or replace function calendario.guru_opcoes_vendas(p_produto text default '')
returns jsonb
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $$
  select case when calendario.has_role(auth.uid(), 'admin') then jsonb_build_object(
    'produtos', coalesce((
      select jsonb_agg(x.nome order by x.n desc, x.nome)
        from (select produto_nome as nome, count(*) as n
                from calendario.guru_vendas
               where produto_nome is not null
               group by 1) x
    ), '[]'::jsonb),
    'ofertas', coalesce((
      select jsonb_agg(x.nome order by x.n desc, x.nome)
        from (select oferta_nome as nome, count(*) as n
                from calendario.guru_vendas
               where oferta_nome is not null
                 and (coalesce(btrim(p_produto), '') = '' or produto_nome = p_produto)
               group by 1) x
    ), '[]'::jsonb),
    'metodos', coalesce((
      select jsonb_agg(x.nome order by x.n desc)
        from (select metodo as nome, count(*) as n
                from calendario.guru_vendas
               where metodo is not null
               group by 1) x
    ), '[]'::jsonb)
  ) else '{}'::jsonb end;
$$;

revoke execute on function calendario.guru_opcoes_vendas(text) from public, anon;
grant  execute on function calendario.guru_opcoes_vendas(text) to authenticated, service_role;

-- ── Lista de vendas ───────────────────────────────────────────────────────
-- A assinatura muda (três parâmetros novos), então a versão antiga sai: com as
-- duas no ar o PostgREST teria duas candidatas para a mesma chamada.
drop function if exists calendario.guru_listar_vendas(text, text, text, boolean, integer, integer);

create or replace function calendario.guru_listar_vendas(
  p_busca   text    default '',
  p_status  text    default '',
  p_produto text    default '',
  p_oferta  text    default '',
  p_metodo  text    default '',
  p_ordem   text    default 'data',
  p_asc     boolean default false,
  p_limite  integer default 50,
  p_offset  integer default 0
)
returns table (
  transacao_id text, comprador_id text, comprador_nome text, comprador_email text,
  produto_nome text, oferta_nome text, status text, pagou boolean,
  valor numeric, metodo text, criada_em timestamptz, total bigint
)
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $$
  with filtrado as (
    select v.transacao_id, v.comprador_id,
           c.nome as comprador_nome, c.email as comprador_email,
           v.produto_nome, v.oferta_nome, v.status, v.pagou, v.valor, v.metodo, v.criada_em
      from calendario.guru_vendas v
      left join calendario.guru_compradores c on c.comprador_id = v.comprador_id
     where calendario.has_role(auth.uid(), 'admin')
       and (coalesce(btrim(p_busca), '') = ''
            or v.produto_nome ilike '%' || btrim(p_busca) || '%'
            or c.nome        ilike '%' || btrim(p_busca) || '%'
            or c.email       ilike '%' || btrim(p_busca) || '%')
       and (coalesce(p_status, '') = ''
            or (p_status = 'pagas' and v.pagou)
            or (p_status <> 'pagas' and v.status = p_status))
       -- Nome, e não id: é o que a tela mostra e o que o filtro devolve.
       and (coalesce(btrim(p_produto), '') = '' or v.produto_nome = p_produto)
       and (coalesce(btrim(p_oferta),  '') = '' or v.oferta_nome  = p_oferta)
       and (coalesce(btrim(p_metodo),  '') = '' or v.metodo       = p_metodo)
  )
  select f.*, count(*) over () as total
    from filtrado f
   order by
     -- Sem CASE em ORDER BY dá para escrever isso de forma mais curta, mas
     -- ilegível. Explícito é melhor numa função que a tela chama sempre.
     case when p_ordem = 'data'    and     p_asc then f.criada_em    end asc  nulls last,
     case when p_ordem = 'data'    and not p_asc then f.criada_em    end desc nulls last,
     case when p_ordem = 'valor'   and     p_asc then f.valor        end asc  nulls last,
     case when p_ordem = 'valor'   and not p_asc then f.valor        end desc nulls last,
     case when p_ordem = 'produto' and     p_asc then f.produto_nome end asc  nulls last,
     case when p_ordem = 'produto' and not p_asc then f.produto_nome end desc nulls last,
     case when p_ordem = 'cliente' and     p_asc then f.comprador_nome end asc  nulls last,
     case when p_ordem = 'cliente' and not p_asc then f.comprador_nome end desc nulls last,
     case when p_ordem = 'status'  and     p_asc then f.status       end asc  nulls last,
     case when p_ordem = 'status'  and not p_asc then f.status       end desc nulls last,
     f.criada_em desc nulls last
   limit greatest(1, least(coalesce(p_limite, 50), 200))
  offset greatest(0, coalesce(p_offset, 0));
$$;

revoke execute on function calendario.guru_listar_vendas(text, text, text, text, text, text, boolean, integer, integer) from public, anon;
grant  execute on function calendario.guru_listar_vendas(text, text, text, text, text, text, boolean, integer, integer) to authenticated, service_role;

-- ── As outras RPCs do painel, com a mesma trava ───────────────────────────

create or replace function calendario.guru_numeros()
returns jsonb
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $$
  select case when calendario.has_role(auth.uid(), 'admin') then jsonb_build_object(
    'clientes',    (select count(*) from calendario.guru_compradores),
    'vendas',      (select count(*) from calendario.guru_vendas),
    'pagas',       (select count(*) from calendario.guru_vendas where pagou),
    'faturamento', (select coalesce(sum(valor), 0) from calendario.guru_vendas where pagou),
    -- Ticket médio sobre o que foi PAGO. Incluir recusadas e reembolsadas
    -- daria um número menor que a realidade e ninguém entenderia por quê.
    'ticket',      (select coalesce(avg(valor), 0) from calendario.guru_vendas where pagou),
    -- Quem comprou (e pagou) mais de uma vez. É a métrica que separa base
    -- crescendo de base girando.
    'clientes_recorrentes', (select count(*) from calendario.guru_compradores where compras_pagas > 1),
    'primeira_venda', (select min(criada_em) from calendario.guru_vendas),
    'ultima_venda',   (select max(criada_em) from calendario.guru_vendas)
  ) else '{}'::jsonb end;
$$;

create or replace function calendario.guru_resumo_produtos()
returns table (produto_id text, pagas bigint, total bigint, ultima_venda timestamptz, esperando bigint)
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $$
  with vendas as (
    select v.produto_id,
           count(*) filter (where v.pagou) as pagas,
           count(*)                        as total,
           max(v.criada_em) filter (where v.pagou) as ultima_venda
      from calendario.guru_vendas v
     where v.produto_id is not null
     group by v.produto_id
  ), parados as (
    select e.produto_id, count(*) as esperando
      from calendario.guru_eventos e
     where e.situacao = 'revisao' and e.produto_id is not null
     group by e.produto_id
  )
  select coalesce(v.produto_id, p.produto_id),
         coalesce(v.pagas, 0),
         coalesce(v.total, 0),
         v.ultima_venda,
         coalesce(p.esperando, 0)
    from vendas v
    full outer join parados p on p.produto_id = v.produto_id
   where calendario.has_role(auth.uid(), 'admin');
$$;

-- Esta escreve, e quem a chama é o importador (service_role, sem auth.uid()).
-- Sem admin e sem service_role o CTE nasce vazio: nenhuma linha é atualizada
-- e a função devolve 0.
create or replace function calendario.guru_resumir_compradores()
returns integer
language sql
security definer
set search_path to 'calendario', 'public'
as $$
  with resumo as (
    select comprador_id,
           min(criada_em) as primeira,
           max(criada_em) as ultima,
           count(*)::int as compras,
           count(*) filter (where pagou)::int as pagas,
           coalesce(sum(valor) filter (where pagou), 0)::numeric(12,2) as total
      from calendario.guru_vendas
     where comprador_id is not null
       and (auth.uid() is null or calendario.has_role(auth.uid(), 'admin'))
     group by comprador_id
  ), aplicado as (
    update calendario.guru_compradores c
       set primeira_compra = r.primeira,
           ultima_compra   = r.ultima,
           compras         = r.compras,
           compras_pagas   = r.pagas,
           valor_total     = r.total,
           atualizado_em   = now()
      from resumo r
     where r.comprador_id = c.comprador_id
    returning 1
  )
  select count(*)::int from aplicado;
$$;

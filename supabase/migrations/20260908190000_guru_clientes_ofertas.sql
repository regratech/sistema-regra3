-- A lista de clientes por OFERTA: uma linha para cada oferta aprovada, mesmo
-- que seja o mesmo cliente. É a visão de quem comprou o quê, com o contato ao
-- lado — diferente da lista de clientes do Guru, que é uma linha por pessoa.
--
-- Só o que foi PAGO. Tentativa recusada não é cliente de nada, e a lista existe
-- para saber quem tem direito ao quê.
--
-- Paginada e contada no banco, como todo o resto: são 2.330 linhas aprovadas e
-- a API REST corta em 1000 sem avisar.
create or replace function calendario.guru_clientes_ofertas(
  p_busca  text    default '',
  p_conta  text    default '',
  p_ordem  text    default 'inscricao',
  p_asc    boolean default false,
  p_limite integer default 50,
  p_offset integer default 0
)
returns table (
  transacao_id text, comprador_id text,
  cadastro_guru timestamptz, nome text, email text, telefone text,
  produto_nome text, oferta_nome text,
  tem_conta boolean, comprada_em timestamptz, valor numeric,
  total bigint
)
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $$
  with filtrado as (
    select v.transacao_id, v.comprador_id,
           c.cadastro_guru, c.nome, c.email, c.telefone,
           v.produto_nome, v.oferta_nome,
           (c.user_id is not null) as tem_conta,
           v.criada_em as comprada_em, v.valor
      from calendario.guru_vendas v
      join calendario.guru_compradores c on c.comprador_id = v.comprador_id
     where calendario.has_role(auth.uid(), 'admin')
       and v.pagou
       and (coalesce(btrim(p_busca), '') = ''
            or c.nome         ilike '%' || btrim(p_busca) || '%'
            or c.email        ilike '%' || btrim(p_busca) || '%'
            or c.telefone     ilike '%' || btrim(p_busca) || '%'
            or v.produto_nome ilike '%' || btrim(p_busca) || '%'
            or v.oferta_nome  ilike '%' || btrim(p_busca) || '%')
       and (coalesce(p_conta, '') = ''
            or (p_conta = 'sim' and c.user_id is not null)
            or (p_conta = 'nao' and c.user_id is null))
  )
  select f.*, count(*) over () as total
    from filtrado f
   order by
     case when p_ordem = 'inscricao' and     p_asc then f.cadastro_guru end asc  nulls last,
     case when p_ordem = 'inscricao' and not p_asc then f.cadastro_guru end desc nulls last,
     case when p_ordem = 'nome'      and     p_asc then f.nome          end asc  nulls last,
     case when p_ordem = 'nome'      and not p_asc then f.nome          end desc nulls last,
     case when p_ordem = 'produto'   and     p_asc then f.produto_nome  end asc  nulls last,
     case when p_ordem = 'produto'   and not p_asc then f.produto_nome  end desc nulls last,
     case when p_ordem = 'oferta'    and     p_asc then f.oferta_nome   end asc  nulls last,
     case when p_ordem = 'oferta'    and not p_asc then f.oferta_nome   end desc nulls last,
     case when p_ordem = 'compra'    and     p_asc then f.comprada_em   end asc  nulls last,
     case when p_ordem = 'compra'    and not p_asc then f.comprada_em   end desc nulls last,
     case when p_ordem = 'conta'     and     p_asc then f.tem_conta::int end asc  nulls last,
     case when p_ordem = 'conta'     and not p_asc then f.tem_conta::int end desc nulls last,
     -- Desempate estável: sem isso, duas linhas com a mesma data de inscrição
     -- trocam de lugar entre páginas e a pessoa aparece duas vezes (ou some).
     f.comprada_em desc nulls last, f.transacao_id
   limit greatest(1, least(coalesce(p_limite, 50), 200))
  offset greatest(0, coalesce(p_offset, 0));
$$;

revoke execute on function calendario.guru_clientes_ofertas(text, text, text, boolean, integer, integer) from public, anon;
grant  execute on function calendario.guru_clientes_ofertas(text, text, text, boolean, integer, integer) to authenticated, service_role;

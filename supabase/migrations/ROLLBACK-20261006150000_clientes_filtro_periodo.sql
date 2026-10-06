-- Desfaz 20261006150000_clientes_filtro_periodo.sql: guru_clientes_ofertas
-- volta a ter 7 parâmetros, sem p_de e p_ate.
--
-- Antes de rodar, volte o site para a versão sem o filtro de período em
-- Configurações, Clientes. O site com o filtro só manda p_de e p_ate quando o
-- período está escolhido: com o banco desfeito a lista continua abrindo, mas
-- escolher um período dá erro (o PostgREST não acha função com esses nomes) e
-- a tela mostra "Não foi possível carregar as compras." no lugar da lista.
--
-- Nada de dado muda: a função só lê.
set local lock_timeout = '5s';

drop function if exists calendario.guru_clientes_ofertas(text, text, text, boolean, integer, integer, text, date, date);

-- O corpo é o de pg_get_functiondef da produção em 06/10/2026, antes do
-- período (o mesmo de 20260914120000_kirvano.sql).
create or replace function calendario.guru_clientes_ofertas(
  p_busca  text    default '',
  p_conta  text    default '',
  p_ordem  text    default 'inscricao',
  p_asc    boolean default false,
  p_limite integer default 50,
  p_offset integer default 0,
  p_origem text    default ''
)
returns table (
  transacao_id text, comprador_id text,
  cadastro_guru timestamptz, nome text, email text, telefone text,
  produto_nome text, oferta_nome text,
  tem_conta boolean, comprada_em timestamptz, valor numeric,
  email_enviado_em timestamptz,
  origem text,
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
           v.criada_em as comprada_em, v.valor,
           (select max(e.enviado_em)
              from calendario.guru_envio_email e
             where e.enviado_em is not null
               and lower(btrim(e.email)) = lower(btrim(c.email))) as email_enviado_em,
           v.origem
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
       -- A origem fica FORA da busca livre de propósito: digitar "guru"
       -- devolveria a base inteira. Ela tem filtro próprio no cabeçalho.
       and (coalesce(btrim(p_origem), '') = '' or v.origem = btrim(p_origem))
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
     case when p_ordem = 'email'     and     p_asc then f.email_enviado_em end asc  nulls last,
     case when p_ordem = 'email'     and not p_asc then f.email_enviado_em end desc nulls last,
     -- Origem não entra na ordenação: ela é filtro, como a coluna Regra+.
     -- Desempate estável: sem isso, duas linhas com a mesma data trocam de
     -- lugar entre páginas e a pessoa aparece duas vezes (ou some).
     f.comprada_em desc nulls last, f.transacao_id
   limit greatest(1, least(coalesce(p_limite, 50), 200))
  offset greatest(0, coalesce(p_offset, 0));
$$;

revoke execute on function calendario.guru_clientes_ofertas(text, text, text, boolean, integer, integer, text) from public, anon;
grant  execute on function calendario.guru_clientes_ofertas(text, text, text, boolean, integer, integer, text) to authenticated, service_role;

notify pgrst, 'reload schema';

-- Configurações, Clientes: filtro pela data da compra (06/10/2026).
--
-- Pedido do dono: "Na aba Clientes coloca um filtro por data entre". A lista
-- é paginada no banco, então o período tem de entrar na RPC: filtrado só na
-- tela, ele valeria para a página aberta e o contador "N compras aprovadas"
-- continuaria contando a base inteira.
--
-- A data é a da COMPRA (coluna "Compra" da tela, guru_vendas.criada_em), e o
-- dia é o de BRASÍLIA, o mesmo que a tela mostra. "De 01/10 até 05/10" quer
-- dizer criada_em >= 01/10 00:00 de Brasília e < 06/10 00:00 de Brasília. O
-- fim é aberto (menor que o dia seguinte) para não depender de 23:59:59.999
-- e a conversão usa o nome do fuso: se o horário de verão voltar, o banco
-- acompanha sozinho.
--
-- p_de e p_ate são independentes: só p_de vale "daquele dia em diante" e só
-- p_ate "até aquele dia". A tela manda os dois (um dia só vai como de = ate).
--
-- COMPATIBILIDADE (o banco sai antes do site):
--   . site antigo com banco novo: ele chama com os 7 parâmetros nomeados de
--     sempre, e os dois novos têm default null, que é "sem período";
--   . site novo com banco antigo: com o período vazio a tela NÃO manda p_de
--     nem p_ate, e a chamada é a mesma de antes.
-- A versão de 7 parâmetros sai com DROP antes: create or replace com outra
-- lista de argumentos cria uma SEGUNDA função, e com duas sobrecargas a
-- chamada do PostgREST fica ambígua.
--
-- O corpo abaixo saiu de pg_get_functiondef da produção em 06/10/2026 (o
-- mesmo de 20260914120000_kirvano.sql). Fora o período, nada muda: busca,
-- conta, origem, ordenação, desempate, limite e os GRANTs são os de antes.
set local lock_timeout = '5s';

drop function if exists calendario.guru_clientes_ofertas(text, text, text, boolean, integer, integer, text);

create or replace function calendario.guru_clientes_ofertas(
  p_busca  text    default '',
  p_conta  text    default '',
  p_ordem  text    default 'inscricao',
  p_asc    boolean default false,
  p_limite integer default 50,
  p_offset integer default 0,
  p_origem text    default '',
  -- Novos no FIM, como foi com p_origem: chamada posicional antiga continua
  -- casando com os mesmos argumentos de sempre.
  p_de     date    default null,
  p_ate    date    default null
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
       -- O período da compra, pelo dia de Brasília. A conta do fuso é feita
       -- no parâmetro, não na coluna. Índice aqui não ajuda: a função é
       -- security definer com set, o plano sai sem saber se p_de veio, e o
       -- count(*) over () lê tudo o que passa no filtro de qualquer jeito.
       -- Com a base do tamanho de hoje (cerca de 2.400 vendas pagas), não pesa.
       and (p_de  is null or v.criada_em >= (p_de::timestamp at time zone 'America/Sao_Paulo'))
       and (p_ate is null or v.criada_em <  ((p_ate + 1)::timestamp at time zone 'America/Sao_Paulo'))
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

-- Os mesmos GRANTs da versão de 7 parâmetros: só quem está logado (a função
-- confere o admin por dentro) e o service_role. O schema calendario não tem
-- privilégio padrão, então a função nasce com execute para PUBLIC, que sai.
revoke execute on function calendario.guru_clientes_ofertas(text, text, text, boolean, integer, integer, text, date, date) from public, anon;
grant  execute on function calendario.guru_clientes_ofertas(text, text, text, boolean, integer, integer, text, date, date) to authenticated, service_role;

notify pgrst, 'reload schema';

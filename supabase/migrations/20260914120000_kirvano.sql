-- Kirvano como segunda plataforma de venda, no mesmo caminho do Guru.
--
-- O dono passou a vender também na Kirvano e pediu que a compra de lá entre
-- pelo MESMO caminho da compra do Guru: mesma fila, mesmo processador, mesma
-- conta e os mesmos direitos. Do webhook da Kirvano são captados só três
-- campos (nome do comprador, e-mail do comprador e nome do produto), então
-- nada aqui depende de valor, telefone, CPF ou oferta, que não vêm.
--
-- A decisão que sustenta esta migration: as tabelas guru_* continuam sendo as
-- únicas, e o que muda é uma coluna dizendo DE ONDE a compra veio. Renomear
-- tudo para um nome neutro seria migration grande (policies, 17 funções, o
-- front e a documentação) e não mudaria nada para quem usa o sistema. Fica
-- registrado que o nome guru_* passa a servir duas plataformas.
--
-- A origem fica na VENDA e no EVENTO, NUNCA no comprador. guru_compradores é
-- uma linha por pessoa: quem comprar nas duas plataformas não teria resposta
-- única para "de onde veio este comprador". A venda tem origem única, e é a
-- venda que a tela mostra.
--
-- O dono também decidiu que o painel é ÚNICO: as telas do grupo Guru passam a
-- mostrar as duas plataformas e ganham filtro de origem. Por isso as três RPCs
-- que alimentam essas listas mudam de assinatura aqui. E a lista de clientes
-- do grupo Guru, que hoje é lida direto pela API REST, ganha RPC própria:
-- filtrar pessoa por origem exige olhar as VENDAS dela, e pela API REST isso
-- só sairia com junção que duplica linha e estraga a contagem da paginação.
--
-- O QUE NÃO É TOCADO AQUI, e o porquê de cada um:
--
--   calendario.guru_status. Seria natural inserir o vocabulário da Kirvano no
--   catálogo com uma PK (origem, status), e é justamente o que não se pode
--   fazer: calendario.guru_avancar_objeto procura o catálogo com
--   `where s.status = v_status`, sem origem. Com 'approved' existindo duas
--   vezes, esse `select ... into` do plpgsql escolhe uma linha ARBITRÁRIA e
--   não levanta erro nenhum, ou seja, a lápide passaria a usar o rank errado
--   em silêncio e evento atrasado deixaria de ser barrado. Por isso o status
--   da Kirvano é traduzido na BORDA, na Edge Function, para a grafia que já
--   está no catálogo. Custo zero de DDL e zero de risco.
--
--   calendario.user_access_groups. O CHECK continua aceitando só 'manual' e
--   'guru'. calendario.guru_sincronizar_grupos é reconciliação de conjunto:
--   apaga o que não é mais devido filtrando `origem = 'guru'` e insere com
--   'guru' literal, e a PK é (user_id, group_id), uma linha por grupo. Se a
--   mesma pessoa tiver um direito do Guru e um da Kirvano apontando para o
--   mesmo grupo, não existe resposta única para "qual origem" e a coluna
--   mentiria de qualquer jeito. Então 'guru' ali passa a significar "veio de
--   uma compra", que é o que a reconciliação usa, e a plataforma de verdade
--   fica onde ela é sempre inequívoca: em guru_vendas.origem e em
--   guru_direitos.origem, que já é text not null default 'guru' e NÃO tem
--   CHECK, então aceita 'kirvano' sem DDL nenhum.
--
--   Índices. São 3.424 linhas em guru_vendas e as RPCs já varrem o conjunto
--   inteiro por causa do `count(*) over ()`. Um índice em origem não se
--   pagaria.
--
--   Grants e policies. As tabelas guru_* têm RLS ligada, cada uma com uma
--   policy FOR ALL para authenticated exigindo has_role(admin), e os grants
--   são de TABELA: coluna nova já nasce coberta.
--
--   calendario.guru_numeros e calendario.guru_resumo_produtos. Continuam sem
--   parâmetro de origem, de propósito: com o painel único os números do topo
--   somam as duas plataformas, que é o que o dono pediu. Faturamento e ticket
--   médio não se mexem mesmo com venda da Kirvano sem valor, porque sum() e
--   avg() ignoram nulo; só as contagens passam a somar as duas.
--
--   calendario.guru_pegar_lote. É `returns setof calendario.guru_eventos`,
--   então a coluna nova entra no tipo de retorno sozinha, sem recriar a
--   função.

-- ── 1. De onde veio a compra ──────────────────────────────────────────────
alter table calendario.guru_vendas
  add column if not exists origem text not null default 'guru';

alter table calendario.guru_vendas drop constraint if exists guru_vendas_origem_check;
alter table calendario.guru_vendas add constraint guru_vendas_origem_check
  check (origem in ('guru', 'kirvano'));

comment on column calendario.guru_vendas.origem is
  'Plataforma que vendeu: guru ou kirvano. Linha antiga é guru por definição.';

-- NÃO reaproveitar guru_vendas.marketplace para isto: ela guarda o adquirente
-- do pagamento (pagarme, pagarme2, asaas, Stone), que é outro conceito, e
-- escrever 'kirvano' ali estragaria o dado que já está lá.

-- ── 2. A fila precisa saber quem mandou ───────────────────────────────────
-- É a coluna que evita o bloqueio número um. Com `conferir_na_api` ligado (e
-- está ligado hoje), o processador chamaria GET /transactions/<id> na API do
-- GURU para uma venda da Kirvano, receberia 404, e 404 está classificado como
-- erro PERMANENTE: vai para revisão e não volta sozinho. Ninguém seria
-- liberado. Com a origem no evento, o processador pula a conferência quando a
-- linha é da Kirvano.
alter table calendario.guru_eventos
  add column if not exists origem text not null default 'guru';

alter table calendario.guru_eventos drop constraint if exists guru_eventos_origem_check;
alter table calendario.guru_eventos add constraint guru_eventos_origem_check
  check (origem in ('guru', 'kirvano'));

comment on column calendario.guru_eventos.origem is
  'Plataforma que mandou o evento. Com kirvano o processador não confere na API do Guru.';

-- ── 3. Configurações, Clientes: a lista por compra ────────────────────────
-- O RETURNS TABLE muda, e `create or replace` recusa mudança de retorno, então
-- a versão de 6 parâmetros sai antes. O drop é OBRIGATÓRIO: sem ele a função
-- velha continua existindo, vira sobrecarga e a chamada do PostgREST fica
-- ambígua.
--
-- ATENÇÃO para quem for comparar com o repositório: o corpo abaixo saiu de
-- pg_get_functiondef da PRODUÇÃO, não do arquivo
-- 20260908190000_guru_clientes_ofertas.sql, que está DEFASADO. Falta naquele
-- arquivo o campo email_enviado_em e o ramo de ordenação por 'email', que a
-- tela usa na coluna Enviar. Quem recriasse a função a partir do repositório
-- apagaria os dois. Esta migration também conserta essa divergência.
drop function if exists calendario.guru_clientes_ofertas(text, text, text, boolean, integer, integer);

create or replace function calendario.guru_clientes_ofertas(
  p_busca  text    default '',
  p_conta  text    default '',
  p_ordem  text    default 'inscricao',
  p_asc    boolean default false,
  p_limite integer default 50,
  p_offset integer default 0,
  -- Parâmetro novo no FIM, e não ao lado de p_conta, para que chamada
  -- posicional antiga continue casando com o mesmo argumento de sempre.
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

-- ── 4. A lista de vendas do painel ────────────────────────────────────────
-- Mesma história do item 3: o retorno ganha a origem, então a versão de nove
-- parâmetros sai para não virar sobrecarga ambígua.
drop function if exists calendario.guru_listar_vendas(text, text, text, text, text, text, boolean, integer, integer);

create or replace function calendario.guru_listar_vendas(
  p_busca   text    default '',
  p_status  text    default '',
  p_produto text    default '',
  p_oferta  text    default '',
  p_metodo  text    default '',
  p_ordem   text    default 'data',
  p_asc     boolean default false,
  p_limite  integer default 50,
  p_offset  integer default 0,
  p_origem  text    default ''
)
returns table (
  transacao_id text, comprador_id text, comprador_nome text, comprador_email text,
  produto_nome text, oferta_nome text, status text, pagou boolean,
  valor numeric, metodo text, criada_em timestamptz,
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
           c.nome as comprador_nome, c.email as comprador_email,
           v.produto_nome, v.oferta_nome, v.status, v.pagou, v.valor, v.metodo, v.criada_em,
           v.origem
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
       -- Valor exato, não ilike: o domínio é fechado pelo CHECK da coluna.
       and (coalesce(btrim(p_origem),  '') = '' or v.origem       = btrim(p_origem))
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

revoke execute on function calendario.guru_listar_vendas(text, text, text, text, text, text, boolean, integer, integer, text) from public, anon;
grant  execute on function calendario.guru_listar_vendas(text, text, text, text, text, text, boolean, integer, integer, text) to authenticated, service_role;

-- ── 5. As opções dos filtros da tela de vendas ────────────────────────────
-- Com o painel único, produto da Kirvano passa a aparecer no mesmo dropdown do
-- produto do Guru. Quando a pessoa escolhe uma origem, as três listas
-- acompanham: filtrar por Kirvano e continuar vendo produto que só o Guru
-- vende ofereceria um filtro que devolve lista vazia.
--
-- A origem NÃO volta como lista aqui de propósito: o domínio é fechado pelo
-- CHECK da coluna (guru e kirvano) e a tela monta essas duas opções sozinha,
-- sem depender de já existir venda da plataforma para o filtro aparecer.
drop function if exists calendario.guru_opcoes_vendas(text);

create or replace function calendario.guru_opcoes_vendas(
  p_produto text default '',
  p_origem  text default ''
)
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
                 and (coalesce(btrim(p_origem), '') = '' or origem = btrim(p_origem))
               group by 1) x
    ), '[]'::jsonb),
    'ofertas', coalesce((
      select jsonb_agg(x.nome order by x.n desc, x.nome)
        from (select oferta_nome as nome, count(*) as n
                from calendario.guru_vendas
               where oferta_nome is not null
                 and (coalesce(btrim(p_produto), '') = '' or produto_nome = p_produto)
                 and (coalesce(btrim(p_origem),  '') = '' or origem       = btrim(p_origem))
               group by 1) x
    ), '[]'::jsonb),
    'metodos', coalesce((
      select jsonb_agg(x.nome order by x.n desc)
        from (select metodo as nome, count(*) as n
                from calendario.guru_vendas
               where metodo is not null
                 and (coalesce(btrim(p_origem), '') = '' or origem = btrim(p_origem))
               group by 1) x
    ), '[]'::jsonb)
  ) else '{}'::jsonb end;
$$;

revoke execute on function calendario.guru_opcoes_vendas(text, text) from public, anon;
grant  execute on function calendario.guru_opcoes_vendas(text, text) to authenticated, service_role;

-- ── 6. A lista de clientes do painel, uma linha por pessoa ────────────────
-- Esta função é NOVA e existe por causa do painel único. A tela lia
-- guru_compradores direto pela API REST, e por lá não dá para filtrar pessoa
-- por origem: origem mora na VENDA, e a junção necessária duplicaria a pessoa
-- que comprou duas vezes e estragaria o `count exact` que numera as páginas.
--
-- A função repete, de propósito, o comportamento que a tela já tem hoje:
-- mesmas colunas, mesma busca (nome ou e-mail, não telefone), mesmo filtro de
-- conta, mesmas sete ordenações e o mesmo "nulos por último" nas duas
-- direções. O que ela acrescenta é `origens` e o filtro por origem.
--
-- `origens` é ARRAY porque a pergunta não tem resposta única: quem comprou nas
-- duas plataformas tem as duas, e mentir escolhendo uma seria pior do que
-- mostrar as duas. É também a razão de a origem nunca virar coluna em
-- guru_compradores.
--
-- As origens saem de um agrupamento único, não de subconsulta por linha: uma
-- passada em guru_vendas em vez de uma varredura por comprador, e por isso
-- nenhum índice novo é necessário.
create or replace function calendario.guru_listar_compradores(
  p_busca  text    default '',
  p_conta  text    default '',
  p_ordem  text    default 'valor',
  p_asc    boolean default false,
  p_limite integer default 50,
  p_offset integer default 0,
  p_origem text    default ''
)
returns table (
  comprador_id text, nome text, email text, telefone text,
  compras integer, compras_pagas integer, valor_total numeric,
  primeira_compra timestamptz, ultima_compra timestamptz,
  cadastro_guru timestamptz, user_id uuid,
  origens text[],
  total bigint
)
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $$
  with origens_por_comprador as (
    select v.comprador_id, array_agg(distinct v.origem order by v.origem) as origens
      from calendario.guru_vendas v
     where v.comprador_id is not null
     group by v.comprador_id
  ), filtrado as (
    select c.comprador_id, c.nome, c.email, c.telefone,
           c.compras, c.compras_pagas, c.valor_total,
           c.primeira_compra, c.ultima_compra, c.cadastro_guru, c.user_id,
           -- Pessoa importada do cadastro e ainda sem compra nenhuma fica com
           -- lista vazia, e não com nulo: a tela não precisa de dois casos.
           coalesce(o.origens, '{}'::text[]) as origens
      from calendario.guru_compradores c
      left join origens_por_comprador o on o.comprador_id = c.comprador_id
     where calendario.has_role(auth.uid(), 'admin')
       and (coalesce(btrim(p_busca), '') = ''
            or c.nome  ilike '%' || btrim(p_busca) || '%'
            or c.email ilike '%' || btrim(p_busca) || '%')
       and (coalesce(p_conta, '') = ''
            or (p_conta = 'sim' and c.user_id is not null)
            or (p_conta = 'nao' and c.user_id is null))
       -- "Tem ao menos uma compra desta origem". Quem nunca comprou fica de
       -- fora assim que a pessoa escolhe uma plataforma, que é o esperado.
       and (coalesce(btrim(p_origem), '') = ''
            or coalesce(o.origens, '{}'::text[]) @> array[btrim(p_origem)])
  )
  select f.*, count(*) over () as total
    from filtrado f
   order by
     case when p_ordem = 'valor'      and     p_asc then f.valor_total     end asc  nulls last,
     case when p_ordem = 'valor'      and not p_asc then f.valor_total     end desc nulls last,
     case when p_ordem = 'recente'    and     p_asc then f.ultima_compra   end asc  nulls last,
     case when p_ordem = 'recente'    and not p_asc then f.ultima_compra   end desc nulls last,
     case when p_ordem = 'compras'    and     p_asc then f.compras_pagas   end asc  nulls last,
     case when p_ordem = 'compras'    and not p_asc then f.compras_pagas   end desc nulls last,
     -- Tentativa é toda transação, paga ou não: é a coluna que mostra cartão
     -- recusado, boleto vencido e desistência.
     case when p_ordem = 'tentativas' and     p_asc then f.compras         end asc  nulls last,
     case when p_ordem = 'tentativas' and not p_asc then f.compras         end desc nulls last,
     case when p_ordem = 'primeira'   and     p_asc then f.primeira_compra end asc  nulls last,
     case when p_ordem = 'primeira'   and not p_asc then f.primeira_compra end desc nulls last,
     case when p_ordem = 'cadastro'   and     p_asc then f.cadastro_guru   end asc  nulls last,
     case when p_ordem = 'cadastro'   and not p_asc then f.cadastro_guru   end desc nulls last,
     case when p_ordem = 'nome'       and     p_asc then f.nome            end asc  nulls last,
     case when p_ordem = 'nome'       and not p_asc then f.nome            end desc nulls last,
     -- Desempate estável, que a leitura pela API REST não tinha: sem ele duas
     -- pessoas com o mesmo valor trocam de lugar entre páginas.
     f.comprador_id
   limit greatest(1, least(coalesce(p_limite, 50), 200))
  offset greatest(0, coalesce(p_offset, 0));
$$;

revoke execute on function calendario.guru_listar_compradores(text, text, text, boolean, integer, integer, text) from public, anon;
grant  execute on function calendario.guru_listar_compradores(text, text, text, boolean, integer, integer, text) to authenticated, service_role;

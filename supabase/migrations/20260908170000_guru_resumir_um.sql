-- Recalcular o resumo de UM comprador, e não da base inteira.
--
-- A versão sem parâmetro reescrevia as ~2.000 linhas de `guru_compradores` a
-- cada chamada. Isso era aceitável quando quem chamava era a importação (uma
-- vez, no fim de tudo); passa a não ser agora que o processador do webhook
-- chama a cada venda que entra — seriam 2.000 UPDATEs por compra, inflando a
-- tabela para atualizar uma linha.
--
-- O parâmetro tem default nulo, então a chamada sem argumento continua
-- valendo e continua varrendo tudo. A função de zero argumentos SAI: com as
-- duas no ar o PostgREST teria duas candidatas para a mesma chamada.
drop function if exists calendario.guru_resumir_compradores();

create or replace function calendario.guru_resumir_compradores(p_comprador_id text default null)
returns integer
language sql
security definer
set search_path to 'calendario', 'public'
as $$
  with permitido as (
    -- Quem chama é o importador ou o processador (service_role, sem
    -- auth.uid()). Um admin logado também pode; qualquer outro não muda nada.
    select auth.uid() is null or calendario.has_role(auth.uid(), 'admin') as ok
  ), resumo as (
    select comprador_id,
           min(criada_em) as primeira,
           max(criada_em) as ultima,
           count(*)::int as compras,
           count(*) filter (where pagou)::int as pagas,
           coalesce(sum(valor) filter (where pagou), 0)::numeric(12,2) as total
      from calendario.guru_vendas
     where comprador_id is not null
       and (p_comprador_id is null or comprador_id = p_comprador_id)
       and (select ok from permitido)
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
       -- Não reescreve linha que não mudou: sem isso a varredura completa
       -- sujava as 2.000 linhas toda vez, e `atualizado_em` deixava de
       -- significar "mudou alguma coisa".
       and (c.primeira_compra, c.ultima_compra, c.compras, c.compras_pagas, c.valor_total)
           is distinct from (r.primeira, r.ultima, r.compras, r.pagas, r.total)
    returning 1
  )
  select count(*)::int from aplicado;
$$;

revoke execute on function calendario.guru_resumir_compradores(text) from public, anon;
grant  execute on function calendario.guru_resumir_compradores(text) to authenticated, service_role;

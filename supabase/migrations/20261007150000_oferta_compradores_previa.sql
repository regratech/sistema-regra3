-- A prévia da mudança numa oferta mostra QUEM comprou e até quando cada um
-- fica com acesso, e não mais um parágrafo de contas (pedido do dono de
-- 07/10/2026: "quero texto bem menor e em vez de texto manda a prévia dos
-- clientes que terão acesso e até quando, deixando as datas dos que passaram
-- em branco").
--
-- NOVA: calendario.guru_oferta_compradores_previa(oferta, dias). Só leitura,
-- só admin. Uma linha por comprador com venda paga da oferta, a mesma régua
-- de guru_oferta_salvar (20261006230000) para os números da prévia:
--   . a compra é coalesce(confirmada_em, criada_em, importado_em) da venda, a
--     mesma data que a Edge Function guru-processador usa (dataDaCompra);
--   . o fim de cada compra é guru_fim_da_compra(compra, dias): o dia da compra
--     em Brasília é o primeiro e o acesso vale até o fim do último;
--   . quem comprou mais de uma vez fica com a compra mais recente e o maior
--     fim (sem prazo, se a validade é nula);
--   . vale = algum fim nulo ou ainda no futuro, igual ao "vale" que conta
--     compradores_prazo_acabado lá. Assim a lista e os números batem.
-- Não grava nada e não olha a conta de ninguém além de dizer se o comprador
-- já tem login (tem_conta), que a tela não mostra hoje.
--
-- ORDEM COM O SITE: primeiro esta migração, depois o site. Sem ela a tela
-- não acha a função e mostra só o número de compradores.
set local lock_timeout = '5s';

create or replace function calendario.guru_oferta_compradores_previa(
  p_oferta_id    text,
  p_duracao_dias integer
)
returns table (
  comprador_id text,
  nome         text,
  email        text,
  compra_em    timestamptz,
  fim          timestamptz,
  vale         boolean,
  tem_conta    boolean
)
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $$
#variable_conflict use_column
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas administradores podem ver os compradores da oferta.' using errcode = '42501';
  end if;
  if p_duracao_dias is not null and (p_duracao_dias < 1 or p_duracao_dias > 36500) then
    raise exception 'A validade precisa ser um número inteiro de dias, de 1 a 36500.' using errcode = '22023';
  end if;

  return query
  with vendas as (
    select v.comprador_id                                       as comprador,
           coalesce(v.confirmada_em, v.criada_em, v.importado_em) as compra,
           calendario.guru_fim_da_compra(coalesce(v.confirmada_em, v.criada_em, v.importado_em),
                                         p_duracao_dias)          as fim_da_compra
      from calendario.guru_vendas v
     where v.oferta_id = p_oferta_id
       and v.pagou
       and v.comprador_id is not null
  ),
  por_comprador as (
    select x.comprador                                           as comprador,
           max(x.compra)                                         as ultima_compra,
           case when bool_or(x.fim_da_compra is null) then null::timestamptz
                else max(x.fim_da_compra) end                    as fim_maior,
           bool_or(x.fim_da_compra is null or x.fim_da_compra > now()) as dentro
      from vendas x
     group by x.comprador
  )
  select p.comprador,
         c.nome,
         c.email,
         p.ultima_compra,
         p.fim_maior,
         p.dentro,
         c.user_id is not null
    from por_comprador p
    left join calendario.guru_compradores c on c.comprador_id = p.comprador
   order by p.dentro desc, p.fim_maior desc nulls first, p.ultima_compra desc, p.comprador;
end;
$$;

comment on function calendario.guru_oferta_compradores_previa(text, integer) is
  'Prévia da oferta por comprador (07/10/2026): compra mais recente, fim pela validade em dias (nulo = sem prazo) e se ainda vale. Só admin, só leitura.';

revoke all on function calendario.guru_oferta_compradores_previa(text, integer) from public, anon;
grant execute on function calendario.guru_oferta_compradores_previa(text, integer) to authenticated, service_role;

notify pgrst, 'reload schema';

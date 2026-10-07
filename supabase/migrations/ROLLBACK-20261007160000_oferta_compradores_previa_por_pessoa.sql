-- Desfaz 20261007160000_oferta_compradores_previa_por_pessoa.sql: volta a
-- função da lista para a versão de 20261007150000 (uma linha por
-- comprador_id, sem olhar direito revogado e sem vale_antes). Não apaga dado
-- nenhum (ela só lê).
--
-- ORDEM COM O SITE: o site desta mudança lê vale_antes e chave; com a versão
-- de antes ele cai no número de compradores (a lista volta sem a chave). Se
-- for desfazer também a 20261007150000, rode ESTE primeiro.
set local lock_timeout = '5s';

drop function if exists calendario.guru_oferta_compradores_previa(text, integer);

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

-- A lista de quem comprou na confirmação da oferta (20261007150000), corrigida
-- pela revisão de 07/10/2026 no mesmo dia, antes de o site usar:
--
--   . UMA LINHA POR PESSOA, pelo e-mail. O acesso de verdade é calculado por
--     e-mail (guru_acessos_por_compras junta todos os guru_compradores com o
--     mesmo email_norm), e a lista agrupava por comprador_id: a mesma pessoa
--     com duas linhas, uma com data e a outra em branco (7 pares assim no
--     banco em 07/10/2026). A chave agora é o email_norm; sem e-mail, o id.
--   . DIREITO RETIRADO À MÃO não vale. A compra cujo direito está 'revogado'
--     (a retirada vale, decisão do dono de 07/10/2026) não dá acesso, a mesma
--     regra de guru_acessos_por_compras (motivo direito_revogado), e a lista
--     mostrava essa pessoa com data.
--   . vale_antes: se a pessoa está dentro do prazo pela validade gravada
--     AGORA. A tela conta quem ESTA mudança corta (vale_antes e não vale)
--     pela própria lista, por pessoa, em vez do número por comprador_id.
--
-- O grupo não entra aqui de propósito: sem grupo (ou com grupo que não libera
-- tela nenhuma) ninguém tem acesso pela oferta, e a tela já sabe o grupo da
-- mudança; ela deixa a coluna "Acesso até" em branco para todos.
--
-- A assinatura de entrada é a mesma; o retorno muda (colunas novas), então a
-- função é recriada. ORDEM COM O SITE: primeiro esta migração, depois o site.
set local lock_timeout = '5s';

drop function if exists calendario.guru_oferta_compradores_previa(text, integer);

create function calendario.guru_oferta_compradores_previa(
  p_oferta_id    text,
  p_duracao_dias integer
)
returns table (
  chave      text,
  nome       text,
  email      text,
  compra_em  timestamptz,
  fim        timestamptz,
  vale       boolean,
  vale_antes boolean,
  tem_conta  boolean
)
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $$
#variable_conflict use_column
declare
  v_dias_antes integer;
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas administradores podem ver os compradores da oferta.' using errcode = '42501';
  end if;
  if p_duracao_dias is not null and (p_duracao_dias < 1 or p_duracao_dias > 36500) then
    raise exception 'A validade precisa ser um número inteiro de dias, de 1 a 36500.' using errcode = '22023';
  end if;

  -- A validade gravada agora, para o vale_antes (a mesma de guru_oferta_salvar).
  select o.duracao_dias into v_dias_antes from calendario.guru_ofertas o where o.oferta_id = p_oferta_id;

  return query
  with vendas as (
    select coalesce(nullif(c.email_norm, ''), 'id:' || v.comprador_id) as pessoa,
           c.nome                                                   as nome_da_venda,
           c.email                                                  as email_da_venda,
           c.user_id                                                as conta,
           coalesce(v.confirmada_em, v.criada_em, v.importado_em)   as compra,
           calendario.guru_fim_da_compra(coalesce(v.confirmada_em, v.criada_em, v.importado_em),
                                         p_duracao_dias)            as fim_da_compra,
           calendario.guru_fim_da_compra(coalesce(v.confirmada_em, v.criada_em, v.importado_em),
                                         v_dias_antes)              as fim_antes,
           -- O direito desta compra retirado à mão: a transação ou a assinatura
           -- dela, como em guru_acessos_por_compras.
           exists (
             select 1
               from calendario.guru_direitos d
              where c.user_id is not null
                and d.user_id = c.user_id
                and d.status  = 'revogado'
                and (d.origem_id = v.transacao_id
                     or d.origem_id in (select e.assinatura_id
                                          from calendario.guru_eventos e
                                         where e.transacao_id = v.transacao_id
                                           and e.assinatura_id is not null))
           )                                                        as revogado
      from calendario.guru_vendas v
      left join calendario.guru_compradores c on c.comprador_id = v.comprador_id
     where v.oferta_id = p_oferta_id
       and v.pagou
       and v.comprador_id is not null
  ),
  por_pessoa as (
    select x.pessoa,
           (array_agg(x.nome_da_venda  order by x.compra desc nulls last) filter (where x.nome_da_venda  is not null))[1] as nome_maior,
           (array_agg(x.email_da_venda order by x.compra desc nulls last) filter (where x.email_da_venda is not null))[1] as email_maior,
           max(x.compra)                                                              as ultima_compra,
           case when bool_or(x.fim_da_compra is null and not x.revogado) then null::timestamptz
                else max(x.fim_da_compra) filter (where not x.revogado) end           as fim_maior,
           bool_or(not x.revogado and (x.fim_da_compra is null or x.fim_da_compra > now())) as dentro,
           bool_or(not x.revogado and (x.fim_antes     is null or x.fim_antes     > now())) as dentro_antes,
           bool_or(x.conta is not null)                                               as com_conta
      from vendas x
     group by x.pessoa
  )
  select p.pessoa, p.nome_maior, p.email_maior, p.ultima_compra, p.fim_maior,
         p.dentro, p.dentro_antes, p.com_conta
    from por_pessoa p
   order by p.dentro desc, p.fim_maior desc nulls first, p.ultima_compra desc, p.pessoa;
end;
$$;

comment on function calendario.guru_oferta_compradores_previa(text, integer) is
  'Prévia da oferta por pessoa (e-mail), 07/10/2026: compra mais recente, fim pela validade em dias (nulo = sem prazo), se vale agora e se valia pela validade gravada. Direito revogado não vale. Só admin, só leitura.';

revoke all on function calendario.guru_oferta_compradores_previa(text, integer) from public, anon;
grant execute on function calendario.guru_oferta_compradores_previa(text, integer) to authenticated, service_role;

notify pgrst, 'reload schema';

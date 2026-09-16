-- A prévia do aviãozinho passa a separar "produto sem grupo" de "produto com
-- grupo, mas desligado", e o catálogo de ofertas passa a contar vendas pagas.
--
-- O CASO (15/09/2026): o dono ligou a oferta "Mesas & Receitas (teste)" a um
-- grupo pela tela de grupos de acesso, mas o produto dela continuava desligado
-- em Plataformas, Produtos. A liberação exige o produto ligado (a mesma regra do
-- guru-processador), então a compra não dava grupo nenhum, e a janela dizia
-- "Nenhum produto que esta pessoa comprou está ligado a um grupo de acesso".
-- Para quem acabou de ligar a oferta a um grupo, a frase parecia defeito.
--
-- A regra de liberar não muda, nem os motivos de bloqueio. Sem deploy de função:
-- a enviar-email no ar só lê `produtos_sem_grupo`, que continua igual.
--
-- 1. guru_resumo_por_compras
--    produtos_desligados          NOVA. Os produtos em que LIGAR resolve: a venda
--                                 tem grupo com tela (pela oferta ou pelo
--                                 produto), está no prazo e sem direito revogado,
--                                 e só falta o produto estar ligado.
--    produtos_sem_grupo_definido  NOVA. `produtos_sem_grupo` sem as vendas que
--                                 TÊM grupo com tela e só estão com o produto
--                                 desligado. Recortada por VENDA, não por nome:
--                                 há produtos com o mesmo nome no Guru e na
--                                 Kirvano, e tirar pelo nome na tela escondia o
--                                 que não tem grupo.
--    produtos_vencidos e          passam a incluir também a venda de produto
--    produtos_revogados           desligado com grupo que está vencida ou
--                                 revogada. Em guru_acessos_por_compras o
--                                 "desligado" é testado antes de "vencido" e de
--                                 "direito_revogado", e esses motivos ficavam
--                                 escondidos: a venda caía em "sem grupo
--                                 definido" num produto que tem grupo.
--    produtos_sem_grupo           IGUAL (a enviar-email publicada lê esta).
--
-- 2. guru_ofertas_do_catalogo ganha `vendas_pagas`. A tela Produtos diz quando só
--    parte das ofertas de um produto tem grupo, e oferta que só teve boleto
--    expirado ou cartão recusado não deixa ninguém sem acesso.
--
-- As conferências de prazo, revogação e "grupo com tela" vieram da revisão de
-- 15/09/2026: sem elas a janela mandaria ligar o produto e continuaria
-- bloqueada (existe o grupo "Nenhum", sem funcionalidade).

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. O RESUMO
-- ═══════════════════════════════════════════════════════════════════════════
create or replace function calendario.guru_resumo_por_compras(
  p_email   text,
  p_user_id uuid default null
)
returns jsonb
language sql
stable
security invoker
set search_path to 'calendario', 'public'
as $$
  with a as (
    select * from calendario.guru_acessos_por_compras(p_email, p_user_id)
  ),
  liberados as (
    select distinct a.produto_id from a where a.libera
  ),
  -- As vendas de produto desligado que TÊM grupo com tela. Com o produto ligado
  -- elas cairiam no motivo seguinte da função base: nenhum (libera), vencido ou
  -- direito revogado, nesta ordem.
  com_grupo_desligadas as (
    select a.transacao_id,
           a.produto_nome,
           (a.fim is not null and a.fim <= now()) as vencida,
           exists (
             select 1
               from calendario.guru_direitos d
              where p_user_id is not null
                and d.user_id    = p_user_id
                and d.produto_id = a.produto_id
                and d.status     = 'revogado'
                -- A transação ou a assinatura dela, como em obj.ids na base.
                and (d.origem_id = a.transacao_id
                     or exists (select 1 from calendario.guru_eventos e
                                 where e.transacao_id = a.transacao_id
                                   and e.assinatura_id = d.origem_id))
           ) as revogada
      from a
      join calendario.guru_produtos p on p.produto_id = a.produto_id
      left join calendario.guru_ofertas o on o.oferta_id = a.oferta_id
     where a.motivo = 'produto_desligado'
       and not exists (select 1 from liberados l where l.produto_id = a.produto_id)
       -- Grupo que existe e abre tela.
       and exists (
         select 1 from calendario.access_groups g
          where g.id = a.group_id
            and g.features && calendario.funcionalidades_com_tela()
       )
       -- Produto que exige oferta mapeada cai em `oferta_nao_mapeada` quando
       -- ligado, se a oferta da venda não tem grupo: esse é "sem grupo" mesmo.
       and (not p.exige_oferta_mapeada or o.group_id is not null)
  )
  select jsonb_build_object(
    -- Só grupo que existe: um mapeamento apontando para grupo apagado não é
    -- acesso nenhum, e a sincronização também não o gravaria.
    'grupos', coalesce((
      select jsonb_agg(jsonb_build_object('id', g.id, 'nome', g.name)
                       order by g.sort_order, g.name)
        from calendario.access_groups g
       where g.id in (select a.group_id from a where a.libera)
    ), '[]'::jsonb),
    'produtos_sem_grupo', coalesce((
      select jsonb_agg(distinct a.produto_nome order by a.produto_nome)
        from a
       where a.motivo in ('produto_fora_do_catalogo', 'produto_desligado', 'sem_grupo', 'oferta_nao_mapeada')
         and not exists (select 1 from liberados l where l.produto_id = a.produto_id)
    ), '[]'::jsonb),
    'produtos_sem_grupo_definido', coalesce((
      select jsonb_agg(distinct a.produto_nome order by a.produto_nome)
        from a
       where a.motivo in ('produto_fora_do_catalogo', 'produto_desligado', 'sem_grupo', 'oferta_nao_mapeada')
         and not exists (select 1 from liberados l where l.produto_id = a.produto_id)
         and not exists (select 1 from com_grupo_desligadas c where c.transacao_id = a.transacao_id)
    ), '[]'::jsonb),
    'produtos_desligados', coalesce((
      select jsonb_agg(distinct c.produto_nome order by c.produto_nome)
        from com_grupo_desligadas c
       where not c.vencida and not c.revogada
    ), '[]'::jsonb),
    'produtos_vencidos', coalesce((
      select jsonb_agg(distinct x.produto_nome order by x.produto_nome)
        from (
          select a.produto_nome
            from a
           where a.motivo = 'vencido'
             and not exists (select 1 from liberados l where l.produto_id = a.produto_id)
          union all
          select c.produto_nome from com_grupo_desligadas c where c.vencida
        ) x
    ), '[]'::jsonb),
    'produtos_revogados', coalesce((
      select jsonb_agg(distinct x.produto_nome order by x.produto_nome)
        from (
          select a.produto_nome
            from a
           where a.motivo = 'direito_revogado'
             and not exists (select 1 from liberados l where l.produto_id = a.produto_id)
          union all
          -- Vencida E revogada conta como vencida, a mesma ordem da base.
          select c.produto_nome from com_grupo_desligadas c where c.revogada and not c.vencida
        ) x
    ), '[]'::jsonb)
  );
$$;

comment on function calendario.guru_resumo_por_compras(text, uuid) is
  'Interna. Resumo de guru_acessos_por_compras: grupos distintos e produtos pagos que não liberam (sem grupo, desligados em que ligar resolve, vencidos, revogados).';

-- Os mesmos grants de 20260914180000: interna, sem grant para ninguém. O
-- `create or replace` preserva o ACL, e o revoke repete para não depender disso.
revoke all on function calendario.guru_resumo_por_compras(text, uuid) from public, anon, authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. O CATÁLOGO DE OFERTAS COM AS VENDAS PAGAS
-- ═══════════════════════════════════════════════════════════════════════════
-- Coluna nova no retorno pede DROP: `create or replace` não troca o tipo de
-- retorno. A migração roda numa transação, então o site no ar não vê a função
-- sumir. A coluna vai no FIM para o site antigo, que ignora o que não conhece.
drop function if exists calendario.guru_ofertas_do_catalogo();

create function calendario.guru_ofertas_do_catalogo()
returns table (
  oferta_id text, nome text, produto_id text, produto_nome text,
  vendas bigint, ultima_venda timestamptz, group_id uuid, vendas_pagas bigint
)
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $$
  with das_vendas as (
    select v.oferta_id,
           -- O nome mais recente vence: oferta renomeada na plataforma não fica
           -- com o rótulo antigo aqui.
           (array_agg(v.oferta_nome order by v.criada_em desc nulls last))[1] as nome,
           (array_agg(v.produto_id  order by v.criada_em desc nulls last))[1] as produto_id,
           (array_agg(v.produto_nome order by v.criada_em desc nulls last))[1] as produto_nome,
           count(*) as vendas,
           max(v.criada_em) as ultima_venda,
           count(*) filter (where v.pagou) as vendas_pagas
      from calendario.guru_vendas v
     where v.oferta_id is not null
       and calendario.has_role(auth.uid(), 'admin')
     group by v.oferta_id
  )
  select d.oferta_id, d.nome, d.produto_id, d.produto_nome,
         d.vendas, d.ultima_venda, o.group_id, d.vendas_pagas
    from das_vendas d
    left join calendario.guru_ofertas o on o.oferta_id = d.oferta_id
   order by d.ultima_venda desc nulls last, d.nome;
$$;

comment on function calendario.guru_ofertas_do_catalogo() is
  'Tela (admin). Ofertas que já venderam, da mais recente para a mais antiga, com o grupo que liberam e quantas vendas pagas tiveram.';

-- Os mesmos grants de 20260908210000, que o DROP levou junto.
revoke execute on function calendario.guru_ofertas_do_catalogo() from public, anon;
grant  execute on function calendario.guru_ofertas_do_catalogo() to authenticated, service_role;

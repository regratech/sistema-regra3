-- Vencimento por oferta: a data digitada corta o acesso de quem comprou.
--
-- PEDIDO DO DONO (15/09/2026): em Configurações, Grupos de acesso, uma subaba
-- Ofertas com o nome da oferta, a data de vencimento, os dias até o vencimento e
-- o grupo de acesso, editáveis na tabela. A data inicial chegou a entrar e o dono
-- pediu para tirar no mesmo dia, antes de publicar. Decisões
-- dele: as datas deveriam vir das plataformas, mas nem o Guru nem a Kirvano têm
-- data de oferta (pesquisado na documentação das duas no mesmo dia), então são
-- digitadas aqui; e o VENCIMENTO CORTA O ACESSO de todo mundo que comprou a
-- oferta, não importa quando comprou.
--
-- AS REGRAS
--   . O vencimento vale até o FIM do dia em Brasília (23:59:59.999, -03:00), a
--     mesma convenção do "vale até" dos vínculos manuais (fimDoDiaEmSP no front).
--   . Precedência do fim do acesso de uma venda: vencimento da oferta; senão
--     dias da oferta; senão dias do produto; senão vitalício. Venda sem oferta
--     nunca pega vencimento; a da Kirvano sem offer_id passa a ter o produto
--     como oferta (migração 20260915211000) e pega.
--   . Mudar o vencimento vale para quem já comprou: o salvar recalcula o fim dos
--     direitos da oferta e ressincroniza cada conta, depois de mostrar a prévia.
--
-- O QUE ESTE ARQUIVO MUDA
--   1. guru_ofertas ganha data_vencimento.
--   2. guru_fim_do_vencimento(date): o instante do corte.
--   3. guru_acessos_por_compras: o fim passa a respeitar o vencimento.
--   4. guru_sincronizar_grupos: o vínculo que veio de compra passa a ENCURTAR
--      e a ficar gravado vencido; o manual continua só podendo ser ampliado.
--   5. guru_recalcular_oferta(text): reescreve o fim dos direitos de uma oferta.
--   6. guru_oferta_salvar(...): prévia e gravação de uma oferta (tela).
--   7. guru_ofertas_do_catalogo: plataforma, primeira e última venda paga e o
--      vencimento, para a tabela.
--   8. guru_ofertas_do_grupo_definir: o diálogo do grupo também recalcula quem
--      comprou as ofertas que mudam de grupo.
--
-- ORDEM: depois de 20260915200000_previa_produto_desligado (que também recria
-- guru_ofertas_do_catalogo; esta recria de novo, com as colunas daquela e mais
-- as novas). Junto com o deploy do guru-processador, que passa a ler o
-- vencimento e a não criar conta para venda de oferta vencida.
--
-- HOJE NINGUÉM É AFETADO: guru_direitos tem 0 linhas, user_access_groups tem 4
-- vínculos, todos manuais e sem prazo, e nenhum produto está ligado (conferido
-- em 15/09/2026). Os números da prévia contam também quem comprou e ainda não
-- tem conta, porque é esse o público que a liberação vai alcançar.

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. O VENCIMENTO NA OFERTA
-- ═══════════════════════════════════════════════════════════════════════════
alter table calendario.guru_ofertas
  add column if not exists data_vencimento date;
comment on column calendario.guru_ofertas.data_vencimento is
  'Último dia de acesso de TODOS que compraram esta oferta (vale até 23:59:59.999 de Brasília). Ganha de duracao_dias. Nulo = segue duracao_dias da oferta, depois do produto, depois vitalício.';

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. O INSTANTE DO CORTE
-- ═══════════════════════════════════════════════════════════════════════════
-- Fuso FIXO de três horas, como o front (`fimDoDiaEmSP` grava -03:00): o Brasil
-- não tem horário de verão desde 2019, e um fuso nomeado divergiria do front no
-- dia em que voltasse a ter.
--
-- ATENÇÃO AO SINAL: `timestamp at time zone '+03:00'` segue a convenção POSIX,
-- em que '+03:00' é TRÊS HORAS ATRÁS de UTC, ou seja, Brasília. Conferido no
-- banco em 15/09/2026: 30/09/2026 dá 2026-10-01 02:59:59.999 UTC, o mesmo
-- instante de '2026-09-30T23:59:59.999-03:00'. Com '-03:00' dava 20:59 UTC, seis
-- horas antes do fim do dia.
create or replace function calendario.guru_fim_do_vencimento(p_dia date)
returns timestamptz
language sql
immutable
set search_path to 'calendario', 'public'
as $$
  select case when p_dia is null then null
              else (p_dia::timestamp + interval '1 day' - interval '1 millisecond') at time zone '+03:00'
         end;
$$;

comment on function calendario.guru_fim_do_vencimento(date) is
  'Interna. O instante em que o acesso de uma oferta vence: o fim do dia em Brasília (UTC-3).';

revoke all on function calendario.guru_fim_do_vencimento(date) from public, anon, authenticated;
grant execute on function calendario.guru_fim_do_vencimento(date) to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. O FIM DO ACESSO DE CADA COMPRA
-- ═══════════════════════════════════════════════════════════════════════════
-- Mesma assinatura e mesmo retorno da versão de 20260914180000. Muda só o `fim`:
-- com vencimento na oferta, ele é o corte, igual para todas as vendas dela.
create or replace function calendario.guru_acessos_por_compras(
  p_email   text,
  p_user_id uuid default null
)
returns table (
  transacao_id text, origem text, produto_id text, produto_nome text, oferta_id text,
  status text, group_id uuid, inicio timestamptz, fim timestamptz, libera boolean, motivo text
)
language sql
stable
set search_path to 'calendario', 'public'
as $$
  with pagas as (
    select v.transacao_id,
           v.origem,
           v.produto_id,
           coalesce(nullif(btrim(p.nome), ''), nullif(btrim(v.produto_nome), ''), v.produto_id) as produto_nome,
           v.oferta_id,
           v.status,
           p.produto_id is not null                              as no_catalogo,
           coalesce(p.ativo, false)                              as ativo,
           coalesce(p.exige_oferta_mapeada, false)               as exige_oferta,
           o.group_id                                            as grupo_da_oferta,
           coalesce(o.group_id, p.group_id)                      as grupo,
           coalesce(o.duracao_dias, p.duracao_dias)              as dias,
           o.data_vencimento                                     as vencimento,
           coalesce(v.confirmada_em, v.criada_em, v.importado_em) as inicio,
           exists (
             select 1
               from calendario.guru_direitos d
              where p_user_id is not null
                and d.user_id    = p_user_id
                and d.produto_id = v.produto_id
                and d.origem_id  = any (obj.ids)
                and d.status     = 'revogado'
           ) as direito_revogado
      from calendario.guru_compradores c
      join calendario.guru_vendas v        on v.comprador_id = c.comprador_id
      left join calendario.guru_produtos p on p.produto_id   = v.produto_id
      left join calendario.guru_ofertas o  on o.oferta_id    = v.oferta_id
      -- Os objetos da venda: a transação e a assinatura dela, se houver.
      cross join lateral (
        select array_agg(distinct x.id) as ids
          from (
            select v.transacao_id as id
            union all
            select e.assinatura_id
              from calendario.guru_eventos e
             where e.transacao_id = v.transacao_id
               and e.assinatura_id is not null
          ) x
      ) obj
     where btrim(coalesce(p_email, '')) <> ''
       and c.email_norm = lower(btrim(p_email))
       and v.pagou
       and not exists (
         select 1
           from calendario.guru_objeto ob
           left join calendario.guru_status s on s.status = ob.status_guru
          where ob.objeto_id = any (obj.ids)
            and (ob.terminal or s.acao in ('revogar', 'revisar'))
       )
  ),
  com_prazo as (
    select x.*,
           case when x.vencimento is not null then calendario.guru_fim_do_vencimento(x.vencimento)
                when x.dias is null then null
                else x.inicio + make_interval(days => x.dias) end as fim
      from pagas x
  ),
  com_motivo as (
    select y.*,
           case
             when not y.no_catalogo                           then 'produto_fora_do_catalogo'
             when not y.ativo                                 then 'produto_desligado'
             when y.grupo is null                             then 'sem_grupo'
             when y.exige_oferta and y.grupo_da_oferta is null then 'oferta_nao_mapeada'
             when y.fim is not null and y.fim <= now()        then 'vencido'
             when y.direito_revogado                          then 'direito_revogado'
           end as motivo
      from com_prazo y
  )
  select z.transacao_id, z.origem, z.produto_id, z.produto_nome, z.oferta_id, z.status,
         z.grupo, z.inicio, z.fim, z.motivo is null, z.motivo
    from com_motivo z
   order by z.inicio;
$$;

revoke all on function calendario.guru_acessos_por_compras(text, uuid) from public, anon, authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. DO DIREITO AO VÍNCULO
-- ═══════════════════════════════════════════════════════════════════════════
-- Três mudanças, todas pela revisão de 15/09/2026:
--
--   a. O vínculo que veio de compra ENCURTA. Antes o upsert fazia greatest das
--      datas e tratava nulo como vitalício pegajoso: antecipar um vencimento, ou
--      dar data a quem era vitalício, não tinha efeito nenhum. Agora a linha
--      'guru' recebe a data calculada, qualquer que seja.
--
--   b. O vínculo que VENCEU fica gravado, com a data no passado, em vez de ser
--      apagado. É ele que faz a tela de login dizer "seu acesso venceu em" e o
--      e-mail explicar o motivo (meu_status_de_acesso, email_acesso_da_conta).
--      Quem lê o acesso já filtra data_fim > now(). Só sai o vínculo cujo
--      direito foi revogado, ou cujo grupo deixou de vir de compra nenhuma.
--
--   c. O vínculo MANUAL do mesmo grupo NUNCA ENCURTA, mas a compra pode
--      ampliá-lo (a regra de antes, greatest com nulo valendo vitalício, só para
--      ele). A chave é (usuário, grupo), então as duas origens dividem uma linha.
--      Uma primeira versão deixava a linha manual intocada, e a revisão de
--      15/09/2026 mostrou o estrago: com uma cortesia manual vencida (ou mais
--      curta) no grupo, a compra paga não dava acesso nenhum. O preço conhecido:
--      na linha manual o vencimento da oferta não corta; quem quer que corte
--      tira o prazo manual. O admin que muda o prazo de uma linha de compra na
--      tela Acessos a transforma em manual (definirDataFim), senão esta função
--      desfaria a mudança na sincronização seguinte.
create or replace function calendario.guru_sincronizar_grupos(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_alvo jsonb;
  v_add int := 0;
  v_del int := 0;
begin
  if p_user_id is null then return jsonb_build_object('erro', 'sem_usuario'); end if;

  if auth.uid() is not null
     and not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'guru_sincronizar_grupos: apenas admin';
  end if;

  if exists (select 1 from calendario.members m where m.member_user_id = p_user_id) then
    return jsonb_build_object('erro', 'e_membro_de_equipe');
  end if;

  -- Os direitos não revogados, VENCIDOS INCLUSIVE. Por grupo: vitalício se algum
  -- é vitalício, senão o maior fim (que pode estar no passado).
  --
  -- Com vínculo MANUAL no grupo, o `data_fim` já sai daqui pronto para ele: só
  -- as compras feitas DEPOIS da última mudança da linha manual (`updated_at`)
  -- podem ampliá-la. A cortesia que o admin deu antes de a pessoa comprar é
  -- ampliada pela compra; o prazo que o admin encurtou depois da compra fica
  -- como ele deixou (revisão de 15/09/2026, nas duas direções).
  select coalesce(jsonb_agg(jsonb_build_object(
           'group_id', g,
           'data_fim', case when not tem_manual   then df
                            when manual_vitalicio then null
                            when n_novos = 0      then manual_fim
                            when novos_vitalicio  then null
                            else greatest(manual_fim, df_novos) end,
           'origem_id', oid)), '[]'::jsonb)
    into v_alvo
    from (
      select coalesce(o.group_id, p.group_id) as g,
             case when bool_or(d.fim is null) then null else max(d.fim) end as df,
             min(d.origem_id) as oid,
             bool_or(u.user_id is not null)                         as tem_manual,
             bool_or(u.user_id is not null and u.data_fim is null)  as manual_vitalicio,
             max(u.data_fim)                                        as manual_fim,
             count(*) filter (where d.criado_em > u.updated_at)     as n_novos,
             coalesce(bool_or(d.fim is null) filter (where d.criado_em > u.updated_at), false) as novos_vitalicio,
             max(d.fim) filter (where d.criado_em > u.updated_at)   as df_novos
        from calendario.guru_direitos d
        join calendario.guru_produtos p on p.produto_id = d.produto_id
        left join calendario.guru_ofertas o on o.oferta_id = d.oferta_id
        left join calendario.user_access_groups u
               on u.user_id = d.user_id
              and u.group_id = coalesce(o.group_id, p.group_id)
              and u.origem = 'manual'
       where d.user_id = p_user_id
         and d.status in ('ativo','carencia','em_risco')
         and p.ativo
         and coalesce(o.group_id, p.group_id) is not null
       group by coalesce(o.group_id, p.group_id)
    ) t;

  with removidas as (
    delete from calendario.user_access_groups uag
     where uag.user_id = p_user_id
       and uag.origem = 'guru'
       and not exists (
         select 1 from jsonb_to_recordset(v_alvo) as a(group_id uuid)
          where a.group_id = uag.group_id)
    returning 1)
  select count(*) into v_del from removidas;

  with postas as (
    insert into calendario.user_access_groups as uag
      (user_id, group_id, data_fim, origem, origem_id, updated_at)
    select p_user_id, a.group_id, a.data_fim, 'guru', a.origem_id, now()
      from jsonb_to_recordset(v_alvo)
        as a(group_id uuid, data_fim timestamptz, origem_id text)
    on conflict (user_id, group_id) do update
       -- Compra: a data calculada, que pode encurtar. Manual: a data que o alvo
       -- já calculou para ela (só amplia, e só com compra posterior).
       set data_fim   = excluded.data_fim,
           origem_id  = case when uag.origem = 'guru' then excluded.origem_id else uag.origem_id end,
           updated_at = now()
     -- Sem mudança, sem escrita: o gatilho de histórico gravaria "alterado" a
     -- cada sincronização de quem não mudou nada, e o updated_at da linha manual
     -- andaria à toa (é por ele que se sabe quais compras são posteriores).
     where uag.data_fim is distinct from excluded.data_fim
        or (uag.origem = 'guru' and uag.origem_id is distinct from excluded.origem_id)
    returning 1)
  select count(*) into v_add from postas;

  return jsonb_build_object('grupos', jsonb_array_length(v_alvo),
                            'incluidos', v_add, 'removidos', v_del);
end;
$$;

-- Os mesmos grants de antes: o processador (service_role) e o admin logado.
revoke all on function calendario.guru_sincronizar_grupos(uuid) from public, anon;
grant execute on function calendario.guru_sincronizar_grupos(uuid) to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. RECALCULAR OS DIREITOS DE UMA OFERTA
-- ═══════════════════════════════════════════════════════════════════════════
-- Reescreve o fim de cada direito não revogado da oferta com a regra da seção 3
-- e ressincroniza cada conta. O direito do processador guarda o início como a
-- hora do processamento; é dele que os dias contam quando não há vencimento.
create or replace function calendario.guru_recalcular_oferta(p_oferta_id text)
returns jsonb
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_direitos integer := 0;
  v_user     uuid;
  v_contas   integer := 0;
begin
  if auth.uid() is not null
     and not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas administradores podem recalcular ofertas' using errcode = '42501';
  end if;

  with novos as (
    select d.id,
           case when o.data_vencimento is not null then calendario.guru_fim_do_vencimento(o.data_vencimento)
                when coalesce(o.duracao_dias, p.duracao_dias) is null then null
                else d.inicio + make_interval(days => coalesce(o.duracao_dias, p.duracao_dias)) end as fim
      from calendario.guru_direitos d
      join calendario.guru_produtos p on p.produto_id = d.produto_id
      left join calendario.guru_ofertas o on o.oferta_id = d.oferta_id
     where d.oferta_id = p_oferta_id
       and d.status <> 'revogado'
  ),
  mudados as (
    update calendario.guru_direitos d
       set fim = n.fim, atualizado_em = now()
      from novos n
     where d.id = n.id
       and d.fim is distinct from n.fim
    returning 1
  )
  select count(*) into v_direitos from mudados;

  -- Toda conta com direito desta oferta, mudado ou não: o grupo da oferta pode
  -- ter mudado junto com a data, e a sincronização lê o mapeamento atual.
  for v_user in
    select distinct d.user_id from calendario.guru_direitos d where d.oferta_id = p_oferta_id
  loop
    perform calendario.guru_sincronizar_grupos(v_user);
    v_contas := v_contas + 1;
  end loop;

  return jsonb_build_object('direitos_alterados', v_direitos, 'contas_sincronizadas', v_contas);
end;
$$;

comment on function calendario.guru_recalcular_oferta(text) is
  'Interna (chamada por guru_oferta_salvar). Reescreve o fim dos direitos não revogados de uma oferta e ressincroniza as contas.';

revoke all on function calendario.guru_recalcular_oferta(text) from public, anon, authenticated;
grant execute on function calendario.guru_recalcular_oferta(text) to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 5b. OUTRA COISA SEGURA O GRUPO? (interna, usada pela prévia)
-- ═══════════════════════════════════════════════════════════════════════════
-- A conta tem o grupo por outro caminho que não a oferta em questão: compra
-- vigente de OUTRA oferta (ou venda sem oferta) de produto ligado, ou vínculo
-- manual vigente. Grupo nulo nunca é seguro.
create or replace function calendario.guru_grupo_seguro(p_user_id uuid, p_group_id uuid, p_oferta_id text)
returns boolean
language sql
stable
set search_path to 'calendario', 'public'
as $$
  select p_group_id is not null and (
    exists (
      select 1
        from calendario.guru_direitos d2
        join calendario.guru_produtos p2 on p2.produto_id = d2.produto_id
        left join calendario.guru_ofertas o2 on o2.oferta_id = d2.oferta_id
       where d2.user_id = p_user_id
         and coalesce(d2.oferta_id, '') <> p_oferta_id
         and d2.status in ('ativo','carencia','em_risco')
         and (d2.fim is null or d2.fim > now())
         and p2.ativo
         and coalesce(o2.group_id, p2.group_id) = p_group_id
    ) or exists (
      select 1
        from calendario.user_access_groups u
       where u.user_id = p_user_id
         and u.origem = 'manual'
         and u.group_id = p_group_id
         and (u.data_fim is null or u.data_fim > now())
    )
  );
$$;

revoke all on function calendario.guru_grupo_seguro(uuid, uuid, text) from public, anon, authenticated;
grant execute on function calendario.guru_grupo_seguro(uuid, uuid, text) to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 6. SALVAR UMA OFERTA (tela), COM PRÉVIA
-- ═══════════════════════════════════════════════════════════════════════════
-- Com p_simular = true não grava nada e devolve o efeito. A tela chama a prévia
-- antes de habilitar o Salvar, porque um vencimento no passado corta o acesso no
-- mesmo segundo, e digitar 2025 no lugar de 2026 não tem desfazer para o cliente.
--
-- Devolve:
--   oferta_id, nome, produto_nome, group_id, data_vencimento
--   vence_em             instante do corte (null sem vencimento)
--   ja_vencida           o corte já passou
--   muda_vencimento      a data de vencimento mudou
--   muda_grupo           o grupo mudou
--   muda_acesso          uma das duas mudou: só então os direitos são recalculados
--   compradores          pessoas com venda paga desta oferta (com ou sem conta)
--   compradores_sem_acesso_pela_data  as de cima que, pela data nova, não têm
--                        acesso por esta oferta (0 sem vencimento ou no futuro)
--   vendas_depois_do_vencimento  vendas pagas depois do corte: gente que pagou
--                        e não vai ter acesso
--   contas_com_acesso_hoje  contas com acesso vigente por esta oferta
--   contas_perdem_agora  contas que ficam sem o grupo desta oferta no momento em
--                        que salvar (outra compra vigente do mesmo grupo ou
--                        vínculo manual vigente seguram e não entram na conta)
--   contas_encurtam      contas que continuam com acesso, mas com fim mais cedo
--   primeiro_corte_em    o fim mais próximo entre as que encurtam
--   contas_voltam        contas sem acesso hoje por esta oferta que passam a ter
--
-- O fim novo de cada direito é calculado com a MESMA fórmula de
-- guru_recalcular_oferta (vencimento novo, senão dias da oferta ou do produto a
-- partir do início do direito, senão vitalício). Revisão de 15/09/2026: a prévia
-- olhava só o vencimento, e apagar a data com um produto de 180 dias cortava
-- contas com a prévia dizendo zero.
create or replace function calendario.guru_oferta_salvar(
  p_oferta_id       text,
  p_group_id        uuid,
  p_data_vencimento date,
  p_simular         boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_produto_id   text;
  v_nome         text;
  v_produto_nome text;
  v_atual        calendario.guru_ofertas%rowtype;
  v_existe       boolean;
  v_corte        timestamptz;
  v_muda_venc    boolean;
  v_muda_grupo   boolean;
  v_compradores  integer;
  v_sem_acesso   integer;
  v_depois       integer;
  v_com_acesso   integer;
  v_perdem       integer;
  v_encurtam     integer;
  v_primeiro     timestamptz;
  v_voltam       integer;
  v_resultado    jsonb := null;
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas administradores podem alterar ofertas.' using errcode = '42501';
  end if;

  if coalesce(btrim(p_oferta_id), '') = '' then
    raise exception 'Oferta não informada.' using errcode = '22023';
  end if;
  if p_group_id is not null and not exists (select 1 from calendario.access_groups g where g.id = p_group_id) then
    raise exception 'Grupo de acesso não encontrado.' using errcode = '22023';
  end if;

  -- O produto e o nome saem da venda mais recente, como no catálogo da tela.
  select (array_agg(v.produto_id  order by v.criada_em desc nulls last))[1],
         (array_agg(v.oferta_nome order by v.criada_em desc nulls last))[1],
         (array_agg(v.produto_nome order by v.criada_em desc nulls last))[1]
    into v_produto_id, v_nome, v_produto_nome
    from calendario.guru_vendas v
   where v.oferta_id = p_oferta_id;

  select * into v_atual from calendario.guru_ofertas o where o.oferta_id = p_oferta_id;
  v_existe := found;
  if not v_existe and v_produto_id is null then
    raise exception 'Oferta não encontrada nas vendas.' using errcode = 'P0002';
  end if;
  v_produto_id := coalesce(v_atual.produto_id, v_produto_id);
  if not exists (select 1 from calendario.guru_produtos p where p.produto_id = v_produto_id) then
    raise exception 'O produto desta oferta ainda não está no catálogo. Use Atualizar em Plataformas, Produtos.'
      using errcode = 'P0002';
  end if;

  v_corte      := calendario.guru_fim_do_vencimento(p_data_vencimento);
  v_muda_venc  := p_data_vencimento is distinct from v_atual.data_vencimento;
  v_muda_grupo := p_group_id is distinct from v_atual.group_id;

  -- ── A prévia: as vendas ─────────────────────────────────────────────────
  select count(distinct v.comprador_id),
         count(distinct v.comprador_id) filter (where v_corte is not null and v_corte <= now()),
         count(*) filter (where v_corte is not null and coalesce(v.confirmada_em, v.criada_em) > v_corte)
    into v_compradores, v_sem_acesso, v_depois
    from calendario.guru_vendas v
   where v.oferta_id = p_oferta_id
     and v.pagou;

  -- ── A prévia: as contas ─────────────────────────────────────────────────
  -- Por CONTA, como a sincronização decide (vitalício se algum direito é, senão
  -- o maior fim), e não por direito: com várias cobranças da mesma oferta, a
  -- conta por direito dizia "perde" para quem continuava com acesso por outra
  -- cobrança. Só direito não revogado de produto ligado dá vínculo. Sem mudança
  -- de vencimento nem de grupo o salvar não recalcula nada, então o "depois" é
  -- igual ao "hoje".
  with direitos as (
    select d.user_id,
           coalesce(v_atual.group_id, p.group_id) as grupo_hoje,
           coalesce(p_group_id, p.group_id)       as grupo_depois,
           d.fim                                  as fim_hoje,
           case when not (v_muda_venc or v_muda_grupo) then d.fim
                when p_data_vencimento is not null then v_corte
                when coalesce(v_atual.duracao_dias, p.duracao_dias) is null then null
                else d.inicio + make_interval(days => coalesce(v_atual.duracao_dias, p.duracao_dias))
           end                                    as fim_depois
      from calendario.guru_direitos d
      join calendario.guru_produtos p on p.produto_id = d.produto_id
     where d.oferta_id = p_oferta_id
       and d.status in ('ativo','carencia','em_risco')
       and p.ativo
  ),
  por_conta as (
    select x.user_id,
           (array_agg(x.grupo_hoje))[1]   as grupo_hoje,
           (array_agg(x.grupo_depois))[1] as grupo_depois,
           bool_or(x.grupo_hoje is not null and (x.fim_hoje is null or x.fim_hoje > now()))         as vale_hoje,
           bool_or(x.grupo_depois is not null and (x.fim_depois is null or x.fim_depois > now()))   as vale_depois,
           case when bool_or(x.fim_hoje is null) then null else max(x.fim_hoje) end                 as fim_hoje,
           case when bool_or(x.fim_depois is null) then null else max(x.fim_depois) end             as fim_depois
      from direitos x
     group by x.user_id
  ),
  estado as (
    -- Outra coisa segura o grupo: outra compra vigente (de outra oferta) que dá
    -- o mesmo grupo, ou vínculo manual vigente nele.
    select c.*,
           calendario.guru_grupo_seguro(c.user_id, c.grupo_hoje, p_oferta_id)   as seguro_hoje,
           calendario.guru_grupo_seguro(c.user_id, c.grupo_depois, p_oferta_id) as seguro_depois
      from por_conta c
  )
  select count(*) filter (where e.vale_hoje),
         count(*) filter (where e.vale_hoje and not e.seguro_hoje
                            and (not e.vale_depois or e.grupo_depois is distinct from e.grupo_hoje)),
         count(*) filter (where e.vale_hoje and e.vale_depois and not e.seguro_hoje
                            and e.grupo_depois = e.grupo_hoje
                            and e.fim_depois is not null
                            and (e.fim_hoje is null or e.fim_depois < e.fim_hoje)),
         min(e.fim_depois) filter (where e.vale_hoje and e.vale_depois and not e.seguro_hoje
                                     and e.grupo_depois = e.grupo_hoje
                                     and e.fim_depois is not null
                                     and (e.fim_hoje is null or e.fim_depois < e.fim_hoje)),
         count(*) filter (where not e.vale_hoje and e.vale_depois and not e.seguro_depois)
    into v_com_acesso, v_perdem, v_encurtam, v_primeiro, v_voltam
    from estado e;

  if not p_simular then
    insert into calendario.guru_ofertas
      (oferta_id, produto_id, nome, group_id, data_vencimento, visto_em, atualizado_em)
    values
      (p_oferta_id, v_produto_id, coalesce(v_nome, ''), p_group_id, p_data_vencimento, now(), now())
    on conflict (oferta_id) do update
       set group_id        = excluded.group_id,
           data_vencimento = excluded.data_vencimento,
           atualizado_em   = now();

    -- Nada mudou de fato (salvar de novo o mesmo): recalcular ressincronizaria as
    -- contas à toa (e desfaria à toa o que alguém ajustou numa delas).
    if v_muda_venc or v_muda_grupo then
      v_resultado := calendario.guru_recalcular_oferta(p_oferta_id);
    end if;
  end if;

  return jsonb_build_object(
    'oferta_id',          p_oferta_id,
    'nome',               coalesce(nullif(btrim(v_nome), ''), nullif(btrim(v_atual.nome), ''), v_produto_nome, p_oferta_id),
    'produto_nome',       v_produto_nome,
    'group_id',           p_group_id,
    'data_vencimento',    p_data_vencimento,
    'vence_em',           v_corte,
    'ja_vencida',         v_corte is not null and v_corte <= now(),
    'muda_vencimento',    v_muda_venc,
    'muda_grupo',         v_muda_grupo,
    'muda_acesso',        v_muda_venc or v_muda_grupo,
    'compradores',        v_compradores,
    'compradores_sem_acesso_pela_data', v_sem_acesso,
    'vendas_depois_do_vencimento',      v_depois,
    'contas_com_acesso_hoje', v_com_acesso,
    'contas_perdem_agora',    v_perdem,
    'contas_encurtam',        v_encurtam,
    'primeiro_corte_em',      v_primeiro,
    'contas_voltam',          v_voltam,
    'simulado',           p_simular,
    'resultado',          v_resultado
  );
end;
$$;

comment on function calendario.guru_oferta_salvar(text, uuid, date, boolean) is
  'Tela (admin). Grupo e vencimento de uma oferta. Com p_simular (padrão) só devolve a prévia; sem, grava, recalcula os direitos da oferta e ressincroniza as contas.';

revoke all on function calendario.guru_oferta_salvar(text, uuid, date, boolean) from public, anon;
grant execute on function calendario.guru_oferta_salvar(text, uuid, date, boolean) to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 7. O CATÁLOGO DE OFERTAS PARA A TABELA
-- ═══════════════════════════════════════════════════════════════════════════
-- Mesmas colunas de 20260915200000, na mesma ordem, e as novas no fim. DROP
-- porque o tipo de retorno muda; roda na transação da migração.
drop function if exists calendario.guru_ofertas_do_catalogo();

create function calendario.guru_ofertas_do_catalogo()
returns table (
  oferta_id text, nome text, produto_id text, produto_nome text,
  vendas bigint, ultima_venda timestamptz, group_id uuid, vendas_pagas bigint,
  origem text, primeira_venda_paga timestamptz, ultima_venda_paga timestamptz,
  data_vencimento date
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
           (array_agg(v.origem      order by v.criada_em desc nulls last))[1] as origem,
           count(*) as vendas,
           max(v.criada_em) as ultima_venda,
           count(*) filter (where v.pagou) as vendas_pagas,
           min(coalesce(v.confirmada_em, v.criada_em)) filter (where v.pagou) as primeira_venda_paga,
           max(coalesce(v.confirmada_em, v.criada_em)) filter (where v.pagou) as ultima_venda_paga
      from calendario.guru_vendas v
     where v.oferta_id is not null
       and calendario.has_role(auth.uid(), 'admin')
     group by v.oferta_id
  )
  select d.oferta_id, d.nome, d.produto_id, d.produto_nome,
         d.vendas, d.ultima_venda, o.group_id, d.vendas_pagas,
         d.origem, d.primeira_venda_paga, d.ultima_venda_paga,
         o.data_vencimento
    from das_vendas d
    left join calendario.guru_ofertas o on o.oferta_id = d.oferta_id
   order by d.ultima_venda desc nulls last, d.nome;
$$;

comment on function calendario.guru_ofertas_do_catalogo() is
  'Tela (admin). Ofertas que já venderam, da mais recente para a mais antiga, com plataforma, vendas pagas, primeira e última venda paga, grupo e vencimento.';

revoke execute on function calendario.guru_ofertas_do_catalogo() from public, anon;
grant  execute on function calendario.guru_ofertas_do_catalogo() to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 8. AS OFERTAS DE UM GRUPO (diálogo do grupo) PASSAM A RECALCULAR
-- ═══════════════════════════════════════════════════════════════════════════
-- Mesma gravação de 20260908210000 (substituição da lista do grupo). A mudança:
-- cada oferta que entra ou sai do grupo tem os direitos recalculados e as contas
-- ressincronizadas, como no salvar da tabela de Ofertas. Revisão de 15/09/2026:
-- trocar o grupo pelo diálogo não mudava conta nenhuma na hora, e a pessoa
-- perdia ou trocava o grupo de repente no próximo evento dela, sem causa visível.
create or replace function calendario.guru_ofertas_do_grupo_definir(
  p_group_id uuid,
  p_ofertas  jsonb default '[]'::jsonb
)
returns integer
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_total   integer;
  v_oferta  text;
  v_mudadas text[];
begin
  if not (auth.uid() is null or calendario.has_role(auth.uid(), 'admin')) then
    raise exception 'Apenas administradores podem mapear ofertas';
  end if;

  -- As que mudam de grupo: entram neste (vindas de outro ou de nenhum) ou saem.
  select coalesce(array_agg(distinct m.oferta_id), '{}')
    into v_mudadas
    from (
      select e.id as oferta_id
        from (select x->>'id' as id
                from jsonb_array_elements(coalesce(p_ofertas, '[]'::jsonb)) x
               where coalesce(x->>'id', '') <> '') e
        left join calendario.guru_ofertas o on o.oferta_id = e.id
       where o.group_id is distinct from p_group_id
      union all
      select o.oferta_id
        from calendario.guru_ofertas o
       where o.group_id = p_group_id
         and o.oferta_id not in (
           select x->>'id' from jsonb_array_elements(coalesce(p_ofertas, '[]'::jsonb)) x
            where coalesce(x->>'id', '') <> '')
    ) m;

  -- 1. As escolhidas entram (ou passam a apontar para este grupo). A oferta
  --    nasce aqui com o produto e o nome que as vendas conhecem.
  insert into calendario.guru_ofertas (oferta_id, produto_id, nome, group_id, visto_em, atualizado_em)
  select x->>'id', x->>'produto_id', x->>'nome', p_group_id, now(), now()
    from jsonb_array_elements(coalesce(p_ofertas, '[]'::jsonb)) x
   where coalesce(x->>'id', '') <> ''
  on conflict (oferta_id) do update
     set group_id = excluded.group_id,
         nome = coalesce(excluded.nome, calendario.guru_ofertas.nome),
         produto_id = coalesce(excluded.produto_id, calendario.guru_ofertas.produto_id),
         atualizado_em = now();

  -- 2. As que saíram da lista perdem o vínculo, mas a linha fica: ela guarda
  --    prazo, vencimento e produto que não têm por que sumir.
  update calendario.guru_ofertas
     set group_id = null, atualizado_em = now()
   where group_id = p_group_id
     and oferta_id not in (
       select x->>'id' from jsonb_array_elements(coalesce(p_ofertas, '[]'::jsonb)) x
        where coalesce(x->>'id', '') <> ''
     );

  -- 3. Quem comprou as ofertas que mudaram passa a valer agora.
  foreach v_oferta in array v_mudadas loop
    perform calendario.guru_recalcular_oferta(v_oferta);
  end loop;

  select count(*) into v_total from calendario.guru_ofertas where group_id = p_group_id;
  return v_total;
end;
$$;

revoke execute on function calendario.guru_ofertas_do_grupo_definir(uuid, jsonb) from public, anon;
grant  execute on function calendario.guru_ofertas_do_grupo_definir(uuid, jsonb) to authenticated, service_role;

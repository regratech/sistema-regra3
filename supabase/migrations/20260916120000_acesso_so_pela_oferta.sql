-- Acesso por compra só pela OFERTA: o grupo e o vencimento dela, nada do produto.
--
-- DECISÃO DO DONO (16/09/2026): "Toda a aba de Plataformas será retirada do
-- sistema, apenas vai ficar o que está em Configurações. Portanto o sistema não
-- deve depender de ligar ou não o produto. A única questão é que se acabou o
-- prazo já era, o cara não tem mais acesso ao sistema."
--
-- AS REGRAS DAQUI PARA FRENTE
--   . Compra paga dá o GRUPO DA OFERTA (guru_ofertas.group_id, escolhido em
--     Configurações, Grupos de acesso, Ofertas) até o VENCIMENTO DA OFERTA
--     (guru_ofertas.data_vencimento, fim do dia em Brasília). Sem vencimento não
--     há prazo. Venda sem oferta não tem onde ter grupo, então não libera.
--   . Saem da regra, em todas as funções abaixo: guru_produtos.ativo (o "ligar o
--     produto"), guru_produtos.group_id, guru_produtos.duracao_dias,
--     guru_produtos.exige_oferta_mapeada e guru_ofertas.duracao_dias. Nenhuma
--     tela edita esses campos depois que a aba Plataformas sair (hoje só um
--     produto tem algum deles preenchido). As colunas e os dados ficam nesta
--     entrega; apagar é para outra migração.
--   . O único grupo de produto preenchido, o do "(Rastreamento) Global" apontando
--     para "Todos" (que abre crm e financeiro), passa a ser IGNORADO. A linha não
--     é mexida: ignorar já tira o efeito.
--   . Produto fora do catálogo não bloqueia mais. Onde a chave estrangeira exige
--     a linha em guru_produtos (guru_ofertas.produto_id é CASCADE e
--     guru_direitos.produto_id é RESTRICT), a função cria a linha com o id e o
--     nome da venda, com `on conflict do nothing`. Produto NUNCA é apagado: o
--     CASCADE levaria junto o grupo e o vencimento das ofertas dele.
--   . Motivos de guru_acessos_por_compras: saem produto_fora_do_catalogo,
--     produto_desligado e oferta_nao_mapeada. Ficam sem_grupo, vencido e
--     direito_revogado, nesta ordem (sem grupo antes de vencido, como no
--     guru-processador).
--   . Nenhum erro do banco manda mais para "Plataformas".
--
-- O QUE ESTE ARQUIVO MUDA (mesmas assinaturas, retornos, segurança e grants)
--   1. guru_acessos_por_compras       grupo e prazo só da oferta; três motivos.
--   2. guru_resumo_por_compras        sem o recorte de produto desligado.
--                                     `produtos_desligados` passa a ser sempre []
--                                     e `produtos_sem_grupo_definido` fica igual
--                                     a `produtos_sem_grupo` (a tela no ar lê as
--                                     duas chaves).
--   3. guru_sincronizar_grupos        vínculo pelo grupo da oferta, sem "ligado".
--   4. guru_recalcular_oferta         o fim é só o vencimento da oferta.
--   5. guru_grupo_seguro              compra de outra oferta com o mesmo grupo,
--                                     sem "ligado".
--   6. guru_reenfileirar_por_oferta   NOVA e interna: a venda parada das ofertas
--                                     recebidas (sem grupo ou vencida) volta
--                                     para a fila.
--   7. guru_oferta_salvar             cria o produto que falta em vez de mandar
--                                     para Plataformas; a prévia usa só a oferta;
--                                     grupo ou vencimento mudou e a oferta
--                                     gravada pode liberar, a venda parada DELA
--                                     volta para a fila (chave `reenfileiradas`).
--   8. guru_liberar_por_compras       cria o produto que falta antes do direito.
--   9. guru_ofertas_do_grupo_definir  cria o produto que falta antes da oferta;
--                                     a venda parada das ofertas que entraram
--                                     neste grupo e podem liberar volta para a
--                                     fila.
--
-- A VENDA PARADA (revisão de 16/09/2026): a venda de oferta sem grupo abre a
-- pendência `produto_nao_mapeado` e o evento fica em `revisao`, que não volta
-- sozinho para a fila. No pedido misto (o principal libera e o order bump não)
-- o evento também fica em `revisao`, com a pendência aberta. Quem o devolvia
-- era o botão de reprocessar da aba Plataformas, que saiu. O aviãozinho que as
-- pendências antigas apontavam está travado na tela. Sem isto o cliente pagava,
-- o admin dava grupo à oferta e ninguém era liberado. Agora dar grupo ou mudar
-- o vencimento de uma oferta devolve as vendas paradas DESSA oferta para a fila
-- e o guru-processador cria a conta. Esta migração NÃO devolve nada sozinha: a
-- venda parada de hoje volta quando a oferta dela ganha grupo, depois que o
-- processador novo for publicado (ou chamando a função 6 à mão com a lista das
-- ofertas). Não há cron: a fila só
-- anda quando o processador é chamado, pelo empurrão de um webhook, pela tela
-- de Ofertas (Configurações, Grupos de acesso, Ofertas), que o chama ao salvar
-- com o JWT do admin, ou à mão.
--
-- EFEITO HOJE (conferido em 16/09/2026): nenhuma conta muda. guru_direitos tem 0
-- linhas, os 4 vínculos de user_access_groups são manuais e nenhuma oferta tem
-- duracao_dias. O que muda é o FREIO: até aqui o único freio contra liberar
-- sozinho era o `ativo = false` dos 138 produtos. Daqui em diante, dar grupo a
-- uma oferta em Configurações libera quem comprou (pelo aviãozinho e, com o
-- guru-processador novo, a cada venda). A única oferta com grupo hoje é "Mesas &
-- Receitas (teste)", com 1 venda paga e comprador sem conta.
--
-- ORDEM DE PUBLICAÇÃO: esta migração ANTES do guru-processador novo. Com o banco
-- antes, o processador publicado continua barrando pelo `ativo` e abre
-- pendência, que é o lado seguro. Com o processador antes, ele grava o direito,
-- a sincronização antiga (que ainda exige produto ligado) não dá o grupo e o
-- processador confere isso: a venda fica em erro transitório, sem concluir e
-- sem pendência (a conta, o convite e o direito já ficam gravados). Ela só é
-- tentada de novo quando o processador for chamado outra vez e só libera se
-- for depois desta migração. As telas vêm no mesmo dia, depois do processador:
-- a tela de Ofertas nova chama o processador ao salvar com o JWT do admin, que
-- o processador antigo recusa (ele só aceita o segredo). Nenhum
-- motivo da prévia do aviãozinho muda de nome, então a enviar-email publicada
-- continua funcionando com esta migração. Se o admin salvar uma oferta entre
-- esta migração e o processador novo, a venda devolvida à fila passa pelo
-- processador antigo, que ainda exige produto ligado: ela volta para `revisao`
-- com a pendência reaberta e nada se perde (a próxima mudança de oferta a
-- devolve de novo).

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. O ACESSO DE CADA COMPRA
-- ═══════════════════════════════════════════════════════════════════════════
-- Mesma assinatura e mesmo retorno de 20260915210000. O catálogo de produtos
-- entra só para o nome.
--
-- Venda sem produto_id (hoje nenhuma) usa o produto da oferta: com o catálogo
-- fora da regra ela passaria a liberar e o direito exige produto_id. Toda venda
-- que libera tem oferta cadastrada e a oferta sempre tem produto.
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
           coalesce(v.produto_id, o.produto_id) as produto_id,
           coalesce(nullif(btrim(p.nome), ''), nullif(btrim(v.produto_nome), ''),
                    coalesce(v.produto_id, o.produto_id)) as produto_nome,
           v.oferta_id,
           v.status,
           o.group_id                                             as grupo,
           o.data_vencimento                                      as vencimento,
           coalesce(v.confirmada_em, v.criada_em, v.importado_em) as inicio,
           exists (
             select 1
               from calendario.guru_direitos d
              where p_user_id is not null
                and d.user_id    = p_user_id
                and d.produto_id = coalesce(v.produto_id, o.produto_id)
                and d.origem_id  = any (obj.ids)
                and d.status     = 'revogado'
           ) as direito_revogado
      from calendario.guru_compradores c
      join calendario.guru_vendas v        on v.comprador_id = c.comprador_id
      left join calendario.guru_ofertas o  on o.oferta_id    = v.oferta_id
      left join calendario.guru_produtos p on p.produto_id   = coalesce(v.produto_id, o.produto_id)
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
    -- Decisão do dono de 16/09/2026: o prazo é só o vencimento da oferta (os
    -- dias da oferta e do produto não contam mais). Sem vencimento, ou sem
    -- oferta, o fim é nulo: sem prazo.
    select x.*,
           calendario.guru_fim_do_vencimento(x.vencimento) as fim
      from pagas x
  ),
  com_motivo as (
    -- Sem grupo vem antes de vencido: oferta sem grupo não libera com prazo
    -- nenhum. É o grupo que o admin precisa definir primeiro.
    select y.*,
           case
             when y.grupo is null                      then 'sem_grupo'
             when y.fim is not null and y.fim <= now() then 'vencido'
             when y.direito_revogado                   then 'direito_revogado'
           end as motivo
      from com_prazo y
  )
  select z.transacao_id, z.origem, z.produto_id, z.produto_nome, z.oferta_id, z.status,
         z.grupo, z.inicio, z.fim, z.motivo is null, z.motivo
    from com_motivo z
   order by z.inicio;
$$;

comment on function calendario.guru_acessos_por_compras(text, uuid) is
  'Interna. Acesso que as compras pagas de um e-mail dão: o grupo e o vencimento da oferta (decisão do dono de 16/09/2026, sem produto ligado). Uma linha por venda; libera = vira direito; motivo: sem_grupo, vencido ou direito_revogado.';

-- Os mesmos grants de 20260915210000: interna, sem grant para ninguém.
revoke all on function calendario.guru_acessos_por_compras(text, uuid) from public, anon, authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. O RESUMO (prévia e resultado do aviãozinho)
-- ═══════════════════════════════════════════════════════════════════════════
-- Sai o bloco `com_grupo_desligadas` de 20260915200000: sem produto ligado não
-- existe mais "venda com grupo esperando ligar o produto". As chaves continuam
-- todas, porque a tela e a enviar-email no ar leem estas:
--   produtos_sem_grupo           as vendas de oferta sem grupo;
--   produtos_sem_grupo_definido  igual a produtos_sem_grupo;
--   produtos_desligados          sempre [];
--   produtos_vencidos e produtos_revogados  como antes, pelo motivo da base.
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
  sem_grupo_lista as (
    select coalesce(jsonb_agg(distinct a.produto_nome order by a.produto_nome), '[]'::jsonb) as lista
      from a
     where a.motivo = 'sem_grupo'
       and not exists (select 1 from liberados l where l.produto_id = a.produto_id)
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
    'produtos_sem_grupo',          (select s.lista from sem_grupo_lista s),
    'produtos_sem_grupo_definido', (select s.lista from sem_grupo_lista s),
    'produtos_desligados',         '[]'::jsonb,
    'produtos_vencidos', coalesce((
      select jsonb_agg(distinct a.produto_nome order by a.produto_nome)
        from a
       where a.motivo = 'vencido'
         and not exists (select 1 from liberados l where l.produto_id = a.produto_id)
    ), '[]'::jsonb),
    'produtos_revogados', coalesce((
      select jsonb_agg(distinct a.produto_nome order by a.produto_nome)
        from a
       where a.motivo = 'direito_revogado'
         and not exists (select 1 from liberados l where l.produto_id = a.produto_id)
    ), '[]'::jsonb)
  );
$$;

comment on function calendario.guru_resumo_por_compras(text, uuid) is
  'Interna. Resumo de guru_acessos_por_compras: grupos distintos e produtos pagos que não liberam (oferta sem grupo, vencidos, revogados). produtos_desligados fica sempre vazio desde 16/09/2026.';

-- Os mesmos grants de 20260915200000: interna, sem grant para ninguém.
revoke all on function calendario.guru_resumo_por_compras(text, uuid) from public, anon, authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. DO DIREITO AO VÍNCULO
-- ═══════════════════════════════════════════════════════════════════════════
-- Igual a 20260915210000 (encurta, guarda o vínculo vencido, o manual só é
-- ampliado por compra posterior), com uma mudança pela decisão do dono de
-- 16/09/2026: o grupo é o DA OFERTA do direito, sem olhar se o produto está
-- ligado e sem o grupo do produto como reserva. Direito sem oferta não dá grupo,
-- e o vínculo 'guru' que só ele sustentava sai na remoção abaixo.
--
-- Tirar o `ativo` também conserta o recado do login: com o produto desligado o
-- vínculo vencido era apagado. A pessoa lia "ainda não tem acesso liberado" no
-- lugar de "seu acesso venceu em".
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
      select o.group_id as g,
             case when bool_or(d.fim is null) then null else max(d.fim) end as df,
             min(d.origem_id) as oid,
             bool_or(u.user_id is not null)                         as tem_manual,
             bool_or(u.user_id is not null and u.data_fim is null)  as manual_vitalicio,
             max(u.data_fim)                                        as manual_fim,
             count(*) filter (where d.criado_em > u.updated_at)     as n_novos,
             coalesce(bool_or(d.fim is null) filter (where d.criado_em > u.updated_at), false) as novos_vitalicio,
             max(d.fim) filter (where d.criado_em > u.updated_at)   as df_novos
        from calendario.guru_direitos d
        -- Decisão do dono de 16/09/2026: só o grupo da oferta, sem produto ligado.
        join calendario.guru_ofertas o on o.oferta_id = d.oferta_id
        left join calendario.user_access_groups u
               on u.user_id = d.user_id
              and u.group_id = o.group_id
              and u.origem = 'manual'
       where d.user_id = p_user_id
         and d.status in ('ativo','carencia','em_risco')
         and o.group_id is not null
       group by o.group_id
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
-- 4. RECALCULAR OS DIREITOS DE UMA OFERTA
-- ═══════════════════════════════════════════════════════════════════════════
-- O fim de cada direito não revogado da oferta passa a ser o vencimento dela, e
-- só ele (decisão do dono de 16/09/2026; antes contavam os dias da oferta e do
-- produto). Sem vencimento o fim é nulo: sem prazo. Depois ressincroniza cada
-- conta, como antes.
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
           calendario.guru_fim_do_vencimento(o.data_vencimento) as fim
      from calendario.guru_direitos d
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
  'Interna (chamada por guru_oferta_salvar). Reescreve o fim dos direitos não revogados de uma oferta com o vencimento dela e ressincroniza as contas.';

revoke all on function calendario.guru_recalcular_oferta(text) from public, anon, authenticated;
grant execute on function calendario.guru_recalcular_oferta(text) to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. OUTRA COISA SEGURA O GRUPO? (interna, usada pela prévia)
-- ═══════════════════════════════════════════════════════════════════════════
-- A conta tem o grupo por outro caminho que não a oferta em questão: compra
-- vigente de OUTRA oferta com esse grupo, ou vínculo manual vigente. Grupo nulo
-- nunca é seguro. Desde 16/09/2026 (decisão do dono) sem produto ligado e sem o
-- grupo do produto; direito sem oferta não segura nada, como na sincronização.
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
        join calendario.guru_ofertas o2 on o2.oferta_id = d2.oferta_id
       where d2.user_id = p_user_id
         and d2.oferta_id <> p_oferta_id
         and d2.status in ('ativo','carencia','em_risco')
         and (d2.fim is null or d2.fim > now())
         and o2.group_id = p_group_id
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
-- 6. A VENDA PARADA VOLTA PARA A FILA (interna)
-- ═══════════════════════════════════════════════════════════════════════════
-- Chamada por guru_oferta_salvar e guru_ofertas_do_grupo_definir com a lista
-- das ofertas que mudaram e agora podem liberar (têm grupo e não venceram).
-- Devolve para a fila ('pendente', agora, sem erro) o evento em `revisao` ou
-- `concluido` que tenha pendência ABERTA de oferta sem grupo
-- (`produto_nao_mapeado`) ou de oferta vencida (`oferta_vencida`) e que seja
-- de uma dessas ofertas. Também marca essas pendências como resolvidas.
-- Devolve quantos eventos voltaram. Com o processador novo o pedido misto fica
-- em `revisao` com a pendência aberta; `concluido` com pendência aberta é o
-- que o processador antigo gravava. A fila devolvida anda quando a tela de
-- Ofertas chama o processador, logo depois de salvar.
--
-- FILTRA PELA OFERTA (revisão de 16/09/2026). Sem o filtro, dar grupo a uma
-- oferta devolvia todas as vendas paradas: o processador conferia de novo
-- cada uma na API do Guru, fechava e reabria a pendência das que continuavam
-- sem grupo, a tela contava todas como efeito da mudança e cada gravação
-- seguinte repetia o vaivém. O evento é da oferta quando ela aparece em
-- qualquer um dos lugares em que o processador procura (produtosDoEvento): a
-- coluna `oferta_id` do evento, `product.offer.id` do payload ou `offer` de
-- algum item de `items[]` (texto no Guru e no Kirvano; objeto com `id` é
-- aceito por garantia). O id é comparado como está: a oferta do Kirvano já
-- vem com o prefixo `kirvano:` no evento, no payload e em guru_ofertas. O
-- pedido misto volta inteiro quando uma das ofertas dele muda; o processador
-- reabre a pendência do que ainda não liberar.
--
-- Reprocessar é seguro: a conta é procurada antes de ser criada (com a trava
-- de `guru_conta`), o direito é upsert por (conta, produto, transação) e a
-- sincronização só grava o que mudou. O que se repete num evento que volta: o
-- `inicio` do direito passa a ser a hora da nova passada. O aviso de acesso
-- ampliado não se repete: o processador só o põe na fila uma vez por evento
-- (confere se o evento já tem e-mail na fila). A fila não envia nada sozinha.
--
-- Só as pendências dos eventos que voltam são resolvidas. A de um evento em
-- outra situação (sendo processado, já na fila, ignorado pelo admin) fica
-- aberta: resolvê-la sem reprocessar escondia a venda.
--
-- A LÁPIDE: o processador passa o evento por guru_avancar_objeto antes de
-- decidir. Ela só deixa passar status maior ou o mesmo status com data MAIOR
-- que a gravada. O evento que volta traz o mesmo status e a mesma data que ele
-- mesmo gravou, então seria tratado como entrega atrasada e marcado `ignorado`,
-- sem liberar ninguém (era assim também com o reprocessar da aba antiga). Por
-- isso a data da lápide recua um microssegundo, só quando o estado gravado é o
-- deste evento (mesmo status, mesma data, sem reembolso): uma lápide que já
-- avançou por outro evento continua barrando. A primeira passada do
-- processador grava de novo a data do evento.
--
-- Sem grant para ninguém: só guru_oferta_salvar e guru_ofertas_do_grupo_definir
-- a chamam, como dono.
create or replace function calendario.guru_reenfileirar_por_oferta(p_ofertas text[])
returns integer
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_ofertas text[];
  v_eventos uuid[];
begin
  -- Lista vazia (ou só com vazios) não devolve nada: sem oferta não há filtro,
  -- e devolver tudo era o defeito que este filtro corrige.
  select coalesce(array_agg(distinct btrim(o)), '{}')
    into v_ofertas
    from unnest(coalesce(p_ofertas, '{}')) o
   where coalesce(btrim(o), '') <> '';

  if cardinality(v_ofertas) = 0 then
    return 0;
  end if;

  with voltam as (
    update calendario.guru_eventos e
       set situacao   = 'pendente',
           proxima_em = now(),
           erro       = null,
           erro_tipo  = null
     where e.situacao in ('revisao', 'concluido')
       and exists (
         select 1
           from calendario.guru_pendencias p
          where p.evento_id = e.id
            and p.situacao  = 'aberta'
            and p.tipo in ('produto_nao_mapeado', 'oferta_vencida'))
       and (   e.oferta_id = any (v_ofertas)
            or (e.payload #>> '{product,offer,id}') = any (v_ofertas)
            or exists (
                 select 1
                   from jsonb_array_elements(
                          case when jsonb_typeof(e.payload -> 'items') = 'array'
                               then e.payload -> 'items' else '[]'::jsonb end) i
                  where (case jsonb_typeof(i -> 'offer')
                           when 'string' then i ->> 'offer'
                           when 'object' then i -> 'offer' ->> 'id'
                         end) = any (v_ofertas)))
    returning e.id
  )
  select coalesce(array_agg(v.id), '{}') into v_eventos from voltam v;

  if cardinality(v_eventos) = 0 then
    return 0;
  end if;

  update calendario.guru_pendencias p
     set situacao      = 'resolvida',
         resolvido_em  = now(),
         resolvido_por = auth.uid()
   where p.evento_id = any (v_eventos)
     and p.situacao  = 'aberta'
     and p.tipo in ('produto_nao_mapeado', 'oferta_vencida');

  -- O mesmo objeto que o processador calcula: a assinatura no evento de
  -- assinatura, a transação nos outros (Kirvano inclusive).
  update calendario.guru_objeto ob
     set evento_em = ob.evento_em - interval '1 microsecond'
    from calendario.guru_eventos e
   where e.id = any (v_eventos)
     and ob.tipo      = e.webhook_type
     and ob.objeto_id = case when e.webhook_type = 'subscription'
                             then coalesce(e.assinatura_id, e.transacao_id)
                             else e.transacao_id end
     and not ob.terminal
     and ob.status_guru = lower(btrim(coalesce(e.status_guru, '')))
     and ob.evento_em   = e.carimbo_origem;

  return cardinality(v_eventos);
end;
$$;

comment on function calendario.guru_reenfileirar_por_oferta(text[]) is
  'Interna (guru_oferta_salvar e guru_ofertas_do_grupo_definir). Recebe as ofertas que mudaram e podem liberar. Devolve para a fila só os eventos dessas ofertas (coluna oferta_id, product.offer.id ou items[].offer do payload) em revisao ou concluido com pendência aberta de oferta sem grupo ou vencida, resolve essas pendências e recua a lápide do objeto para o processador não ignorá-los. Devolve quantos voltaram.';

revoke all on function calendario.guru_reenfileirar_por_oferta(text[]) from public, anon, authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 7. SALVAR UMA OFERTA (tela), COM PRÉVIA
-- ═══════════════════════════════════════════════════════════════════════════
-- Mesmo retorno de 20260915210000 (ver lá o significado de cada chave), mais a
-- chave `reenfileiradas`: quantas vendas paradas desta oferta voltaram para a
-- fila (0 na simulação, quando nada mudou e quando a oferta gravada não pode
-- liberar). Três mudanças pela decisão do dono de
-- 16/09/2026:
--   . O produto da oferta que ainda não está no catálogo não trava mais. Antes
--     o erro mandava usar "Atualizar em Plataformas, Produtos", aba que sai. A
--     chave estrangeira da oferta exige a linha, então ela nasce aqui com o id e
--     o nome da venda mais recente, só quando grava de verdade.
--   . A prévia usa só a oferta: o grupo de hoje é o da oferta gravada, o de
--     depois é o escolhido e o fim novo de cada direito é o vencimento novo
--     (nulo = sem prazo), a mesma fórmula de guru_recalcular_oferta. Sem produto
--     ligado, sem grupo do produto e sem dias.
--   . Gravando de verdade com grupo ou vencimento diferente, a venda parada
--     DESTA oferta volta para a fila (função 6). Recalcular só alcança quem já
--     tem direito; quem pagou e parou em pendência não tem. Só quando a oferta
--     gravada pode liberar (tem grupo e o vencimento, se houver, ainda não
--     passou): tirar o grupo ou pôr vencimento no passado não libera ninguém,
--     e devolver a venda só faria o processador reabrir a mesma pendência.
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
  v_reenfileiradas integer := 0;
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
  -- Daqui em diante v_produto_id nunca é nulo: ou vem da oferta gravada (coluna
  -- obrigatória), ou da venda (conferido logo acima).
  v_produto_id := coalesce(v_atual.produto_id, v_produto_id);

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
  -- cobrança. Todo direito não revogado da oferta conta (não existe mais produto
  -- ligado). Sem mudança de vencimento nem de grupo o salvar não recalcula nada,
  -- então o "depois" é igual ao "hoje".
  with direitos as (
    select d.user_id,
           v_atual.group_id as grupo_hoje,
           p_group_id       as grupo_depois,
           d.fim            as fim_hoje,
           case when not (v_muda_venc or v_muda_grupo) then d.fim
                else v_corte   -- o vencimento novo; nulo = sem prazo
           end              as fim_depois
      from calendario.guru_direitos d
     where d.oferta_id = p_oferta_id
       and d.status in ('ativo','carencia','em_risco')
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
    -- Decisão do dono de 16/09/2026: produto fora do catálogo não trava. A chave
    -- estrangeira da oferta pede a linha, que nasce com o id e o nome da venda.
    -- Produto que já existe não é tocado.
    insert into calendario.guru_produtos (produto_id, nome)
    select v_produto_id, coalesce(btrim(v_produto_nome), '')
    on conflict (produto_id) do nothing;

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
      -- Quem pagou e parou em pendência não tem direito para recalcular: a
      -- venda desta oferta volta para a fila e o processador decide com a
      -- oferta como ficou. Só se ela pode liberar agora (com grupo e sem
      -- vencimento ou com vencimento no futuro).
      if p_group_id is not null and (v_corte is null or v_corte > now()) then
        v_reenfileiradas := calendario.guru_reenfileirar_por_oferta(array[p_oferta_id]);
      end if;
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
    'resultado',          v_resultado,
    'reenfileiradas',     v_reenfileiradas
  );
end;
$$;

comment on function calendario.guru_oferta_salvar(text, uuid, date, boolean) is
  'Tela (admin). Grupo e vencimento de uma oferta. Com p_simular (padrão) só devolve a prévia; sem, grava (criando o produto que falta no catálogo), recalcula os direitos da oferta, ressincroniza as contas e, se o grupo ou o vencimento mudou e a oferta gravada pode liberar (tem grupo e não venceu), devolve para a fila as vendas paradas desta oferta (reenfileiradas).';

-- Os mesmos grants de hoje: só o admin logado, pela tela (conferido no banco em
-- 16/09/2026: authenticated, sem service_role).
revoke all on function calendario.guru_oferta_salvar(text, uuid, date, boolean) from public, anon, service_role;
grant execute on function calendario.guru_oferta_salvar(text, uuid, date, boolean) to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 8. A LIBERAÇÃO DO AVIÃOZINHO
-- ═══════════════════════════════════════════════════════════════════════════
-- Igual a 20260914180000 (ver lá o porquê de cada trava), com o produto que
-- falta criado antes do direito. Até aqui a base barrava a venda de produto fora
-- do catálogo (produto_fora_do_catalogo); sem essa barreira, o insert em
-- guru_direitos quebraria na chave estrangeira RESTRICT (erro 23503) e o
-- aviãozinho pararia para essa pessoa.
create or replace function calendario.guru_liberar_por_compras(p_user_id uuid, p_email text)
returns jsonb
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_email       text;
  v_email_conta text;
  v_candidatos  integer := 0;
  v_inseridos   integer := 0;
  v_ligados     integer := 0;
  v_sync        jsonb;
  v_resumo      jsonb;
begin
  if auth.uid() is not null then
    raise exception 'Só o servidor pode liberar acesso pelas compras'
      using errcode = '42501';
  end if;

  if p_user_id is null then
    raise exception 'Conta não informada' using errcode = '22023';
  end if;

  v_email := lower(btrim(coalesce(p_email, '')));
  if v_email = '' or strpos(v_email, '@') = 0 then
    raise exception 'E-mail inválido' using errcode = '22023';
  end if;

  select lower(btrim(u.email)) into v_email_conta
    from auth.users u
   where u.id = p_user_id;
  if not found then
    raise exception 'Conta não encontrada' using errcode = 'P0002';
  end if;
  if v_email_conta is distinct from v_email then
    raise exception 'O e-mail informado não é o da conta' using errcode = '22023';
  end if;

  -- A coluna "Conta" da lista de clientes passa a dizer a verdade. Só onde está
  -- vazia: comprador já ligado a outra conta é caso para gente olhar, não para
  -- sobrescrever calado.
  update calendario.guru_compradores c
     set user_id = p_user_id, atualizado_em = now()
   where c.email_norm = v_email
     and c.user_id is null;
  get diagnostics v_ligados = row_count;

  if exists (select 1 from calendario.members m where m.member_user_id = p_user_id) then
    return jsonb_build_object(
      'liberado',             false,
      'motivo',               'e_membro_de_equipe',
      'direitos_candidatos',  0,
      'direitos_inseridos',   0,
      'direitos_ja_existiam', 0,
      'compradores_ligados',  v_ligados,
      'grupos',               '[]'::jsonb
    );
  end if;

  -- Decisão do dono de 16/09/2026: produto fora do catálogo não bloqueia. O
  -- direito aponta para guru_produtos, então o produto que falta nasce aqui com o
  -- id e o nome da venda. O que já existe não é alterado.
  insert into calendario.guru_produtos (produto_id, nome)
  select distinct on (a.produto_id) a.produto_id, coalesce(a.produto_nome, '')
    from calendario.guru_acessos_por_compras(v_email, p_user_id) a
   where a.libera
     and a.produto_id is not null
   order by a.produto_id, a.inicio desc nulls last
  on conflict (produto_id) do nothing;

  with candidatos as (
    select a.*
      from calendario.guru_acessos_por_compras(v_email, p_user_id) a
     where a.libera
  ),
  postos as (
    insert into calendario.guru_direitos
      (user_id, produto_id, oferta_id, origem, origem_id, status, origem_status,
       inicio, fim, atualizado_em)
    select p_user_id, c.produto_id, c.oferta_id, c.origem, c.transacao_id, 'ativo', c.status,
           c.inicio, c.fim, now()
      from candidatos c
    on conflict (user_id, produto_id, origem_id) do nothing
    returning 1
  )
  select (select count(*) from candidatos), (select count(*) from postos)
    into v_candidatos, v_inseridos;

  -- Direito vira grupo aqui, com a mesma reconciliação que o processador usa
  -- (inclusive a remoção do vínculo 'guru' que não tem mais direito por trás).
  v_sync := calendario.guru_sincronizar_grupos(p_user_id);

  v_resumo := calendario.guru_resumo_por_compras(v_email, p_user_id);

  return jsonb_build_object(
    -- "Liberado" é "as compras dão pelo menos um grupo a esta conta". Sem grupo a
    -- conta existe mas não abre tela nenhuma, e quem enviou precisa saber.
    'liberado',             jsonb_array_length(v_resumo -> 'grupos') > 0,
    'motivo',               case when jsonb_array_length(v_resumo -> 'grupos') > 0 then null
                                 else 'sem_grupo' end,
    'direitos_candidatos',  v_candidatos,
    'direitos_inseridos',   v_inseridos,
    'direitos_ja_existiam', v_candidatos - v_inseridos,
    'compradores_ligados',  v_ligados,
    'sincronizacao',        v_sync
  ) || v_resumo;
end;
$$;

comment on function calendario.guru_liberar_por_compras(uuid, text) is
  'Servidor (enviar-email). Grava em guru_direitos o acesso que as compras pagas do e-mail dão (grupo e vencimento da oferta), criando o produto que falta no catálogo, sem reativar revogado nem tocar no que o processador gravou. Depois sincroniza os grupos.';

-- Os mesmos grants de 20260914180000: só o servidor.
revoke all on function calendario.guru_liberar_por_compras(uuid, text) from public, anon, authenticated;
grant execute on function calendario.guru_liberar_por_compras(uuid, text) to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 9. AS OFERTAS DE UM GRUPO (diálogo do grupo)
-- ═══════════════════════════════════════════════════════════════════════════
-- Igual a 20260915210000, com duas mudanças pela decisão do dono de 16/09/2026:
--   . O produto que falta é criado antes da oferta. Antes a escolha de uma
--     oferta de produto fora do catálogo quebrava na chave estrangeira, sem
--     mensagem que a pessoa entendesse.
--   . A venda parada das ofertas que ENTRARAM neste grupo (vindas de outro, de
--     nenhum, ou novas) volta para a fila (função 6), só das que podem liberar:
--     sem vencimento ou com vencimento no futuro, conferido oferta por oferta
--     depois de gravar. Oferta que só sai do grupo, oferta que já estava nele e
--     oferta vencida não devolvem nada: não passam a liberar ninguém. O retorno
--     continua sendo o total de ofertas do grupo (a tela lê um número), então a
--     quantidade que voltou não aparece aqui.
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
  v_total    integer;
  v_oferta   text;
  v_mudadas  text[];
  v_entraram text[];
  v_liberam  text[];
begin
  if not (auth.uid() is null or calendario.has_role(auth.uid(), 'admin')) then
    raise exception 'Apenas administradores podem mapear ofertas';
  end if;

  -- As escolhidas que ENTRAM neste grupo (vindas de outro, de nenhum, ou
  -- novas). Lido antes de gravar, pelo mesmo critério de `v_mudadas`. Sem
  -- grupo (p_group_id nulo) nenhuma entra: a lista só tira o grupo.
  select coalesce(array_agg(distinct x->>'id'), '{}')
    into v_entraram
    from jsonb_array_elements(coalesce(p_ofertas, '[]'::jsonb)) x
    left join calendario.guru_ofertas o on o.oferta_id = x->>'id'
   where p_group_id is not null
     and coalesce(x->>'id', '') <> ''
     and o.group_id is distinct from p_group_id;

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

  -- 0. Decisão do dono de 16/09/2026: produto fora do catálogo não trava a
  --    escolha. A oferta aponta para guru_produtos, então o produto que falta
  --    nasce aqui com o id da lista e o nome da venda mais recente dele. O que
  --    já existe não é alterado.
  insert into calendario.guru_produtos (produto_id, nome)
  select e.produto_id,
         coalesce((select btrim(v.produto_nome)
                     from calendario.guru_vendas v
                    where v.produto_id = e.produto_id
                    order by v.criada_em desc nulls last
                    limit 1), '')
    from (select distinct x->>'produto_id' as produto_id
            from jsonb_array_elements(coalesce(p_ofertas, '[]'::jsonb)) x
           where coalesce(x->>'id', '') <> ''
             and coalesce(x->>'produto_id', '') <> '') e
  on conflict (produto_id) do nothing;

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
  --    vencimento e produto que não têm por que sumir.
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

  -- 4. Quem pagou e parou em pendência não tem direito para recalcular: a venda
  --    das ofertas que entraram volta para a fila e o processador decide com as
  --    ofertas como ficaram. Só as que podem liberar agora, lidas depois de
  --    gravar: com este grupo e sem vencimento ou com vencimento no futuro. A
  --    oferta nova nasce sem vencimento.
  select coalesce(array_agg(o.oferta_id), '{}')
    into v_liberam
    from calendario.guru_ofertas o
   where o.oferta_id = any (v_entraram)
     and o.group_id = p_group_id
     and (o.data_vencimento is null
          or calendario.guru_fim_do_vencimento(o.data_vencimento) > now());

  if cardinality(v_liberam) > 0 then
    perform calendario.guru_reenfileirar_por_oferta(v_liberam);
  end if;

  select count(*) into v_total from calendario.guru_ofertas where group_id = p_group_id;
  return v_total;
end;
$$;

revoke execute on function calendario.guru_ofertas_do_grupo_definir(uuid, jsonb) from public, anon;
grant  execute on function calendario.guru_ofertas_do_grupo_definir(uuid, jsonb) to authenticated, service_role;

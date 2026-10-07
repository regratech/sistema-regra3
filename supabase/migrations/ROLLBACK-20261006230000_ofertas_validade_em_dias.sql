-- Desfaz 20261006230000_ofertas_validade_em_dias.sql: a validade da oferta
-- volta a ser a DATA igual para todo mundo (a regra de 16/09/2026, migração
-- 20260916120000) e os dias da oferta deixam de contar.
--
-- O QUE VOLTA
--   . guru_acessos_por_compras, guru_recalcular_oferta e guru_oferta_salvar
--     (text, uuid, date, boolean): as definições da migração 20260916120000,
--     copiadas sem mudança. A assinatura nova, com p_duracao_dias, sai.
--   . guru_ofertas_do_catalogo: a definição da migração 20261005200000 (sem a
--     coluna duracao_dias), com o comentário vivo da 20261006170000.
--   . guru_ofertas_do_grupo_definir: a definição da migração 20261005200000.
--   . guru_fim_da_compra e guru_compra_do_direito saem.
--   . As 2 ofertas que tinham data recebem a data de volta (lida de
--     guru_validade_em_dias_antes) e o fim dos direitos volta a ser o
--     vencimento da oferta. Vale também para a oferta que ganhou dias depois
--     da migração: a regra de antes ignora os dias, então os direitos dela
--     voltam a ser sem prazo (os dias ficam gravados, sem efeito).
--   . A regra da coluna duracao_dias volta a ser "nula ou maior que zero" e os
--     comentários das duas colunas voltam ao texto de antes.
--   . A tabela guru_validade_em_dias_antes é apagada no fim do bloco dos
--     dados, só se os direitos e os vínculos voltaram iguais ao guardado;
--     senão ela fica para comparar (aviso no fim) e sai à mão depois.
--
-- A mesma exceção da migração: só a conta que tem vínculo no grupo da oferta
-- é ressincronizada (o vínculo de compra que um admin apagou à mão não volta).
--
-- JUNTO COM ESTE ARQUIVO: publicar de novo a versão anterior do
-- guru-processador (a que lê data_vencimento) e o site anterior. O processador
-- novo com o banco antigo leria os dias e ignoraria a data das 2 ofertas; o
-- site novo chamaria guru_oferta_salvar com p_duracao_dias, que este arquivo
-- apaga (a tela mostra que falta aplicar no banco).

set local lock_timeout = '5s';

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. AS FUNÇÕES VOLTAM AO QUE ERAM
-- ═══════════════════════════════════════════════════════════════════════════
-- 1.1 A ponte some e a assinatura de antes volta a ser a única. Copiado da
-- migração 20260916120000 (seção 7), a definição viva até 06/10/2026.
drop function if exists calendario.guru_oferta_salvar(text, uuid, integer, boolean);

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

-- 1.2 O acesso de cada compra pelo vencimento da oferta. Copiado da migração
-- 20260916120000 (seção 1).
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

-- 1.3 Recalcular pelo vencimento da oferta. Copiado da migração 20260916120000
-- (seção 4).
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

-- 1.4 O catálogo sem duracao_dias. Copiado da migração 20261005200000 (seção
-- 5), com o comentário vivo da migração 20261006170000.
drop function if exists calendario.guru_ofertas_do_catalogo();
create function calendario.guru_ofertas_do_catalogo()
returns table(
  oferta_id text, nome text, produto_id text, produto_nome text,
  vendas bigint, ultima_venda timestamptz, group_id uuid, vendas_pagas bigint,
  origem text, primeira_venda_paga timestamptz, ultima_venda_paga timestamptz, data_vencimento date,
  fonte text, sem_vendas boolean, ativa boolean, criada_na_plataforma timestamptz,
  adicionada_em timestamptz, valor numeric, checkout_url text,
  vendas_como_item bigint, alterada_na_plataforma timestamptz)
language sql
stable
security definer
set search_path = calendario, public
as $$
  with das_vendas as (
    select v.oferta_id,
           -- O nome mais recente vence: oferta renomeada na plataforma não fica
           -- com o rótulo antigo aqui.
           (array_agg(v.oferta_nome  order by v.criada_em desc nulls last))[1] as nome,
           (array_agg(v.produto_id   order by v.criada_em desc nulls last))[1] as produto_id,
           (array_agg(v.produto_nome order by v.criada_em desc nulls last))[1] as produto_nome,
           (array_agg(v.origem       order by v.criada_em desc nulls last))[1] as origem,
           count(*) as vendas,
           max(v.criada_em) as ultima_venda,
           count(*) filter (where v.pagou) as vendas_pagas,
           min(coalesce(v.confirmada_em, v.criada_em)) filter (where v.pagou) as primeira_venda_paga,
           max(coalesce(v.confirmada_em, v.criada_em)) filter (where v.pagou) as ultima_venda_paga
      from calendario.guru_vendas v
     where v.oferta_id is not null
       and calendario.has_role(auth.uid(), 'admin')
     group by v.oferta_id
  ),
  com_venda as materialized (
    select c.oferta_id, c.vendas_como_item
      from calendario.guru_ofertas_com_venda() c
     where calendario.has_role(auth.uid(), 'admin')
  ),
  tudo as (
    select d.oferta_id,
           coalesce(nullif(btrim(d.nome), ''), nullif(btrim(o.nome), '')) as nome,
           d.produto_id, d.produto_nome,
           d.vendas, d.ultima_venda, o.group_id, d.vendas_pagas,
           d.origem, d.primeira_venda_paga, d.ultima_venda_paga, o.data_vencimento,
           coalesce(o.fonte, 'venda') as fonte,
           false as sem_vendas,
           coalesce(o.ativa, true) as ativa,
           o.criada_na_plataforma,
           o.criado_em as adicionada_em,
           o.valor, o.checkout_url,
           coalesce(c.vendas_como_item, 0)::bigint as vendas_como_item,
           o.alterada_na_plataforma
      from das_vendas d
      left join calendario.guru_ofertas o on o.oferta_id = d.oferta_id
      left join com_venda c on c.oferta_id = d.oferta_id
    union all
    select o.oferta_id,
           nullif(btrim(o.nome), ''),
           o.produto_id, nullif(btrim(p.nome), ''),
           0::bigint, null::timestamptz, o.group_id, 0::bigint,
           case when o.oferta_id like 'kirvano:%' then 'kirvano' else 'guru' end,
           null::timestamptz, null::timestamptz, o.data_vencimento,
           o.fonte, c.oferta_id is null, o.ativa, o.criada_na_plataforma, o.criado_em,
           o.valor, o.checkout_url,
           coalesce(c.vendas_como_item, 0)::bigint,
           o.alterada_na_plataforma
      from calendario.guru_ofertas o
      left join calendario.guru_produtos p on p.produto_id = o.produto_id
      left join com_venda c on c.oferta_id = o.oferta_id
     where calendario.has_role(auth.uid(), 'admin')
       and not exists (select 1 from calendario.guru_vendas v where v.oferta_id = o.oferta_id)
       and (c.oferta_id is not null
            or o.group_id is not null
            or o.data_vencimento is not null
            or (o.ativa
                and (o.fonte <> 'api'
                     or calendario.guru_oferta_recente(o.criada_na_plataforma, o.alterada_na_plataforma))))
  )
  select t.* from tudo t
   order by t.ultima_venda desc nulls last,
            coalesce(greatest(t.criada_na_plataforma, t.alterada_na_plataforma), t.adicionada_em) desc nulls last,
            t.nome;
$$;

comment on function calendario.guru_ofertas_do_catalogo() is
  'Tela (admin). As ofertas que já venderam (da venda mais recente para a mais antiga) e as cadastradas ainda sem linha em guru_vendas: com venda como item, direito ou pendência aberta, com grupo ou vencimento, ou ativas (as da busca no Guru só se criadas ou alteradas lá nos últimos 60 dias). Com plataforma, vendas pagas, primeira e última venda paga, grupo, vencimento, fonte, valor e link do checkout.';
revoke execute on function calendario.guru_ofertas_do_catalogo() from public, anon;
grant  execute on function calendario.guru_ofertas_do_catalogo() to authenticated, service_role;

comment on function calendario.guru_ofertas_do_catalogo() is
  'Tela (admin). As ofertas que já venderam (da venda mais recente para a mais antiga) e as cadastradas ainda sem linha em guru_vendas: com venda como item, direito ou pendência aberta, com grupo ou vencimento, ou ativas (as da busca no Guru só se criadas lá nos últimos 60 dias). Com plataforma, vendas pagas, primeira e última venda paga, grupo, vencimento, fonte, valor e link do checkout.';

-- 1.5 O diálogo do grupo com a condição de data no passo 4. Copiado da
-- migração 20261005200000 (seção 7). Os grants e o comentário (nenhum) de antes.
create or replace function calendario.guru_ofertas_do_grupo_definir(p_group_id uuid, p_ofertas jsonb default '[]'::jsonb)
returns integer
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $function$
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
  --    nasce aqui com o produto e o nome que as vendas conhecem. Nome nulo ou
  --    vazio entra como '' e não apaga o nome que a linha já tem (migração
  --    20261005200000).
  insert into calendario.guru_ofertas (oferta_id, produto_id, nome, group_id, visto_em, atualizado_em)
  select x->>'id', x->>'produto_id', coalesce(nullif(btrim(x->>'nome'), ''), ''), p_group_id, now(), now()
    from jsonb_array_elements(coalesce(p_ofertas, '[]'::jsonb)) x
   where coalesce(x->>'id', '') <> ''
  on conflict (oferta_id) do update
     set group_id = excluded.group_id,
         nome = coalesce(nullif(btrim(excluded.nome), ''), calendario.guru_ofertas.nome),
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
$function$;

comment on function calendario.guru_ofertas_do_grupo_definir(uuid, jsonb) is null;
revoke execute on function calendario.guru_ofertas_do_grupo_definir(uuid, jsonb) from public, anon;
grant  execute on function calendario.guru_ofertas_do_grupo_definir(uuid, jsonb) to authenticated, service_role;

-- 1.6 As duas funções novas saem. Nenhuma função que fica as chama.
drop function if exists calendario.guru_compra_do_direito(text, timestamptz);
drop function if exists calendario.guru_fim_da_compra(timestamptz, integer);

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. OS DADOS VOLTAM
-- ═══════════════════════════════════════════════════════════════════════════
-- 2.1 As ofertas que tinham data recebem a data de volta (só onde continua sem
--     data). Os dias ficam como estão: a regra de antes não os lê.
-- 2.2 O fim dos direitos volta a ser o vencimento da oferta em toda oferta que
--     a regra nova pode ter mexido: as que tinham data e as que têm dias. É o
--     update de guru_recalcular_oferta de antes (restaurada acima).
-- 2.3 Ressincroniza só a conta que tem vínculo no grupo da oferta, como a
--     migração fez.
-- 2.4 Confere com o que a migração guardou: o fim de cada direito guardado e
--     o vínculo de cada conta guardada devem voltar iguais. O aviso conta as
--     diferenças (direito que nasceu depois da migração não está lá e não
--     conta).
-- 2.5 Sem diferença, a tabela do antes sai; com diferença, ela fica e o
--     aviso pede para conferir e apagar à mão.
do $$
declare
  v_ofertas    text[];
  v_direitos   integer := 0;
  v_user       uuid;
  v_contas     integer := 0;
  v_diferentes integer := 0;
  v_vinculos_diferentes integer := 0;
begin
  if to_regclass('calendario.guru_validade_em_dias_antes') is null then
    raise exception 'calendario.guru_validade_em_dias_antes não existe: a migração 20261006230000 não foi aplicada ou este rollback já rodou.';
  end if;

  update calendario.guru_ofertas o
     set data_vencimento = (b.valor ->> 'data_vencimento')::date,
         atualizado_em   = now()
    from calendario.guru_validade_em_dias_antes b
   where b.tabela = 'guru_ofertas'
     and b.id = o.oferta_id
     and o.data_vencimento is null;

  select coalesce(array_agg(distinct x.oferta_id), '{}')
    into v_ofertas
    from (
      select b.id as oferta_id
        from calendario.guru_validade_em_dias_antes b
       where b.tabela = 'guru_ofertas'
      union
      select o.oferta_id
        from calendario.guru_ofertas o
       where o.duracao_dias is not null
    ) x;

  -- Os direitos revogados pela migração (a retirada à mão que valia) voltam
  -- ao status e ao motivo de antes.
  update calendario.guru_direitos d
     set status = b.valor ->> 'status',
         motivo = b.valor ->> 'motivo',
         atualizado_em = now()
    from calendario.guru_validade_em_dias_antes b
   where b.tabela = 'guru_direitos'
     and b.id = d.id::text
     and b.valor ? 'status'
     and d.status is distinct from (b.valor ->> 'status');

  with novos as (
    select d.id,
           calendario.guru_fim_do_vencimento(o.data_vencimento) as fim
      from calendario.guru_direitos d
      left join calendario.guru_ofertas o on o.oferta_id = d.oferta_id
     where d.oferta_id = any (v_ofertas)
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

  for v_user in
    select distinct d.user_id
      from calendario.guru_direitos d
      join calendario.guru_ofertas o on o.oferta_id = d.oferta_id
     where d.oferta_id = any (v_ofertas)
       and exists (select 1
                     from calendario.user_access_groups u
                    where u.user_id = d.user_id
                      and u.group_id = o.group_id)
  loop
    perform calendario.guru_sincronizar_grupos(v_user);
    v_contas := v_contas + 1;
  end loop;

  select count(*)
    into v_diferentes
    from calendario.guru_validade_em_dias_antes b
    join calendario.guru_direitos d on d.id::text = b.id
   where b.tabela = 'guru_direitos'
     and d.status <> 'revogado'
     and d.fim is distinct from (b.valor ->> 'fim')::timestamptz;

  -- E o vínculo de cada conta no grupo da oferta: deve voltar igual ao
  -- guardado (o que sumiu ou ficou com outro fim conta).
  select count(*)
    into v_vinculos_diferentes
    from calendario.guru_validade_em_dias_antes b
    left join calendario.user_access_groups u
           on u.user_id = (b.valor ->> 'user_id')::uuid
          and u.group_id = (b.valor ->> 'group_id')::uuid
   where b.tabela = 'user_access_groups'
     and (u.user_id is null or u.data_fim is distinct from (b.valor ->> 'data_fim')::timestamptz);

  raise notice 'rollback ofertas_validade_em_dias: % ofertas, % direitos recalculados, % contas sincronizadas, % direitos diferentes do guardado, % vínculos diferentes do guardado',
    cardinality(v_ofertas), v_direitos, v_contas, v_diferentes, v_vinculos_diferentes;

  -- 2.5 A tabela do antes só sai quando tudo voltou igual. Com diferença, ela
  --     fica para comparar: confira e apague à mão depois
  --     (drop table calendario.guru_validade_em_dias_antes).
  if v_diferentes = 0 and v_vinculos_diferentes = 0 then
    drop table if exists calendario.guru_validade_em_dias_antes;
  else
    raise warning 'rollback ofertas_validade_em_dias: % direitos e % vínculos diferentes do guardado. A tabela calendario.guru_validade_em_dias_antes ficou para conferir; apague à mão depois.',
      v_diferentes, v_vinculos_diferentes;
  end if;
end;
$$;

alter table calendario.guru_ofertas drop constraint if exists guru_ofertas_duracao_dias_check;
alter table calendario.guru_ofertas
  add constraint guru_ofertas_duracao_dias_check
  check (duracao_dias is null or duracao_dias > 0);

comment on column calendario.guru_ofertas.data_vencimento is
  'Último dia de acesso de TODOS que compraram esta oferta (vale até 23:59:59.999 de Brasília). Ganha de duracao_dias. Nulo = segue duracao_dias da oferta, depois do produto, depois vitalício.';
comment on column calendario.guru_ofertas.duracao_dias is
  'Quantos dias de acesso esta OFERTA dá, contados da compra. NULL = cai no prazo do produto. É dado NOSSO, digitado na tela: o Guru manda status de venda, nunca configuração de produto.';

-- A tabela guru_validade_em_dias_antes sai no fim do bloco 2 (2.5), só quando
-- os direitos e os vínculos voltaram iguais ao guardado.

notify pgrst, 'reload schema';

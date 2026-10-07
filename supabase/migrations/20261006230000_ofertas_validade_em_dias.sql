-- Ofertas: a validade passa a ser em DIAS contados da compra de cada pessoa, e
-- não mais uma data igual para todo mundo (pedido 9 do dono, 06/10/2026).
--
-- O PEDIDO: "Vencimento das ofertas está de acordo com a data de compra dele e
-- deve ser ajustado de acordo com dias e não data, por exemplo, se a oferta X
-- tem validade de 30 dias, e um usuário compra em um dia 1/10 ele terá acesso
-- até dia 30/10, enquanto quem comprou no dia 2/10 terá acesso até dia 31/10,
-- então depende da data de compra do usuário."
--
-- A REGRA DAQUI PARA FRENTE
--   . A oferta tem validade em dias (guru_ofertas.duracao_dias, coluna que já
--     existia e que nenhuma oferta usava). O dia da compra é o primeiro dia. O
--     acesso vale até o FIM do último dia em Brasília (23:59:59.999 de -03:00):
--       fim = fim do dia de (dia da compra em Brasília + dias - 1).
--     30 dias, compra em 01/10 (00:00 ou 23:50) vale até 30/10; compra em 02/10
--     vale até 31/10; 1 dia vale só no dia da compra; compra em 30/10 às 23:30
--     de Brasília (31/10 em UTC) conta como 30/10. Uma função só faz essa conta
--     para todas as outras: guru_fim_da_compra (seção 2). A Edge Function
--     guru-processador faz a mesma conta (fimDaCompra) e precisa de deploy junto.
--   . A data da compra é a mesma em todo lugar: coalesce(confirmada_em,
--     criada_em, importado_em) da venda, a mesma de guru_acessos_por_compras.
--     O direito acha a venda pela transação (guru_vendas.transacao_id =
--     guru_direitos.origem_id); sem venda, vale o inicio do direito, que o
--     processador novo passa a gravar com a data da compra.
--   . Sem dias na oferta: sem prazo. Os dias do PRODUTO não voltam: a decisão
--     do dono de 16/09/2026 (migração 20260916120000, "o sistema não deve
--     depender de ligar ou não o produto") tirou o produto da regra, nenhuma
--     tela edita guru_produtos.duracao_dias e nenhum produto tem esse campo
--     preenchido (conferido em 06/10/2026).
--   . A DATA FIXA sai da regra: guru_ofertas.data_vencimento não é mais lida
--     por nenhuma função. A coluna fica (o ROLLBACK usa) e o catálogo continua
--     devolvendo a coluna, sempre nula, para o site antigo não quebrar.
--   . Várias compras da mesma pessoa: um direito por compra, cada um com o seu
--     fim, e o grupo vale até o fim mais distante. É o que guru_sincronizar_grupos
--     já faz (sem prazo se algum for sem prazo, senão o maior fim); ela não muda.
--     Manual x compra também não muda (a linha manual só é ampliada por compra
--     feita depois da última mudança dela).
--   . Mudar os dias de uma oferta recalcula o fim de quem já comprou, pela data
--     da compra de cada um: aumentar estende, diminuir encurta e pode cortar. A
--     prévia por conta da tela continua (seção 6).
--
-- O QUE ESTE ARQUIVO MUDA
--   1. A regra da coluna duracao_dias ganha teto: de 1 a 36500 (100 anos), para
--      a conta de datas nunca estourar o tipo date. 1b guarda o antes.
--   2. guru_fim_da_compra e guru_compra_do_direito   NOVAS e internas.
--   3. guru_acessos_por_compras        o fim de cada venda pela validade da
--                                      oferta e pela data da compra.
--   4. guru_recalcular_oferta          o fim de cada direito pela data da compra.
--   5. guru_oferta_salvar              NOVA assinatura (p_duracao_dias integer no
--                                      lugar de p_data_vencimento date). A antiga
--                                      fica como ponte para o site de antes.
--   6. guru_ofertas_do_catalogo        devolve duracao_dias no fim (drop e create,
--                                      o retorno muda); data_vencimento sempre nula.
--   7. guru_ofertas_do_grupo_definir   devolve para a fila a venda parada das
--                                      ofertas que entram no grupo sem olhar data;
--                                      o processador decide venda a venda.
--   8. Os dados: as 2 ofertas com data perdem a data (guardada em
--      guru_validade_em_dias_antes para o ROLLBACK) e o acesso de quem comprou
--      é recalculado (seção 8, com uma exceção explicada lá).
--   Não mudam: guru_sincronizar_grupos, guru_grupo_seguro (fica, mas a prévia
--   de guru_oferta_salvar deixa de usar), guru_liberar_por_compras
--   (herda a regra de guru_acessos_por_compras), guru_resumo_por_compras,
--   meu_acesso_por_compras, meu_status_de_acesso, meu_acesso e
--   guru_reenfileirar_por_oferta. guru_fim_do_vencimento fica e é usada pela
--   função nova.
--
-- EFEITO HOJE (conferido só com SELECT em 06/10/2026): 674 ofertas, 2 com data
-- ("Mesas & Receitas", kirvano:dac882c5..., 31/10/2028, e "Mesas teste",
-- kirvano:8adf42e9..., 30/09/2030, as duas com o grupo d11300e6), nenhuma com
-- dias. Os 3 direitos dessas ofertas passam a sem prazo. O vínculo 'guru' da
-- conta 6f58dbdd passa de 01/10/2030 02:59:59.999 UTC a sem prazo (o histórico
-- de acesso grava 1 "alterado"). A conta c5a0a39a NÃO é ressincronizada (ver
-- seção 8). O direito da oferta a2b2cbfa (conta 9db03441) não é tocado.
-- Nenhuma pendência oferta_vencida aberta.
--
-- ORDEM DE PUBLICAÇÃO: esta migração, depois o guru-processador novo, depois o
-- site. Com o banco novo e o processador antigo, o processador lê a data
-- (sempre nula) e grava o direito sem prazo, o mesmo que o novo faz enquanto
-- nenhuma oferta tiver dias; o dono só digita dias depois do processador novo.
-- Com o processador novo antes desta migração, as 2 ofertas com data dariam
-- acesso sem prazo nas vendas novas enquanto o banco ainda corta pela data.
--
-- O SITE ANTIGO COM O BANCO NOVO: a tela de Ofertas chama guru_oferta_salvar
-- com p_data_vencimento. A ponte (seção 5) aceita quando a data vem vazia (o
-- caso de toda oferta depois desta migração) e mantém os dias gravados; com
-- data preenchida ela recusa com uma mensagem. O catálogo continua com as
-- mesmas colunas, mais duracao_dias no fim. Quando o site novo estiver no ar,
-- a ponte pode sair numa migração própria.
--
-- Desfazer: ROLLBACK-20261006230000_ofertas_validade_em_dias.sql (e voltar o
-- guru-processador para a versão anterior).
set local lock_timeout = '5s';

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. A REGRA DA COLUNA
-- ═══════════════════════════════════════════════════════════════════════════
-- Era "nula ou maior que zero". O teto de 36500 dias (100 anos) é o mesmo que a
-- RPC de salvar confere com mensagem. Hoje nenhuma oferta tem dias, então a
-- validação não acha nada.
alter table calendario.guru_ofertas drop constraint if exists guru_ofertas_duracao_dias_check;
alter table calendario.guru_ofertas
  add constraint guru_ofertas_duracao_dias_check
  check (duracao_dias is null or duracao_dias between 1 and 36500);

comment on column calendario.guru_ofertas.duracao_dias is
  'Validade da oferta em dias, contada da compra de cada pessoa (o dia da compra é o primeiro). Nula = sem prazo. Desde 06/10/2026.';
comment on column calendario.guru_ofertas.data_vencimento is
  'Fora da regra desde 06/10/2026 (a validade é em dias, duracao_dias). Nenhuma função lê; fica para o ROLLBACK-20261006230000.';

-- ═══════════════════════════════════════════════════════════════════════════
-- 1b. O ANTES, PARA O ROLLBACK
-- ═══════════════════════════════════════════════════════════════════════════
-- Uma linha por coisa que esta migração muda nos dados: a oferta com data (a
-- data e os dias), o direito dela (o fim) e o vínculo de quem tem esse direito
-- no grupo da oferta (o fim). O ROLLBACK lê daqui e apaga a tabela. Sem acesso
-- para ninguém além do dono do banco.
create table if not exists calendario.guru_validade_em_dias_antes (
  tabela      text        not null,
  id          text        not null,
  valor       jsonb       not null,
  guardado_em timestamptz not null default now(),
  primary key (tabela, id)
);
alter table calendario.guru_validade_em_dias_antes enable row level security;
revoke all on calendario.guru_validade_em_dias_antes from public, anon, authenticated, service_role;

comment on table calendario.guru_validade_em_dias_antes is
  'Interna. O que a migração 20261006230000 mudou nos dados (ofertas com data, direitos e vínculos delas), para o ROLLBACK-20261006230000. Apagada pelo rollback.';

insert into calendario.guru_validade_em_dias_antes (tabela, id, valor)
select 'guru_ofertas', o.oferta_id,
       jsonb_build_object('data_vencimento', o.data_vencimento, 'duracao_dias', o.duracao_dias)
  from calendario.guru_ofertas o
 where o.data_vencimento is not null
on conflict (tabela, id) do nothing;

insert into calendario.guru_validade_em_dias_antes (tabela, id, valor)
select 'guru_direitos', d.id::text,
       jsonb_build_object('oferta_id', d.oferta_id, 'user_id', d.user_id, 'fim', d.fim,
                          'status', d.status, 'motivo', d.motivo)
  from calendario.guru_direitos d
 where d.oferta_id in (select b.id from calendario.guru_validade_em_dias_antes b where b.tabela = 'guru_ofertas')
on conflict (tabela, id) do nothing;

insert into calendario.guru_validade_em_dias_antes (tabela, id, valor)
select distinct 'user_access_groups', u.user_id::text || ':' || u.group_id::text,
       jsonb_build_object('user_id', u.user_id, 'group_id', u.group_id, 'data_fim', u.data_fim,
                          'origem', u.origem, 'origem_id', u.origem_id)
  from calendario.guru_direitos d
  join calendario.guru_ofertas o on o.oferta_id = d.oferta_id
  join calendario.user_access_groups u on u.user_id = d.user_id and u.group_id = o.group_id
 where d.oferta_id in (select b.id from calendario.guru_validade_em_dias_antes b where b.tabela = 'guru_ofertas')
on conflict (tabela, id) do nothing;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. A CONTA DE DATAS (uma só, usada por todas)
-- ═══════════════════════════════════════════════════════════════════════════
-- 2.1 Até quando vale uma compra. `p_compra at time zone '+03:00'` dá a hora de
-- Brasília (o sinal do fuso fixo é invertido no Postgres; '-03:00' daria 6 horas
-- antes) e o ::date pega o dia de lá. Somar dias - 1 dá o último dia e
-- guru_fim_do_vencimento devolve o fim dele em Brasília. Sem dias, sem prazo
-- (null). Sem compra também devolve null: quem chama sempre manda uma data
-- (a da venda ou o inicio do direito, que é obrigatório). Dias abaixo de 1 não
-- passam pela regra da coluna; se chegarem, contam como 1 (o menor prazo, nunca
-- o sem prazo). IMMUTABLE: timezone(text, timestamptz) e date + integer são.
-- A mesma conta está em fimDaCompra, no guru-processador.
create or replace function calendario.guru_fim_da_compra(p_compra timestamptz, p_dias integer)
returns timestamptz
language sql
immutable
set search_path to 'calendario', 'public'
as $$
  select case
           when p_dias is null or p_compra is null then null
           else calendario.guru_fim_do_vencimento(
                  (p_compra at time zone '+03:00')::date + (greatest(p_dias, 1) - 1))
         end;
$$;

comment on function calendario.guru_fim_da_compra(timestamptz, integer) is
  'Interna. Até quando vale uma compra de oferta com validade de p_dias dias: o fim do dia (em Brasília) de dia da compra + dias - 1. Sem dias, null (sem prazo). A mesma conta de fimDaCompra no guru-processador.';

revoke all on function calendario.guru_fim_da_compra(timestamptz, integer) from public, anon, authenticated;
grant execute on function calendario.guru_fim_da_compra(timestamptz, integer) to service_role;

-- 2.2 A data da compra de um direito: a da venda dele (pela transação), a mesma
-- conta de guru_acessos_por_compras; sem venda (assinatura, venda que não
-- gravou na base), o inicio do direito.
create or replace function calendario.guru_compra_do_direito(p_origem_id text, p_inicio timestamptz)
returns timestamptz
language sql
stable
set search_path to 'calendario', 'public'
as $$
  select coalesce(
           (select coalesce(v.confirmada_em, v.criada_em, v.importado_em)
              from calendario.guru_vendas v
             where v.transacao_id = p_origem_id),
           p_inicio);
$$;

comment on function calendario.guru_compra_do_direito(text, timestamptz) is
  'Interna. A data da compra de um direito: coalesce(confirmada_em, criada_em, importado_em) da venda da transação (origem_id); sem venda, o inicio do direito.';

revoke all on function calendario.guru_compra_do_direito(text, timestamptz) from public, anon, authenticated;
grant execute on function calendario.guru_compra_do_direito(text, timestamptz) to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. O ACESSO DE CADA COMPRA
-- ═══════════════════════════════════════════════════════════════════════════
-- A definição viva (migração 20260916120000) com uma mudança: o prazo de cada
-- venda é a validade da oferta contada da data da compra (inicio), e não mais o
-- vencimento da oferta. Mesma assinatura, mesmo retorno e mesmos motivos.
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
           o.duracao_dias                                         as dias,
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
    -- Pedido do dono de 06/10/2026: a validade da oferta em dias, contada da
    -- compra desta venda (o dia da compra é o primeiro). Sem dias, ou sem
    -- oferta, o fim é nulo: sem prazo. A data fixa da oferta saiu da regra.
    select x.*,
           calendario.guru_fim_da_compra(x.inicio, x.dias) as fim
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
  'Interna. Acesso que as compras pagas de um e-mail dão: o grupo da oferta até o fim da validade dela contada da data da compra (pedido do dono de 06/10/2026). Uma linha por venda; libera = vira direito; motivo: sem_grupo, vencido ou direito_revogado.';

-- Os mesmos grants de antes: interna, sem grant para ninguém.
revoke all on function calendario.guru_acessos_por_compras(text, uuid) from public, anon, authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. RECALCULAR OS DIREITOS DE UMA OFERTA
-- ═══════════════════════════════════════════════════════════════════════════
-- O fim de cada direito não revogado da oferta passa a ser a validade dela
-- contada da compra DESTE direito (guru_compra_do_direito). Sem dias, sem prazo.
-- Depois ressincroniza toda conta com direito da oferta, como antes.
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
           calendario.guru_fim_da_compra(
             calendario.guru_compra_do_direito(d.origem_id, d.inicio), o.duracao_dias) as fim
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
  -- ter mudado junto com os dias, e a sincronização lê o mapeamento atual.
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
  'Interna (chamada por guru_oferta_salvar e guru_ofertas_do_grupo_definir). Reescreve o fim dos direitos não revogados de uma oferta com a validade dela contada da compra de cada direito e ressincroniza as contas.';

revoke all on function calendario.guru_recalcular_oferta(text) from public, anon, authenticated;
grant execute on function calendario.guru_recalcular_oferta(text) to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. SALVAR UMA OFERTA (tela), COM PRÉVIA
-- ═══════════════════════════════════════════════════════════════════════════
-- 5.1 A nova: p_duracao_dias (inteiro de 1 a 36500; nulo = sem prazo) no lugar
-- de p_data_vencimento. O resto é a definição viva de 20260916120000, com a
-- validade no lugar do vencimento:
--   . a prévia das vendas conta os compradores e, deles, os que ficam sem
--     acesso por esta oferta com a validade nova (nenhuma compra paga dentro do
--     prazo): compradores_prazo_acabado; e os que já estavam assim com a
--     validade de agora: compradores_prazo_acabado_antes;
--   . a prévia por conta dá a cada direito o fim novo pela data da compra dele
--     (guru_compra_do_direito), a mesma conta de guru_recalcular_oferta, junta
--     com as outras ofertas da conta no mesmo grupo como a sincronização junta
--     e compara com o vínculo de hoje (user_access_groups), não com os
--     direitos (revisão de 06/10/2026, explicada no corpo);
--   . gravando com grupo ou dias diferentes, recalcula e, se a oferta tem
--     grupo, devolve para a fila a venda parada dela. Não olha mais data: com
--     validade em dias, cada venda tem o seu prazo e o processador decide uma a
--     uma (a que já passou do prazo volta para a revisão com a pendência).
--   . grava data_vencimento nula sempre: a data não volta pela tela.
-- As chaves da resposta são as de antes, mais duracao_dias, duracao_dias_antes,
-- muda_validade, compradores_prazo_acabado, compradores_prazo_acabado_antes e
-- contas_voltam_sem_vinculo. As chaves da data ficam com valor
-- neutro (data_vencimento e vence_em nulos, ja_vencida falso,
-- vendas_depois_do_vencimento 0), muda_vencimento repete muda_validade e
-- compradores_sem_acesso_pela_data repete compradores_prazo_acabado, para o
-- site antigo continuar lendo a resposta.
create or replace function calendario.guru_oferta_salvar(
  p_oferta_id     text,
  p_group_id      uuid,
  p_duracao_dias  integer,
  p_simular       boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_produto_id     text;
  v_nome           text;
  v_produto_nome   text;
  v_atual          calendario.guru_ofertas%rowtype;
  v_existe         boolean;
  v_muda_dias      boolean;
  v_muda_grupo     boolean;
  v_muda           boolean;
  v_compradores    integer;
  v_prazo_acabado  integer;
  v_prazo_acabado_antes integer;
  v_com_acesso     integer;
  v_perdem         integer;
  v_encurtam       integer;
  v_primeiro       timestamptz;
  v_voltam         integer;
  v_voltam_sem_vinculo integer;
  v_resultado      jsonb := null;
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
  if p_duracao_dias is not null and (p_duracao_dias < 1 or p_duracao_dias > 36500) then
    raise exception 'A validade precisa ser um número inteiro de dias, de 1 a 36500.' using errcode = '22023';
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

  v_muda_dias  := p_duracao_dias is distinct from v_atual.duracao_dias;
  v_muda_grupo := p_group_id is distinct from v_atual.group_id;
  v_muda       := v_muda_dias or v_muda_grupo;

  -- ── A prévia: as vendas ─────────────────────────────────────────────────
  -- Cada venda paga com o fim pela validade nova e pela de agora; o comprador
  -- fica sem acesso por esta oferta quando nenhuma compra dele está dentro do
  -- prazo. O "antes" separa quem ESTA mudança corta de quem já estava de fora
  -- (revisão de 06/10/2026: diminuir de 30 para 7 dias dizia que os 23 que já
  -- estavam de fora pelos 30 ficavam sem acesso agora).
  with vendas as (
    select v.comprador_id,
           calendario.guru_fim_da_compra(coalesce(v.confirmada_em, v.criada_em, v.importado_em),
                                         p_duracao_dias) as fim,
           calendario.guru_fim_da_compra(coalesce(v.confirmada_em, v.criada_em, v.importado_em),
                                         v_atual.duracao_dias) as fim_antes
      from calendario.guru_vendas v
     where v.oferta_id = p_oferta_id
       and v.pagou
       and v.comprador_id is not null
  ),
  por_comprador as (
    select x.comprador_id,
           bool_or(x.fim is null or x.fim > now())             as vale,
           bool_or(x.fim_antes is null or x.fim_antes > now()) as vale_antes
      from vendas x
     group by x.comprador_id
  )
  select count(*), count(*) filter (where not c.vale), count(*) filter (where not c.vale_antes)
    into v_compradores, v_prazo_acabado, v_prazo_acabado_antes
    from por_comprador c;

  -- ── A prévia: as contas ─────────────────────────────────────────────────
  -- Por CONTA, comparando o VÍNCULO de hoje (user_access_groups) com o que a
  -- sincronização vai deixar depois de gravar. Ela junta os direitos de TODAS
  -- as ofertas da conta com o mesmo grupo (sem prazo se algum for, senão o
  -- maior fim, vencidos inclusive), nunca encurta a linha manual e não mexe em
  -- membro de equipe (guru_sincronizar_grupos).
  -- Revisão de 06/10/2026, dois furos da prévia de antes:
  --   . outra compra vigente no mesmo grupo deixava a conta "segura" (sim ou
  --     não), mas o grupo passa a valer até o fim dessa outra compra: oferta A
  --     sem prazo e B de 365 dias no mesmo grupo, 30 dias em A encurta a conta
  --     e a prévia dizia 0;
  --   . o "hoje" vinha dos direitos: a conta com o vínculo tirado à mão (a
  --     c5a0a39a em 05/10/2026) contava como "com acesso" e a volta dela, que a
  --     gravação faz, não aparecia (contas_voltam_sem_vinculo).
  -- Sem mudança de dias nem de grupo o salvar não recalcula nada: ninguém
  -- perde, encurta ou volta.
  with direitos as (
    select d.user_id,
           -- a validade nova contada da compra deste direito; nulo = sem prazo
           calendario.guru_fim_da_compra(
             calendario.guru_compra_do_direito(d.origem_id, d.inicio), p_duracao_dias) as fim_depois
      from calendario.guru_direitos d
     where d.oferta_id = p_oferta_id
       and d.status in ('ativo','carencia','em_risco')
  ),
  por_conta as (
    -- Esta oferta na conta, depois de gravar: sem prazo ('infinity') se algum
    -- direito é, senão o maior fim.
    select x.user_id,
           case when bool_or(x.fim_depois is null) then 'infinity'::timestamptz
                else max(x.fim_depois) end as esta_depois
      from direitos x
     group by x.user_id
  ),
  estado as (
    select c.user_id,
           c.esta_depois,
           exists (select 1 from calendario.members m where m.member_user_id = c.user_id) as membro,
           -- O vínculo de hoje no grupo de hoje e no grupo de depois. Nulo: sem
           -- linha; 'infinity': sem prazo.
           uh.user_id is not null as tem_linha_hoje,
           uh.origem              as origem_hoje,
           case when uh.user_id is not null then coalesce(uh.data_fim, 'infinity'::timestamptz) end as vinculo_hoje,
           ud.origem              as origem_no_depois,
           case when ud.user_id is not null then coalesce(ud.data_fim, 'infinity'::timestamptz) end as vinculo_no_depois,
           -- O que as OUTRAS ofertas da conta dão no grupo de hoje e no de
           -- depois, juntado como a sincronização junta. Nulo: nenhuma.
           (select case when bool_or(d2.fim is null) then 'infinity'::timestamptz else max(d2.fim) end
              from calendario.guru_direitos d2
              join calendario.guru_ofertas o2 on o2.oferta_id = d2.oferta_id
             where d2.user_id = c.user_id
               and d2.oferta_id <> p_oferta_id
               and d2.status in ('ativo','carencia','em_risco')
               and o2.group_id = v_atual.group_id) as outros_hoje,
           (select case when bool_or(d2.fim is null) then 'infinity'::timestamptz else max(d2.fim) end
              from calendario.guru_direitos d2
              join calendario.guru_ofertas o2 on o2.oferta_id = d2.oferta_id
             where d2.user_id = c.user_id
               and d2.oferta_id <> p_oferta_id
               and d2.status in ('ativo','carencia','em_risco')
               and o2.group_id = p_group_id) as outros_depois
      from por_conta c
      left join calendario.user_access_groups uh
             on uh.user_id = c.user_id and uh.group_id = v_atual.group_id
      left join calendario.user_access_groups ud
             on ud.user_id = c.user_id and ud.group_id = p_group_id
  ),
  depois as (
    select e.*,
           -- O grupo de hoje depois de gravar: com o mesmo grupo, esta oferta e
           -- as outras; trocando o grupo, só as outras (nulo: o vínculo sai).
           -- greatest ignora o nulo.
           case when p_group_id is not distinct from v_atual.group_id
                then greatest(e.esta_depois, e.outros_hoje)
                else e.outros_hoje end                             as fica_hoje,
           greatest(e.esta_depois, e.outros_depois)                 as fica_no_depois,
           -- A sincronização mexe na linha: a conta não é membro de equipe e
           -- a linha não é manual (sem linha, ela cria).
           v_atual.group_id is not null and not e.membro
             and e.origem_hoje is distinct from 'manual'            as mexe_hoje,
           p_group_id is not null and not e.membro
             and e.origem_no_depois is distinct from 'manual'       as mexe_no_depois
      from estado e
  )
  select count(*) filter (where f.vinculo_hoje > now()),
         -- perdem: têm o grupo hoje e ficam sem ele (ou com ele vencido)
         count(*) filter (where v_muda and f.mexe_hoje and f.vinculo_hoje > now()
                            and not coalesce(f.fica_hoje > now(), false)),
         -- encurtam: continuam com o grupo, até mais cedo
         count(*) filter (where v_muda and f.mexe_hoje and f.vinculo_hoje > now()
                            and f.fica_hoje > now() and f.fica_hoje < f.vinculo_hoje),
         min(f.fica_hoje) filter (where v_muda and f.mexe_hoje and f.vinculo_hoje > now()
                                    and f.fica_hoje > now() and f.fica_hoje < f.vinculo_hoje),
         -- voltam: sem acesso hoje por esta oferta, com o grupo dela depois
         count(*) filter (where v_muda and f.mexe_no_depois
                            and not coalesce(f.vinculo_hoje > now(), false)
                            and not coalesce(f.vinculo_no_depois > now(), false)
                            and f.fica_no_depois > now()),
         -- das que voltam, as sem linha nenhuma no grupo, que não muda: a
         -- sincronização teria criado a linha, então quase sempre alguém a
         -- tirou à mão. A tela pede confirmação antes de devolver.
         count(*) filter (where v_muda and f.mexe_hoje and not f.tem_linha_hoje
                            and p_group_id is not distinct from v_atual.group_id
                            and f.fica_hoje > now())
    into v_com_acesso, v_perdem, v_encurtam, v_primeiro, v_voltam, v_voltam_sem_vinculo
    from depois f;

  if not p_simular then
    -- Decisão do dono de 16/09/2026: produto fora do catálogo não trava. A chave
    -- estrangeira da oferta pede a linha, que nasce com o id e o nome da venda.
    -- Produto que já existe não é tocado.
    insert into calendario.guru_produtos (produto_id, nome)
    select v_produto_id, coalesce(btrim(v_produto_nome), '')
    on conflict (produto_id) do nothing;

    insert into calendario.guru_ofertas
      (oferta_id, produto_id, nome, group_id, duracao_dias, data_vencimento, visto_em, atualizado_em)
    values
      (p_oferta_id, v_produto_id, coalesce(v_nome, ''), p_group_id, p_duracao_dias, null, now(), now())
    on conflict (oferta_id) do update
       set group_id        = excluded.group_id,
           duracao_dias    = excluded.duracao_dias,
           data_vencimento = null,
           atualizado_em   = now();

    -- Nada mudou de fato (salvar de novo o mesmo): recalcular ressincronizaria as
    -- contas à toa (e desfaria à toa o que alguém ajustou numa delas).
    if v_muda then
      v_resultado := calendario.guru_recalcular_oferta(p_oferta_id);
      -- Quem pagou e parou em pendência não tem direito para recalcular: a
      -- venda desta oferta volta para a fila e o processador decide com a
      -- oferta como ficou, venda a venda (cada uma tem o seu prazo). Sem grupo
      -- não libera ninguém, então nada volta.
      if p_group_id is not null then
        v_reenfileiradas := calendario.guru_reenfileirar_por_oferta(array[p_oferta_id]);
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'oferta_id',          p_oferta_id,
    'nome',               coalesce(nullif(btrim(v_nome), ''), nullif(btrim(v_atual.nome), ''), v_produto_nome, p_oferta_id),
    'produto_nome',       v_produto_nome,
    'group_id',           p_group_id,
    'duracao_dias',       p_duracao_dias,
    'duracao_dias_antes', v_atual.duracao_dias,
    'muda_validade',      v_muda_dias,
    'muda_grupo',         v_muda_grupo,
    'muda_acesso',        v_muda,
    'compradores',        v_compradores,
    'compradores_prazo_acabado', v_prazo_acabado,
    'compradores_prazo_acabado_antes', v_prazo_acabado_antes,
    'contas_com_acesso_hoje', v_com_acesso,
    'contas_perdem_agora',    v_perdem,
    'contas_encurtam',        v_encurtam,
    'primeiro_corte_em',      v_primeiro,
    'contas_voltam',          v_voltam,
    'contas_voltam_sem_vinculo', v_voltam_sem_vinculo,
    'simulado',           p_simular,
    'resultado',          v_resultado,
    'reenfileiradas',     v_reenfileiradas,
    -- As chaves da data, para o site de antes: valor neutro ou repetido.
    'data_vencimento',    null,
    'vence_em',           null,
    'ja_vencida',         false,
    'muda_vencimento',    v_muda_dias,
    'compradores_sem_acesso_pela_data', v_prazo_acabado,
    'vendas_depois_do_vencimento',      0
  );
end;
$$;

comment on function calendario.guru_oferta_salvar(text, uuid, integer, boolean) is
  'Tela (admin). Grupo e validade em dias de uma oferta (nulo = sem prazo; o dia da compra é o primeiro). Com p_simular (padrão) só devolve a prévia; sem, grava (criando o produto que falta no catálogo), recalcula os direitos da oferta pela data da compra de cada um, ressincroniza as contas e, se o grupo ou os dias mudaram e a oferta tem grupo, devolve para a fila as vendas paradas dela (reenfileiradas).';

revoke all on function calendario.guru_oferta_salvar(text, uuid, integer, boolean) from public, anon, service_role;
grant execute on function calendario.guru_oferta_salvar(text, uuid, integer, boolean) to authenticated;

-- 5.2 A ponte para o site de antes (mesma assinatura de 20260916120000). O
-- PostgREST escolhe pelo NOME dos parâmetros: quem manda p_data_vencimento cai
-- aqui, quem manda p_duracao_dias cai na nova. Data vazia (toda oferta, depois
-- desta migração) mantém os dias gravados e segue para a nova, então trocar o
-- grupo continua funcionando; data preenchida é recusada. Pode sair quando o
-- site novo estiver no ar. Chamada em SQL com nulo sem tipo na 3ª posição fica
-- ambígua entre as duas: use o nome do parâmetro ou o tipo (null::integer).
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
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas administradores podem alterar ofertas.' using errcode = '42501';
  end if;
  if p_data_vencimento is not null then
    -- Vale nas duas fases: entre esta migração e o site novo, atualizar a
    -- página traz o site antigo de novo, sem o campo de dias.
    raise exception 'A validade da oferta passou a ser em dias contados da compra e a data não é mais aceita. Recarregue a lista; o campo de dias chega com a atualização do site.'
      using errcode = '22023';
  end if;
  return calendario.guru_oferta_salvar(
    p_oferta_id    => p_oferta_id,
    p_group_id     => p_group_id,
    p_duracao_dias => (select o.duracao_dias from calendario.guru_ofertas o where o.oferta_id = p_oferta_id)::integer,
    p_simular      => p_simular);
end;
$$;

comment on function calendario.guru_oferta_salvar(text, uuid, date, boolean) is
  'Ponte para o site anterior a 06/10/2026. Sem data, mantém os dias gravados e chama guru_oferta_salvar(text, uuid, integer, boolean); com data, recusa (a validade agora é em dias).';

revoke all on function calendario.guru_oferta_salvar(text, uuid, date, boolean) from public, anon, service_role;
grant execute on function calendario.guru_oferta_salvar(text, uuid, date, boolean) to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 6. O CATÁLOGO DA TELA
-- ═══════════════════════════════════════════════════════════════════════════
-- A definição viva (migração 20261005200000) com duas mudanças:
--   . duracao_dias no fim do retorno (por isso drop e create, como lá);
--   . data_vencimento continua no mesmo lugar, sempre nula, para o site antigo;
--     a oferta sem venda fica na lista por ter grupo ou dias (antes: grupo ou
--     data).
drop function if exists calendario.guru_ofertas_do_catalogo();
create function calendario.guru_ofertas_do_catalogo()
returns table(
  oferta_id text, nome text, produto_id text, produto_nome text,
  vendas bigint, ultima_venda timestamptz, group_id uuid, vendas_pagas bigint,
  origem text, primeira_venda_paga timestamptz, ultima_venda_paga timestamptz, data_vencimento date,
  fonte text, sem_vendas boolean, ativa boolean, criada_na_plataforma timestamptz,
  adicionada_em timestamptz, valor numeric, checkout_url text,
  vendas_como_item bigint, alterada_na_plataforma timestamptz, duracao_dias integer)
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
           d.origem, d.primeira_venda_paga, d.ultima_venda_paga, null::date as data_vencimento,
           coalesce(o.fonte, 'venda') as fonte,
           false as sem_vendas,
           coalesce(o.ativa, true) as ativa,
           o.criada_na_plataforma,
           o.criado_em as adicionada_em,
           o.valor, o.checkout_url,
           coalesce(c.vendas_como_item, 0)::bigint as vendas_como_item,
           o.alterada_na_plataforma,
           o.duracao_dias
      from das_vendas d
      left join calendario.guru_ofertas o on o.oferta_id = d.oferta_id
      left join com_venda c on c.oferta_id = d.oferta_id
    union all
    select o.oferta_id,
           nullif(btrim(o.nome), ''),
           o.produto_id, nullif(btrim(p.nome), ''),
           0::bigint, null::timestamptz, o.group_id, 0::bigint,
           case when o.oferta_id like 'kirvano:%' then 'kirvano' else 'guru' end,
           null::timestamptz, null::timestamptz, null::date,
           o.fonte, c.oferta_id is null, o.ativa, o.criada_na_plataforma, o.criado_em,
           o.valor, o.checkout_url,
           coalesce(c.vendas_como_item, 0)::bigint,
           o.alterada_na_plataforma,
           o.duracao_dias
      from calendario.guru_ofertas o
      left join calendario.guru_produtos p on p.produto_id = o.produto_id
      left join com_venda c on c.oferta_id = o.oferta_id
     where calendario.has_role(auth.uid(), 'admin')
       and not exists (select 1 from calendario.guru_vendas v where v.oferta_id = o.oferta_id)
       and (c.oferta_id is not null
            or o.group_id is not null
            or o.duracao_dias is not null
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
  'Tela (admin). As ofertas que já venderam (da venda mais recente para a mais antiga) e as cadastradas ainda sem linha em guru_vendas: com venda como item, direito ou pendência aberta, com grupo ou validade em dias, ou ativas (as da busca no Guru só se criadas lá nos últimos 60 dias). Com plataforma, vendas pagas, primeira e última venda paga, grupo, fonte, valor, link do checkout e validade em dias (duracao_dias). data_vencimento vem sempre nula desde 06/10/2026.';
revoke execute on function calendario.guru_ofertas_do_catalogo() from public, anon;
grant  execute on function calendario.guru_ofertas_do_catalogo() to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 7. AS OFERTAS DE UM GRUPO (diálogo do grupo)
-- ═══════════════════════════════════════════════════════════════════════════
-- A definição viva (migração 20261005200000) com uma mudança, no passo 4: a
-- venda parada das ofertas que ENTRARAM neste grupo volta para a fila sem olhar
-- data. Com a validade em dias cada venda tem o seu prazo, e o processador
-- decide uma a uma. Sem a data, a conta de "pode liberar" pela oferta deixou de
-- existir (e a do order bump, vendido sem linha própria em guru_vendas, não
-- teria como ser feita aqui).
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
  --    a validade e o produto, que não têm por que sumir.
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
  --    ofertas como ficaram, venda a venda (cada uma tem o seu prazo, contado
  --    da compra). Lidas depois de gravar: só as que ficaram com este grupo.
  select coalesce(array_agg(o.oferta_id), '{}')
    into v_liberam
    from calendario.guru_ofertas o
   where o.oferta_id = any (v_entraram)
     and o.group_id = p_group_id;

  if cardinality(v_liberam) > 0 then
    perform calendario.guru_reenfileirar_por_oferta(v_liberam);
  end if;

  select count(*) into v_total from calendario.guru_ofertas where group_id = p_group_id;
  return v_total;
end;
$function$;

comment on function calendario.guru_ofertas_do_grupo_definir(uuid, jsonb) is
  'Tela (admin), diálogo do grupo. Substitui as ofertas que dão este grupo, recalcula quem comprou as que mudaram e devolve para a fila a venda parada das que entraram (o processador decide venda a venda pela validade contada da compra). Devolve quantas ofertas o grupo tem.';

revoke execute on function calendario.guru_ofertas_do_grupo_definir(uuid, jsonb) from public, anon;
grant  execute on function calendario.guru_ofertas_do_grupo_definir(uuid, jsonb) to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 8. OS DADOS: AS 2 OFERTAS COM DATA
-- ═══════════════════════════════════════════════════════════════════════════
-- Decisão do dono: tirar a data agora; as ofertas ficam sem prazo até ele
-- digitar os dias. O fim dos direitos delas é recalculado com a mesma conta de
-- guru_recalcular_oferta (seção 4), o caminho que a tela usa ao salvar.
--
-- A EXCEÇÃO: a tela ressincroniza TODA conta com direito da oferta. Aqui só a
-- conta que ainda tem vínculo no grupo da oferta é ressincronizada. Em
-- 05/10/2026 um admin tirou à mão o vínculo 'guru' da conta c5a0a39a no grupo
-- dessas ofertas (organizacao-2026) e deu a ela outro grupo, manual. O vínculo
-- de compra apagado à mão não fica marcado em lugar nenhum: ressincronizar
-- devolveria o grupo, agora sem prazo. Esta migração não devolve AGORA o
-- acesso que alguém tirou; os direitos dela ficam sem prazo como os outros.
-- A retirada NÃO fica valendo: qualquer sincronização dessa conta devolve o
-- grupo (sem prazo enquanto a oferta não tiver dias), como já faria antes
-- desta migração: a tela de Ofertas ao mudar dias ou grupo dessas ofertas (a
-- prévia mostra e pede confirmação, contas_voltam_sem_vinculo), o diálogo do
-- grupo mexendo nelas, uma venda nova desse e-mail no guru-processador e o
-- guru_liberar_por_compras do enviar-email. DECISÃO DO DONO (07/10/2026): a
-- retirada VALE. Os direitos destas ofertas de quem não tem vínculo no grupo
-- delas (hoje só os 2 da conta c5a0a39a) viram 'revogado', o único estado que
-- a sincronização respeita; o antes (status e motivo) fica guardado e o
-- ROLLBACK devolve.
do $$
declare
  v_ofertas  text[];
  v_direitos integer := 0;
  v_user     uuid;
  v_contas   integer := 0;
  v_puladas  integer := 0;
  v_revogados integer := 0;
begin
  select coalesce(array_agg(b.id), '{}')
    into v_ofertas
    from calendario.guru_validade_em_dias_antes b
   where b.tabela = 'guru_ofertas';

  if cardinality(v_ofertas) = 0 then
    raise notice 'ofertas_validade_em_dias: nenhuma oferta com data, nada a recalcular';
    return;
  end if;

  update calendario.guru_ofertas o
     set data_vencimento = null, atualizado_em = now()
   where o.oferta_id = any (v_ofertas)
     and o.data_vencimento is not null;

  -- A retirada à mão vale (decisão do dono, 07/10/2026): quem tem direito
  -- destas ofertas e não tem vínculo no grupo delas perde o direito.
  with revogados as (
    update calendario.guru_direitos d
       set status = 'revogado',
           motivo = 'Grupo retirado à mão em 05/10/2026; a retirada vale (decisão do dono, 07/10/2026)',
           atualizado_em = now()
      from calendario.guru_ofertas o
     where o.oferta_id = d.oferta_id
       and d.oferta_id = any (v_ofertas)
       and d.status <> 'revogado'
       and not exists (select 1
                         from calendario.user_access_groups u
                        where u.user_id = d.user_id
                          and u.group_id = o.group_id)
    returning 1
  )
  select count(*) into v_revogados from revogados;

  -- O mesmo update de guru_recalcular_oferta.
  with novos as (
    select d.id,
           calendario.guru_fim_da_compra(
             calendario.guru_compra_do_direito(d.origem_id, d.inicio), o.duracao_dias) as fim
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

  select count(distinct d.user_id) - v_contas
    into v_puladas
    from calendario.guru_direitos d
   where d.oferta_id = any (v_ofertas);

  raise notice 'ofertas_validade_em_dias: % ofertas sem data, % direitos revogados (retirada à mão), % direitos recalculados, % contas sincronizadas, % contas sem vínculo no grupo puladas',
    cardinality(v_ofertas), v_revogados, v_direitos, v_contas, v_puladas;
end;
$$;

notify pgrst, 'reload schema';

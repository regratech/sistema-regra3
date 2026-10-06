-- Desfaz 20261005200000_ofertas_antes_da_venda.sql: a aba Ofertas volta a
-- mostrar só as ofertas que já venderam.
--
-- Antes de rodar:
--   1. Desligue o agendador e apague os segredos do Vault: bloco E de
--      supabase/agendador/guru-ofertas.sql. (O agendamento também é desligado
--      aqui mesmo, logo abaixo, se ainda existir: sem as RPCs, cada rodada
--      responderia banco_antigo a cada 10 minutos.)
--   2. Depois de rodar, volte o site (o site novo funciona com o banco antigo,
--      mas mostra o botão "Atualizar ofertas" e o diálogo do Kirvano, que
--      passam a responder que falta o banco).
--   3. A Edge Function guru-ofertas pode ficar (sem as RPCs ela responde
--      banco_antigo e não chama o Guru) ou ser apagada.
--
-- APAGA DADOS só do que nasceu da busca no Guru ou do link do Kirvano e que
-- ninguém configurou: fonte 'api' ou 'manual', sem grupo, sem vencimento e
-- sem venda de nenhum jeito (a mesma regra de calendario.guru_ofertas_com_venda,
-- escrita aqui por extenso porque a função sai junto). As que têm grupo ou
-- vencimento ficam: são decisão do dono e continuam valendo se a oferta
-- vender. O order bump vendido como item (kirvano:50db6f54) nasceu 'venda' e
-- nunca é apagado. Os produtos criados pela busca ficam em guru_produtos,
-- inertes (como os do antigo modo "catalogo" do processador).
--
-- O CATÁLOGO DE VOLTA NÃO É EXATAMENTE O DE ANTES (revisão final de
-- 05/10/2026): ele ganha um segundo ramo com as ofertas que têm grupo ou
-- vencimento e ainda não venderam. Sem esse ramo elas sumiriam da aba e do
-- diálogo do grupo, que monta a lista marcada a partir do catálogo; o
-- primeiro Salvar de um grupo (mesmo só para trocar o nome) tiraria em
-- silêncio o grupo delas (guru_ofertas_do_grupo_definir, passo 2) e quem
-- comprasse depois ficaria sem acesso. As 12 colunas e a ordem são as de
-- antes; essas linhas vêm com 0 vendas, no fim. guru_ofertas_do_grupo_definir
-- volta à definição viva de 05/10/2026, copiada com pg_get_functiondef.
set local lock_timeout = '5s';

-- ── O agendador ──
do $cron$
begin
  if to_regclass('cron.job') is null then
    return;
  end if;
  if exists (select 1 from cron.job where jobname = 'guru-ofertas') then
    perform cron.unschedule('guru-ofertas');
    raise notice 'Job guru-ofertas desligado. Apague os segredos do Vault pelo bloco E de supabase/agendador/guru-ofertas.sql.';
  end if;
end
$cron$;

-- ── As linhas sem configuração e sem venda que só existem pela busca ou pelo link ──
-- Antes de tirar a coluna fonte, que a regra usa.
delete from calendario.guru_ofertas o
 where o.fonte in ('api', 'manual')
   and o.group_id is null
   and o.data_vencimento is null
   and not exists (select 1 from calendario.guru_vendas v where v.oferta_id = o.oferta_id)
   and not exists (
         select 1
           from calendario.guru_eventos e
          where e.oferta_id = o.oferta_id
             or (e.payload #>> '{product,offer,id}') = o.oferta_id
             or exists (
                  select 1
                    from jsonb_array_elements(
                           case when jsonb_typeof(e.payload -> 'items') = 'array'
                                then e.payload -> 'items' else '[]'::jsonb end) i
                   where (case jsonb_typeof(i -> 'offer')
                            when 'string' then i ->> 'offer'
                            when 'object' then i -> 'offer' ->> 'id'
                          end) = o.oferta_id))
   and not exists (select 1 from calendario.guru_direitos d where d.oferta_id = o.oferta_id)
   and not exists (
         select 1
           from calendario.guru_pendencias p
          where p.situacao = 'aberta'
            and jsonb_typeof(p.sugestao -> 'ofertas') = 'array'
            and (p.sugestao -> 'ofertas') ? o.oferta_id);

-- ── As funções novas e a tabela de estado ──
drop function if exists calendario.guru_oferta_kirvano_remover(text);
drop function if exists calendario.guru_oferta_kirvano_adicionar(text, text, text, text, numeric);
drop function if exists calendario.guru_ofertas_sincronizar(jsonb, jsonb, text[]);
drop function if exists calendario.guru_ofertas_sinc_terminar(uuid, text, boolean, jsonb, text);
drop function if exists calendario.guru_ofertas_sinc_comecar(text);
drop function if exists calendario.guru_ofertas_segredo_confere(text);
drop table if exists calendario.guru_ofertas_sincronizacao;

-- ── O catálogo de antes (12 colunas) e as configuradas que não venderam ──
-- O primeiro ramo é a definição viva de 05/10/2026. O segundo segura as
-- ofertas com grupo ou vencimento e sem linha em guru_vendas (ver o
-- cabeçalho): o diálogo do grupo continua vendo todas as que têm o grupo.
drop function if exists calendario.guru_ofertas_do_catalogo();
create function calendario.guru_ofertas_do_catalogo()
returns table(
  oferta_id text, nome text, produto_id text, produto_nome text,
  vendas bigint, ultima_venda timestamptz, group_id uuid, vendas_pagas bigint,
  origem text, primeira_venda_paga timestamptz, ultima_venda_paga timestamptz, data_vencimento date)
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $function$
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
  ),
  tudo as (
    select d.oferta_id, d.nome, d.produto_id, d.produto_nome,
           d.vendas, d.ultima_venda, o.group_id, d.vendas_pagas,
           d.origem, d.primeira_venda_paga, d.ultima_venda_paga,
           o.data_vencimento
      from das_vendas d
      left join calendario.guru_ofertas o on o.oferta_id = d.oferta_id
    union all
    select o.oferta_id, nullif(btrim(o.nome), ''), o.produto_id, nullif(btrim(p.nome), ''),
           0::bigint, null::timestamptz, o.group_id, 0::bigint,
           case when o.oferta_id like 'kirvano:%' then 'kirvano' else 'guru' end,
           null::timestamptz, null::timestamptz, o.data_vencimento
      from calendario.guru_ofertas o
      left join calendario.guru_produtos p on p.produto_id = o.produto_id
     where calendario.has_role(auth.uid(), 'admin')
       and (o.group_id is not null or o.data_vencimento is not null)
       and not exists (select 1 from calendario.guru_vendas v where v.oferta_id = o.oferta_id)
  )
  select t.* from tudo t
   order by t.ultima_venda desc nulls last, t.nome;
$function$;

comment on function calendario.guru_ofertas_do_catalogo() is
  'Tela (admin). Ofertas que já venderam, da mais recente para a mais antiga, com plataforma, vendas pagas, primeira e última venda paga, grupo e vencimento. No fim, as que têm grupo ou vencimento e ainda não venderam (ROLLBACK de 20261005200000).';
revoke execute on function calendario.guru_ofertas_do_catalogo() from public, anon;
grant  execute on function calendario.guru_ofertas_do_catalogo() to authenticated, service_role;

-- As regras divididas saem depois do catálogo, que as usava.
drop function if exists calendario.guru_ofertas_com_venda();
drop function if exists calendario.guru_oferta_nova(timestamptz, timestamptz);
drop function if exists calendario.guru_oferta_recente(timestamptz, timestamptz);
drop function if exists calendario.guru_instante_da_api(text);

-- ── O diálogo do grupo de antes (definição viva de 05/10/2026) ──
-- Volta o defeito do nome nulo (23502 no Salvar do grupo com oferta sem
-- nome). Create or replace mantém os grants de hoje (authenticated e
-- service_role).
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
$function$;

-- ── As colunas novas ──
alter table calendario.guru_ofertas
  drop constraint if exists guru_ofertas_fonte_check,
  drop constraint if exists guru_ofertas_valor_check,
  drop constraint if exists guru_ofertas_checkout_url_check,
  drop column if exists checkout_url,
  drop column if exists valor,
  drop column if exists alterada_na_plataforma,
  drop column if exists criada_na_plataforma,
  drop column if exists ativa,
  drop column if exists fonte;

notify pgrst, 'reload schema';

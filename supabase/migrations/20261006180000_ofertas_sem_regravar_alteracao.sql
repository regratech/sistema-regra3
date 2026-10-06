-- Ofertas antes da venda: a busca no Guru para de regravar a data de alteração
-- das ofertas que já existem (06/10/2026).
--
-- POR QUÊ: o Guru devolve o updated_at da oferta como o próprio instante da
-- consulta. Nas três primeiras rodadas do agendador (14:39, 14:49 e 14:59 de
-- Brasília) as mesmas 300 ofertas vieram "alteradas" no minuto da rodada, e a
-- comparação "linha igual não é regravada" via diferença em toda rodada: 300
-- escritas a cada 10 minutos (umas 43 mil por dia) e ofertas_atualizadas
-- sempre 300 no resumo. Desde a migração 20261006170000 a data de alteração
-- não decide nada (nem o corte das antigas nem o selo Nova), então ela só é
-- gravada quando a oferta entra e fica fora da atualização e da comparação.
--
-- O QUE MUDA: só guru_ofertas_sincronizar, nas três linhas do on conflict
-- (o set e os dois lados do is distinct from). O resto é a definição da
-- migração 20261005200000, igual. Assinatura e grants não mudam (create or
-- replace mantém os grants; eles são repetidos abaixo por garantia).
--
-- Desfazer: ROLLBACK-20261006180000_ofertas_sem_regravar_alteracao.sql.
set local lock_timeout = '5s';

create or replace function calendario.guru_ofertas_sincronizar(
  p_produtos jsonb default '[]'::jsonb,
  p_ofertas jsonb default '[]'::jsonb,
  p_produtos_completos text[] default '{}'::text[])
returns jsonb
language plpgsql
volatile
security definer
set search_path = calendario, public
as $$
declare
  c_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v_produtos  jsonb := case when jsonb_typeof(p_produtos) = 'array' then p_produtos else '[]'::jsonb end;
  v_ofertas   jsonb := case when jsonb_typeof(p_ofertas)  = 'array' then p_ofertas  else '[]'::jsonb end;
  v_prod      jsonb;
  v_ofer      jsonb;
  v_ids       text[];
  v_completos text[];
  v_completa  boolean;
  v_casam     integer;
  v_produtos_novos     integer := 0;
  v_produtos_ignorados integer := 0;
  v_ofertas_ignoradas  integer := 0;
  v_inseridas   integer := 0;
  v_atualizadas integer := 0;
  v_qtd_novas   integer := 0;
  v_novas       jsonb := '[]'::jsonb;
  v_desativadas integer := 0;
begin
  -- Os produtos, limpos: um por id, o de nome preenchido na frente.
  with entrada as (
    select lower(btrim(x ->> 'produto_id')) as produto_id,
           left(coalesce(btrim(x ->> 'nome'), ''), 500) as nome
      from jsonb_array_elements(v_produtos) x
  )
  select coalesce((select jsonb_agg(jsonb_build_object('produto_id', d.produto_id, 'nome', d.nome))
                     from (select distinct on (e.produto_id) e.produto_id, e.nome
                             from entrada e
                            where e.produto_id ~ c_uuid
                            order by e.produto_id, (e.nome = '')) d), '[]'::jsonb),
         (select count(*) from entrada e where coalesce(e.produto_id, '') !~ c_uuid)
    into v_prod, v_produtos_ignorados;

  -- As ofertas, limpas: uma por id, oferta e produto do Guru.
  with entrada as (
    select lower(btrim(x ->> 'oferta_id'))  as oferta_id,
           lower(btrim(x ->> 'produto_id')) as produto_id,
           left(coalesce(btrim(x ->> 'nome'), ''), 500) as nome,
           case lower(coalesce(x ->> 'ativa', ''))
             when 'false' then false when '0' then false when 'f' then false
             else true
           end as ativa,
           calendario.guru_instante_da_api(x ->> 'criada_em') as criada,
           -- A guru-ofertas manda alterada_em; os outros dois nomes ficam
           -- aceitos para a função e o banco não precisarem andar juntos.
           calendario.guru_instante_da_api(coalesce(x ->> 'alterada_em', x ->> 'atualizada_em', x ->> 'updated_at')) as alterada,
           -- Até 9 dígitos inteiros: numeric(12,2) estoura com 10 depois do
           -- arredondamento, e um estouro derrubaria a gravação inteira.
           case when (x ->> 'valor') ~ '^[0-9]{1,9}(\.[0-9]+)?$'
                then round((x ->> 'valor')::numeric, 2) end as valor,
           case when (x ->> 'checkout_url') ~ '^https://' and length(x ->> 'checkout_url') <= 500
                then x ->> 'checkout_url' end as checkout_url
      from jsonb_array_elements(v_ofertas) x
  )
  select coalesce((select jsonb_agg(to_jsonb(d))
                     from (select distinct on (e.oferta_id) e.*
                             from entrada e
                            where e.oferta_id ~ c_uuid
                              and e.produto_id ~ c_uuid
                            order by e.oferta_id) d), '[]'::jsonb),
         (select count(*) from entrada e
           where not (coalesce(e.oferta_id, '') ~ c_uuid and coalesce(e.produto_id, '') ~ c_uuid))
    into v_ofer, v_ofertas_ignoradas;

  select coalesce(array_agg(e.oferta_id), '{}')
    into v_ids
    from jsonb_to_recordset(v_ofer) e(oferta_id text);

  select coalesce(array_agg(distinct lower(btrim(c))), '{}')
    into v_completos
    from unnest(coalesce(p_produtos_completos, '{}'::text[])) c
   where lower(btrim(c)) ~ c_uuid;

  v_completa := cardinality(v_completos) > 0;

  select count(*) into v_casam
    from calendario.guru_vendas v
   where v.oferta_id = any (v_ids);
  if v_completa and cardinality(v_ids) >= 20 and v_casam = 0 then
    raise exception 'Nenhuma oferta lida no Guru casou com as vendas: nada foi gravado.' using errcode = '22023';
  end if;

  with gravados as (
    insert into calendario.guru_produtos as p (produto_id, nome)
    select e.produto_id, e.nome
      from jsonb_to_recordset(v_prod) e(produto_id text, nome text)
    on conflict (produto_id) do update
       set nome = excluded.nome, atualizado_em = now()
     where excluded.nome <> '' and p.nome is distinct from excluded.nome
    returning (xmax = 0) as inserido
  )
  select count(*) filter (where inserido) into v_produtos_novos from gravados;

  insert into calendario.guru_produtos (produto_id, nome)
  select distinct e.produto_id, ''
    from jsonb_to_recordset(v_ofer) e(produto_id text)
  on conflict (produto_id) do nothing;

  with com_venda as materialized (
    select c.oferta_id from calendario.guru_ofertas_com_venda() c
  ), antes as materialized (
    -- A linha como estava ANTES desta gravação: todos os pedaços de um comando
    -- leem a mesma foto do banco. Serve para anunciar também a oferta que já
    -- existia e só agora ganha o selo Nova (relançada ou reativada no Guru).
    select o.oferta_id, o.ativa, o.criada_na_plataforma, o.alterada_na_plataforma
      from calendario.guru_ofertas o
     where o.oferta_id = any (v_ids)
  ), entrada as (
    select *
      from jsonb_to_recordset(v_ofer) e(oferta_id text, produto_id text, nome text, ativa boolean,
                                        criada timestamptz, alterada timestamptz,
                                        valor numeric, checkout_url text)
  ), gravadas as (
    insert into calendario.guru_ofertas as o
      (oferta_id, produto_id, nome, fonte, ativa, criada_na_plataforma, alterada_na_plataforma, valor, checkout_url)
    select e.oferta_id, e.produto_id, e.nome, 'api', e.ativa, e.criada, e.alterada, e.valor, e.checkout_url
      from entrada e
    on conflict (oferta_id) do update
       set nome                   = case when excluded.nome <> '' then excluded.nome else o.nome end,
           ativa                  = excluded.ativa,
           criada_na_plataforma   = coalesce(excluded.criada_na_plataforma, o.criada_na_plataforma),
           valor                  = excluded.valor,
           checkout_url           = coalesce(excluded.checkout_url, o.checkout_url)
     where (case when excluded.nome <> '' then excluded.nome else o.nome end,
            excluded.ativa,
            coalesce(excluded.criada_na_plataforma, o.criada_na_plataforma),
            excluded.valor,
            coalesce(excluded.checkout_url, o.checkout_url))
           is distinct from
           (o.nome, o.ativa, o.criada_na_plataforma, o.valor, o.checkout_url)
    returning o.oferta_id, o.produto_id, o.nome, o.ativa, o.criada_na_plataforma,
              o.alterada_na_plataforma, (xmax = 0) as inserida
  ), novas as (
    select g.*
      from gravadas g
     where g.ativa
       and calendario.guru_oferta_nova(g.criada_na_plataforma, g.alterada_na_plataforma)
       and not exists (select 1 from com_venda c where c.oferta_id = g.oferta_id)
       and (g.inserida
            or not exists (select 1 from antes a
                            where a.oferta_id = g.oferta_id
                              and a.ativa
                              and calendario.guru_oferta_nova(a.criada_na_plataforma, a.alterada_na_plataforma)))
  )
  select (select count(*) from gravadas where inserida),
         (select count(*) from gravadas where not inserida),
         (select count(*) from novas),
         coalesce((select jsonb_agg(jsonb_build_object(
                     'oferta_id', n.oferta_id,
                     'nome', n.nome,
                     'produto_nome', (select p.nome from calendario.guru_produtos p where p.produto_id = n.produto_id))
                     order by greatest(n.criada_na_plataforma, n.alterada_na_plataforma) desc nulls last)
                     from (select * from novas
                            order by greatest(criada_na_plataforma, alterada_na_plataforma) desc nulls last
                            limit 20) n), '[]'::jsonb)
    into v_inseridas, v_atualizadas, v_qtd_novas, v_novas;

  -- Só com leitura completa, só nos produtos que vieram com oferta nesta
  -- leitura e só com a prova de que os ids batem (v_casam): ver as regras no
  -- comentário de cima.
  if v_completa and v_casam > 0 then
    update calendario.guru_ofertas o
       set ativa = false
     where o.ativa
       and o.oferta_id ~ c_uuid
       and o.produto_id = any (v_completos)
       and o.produto_id in (select e.produto_id from jsonb_to_recordset(v_ofer) e(produto_id text))
       and not (o.oferta_id = any (v_ids));
    get diagnostics v_desativadas = row_count;
  end if;

  return jsonb_build_object(
    'produtos_novos',      v_produtos_novos,
    'ofertas_inseridas',   v_inseridas,
    'ofertas_atualizadas', v_atualizadas,
    'ofertas_novas',       v_qtd_novas,
    'novas',               v_novas,
    'ofertas_desativadas', v_desativadas,
    'ofertas_ignoradas',   v_ofertas_ignoradas,
    'produtos_ignorados',  v_produtos_ignorados,
    'leitura_completa',    v_completa);
end;
$$;

revoke all on function calendario.guru_ofertas_sincronizar(jsonb, jsonb, text[]) from public, anon, authenticated;
grant execute on function calendario.guru_ofertas_sincronizar(jsonb, jsonb, text[]) to service_role;

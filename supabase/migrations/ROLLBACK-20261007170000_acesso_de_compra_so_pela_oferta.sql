-- Desfaz 20261007170000_acesso_de_compra_so_pela_oferta.sql.
--
-- O QUE VOLTA
--   . Sai a trava: o gatilho trava_vinculo_de_compra, a função dele e
--     private.acesso_de_compra_no_grupo. O vínculo de compra (origem 'guru') e
--     a linha manual que carrega compra voltam a poder ser apagados, mudados ou
--     transformados em manual pela API, como antes.
--   . A base da compra (guru_direitos, guru_vendas, guru_eventos, guru_objeto e
--     guru_compradores) volta a aceitar escrita direta de authenticated, como
--     antes (insert, update, delete; anon não tinha e continua sem).
--   . guru_sincronizar_grupos volta a ser a de 20260916120000: na linha manual,
--     só as compras feitas depois da última mudança dela (updated_at) ampliam
--     o prazo e o encurtamento à mão fica. O corpo abaixo é o de 20260916120000,
--     sem mudança.
--   . Os direitos que a migração fez voltar a valer recebem de volta o status,
--     o motivo e o fim guardados em private.acesso_de_compra_antes_20261007
--     (hoje: os 2 da conta c5a0a39a, 'revogado' com o motivo da retirada à
--     mão). Só volta o direito que não está revogado agora: o que foi revogado
--     depois por reembolso fica com o motivo do reembolso.
--   . A conta é sincronizada de novo (já com a sincronização antiga). Sem
--     direito valendo no grupo, a sincronização tira o vínculo de compra que a
--     migração deu (Organização 2026) e o histórico grava "removido", como era
--     antes da migração. O vínculo manual dela não muda.
--   . A tabela do antes sai no fim, só quando todo direito guardado voltou
--     igual ao guardado; senão ela fica para comparar (aviso no fim) e sai à
--     mão depois. Nenhum outro dado é apagado por este arquivo.
--
-- ORDEM: rodar antes do ROLLBACK-20261006230000, se os dois forem rodar. Com
-- este arquivo e o site novo no ar, a tela só esconde os botões na linha de
-- compra e o banco volta a aceitar a mudança pela API.
set local lock_timeout = '5s';

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. SAI A TRAVA
-- ═══════════════════════════════════════════════════════════════════════════
drop trigger if exists trava_vinculo_de_compra on calendario.user_access_groups;
drop function if exists calendario.trava_vinculo_de_compra();
drop function if exists private.acesso_de_compra_no_grupo(uuid, uuid);

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. A BASE DA COMPRA VOLTA A ACEITAR ESCRITA DIRETA
-- ═══════════════════════════════════════════════════════════════════════════
-- Os mesmos grants de antes da migração (conferidos em 07/10/2026): insert,
-- update e delete para authenticated. anon não tinha.
grant insert, update, delete on calendario.guru_direitos    to authenticated;
grant insert, update, delete on calendario.guru_vendas      to authenticated;
grant insert, update, delete on calendario.guru_eventos     to authenticated;
grant insert, update, delete on calendario.guru_objeto      to authenticated;
grant insert, update, delete on calendario.guru_compradores to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. A SINCRONIZAÇÃO DE 20260916120000
-- ═══════════════════════════════════════════════════════════════════════════
-- Antes dos dados: a conta é sincronizada já com a regra antiga.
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
-- 4. OS DIREITOS VOLTAM AO GUARDADO
-- ═══════════════════════════════════════════════════════════════════════════
do $$
declare
  v_voltaram   integer := 0;
  v_user       uuid;
  v_contas     integer := 0;
  v_diferentes integer := 0;
begin
  if to_regclass('private.acesso_de_compra_antes_20261007') is null then
    raise notice 'rollback acesso_de_compra_so_pela_oferta: sem a tabela do antes (private.acesso_de_compra_antes_20261007), nada a devolver';
    return;
  end if;

  with voltam as (
    update calendario.guru_direitos d
       set status = b.status,
           motivo = b.motivo,
           fim = b.fim,
           atualizado_em = now()
      from private.acesso_de_compra_antes_20261007 b
     where b.direito_id = d.id
       and d.status is distinct from b.status
    returning 1
  )
  select count(*) into v_voltaram from voltam;

  -- Toda conta guardada, mudada ou não: a sincronização lê os direitos de agora.
  for v_user in
    select distinct b.user_id from private.acesso_de_compra_antes_20261007 b
  loop
    perform calendario.guru_sincronizar_grupos(v_user);
    v_contas := v_contas + 1;
  end loop;

  -- Confere com o guardado: status, motivo e fim de cada direito (o que sumiu
  -- também conta).
  select count(*)
    into v_diferentes
    from private.acesso_de_compra_antes_20261007 b
    left join calendario.guru_direitos d on d.id = b.direito_id
   where d.id is null
      or d.status is distinct from b.status
      or d.motivo is distinct from b.motivo
      or d.fim is distinct from b.fim;

  raise notice 'rollback acesso_de_compra_so_pela_oferta: % direitos voltaram ao guardado, % contas sincronizadas, % direitos diferentes do guardado',
    v_voltaram, v_contas, v_diferentes;

  -- A tabela do antes só sai quando tudo voltou igual. Com diferença, ela fica
  -- para comparar: confira e apague à mão depois
  -- (drop table private.acesso_de_compra_antes_20261007).
  if v_diferentes = 0 then
    drop table if exists private.acesso_de_compra_antes_20261007;
  else
    raise warning 'rollback acesso_de_compra_so_pela_oferta: % direitos diferentes do guardado. A tabela private.acesso_de_compra_antes_20261007 ficou para conferir; apague à mão depois.',
      v_diferentes;
  end if;
end;
$$;

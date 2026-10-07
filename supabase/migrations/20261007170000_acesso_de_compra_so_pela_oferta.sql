-- Acesso que veio de compra: só muda pelo grupo de acesso e pela validade da
-- oferta. Ninguém mexe nele à mão (pedido do dono, 07/10/2026).
--
-- O PEDIDO: "tira essa regra de retirado à mão e impossibilita isso, tem que
-- ser pelo grupo de acesso".
--
-- A DECISÃO DE 07/10/2026
--   . A retirada à mão de 05/10/2026 deixa de valer. Naquele dia um admin
--     apagou na tela o vínculo 'guru' da conta c5a0a39a no grupo Organização
--     2026 (d11300e6). A migração 20261006230000 (seção 8) fez a retirada
--     valer: os 2 direitos dela viraram 'revogado' com o motivo "Grupo retirado
--     à mão em 05/10/2026; a retirada vale (decisão do dono, 07/10/2026)". Aqui
--     esses 2 direitos voltam a 'ativo' (motivo nulo), o fim é recalculado pela
--     validade de hoje da oferta (a mesma conta de guru_recalcular_oferta) e a
--     conta é sincronizada: ela volta a ter Organização 2026 pela compra.
--   . Daqui em diante é impossível mexer à mão no acesso que veio de compra.
--     Quem chega pela API (authenticated, anon) não apaga, não muda o prazo,
--     não transforma em manual e não cria vínculo com origem 'guru' em
--     calendario.user_access_groups. O gatilho trava_vinculo_de_compra recusa
--     com o erro 42501 e nada muda. O acesso de compra só muda:
--       - pelo grupo e pela validade da oferta (Configurações, Grupos de acesso,
--         Ofertas e o diálogo do grupo), que recalculam e sincronizam;
--       - por reembolso: o guru-processador revoga o direito (status
--         'revogado', motivo = status do Guru) e sincroniza;
--       - pela sincronização (guru_sincronizar_grupos), que é security definer
--         e roda como o dono do banco (postgres).
--   . A compra que mora numa linha manual também fica travada. A chave da
--     tabela é a conta e o grupo: quem já tinha cortesia manual no grupo e
--     depois compra uma oferta desse grupo não ganha linha 'guru', a
--     sincronização amplia a linha manual. Enquanto essa compra vale, a linha
--     manual não sai pela API e o prazo dela não fica antes do fim da compra
--     (sem prazo, se a compra é sem prazo). A cortesia acima disso continua
--     livre: aumentar, deixar sem prazo, encurtar até o fim da compra.
--   . E a sincronização deixa de respeitar o encurtamento à mão (seção 3): a
--     linha manual nunca fica abaixo do que a compra dá. Até aqui só as compras
--     feitas depois da última mudança da linha manual (updated_at) contavam, e
--     o prazo que o admin encurtava depois da compra ficava (revisão de
--     15/09/2026). Isso também travava a validade da oferta: a linha manual
--     que a própria sincronização já tinha ampliado não acompanhava a oferta
--     quando o dono aumentava os dias.
--   . A base da compra fica só de leitura pela API (seção 2): sem escrita direta
--     em guru_direitos, guru_vendas, guru_eventos, guru_objeto e
--     guru_compradores. Sem isso o admin podia revogar ou encurtar o direito
--     pela API (ou mudar a data da venda, que é a data da compra no recálculo,
--     ou pôr na fila um evento de reembolso falso) e a sincronização, que passa
--     pela trava, apagava o vínculo de compra.
--   . Vínculo manual (cortesia do admin) continua livre fora disso:
--     acrescentar, mudar o prazo e tirar.
--   . A revogação por reembolso continua valendo. Esta migração não toca nela
--     nem na regra direito_revogado de guru_acessos_por_compras: só volta o
--     direito com o motivo exato da retirada à mão.
--
-- QUEM PASSA PELA TRAVA (conferido só com SELECT em 07/10/2026)
--   . A única função do banco que escreve em user_access_groups é
--     guru_sincronizar_grupos (security definer, dono postgres): current_user
--     lá dentro é postgres. Nenhuma função invoker escreve na tabela (nem
--     insert, update, delete, merge ou SQL dinâmico).
--   . Edge Functions com service_role (guru-processador, criar-usuario, que
--     cria o vínculo manual da conta nova) passam. Migrações, o painel do
--     Supabase e os jobs do cron rodam como postgres e passam.
--   . Apagar um grupo inteiro em Grupos de acesso continua apagando os
--     vínculos dele, inclusive os de compra: o cascade da chave estrangeira
--     roda como o dono da tabela (postgres) e a oferta fica sem grupo (on
--     delete set null). É mudança pelo grupo de acesso.
--   . A política de RLS não muda: só admin escreve (user_access_groups_admin)
--     e cada um lê o seu (user_access_groups_proprio). Para quem não é admin a
--     RLS já barrava; o gatilho barra o admin também, só no acesso de compra.
--     Para saber se a linha manual carrega compra, o gatilho pergunta a
--     private.acesso_de_compra_no_grupo (security definer): a resposta não
--     depende da RLS de guru_direitos.
--   . A base da compra: o site não escreve em nenhuma das 5 tabelas (só lê, e
--     pelas funções do banco). Quem escreve são o guru-processador, o
--     guru-importar, o guru-webhook e o kirvano-webhook (todos com
--     service_role) e as funções guru_liberar_por_compras,
--     guru_recalcular_oferta, guru_avancar_objeto, guru_destravar,
--     guru_pegar_lote, guru_reenfileirar_por_oferta, guru_gravar_cadastro,
--     guru_resumir_compradores e guru_unir_compradores_por_email, todas
--     security definer com dono postgres. A leitura (select) continua com a
--     mesma RLS (só admin). guru_ofertas fica como está: mudar a oferta é o
--     caminho certo.
--   . A ordem dos gatilhos não muda nada. Hoje a tabela tem
--     user_access_groups_touch (BEFORE UPDATE, grava updated_at) e
--     trg_registrar_acesso (AFTER, grava o histórico). Gatilhos BEFORE do
--     mesmo momento rodam pela ordem do nome: trava_vinculo_de_compra roda
--     antes do touch, só lê a linha e devolve sem mudar. Quando recusa, o
--     comando para ali: o touch não roda e o histórico não grava nada. No
--     DELETE ele devolve OLD (devolver nulo pularia a linha sem erro).
--
-- EFEITO HOJE (simulado só com SELECT em 07/10/2026)
--   . 2 direitos voltam a 'ativo', os 2 da conta c5a0a39a, os únicos do banco
--     com 'revogado' (nenhum reembolso revogado hoje):
--       76d33ae9  oferta "Mesas & Receitas" (kirvano:dac882c5...), compra em
--                 14/09/2026, fim de 01/11/2028 02:59:59.999 UTC a sem prazo;
--       cec201c1  oferta "Mesas teste" (kirvano:8adf42e9...), compra em
--                 17/09/2026, fim de 01/10/2030 02:59:59.999 UTC a sem prazo.
--     O fim antigo era o resto da data fixa (a 20261006230000 não recalcula
--     direito revogado). As 2 ofertas dão o grupo Organização 2026 e estão sem
--     dias, então o fim novo é sem prazo.
--   . 1 conta sincronizada. Ela ganha o vínculo 'guru' em Organização 2026,
--     sem prazo enquanto as ofertas não tiverem dias (quando o dono digitar os
--     dias, a tela recalcula pela data de cada compra), origem_id
--     kirvano:86D643LG. O histórico de acesso grava 1 "concedido". O vínculo
--     manual "Encomendas FDA" dela não muda.
--   . A sincronização nova não muda ninguém hoje. Há 8 vínculos (2 de compra e
--     6 manuais) e nenhum manual está num grupo que a pessoa também tem por
--     compra (a tela antiga transformava a linha de compra em manual ao mudar
--     o prazo; não ficou nenhuma assim). Simulado: os 2 pares de conta e grupo
--     com direito valendo dão o mesmo prazo nas duas regras (0 diferenças);
--     com a conta c5a0a39a de volta são 3 pares, também sem linha manual.
--   . A base da compra perde a escrita direta para authenticated (anon já não
--     tinha). Nenhum dado muda.
--
-- O QUE FICA COMO ESTAVA: a linha manual guarda um prazo só, a cortesia e a
-- compra juntas. O que a compra ampliou nela não encolhe quando a validade da
-- oferta diminui ou quando há reembolso (a cortesia não se separa da compra).
-- Era assim antes desta migração e hoje não há nenhuma linha assim.
--
-- ORDEM COM O SITE: esta migração antes do site novo.
--   . Sem ela, o site novo só esconde os botões na linha de compra; o banco
--     ainda aceitaria a mudança pela API.
--   . Com ela e o site velho no ar, apagar ou mudar o prazo de uma linha de
--     compra dá erro do banco (42501, com a mensagem do gatilho) e nada muda.
--     "Tirar todos os grupos" de quem tem linha de compra também dá erro e não
--     tira nada, nem o manual: o site velho apaga todas as linhas da pessoa num
--     comando só. O site novo apaga só as linhas manuais (origem = 'manual').
--   . Nos dois sites, a linha manual que carrega uma compra valendo não sai e
--     não encurta abaixo da compra: dá erro 42501 com a mensagem da compra no
--     grupo. "Tirar todos os grupos" de quem tem uma linha assim dá erro e não
--     tira nada (hoje ninguém tem). A linha manual comum segue funcionando nos
--     dois.
--
-- Desfazer: ROLLBACK-20261007170000_acesso_de_compra_so_pela_oferta.sql (antes
-- do ROLLBACK-20261006230000, se os dois forem rodar).
set local lock_timeout = '5s';

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. A TRAVA NO ACESSO DE COMPRA
-- ═══════════════════════════════════════════════════════════════════════════
-- Se a conta tem compra valendo no grupo e até quando. Os mesmos direitos que
-- guru_sincronizar_grupos usa (não revogados, pelo grupo da oferta): tem_compra
-- diz se há algum; fim é nulo quando algum é sem prazo, senão o maior fim (que
-- pode estar no passado). Security definer para não depender da RLS de
-- guru_direitos. Só responde ao admin logado ou a quem não chega pela API
-- (auth.uid() nulo): para os outros diz que não há compra.
create or replace function private.acesso_de_compra_no_grupo(
  p_user_id uuid,
  p_group_id uuid,
  out tem_compra boolean,
  out fim timestamptz
)
language sql
stable
security definer
set search_path to ''
as $$
  select count(*) > 0,
         case when bool_or(d.fim is null) then null else max(d.fim) end
    from calendario.guru_direitos d
    join calendario.guru_ofertas o on o.oferta_id = d.oferta_id
   where d.user_id = p_user_id
     and o.group_id = p_group_id
     and d.status in ('ativo', 'carencia', 'em_risco')
     and (auth.uid() is null
          or calendario.has_role(auth.uid(), 'admin'::calendario.app_role));
$$;

comment on function private.acesso_de_compra_no_grupo(uuid, uuid) is
  'Interna (20261007170000). Se a conta tem compra valendo no grupo (direito não revogado de oferta do grupo) e o fim dela (nulo = sem prazo). Usada pelo gatilho trava_vinculo_de_compra.';

-- O gatilho é invoker e roda como authenticated: precisa de EXECUTE, como
-- private.e_gestor_crm e private.autor_agora.
revoke execute on function private.acesso_de_compra_no_grupo(uuid, uuid) from public, anon;
grant execute on function private.acesso_de_compra_no_grupo(uuid, uuid) to authenticated;

-- Security invoker de propósito: precisa ver quem fez o comando (current_user).
-- Quem chega pela API é authenticated ou anon; dentro da sincronização
-- (security definer) é postgres; Edge Function é service_role.
create or replace function calendario.trava_vinculo_de_compra()
returns trigger
language plpgsql
security invoker
set search_path to ''
as $$
declare
  v_recusa     boolean := false;
  v_tem_compra boolean := false;
  v_fim_compra timestamptz;
begin
  if current_user in ('authenticated', 'anon') then
    -- Apagar ou mudar uma linha de compra, inclusive para virar manual.
    if tg_op in ('UPDATE', 'DELETE') then
      if old.origem = 'guru' then
        v_recusa := true;
      end if;
    end if;
    -- Criar uma linha de compra à mão, ou transformar uma manual em compra.
    if tg_op in ('INSERT', 'UPDATE') then
      if new.origem = 'guru' then
        v_recusa := true;
      end if;
    end if;
    if v_recusa then
      raise exception 'O acesso que veio de compra só muda pelo grupo de acesso e pela validade da oferta, em Configurações, Grupos de acesso, Ofertas.'
        using errcode = '42501';
    end if;

    -- Daqui para baixo a linha é manual. Ela também carrega a compra quando a
    -- conta tem compra valendo no grupo (sem prazo ou com fim no futuro): aí
    -- não sai, não troca de conta nem de grupo e o prazo não fica antes do fim
    -- da compra.
    if tg_op in ('UPDATE', 'DELETE') then
      select c.tem_compra, c.fim
        into v_tem_compra, v_fim_compra
        from private.acesso_de_compra_no_grupo(old.user_id, old.group_id) c;
      if coalesce(v_tem_compra, false)
         and (v_fim_compra is null or v_fim_compra > now()) then
        if tg_op = 'DELETE' then
          v_recusa := true;
        elsif new.user_id is distinct from old.user_id
           or new.group_id is distinct from old.group_id then
          v_recusa := true;
        elsif new.data_fim is not null
          and (v_fim_compra is null or new.data_fim < v_fim_compra) then
          v_recusa := true;
        end if;
      end if;
      if v_recusa then
        raise exception 'Esta pessoa também tem este grupo por compra: ele não sai à mão e o prazo não fica antes do fim da compra. O acesso de compra só muda pelo grupo de acesso e pela validade da oferta, em Configurações, Grupos de acesso, Ofertas.'
          using errcode = '42501';
      end if;
    end if;
  end if;

  -- A linha manual sem compra passa livre.
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

comment on function calendario.trava_vinculo_de_compra() is
  'Gatilho de user_access_groups (20261007170000). Quem chega pela API (authenticated, anon) não apaga, não muda e não cria vínculo com origem guru; a linha manual que carrega compra valendo no grupo não sai e não fica antes do fim da compra. O acesso que veio de compra só muda pelo grupo e pela validade da oferta, por reembolso ou pela sincronização. O resto da linha manual passa livre.';

-- A função de gatilho não precisa de EXECUTE para disparar (o Postgres só
-- confere ao criar o gatilho), como em acao_trava_do_admin.
revoke execute on function calendario.trava_vinculo_de_compra() from public;
revoke execute on function calendario.trava_vinculo_de_compra() from anon;
revoke execute on function calendario.trava_vinculo_de_compra() from authenticated;

drop trigger if exists trava_vinculo_de_compra on calendario.user_access_groups;
create trigger trava_vinculo_de_compra
  before insert or update or delete on calendario.user_access_groups
  for each row execute function calendario.trava_vinculo_de_compra();

comment on trigger trava_vinculo_de_compra on calendario.user_access_groups is
  'Acesso de compra (origem guru, ou a linha manual que carrega compra) não muda pela API. Decisão do dono de 07/10/2026 (20261007170000).';

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. A BASE DA COMPRA SÓ DE LEITURA PELA API
-- ═══════════════════════════════════════════════════════════════════════════
-- Sem escrita direta para quem chega pela API. A leitura fica (com a mesma
-- RLS, só admin). Quem escreve continua escrevendo: service_role (Edge
-- Functions) e as funções security definer (dono postgres). anon não tinha
-- grant; o revoke dele não muda nada e fica por garantia.
revoke insert, update, delete on calendario.guru_direitos    from authenticated, anon;
revoke insert, update, delete on calendario.guru_vendas      from authenticated, anon;
revoke insert, update, delete on calendario.guru_eventos     from authenticated, anon;
revoke insert, update, delete on calendario.guru_objeto      from authenticated, anon;
revoke insert, update, delete on calendario.guru_compradores from authenticated, anon;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. DO DIREITO AO VÍNCULO: A LINHA MANUAL NUNCA FICA ABAIXO DA COMPRA
-- ═══════════════════════════════════════════════════════════════════════════
-- Igual a 20260916120000 (encurta a linha de compra, guarda o vínculo vencido,
-- só o grupo da oferta), com uma mudança pela decisão do dono de 07/10/2026: a
-- linha manual no grupo de uma compra fica com o maior entre o prazo dela e o
-- fim da compra (sem prazo, se uma das duas é sem prazo), contando todas as
-- compras. Até aqui só as compras feitas depois da última mudança da linha
-- manual (updated_at) contavam.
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
  -- Com vínculo MANUAL no grupo, o `data_fim` já sai daqui pronto para ele: a
  -- linha manual guarda a cortesia e a compra juntas e nunca fica abaixo do que
  -- a compra dá. Sem prazo se a linha ou alguma compra é sem prazo, senão o
  -- maior entre o prazo da linha e o fim das compras (decisão do dono de
  -- 07/10/2026: o acesso de compra só muda pelo grupo e pela validade da
  -- oferta; o encurtamento à mão não vale mais).
  select coalesce(jsonb_agg(jsonb_build_object(
           'group_id', g,
           'data_fim', case when not tem_manual                 then df
                            when manual_vitalicio or df is null then null
                            else greatest(manual_fim, df) end,
           'origem_id', oid)), '[]'::jsonb)
    into v_alvo
    from (
      select o.group_id as g,
             case when bool_or(d.fim is null) then null else max(d.fim) end as df,
             min(d.origem_id) as oid,
             bool_or(u.user_id is not null)                         as tem_manual,
             bool_or(u.user_id is not null and u.data_fim is null)  as manual_vitalicio,
             max(u.data_fim)                                        as manual_fim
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
       -- já calculou para ela (nunca abaixo da compra).
       set data_fim   = excluded.data_fim,
           origem_id  = case when uag.origem = 'guru' then excluded.origem_id else uag.origem_id end,
           updated_at = now()
     -- Sem mudança, sem escrita: o gatilho de histórico gravaria "alterado" a
     -- cada sincronização de quem não mudou nada.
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
-- 4. O ANTES, PARA O ROLLBACK
-- ═══════════════════════════════════════════════════════════════════════════
-- Status, motivo e fim de cada direito que volta a valer. O ROLLBACK lê daqui e
-- apaga a tabela. Sem acesso para ninguém além do dono do banco. Rodar de novo
-- não troca o que foi guardado (on conflict do nothing).
create table if not exists private.acesso_de_compra_antes_20261007 (
  direito_id  uuid        primary key,
  user_id     uuid        not null,
  oferta_id   text,
  status      text        not null,
  motivo      text,
  fim         timestamptz,
  guardado_em timestamptz not null default now()
);

comment on table private.acesso_de_compra_antes_20261007 is
  'Antes de 20261007170000: status, motivo e fim dos direitos da retirada à mão que voltaram a valer. O ROLLBACK devolve e apaga.';

alter table private.acesso_de_compra_antes_20261007 enable row level security;
revoke all on private.acesso_de_compra_antes_20261007 from public, anon, authenticated, service_role;

insert into private.acesso_de_compra_antes_20261007 (direito_id, user_id, oferta_id, status, motivo, fim)
select d.id, d.user_id, d.oferta_id, d.status, d.motivo, d.fim
  from calendario.guru_direitos d
 where d.user_id = 'c5a0a39a-33d4-47c4-bca9-69a97726a5c0'
   and d.status = 'revogado'
   and d.motivo = 'Grupo retirado à mão em 05/10/2026; a retirada vale (decisão do dono, 07/10/2026)'
on conflict (direito_id) do nothing;

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. OS DADOS: A RETIRADA À MÃO DEIXA DE VALER
-- ═══════════════════════════════════════════════════════════════════════════
-- Só o direito revogado com o motivo exato da retirada à mão (e guardado
-- acima) volta: o revogado por reembolso tem como motivo o status do Guru e
-- fica como está. O fim é a conta de guru_recalcular_oferta: a validade de hoje
-- da oferta contada da compra deste direito (sem dias, sem prazo). Depois a
-- conta é sincronizada e ganha de volta o grupo da oferta pela compra.
do $$
declare
  v_direitos integer := 0;
  v_users    uuid[];
  v_user     uuid;
  v_contas   integer := 0;
  v_grupos   text;
begin
  with novos as (
    select d.id,
           calendario.guru_fim_da_compra(
             calendario.guru_compra_do_direito(d.origem_id, d.inicio), o.duracao_dias) as fim
      from calendario.guru_direitos d
      join private.acesso_de_compra_antes_20261007 b on b.direito_id = d.id
      left join calendario.guru_ofertas o on o.oferta_id = d.oferta_id
     where d.user_id = 'c5a0a39a-33d4-47c4-bca9-69a97726a5c0'
       and d.status = 'revogado'
       and d.motivo = 'Grupo retirado à mão em 05/10/2026; a retirada vale (decisão do dono, 07/10/2026)'
  ),
  voltaram as (
    update calendario.guru_direitos d
       set status = 'ativo',
           motivo = null,
           fim = n.fim,
           atualizado_em = now()
      from novos n
     where d.id = n.id
    returning d.user_id
  )
  select count(*), coalesce(array_agg(distinct v.user_id), '{}')
    into v_direitos, v_users
    from voltaram v;

  foreach v_user in array v_users loop
    perform calendario.guru_sincronizar_grupos(v_user);
    v_contas := v_contas + 1;

    select string_agg(g.name || ' ' || coalesce('até ' || to_char(u.data_fim at time zone 'America/Sao_Paulo', 'DD/MM/YYYY'), 'sem prazo'), ', ' order by g.name)
      into v_grupos
      from calendario.user_access_groups u
      join calendario.access_groups g on g.id = u.group_id
     where u.user_id = v_user
       and u.origem = 'guru';
    raise notice 'acesso_de_compra_so_pela_oferta: conta % com acesso de compra em %', v_user, coalesce(v_grupos, 'nenhum grupo');
  end loop;

  raise notice 'acesso_de_compra_so_pela_oferta: % direitos voltaram a valer, % contas sincronizadas', v_direitos, v_contas;
end;
$$;

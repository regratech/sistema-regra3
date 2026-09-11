-- ════════════════════════════════════════════════════════════════════════════
-- GRUPOS MÚLTIPLOS — produto = grupo de acesso, e os grupos SOMAM
-- ════════════════════════════════════════════════════════════════════════════
-- Até aqui era um usuário, um grupo (`user_access_groups` com PK em `user_id`).
-- Isso obrigava a escolher um vencedor quando alguém comprasse dois produtos, e
-- fazia a compra pequena rebaixar quem já tinha acesso grande. Decisão do dono
-- do produto em 03/09/2026: cada produto libera um grupo, e o acesso da pessoa
-- é a UNIÃO de tudo que ela comprou (mais o que o admin deu à mão).
--
-- Junto vem a data fim por vínculo, o histórico do aluno, e a saída de cena do
-- fallback que jogava quem não tem vínculo no grupo `is_default`.
-- Decisões completas em docs/GURU.md, seção "Mudança no modelo de acesso".
--
-- ORDEM OBRIGATÓRIA DENTRO DESTE ARQUIVO — não reordene:
--   1. colunas novas       (compatível com a chave antiga)
--   2. histórico + gatilho
--   3. funções novas       (corretas JÁ com a chave antiga)
--   4. troca da chave primária
--   5. guru_aplicar_grupo reescrita (o `on conflict (user_id)` dela morre no 4)
--
-- Se abortar no meio, ela aborta no estado inofensivo: funções novas com a
-- chave velha = tudo funciona exatamente como hoje, ninguém consegue ter dois
-- grupos. O contrário (chave nova, funções velhas) é que derrubaria o CRM — e é
-- por isso que as funções vêm antes.
--
-- E o mais importante: ESTA MIGRATION NÃO MUDA O ACESSO DE NINGUÉM. Com um
-- grupo por pessoa, a união de um conjunto é o próprio conjunto. O modelo novo
-- só passa a valer quando o admin atribuir o segundo grupo, o que exige a tela
-- nova. O passo arriscado e o passo que liga o comportamento ficam separados.
-- ════════════════════════════════════════════════════════════════════════════


-- ─────────────────────────────────────────────────────────── 0. Precondições
do $pre$
declare
  v_dup int;
begin
  -- Duas linhas para o mesmo par (usuário, grupo) impediriam a chave nova.
  -- Hoje é impossível (a PK é só user_id), mas a migration não pode depender
  -- de continuar rodando no banco em que foi escrita.
  select count(*) into v_dup from (
    select user_id, group_id from calendario.user_access_groups
     group by 1, 2 having count(*) > 1) d;
  if v_dup > 0 then
    raise exception 'ABORTADO: % par(es) (user_id, group_id) repetidos.', v_dup;
  end if;

  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'calendario' and p.proname = 'meu_dono_id') then
    raise exception 'ABORTADO: calendario.meu_dono_id() não existe — é ela que faz o membro herdar o acesso do dono.';
  end if;
end;
$pre$;


-- ────────────────────────────────────────────── 1. Colunas novas no vínculo
alter table calendario.user_access_groups
  add column if not exists data_inicio timestamptz not null default now(),
  add column if not exists data_fim    timestamptz,
  add column if not exists origem      text not null default 'manual'
       check (origem in ('manual','guru')),
  add column if not exists origem_id   text;

comment on column calendario.user_access_groups.data_fim is
  'O INSTANTE em que este vínculo deixa de valer. NULL = não expira. A tela grava o fim do dia escolhido no horário de São Paulo — "até 31/12" tem que valer o 31/12 inteiro, senão o acesso morre às 21h do dia 30.';

comment on column calendario.user_access_groups.origem is
  'manual = o admin deu; guru = veio de compra. O sincronizador do Guru só mexe nas linhas origem=guru — é isso que impede a compra de apagar o que o admin deu à mão, e o que aposenta a guru_base_manual.';

comment on column calendario.user_access_groups.data_inicio is
  'REGISTRO, não regra: a permissão NÃO filtra por data de início. Serve para o admin saber desde quando a pessoa tem aquele produto.';

comment on column calendario.user_access_groups.origem_id is
  'Quando origem=guru: a transação que gerou este vínculo (guru_direitos.origem_id).';

-- Os 24 vínculos de hoje foram todos dados à mão pelo admin.
update calendario.user_access_groups
   set origem = 'manual'
 where origem is distinct from 'manual';

-- (Sem índice novo: `user_id` já é a primeira coluna da chave primária nova, e
-- um índice parcial com `now()` no predicado nem seria aceito — o Postgres
-- exige predicado imutável.)


-- ──────────────────────────────────────────────── 2. Histórico do aluno
-- Só cresce, nada é sobrescrito. É o que responde "essa aluna já teve esse
-- acesso antes? até quando? quem tirou?" — requisito do dono do produto.
create table if not exists calendario.user_access_log (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null,
  group_id     uuid,
  grupo_slug   text,
  evento       text not null check (evento in ('concedido','alterado','removido','expirado')),
  origem       text,
  origem_id    text,
  data_inicio  timestamptz,
  data_fim     timestamptz,
  data_fim_ant timestamptz,
  feito_por    uuid,
  ocorrido_em  timestamptz not null default now()
);

create index if not exists idx_ual_user on calendario.user_access_log(user_id, ocorrido_em desc);

comment on table calendario.user_access_log is
  'Linha do tempo do acesso, append-only. Junto com guru_direitos (que guarda cada transação) é a ficha do aluno. Alimentada por gatilho: quem escreve em user_access_groups não precisa lembrar de registrar.';

-- Gatilho: registrar é obrigação do banco, não de quem chama. Caminho novo que
-- alguém escrever amanhã (Edge Function, tela, SQL na mão) entra no histórico
-- de graça.
create or replace function calendario.registrar_acesso()
returns trigger
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $fn$
declare
  v_slug text;
  v_quem uuid := auth.uid();   -- null quando é o service_role
begin
  if tg_op = 'DELETE' then
    select slug into v_slug from calendario.access_groups where id = old.group_id;
    insert into calendario.user_access_log
      (user_id, group_id, grupo_slug, evento, origem, origem_id, data_inicio, data_fim_ant, feito_por)
    values (old.user_id, old.group_id, v_slug, 'removido', old.origem, old.origem_id,
            old.data_inicio, old.data_fim, v_quem);
    return old;
  end if;

  select slug into v_slug from calendario.access_groups where id = new.group_id;

  if tg_op = 'INSERT' then
    insert into calendario.user_access_log
      (user_id, group_id, grupo_slug, evento, origem, origem_id, data_inicio, data_fim, feito_por)
    values (new.user_id, new.group_id, v_slug, 'concedido', new.origem, new.origem_id,
            new.data_inicio, new.data_fim, v_quem);
    return new;
  end if;

  -- UPDATE: só registra o que muda a validade. Toque em `updated_at` não é
  -- história, é ruído — e histórico cheio de ruído ninguém lê.
  if new.data_fim is distinct from old.data_fim
     or new.group_id is distinct from old.group_id
     or new.origem   is distinct from old.origem then
    insert into calendario.user_access_log
      (user_id, group_id, grupo_slug, evento, origem, origem_id, data_inicio, data_fim, data_fim_ant, feito_por)
    values (new.user_id, new.group_id, v_slug, 'alterado', new.origem, new.origem_id,
            new.data_inicio, new.data_fim, old.data_fim, v_quem);
  end if;
  return new;
end;
$fn$;

drop trigger if exists trg_registrar_acesso on calendario.user_access_groups;
create trigger trg_registrar_acesso
  after insert or update or delete on calendario.user_access_groups
  for each row execute function calendario.registrar_acesso();

-- Os 24 vínculos que já existem entram no histórico como o ponto de partida.
insert into calendario.user_access_log
  (user_id, group_id, grupo_slug, evento, origem, data_inicio, data_fim, ocorrido_em)
select uag.user_id, uag.group_id, ag.slug, 'concedido', 'manual',
       uag.data_inicio, uag.data_fim, uag.updated_at
  from calendario.user_access_groups uag
  join calendario.access_groups ag on ag.id = uag.group_id
 where not exists (select 1 from calendario.user_access_log l
                    where l.user_id = uag.user_id and l.group_id = uag.group_id);


-- ─────────────────────────────── 3. Funções novas (corretas com a chave antiga)

-- A FONTE ÚNICA DA VERDADE: a união das funcionalidades dos vínculos vigentes.
-- Membro de equipe resolve pelo dono, como sempre (meu_dono_id).
create or replace function calendario.minhas_funcionalidades()
returns text[]
language sql
stable                                    -- STABLE, nunca IMMUTABLE: usa now()
security definer
set search_path to 'calendario', 'public'
as $fn$
  select coalesce(
    (select array_agg(distinct f)
       from calendario.user_access_groups uag
       join calendario.access_groups ag on ag.id = uag.group_id
       cross join lateral unnest(ag.features) as f
      where uag.user_id = coalesce(calendario.meu_dono_id(), auth.uid())
        and (uag.data_fim is null or uag.data_fim > now())),
    array[]::text[]);
$fn$;

comment on function calendario.minhas_funcionalidades() is
  'A UNIÃO das funcionalidades de todos os grupos vigentes. Vínculo vencido não entra. Conjunto vazio = sem acesso: NÃO existe mais o fallback para o grupo is_default (ver docs/GURU.md).';

-- Mesma assinatura de antes: as 5 funções de empresa que gateiam CRM,
-- Operações e Financeiro continuam chamando isto sem uma linha alterada.
create or replace function calendario.tem_funcionalidade(p_key text)
returns boolean
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $fn$
  select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)
      or p_key = any (calendario.minhas_funcionalidades());
$fn$;

-- Continua devolvendo UM uuid, mas agora determinístico e sem rede: era ela que
-- caía no grupo is_default quando não achava vínculo, e é esse fallback que
-- sai. Marcada como depreciada — depois desta migration ninguém mais a chama.
create or replace function calendario.meu_grupo_id()
returns uuid
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $fn$
  select uag.group_id
    from calendario.user_access_groups uag
    join calendario.access_groups ag on ag.id = uag.group_id
   where uag.user_id = coalesce(calendario.meu_dono_id(), auth.uid())
     and (uag.data_fim is null or uag.data_fim > now())
   order by cardinality(ag.features) desc, ag.sort_order asc
   limit 1;
$fn$;

comment on function calendario.meu_grupo_id() is
  'DEPRECIADA: com vários grupos por usuário, "o grupo" não existe mais. Devolve o que abre mais, só para rótulo. Use minhas_funcionalidades(). Removida no passo de faxina.';

-- O que o front lê. Ganha `grupos[]` e `expira_em`; os campos singulares ficam
-- para o front antigo continuar funcionando durante o deploy.
create or replace function calendario.meu_acesso()
returns jsonb
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $fn$
  select case
    when auth.uid() is null then null
    when calendario.has_role(auth.uid(), 'admin'::calendario.app_role)
      then jsonb_build_object('admin', true, 'grupo', 'Administrador', 'slug', 'admin',
                              'funcionalidades', to_jsonb(array[]::text[]),
                              'grupos', '[]'::jsonb, 'expira_em', null)
    else (
      with vigentes as (
        select ag.id, ag.name, ag.slug, ag.features, ag.sort_order, uag.data_fim
          from calendario.user_access_groups uag
          join calendario.access_groups ag on ag.id = uag.group_id
         where uag.user_id = coalesce(calendario.meu_dono_id(), auth.uid())
           and (uag.data_fim is null or uag.data_fim > now())
      )
      select jsonb_build_object(
        'admin', false,
        'funcionalidades', to_jsonb(calendario.minhas_funcionalidades()),
        'grupos', coalesce((select jsonb_agg(jsonb_build_object(
                              'id', id, 'nome', name, 'slug', slug, 'expira_em', data_fim)
                              order by cardinality(features) desc, sort_order)
                             from vigentes), '[]'::jsonb),
        -- O vencimento mais próximo: é o que a tela usa para o aviso de 7 dias.
        'expira_em', (select min(data_fim) from vigentes where data_fim is not null),
        -- Rótulo, para o front antigo. O grupo que abre mais.
        'grupo_id', (select id   from vigentes order by cardinality(features) desc, sort_order limit 1),
        'grupo',    (select name from vigentes order by cardinality(features) desc, sort_order limit 1),
        'slug',     (select slug from vigentes order by cardinality(features) desc, sort_order limit 1)
      )
    )
  end;
$fn$;

-- Para a TELA DE LOGIN. Quem perdeu o acesso não entra no sistema: a mensagem
-- aparece na hora em que ele digita a senha, e a sessão é encerrada em seguida.
-- Esta função é o que o app chama nesse instante entre o login e o logout, para
-- saber o que escrever na tela — "venceu em 12/09" é uma resposta; "você não
-- tem acesso" é um chamado de suporte.
create or replace function calendario.meu_status_de_acesso()
returns jsonb
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $fn$
  with alvo as (select coalesce(calendario.meu_dono_id(), auth.uid()) as id),
  vigentes as (
    select 1 from calendario.user_access_groups uag, alvo a
     where uag.user_id = a.id and (uag.data_fim is null or uag.data_fim > now())
  ),
  vencidos as (
    select ag.name, ag.slug, uag.data_fim
      from calendario.user_access_groups uag
      join calendario.access_groups ag on ag.id = uag.group_id, alvo a
     where uag.user_id = a.id and uag.data_fim is not null and uag.data_fim <= now()
  )
  select case
    when auth.uid() is null then jsonb_build_object('tem_acesso', false, 'motivo', 'sem_sessao')
    when calendario.has_role(auth.uid(), 'admin'::calendario.app_role)
      then jsonb_build_object('tem_acesso', true, 'motivo', 'admin')
    when exists (select 1 from vigentes)
      then jsonb_build_object('tem_acesso', true, 'motivo', 'ok')
    when exists (select 1 from vencidos)
      then jsonb_build_object(
        -- `max`, não `limit 1` sobre a CTE: a ordenação de uma CTE não é
        -- garantida quando ela é reusada, e mostrar a data errada num recado de
        -- vencimento é pior do que não mostrar data nenhuma.
        'tem_acesso', false, 'motivo', 'vencido',
        'venceu_em', (select max(data_fim) from vencidos),
        'grupos', (select jsonb_agg(jsonb_build_object('nome', name, 'venceu_em', data_fim)
                                    order by data_fim desc) from vencidos))
    else jsonb_build_object('tem_acesso', false, 'motivo', 'sem_acesso')
  end;
$fn$;

comment on function calendario.meu_status_de_acesso() is
  'Chamada pela tela de login logo depois do signIn e ANTES do signOut, quando o acesso não vale mais. Distingue "venceu em tal data" de "nunca teve" — a primeira vira renovação, a segunda vira chamado.';

revoke execute on function calendario.minhas_funcionalidades()   from public, anon;
revoke execute on function calendario.meu_status_de_acesso()     from public, anon;
grant  execute on function calendario.minhas_funcionalidades()   to authenticated, service_role;
grant  execute on function calendario.meu_status_de_acesso()     to authenticated, service_role;
grant  execute on function calendario.registrar_acesso()         to service_role;


-- ──────────────────────────────────────────── 4. A troca da chave primária
-- Só agora, com as funções acima já corretas. Daqui para frente o banco aceita
-- vários grupos por pessoa; quem passa a usar isso é a tela, no próximo deploy.
alter table calendario.user_access_groups
  drop constraint if exists user_access_groups_pkey;

alter table calendario.user_access_groups
  add constraint user_access_groups_pkey primary key (user_id, group_id);


-- ───────────────────────────────────── 5. Prazo do acesso: a oferta é quem manda
-- Vem ANTES do sincronizador, que lê estas colunas.
alter table calendario.guru_ofertas
  add column if not exists duracao_dias integer check (duracao_dias is null or duracao_dias > 0);
alter table calendario.guru_produtos
  add column if not exists duracao_dias integer check (duracao_dias is null or duracao_dias > 0);
alter table calendario.guru_direitos
  add column if not exists oferta_id text;

comment on column calendario.guru_ofertas.duracao_dias is
  'Quantos dias de acesso esta OFERTA dá, contados da compra. NULL = cai no prazo do produto. É dado NOSSO, digitado na tela: o Guru manda status de venda, nunca configuração de produto.';
comment on column calendario.guru_produtos.duracao_dias is
  'A rede: vale quando a oferta não tem prazo próprio, ou quando a venda vem sem oferta. NULL nos dois = acesso vitalício.';

create index if not exists idx_guru_direitos_oferta on calendario.guru_direitos(oferta_id);


-- ────────────────────────── 6. O sincronizador do Guru (o `on conflict` mudou)
-- `guru_aplicar_grupo` escolhia UM vencedor por prioridade e fazia
-- `on conflict (user_id)` — que deixa de existir no passo 4. Ela vira uma
-- RECONCILIAÇÃO DE CONJUNTO: os grupos que vêm dos direitos vigentes passam a
-- ser exatamente as linhas origem='guru', sem nunca tocar nas linhas manuais.
create or replace function calendario.guru_sincronizar_grupos(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $fn$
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

  -- Membro de equipe não tem grupo próprio: o dele vem do dono. Gravar aqui não
  -- teria efeito nenhum e daria falsa sensação de acesso liberado.
  if exists (select 1 from calendario.members m where m.member_user_id = p_user_id) then
    return jsonb_build_object('erro', 'e_membro_de_equipe');
  end if;

  -- O que os direitos vigentes mandam liberar. A oferta manda no grupo e no
  -- prazo; o produto é a rede. Guardado em jsonb, não em tabela temporária:
  -- tabela temp dentro de função inflaria o catálogo a cada venda processada.
  select coalesce(jsonb_agg(jsonb_build_object(
           'group_id', g, 'data_fim', df, 'origem_id', oid)), '[]'::jsonb)
    into v_alvo
    from (
      select coalesce(o.group_id, p.group_id) as g,
             -- NULL vence: vitalício ganha de qualquer data. `max` sozinho
             -- ignora o NULL e devolveria a data, encurtando acesso sem prazo.
             case when bool_or(d.fim is null) then null else max(d.fim) end as df,
             min(d.origem_id) as oid
        from calendario.guru_direitos d
        join calendario.guru_produtos p on p.produto_id = d.produto_id
        left join calendario.guru_ofertas o on o.oferta_id = d.oferta_id
       where d.user_id = p_user_id
         and d.status in ('ativo','carencia','em_risco')
         and (d.fim is null or d.fim > now())   -- direito vencido não libera nada
         and p.ativo
         and coalesce(o.group_id, p.group_id) is not null
       group by coalesce(o.group_id, p.group_id)
    ) t;

  -- Tira o que não é mais devido — só entre as linhas do Guru.
  with removidas as (
    delete from calendario.user_access_groups uag
     where uag.user_id = p_user_id
       and uag.origem = 'guru'
       and not exists (
         select 1 from jsonb_to_recordset(v_alvo) as a(group_id uuid)
          where a.group_id = uag.group_id)
    returning 1)
  select count(*) into v_del from removidas;

  -- Põe o que falta e atualiza prazo. Se o admin já tinha dado o mesmo grupo à
  -- mão, a linha continua 'manual' e vale a data mais permissiva — a compra
  -- nunca encurta o que foi dado à mão.
  with postas as (
    insert into calendario.user_access_groups as uag
      (user_id, group_id, data_fim, origem, origem_id, updated_at)
    select p_user_id, a.group_id, a.data_fim, 'guru', a.origem_id, now()
      from jsonb_to_recordset(v_alvo)
        as a(group_id uuid, data_fim timestamptz, origem_id text)
    on conflict (user_id, group_id) do update
       set data_fim = case
             when uag.data_fim is null or excluded.data_fim is null then null
             else greatest(uag.data_fim, excluded.data_fim)
           end,
           origem_id = coalesce(uag.origem_id, excluded.origem_id),
           updated_at = now()
    returning 1)
  select count(*) into v_add from postas;

  return jsonb_build_object('grupos', jsonb_array_length(v_alvo),
                            'incluidos', v_add, 'removidos', v_del);
end;
$fn$;

revoke execute on function calendario.guru_sincronizar_grupos(uuid) from public, anon;
grant  execute on function calendario.guru_sincronizar_grupos(uuid) to authenticated, service_role;

-- A antiga não sobrevive à chave nova (`on conflict (user_id)`), e ninguém a
-- chama: só um comentário em src/lib/guru.ts. Sai agora para não ficar como
-- porta lateral quebrada.
drop function if exists calendario.guru_aplicar_grupo(uuid);


-- ──────────────────────────────────────────────────────────── 7. Conferência
do $pos$
declare
  v_pk         text;
  v_sem_acesso int;
begin
  select string_agg(a.attname, ',' order by k.ord) into v_pk
    from pg_constraint c
    join lateral unnest(c.conkey) with ordinality k(attnum, ord) on true
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
   where c.conrelid = 'calendario.user_access_groups'::regclass and c.contype = 'p';

  if v_pk is distinct from 'user_id,group_id' then
    raise exception 'ABORTADO: a chave primária ficou "%", esperado "user_id,group_id".', v_pk;
  end if;

  -- Rede final, e é a que importa: nenhum DONO pode ter saído desta migration
  -- sem vínculo vigente. É a mesma verificação que a migration anterior fez
  -- antes de virar o is_default — agora refeita DEPOIS de tirar o fallback, que
  -- era justamente a rede que segurava esse caso.
  select count(*) into v_sem_acesso
    from auth.users u
   where not exists (select 1 from calendario.members m where m.member_user_id = u.id)
     and not exists (select 1 from calendario.user_roles r
                      where r.user_id = u.id and r.role = 'admin')
     and not exists (select 1 from calendario.user_access_groups g
                      where g.user_id = u.id
                        and (g.data_fim is null or g.data_fim > now()));
  if v_sem_acesso > 0 then
    raise exception 'ABORTADO: % dono(s) ficaram sem vínculo vigente — sem o fallback do is_default, isso é perda de acesso.', v_sem_acesso;
  end if;
end;
$pos$;

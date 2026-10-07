-- Ordenação em todas as tabelas (pedido do dono, 06/10/2026).
--
-- "o que o adm faz serve para todos, mas só muda se o usuário ainda não mexeu
-- no dele." São dois mecanismos, porque as tabelas não são iguais:
--
--   A. Tabelas de ações (evento e operação). A ordem é GRAVADA: é a sequência
--      do checklist (sort_order), não um jeito de olhar. O admin publica a
--      ordem no calendário dele e nos modelos (pacote, evento sugerido, tipo
--      de operação) e ela desce para os eventos e operações que já existem.
--      Quando o buffet ordena uma etapa, aquela etapa daquele evento ganha uma
--      marca em calendario.ordem_propria e deixa de seguir o admin. "Mexeu" é
--      por etapa: o buffet que ordenou "Produção de fotos" do Dia das Mães
--      continua recebendo a ordem do admin em todas as outras etapas.
--
--   B. As demais tabelas (cadastros, CRM, financeiro, admin). A ordem é de
--      tela, viva: uma preferência {coluna, asc} por tabela em
--      calendario.ordem_tabelas. A linha com user_id nulo é o padrão do admin;
--      a do usuário vence a do admin; sem nenhuma, vale a ordem que a tela já
--      usava.
--
-- O clique no cabeçalho das ações continua sendo uma FOTO gravada (o caso de
-- 15/09/2026: linha pulando enquanto se digitava). As RPCs daqui só gravam
-- sort_order e category_order; a trava acao_trava_do_admin não olha essas duas
-- colunas, então o buffet ordena até as ações travadas do método.
--
-- No mesmo dia o dono abriu "Editar ações de eventos" (tipo Social), viu a
-- etapa Comercial com 45, 45, 50, 20 e perguntou "por que ainda não arrumou":
-- a ordem de entrega (mais dias antes do evento primeiro, o que vence antes)
-- é a regra, não um clique. As telas passam a manter a etapa em ordem de
-- entrega; a seção 7, no fim, põe uma vez nessa ordem os modelos e cada etapa
-- dos eventos e operações que já existem (pelos prazos dela, sem tirar a
-- etapa do lugar). A ordem de antes fica guardada para o ROLLBACK devolver.
set local lock_timeout = '5s';

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. A MARCA DE ORDEM PRÓPRIA (tabelas de ações)
-- ═══════════════════════════════════════════════════════════════════════════
-- Uma linha por evento+etapa ou operação+etapa que o buffet ordenou. Guarda a
-- última coluna do cabeçalho (para a seta sobreviver ao F5); nula quando a
-- ordem veio do arrastar ou do diálogo.
create table if not exists calendario.ordem_propria (
  id          uuid primary key default gen_random_uuid(),
  -- Dono do calendário (events.user_id ou operacoes.user_id), não quem
  -- clicou: o membro admin_equipe ordena o calendário do dono.
  user_id     uuid not null,
  event_id    uuid references calendario.events(id) on delete cascade,
  operacao_id uuid references calendario.operacoes(id) on delete cascade,
  bloco       text not null check (length(bloco) <= 200),
  coluna      text check (length(coluna) <= 80),
  direcao     text check (direcao in ('asc', 'desc')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint ordem_propria_um_alvo check ((event_id is null) <> (operacao_id is null))
);

comment on table calendario.ordem_propria is
  'Etapas que o buffet ordenou: a ordem publicada pelo admin (calendário dele e modelos) não desce para elas. Escrita só pelas RPCs ordenar_bloco_*, voltar_ordem_padrao_*.';

create unique index if not exists uq_ordem_propria_evento
  on calendario.ordem_propria (event_id, bloco) where event_id is not null;
create unique index if not exists uq_ordem_propria_operacao
  on calendario.ordem_propria (operacao_id, bloco) where operacao_id is not null;

alter table calendario.ordem_propria enable row level security;

-- Lê quem vê o calendário: o dono, a equipe dele e o admin. Ninguém escreve
-- pela tabela: a marca nasce e morre nas RPCs, que conferem a permissão.
drop policy if exists ordem_propria_leitura on calendario.ordem_propria;
create policy ordem_propria_leitura on calendario.ordem_propria
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or user_id = (select calendario.meu_dono_id())
    or (select calendario.has_role((select auth.uid()), 'admin'::calendario.app_role))
  );

revoke all on calendario.ordem_propria from public, anon, authenticated, service_role;
grant select on calendario.ordem_propria to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. A ORDEM DAS DEMAIS TABELAS
-- ═══════════════════════════════════════════════════════════════════════════
-- "asc" é palavra reservada do SQL: vai sempre entre aspas aqui. O PostgREST
-- já põe aspas sozinho, então o front lê como qualquer coluna.
create table if not exists calendario.ordem_tabelas (
  id         uuid primary key default gen_random_uuid(),
  -- Nulo = o padrão do admin, que vale para todos que não têm a própria.
  user_id    uuid references auth.users(id) on delete cascade,
  tabela     text not null check (length(tabela) between 1 and 80),
  coluna     text not null check (length(coluna) between 1 and 80),
  "asc"      boolean not null default true,
  updated_at timestamptz not null default now()
);

comment on table calendario.ordem_tabelas is
  'Ordem de tela por tabela: user_id nulo é o padrão do admin; a linha do usuário vence. Escrita só por salvar_ordem_tabela e limpar_ordem_tabela.';

create unique index if not exists uq_ordem_tabelas_padrao
  on calendario.ordem_tabelas (tabela) where user_id is null;
create unique index if not exists uq_ordem_tabelas_usuario
  on calendario.ordem_tabelas (user_id, tabela) where user_id is not null;

alter table calendario.ordem_tabelas enable row level security;

-- Cada um lê a sua e o padrão. A dos outros não interessa a ninguém.
drop policy if exists ordem_tabelas_leitura on calendario.ordem_tabelas;
create policy ordem_tabelas_leitura on calendario.ordem_tabelas
  for select
  to authenticated
  using (user_id = (select auth.uid()) or user_id is null);

revoke all on calendario.ordem_tabelas from public, anon, authenticated, service_role;
grant select on calendario.ordem_tabelas to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. AS CONTAS INTERNAS (schema private, só as RPCs chamam)
-- ═══════════════════════════════════════════════════════════════════════════

/**
 * Pode ordenar o calendário de `_dono`? O próprio dono, o membro admin_equipe
 * dele e o admin do Regra 3. Leitura e editor não: o RLS das ações também não
 * os deixaria regravar a etapa inteira.
 */
create or replace function private.ordem_pode_ordenar(_dono uuid)
returns boolean
language sql
stable
security definer
set search_path = calendario, public
as $fn$
  select coalesce(
    _dono = auth.uid()
    or (_dono = calendario.meu_dono_id() and calendario.meu_papel() = 'admin_equipe')
    or calendario.has_role(auth.uid(), 'admin'::calendario.app_role),
    false);
$fn$;

/**
 * A ordem do modelo de um evento: [{bloco, texto}] na sequência do checklist.
 *
 * 1º o evento do admin com o mesmo nome e data (é onde ele publica a ordem
 *    pelo cabeçalho; sem ações ele não é modelo de nada e a busca segue);
 * 2º as ações do evento sugerido de onde o evento nasceu;
 * 3º o pacote da categoria e subcategoria do evento.
 */
create or replace function private.ordem_modelo_do_evento(_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = calendario, public
as $fn$
declare
  _e      calendario.events%rowtype;
  _modelo uuid;
  _r      jsonb;
begin
  select * into _e from calendario.events where id = _event_id;
  if not found then
    return '[]'::jsonb;
  end if;

  select e.id into _modelo
    from calendario.events e
   where e.name = _e.name
     and e.event_date = _e.event_date
     and e.id <> _e.id
     and calendario.has_role(e.user_id, 'admin'::calendario.app_role)
     and exists (select 1 from calendario.actions a where a.event_id = e.id)
   order by e.created_at, e.id
   limit 1;
  if _modelo is not null then
    select coalesce(jsonb_agg(jsonb_build_object('bloco', a.category_key, 'texto', a.what_to_do)
                              order by a.category_order nulls last, a.sort_order nulls last, a.created_at, a.id),
                    '[]'::jsonb)
      into _r
      from calendario.actions a
     where a.event_id = _modelo;
    return _r;
  end if;

  if _e.suggested_event_id is not null then
    select coalesce(jsonb_agg(jsonb_build_object('bloco', s.category_key, 'texto', s.what_to_do)
                              order by s.sort_order, s.created_at, s.id),
                    '[]'::jsonb)
      into _r
      from calendario.suggested_event_actions s
     where s.suggested_event_id = _e.suggested_event_id;
    if jsonb_array_length(_r) > 0 then
      return _r;
    end if;
  end if;

  if _e.event_category is not null and _e.event_subcategory is not null then
    select coalesce(jsonb_agg(jsonb_build_object('bloco', t.category_key, 'texto', t.what_to_do)
                              order by t.sort_order, t.created_at, t.id),
                    '[]'::jsonb)
      into _r
      from calendario.action_templates t
     where t.event_category = _e.event_category
       and t.event_subcategory = _e.event_subcategory;
    return _r;
  end if;

  return '[]'::jsonb;
end;
$fn$;

/**
 * A ordem do modelo de uma operação: o pacote, quando o tipo aponta para um
 * (as degustações); senão as ações padrão do tipo.
 */
create or replace function private.ordem_modelo_da_operacao(_operacao_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = calendario, public
as $fn$
declare
  _tipo       text;
  _categoria  text;
  _sub        text;
  _r          jsonb;
begin
  select o.tipo_key, t.pacote_categoria, t.pacote_subcategoria
    into _tipo, _categoria, _sub
    from calendario.operacoes o
    left join calendario.operacao_tipos t on t.key = o.tipo_key
   where o.id = _operacao_id;
  if _tipo is null then
    return '[]'::jsonb;
  end if;

  if _categoria is not null and _sub is not null then
    select coalesce(jsonb_agg(jsonb_build_object('bloco', t.category_key, 'texto', t.what_to_do)
                              order by t.sort_order, t.created_at, t.id),
                    '[]'::jsonb)
      into _r
      from calendario.action_templates t
     where t.event_category = _categoria
       and t.event_subcategory = _sub;
  else
    select coalesce(jsonb_agg(jsonb_build_object('bloco', t.bloco, 'texto', t.what_to_do)
                              order by t.sort_order, t.created_at, t.id),
                    '[]'::jsonb)
      into _r
      from calendario.operacao_templates t
     where t.tipo_key = _tipo;
  end if;
  return _r;
end;
$fn$;

/**
 * Encaixe por vagas: põe as ações do método de UMA etapa na ordem de `_textos`
 * sem tirar do lugar o que o buffet criou.
 *
 * As ações casadas (do método, com o texto no modelo) trocam de lugar só entre
 * si: a 1ª vaga ocupada por uma casada recebe a que vem primeiro no modelo, e
 * assim por diante. "Fazer faxina", que o buffet encaixou entre duas ações do
 * método, e a ação cujo texto ele editou continuam na mesma vaga. Depois a
 * etapa inteira é renumerada 10, 20, 30, gravando só o que mudou.
 *
 * Texto repetido (as 4 "Mostre item [coloque o nome do item aqui]..." da
 * sugestão de Natal): a 1ª cópia do evento vai para a vaga da 1ª cópia do
 * modelo, a 2ª para a da 2ª, e assim por diante. Com a 1ª ocorrência para
 * todas, as cópias que o admin separou ficariam grudadas. Cópia a mais no
 * evento vai logo depois da última cópia do modelo.
 *
 * Não olha a marca de ordem própria: quem chama decide se a etapa recebe.
 */
create or replace function private.ordem_encaixar_bloco_evento(_event_id uuid, _bloco text, _textos text[])
returns void
language plpgsql
security definer
set search_path = calendario, public
as $fn$
begin
  with modelo as (
    select t.texto, t.pos,
           row_number() over (partition by t.texto order by t.pos) as k
      from unnest(_textos) with ordinality as t(texto, pos)
  ), atual as (
    select a.id, a.what_to_do,
           row_number() over (order by a.sort_order nulls last, a.created_at, a.id) as vaga,
           coalesce(coalesce(a.is_user_created, false) = false and a.what_to_do = any (_textos), false) as casada
      from calendario.actions a
     where a.event_id = _event_id
       and a.category_key = _bloco
  ), casaveis as (
    select id, vaga, what_to_do,
           row_number() over (partition by what_to_do order by vaga) as k
      from atual
     where casada
  ), vagas as (
    select vaga, row_number() over (order by vaga) as n
      from casaveis
  ), casadas as (
    select c.id,
           row_number() over (
             order by coalesce(m.pos, (select max(m2.pos) from modelo m2 where m2.texto = c.what_to_do)), c.vaga
           ) as n
      from casaveis c
      left join modelo m on m.texto = c.what_to_do and m.k = c.k
  ), final as (
    select c.id, v.vaga
      from casadas c
      join vagas v on v.n = c.n
    union all
    select id, vaga
      from atual
     where not casada
  )
  update calendario.actions a
     set sort_order = (f.vaga * 10)::integer, updated_at = now()
    from final f
   where a.id = f.id
     and a.sort_order is distinct from (f.vaga * 10)::integer;
end;
$fn$;

/**
 * Aplica a ordem de um modelo a um evento.
 *
 * Com `_mexer_blocos`, as etapas ficam na ordem em que aparecem no modelo; as
 * que o modelo não tem vão para o fim, na ordem em que já estavam. A posição
 * da etapa é do método, por isso vale mesmo na etapa marcada. Dentro de cada
 * etapa SEM marca, encaixe por vagas com os textos do modelo naquela etapa.
 */
create or replace function private.ordem_aplicar_modelo_evento(_event_id uuid, _modelo jsonb, _mexer_blocos boolean)
returns void
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _bloco  text;
  _textos text[];
begin
  if _modelo is null or jsonb_typeof(_modelo) <> 'array' then
    return;
  end if;

  if coalesce(_mexer_blocos, false) then
    with do_modelo as (
      select x.m->>'bloco' as bloco, min(x.ord) as primeira
        from jsonb_array_elements(_modelo) with ordinality as x(m, ord)
       group by x.m->>'bloco'
    ), do_evento as (
      select a.category_key as bloco, min(a.category_order) as ordem, min(a.created_at) as nasceu
        from calendario.actions a
       where a.event_id = _event_id
       group by a.category_key
    ), alvo as (
      select d.bloco,
             row_number() over (order by m.primeira nulls last, d.ordem nulls last, d.nasceu, d.bloco) as pos
        from do_evento d
        left join do_modelo m on m.bloco = d.bloco
    )
    update calendario.actions a
       set category_order = alvo.pos::integer, updated_at = now()
      from alvo
     where a.event_id = _event_id
       and a.category_key = alvo.bloco
       and a.category_order is distinct from alvo.pos::integer;
  end if;

  for _bloco in
    select distinct a.category_key
      from calendario.actions a
     where a.event_id = _event_id
       and not exists (select 1 from calendario.ordem_propria p
                        where p.event_id = _event_id and p.bloco = a.category_key)
  loop
    select array_agg(x.m->>'texto' order by x.ord) into _textos
      from jsonb_array_elements(_modelo) with ordinality as x(m, ord)
     where x.m->>'bloco' = _bloco;
    if coalesce(cardinality(_textos), 0) > 0 then
      perform private.ordem_encaixar_bloco_evento(_event_id, _bloco, _textos);
    end if;
  end loop;
end;
$fn$;

/**
 * Aplica a ordem de um modelo a uma operação. Na operação a posição da etapa
 * mora no próprio sort_order (a etapa fica onde está a menor posição dela),
 * então a conta é da sequência inteira: etapas na ordem do modelo (as que ele
 * não tem depois, na ordem atual); dentro da etapa marcada, a ordem atual;
 * dentro da etapa sem marca, encaixe por vagas. Renumera tudo 10, 20, 30.
 * Texto repetido na etapa: k-ésima cópia com a k-ésima do modelo, como no
 * encaixe do evento.
 */
create or replace function private.ordem_aplicar_modelo_operacao(_operacao_id uuid, _modelo jsonb)
returns void
language plpgsql
security definer
set search_path = calendario, public
as $fn$
begin
  if _modelo is null or jsonb_typeof(_modelo) <> 'array' then
    return;
  end if;

  with modelo as (
    select x.m->>'bloco' as bloco, x.m->>'texto' as texto, x.ord,
           row_number() over (partition by x.m->>'bloco', x.m->>'texto' order by x.ord) as k
      from jsonb_array_elements(_modelo) with ordinality as x(m, ord)
  ), atual as (
    select oa.id, oa.bloco, oa.what_to_do, oa.sort_order, oa.created_at,
           coalesce(oa.is_user_created, false) as da_casa,
           row_number() over (partition by oa.bloco order by oa.sort_order, oa.created_at, oa.id) as vaga,
           exists (select 1 from calendario.ordem_propria p
                    where p.operacao_id = _operacao_id and p.bloco = oa.bloco) as marcada
      from calendario.operacao_acoes oa
     where oa.operacao_id = _operacao_id
  ), ordem_das_etapas as (
    select b.bloco,
           row_number() over (order by m.primeira nulls last, b.menor, b.nasceu, b.bloco) as pos
      from (select bloco, min(sort_order) as menor, min(created_at) as nasceu
              from atual group by bloco) b
      left join (select bloco, min(ord) as primeira from modelo group by bloco) m on m.bloco = b.bloco
  ), casavel as (
    select a.id, a.bloco, a.vaga, a.what_to_do,
           (not a.marcada and not a.da_casa
             and exists (select 1 from modelo m where m.bloco = a.bloco and m.texto = a.what_to_do)) as casada
      from atual a
  ), casaveis as (
    select id, bloco, vaga, what_to_do,
           row_number() over (partition by bloco, what_to_do order by vaga) as k
      from casavel
     where casada
  ), vagas as (
    select bloco, vaga, row_number() over (partition by bloco order by vaga) as n
      from casaveis
  ), casadas as (
    select c.id, c.bloco,
           row_number() over (
             partition by c.bloco
             order by coalesce(m.ord, (select max(m2.ord) from modelo m2
                                        where m2.bloco = c.bloco and m2.texto = c.what_to_do)), c.vaga
           ) as n
      from casaveis c
      left join modelo m on m.bloco = c.bloco and m.texto = c.what_to_do and m.k = c.k
  ), dentro as (
    select c.id, c.bloco, v.vaga
      from casadas c
      join vagas v on v.bloco = c.bloco and v.n = c.n
    union all
    select id, bloco, vaga
      from casavel
     where not casada
  ), final as (
    select d.id, row_number() over (order by e.pos, d.vaga) * 10 as pos
      from dentro d
      join ordem_das_etapas e on e.bloco = d.bloco
  )
  update calendario.operacao_acoes oa
     set sort_order = f.pos::integer, updated_at = now()
    from final f
   where oa.id = f.id
     and oa.sort_order is distinct from f.pos::integer;
end;
$fn$;

/**
 * Ordem de entrega numa etapa de um evento, pelos prazos DO PRÓPRIO evento
 * (o ajuste único da seção 7). Mais dias antes do evento primeiro, sem prazo
 * no fim, empate pela ordem atual do evento. Sem dias, o prazo sai da data de
 * entrega, a mesma conta da tela do evento.
 *
 * Por que não pela sequência do modelo: o modelo está em ordem pelos dias DO
 * MODELO. Na sugestão de Natal, "Produção de fotos" tem três ações empatadas
 * em 78 dias; no evento do buffet as mesmas ações estão com 40, 37 e 36. Pela
 * sequência do modelo a etapa, que estava em ordem, sairia 36, 37, 40.
 *
 * As vagas das ações do método trocam de lugar só entre si; a ação criada
 * pelo buffet fica na vaga dela (como no encaixe por vagas). A ação cujo texto
 * o buffet editou é do método e entra na conta pelo prazo. Não mexe na posição
 * da etapa (category_order) e não olha a marca: quem chama decide. Renumera a
 * etapa 10, 20, 30, gravando só o que mudou.
 */
create or replace function private.ordem_entrega_bloco_evento(_event_id uuid, _bloco text)
returns void
language plpgsql
security definer
set search_path = calendario, public
as $fn$
begin
  with atual as (
    select a.id,
           coalesce(a.days_to_delivery, e.event_date - a.delivery_date) as dias,
           coalesce(a.is_user_created, false) as da_casa,
           row_number() over (order by a.sort_order nulls last, a.created_at, a.id) as vaga
      from calendario.actions a
      join calendario.events e on e.id = a.event_id
     where a.event_id = _event_id
       and a.category_key = _bloco
  ), vagas as (
    select vaga, row_number() over (order by vaga) as n
      from atual
     where not da_casa
  ), metodo as (
    select id, row_number() over (order by dias desc nulls last, vaga) as n
      from atual
     where not da_casa
  ), final as (
    select m.id, v.vaga
      from metodo m
      join vagas v on v.n = m.n
    union all
    select id, vaga
      from atual
     where da_casa
  )
  update calendario.actions a
     set sort_order = (f.vaga * 10)::integer, updated_at = now()
    from final f
   where a.id = f.id
     and a.sort_order is distinct from (f.vaga * 10)::integer;
end;
$fn$;

/**
 * Ordem de entrega numa operação, pelos prazos DA PRÓPRIA operação (o ajuste
 * único da seção 7, pelo mesmo motivo do evento). As etapas ficam onde estão:
 * a posição da etapa é a da primeira ação dela, como a tela agrupa. Dentro da
 * etapa sem marca, as ações do método trocam de lugar só entre si (mais dias
 * primeiro, sem prazo no fim, empate pela ordem atual) e a ação criada pelo
 * buffet fica na vaga dela; a etapa marcada fica como está. Na operação a
 * posição da etapa mora no próprio sort_order, então a conta é da operação
 * inteira, renumerada 10, 20, 30 só onde muda: o buraco entre os números deixa
 * a ação nova entrar pelo prazo sem regravar a etapa.
 */
create or replace function private.ordem_entrega_operacao(_operacao_id uuid)
returns void
language plpgsql
security definer
set search_path = calendario, public
as $fn$
begin
  with atual as (
    select oa.id, oa.bloco, oa.days_to_delivery as dias,
           coalesce(oa.is_user_created, false) as da_casa,
           row_number() over (order by oa.sort_order, oa.created_at, oa.id) as geral,
           row_number() over (partition by oa.bloco order by oa.sort_order, oa.created_at, oa.id) as vaga,
           exists (select 1 from calendario.ordem_propria p
                    where p.operacao_id = _operacao_id and p.bloco = oa.bloco) as marcada
      from calendario.operacao_acoes oa
     where oa.operacao_id = _operacao_id
  ), ordem_das_etapas as (
    select bloco, row_number() over (order by min(geral)) as pos
      from atual
     group by bloco
  ), vagas as (
    select bloco, vaga, row_number() over (partition by bloco order by vaga) as n
      from atual
     where not da_casa and not marcada
  ), metodo as (
    select id, bloco, row_number() over (partition by bloco order by dias desc nulls last, vaga) as n
      from atual
     where not da_casa and not marcada
  ), dentro as (
    select m.id, m.bloco, v.vaga
      from metodo m
      join vagas v on v.bloco = m.bloco and v.n = m.n
    union all
    select id, bloco, vaga
      from atual
     where da_casa or marcada
  ), final as (
    select d.id, row_number() over (order by e.pos, d.vaga) * 10 as pos
      from dentro d
      join ordem_das_etapas e on e.bloco = d.bloco
  )
  update calendario.operacao_acoes oa
     set sort_order = f.pos::integer, updated_at = now()
    from final f
   where oa.id = f.id
     and oa.sort_order is distinct from f.pos::integer;
end;
$fn$;

revoke execute on function private.ordem_pode_ordenar(uuid)                                from public, anon, authenticated;
revoke execute on function private.ordem_modelo_do_evento(uuid)                            from public, anon, authenticated;
revoke execute on function private.ordem_modelo_da_operacao(uuid)                          from public, anon, authenticated;
revoke execute on function private.ordem_encaixar_bloco_evento(uuid, text, text[])         from public, anon, authenticated;
revoke execute on function private.ordem_aplicar_modelo_evento(uuid, jsonb, boolean)       from public, anon, authenticated;
revoke execute on function private.ordem_aplicar_modelo_operacao(uuid, jsonb)              from public, anon, authenticated;
revoke execute on function private.ordem_entrega_bloco_evento(uuid, text)                  from public, anon, authenticated;
revoke execute on function private.ordem_entrega_operacao(uuid)                            from public, anon, authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. AS RPCS DAS TABELAS DE AÇÕES
-- ═══════════════════════════════════════════════════════════════════════════

/**
 * Ordena UMA etapa de um evento (cabeçalho, arrastar ou diálogo).
 *
 * `_ids` é a etapa na ordem nova; as ações que não vieram (as ocultas, por
 * exemplo) vão para o fim, na ordem em que estavam. `_coluna` e `_direcao`
 * vêm só do cabeçalho.
 *
 * O admin no PRÓPRIO calendário está publicando: não há marca, e a ordem desce
 * para o mesmo evento (nome e data) de todo buffet que não ordenou esta etapa.
 * Qualquer outro caso (o buffet, a equipe dele, o admin atendendo um buffet)
 * marca a etapa, e o admin deixa de mandar nela.
 */
create or replace function calendario.ordenar_bloco_evento(
  _event_id uuid, _bloco text, _ids uuid[], _coluna text default null, _direcao text default null
)
returns void
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _e      calendario.events%rowtype;
  _textos text[];
  _alvo   uuid;
begin
  if _bloco is null or length(_bloco) > 200 or length(_coluna) > 80
     or coalesce(cardinality(_ids), 0) > 500 then
    raise exception 'Input too long' using errcode = 'invalid_parameter_value';
  end if;
  if _direcao is not null and _direcao not in ('asc', 'desc') then
    raise exception 'Direção inválida' using errcode = 'invalid_parameter_value';
  end if;
  -- Seta sem coluna não desenha nada; coluna sem seta é crescente.
  _direcao := case when _coluna is null then null else coalesce(_direcao, 'asc') end;

  select * into _e from calendario.events where id = _event_id;
  if not found then
    raise exception 'Evento não encontrado' using errcode = 'no_data_found';
  end if;
  if not private.ordem_pode_ordenar(_e.user_id) then
    raise exception 'Sem permissão para ordenar este calendário' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from calendario.actions a where a.event_id = _event_id and a.category_key = _bloco) then
    raise exception 'Etapa não encontrada neste evento' using errcode = 'no_data_found';
  end if;
  if exists (
    select 1 from unnest(_ids) as u(id)
     where not exists (select 1 from calendario.actions a
                        where a.id = u.id and a.event_id = _event_id and a.category_key = _bloco)) then
    raise exception 'Uma das ações não é desta etapa' using errcode = 'invalid_parameter_value';
  end if;

  with pedida as (
    select u.id, min(u.ord) as pos
      from unnest(_ids) with ordinality as u(id, ord)
     group by u.id
  ), atual as (
    select a.id, p.pos as pedida,
           row_number() over (order by a.sort_order nulls last, a.created_at, a.id) as vaga
      from calendario.actions a
      left join pedida p on p.id = a.id
     where a.event_id = _event_id
       and a.category_key = _bloco
  ), final as (
    select id, row_number() over (order by (pedida is null), pedida, vaga) * 10 as pos
      from atual
  )
  update calendario.actions a
     set sort_order = f.pos::integer, updated_at = now()
    from final f
   where a.id = f.id
     and a.sort_order is distinct from f.pos::integer;

  if calendario.has_role(auth.uid(), 'admin'::calendario.app_role) and _e.user_id = auth.uid() then
    select array_agg(a.what_to_do order by a.sort_order nulls last, a.created_at, a.id) into _textos
      from calendario.actions a
     where a.event_id = _event_id
       and a.category_key = _bloco;
    for _alvo in
      select e.id
        from calendario.events e
       where e.name = _e.name
         and e.event_date = _e.event_date
         and e.id <> _e.id
         and not exists (select 1 from calendario.ordem_propria p
                          where p.event_id = e.id and p.bloco = _bloco)
    loop
      perform private.ordem_encaixar_bloco_evento(_alvo, _bloco, _textos);
    end loop;
  else
    insert into calendario.ordem_propria (user_id, event_id, bloco, coluna, direcao)
    values (_e.user_id, _event_id, _bloco, _coluna, _direcao)
    on conflict (event_id, bloco) where event_id is not null
    do update set coluna = excluded.coluna, direcao = excluded.direcao, updated_at = now();
  end if;
end;
$fn$;

/**
 * Ordena UMA etapa de uma operação. A posição da etapa mora no sort_order das
 * ações dela, então a etapa reaproveita os próprios números (em ordem
 * crescente) na sequência nova: ela fica onde estava. Número repetido na
 * etapa não daria ordem nenhuma; nesse caso ela é numerada de um em um a
 * partir da menor posição. A operação não tem ordem publicada dentro dela, por
 * isso toda ordenação marca a etapa.
 */
create or replace function calendario.ordenar_bloco_operacao(
  _operacao_id uuid, _bloco text, _ids uuid[], _coluna text default null, _direcao text default null
)
returns void
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _o        calendario.operacoes%rowtype;
  _repetido boolean;
  _menor    integer;
begin
  if _bloco is null or length(_bloco) > 200 or length(_coluna) > 80
     or coalesce(cardinality(_ids), 0) > 500 then
    raise exception 'Input too long' using errcode = 'invalid_parameter_value';
  end if;
  if _direcao is not null and _direcao not in ('asc', 'desc') then
    raise exception 'Direção inválida' using errcode = 'invalid_parameter_value';
  end if;
  _direcao := case when _coluna is null then null else coalesce(_direcao, 'asc') end;

  select * into _o from calendario.operacoes where id = _operacao_id;
  if not found then
    raise exception 'Operação não encontrada' using errcode = 'no_data_found';
  end if;
  if not private.ordem_pode_ordenar(_o.user_id) then
    raise exception 'Sem permissão para ordenar esta operação' using errcode = 'insufficient_privilege';
  end if;
  select count(*) <> count(distinct oa.sort_order), min(oa.sort_order)
    into _repetido, _menor
    from calendario.operacao_acoes oa
   where oa.operacao_id = _operacao_id and oa.bloco = _bloco;
  if _menor is null then
    raise exception 'Etapa não encontrada nesta operação' using errcode = 'no_data_found';
  end if;
  if exists (
    select 1 from unnest(_ids) as u(id)
     where not exists (select 1 from calendario.operacao_acoes oa
                        where oa.id = u.id and oa.operacao_id = _operacao_id and oa.bloco = _bloco)) then
    raise exception 'Uma das ações não é desta etapa' using errcode = 'invalid_parameter_value';
  end if;

  with pedida as (
    select u.id, min(u.ord) as pos
      from unnest(_ids) with ordinality as u(id, ord)
     group by u.id
  ), atual as (
    select oa.id, oa.sort_order, p.pos as pedida,
           row_number() over (order by oa.sort_order, oa.created_at, oa.id) as vaga
      from calendario.operacao_acoes oa
      left join pedida p on p.id = oa.id
     where oa.operacao_id = _operacao_id
       and oa.bloco = _bloco
  ), numeros as (
    select vaga as n,
           case when _repetido then _menor + (vaga - 1)::integer else sort_order end as numero
      from atual
  ), nova as (
    select id, row_number() over (order by (pedida is null), pedida, vaga) as n
      from atual
  )
  update calendario.operacao_acoes oa
     set sort_order = nu.numero, updated_at = now()
    from nova nv
    join numeros nu on nu.n = nv.n
   where oa.id = nv.id
     and oa.sort_order is distinct from nu.numero;

  insert into calendario.ordem_propria (user_id, operacao_id, bloco, coluna, direcao)
  values (_o.user_id, _operacao_id, _bloco, _coluna, _direcao)
  on conflict (operacao_id, bloco) where operacao_id is not null
  do update set coluna = excluded.coluna, direcao = excluded.direcao, updated_at = now();
end;
$fn$;

/** "Voltar à ordem do admin" numa etapa de evento: tira a marca e reaplica o modelo. */
create or replace function calendario.voltar_ordem_padrao_evento(_event_id uuid, _bloco text)
returns void
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _dono   uuid;
  _textos text[];
begin
  if _bloco is null or length(_bloco) > 200 then
    raise exception 'Input too long' using errcode = 'invalid_parameter_value';
  end if;
  select user_id into _dono from calendario.events where id = _event_id;
  if _dono is null then
    raise exception 'Evento não encontrado' using errcode = 'no_data_found';
  end if;
  if not private.ordem_pode_ordenar(_dono) then
    raise exception 'Sem permissão para ordenar este calendário' using errcode = 'insufficient_privilege';
  end if;

  delete from calendario.ordem_propria where event_id = _event_id and bloco = _bloco;

  select array_agg(x.m->>'texto' order by x.ord) into _textos
    from jsonb_array_elements(private.ordem_modelo_do_evento(_event_id)) with ordinality as x(m, ord)
   where x.m->>'bloco' = _bloco;
  if coalesce(cardinality(_textos), 0) > 0 then
    perform private.ordem_encaixar_bloco_evento(_event_id, _bloco, _textos);
  end if;
end;
$fn$;

/**
 * "Voltar à ordem do admin" numa etapa de operação. Tira a marca e reaplica o
 * modelo na operação inteira (as etapas marcadas continuam como estão): é a
 * mesma conta da propagação, porque a posição da etapa mora no sort_order.
 */
create or replace function calendario.voltar_ordem_padrao_operacao(_operacao_id uuid, _bloco text)
returns void
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _dono uuid;
begin
  if _bloco is null or length(_bloco) > 200 then
    raise exception 'Input too long' using errcode = 'invalid_parameter_value';
  end if;
  select user_id into _dono from calendario.operacoes where id = _operacao_id;
  if _dono is null then
    raise exception 'Operação não encontrada' using errcode = 'no_data_found';
  end if;
  if not private.ordem_pode_ordenar(_dono) then
    raise exception 'Sem permissão para ordenar esta operação' using errcode = 'insufficient_privilege';
  end if;

  delete from calendario.ordem_propria where operacao_id = _operacao_id and bloco = _bloco;
  perform private.ordem_aplicar_modelo_operacao(_operacao_id, private.ordem_modelo_da_operacao(_operacao_id));
end;
$fn$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. A ORDEM DOS MODELOS DESCE PARA O QUE JÁ EXISTE (só admin)
-- ═══════════════════════════════════════════════════════════════════════════
-- Até aqui a ordem montada nas telas de modelo só valia para os eventos e
-- operações criados depois. Agora a ORDEM chega aos que já existem, menos nas
-- etapas que o buffet ordenou. O resto (texto, prazo, ações novas) continua
-- como antes. Cada uma devolve quantos eventos ou operações recebeu (o número
-- do aviso na tela de modelo): o alvo sem nenhuma ação não recebe nada e fica
-- de fora da conta.
--
-- A conta mora em private, sem a checagem de admin; as RPCs públicas só
-- conferem o admin e chamam a interna. O ajuste único da seção 7 NÃO desce
-- por aqui: ele põe cada etapa na ordem de entrega pelos prazos dela, sem
-- mexer na posição das etapas (ver 7.3).

/** Ordem das ações de um evento sugerido (a conta; quem chama confere o admin). */
create or replace function private.ordem_propagar_sugestao(_sugestao_id uuid)
returns integer
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _s      calendario.suggested_events%rowtype;
  _modelo jsonb;
  _alvo   uuid;
  _n      integer := 0;
begin
  select * into _s from calendario.suggested_events where id = _sugestao_id;
  if not found then
    raise exception 'Evento sugerido não encontrado' using errcode = 'no_data_found';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('bloco', s.category_key, 'texto', s.what_to_do)
                            order by s.sort_order, s.created_at, s.id),
                  '[]'::jsonb)
    into _modelo
    from calendario.suggested_event_actions s
   where s.suggested_event_id = _sugestao_id;
  if jsonb_array_length(_modelo) = 0 then
    return 0;
  end if;

  -- Os eventos ligados à sugestão e os antigos (de antes da ligação) com o
  -- mesmo nome e data que vieram do admin.
  for _alvo in
    select e.id
      from calendario.events e
     where (e.suggested_event_id = _sugestao_id
            or (e.suggested_event_id is null
                and coalesce(e.is_user_created, false) = false
                and e.name = _s.name
                and e.event_date = _s.event_date))
       and exists (select 1 from calendario.actions a where a.event_id = e.id)
  loop
    perform private.ordem_aplicar_modelo_evento(_alvo, _modelo, true);
    _n := _n + 1;
  end loop;
  return _n;
end;
$fn$;

/**
 * Ordem de um pacote das Ações padrão. Desce para os eventos da categoria e
 * subcategoria cujo modelo é o pacote (sem sugestão, ou com uma sugestão sem
 * ações próprias) e para as operações cujo tipo aponta para o pacote.
 */
create or replace function private.ordem_propagar_pacote(_categoria text, _subcategoria text)
returns integer
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _modelo jsonb;
  _alvo   uuid;
  _n      integer := 0;
begin
  select coalesce(jsonb_agg(jsonb_build_object('bloco', t.category_key, 'texto', t.what_to_do)
                            order by t.sort_order, t.created_at, t.id),
                  '[]'::jsonb)
    into _modelo
    from calendario.action_templates t
   where t.event_category = _categoria
     and t.event_subcategory = _subcategoria;
  if jsonb_array_length(_modelo) = 0 then
    return 0;
  end if;

  for _alvo in
    select e.id
      from calendario.events e
     where e.event_category = _categoria
       and e.event_subcategory = _subcategoria
       and (e.suggested_event_id is null
            or not exists (select 1 from calendario.suggested_event_actions s
                            where s.suggested_event_id = e.suggested_event_id))
       and exists (select 1 from calendario.actions a where a.event_id = e.id)
  loop
    perform private.ordem_aplicar_modelo_evento(_alvo, _modelo, true);
    _n := _n + 1;
  end loop;

  for _alvo in
    select o.id
      from calendario.operacoes o
      join calendario.operacao_tipos t on t.key = o.tipo_key
     where t.pacote_categoria = _categoria
       and t.pacote_subcategoria = _subcategoria
       and exists (select 1 from calendario.operacao_acoes oa where oa.operacao_id = o.id)
  loop
    perform private.ordem_aplicar_modelo_operacao(_alvo, _modelo);
    _n := _n + 1;
  end loop;
  return _n;
end;
$fn$;

/**
 * Ordem das ações padrão de um tipo de operação. O tipo que aponta para um
 * pacote (as degustações) recebe a ordem pelo pacote: aqui devolve 0.
 */
create or replace function private.ordem_propagar_tipo_operacao(_tipo text)
returns integer
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _t      calendario.operacao_tipos%rowtype;
  _modelo jsonb;
  _alvo   uuid;
  _n      integer := 0;
begin
  select * into _t from calendario.operacao_tipos where key = _tipo;
  if not found then
    raise exception 'Tipo de operação não encontrado' using errcode = 'no_data_found';
  end if;
  if _t.pacote_subcategoria is not null then
    return 0;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('bloco', t.bloco, 'texto', t.what_to_do)
                            order by t.sort_order, t.created_at, t.id),
                  '[]'::jsonb)
    into _modelo
    from calendario.operacao_templates t
   where t.tipo_key = _tipo;
  if jsonb_array_length(_modelo) = 0 then
    return 0;
  end if;

  for _alvo in
    select o.id
      from calendario.operacoes o
     where o.tipo_key = _tipo
       and exists (select 1 from calendario.operacao_acoes oa where oa.operacao_id = o.id)
  loop
    perform private.ordem_aplicar_modelo_operacao(_alvo, _modelo);
    _n := _n + 1;
  end loop;
  return _n;
end;
$fn$;

revoke execute on function private.ordem_propagar_sugestao(uuid)                           from public, anon, authenticated;
revoke execute on function private.ordem_propagar_pacote(text, text)                       from public, anon, authenticated;
revoke execute on function private.ordem_propagar_tipo_operacao(text)                      from public, anon, authenticated;

/** Ordem das ações de um evento sugerido: só o admin. */
create or replace function calendario.propagar_ordem_sugestao(_sugestao_id uuid)
returns integer
language plpgsql
security definer
set search_path = calendario, public
as $fn$
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Só o administrador propaga a ordem dos modelos' using errcode = 'insufficient_privilege';
  end if;
  return private.ordem_propagar_sugestao(_sugestao_id);
end;
$fn$;

/** Ordem de um pacote das Ações padrão: só o admin. */
create or replace function calendario.propagar_ordem_pacote(_categoria text, _subcategoria text)
returns integer
language plpgsql
security definer
set search_path = calendario, public
as $fn$
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Só o administrador propaga a ordem dos modelos' using errcode = 'insufficient_privilege';
  end if;
  if length(_categoria) > 200 or length(_subcategoria) > 200 then
    raise exception 'Input too long' using errcode = 'invalid_parameter_value';
  end if;
  return private.ordem_propagar_pacote(_categoria, _subcategoria);
end;
$fn$;

/** Ordem das ações padrão de um tipo de operação: só o admin. */
create or replace function calendario.propagar_ordem_tipo_operacao(_tipo text)
returns integer
language plpgsql
security definer
set search_path = calendario, public
as $fn$
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Só o administrador propaga a ordem dos modelos' using errcode = 'insufficient_privilege';
  end if;
  if length(_tipo) > 200 then
    raise exception 'Input too long' using errcode = 'invalid_parameter_value';
  end if;
  return private.ordem_propagar_tipo_operacao(_tipo);
end;
$fn$;

/**
 * Ordem das AÇÕES de UM bloco, publicada pelo admin no calendário dele (a tela
 * de antes desta migração ainda chama esta). Mesma assinatura e mesma trava
 * de admin; muda o alcance: pula os eventos em que o buffet ordenou esta
 * etapa, e usa o encaixe por vagas, que respeita a ação criada pelo buffet do
 * mesmo jeito que a versão anterior (ela fica na vaga dela) e ainda renumera
 * a etapa, acabando com o empate de números repetidos.
 */
create or replace function calendario.propagate_action_order(
  _event_name text, _event_date date, _category_key text, _ordem jsonb
)
returns void
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  _textos text[];
  _alvo   uuid;
begin
  if not calendario.has_role(auth.uid(),'admin') then raise exception 'Only admins can propagate changes'; end if;
  if jsonb_typeof(_ordem) <> 'array' then raise exception 'Ordem inválida'; end if;
  if length(_category_key) > 200 or jsonb_array_length(_ordem) > 500 then raise exception 'Input too long'; end if;

  select coalesce(array_agg(o.texto order by o.pos), '{}'::text[]) into _textos
    from jsonb_array_elements_text(_ordem) with ordinality as o(texto, pos);

  for _alvo in
    select e.id
      from calendario.events e
     where e.name = _event_name
       and e.event_date = _event_date
       and not exists (select 1 from calendario.ordem_propria p
                        where p.event_id = e.id and p.bloco = _category_key)
  loop
    perform private.ordem_encaixar_bloco_evento(_alvo, _category_key, _textos);
  end loop;
end; $$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 6. AS RPCS DAS DEMAIS TABELAS
-- ═══════════════════════════════════════════════════════════════════════════

/**
 * Grava a ordem de uma tabela. Com `_padrao`, é o admin escolhendo para todo
 * mundo (a linha de user_id nulo); senão é a escolha de quem está logado.
 */
create or replace function calendario.salvar_ordem_tabela(_tabela text, _coluna text, _asc boolean, _padrao boolean)
returns void
language plpgsql
security definer
set search_path = calendario, public
as $fn$
declare
  _eu uuid := auth.uid();
begin
  if _eu is null then
    raise exception 'Entre no Regra+ para guardar a ordem' using errcode = 'insufficient_privilege';
  end if;
  if _tabela is null or length(_tabela) not between 1 and 80
     or _coluna is null or length(_coluna) not between 1 and 80 then
    raise exception 'Input too long' using errcode = 'invalid_parameter_value';
  end if;

  if coalesce(_padrao, false) then
    if not calendario.has_role(_eu, 'admin'::calendario.app_role) then
      raise exception 'Só o administrador muda a ordem padrão' using errcode = 'insufficient_privilege';
    end if;
    insert into calendario.ordem_tabelas (user_id, tabela, coluna, "asc")
    values (null, _tabela, _coluna, coalesce(_asc, true))
    on conflict (tabela) where user_id is null
    do update set coluna = excluded.coluna, "asc" = excluded."asc", updated_at = now();
  else
    -- Um teto por pessoa: o nome da tabela vem da tela, e sem ele qualquer um
    -- encheria a tabela de linhas inventadas.
    if not exists (select 1 from calendario.ordem_tabelas where user_id = _eu and tabela = _tabela)
       and (select count(*) from calendario.ordem_tabelas where user_id = _eu) >= 200 then
      raise exception 'Limite de ordens guardadas atingido' using errcode = 'check_violation';
    end if;
    insert into calendario.ordem_tabelas (user_id, tabela, coluna, "asc")
    values (_eu, _tabela, _coluna, coalesce(_asc, true))
    on conflict (user_id, tabela) where user_id is not null
    do update set coluna = excluded.coluna, "asc" = excluded."asc", updated_at = now();
  end if;
end;
$fn$;

/** "Voltar à ordem padrão": apaga a escolha de quem está logado. */
create or replace function calendario.limpar_ordem_tabela(_tabela text)
returns void
language plpgsql
security definer
set search_path = calendario, public
as $fn$
begin
  if auth.uid() is null then
    raise exception 'Entre no Regra+ para guardar a ordem' using errcode = 'insufficient_privilege';
  end if;
  if _tabela is null or length(_tabela) not between 1 and 80 then
    raise exception 'Input too long' using errcode = 'invalid_parameter_value';
  end if;
  delete from calendario.ordem_tabelas where user_id = auth.uid() and tabela = _tabela;
end;
$fn$;

-- Mesma higiene das demais SECURITY DEFINER (ver 20260811120000): anon não
-- executa nada; quem chama é o front logado.
revoke execute on function calendario.ordenar_bloco_evento(uuid, text, uuid[], text, text)   from public, anon;
revoke execute on function calendario.ordenar_bloco_operacao(uuid, text, uuid[], text, text) from public, anon;
revoke execute on function calendario.voltar_ordem_padrao_evento(uuid, text)                 from public, anon;
revoke execute on function calendario.voltar_ordem_padrao_operacao(uuid, text)               from public, anon;
revoke execute on function calendario.propagar_ordem_sugestao(uuid)                          from public, anon;
revoke execute on function calendario.propagar_ordem_pacote(text, text)                      from public, anon;
revoke execute on function calendario.propagar_ordem_tipo_operacao(text)                     from public, anon;
revoke execute on function calendario.propagate_action_order(text, date, text, jsonb)        from public, anon;
revoke execute on function calendario.salvar_ordem_tabela(text, text, boolean, boolean)      from public, anon;
revoke execute on function calendario.limpar_ordem_tabela(text)                              from public, anon;

grant execute on function calendario.ordenar_bloco_evento(uuid, text, uuid[], text, text)    to authenticated, service_role;
grant execute on function calendario.ordenar_bloco_operacao(uuid, text, uuid[], text, text)  to authenticated, service_role;
grant execute on function calendario.voltar_ordem_padrao_evento(uuid, text)                  to authenticated, service_role;
grant execute on function calendario.voltar_ordem_padrao_operacao(uuid, text)                to authenticated, service_role;
grant execute on function calendario.propagar_ordem_sugestao(uuid)                           to authenticated, service_role;
grant execute on function calendario.propagar_ordem_pacote(text, text)                       to authenticated, service_role;
grant execute on function calendario.propagar_ordem_tipo_operacao(text)                      to authenticated, service_role;
grant execute on function calendario.propagate_action_order(text, date, text, jsonb)         to authenticated, service_role;
grant execute on function calendario.salvar_ordem_tabela(text, text, boolean, boolean)       to authenticated, service_role;
grant execute on function calendario.limpar_ordem_tabela(text)                               to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 7. A ORDEM DE ENTREGA, UMA VEZ, NO QUE JÁ EXISTE
-- ═══════════════════════════════════════════════════════════════════════════
-- "Etapa em ordem de entrega continua em ordem de entrega": daqui em diante as
-- telas mantêm a regra (ação nova entra pelo prazo). Para valer desde já, os
-- modelos entram na ordem de entrega aqui e cada etapa dos eventos e das
-- operações que já existem também, pelos prazos dela, sem sair do lugar.
-- Nenhuma etapa está marcada neste momento (ordem_propria nasce vazia nesta
-- migração), então tudo recebe.

-- 7.1 A ordem de antes, só as colunas de ordem, para o ROLLBACK devolver.
-- Fica em private: ninguém de fora lê. Rodar a migração de novo não troca a
-- foto (on conflict do nothing): a de antes é a da primeira vez.
create table if not exists private.ordem_antes_da_entrega_20261006 (
  tabela         text    not null,
  id             uuid    not null,
  sort_order     integer,
  category_order integer,
  primary key (tabela, id)
);

comment on table private.ordem_antes_da_entrega_20261006 is
  'sort_order e category_order de antes do ajuste da ordem de entrega (20261006120000). O ROLLBACK devolve e apaga.';

alter table private.ordem_antes_da_entrega_20261006 enable row level security;
revoke all on private.ordem_antes_da_entrega_20261006 from public, anon, authenticated, service_role;

insert into private.ordem_antes_da_entrega_20261006 (tabela, id, sort_order, category_order)
select 'action_templates', t.id, t.sort_order, null::integer from calendario.action_templates t
union all
select 'suggested_event_actions', s.id, s.sort_order, null::integer from calendario.suggested_event_actions s
union all
select 'operacao_templates', o.id, o.sort_order, null::integer from calendario.operacao_templates o
union all
select 'actions', a.id, a.sort_order, a.category_order from calendario.actions a
union all
select 'operacao_acoes', oa.id, oa.sort_order, null::integer from calendario.operacao_acoes oa
on conflict (tabela, id) do nothing;

-- 7.2 Cada modelo inteiro numerado 1, 2, 3: as etapas ficam onde estão (a
-- posição da etapa é a menor sort_order dela, como a tela agrupa; empate pelo
-- nome) e, dentro da etapa, a ordem de entrega: mais dias antes do evento
-- primeiro, sem prazo no fim, empate pela ordem de hoje. A etapa Comercial do
-- tipo Social fica 50, 45, 45, 20.

-- Pacotes (Ações padrão), um modelo por categoria e subcategoria.
with etapa as (
  select t.id, t.event_category, t.event_subcategory, t.category_key, t.days_to_delivery, t.sort_order, t.created_at,
         min(t.sort_order) over (partition by t.event_category, t.event_subcategory, t.category_key) as posicao_da_etapa
    from calendario.action_templates t
), nova as (
  select id,
         row_number() over (
           partition by event_category, event_subcategory
           order by posicao_da_etapa, category_key, days_to_delivery desc nulls last, sort_order, created_at, id
         )::integer as pos
    from etapa
)
update calendario.action_templates t
   set sort_order = n.pos
  from nova n
 where t.id = n.id
   and t.sort_order is distinct from n.pos;

-- Ações dos eventos sugeridos, um modelo por sugestão.
with etapa as (
  select s.id, s.suggested_event_id, s.category_key, s.days_to_delivery, s.sort_order, s.created_at,
         min(s.sort_order) over (partition by s.suggested_event_id, s.category_key) as posicao_da_etapa
    from calendario.suggested_event_actions s
), nova as (
  select id,
         row_number() over (
           partition by suggested_event_id
           order by posicao_da_etapa, category_key, days_to_delivery desc nulls last, sort_order, created_at, id
         )::integer as pos
    from etapa
)
update calendario.suggested_event_actions s
   set sort_order = n.pos
  from nova n
 where s.id = n.id
   and s.sort_order is distinct from n.pos;

-- Ações padrão de operação, um modelo por tipo.
with etapa as (
  select o.id, o.tipo_key, o.bloco, o.days_to_delivery, o.sort_order, o.created_at,
         min(o.sort_order) over (partition by o.tipo_key, o.bloco) as posicao_da_etapa
    from calendario.operacao_templates o
), nova as (
  select id,
         row_number() over (
           partition by tipo_key
           order by posicao_da_etapa, bloco, days_to_delivery desc nulls last, sort_order, created_at, id
         )::integer as pos
    from etapa
)
update calendario.operacao_templates o
   set sort_order = n.pos
  from nova n
 where o.id = n.id
   and o.sort_order is distinct from n.pos;

-- 7.3 Os eventos e as operações que já existem entram na ordem de entrega
-- pelos prazos DELES, etapa por etapa, e não pela sequência do modelo. O
-- modelo está em ordem pelos dias do modelo: descer por ela tiraria de ordem
-- etapas que já estavam em ordem de entrega no evento (Natal, "Produção de
-- fotos": 40, 37, 36, 36, 34, 32 viraria 36, 37, 40, 36, 34, 32) e o empate
-- seguiria o modelo, não o evento.
-- A posição das etapas fica como está: no evento o category_order não é
-- tocado (a ordem das etapas que o admin publicou no calendário dele continua
-- valendo); na operação a etapa fica onde está a primeira ação dela. A ação
-- criada pelo buffet fica na vaga dela. A etapa marcada não recebe (nenhuma
-- está marcada agora; vale para rodar de novo).
do $$
declare
  _r       record;
  _etapas  integer := 0;
  _ops     integer := 0;
begin
  for _r in
    select distinct a.event_id, a.category_key
      from calendario.actions a
     where a.category_key is not null
       and not exists (select 1 from calendario.ordem_propria p
                        where p.event_id = a.event_id and p.bloco = a.category_key)
  loop
    perform private.ordem_entrega_bloco_evento(_r.event_id, _r.category_key);
    _etapas := _etapas + 1;
  end loop;

  for _r in
    select distinct oa.operacao_id
      from calendario.operacao_acoes oa
  loop
    perform private.ordem_entrega_operacao(_r.operacao_id);
    _ops := _ops + 1;
  end loop;

  raise notice 'Ordem de entrega: % etapas de eventos e % operações conferidas', _etapas, _ops;
end;
$$;

-- As tabelas e as RPCs novas aparecem para o site sem esperar o PostgREST.
notify pgrst, 'reload schema';

-- Conferência (rodar à mão, logado como cada papel):
-- buffet: select calendario.ordenar_bloco_evento('<evento>', '<etapa>', array[...]::uuid[], 'data', 'asc');
--         select * from calendario.ordem_propria;            -- a marca da etapa, com a coluna
-- admin no calendário dele: a mesma chamada não marca; o evento de mesmo nome
--         e data do buffet muda nas etapas sem marca e fica igual na marcada.
-- membro leitura ou editor: a chamada falha com "Sem permissão".
-- select calendario.salvar_ordem_tabela('crm.clientes', 'nome', true, false);
-- select * from calendario.ordem_tabelas;                    -- a sua e o padrão
-- ordem de entrega (seção 7), a etapa Comercial do tipo Social:
-- select sort_order, days_to_delivery, what_to_do from calendario.operacao_templates
--  where tipo_key = 'social' order by sort_order;            -- 50, 45, 45, 20 e depois Pré-produção
-- select tabela, count(*) from private.ordem_antes_da_entrega_20261006 group by 1;  -- a foto de antes
-- um evento (Natal, "Produção de fotos"): continua 40, 37, 36, 36, 34, 32, e as
-- etapas na mesma posição de antes (category_order igual ao da foto):
-- select count(*) from calendario.actions a join private.ordem_antes_da_entrega_20261006 b
--  on b.tabela = 'actions' and b.id = a.id where a.category_order is distinct from b.category_order;  -- 0

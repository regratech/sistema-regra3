-- Cadastro de itens (passo 2): as tabelas novas `cad_ficha` e `cad_ficha_componente`,
-- e a função `cad_salvar_ficha`, que grava a ficha e os componentes de uma vez.
--
-- O que guardam: as FICHAS TÉCNICAS do buffet. Uma ficha é um PRATO (o que vai
-- para a mesa, com a porção por convidado) ou um PREPARO (uma sub-receita que
-- entra em outras fichas: molho, massa, recheio). Cada linha da ficha
-- (`cad_ficha_componente`) aponta para um ITEM COMPRADO (`cad_item`) OU para um
-- PREPARO (outra `cad_ficha` com `tipo = 'preparo'`), com a quantidade LÍQUIDA.
--
-- Decisões do dono (26/11/2026):
--
-- 1. A lista é da Regra 3 E do buffet, como em `cad_item`. `empresa_id` nulo é
--    a BIBLIOTECA da Regra 3, que todo buffet com a funcionalidade `produtos`
--    enxerga e só o admin edita. Com `empresa_id` preenchido a ficha é só
--    daquele buffet. O componente não tem empresa própria: é a da ficha.
--
-- 2. Biblioteca com biblioteca, buffet com buffet: uma ficha só usa item e
--    preparo da MESMA empresa dela. O buffet copia para a lista dele o que quer
--    usar da biblioteca.
--
-- 3. A cópia guarda de onde veio (`origem_id`) e em que versão (`origem_versao`).
--    Quando a Regra 3 corrige um campo copiável de uma ficha da biblioteca, ou
--    mexe nos componentes dela, a `versao` sobe sozinha (gatilhos abaixo). Não
--    sobem a versão: `ativo`, `observacoes`, `atualizado_em`, `criado_em`,
--    `versao`, `id`, `origem_*` e `legado_receita_id`.
--
-- 4. O custo NÃO é guardado: sai da conta do código (preço do item × quantidade
--    × FC do item; o preparo custa o total dele ÷ o rendimento).
--    `custo_informado` é só a referência que veio da planilha antiga.
--
-- 5. Item comprado ou preparo que está em alguma ficha não se apaga
--    (`on delete restrict`): a tela diz em quantas fichas ele está.
--
-- 6. `cad_ficha` NÃO substitui `prod_receita` neste passo: é tabela nova, e
--    `legado_receita_id` guarda de qual receita antiga a ficha veio, para a
--    carga da base rodar mais de uma vez sem duplicar. Nada de `prod_*` nem de
--    `cad_item` é alterado ou apagado aqui.
--
-- 7. `cad_salvar_ficha` grava a ficha e regrava os componentes na ordem
--    recebida, e recusa ficha sem componente. Roda com a permissão de quem
--    chama: as políticas das tabelas continuam mandando.
set local lock_timeout = '5s';

do $pre$
declare _falta text[] := '{}';
begin
  if to_regprocedure('private.empresa_produtos()') is null then
    _falta := _falta || '20261013150000_produtos_e_precos (private.empresa_produtos)'::text;
  end if;
  if to_regprocedure('private.pode_editar_crm()') is null then
    _falta := _falta || '20260803120000_crm_fundacao_empresa (private.pode_editar_crm)'::text;
  end if;
  if to_regprocedure('private.e_admin()') is null then
    _falta := _falta || '20260803140000_crm_admin_ve_todos (private.e_admin)'::text;
  end if;
  if to_regprocedure('public.crm_touch()') is null then
    _falta := _falta || '20260803121000_crm_clientes_fornecedores (public.crm_touch)'::text;
  end if;
  if to_regprocedure('calendario.tem_funcionalidade(text)') is null then
    _falta := _falta || '20260807120000_grupos_de_acesso (calendario.tem_funcionalidade)'::text;
  end if;
  if to_regclass('public.cad_item') is null then
    _falta := _falta || '20261124120000_cadastro_itens (public.cad_item)'::text;
  end if;
  if to_regclass('public.prod_receita') is null then
    _falta := _falta || '20261013190000_produtos_receitas (public.prod_receita)'::text;
  end if;
  if cardinality(_falta) > 0 then
    raise exception 'Aplique antes: %', array_to_string(_falta, '; ');
  end if;
end
$pre$;

-- ════════════════════════════════════════════════════════════════════════════
-- 1. Fichas
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.cad_ficha (
  id                    uuid primary key default gen_random_uuid(),
  -- NULL = biblioteca da Regra 3 (todo buffet vê, só o admin edita).
  empresa_id            uuid references public.empresa(id) on delete restrict,
  -- 'prato' vai para a mesa; 'preparo' entra em outras fichas.
  tipo                  text not null,
  nome                  text not null,
  categoria             text not null,
  descricao             text,
  -- Quanto a ficha rende, na unidade do rendimento (5000 em 'g' = 5 kg).
  rendimento_quantidade numeric not null,
  rendimento_unidade    text not null,
  -- Quanto vai por convidado, na unidade do rendimento. Só o prato usa.
  porcao_quantidade     numeric,
  -- O FC do prato (padrão 1); as receitas antigas trazem o delas.
  fator_correcao        numeric not null default 1,
  -- O modo de preparo, um passo por posição, na ordem.
  passos                text[] not null default '{}',
  observacoes           text,
  -- A ficha foi estimada (engenharia reversa) e ainda não foi conferida.
  estimada              boolean not null default false,
  ativo                 boolean not null default true,
  -- O custo que veio da planilha antiga. Só referência: o que vale é a conta.
  custo_informado       numeric,
  -- Sobe sozinha na biblioteca quando um campo copiável ou um componente muda.
  versao                integer not null default 1,
  -- Ficha copiada da biblioteca: de qual ficha e em que versão dela.
  origem_id             uuid references public.cad_ficha(id) on delete set null,
  origem_versao         integer,
  criado_em             timestamptz not null default now(),
  atualizado_em         timestamptz not null default now(),
  -- A receita antiga de que esta ficha veio (carga da base). Única: a ficha
  -- nova de uma receita só nasce uma vez.
  legado_receita_id     uuid unique references public.prod_receita(id) on delete set null,
  constraint cad_ficha_tipo_check               check (tipo in ('prato', 'preparo')),
  constraint cad_ficha_nome_check               check (btrim(nome) <> ''),
  constraint cad_ficha_categoria_check          check (btrim(categoria) <> ''),
  constraint cad_ficha_rendimento_check         check (rendimento_quantidade > 0),
  constraint cad_ficha_rendimento_unidade_check check (rendimento_unidade in ('g', 'kg', 'ml', 'L', 'und')),
  constraint cad_ficha_porcao_check             check (porcao_quantidade is null or porcao_quantidade > 0),
  constraint cad_ficha_fc_check                 check (fator_correcao > 0),
  constraint cad_ficha_custo_check              check (custo_informado is null or custo_informado > 0),
  -- O elo com a receita antiga só existe na biblioteca; a cópia do buffet não o leva.
  constraint cad_ficha_legado_so_na_biblioteca check (legado_receita_id is null or empresa_id is null)
);

comment on table public.cad_ficha is
  'Fichas técnicas: pratos e preparos (sub-receitas). empresa_id nulo = biblioteca da Regra 3, vista por todo buffet com a funcionalidade produtos.';

-- A tela lista a biblioteca e os do buffet, por tipo e nome.
create index if not exists idx_cad_ficha_lista on public.cad_ficha (empresa_id, tipo, nome);
-- "Há novidade na biblioteca?": acha as cópias de uma ficha.
create index if not exists idx_cad_ficha_origem on public.cad_ficha (origem_id) where origem_id is not null;

drop trigger if exists trg_cad_ficha_touch on public.cad_ficha;
create trigger trg_cad_ficha_touch before update on public.cad_ficha
  for each row execute function public.crm_touch();

-- ════════════════════════════════════════════════════════════════════════════
-- 2. Componentes (as linhas da ficha)
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.cad_ficha_componente (
  id         uuid primary key default gen_random_uuid(),
  ficha_id   uuid not null references public.cad_ficha(id) on delete cascade,
  -- A posição da linha na ficha (cad_salvar_ficha grava 1, 2, 3...).
  ordem      integer not null default 0,
  -- Exatamente um dos dois. `restrict`: item ou preparo em uso não se apaga.
  item_id    uuid references public.cad_item(id) on delete restrict,
  preparo_id uuid references public.cad_ficha(id) on delete restrict,
  -- Quantidade LÍQUIDA, na `unidade` (a conta converte para a do item ou do preparo).
  quantidade numeric not null,
  unidade    text not null,
  constraint cad_ficha_componente_quantidade_check check (quantidade > 0),
  constraint cad_ficha_componente_unidade_check    check (unidade in ('g', 'kg', 'ml', 'L', 'und')),
  constraint cad_ficha_componente_um_so            check ((item_id is null) <> (preparo_id is null)),
  constraint cad_ficha_componente_nao_ela_mesma    check (preparo_id is null or preparo_id <> ficha_id)
);

comment on table public.cad_ficha_componente is
  'As linhas de cada ficha técnica: um item comprado OU um preparo, com a quantidade líquida. A empresa é a da ficha.';

-- As linhas de uma ficha, na ordem.
create index if not exists idx_cad_ficha_componente_ficha on public.cad_ficha_componente (ficha_id, ordem);
-- "Usado em N fichas" e o `restrict` ao apagar item ou preparo.
create index if not exists idx_cad_ficha_componente_item
  on public.cad_ficha_componente (item_id) where item_id is not null;
create index if not exists idx_cad_ficha_componente_preparo
  on public.cad_ficha_componente (preparo_id) where preparo_id is not null;

-- ════════════════════════════════════════════════════════════════════════════
-- 3. O preparo é preparo
-- ════════════════════════════════════════════════════════════════════════════
-- A linha que aponta para uma ficha só aceita ficha `tipo = 'preparo'`: prato
-- não entra em outra ficha. Roda com a permissão de quem grava: uma ficha que
-- ele não enxerga cai na mesma mensagem (e a política ainda recusa).
create or replace function private.cad_ficha_componente_confere()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if new.preparo_id is not null and not exists (
    select 1 from public.cad_ficha f where f.id = new.preparo_id and f.tipo = 'preparo'
  ) then
    raise exception 'O componente precisa ser um preparo.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function private.cad_ficha_componente_confere() from public, anon, authenticated;

drop trigger if exists trg_cad_ficha_componente_confere on public.cad_ficha_componente;
create trigger trg_cad_ficha_componente_confere before insert or update on public.cad_ficha_componente
  for each row execute function private.cad_ficha_componente_confere();

-- E o outro lado: um preparo que está em alguma ficha não vira prato.
create or replace function private.cad_ficha_tipo_confere()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if old.tipo = 'preparo' and new.tipo is distinct from old.tipo and exists (
    select 1 from public.cad_ficha_componente c where c.preparo_id = old.id
  ) then
    raise exception 'Este preparo está em outras fichas e não pode virar prato.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function private.cad_ficha_tipo_confere() from public, anon, authenticated;

drop trigger if exists trg_cad_ficha_tipo_confere on public.cad_ficha;
create trigger trg_cad_ficha_tipo_confere before update of tipo on public.cad_ficha
  for each row execute function private.cad_ficha_tipo_confere();

-- A ficha não muda de dono, nem pelo admin: as linhas dela apontam para itens
-- e preparos da empresa dela, e passariam a apontar para os de outra.
create or replace function private.cad_ficha_dono_confere()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if new.empresa_id is distinct from old.empresa_id then
    -- texto do banco
    raise exception 'A ficha não muda de dono.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function private.cad_ficha_dono_confere() from public, anon, authenticated;

drop trigger if exists trg_cad_ficha_dono_confere on public.cad_ficha;
create trigger trg_cad_ficha_dono_confere before update on public.cad_ficha
  for each row execute function private.cad_ficha_dono_confere();

-- ════════════════════════════════════════════════════════════════════════════
-- 4. A versão da ficha da biblioteca
-- ════════════════════════════════════════════════════════════════════════════
-- O mesmo gatilho de cad_item: só na biblioteca (empresa_id nulo) e só quando
-- muda um campo que o buffet copia: tudo, menos ativo, observacoes,
-- atualizado_em, criado_em, versao, id, origem_*, legado_receita_id.
create or replace function private.cad_ficha_versao()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if new.empresa_id is null and (
       new.tipo                  is distinct from old.tipo
    or new.nome                  is distinct from old.nome
    or new.categoria             is distinct from old.categoria
    or new.descricao             is distinct from old.descricao
    or new.rendimento_quantidade is distinct from old.rendimento_quantidade
    or new.rendimento_unidade    is distinct from old.rendimento_unidade
    or new.porcao_quantidade     is distinct from old.porcao_quantidade
    or new.fator_correcao        is distinct from old.fator_correcao
    or new.passos                is distinct from old.passos
    or new.estimada              is distinct from old.estimada
    or new.custo_informado       is distinct from old.custo_informado
  ) then
    new.versao := old.versao + 1;
  end if;
  return new;
end;
$$;
revoke execute on function private.cad_ficha_versao() from public, anon, authenticated;

drop trigger if exists trg_cad_ficha_versao on public.cad_ficha;
create trigger trg_cad_ficha_versao before update on public.cad_ficha
  for each row execute function private.cad_ficha_versao();

-- Mexer nas linhas de uma ficha da biblioteca também é mudar a ficha: sobe a
-- versão dela.
--
-- Como se comporta:
-- * O `update` daqui só muda `versao` (e o `atualizado_em`, pelo touch). O
--   gatilho de versão da ficha não compara `versao`, então não soma de novo, e
--   nada aqui volta a mexer em cad_ficha_componente: não há laço.
-- * É por linha: uma gravação de cad_salvar_ficha (que atualiza a ficha, apaga
--   e regrava as linhas) pode subir a versão mais de uma vez. Não faz mal: a
--   versão só serve para comparar com a `origem_versao` das cópias ("há
--   novidade?"), e qualquer subida responde.
-- * Ficha criada nesta mesma transação (`criado_em = now()`, o início dela) não
--   sobe: as linhas fazem parte do nascimento. Assim a ficha nova da
--   biblioteca, e as da carga da base, começam na versão 1.
-- * Quando a ficha é apagada, as linhas vão em cascata e o `update` não acha a
--   ficha: não faz nada.
-- * Roda com a permissão de quem grava: o buffet não escreve na biblioteca, e o
--   `update` dele não acha linha (o filtro `empresa_id is null` e a política
--   barram), sem erro.
create or replace function private.cad_ficha_componente_versao()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    update public.cad_ficha set versao = versao + 1
     where id = old.ficha_id and empresa_id is null and criado_em < now();
  end if;
  if tg_op = 'INSERT' then
    update public.cad_ficha set versao = versao + 1
     where id = new.ficha_id and empresa_id is null and criado_em < now();
  elsif tg_op = 'UPDATE' then
    -- a linha mudou de ficha: as duas mudaram
    if new.ficha_id is distinct from old.ficha_id then
      update public.cad_ficha set versao = versao + 1
       where id = new.ficha_id and empresa_id is null and criado_em < now();
    end if;
  end if;
  return null;
end;
$$;
revoke execute on function private.cad_ficha_componente_versao() from public, anon, authenticated;

drop trigger if exists trg_cad_ficha_componente_versao on public.cad_ficha_componente;
create trigger trg_cad_ficha_componente_versao after insert or update or delete on public.cad_ficha_componente
  for each row execute function private.cad_ficha_componente_versao();

-- ════════════════════════════════════════════════════════════════════════════
-- 5. RLS
-- ════════════════════════════════════════════════════════════════════════════
-- Mesmo desenho de cad_item: a porta é a funcionalidade `produtos` e
-- `private.pode_editar_crm()` responde "este perfil escreve no ERP?".
alter table public.cad_ficha enable row level security;
alter table public.cad_ficha_componente enable row level security;

grant select, insert, update, delete on public.cad_ficha, public.cad_ficha_componente to authenticated;
revoke all on public.cad_ficha, public.cad_ficha_componente from anon;

-- Ficha: lê a biblioteca e as do próprio buffet; escreve só nas do próprio buffet.
drop policy if exists cad_leitura on public.cad_ficha;
create policy cad_leitura on public.cad_ficha for select to authenticated
  using (
    (empresa_id is null and calendario.tem_funcionalidade('produtos'))
    or empresa_id = private.empresa_produtos()
  );

drop policy if exists cad_escrita on public.cad_ficha;
create policy cad_escrita on public.cad_ficha for all to authenticated
  using (empresa_id = private.empresa_produtos() and private.pode_editar_crm())
  with check (empresa_id = private.empresa_produtos() and private.pode_editar_crm());

-- A biblioteca (empresa_id nulo) é do admin da Regra 3, que também corrige as
-- fichas dos buffets.
drop policy if exists cad_admin on public.cad_ficha;
create policy cad_admin on public.cad_ficha for all to authenticated
  using (private.e_admin()) with check (private.e_admin());

-- Componente: segue o recorte da ficha. Quem lê a ficha lê as linhas; quem
-- escreve na ficha escreve nas linhas. Na gravação, o item e o preparo
-- precisam ser da MESMA empresa da ficha: o id de um item ou de um preparo de
-- outro buffet não entra, e a ficha do buffet não aponta para a biblioteca.
drop policy if exists cad_leitura on public.cad_ficha_componente;
create policy cad_leitura on public.cad_ficha_componente for select to authenticated
  using (
    exists (select 1 from public.cad_ficha f where f.id = ficha_id
              and ((f.empresa_id is null and calendario.tem_funcionalidade('produtos'))
                   or f.empresa_id = private.empresa_produtos()))
  );

drop policy if exists cad_escrita on public.cad_ficha_componente;
create policy cad_escrita on public.cad_ficha_componente for all to authenticated
  using (
    private.pode_editar_crm()
    and exists (select 1 from public.cad_ficha f where f.id = ficha_id and f.empresa_id = private.empresa_produtos())
  )
  with check (
    private.pode_editar_crm()
    and exists (select 1 from public.cad_ficha f where f.id = ficha_id and f.empresa_id = private.empresa_produtos())
    and (item_id is null or exists (select 1 from public.cad_item i where i.id = item_id and i.empresa_id = private.empresa_produtos()))
    and (preparo_id is null or exists (select 1 from public.cad_ficha p where p.id = preparo_id and p.empresa_id = private.empresa_produtos()))
  );

-- O admin escreve em qualquer ficha, mas a regra da mesma empresa vale para
-- ele também: biblioteca com biblioteca, buffet com buffet.
drop policy if exists cad_admin on public.cad_ficha_componente;
create policy cad_admin on public.cad_ficha_componente for all to authenticated
  using (private.e_admin())
  with check (
    private.e_admin()
    and exists (
      select 1 from public.cad_ficha f where f.id = ficha_id
        and (item_id is null or exists (select 1 from public.cad_item i where i.id = item_id and i.empresa_id is not distinct from f.empresa_id))
        and (preparo_id is null or exists (select 1 from public.cad_ficha p where p.id = preparo_id and p.empresa_id is not distinct from f.empresa_id))
    )
  );

-- ════════════════════════════════════════════════════════════════════════════
-- 6. Gravar a ficha de uma vez
-- ════════════════════════════════════════════════════════════════════════════
-- `p_ficha`: os campos da ficha (sem `id` = ficha nova). `p_componentes`: a
-- lista das linhas, na ordem da tela; cada uma com `item_id` ou `preparo_id`,
-- `quantidade` e `unidade`. Na edição a empresa da ficha não muda, e as linhas
-- antigas saem e as recebidas entram (ordem = posição na lista, a partir de 1).
-- `versao`, `origem_*`, `legado_receita_id` e `custo_informado` são do banco e
-- da carga da base: não vêm daqui.
-- Na edição a gravação é inteira: o campo que não vier fica vazio (ou no
-- padrão), então quem chama manda a ficha toda, não só o que mudou.
create or replace function public.cad_salvar_ficha(p_ficha jsonb, p_componentes jsonb)
returns uuid
language plpgsql security invoker
set search_path to 'public'
as $$
declare
  v_id       uuid;
  v_passos   text[];
  v_regravar boolean := true;
begin
  if p_ficha is null or jsonb_typeof(p_ficha) <> 'object' then
    raise exception 'Os dados da ficha vieram num formato que não dá para gravar.' using errcode = 'invalid_parameter_value';
  end if;
  if p_componentes is null or jsonb_typeof(p_componentes) <> 'array' then
    raise exception 'As linhas da ficha vieram num formato que não dá para gravar.' using errcode = 'invalid_parameter_value';
  end if;
  if jsonb_array_length(p_componentes) = 0 then
    raise exception 'Inclua pelo menos um item ou preparo.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from jsonb_array_elements(p_componentes) as t(c) where jsonb_typeof(t.c) <> 'object') then
    raise exception 'As linhas da ficha vieram num formato que não dá para gravar.' using errcode = 'invalid_parameter_value';
  end if;
  if jsonb_typeof(p_ficha->'passos') not in ('array', 'null') then
    raise exception 'O modo de preparo veio num formato que não dá para gravar.' using errcode = 'invalid_parameter_value';
  end if;

  v_id := nullif(p_ficha->>'id', '')::uuid;
  -- Os passos na ordem, sem os vazios.
  v_passos := case when jsonb_typeof(p_ficha->'passos') = 'array' then
      array(select btrim(t.passo)
              from jsonb_array_elements_text(p_ficha->'passos') with ordinality as t(passo, n)
             where btrim(t.passo) <> ''
             order by t.n)
    else '{}'::text[] end;

  if v_id is null then
    insert into public.cad_ficha (
      empresa_id, tipo, nome, categoria, descricao, rendimento_quantidade, rendimento_unidade,
      porcao_quantidade, fator_correcao, passos, observacoes, estimada, ativo
    ) values (
      nullif(p_ficha->>'empresa_id', '')::uuid,
      p_ficha->>'tipo',
      btrim(p_ficha->>'nome'),
      btrim(p_ficha->>'categoria'),
      nullif(btrim(p_ficha->>'descricao'), ''),
      nullif(p_ficha->>'rendimento_quantidade', '')::numeric,
      p_ficha->>'rendimento_unidade',
      nullif(p_ficha->>'porcao_quantidade', '')::numeric,
      coalesce(nullif(p_ficha->>'fator_correcao', '')::numeric, 1),
      v_passos,
      nullif(btrim(p_ficha->>'observacoes'), ''),
      coalesce((p_ficha->>'estimada')::boolean, false),
      coalesce((p_ficha->>'ativo')::boolean, true)
    ) returning id into v_id;
  else
    -- A empresa da ficha não muda na edição.
    update public.cad_ficha set
      tipo                  = p_ficha->>'tipo',
      nome                  = btrim(p_ficha->>'nome'),
      categoria             = btrim(p_ficha->>'categoria'),
      descricao             = nullif(btrim(p_ficha->>'descricao'), ''),
      rendimento_quantidade = nullif(p_ficha->>'rendimento_quantidade', '')::numeric,
      rendimento_unidade    = p_ficha->>'rendimento_unidade',
      porcao_quantidade     = nullif(p_ficha->>'porcao_quantidade', '')::numeric,
      fator_correcao        = coalesce(nullif(p_ficha->>'fator_correcao', '')::numeric, 1),
      passos                = v_passos,
      observacoes           = nullif(btrim(p_ficha->>'observacoes'), ''),
      estimada              = coalesce((p_ficha->>'estimada')::boolean, false),
      ativo                 = coalesce((p_ficha->>'ativo')::boolean, true)
    where id = v_id;
    if not found then
      raise exception 'Ficha não encontrada ou sem permissão para alterar.' using errcode = 'insufficient_privilege';
    end if;

    -- As linhas recebidas são as mesmas gravadas, na mesma ordem (ordem,
    -- item_id, preparo_id, quantidade, unidade)? Então ficam como estão: um
    -- "Salvar" que não mexeu nas linhas não apaga e regrava, e o gatilho dos
    -- componentes não sobe à toa a versão da ficha da biblioteca. Mesma
    -- quantidade de linhas e nenhuma recebida fora das gravadas = iguais (as
    -- recebidas têm ordem 1..n, todas diferentes). 0,180 e 0,18 são o mesmo
    -- número.
    if (select count(*) from public.cad_ficha_componente c where c.ficha_id = v_id)
         = jsonb_array_length(p_componentes)
       and not exists (
         select t.ord::integer, nullif(t.c->>'item_id', '')::uuid, nullif(t.c->>'preparo_id', '')::uuid,
                nullif(t.c->>'quantidade', '')::numeric, t.c->>'unidade'
           from jsonb_array_elements(p_componentes) with ordinality as t(c, ord)
         except
         select c.ordem, c.item_id, c.preparo_id, c.quantidade, c.unidade
           from public.cad_ficha_componente c where c.ficha_id = v_id
       ) then
      v_regravar := false;
    else
      delete from public.cad_ficha_componente where ficha_id = v_id;
    end if;
  end if;

  if v_regravar then
    insert into public.cad_ficha_componente (ficha_id, ordem, item_id, preparo_id, quantidade, unidade)
    select v_id, t.ord::integer, nullif(t.c->>'item_id', '')::uuid, nullif(t.c->>'preparo_id', '')::uuid,
           nullif(t.c->>'quantidade', '')::numeric, t.c->>'unidade'
      from jsonb_array_elements(p_componentes) with ordinality as t(c, ord)
     order by t.ord;
  end if;

  return v_id;
end;
$$;
revoke execute on function public.cad_salvar_ficha(jsonb, jsonb) from public, anon;
grant execute on function public.cad_salvar_ficha(jsonb, jsonb) to authenticated;

-- Conferência (rodar à mão):
-- select count(*) from public.cad_ficha;                              -- 0 no começo
-- select count(*) from public.cad_ficha_componente;                   -- 0 no começo
-- select tablename, policyname from pg_policies
--  where tablename in ('cad_ficha', 'cad_ficha_componente') order by 1, 2;  -- 6
-- select tgname from pg_trigger
--  where tgrelid = 'public.cad_ficha'::regclass and not tgisinternal order by 1;
--  -- trg_cad_ficha_dono_confere, trg_cad_ficha_tipo_confere, trg_cad_ficha_touch, trg_cad_ficha_versao
-- select tgname from pg_trigger
--  where tgrelid = 'public.cad_ficha_componente'::regclass and not tgisinternal order by 1;
--  -- trg_cad_ficha_componente_confere, trg_cad_ficha_componente_versao
-- select indexname from pg_indexes
--  where tablename in ('cad_ficha', 'cad_ficha_componente') order by 1;
-- select proname, prosecdef from pg_proc where proname = 'cad_salvar_ficha';  -- prosecdef = false (invoker)

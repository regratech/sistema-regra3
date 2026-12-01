-- Biblioteca da Regra 3 para os buffets: as funções que copiam da biblioteca,
-- trazem a mudança, mantêm o do buffet e gravam a foto copiada.
--
-- Aplicar o arquivo inteiro numa transação só (no SQL Editor, de uma vez): ou entra tudo ou nada.
--
-- O que faz:
--
-- 1. Um índice único por (buffet, origem) em `cad_item`, `cad_ficha` e
--    `cad_acervo`: um buffet tem no máximo UMA cópia de cada registro da
--    biblioteca. É o que garante, no banco, que dois cliques seguidos ou duas
--    abas não dupliquem nada. Se o buffet apagou a cópia, copiar de novo cria
--    outra (a antiga não existe mais).
--
-- 2. `cad_copiar_da_biblioteca(p_itens, p_fichas, p_acervo)`: copia para o
--    buffet de quem chama os itens comprados, as fichas e os materiais
--    escolhidos na biblioteca. A ficha vem com o passo a passo e os
--    componentes, e cada componente passa a apontar para a CÓPIA DO BUFFET do
--    item ou do preparo: a que ele já tem (mesma `origem_id`) ou uma nova,
--    feita aqui mesmo, com os preparos de dentro dos preparos até o fim. O
--    material vem sem foto, sem quantidade e sem observações: o navegador
--    copia o arquivo da foto e chama `cad_usar_foto_copiada`.
--
-- 3. `cad_trazer_mudanca(p_tipo, p_id, p_usar_custo)`: quando a Regra 3 mudou
--    o registro da biblioteca (`versao` maior que a `origem_versao` da cópia),
--    traz os campos para a cópia do buffet e grava a versão nova. Nunca traz
--    observações, `ativo` nem fornecedores; no Acervo nunca traz a quantidade
--    nem o fator de locação. O custo é do buffet: o bloco de custo (item:
--    preço, embalagem e unidade; material: preço de compra) só vem quando o
--    preço do buffet ainda é o de base, quando ele está sem preço, ou quando
--    ele escolheu "Usar o da Regra 3" (`p_usar_custo`). A foto só vem quando a
--    do buffet veio da Regra 3 (nula, ou o arquivo começa com `r3-`).
--
-- 4. `cad_manter_o_meu(p_tipo, p_ids)`: só grava a versão atual da biblioteca
--    na cópia ("já vi"); o aviso some até a próxima mudança.
--
-- 5. `cad_usar_foto_copiada(p_id, p_caminho)`: grava o caminho da foto que o
--    navegador acabou de copiar para a pasta do buffet.
--
-- Todas rodam com a permissão de quem chama (`security invoker`): as políticas
-- de hoje continuam sendo a porta (o buffet lê a biblioteca e escreve só no
-- dele). O admin da Regra 3 tem empresa e passa pelas políticas, então cada
-- função o recusa de propósito com `private.e_admin()`.
--
-- Só acrescenta: nenhuma coluna, gatilho ou política existente muda. Os
-- índices novos entram em tabelas que já existem; com os buffets ainda sem
-- cópia nenhuma, nenhuma linha atrapalha (o bloco $pre$ confere).
set local lock_timeout = '5s';

do $pre$
declare _falta text[] := '{}';
begin
  if to_regprocedure('private.empresa_produtos()') is null then
    _falta := _falta || '20261013150000_produtos_e_precos (private.empresa_produtos)'::text;
  end if;
  if to_regprocedure('private.e_admin()') is null then
    _falta := _falta || '20260803140000_crm_admin_ve_todos (private.e_admin)'::text;
  end if;
  if to_regprocedure('private.pode_editar_crm()') is null then
    _falta := _falta || '20260803120000_crm_fundacao_empresa (private.pode_editar_crm)'::text;
  end if;
  if to_regclass('public.cad_item') is null then
    _falta := _falta || '20261124120000_cadastro_itens (public.cad_item)'::text;
  end if;
  if to_regclass('public.cad_ficha') is null or to_regclass('public.cad_ficha_componente') is null then
    _falta := _falta || '20261126120000_cadastro_fichas (public.cad_ficha, public.cad_ficha_componente)'::text;
  end if;
  if to_regclass('public.cad_acervo') is null then
    _falta := _falta || '20261127120000_cadastro_acervo (public.cad_acervo)'::text;
  end if;
  if cardinality(_falta) > 0 then
    raise exception 'Aplique antes: %', array_to_string(_falta, '; ');
  end if;

  -- O índice único não entra se um buffet já tem duas cópias do mesmo registro.
  if exists (select 1 from public.cad_item where empresa_id is not null and origem_id is not null
              group by empresa_id, origem_id having count(*) > 1)
     or exists (select 1 from public.cad_ficha where empresa_id is not null and origem_id is not null
                 group by empresa_id, origem_id having count(*) > 1)
     or exists (select 1 from public.cad_acervo where empresa_id is not null and origem_id is not null
                 group by empresa_id, origem_id having count(*) > 1) then
    raise exception 'Há buffet com duas cópias do mesmo registro da biblioteca (mesma origem_id) em cad_item, cad_ficha ou cad_acervo: junte as cópias antes de aplicar.';
  end if;
end
$pre$;

-- ════════════════════════════════════════════════════════════════════════════
-- 1. Uma cópia por buffet e origem
-- ════════════════════════════════════════════════════════════════════════════
-- Também é o alvo do `on conflict` das cópias abaixo. A biblioteca
-- (empresa_id nulo) e o que o buffet criou do zero (origem_id nulo) ficam de
-- fora.
create unique index if not exists uq_cad_item_buffet_origem
  on public.cad_item (empresa_id, origem_id) where empresa_id is not null and origem_id is not null;
create unique index if not exists uq_cad_ficha_buffet_origem
  on public.cad_ficha (empresa_id, origem_id) where empresa_id is not null and origem_id is not null;
create unique index if not exists uq_cad_acervo_buffet_origem
  on public.cad_acervo (empresa_id, origem_id) where empresa_id is not null and origem_id is not null;

-- ════════════════════════════════════════════════════════════════════════════
-- 2. Copiar da biblioteca
-- ════════════════════════════════════════════════════════════════════════════
-- Recebe os ids DA BIBLIOTECA escolhidos (qualquer lista pode vir vazia ou
-- nula). Devolve:
--   copiados = quantos dos escolhidos foram copiados agora;
--   ja_tinha = quantos dos escolhidos o buffet já tinha (mesma origem_id);
--   junto    = quantos itens e preparos vieram junto, por uma ficha usar;
--   acervo   = os materiais novos do buffet, com a foto da biblioteca que o
--              navegador deve copiar (nula quando o material não tem foto).
--
-- A ordem importa por causa dos gatilhos dos componentes (o preparo de uma
-- linha precisa existir e ser `tipo = 'preparo'`): primeiro os itens, depois
-- os preparos que vêm junto (os mais fundos primeiro), depois as fichas
-- escolhidas, e só então os componentes, quando todas as cópias já existem.
-- Por fim o acervo, que não depende de nada.
--
-- Ficha que o buffet já tem não muda, nem os componentes dela: cada uma tem o
-- próprio aviso de mudança. Por isso a busca dos preparos só desce pelas
-- fichas que vão nascer agora.
create or replace function public.cad_copiar_da_biblioteca(p_itens uuid[], p_fichas uuid[], p_acervo uuid[])
returns jsonb
language plpgsql security invoker
set search_path to 'public'
as $$
declare
  v_empresa       uuid;
  v_itens         uuid[];
  v_fichas        uuid[];
  v_acervo_ids    uuid[];
  -- As fichas que vão nascer (as escolhidas que faltam e os preparos delas), dos mais fundos para os de cima.
  v_arvore        uuid[];
  -- Os preparos que vêm junto: os da árvore que não foram escolhidos.
  v_junto_fichas  uuid[];
  -- Os itens escolhidos e os que as fichas novas usam.
  v_todos_itens   uuid[];
  -- As fichas do buffet criadas agora (só elas ganham componentes aqui).
  v_fichas_novas  uuid[] := '{}';
  v_novas         uuid[];
  v_n             integer;
  v_m             integer;
  v_copiados      integer := 0;
  v_ja_tinha      integer := 0;
  v_junto         integer := 0;
  v_acervo        jsonb := '[]'::jsonb;
begin
  v_empresa := private.empresa_produtos();
  -- O admin da Regra 3 tem empresa: recusado de propósito, não pela falta dela.
  if v_empresa is null or coalesce(private.e_admin(), false) then
    -- texto do banco
    raise exception 'Só um buffet copia da biblioteca.' using errcode = 'insufficient_privilege';
  end if;
  if not coalesce(private.pode_editar_crm(), false) then
    -- texto do banco
    raise exception 'Seu perfil não pode alterar o cadastro.' using errcode = 'insufficient_privilege';
  end if;

  -- Um de cada vez por buffet: duas abas copiando juntas esperam uma a outra.
  perform pg_advisory_xact_lock(hashtext('cad_biblioteca:' || v_empresa::text));

  -- Os escolhidos, sem repetição e sem nulos.
  v_itens      := array(select distinct x from unnest(coalesce(p_itens, '{}'::uuid[])) as x where x is not null);
  v_fichas     := array(select distinct x from unnest(coalesce(p_fichas, '{}'::uuid[])) as x where x is not null);
  v_acervo_ids := array(select distinct x from unnest(coalesce(p_acervo, '{}'::uuid[])) as x where x is not null);

  -- Só registros da biblioteca (e que quem chama enxerga).
  if (select count(*) from public.cad_item b where b.id = any(v_itens) and b.empresa_id is null) <> cardinality(v_itens)
     or (select count(*) from public.cad_ficha b where b.id = any(v_fichas) and b.empresa_id is null) <> cardinality(v_fichas)
     or (select count(*) from public.cad_acervo b where b.id = any(v_acervo_ids) and b.empresa_id is null) <> cardinality(v_acervo_ids) then
    -- texto do banco
    raise exception 'Algum item escolhido não está na biblioteca da Regra 3.' using errcode = 'invalid_parameter_value';
  end if;

  -- As fichas que vão nascer: as escolhidas que o buffet ainda não tem e, de
  -- cada uma, os preparos que ela usa e que o buffet também não tem, até o fim
  -- (preparo dentro de preparo). `nivel` é a profundidade; o mesmo preparo em
  -- dois lugares fica com a maior. O limite de 50 níveis só existe para uma
  -- biblioteca com ciclo (A usa B, B usa A) não rodar para sempre.
  with recursive arvore(id, nivel) as (
    select b.id, 0
      from public.cad_ficha b
     where b.id = any(v_fichas) and b.empresa_id is null
       and not exists (select 1 from public.cad_ficha j where j.empresa_id = v_empresa and j.origem_id = b.id)
    union
    select c.preparo_id, a.nivel + 1
      from arvore a
      join public.cad_ficha_componente c on c.ficha_id = a.id
     where c.preparo_id is not null and a.nivel < 50
       and not exists (select 1 from public.cad_ficha j where j.empresa_id = v_empresa and j.origem_id = c.preparo_id)
  )
  select coalesce(array_agg(t.id order by t.nivel desc), '{}'::uuid[])
    into v_arvore
    from (select id, max(nivel) as nivel from arvore group by id) t;

  v_junto_fichas := array(
    select u.id from unnest(v_arvore) with ordinality as u(id, n)
     where not (u.id = any(v_fichas))
     order by u.n);

  v_todos_itens := array(
    select x from unnest(v_itens) as x
    union
    select c.item_id from public.cad_ficha_componente c
     where c.ficha_id = any(v_arvore) and c.item_id is not null);

  -- ── 1. Itens comprados ──────────────────────────────────────────────────
  -- Os campos copiáveis (os do gatilho de versão), com a origem e a versão.
  -- Fora: observações (vazias), fornecedores (nenhum), legado_produto_id.
  -- Preço da biblioteca é preço de base da Regra 3, mesmo sem fonte guardada;
  -- sem preço, fonte e data ficam vazias.
  with novos as (
    insert into public.cad_item (
      empresa_id, tipo, codigo, nome, categoria, subcategoria, unidade, fc, tipo_embalagem, preco_embalagem,
      quantidade_embalagem, preco_base_fonte, preco_base_data, marca, codigo_barras, ativo, origem_id, origem_versao
    )
    select v_empresa, b.tipo, b.codigo, b.nome, b.categoria, b.subcategoria, b.unidade, b.fc, b.tipo_embalagem,
           b.preco_embalagem, b.quantidade_embalagem,
           case when b.preco_embalagem is null then null else coalesce(b.preco_base_fonte, 'Regra 3') end,
           case when b.preco_embalagem is null then null else coalesce(b.preco_base_data, current_date) end,
           b.marca, b.codigo_barras, true, b.id, b.versao
      from public.cad_item b
     where b.id = any(v_todos_itens) and b.empresa_id is null
    on conflict (empresa_id, origem_id) where empresa_id is not null and origem_id is not null do nothing
    returning origem_id
  )
  select count(*) filter (where origem_id = any(v_itens)),
         count(*) filter (where not (origem_id = any(v_itens)))
    into v_n, v_m
    from novos;
  v_copiados := v_copiados + v_n;
  v_ja_tinha := v_ja_tinha + cardinality(v_itens) - v_n;
  v_junto    := v_junto + v_m;

  -- ── 2. Preparos que vêm junto (os mais fundos primeiro) ─────────────────
  -- Os campos copiáveis da ficha e o passo a passo. Fora: observações e
  -- legado_receita_id.
  with novas as (
    insert into public.cad_ficha (
      empresa_id, tipo, nome, categoria, descricao, rendimento_quantidade, rendimento_unidade, porcao_quantidade,
      fator_correcao, passos, estimada, custo_informado, ativo, origem_id, origem_versao
    )
    select v_empresa, b.tipo, b.nome, b.categoria, b.descricao, b.rendimento_quantidade, b.rendimento_unidade,
           b.porcao_quantidade, b.fator_correcao, b.passos, b.estimada, b.custo_informado, true, b.id, b.versao
      from unnest(v_junto_fichas) with ordinality as u(id, n)
      join public.cad_ficha b on b.id = u.id and b.empresa_id is null
     order by u.n
    on conflict (empresa_id, origem_id) where empresa_id is not null and origem_id is not null do nothing
    returning id
  )
  select coalesce(array_agg(id), '{}'::uuid[]), count(*) into v_novas, v_n from novas;
  v_fichas_novas := v_fichas_novas || v_novas;
  v_junto        := v_junto + v_n;

  -- ── 3. As fichas escolhidas ─────────────────────────────────────────────
  with novas as (
    insert into public.cad_ficha (
      empresa_id, tipo, nome, categoria, descricao, rendimento_quantidade, rendimento_unidade, porcao_quantidade,
      fator_correcao, passos, estimada, custo_informado, ativo, origem_id, origem_versao
    )
    select v_empresa, b.tipo, b.nome, b.categoria, b.descricao, b.rendimento_quantidade, b.rendimento_unidade,
           b.porcao_quantidade, b.fator_correcao, b.passos, b.estimada, b.custo_informado, true, b.id, b.versao
      from unnest(v_fichas) with ordinality as u(id, n)
      join public.cad_ficha b on b.id = u.id and b.empresa_id is null
     order by u.n
    on conflict (empresa_id, origem_id) where empresa_id is not null and origem_id is not null do nothing
    returning id
  )
  select coalesce(array_agg(id), '{}'::uuid[]), count(*) into v_novas, v_n from novas;
  v_fichas_novas := v_fichas_novas || v_novas;
  v_copiados     := v_copiados + v_n;
  v_ja_tinha     := v_ja_tinha + cardinality(v_fichas) - v_n;

  -- ── 4. Os componentes das fichas novas ──────────────────────────────────
  -- Cada linha da ficha da biblioteca vira uma linha da cópia, apontando para
  -- a cópia do buffet do item ou do preparo (o índice único garante que há no
  -- máximo uma). Todas as cópias já existem neste ponto; se faltar alguma
  -- (biblioteca com ciclo mais fundo que 50 níveis), recusa com mensagem clara
  -- em vez de gravar uma linha que aponte para a biblioteca.
  if exists (
    select 1
      from public.cad_ficha nf
      join public.cad_ficha_componente c on c.ficha_id = nf.origem_id
     where nf.id = any(v_fichas_novas)
       and ((c.item_id is not null and not exists (
               select 1 from public.cad_item i where i.empresa_id = v_empresa and i.origem_id = c.item_id))
         or (c.preparo_id is not null and not exists (
               select 1 from public.cad_ficha p where p.empresa_id = v_empresa and p.origem_id = c.preparo_id)))
  ) then
    -- texto do banco
    raise exception 'Não deu para copiar um item ou preparo que a ficha usa.' using errcode = 'foreign_key_violation';
  end if;

  insert into public.cad_ficha_componente (ficha_id, ordem, item_id, preparo_id, quantidade, unidade)
  select nf.id, c.ordem, mi.id, mp.id, c.quantidade, c.unidade
    from public.cad_ficha nf
    join public.cad_ficha_componente c on c.ficha_id = nf.origem_id
    left join public.cad_item mi on mi.empresa_id = v_empresa and mi.origem_id = c.item_id
    left join public.cad_ficha mp on mp.empresa_id = v_empresa and mp.origem_id = c.preparo_id
   where nf.id = any(v_fichas_novas)
   order by nf.id, c.ordem;

  -- ── 5. Acervo ───────────────────────────────────────────────────────────
  -- Os campos copiáveis, com o fator de locação da biblioteca como ponto de
  -- partida. Ficam vazios (fora da lista de colunas): a quantidade (é quantas
  -- unidades o buffet tem), a foto (o navegador copia o arquivo e grava com
  -- cad_usar_foto_copiada) e as observações.
  with novos as (
    insert into public.cad_acervo (
      empresa_id, nome, subcategoria, preco_compra, fator_locacao_pct, cor, material, medidas, diametro_cm, volume_l,
      preco_base_fonte, preco_base_data, ativo, origem_id, origem_versao
    )
    select v_empresa, b.nome, b.subcategoria, b.preco_compra, b.fator_locacao_pct, b.cor, b.material, b.medidas,
           b.diametro_cm, b.volume_l,
           case when b.preco_compra is null then null else coalesce(b.preco_base_fonte, 'Regra 3') end,
           case when b.preco_compra is null then null else coalesce(b.preco_base_data, current_date) end,
           true, b.id, b.versao
      from public.cad_acervo b
     where b.id = any(v_acervo_ids) and b.empresa_id is null
    on conflict (empresa_id, origem_id) where empresa_id is not null and origem_id is not null do nothing
    returning id, origem_id
  )
  select count(*),
         coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'foto_da_biblioteca', b.foto_caminho)), '[]'::jsonb)
    into v_n, v_acervo
    from novos n
    join public.cad_acervo b on b.id = n.origem_id;
  v_copiados := v_copiados + v_n;
  v_ja_tinha := v_ja_tinha + cardinality(v_acervo_ids) - v_n;

  return jsonb_build_object('copiados', v_copiados, 'ja_tinha', v_ja_tinha, 'junto', v_junto, 'acervo', v_acervo);
end;
$$;
revoke execute on function public.cad_copiar_da_biblioteca(uuid[], uuid[], uuid[]) from public, anon;
grant execute on function public.cad_copiar_da_biblioteca(uuid[], uuid[], uuid[]) to authenticated;

-- ════════════════════════════════════════════════════════════════════════════
-- 3. Trazer a mudança
-- ════════════════════════════════════════════════════════════════════════════
-- `p_tipo` = 'item' | 'ficha' | 'acervo'; `p_id` = o registro DO BUFFET (a
-- cópia). Só age na cópia do buffet de quem chama cuja origem ainda está na
-- biblioteca. Se a biblioteca não tem versão nova, não muda nada (dois cliques
-- seguidos não fazem mal).
--
-- O custo é do buffet (v_custo): o bloco de custo vem quando o preço do buffet
-- é de base (`preco_base_fonte` preenchida), quando ele está sem preço, ou com
-- "Usar o da Regra 3" (`p_usar_custo`). Fora disso o preço e a embalagem dele
-- ficam. Quando vem, a biblioteca sem preço deixa o buffet sem preço; com
-- preço, ele é de base da Regra 3 (fonte "Regra 3" e a data de hoje quando a
-- biblioteca não guardou).
--
-- Devolve { foto_da_biblioteca, foto_antiga }, preenchidas só no Acervo e só
-- quando a tela deve copiar a foto nova da biblioteca (e depois apagar a
-- antiga). A foto nova não é gravada aqui: o navegador copia o arquivo para a
-- pasta do buffet e chama cad_usar_foto_copiada.
create or replace function public.cad_trazer_mudanca(p_tipo text, p_id uuid, p_usar_custo boolean default false)
returns jsonb
language plpgsql security invoker
set search_path to 'public'
as $$
declare
  v_empresa     uuid;
  -- A ficha da biblioteca de que a cópia veio.
  v_origem      uuid;
  -- A biblioteca tem versão nova?
  v_mudou       boolean;
  -- O bloco de custo vem junto?
  v_custo       boolean;
  v_foto_meu    text;
  v_foto_bib    text;
  -- O nome do arquivo da foto do buffet, sem a pasta.
  v_base_meu    text;
  v_foto_nova   text;
  v_foto_antiga text;
  v_apagar_foto boolean := false;
begin
  v_empresa := private.empresa_produtos();
  -- O admin da Regra 3 tem empresa: recusado de propósito, não pela falta dela.
  if v_empresa is null or coalesce(private.e_admin(), false) then
    -- texto do banco
    raise exception 'Só um buffet traz a mudança da biblioteca.' using errcode = 'insufficient_privilege';
  end if;
  p_usar_custo := coalesce(p_usar_custo, false);

  -- A mesma fila da cópia: trazer uma ficha pode copiar o que falta.
  perform pg_advisory_xact_lock(hashtext('cad_biblioteca:' || v_empresa::text));

  if p_tipo = 'item' then
    select (m.origem_versao is null or b.versao > m.origem_versao),
           (p_usar_custo or m.preco_base_fonte is not null or m.preco_embalagem is null)
      into v_mudou, v_custo
      from public.cad_item m
      join public.cad_item b on b.id = m.origem_id and b.empresa_id is null
     where m.id = p_id and m.empresa_id = v_empresa
       for update of m;
    if not found then
      -- texto do banco
      raise exception 'Item não encontrado ou sem permissão.' using errcode = 'insufficient_privilege';
    end if;

    if v_mudou then
      -- Fora: observações, ativo, fornecedores, legado_produto_id. O preço, a
      -- embalagem e a unidade andam juntos (o preço é da embalagem naquela unidade).
      update public.cad_item m set
        tipo                 = b.tipo,
        codigo               = b.codigo,
        nome                 = b.nome,
        categoria            = b.categoria,
        subcategoria         = b.subcategoria,
        fc                   = b.fc,
        marca                = b.marca,
        codigo_barras        = b.codigo_barras,
        unidade              = case when v_custo then b.unidade else m.unidade end,
        preco_embalagem      = case when v_custo then b.preco_embalagem else m.preco_embalagem end,
        quantidade_embalagem = case when v_custo then b.quantidade_embalagem else m.quantidade_embalagem end,
        tipo_embalagem       = case when v_custo then b.tipo_embalagem else m.tipo_embalagem end,
        preco_base_fonte     = case when not v_custo then m.preco_base_fonte
                                    when b.preco_embalagem is null then null
                                    else coalesce(b.preco_base_fonte, 'Regra 3') end,
        preco_base_data      = case when not v_custo then m.preco_base_data
                                    when b.preco_embalagem is null then null
                                    else coalesce(b.preco_base_data, current_date) end,
        origem_versao        = b.versao
      from public.cad_item b
     where m.id = p_id and b.id = m.origem_id;
    end if;

  elsif p_tipo = 'ficha' then
    select m.origem_id, (m.origem_versao is null or b.versao > m.origem_versao)
      into v_origem, v_mudou
      from public.cad_ficha m
      join public.cad_ficha b on b.id = m.origem_id and b.empresa_id is null
     where m.id = p_id and m.empresa_id = v_empresa
       for update of m;
    if not found then
      -- texto do banco
      raise exception 'Ficha não encontrada ou sem permissão.' using errcode = 'insufficient_privilege';
    end if;

    if v_mudou then
      -- 1. O buffet passa a ter cópia de tudo o que a ficha da biblioteca usa
      --    hoje: o que ele já tem fica como está (cada um tem o próprio
      --    aviso); o que falta é copiado, com os preparos de dentro dos
      --    preparos.
      perform public.cad_copiar_da_biblioteca(
        array(select c.item_id from public.cad_ficha_componente c where c.ficha_id = v_origem and c.item_id is not null),
        array(select c.preparo_id from public.cad_ficha_componente c where c.ficha_id = v_origem and c.preparo_id is not null),
        null);

      if exists (
        select 1 from public.cad_ficha_componente c
         where c.ficha_id = v_origem
           and ((c.item_id is not null and not exists (
                   select 1 from public.cad_item i where i.empresa_id = v_empresa and i.origem_id = c.item_id))
             or (c.preparo_id is not null and not exists (
                   select 1 from public.cad_ficha p where p.empresa_id = v_empresa and p.origem_id = c.preparo_id)))
      ) then
        -- texto do banco
        raise exception 'Não deu para copiar um item ou preparo que a ficha usa.' using errcode = 'foreign_key_violation';
      end if;

      -- 2. Os campos e o passo a passo. Fora: observações, ativo, legado_receita_id.
      update public.cad_ficha m set
        tipo                  = b.tipo,
        nome                  = b.nome,
        categoria             = b.categoria,
        descricao             = b.descricao,
        rendimento_quantidade = b.rendimento_quantidade,
        rendimento_unidade    = b.rendimento_unidade,
        porcao_quantidade     = b.porcao_quantidade,
        fator_correcao        = b.fator_correcao,
        passos                = b.passos,
        estimada              = b.estimada,
        custo_informado       = b.custo_informado,
        origem_versao         = b.versao
      from public.cad_ficha b
     where m.id = p_id and b.id = m.origem_id;

      -- 3. Os componentes como um bloco: saem os do buffet, entram os da
      --    biblioteca, apontando para as cópias do buffet.
      delete from public.cad_ficha_componente where ficha_id = p_id;
      insert into public.cad_ficha_componente (ficha_id, ordem, item_id, preparo_id, quantidade, unidade)
      select p_id, c.ordem, mi.id, mp.id, c.quantidade, c.unidade
        from public.cad_ficha_componente c
        left join public.cad_item mi on mi.empresa_id = v_empresa and mi.origem_id = c.item_id
        left join public.cad_ficha mp on mp.empresa_id = v_empresa and mp.origem_id = c.preparo_id
       where c.ficha_id = v_origem
       order by c.ordem;
    end if;

  elsif p_tipo = 'acervo' then
    select (m.origem_versao is null or b.versao > m.origem_versao),
           (p_usar_custo or m.preco_base_fonte is not null or m.preco_compra is null),
           m.foto_caminho, b.foto_caminho
      into v_mudou, v_custo, v_foto_meu, v_foto_bib
      from public.cad_acervo m
      join public.cad_acervo b on b.id = m.origem_id and b.empresa_id is null
     where m.id = p_id and m.empresa_id = v_empresa
       for update of m;
    if not found then
      -- texto do banco
      raise exception 'Material não encontrado ou sem permissão.' using errcode = 'insufficient_privilege';
    end if;

    if v_mudou then
      -- A foto: só mexe se a do buffet veio da Regra 3 (nula, ou o arquivo
      -- começa com 'r3-', o nome que a cópia dá). A foto que o buffet subiu é
      -- dele e fica. A cópia se chama 'r3-' + o nome do arquivo da biblioteca:
      -- nome igual = a mesma foto, nada a fazer.
      v_base_meu := regexp_replace(coalesce(v_foto_meu, ''), '^.*/', '');
      if v_foto_meu is null or starts_with(v_base_meu, 'r3-') then
        if v_foto_bib is null then
          -- A Regra 3 tirou a foto: a cópia sai também.
          if v_foto_meu is not null then
            v_foto_antiga := v_foto_meu;
            v_apagar_foto := true;
          end if;
        elsif v_foto_meu is null or 'r3-' || regexp_replace(v_foto_bib, '^.*/', '') <> v_base_meu then
          -- Foto nova na biblioteca: a tela copia e grava; depois apaga a antiga.
          v_foto_nova   := v_foto_bib;
          v_foto_antiga := v_foto_meu;
        end if;
      end if;

      -- Fora: quantidade e fator de locação (do buffet), observações, ativo.
      update public.cad_acervo m set
        nome             = b.nome,
        subcategoria     = b.subcategoria,
        cor              = b.cor,
        material         = b.material,
        medidas          = b.medidas,
        diametro_cm      = b.diametro_cm,
        volume_l         = b.volume_l,
        preco_compra     = case when v_custo then b.preco_compra else m.preco_compra end,
        preco_base_fonte = case when not v_custo then m.preco_base_fonte
                                when b.preco_compra is null then null
                                else coalesce(b.preco_base_fonte, 'Regra 3') end,
        preco_base_data  = case when not v_custo then m.preco_base_data
                                when b.preco_compra is null then null
                                else coalesce(b.preco_base_data, current_date) end,
        foto_caminho     = case when v_apagar_foto then null else m.foto_caminho end,
        origem_versao    = b.versao
      from public.cad_acervo b
     where m.id = p_id and b.id = m.origem_id;
    end if;

  else
    -- texto do banco
    raise exception 'Tipo inválido: use item, ficha ou acervo.' using errcode = 'invalid_parameter_value';
  end if;

  return jsonb_build_object('foto_da_biblioteca', v_foto_nova, 'foto_antiga', v_foto_antiga);
end;
$$;
revoke execute on function public.cad_trazer_mudanca(text, uuid, boolean) from public, anon;
grant execute on function public.cad_trazer_mudanca(text, uuid, boolean) to authenticated;

-- ════════════════════════════════════════════════════════════════════════════
-- 4. Manter o meu
-- ════════════════════════════════════════════════════════════════════════════
-- Só grava a versão atual da biblioteca nas cópias do buffet escolhidas que
-- estão atrás dela; nenhum outro campo muda. Devolve quantas marcou.
create or replace function public.cad_manter_o_meu(p_tipo text, p_ids uuid[])
returns integer
language plpgsql security invoker
set search_path to 'public'
as $$
declare
  v_empresa uuid;
  v_n       integer := 0;
begin
  v_empresa := private.empresa_produtos();
  -- O admin da Regra 3 tem empresa: recusado de propósito, não pela falta dela.
  if v_empresa is null or coalesce(private.e_admin(), false) then
    -- texto do banco
    raise exception 'Só um buffet marca o aviso como visto.' using errcode = 'insufficient_privilege';
  end if;

  if p_tipo = 'item' then
    update public.cad_item m set origem_versao = b.versao
      from public.cad_item b
     where m.id = any(p_ids) and m.empresa_id = v_empresa
       and b.id = m.origem_id and b.empresa_id is null
       and (m.origem_versao is null or b.versao > m.origem_versao);
    get diagnostics v_n = row_count;
  elsif p_tipo = 'ficha' then
    update public.cad_ficha m set origem_versao = b.versao
      from public.cad_ficha b
     where m.id = any(p_ids) and m.empresa_id = v_empresa
       and b.id = m.origem_id and b.empresa_id is null
       and (m.origem_versao is null or b.versao > m.origem_versao);
    get diagnostics v_n = row_count;
  elsif p_tipo = 'acervo' then
    update public.cad_acervo m set origem_versao = b.versao
      from public.cad_acervo b
     where m.id = any(p_ids) and m.empresa_id = v_empresa
       and b.id = m.origem_id and b.empresa_id is null
       and (m.origem_versao is null or b.versao > m.origem_versao);
    get diagnostics v_n = row_count;
  else
    -- texto do banco
    raise exception 'Tipo inválido: use item, ficha ou acervo.' using errcode = 'invalid_parameter_value';
  end if;

  return v_n;
end;
$$;
revoke execute on function public.cad_manter_o_meu(text, uuid[]) from public, anon;
grant execute on function public.cad_manter_o_meu(text, uuid[]) to authenticated;

-- ════════════════════════════════════════════════════════════════════════════
-- 5. A foto copiada
-- ════════════════════════════════════════════════════════════════════════════
-- Depois de copiar o arquivo de `regra3/` para `<empresa_id>/r3-<nome>`, o
-- navegador grava o caminho novo no material do buffet. Só no material do
-- buffet de quem chama e só com um caminho da pasta dele.
create or replace function public.cad_usar_foto_copiada(p_id uuid, p_caminho text)
returns void
language plpgsql security invoker
set search_path to 'public'
as $$
declare
  v_empresa uuid;
begin
  v_empresa := private.empresa_produtos();
  -- O admin da Regra 3 tem empresa: recusado de propósito, não pela falta dela.
  if v_empresa is null or coalesce(private.e_admin(), false) then
    -- texto do banco
    raise exception 'Só um buffet usa a foto copiada.' using errcode = 'insufficient_privilege';
  end if;
  if p_caminho is null or split_part(p_caminho, '/', 1) <> v_empresa::text then
    -- texto do banco
    raise exception 'A foto precisa estar na pasta do seu buffet.' using errcode = 'invalid_parameter_value';
  end if;

  update public.cad_acervo set foto_caminho = p_caminho where id = p_id and empresa_id = v_empresa;
  if not found then
    -- texto do banco
    raise exception 'Material não encontrado ou sem permissão.' using errcode = 'insufficient_privilege';
  end if;
end;
$$;
revoke execute on function public.cad_usar_foto_copiada(uuid, text) from public, anon;
grant execute on function public.cad_usar_foto_copiada(uuid, text) to authenticated;

notify pgrst, 'reload schema';

-- Conferência (rodar à mão):
-- select indexname from pg_indexes
--  where indexname in ('uq_cad_item_buffet_origem', 'uq_cad_ficha_buffet_origem', 'uq_cad_acervo_buffet_origem');  -- 3
-- select proname, prosecdef from pg_proc
--  where proname in ('cad_copiar_da_biblioteca', 'cad_trazer_mudanca', 'cad_manter_o_meu', 'cad_usar_foto_copiada');
--  -- 4, todas com prosecdef = false (invoker)
-- Como admin da Regra 3 (tem empresa; recusado por private.e_admin()):
-- select public.cad_copiar_da_biblioteca('{}', '{}', '{}');
--  -- erro 'Só um buffet copia da biblioteca.'
-- Idem cad_trazer_mudanca / cad_manter_o_meu / cad_usar_foto_copiada (erro 'Só um buffet ...').

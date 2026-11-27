-- Cadastro de itens (passo 3): a tabela nova `cad_acervo` e o bucket `acervo-fotos`.
--
-- Aplicar o arquivo inteiro numa transação só (no SQL Editor, de uma vez): ou entra tudo ou nada.
--
-- O que guardam: o ACERVO DE MATERIAIS do buffet (pratos, copos, taças,
-- bandejas, equipamentos, tecidos...), os itens de locação, com o preço de
-- COMPRA e o fator de locação, e a foto opcional de cada material.
--
-- Decisões do dono (26/11/2026):
--
-- 1. A lista é da Regra 3 E do buffet, como em `cad_item`. `empresa_id` nulo é
--    a BIBLIOTECA da Regra 3, que todo buffet com a funcionalidade `produtos`
--    enxerga e só o admin edita. Com `empresa_id` preenchido o material é só
--    daquele buffet. O material não muda de dono, nem pelo admin: a foto dele
--    mora na pasta do dono.
--
-- 2. A cópia de um material da biblioteca guarda de onde veio (`origem_id`) e
--    em que versão (`origem_versao`). Quando a Regra 3 corrige um campo
--    copiável, a `versao` do material da biblioteca sobe sozinha (gatilho
--    abaixo). Não sobem a versão: `ativo`, `observacoes`, `atualizado_em`,
--    `criado_em`, `versao`, `id` e `origem_*`.
--
-- 3. O preço guardado é o de COMPRA (`preco_compra`); o preço de locação é
--    conta do código (compra × `fator_locacao_pct` / 100). Sem preço =
--    `preco_compra` nulo. Preço de base da Regra 3 = `preco_base_fonte` e
--    `preco_base_data` preenchidos.
--
-- 4. A foto é opcional: `foto_caminho` é o caminho no bucket privado
--    `acervo-fotos` (até 5 MB, só jpg, png e webp). Cada dono tem a sua pasta:
--    `<empresa_id>/...` para o buffet e `regra3/...` para a biblioteca, no
--    mesmo desenho do bucket `propostas`. O buffet lê e escreve na pasta dele
--    (escreve com permissão de editar); a pasta `regra3` é lida por quem tem a
--    funcionalidade `produtos` e escrita só pelo admin; o admin lê tudo.
--
-- 5. Só acrescenta: nenhuma tabela existente (`prod_*`, `prec_*`, `dim_*`,
--    `cad_item*`, `cad_ficha*`, `cardapio_*`) é alterada aqui.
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
  if to_regclass('public.empresa') is null then
    _falta := _falta || 'schema base (public.empresa)'::text;
  end if;
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null
     or to_regprocedure('storage.foldername(text)') is null then
    _falta := _falta || 'o Storage do Supabase (storage.buckets, storage.objects, storage.foldername)'::text;
  end if;
  if cardinality(_falta) > 0 then
    raise exception 'Aplique antes: %', array_to_string(_falta, '; ');
  end if;
end
$pre$;

-- ════════════════════════════════════════════════════════════════════════════
-- 1. Materiais
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.cad_acervo (
  id                uuid primary key default gen_random_uuid(),
  -- NULL = biblioteca da Regra 3 (todo buffet vê, só o admin edita).
  empresa_id        uuid references public.empresa(id) on delete restrict,
  nome              text not null,
  -- Uma das subcategorias da tela ou uma livre ("Outra...").
  subcategoria      text not null,
  -- O valor pago por uma unidade. NULL = sem preço.
  preco_compra      numeric,
  -- O preço de locação é compra × fator / 100 (12 = 12% do preço de compra).
  fator_locacao_pct numeric not null,
  cor               text,
  material          text,
  -- As medidas como vieram ("30 x 20 cm"); o diâmetro e o volume, em número.
  medidas           text,
  diametro_cm       numeric,
  volume_l          numeric,
  -- Quantas unidades o buffet tem (informativo). NULL = não informado.
  quantidade        integer,
  -- Caminho no bucket acervo-fotos (<empresa_id>/... ou regra3/...). NULL = sem foto.
  foto_caminho      text,
  -- Fonte e data preenchidas = preço de base da Regra 3.
  preco_base_fonte  text,
  preco_base_data   date,
  observacoes       text,
  ativo             boolean not null default true,
  -- Sobe sozinha na biblioteca quando um campo copiável muda.
  versao            integer not null default 1,
  -- Material copiado da biblioteca: de qual material e em que versão dele.
  origem_id         uuid references public.cad_acervo(id) on delete set null,
  origem_versao     integer,
  criado_em         timestamptz not null default now(),
  atualizado_em     timestamptz not null default now(),
  constraint cad_acervo_nome_check         check (btrim(nome) <> ''),
  constraint cad_acervo_subcategoria_check check (btrim(subcategoria) <> ''),
  constraint cad_acervo_preco_check        check (preco_compra is null or preco_compra > 0),
  constraint cad_acervo_fator_check        check (fator_locacao_pct > 0),
  constraint cad_acervo_diametro_check     check (diametro_cm is null or diametro_cm > 0),
  constraint cad_acervo_volume_check       check (volume_l is null or volume_l > 0),
  constraint cad_acervo_quantidade_check   check (quantidade is null or quantidade >= 0)
);

comment on table public.cad_acervo is
  'Acervo de materiais de locação (pratos, copos, bandejas, equipamentos, tecidos) com preço de compra, fator de locação e foto opcional (bucket acervo-fotos). empresa_id nulo = biblioteca da Regra 3, vista por todo buffet com a funcionalidade produtos.';

-- A tela lista a biblioteca e os do buffet, agrupados por subcategoria e por nome.
create index if not exists idx_cad_acervo_lista on public.cad_acervo (empresa_id, subcategoria, nome);
-- "Há novidade na biblioteca?": acha as cópias de um material.
create index if not exists idx_cad_acervo_origem on public.cad_acervo (origem_id) where origem_id is not null;

drop trigger if exists trg_cad_acervo_touch on public.cad_acervo;
create trigger trg_cad_acervo_touch before update on public.cad_acervo
  for each row execute function public.crm_touch();

-- O material não muda de dono, nem pelo admin: a foto dele mora na pasta do
-- dono, e a cópia do buffet passaria a ser da biblioteca (ou o contrário).
create or replace function private.cad_acervo_dono_confere()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if new.empresa_id is distinct from old.empresa_id then
    -- texto do banco
    raise exception 'O material não muda de dono.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function private.cad_acervo_dono_confere() from public, anon, authenticated;

drop trigger if exists trg_cad_acervo_dono_confere on public.cad_acervo;
create trigger trg_cad_acervo_dono_confere before update on public.cad_acervo
  for each row execute function private.cad_acervo_dono_confere();

-- ════════════════════════════════════════════════════════════════════════════
-- 2. A versão do material da biblioteca
-- ════════════════════════════════════════════════════════════════════════════
-- O mesmo gatilho de cad_item: só na biblioteca (empresa_id nulo) e só quando
-- muda um campo que o buffet copia: tudo, menos ativo, observacoes,
-- atualizado_em, criado_em, versao, id e origem_*.
create or replace function private.cad_acervo_versao()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if new.empresa_id is null and (
       new.nome              is distinct from old.nome
    or new.subcategoria      is distinct from old.subcategoria
    or new.preco_compra      is distinct from old.preco_compra
    or new.fator_locacao_pct is distinct from old.fator_locacao_pct
    or new.cor               is distinct from old.cor
    or new.material          is distinct from old.material
    or new.medidas           is distinct from old.medidas
    or new.diametro_cm       is distinct from old.diametro_cm
    or new.volume_l          is distinct from old.volume_l
    or new.quantidade        is distinct from old.quantidade
    or new.foto_caminho      is distinct from old.foto_caminho
    or new.preco_base_fonte  is distinct from old.preco_base_fonte
    or new.preco_base_data   is distinct from old.preco_base_data
  ) then
    new.versao := old.versao + 1;
  end if;
  return new;
end;
$$;
revoke execute on function private.cad_acervo_versao() from public, anon, authenticated;

drop trigger if exists trg_cad_acervo_versao on public.cad_acervo;
create trigger trg_cad_acervo_versao before update on public.cad_acervo
  for each row execute function private.cad_acervo_versao();

-- ════════════════════════════════════════════════════════════════════════════
-- 3. RLS
-- ════════════════════════════════════════════════════════════════════════════
-- Mesmo desenho de cad_item: a porta é a funcionalidade `produtos` e
-- `private.pode_editar_crm()` responde "este perfil escreve no ERP?".
alter table public.cad_acervo enable row level security;

grant select, insert, update, delete on public.cad_acervo to authenticated;
revoke all on public.cad_acervo from anon;

-- Material: lê a biblioteca e os do próprio buffet; escreve só nos do próprio buffet.
drop policy if exists cad_leitura on public.cad_acervo;
create policy cad_leitura on public.cad_acervo for select to authenticated
  using (
    (empresa_id is null and calendario.tem_funcionalidade('produtos'))
    or empresa_id = private.empresa_produtos()
  );

drop policy if exists cad_escrita on public.cad_acervo;
create policy cad_escrita on public.cad_acervo for all to authenticated
  using (empresa_id = private.empresa_produtos() and private.pode_editar_crm())
  with check (empresa_id = private.empresa_produtos() and private.pode_editar_crm());

-- A biblioteca (empresa_id nulo) é do admin da Regra 3, que também corrige o
-- acervo dos buffets.
drop policy if exists cad_admin on public.cad_acervo;
create policy cad_admin on public.cad_acervo for all to authenticated
  using (private.e_admin()) with check (private.e_admin());

-- ════════════════════════════════════════════════════════════════════════════
-- 4. As fotos (bucket privado, uma pasta por dono)
-- ════════════════════════════════════════════════════════════════════════════
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('acervo-fotos', 'acervo-fotos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Leitura: a pasta do próprio buffet; a pasta `regra3` (biblioteca) para quem
-- tem a funcionalidade `produtos`; o admin lê tudo.
drop policy if exists acervo_fotos_leitura on storage.objects;
create policy acervo_fotos_leitura on storage.objects for select to authenticated
  using (bucket_id = 'acervo-fotos'
         and ((storage.foldername(name))[1] = private.empresa_produtos()::text
              or ((storage.foldername(name))[1] = 'regra3' and calendario.tem_funcionalidade('produtos'))
              or private.e_admin()));

-- Escrita: só na pasta do próprio buffet e com permissão de editar. A pasta
-- `regra3` não é de nenhum buffet: só o admin escreve nela (e nas dos buffets,
-- como em cad_admin).
drop policy if exists acervo_fotos_insert on storage.objects;
create policy acervo_fotos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'acervo-fotos'
         and (((storage.foldername(name))[1] = private.empresa_produtos()::text and private.pode_editar_crm()) or private.e_admin()));

drop policy if exists acervo_fotos_update on storage.objects;
create policy acervo_fotos_update on storage.objects for update to authenticated
  using (bucket_id = 'acervo-fotos'
         and (((storage.foldername(name))[1] = private.empresa_produtos()::text and private.pode_editar_crm()) or private.e_admin()));

drop policy if exists acervo_fotos_delete on storage.objects;
create policy acervo_fotos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'acervo-fotos'
         and (((storage.foldername(name))[1] = private.empresa_produtos()::text and private.pode_editar_crm()) or private.e_admin()));

notify pgrst, 'reload schema';

-- Conferência (rodar à mão):
-- select count(*) from public.cad_acervo;                             -- 0 no começo
-- select tablename, policyname from pg_policies
--  where tablename = 'cad_acervo' order by 1, 2;                      -- 3: cad_admin, cad_escrita, cad_leitura
-- select policyname from pg_policies
--  where schemaname = 'storage' and tablename = 'objects' and policyname like 'acervo_fotos_%' order by 1;  -- 4
-- select tgname from pg_trigger
--  where tgrelid = 'public.cad_acervo'::regclass and not tgisinternal order by 1;
--  -- trg_cad_acervo_dono_confere, trg_cad_acervo_touch, trg_cad_acervo_versao
-- select indexname from pg_indexes where tablename = 'cad_acervo' order by 1;
-- select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'acervo-fotos';
--  -- acervo-fotos | false | 5242880 | {image/jpeg,image/png,image/webp}

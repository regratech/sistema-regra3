-- Cardápios (parte 1): as tabelas `cardapio_documento`, `cardapio_config` e
-- `cardapio_foto`, e o bucket privado `cardapios`.
--
-- O que guardam: os cardápios do gerador (o JSON inteiro em `doc`), as listas
-- de configuração do gerador (formatos, itens, pastas, buffet, serviços,
-- adicionais e paletas) e o registro de cada foto enviada.
--
-- Decisões do dono (26/11/2026):
--
-- 1. O dono dos dados é `empresa_id`. NULO = Regra 3, gravado só pelo admin.
--    Com um uuid, é aquele buffet. O admin lê e grava o de qualquer buffet
--    (o seletor "ver como buffet"). Como em `prod_produto`.
--
-- 2. Um cardápio PRONTO da Regra 3 (`doc ->> 'uso' = 'base'`) só aparece para
--    os buffets quando o admin o marca `publicado`. Todo buffet com a
--    funcionalidade `produtos` lê os publicados; só o dono e o admin leem o
--    resto. `publicado` só vale para a Regra 3 (o buffet nunca publica).
--
-- 3. `chave` é a identidade da linha (a da lixeira). O `id` do documento
--    (`cardapio_id`) é único por dono apenas FORA da lixeira, então o mesmo
--    cardápio pode estar na lixeira e de novo na lista, e restaurar um id que
--    já está na lista é recusado pelo índice.
--
-- 4. `cardapio_foto.arquivo` é o nome do objeto no bucket (sem pasta) e segue
--    o regex ARQUIVO do gerador, `^[\w-]+(\.[\w-]+)*$`. No Postgres o `\w` do
--    gerador (só ASCII) escreve-se `[A-Za-z0-9_]`: a regra é a mesma. A linha
--    de `cardapio_foto` é quem diz de quem é o objeto: o Storage consulta essa
--    linha (funções `private.cardapio_foto_*`, `security definer` para não
--    cair na RLS de volta). Subir um objeto exige a linha do próprio dono
--    gravada ANTES; o nome é a chave primária, então ninguém toma o nome de
--    outro.
--
-- 5. A foto de dono nulo (Regra 3) é lida por quem tem `produtos`, para o
--    buffet ver as fotos dos prontos publicados. Só o admin grava.
--
-- Ordem para apagar uma foto: apague o objeto do Storage ANTES da linha de
-- cardapio_foto. O objeto que sobra sem linha impede reusar o nome.
--
-- Só acrescenta: nenhuma tabela existente é alterada.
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
    _falta := _falta || 'schema calendario (calendario.tem_funcionalidade(text))'::text;
  end if;
  if to_regclass('public.empresa') is null then
    _falta := _falta || 'schema base (public.empresa)'::text;
  end if;
  if current_setting('server_version_num')::int < 150000 then
    raise exception 'A migração cardapios_base exige Postgres 15 ou mais novo (unique nulls not distinct); este servidor é %', current_setting('server_version');
  end if;
  if cardinality(_falta) > 0 then
    raise exception 'Aplique antes: %', array_to_string(_falta, '; ');
  end if;
end
$pre$;

-- ════════════════════════════════════════════════════════════════════════════
-- 1. Documentos (os cardápios)
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.cardapio_documento (
  -- A identidade da linha, também na lixeira.
  chave         uuid primary key default gen_random_uuid(),
  -- NULL = Regra 3 (só o admin grava).
  empresa_id    uuid references public.empresa(id) on delete restrict,
  -- O `id` do documento do gerador.
  cardapio_id   text not null,
  doc           jsonb not null,
  -- Só vale para um pronto da Regra 3: só os escolhidos aparecem aos buffets.
  publicado     boolean not null default false,
  -- Preenchido = está na lixeira.
  na_lixeira_em timestamptz,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint cardapio_documento_id_check check (jsonb_typeof(doc) = 'object' and (doc ->> 'id') is not distinct from cardapio_id),
  -- Só a Regra 3 publica.
  constraint cardapio_documento_publicado_check check (not publicado or empresa_id is null)
);

comment on table public.cardapio_documento is
  'Cardápios do gerador (JSON em doc). empresa_id nulo = Regra 3; um pronto (doc.uso = base) só aparece aos buffets se publicado.';

-- Um id por dono, fora da lixeira.
create unique index if not exists uq_cardapio_documento_id
  on public.cardapio_documento (coalesce(empresa_id, '00000000-0000-0000-0000-000000000000'::uuid), cardapio_id)
  where na_lixeira_em is null;

-- Para a RLS (empresa_id = ...).
create index if not exists idx_cardapio_documento_empresa on public.cardapio_documento (empresa_id);

drop trigger if exists trg_cardapio_documento_touch on public.cardapio_documento;
create trigger trg_cardapio_documento_touch before update on public.cardapio_documento
  for each row execute function public.crm_touch();

-- ════════════════════════════════════════════════════════════════════════════
-- 2. Configurações
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.cardapio_config (
  empresa_id    uuid references public.empresa(id) on delete restrict,
  chave         text not null check (chave in ('formatos', 'itens', 'pastas', 'buffet', 'servicos', 'adicionais', 'paletas')),
  doc           jsonb not null,
  atualizado_em timestamptz not null default now(),
  -- NULL conta como igual (Regra 3): o upsert pode mirar esta restrição.
  constraint uq_cardapio_config_chave unique nulls not distinct (empresa_id, chave)
);

comment on table public.cardapio_config is
  'Configurações do gerador de cardápios, uma linha por dono e chave. empresa_id nulo = Regra 3.';

-- Para a RLS (empresa_id = ...).
create index if not exists idx_cardapio_config_empresa on public.cardapio_config (empresa_id);

drop trigger if exists trg_cardapio_config_touch on public.cardapio_config;
create trigger trg_cardapio_config_touch before update on public.cardapio_config
  for each row execute function public.crm_touch();

-- ════════════════════════════════════════════════════════════════════════════
-- 3. Fotos
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.cardapio_foto (
  -- O nome do objeto no bucket. Mesma regra do ARQUIVO do gerador.
  arquivo    text primary key check (arquivo ~ '^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*$'),
  empresa_id uuid references public.empresa(id) on delete restrict,
  criado_em  timestamptz not null default now()
);

comment on table public.cardapio_foto is
  'Fotos do bucket cardapios; arquivo = nome do objeto. A linha diz de quem é o objeto. empresa_id nulo = Regra 3.';

create index if not exists idx_cardapio_foto_empresa on public.cardapio_foto (empresa_id);

-- ════════════════════════════════════════════════════════════════════════════
-- 4. O bucket (privado; o objeto se chama como o `arquivo`, sem pasta)
-- ════════════════════════════════════════════════════════════════════════════
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cardapios', 'cardapios', false, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- ════════════════════════════════════════════════════════════════════════════
-- 5. Quem pode ler e gravar a foto de um objeto
-- ════════════════════════════════════════════════════════════════════════════
-- `security definer` para consultar `cardapio_foto` sem passar pela RLS dela
-- (a política do Storage chama estas funções). Elas olham o `auth.uid()` do
-- chamador pelos helpers `private.*`; `search_path` vazio, tudo qualificado.
create or replace function private.cardapio_foto_le(p_arquivo text)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select exists (
    select 1 from public.cardapio_foto f
    where f.arquivo = p_arquivo
      and (
        f.empresa_id = private.empresa_produtos()
        or private.e_admin()
        -- A foto da Regra 3 só é lida se algum pronto publicado (e fora da lixeira) a usa.
        or (
          f.empresa_id is null and calendario.tem_funcionalidade('produtos')
          and exists (
            select 1 from public.cardapio_documento d
            where d.empresa_id is null and d.publicado and d.na_lixeira_em is null
              and d.doc ->> 'uso' = 'base'
              and jsonb_path_exists(d.doc, '$.** ? (@ == $a)', jsonb_build_object('a', p_arquivo))
          )
        )
      )
  );
$$;

create or replace function private.cardapio_foto_grava(p_arquivo text)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select exists (
    select 1 from public.cardapio_foto f
    where f.arquivo = p_arquivo
      and (
        (f.empresa_id = private.empresa_produtos() and private.pode_editar_crm())
        or private.e_admin()
      )
  );
$$;

revoke all on function private.cardapio_foto_le(text), private.cardapio_foto_grava(text) from public, anon;
grant execute on function private.cardapio_foto_le(text), private.cardapio_foto_grava(text) to authenticated;

-- Trava contra tomar um objeto que já existe: uma linha nova de cardapio_foto
-- (ou a troca do nome) não pode apontar para um objeto do bucket que já está lá
-- sem dono. O fluxo certo grava a linha ANTES de subir o objeto, e, para apagar
-- uma foto, apaga o OBJETO do Storage primeiro e só depois a linha de
-- cardapio_foto: um objeto que sobra sem linha trava a reutilização do nome.
create or replace function private.cardapio_foto_sem_orfao()
returns trigger
language plpgsql
security definer
set search_path to ''
as $fn$
begin
  if tg_op = 'UPDATE' and new.arquivo = old.arquivo then
    return new;
  end if;
  if exists (select 1 from storage.objects o where o.bucket_id = 'cardapios' and o.name = new.arquivo)
     and not exists (select 1 from public.cardapio_foto f where f.arquivo = new.arquivo) then
    raise exception 'Já existe um arquivo com o nome % no bucket cardapios.', new.arquivo;
  end if;
  return new;
end;
$fn$;

revoke all on function private.cardapio_foto_sem_orfao() from public, anon, authenticated;

drop trigger if exists trg_cardapio_foto_sem_orfao on public.cardapio_foto;
create trigger trg_cardapio_foto_sem_orfao before insert or update of arquivo on public.cardapio_foto
  for each row execute function private.cardapio_foto_sem_orfao();

-- ════════════════════════════════════════════════════════════════════════════
-- 6. RLS das tabelas
-- ════════════════════════════════════════════════════════════════════════════
-- Mesmo desenho de prod_produto: a porta é a funcionalidade `produtos` e
-- `private.pode_editar_crm()` responde "este perfil escreve no ERP?".
alter table public.cardapio_documento enable row level security;
alter table public.cardapio_config enable row level security;
alter table public.cardapio_foto enable row level security;

grant select, insert, update, delete on public.cardapio_documento, public.cardapio_config, public.cardapio_foto to authenticated;
revoke all on public.cardapio_documento, public.cardapio_config, public.cardapio_foto from anon;

-- Documento: lê os do próprio buffet e, da Regra 3, só o pronto publicado.
drop policy if exists cardapio_documento_leitura on public.cardapio_documento;
create policy cardapio_documento_leitura on public.cardapio_documento for select to authenticated
  using (
    empresa_id = private.empresa_produtos()
    or private.e_admin()
    or (empresa_id is null and publicado and na_lixeira_em is null and doc ->> 'uso' = 'base' and calendario.tem_funcionalidade('produtos'))
  );

drop policy if exists cardapio_documento_escrita on public.cardapio_documento;
create policy cardapio_documento_escrita on public.cardapio_documento for all to authenticated
  using (empresa_id = private.empresa_produtos() and private.pode_editar_crm())
  with check (empresa_id = private.empresa_produtos() and private.pode_editar_crm() and not publicado);

drop policy if exists cardapio_documento_admin on public.cardapio_documento;
create policy cardapio_documento_admin on public.cardapio_documento for all to authenticated
  using (private.e_admin()) with check (private.e_admin());

-- Configuração: só o dono (e o admin). A Regra 3 não é lida pelos buffets.
drop policy if exists cardapio_config_leitura on public.cardapio_config;
create policy cardapio_config_leitura on public.cardapio_config for select to authenticated
  using (empresa_id = private.empresa_produtos() or private.e_admin());

drop policy if exists cardapio_config_escrita on public.cardapio_config;
create policy cardapio_config_escrita on public.cardapio_config for all to authenticated
  using (empresa_id = private.empresa_produtos() and private.pode_editar_crm())
  with check (empresa_id = private.empresa_produtos() and private.pode_editar_crm());

drop policy if exists cardapio_config_admin on public.cardapio_config;
create policy cardapio_config_admin on public.cardapio_config for all to authenticated
  using (private.e_admin()) with check (private.e_admin());

-- Foto (a linha): só o dono (e o admin). A foto da Regra 3 chega ao buffet pelo
-- Storage (funções acima), não por esta tabela.
drop policy if exists cardapio_foto_leitura on public.cardapio_foto;
create policy cardapio_foto_leitura on public.cardapio_foto for select to authenticated
  using (empresa_id = private.empresa_produtos() or private.e_admin());

drop policy if exists cardapio_foto_escrita on public.cardapio_foto;
create policy cardapio_foto_escrita on public.cardapio_foto for all to authenticated
  using (empresa_id = private.empresa_produtos() and private.pode_editar_crm())
  with check (empresa_id = private.empresa_produtos() and private.pode_editar_crm());

drop policy if exists cardapio_foto_admin on public.cardapio_foto;
create policy cardapio_foto_admin on public.cardapio_foto for all to authenticated
  using (private.e_admin()) with check (private.e_admin());

-- ════════════════════════════════════════════════════════════════════════════
-- 7. RLS do Storage (bucket cardapios)
-- ════════════════════════════════════════════════════════════════════════════
drop policy if exists cardapios_leitura on storage.objects;
create policy cardapios_leitura on storage.objects for select to authenticated
  using (bucket_id = 'cardapios' and private.cardapio_foto_le(name));

drop policy if exists cardapios_insert on storage.objects;
create policy cardapios_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'cardapios' and private.cardapio_foto_grava(name));

drop policy if exists cardapios_update on storage.objects;
create policy cardapios_update on storage.objects for update to authenticated
  using (bucket_id = 'cardapios' and private.cardapio_foto_grava(name))
  with check (bucket_id = 'cardapios' and private.cardapio_foto_grava(name));

drop policy if exists cardapios_delete on storage.objects;
create policy cardapios_delete on storage.objects for delete to authenticated
  using (bucket_id = 'cardapios' and private.cardapio_foto_grava(name));

notify pgrst, 'reload schema';

-- Conferência (rodar à mão):
-- select count(*) from public.cardapio_documento;                     -- 0 no começo
-- select count(*) from public.cardapio_config;                        -- 0 no começo
-- select count(*) from public.cardapio_foto;                          -- 0 no começo
-- select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'cardapios';  -- public = false, 5242880
-- select tablename, policyname from pg_policies
--  where tablename in ('cardapio_documento', 'cardapio_config', 'cardapio_foto') order by 1, 2;  -- 9
-- select policyname from pg_policies
--  where schemaname = 'storage' and tablename = 'objects' and policyname like 'cardapios_%' order by 1;  -- 4
-- select indexname from pg_indexes
--  where tablename in ('cardapio_documento', 'cardapio_config', 'cardapio_foto') order by 1;
-- select has_function_privilege('anon', 'private.cardapio_foto_le(text)', 'execute');  -- false

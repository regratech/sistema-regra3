-- Abas do menu (passo 1): a tabela nova `menu_aba`, onde o admin da Regra 3
-- liga e desliga as abas do menu lateral.
--
-- Aplicar o arquivo inteiro numa transação só (no SQL Editor, de uma vez): ou entra tudo ou nada.
--
-- Decisões:
--
-- 1. Uma linha por aba (`href`, o caminho da rota). `ligada` = a aba aparece no
--    menu de TODOS. Aba sem linha vale o padrão do código: esta migração não
--    grava linha nenhuma, a tabela nasce vazia.
--
-- 2. Desligar uma aba só a tira do menu. Quem tem acesso à rota continua
--    abrindo pela URL: o acesso é do grupo de acesso, não desta tabela.
--
-- 3. Lê quem está logado (o menu de todo buffet precisa saber). Grava só o
--    admin, por `private.e_admin()`: neste projeto o admin da Regra 3 também
--    tem `empresa_id`, então "sem empresa" NÃO serve de teste de admin. O
--    upsert do admin passa por insert + update; o delete também é só dele.
--
-- 4. `atualizado_por` nasce com `auth.uid()` e o gatilho abaixo refaz
--    `atualizado_em` e `atualizado_por` a cada insert e update (nem um valor mandado à mão passa). É um gatilho próprio em
--    vez de `public.crm_touch()` porque esse só acerta `atualizado_em`.
--
-- 5. Só acrescenta: nenhuma tabela existente é alterada aqui.
set local lock_timeout = '5s';

do $pre$
declare _falta text[] := '{}';
begin
  if to_regprocedure('private.e_admin()') is null then
    _falta := _falta || '20260803140000_crm_admin_ve_todos (private.e_admin)'::text;
  end if;
  if cardinality(_falta) > 0 then
    raise exception 'Aplique antes: %', array_to_string(_falta, '; ');
  end if;
end
$pre$;

-- ════════════════════════════════════════════════════════════════════════════
-- 1. A tabela
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.menu_aba (
  -- O caminho da rota da aba ("/produtos", "/itens/acervo"...).
  href           text primary key,
  -- true = aparece no menu de todos; false = some do menu (o acesso não muda).
  ligada         boolean not null,
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid default auth.uid(),
  constraint menu_aba_href_check check (href like '/%')
);

comment on table public.menu_aba is
  'Abas do menu ligadas ou desligadas pelo admin da Regra 3. Sem linha vale o padrão do código. Desligar só tira do menu: o acesso continua sendo do grupo de acesso.';

-- ════════════════════════════════════════════════════════════════════════════
-- 2. Gatilho: quem e quando mexeu por último
-- ════════════════════════════════════════════════════════════════════════════
create or replace function private.menu_aba_toca()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  new.atualizado_em := now();
  new.atualizado_por := auth.uid();
  return new;
end;
$$;
revoke execute on function private.menu_aba_toca() from public, anon, authenticated;

drop trigger if exists trg_menu_aba_toca on public.menu_aba;
create trigger trg_menu_aba_toca before insert or update on public.menu_aba
  for each row execute function private.menu_aba_toca();

-- ════════════════════════════════════════════════════════════════════════════
-- 3. RLS
-- ════════════════════════════════════════════════════════════════════════════
alter table public.menu_aba enable row level security;

grant select, insert, update, delete on public.menu_aba to authenticated;
revoke all on public.menu_aba from anon;

drop policy if exists menu_aba_leitura on public.menu_aba;
create policy menu_aba_leitura on public.menu_aba for select to authenticated
  using (true);

drop policy if exists menu_aba_insert on public.menu_aba;
create policy menu_aba_insert on public.menu_aba for insert to authenticated
  with check (private.e_admin());

drop policy if exists menu_aba_update on public.menu_aba;
create policy menu_aba_update on public.menu_aba for update to authenticated
  using (private.e_admin())
  with check (private.e_admin());

drop policy if exists menu_aba_delete on public.menu_aba;
create policy menu_aba_delete on public.menu_aba for delete to authenticated
  using (private.e_admin());

notify pgrst, 'reload schema';

-- Conferência (rodar à mão):
-- select count(*) from public.menu_aba;                               -- 0 no começo
-- select policyname, cmd from pg_policies
--  where tablename = 'menu_aba' order by 1;                           -- 4: delete, insert, leitura (select), update
-- select tgname from pg_trigger
--  where tgrelid = 'public.menu_aba'::regclass and not tgisinternal;  -- trg_menu_aba_toca

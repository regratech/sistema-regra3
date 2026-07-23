-- ============================================================================
-- SISTEMA REGRA 3 — HARDENING DE SEGURANÇA (pós-schema)
-- Tira as funções SECURITY DEFINER de dentro da API REST pública.
--
-- POR QUÊ: o verificador do Supabase (Advisors → Security) alertava que
--   current_empresa_id(), handle_new_user() e rls_auto_enable() eram
--   SECURITY DEFINER acessíveis via /rest/v1/rpc/. Este script resolve os três.
--
-- COMO EXECUTAR: rode DEPOIS de schema.sql e provisionamento.sql.
--   Supabase Dashboard → SQL Editor → New query → colar tudo → Run.
--   É idempotente (pode rodar de novo sem quebrar).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Schema privado — o PostgREST só expõe objetos do schema 'public',
--    então nada em 'private' fica acessível pela API REST.
-- ----------------------------------------------------------------------------
create schema if not exists private;
grant usage on schema private to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Move current_empresa_id() para 'private'. É o coração do RLS (usada por
--    todas as políticas). As políticas referenciam por OID interno, então
--    passam a apontar para private.current_empresa_id() automaticamente —
--    não é preciso recriar nenhuma política.
-- ----------------------------------------------------------------------------
do $$
begin
  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where p.proname = 'current_empresa_id' and n.nspname = 'public'
  ) then
    alter function public.current_empresa_id() set schema private;
  end if;
end $$;

-- Permissões mínimas: authenticated (para o RLS) e service_role (backend).
revoke execute on function private.current_empresa_id() from public, anon;
grant  execute on function private.current_empresa_id() to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Funções de gatilho: disparam sozinhas (não precisam de EXECUTE por papel),
--    então ninguém deve conseguir chamá-las via API.
-- ----------------------------------------------------------------------------
revoke execute on function public.handle_new_user()  from public, anon, authenticated;
revoke execute on function public.rls_auto_enable()  from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- CONFERÊNCIA (opcional):
--   * Advisors → Security no painel deve ficar sem alertas.
--   * Nenhuma política órfã (deve retornar 0):
--       select count(*) from pg_policies
--       where qual like '%public.current_empresa_id%';
-- ============================================================================

-- ============================================================================
-- SISTEMA REGRA 3 — PROVISIONAMENTO DE USUÁRIOS
-- Liga cada login (auth.users) a uma linha em public.usuario + empresa.
--
-- POR QUE ISTO É NECESSÁRIO:
--   A função current_empresa_id() (schema.sql) descobre a empresa do usuário
--   logado procurando em public.usuario pelo auth_user_id. Se ninguém criar
--   essa linha, a função volta NULL, o RLS bloqueia TUDO e a pessoa loga mas
--   não enxerga nenhum dado. Este script cria esse elo automaticamente.
--
-- COMO EXECUTAR: Supabase Dashboard → SQL Editor → New query → colar tudo → Run
--   (rode DEPOIS do schema.sql, uma única vez)
--
-- COMO CRIAR UM USUÁRIO DEPOIS (fluxo do administrador):
--   Authentication → Users → Add user → informe e-mail e senha e, em
--   "User Metadata" (JSON), passe:
--
--     Para o PRIMEIRO usuário de uma empresa nova (vira "dono"):
--       { "nome": "Maria Silva", "nova_empresa": "Buffet Encanto" }
--
--     Para um usuário de empresa já existente:
--       { "nome": "João Souza", "empresa_id": "<uuid-da-empresa>", "perfil": "comercial" }
--
--   O gatilho abaixo lê esse metadata e cria a linha em public.usuario sozinho.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Função do gatilho: roda toda vez que um login novo é criado em auth.users.
-- security definer = roda como dono do banco, então enxerga/escreve ignorando
-- o RLS (necessário para inserir em empresa/usuario no momento do cadastro).
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_empresa_id uuid;
  v_nome       text;
  v_perfil     text;
begin
  v_nome   := coalesce(nullif(new.raw_user_meta_data->>'nome', ''), new.email);
  v_perfil := coalesce(nullif(new.raw_user_meta_data->>'perfil', ''), 'operacional');
  v_empresa_id := nullif(new.raw_user_meta_data->>'empresa_id', '')::uuid;

  -- Sem empresa_id, mas com "nova_empresa": cria a empresa e vira "dono".
  if v_empresa_id is null
     and nullif(new.raw_user_meta_data->>'nova_empresa', '') is not null then
    insert into public.empresa (nome)
    values (new.raw_user_meta_data->>'nova_empresa')
    returning id into v_empresa_id;
    v_perfil := 'dono';
  end if;

  -- Sem empresa não há vínculo possível: aborta para não criar usuário órfão.
  -- (Isso também barra login social/Google de gente não convidada — sistema fechado.)
  if v_empresa_id is null then
    raise exception
      'Usuário % criado sem "empresa_id" nem "nova_empresa" no metadata. '
      'Cadastro deve ser feito pelo administrador com esses dados.', new.email;
  end if;

  insert into public.usuario (empresa_id, auth_user_id, nome, perfil)
  values (v_empresa_id, new.id, v_nome, v_perfil);

  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- Gatilho: dispara a função acima após cada novo login em auth.users.
-- ----------------------------------------------------------------------------
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Endurecimento: a função só deve rodar como gatilho, nunca via API REST.
-- Revogar EXECUTE não afeta o gatilho (que roda como dono do banco).
revoke execute on function public.handle_new_user() from anon, authenticated, public;

-- ----------------------------------------------------------------------------
-- CONFERÊNCIA (opcional): rode para ver os vínculos criados.
--   select u.nome, u.perfil, e.nome as empresa, u.auth_user_id
--   from public.usuario u
--   join public.empresa e on e.id = u.empresa_id;
-- ============================================================================

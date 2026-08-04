-- ════════════════════════════════════════════════════════════════════════════
-- CRM — Correção da ponte usuário → empresa
-- ════════════════════════════════════════════════════════════════════════════
-- A primeira versão amarrava a empresa pela tabela `usuario`, o que trouxe dois
-- defeitos, encontrados testando o RLS com um usuário real:
--
-- 1. Quem já tinha registro em `usuario` com perfil 'operacional' (dados de
--    scaffolding do modelo) nunca era promovido a 'dono' — e o RLS bloqueava
--    toda escrita no CRM, mesmo sendo o dono do buffet no app.
-- 2. Vários donos podiam acabar na MESMA empresa, o que faria buffets
--    diferentes compartilharem clientes e fornecedores.
--
-- A empresa agora é identificada pelo dono (`empresa.dono_user_id`), que é a
-- mesma chave que o app usa no schema `calendario` (owner_id). A função ficou
-- idempotente e auto-corretiva: conserta perfil e empresa errados a cada acesso.

alter table public.empresa
  add column if not exists dono_user_id uuid;

-- Uma empresa por dono.
create unique index if not exists empresa_dono_user_id_key
  on public.empresa (dono_user_id)
  where dono_user_id is not null;

create or replace function public.minha_empresa()
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid     uuid := auth.uid();
  v_dono    uuid;
  v_empresa uuid;
  v_nome    text;
  v_perfil  text;
begin
  if v_uid is null then
    return null;
  end if;

  -- Membro trabalha na empresa do dono; quem não é membro é dono de si mesmo.
  v_dono := coalesce(calendario.meu_dono_id(), v_uid);

  select id into v_empresa
  from public.empresa
  where dono_user_id = v_dono;

  if v_empresa is null then
    select coalesce(nullif(p.name, ''), p.email, 'Meu Buffet')
      into v_nome
    from calendario.profiles p
    where p.user_id = v_dono;

    insert into public.empresa (nome, dono_user_id)
    values (coalesce(v_nome, 'Meu Buffet'), v_dono)
    returning id into v_empresa;

    perform public.seed_empresa(v_empresa);
  end if;

  -- Papel no calendário → perfil no CRM. Dono do próprio calendário é 'dono'.
  v_perfil := case
                when v_uid = v_dono then 'dono'
                else case calendario.meu_papel()
                       when 'admin_equipe' then 'gerente'
                       when 'editor'       then 'comercial'
                       else 'operacional'
                     end
              end;

  select coalesce(nullif(p.name, ''), p.email, 'Usuário')
    into v_nome
  from calendario.profiles p
  where p.user_id = v_uid;

  insert into public.usuario (empresa_id, auth_user_id, nome, perfil)
  values (v_empresa, v_uid, coalesce(calendario.meu_nome(), v_nome, 'Usuário'), v_perfil)
  on conflict (auth_user_id) where auth_user_id is not null
  do update set empresa_id = excluded.empresa_id,
                perfil     = excluded.perfil
  where public.usuario.empresa_id is distinct from excluded.empresa_id
     or public.usuario.perfil     is distinct from excluded.perfil;

  return v_empresa;
end;
$$;

grant execute on function public.minha_empresa() to authenticated;

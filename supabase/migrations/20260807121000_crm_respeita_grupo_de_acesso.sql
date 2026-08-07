-- ════════════════════════════════════════════════════════════════════════════
-- CRM só para quem tem a funcionalidade liberada no grupo de acesso
-- ════════════════════════════════════════════════════════════════════════════
-- Esconder o item no menu não protege dado nenhum: a API do Supabase continua
-- respondendo. Como TODAS as policies do CRM se apoiam em
-- `private.current_empresa_id()`, basta essa função devolver NULL para quem não
-- tem a funcionalidade `crm` — leitura e escrita do módulo inteiro caem junto.
--
-- O admin não passa por aqui: as policies `crm_admin_*` usam private.e_admin().

create or replace function private.current_empresa_id()
returns uuid
language sql
stable
security definer
set search_path to 'public'
as $$
  select u.empresa_id
    from public.usuario u
   where u.auth_user_id = auth.uid()
     and calendario.tem_funcionalidade('crm')
$$;

-- A ponte que cria a empresa no primeiro acesso também respeita o grupo: sem a
-- funcionalidade não faz sentido provisionar CRM para o buffet.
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

  -- Grupo de acesso sem a funcionalidade `crm`: nada a fazer aqui.
  if not calendario.tem_funcionalidade('crm') then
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

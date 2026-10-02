-- Desfaz 20260928190000_equipe_das_pessoas_sem_login.sql.
--
-- Tira de Minha equipe as pessoas que entraram por ela (membro sem login cuja
-- ficha do Comercial é mais antiga que o membro: foram adotadas) e devolve o
-- gatilho de antes. As fichas do Comercial ficam, com os negócios.
set local lock_timeout = '5s';

delete from calendario.members m
 where m.member_user_id is null
   and exists (select 1 from public.usuario u where u.member_id = m.id and u.criado_em < m.created_at);

create or replace function calendario.espelhar_membro_no_crm()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, calendario
as $fn$
declare
  v_empresa uuid;
  v_perfil  text;
begin
  select id into v_empresa from public.empresa where dono_user_id = new.owner_id;
  if v_empresa is null then
    return new;
  end if;

  v_perfil := case coalesce(new.permissions->>'role', '')
                when 'admin_equipe' then 'gerente'
                when 'editor'       then 'comercial'
                else 'operacional'
              end;

  if new.member_user_id is not null then
    update public.usuario u
       set member_id = new.id
     where u.empresa_id = v_empresa
       and u.member_id is null
       and u.auth_user_id = new.member_user_id;
  end if;

  insert into public.usuario (empresa_id, member_id, auth_user_id, nome, perfil)
  values (v_empresa, new.id, new.member_user_id, new.name, v_perfil)
  on conflict (member_id) do update
     set nome         = excluded.nome,
         perfil       = excluded.perfil,
         auth_user_id = coalesce(excluded.auth_user_id, public.usuario.auth_user_id);

  return new;
end;
$fn$;

revoke execute on function calendario.espelhar_membro_no_crm() from public, anon, authenticated;

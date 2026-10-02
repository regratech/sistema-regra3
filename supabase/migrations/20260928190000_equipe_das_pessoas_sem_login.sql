-- Toda pessoa do Comercial está em Minha equipe.
--
-- A regra de 18/08/2026 (20260818150000_equipe_unica_crm) é de mão única: o
-- membro de Minha equipe (calendario.members) ganha a ficha dele no Comercial
-- (public.usuario). Quem entra direto no Comercial, sem passar pela equipe,
-- fica só de um lado: aparece como responsável na agenda e no funil, "(sem
-- acesso)", mas não em Minha equipe, e por isso ninguém consegue criar o
-- acesso dessa pessoa. Medido em 28/09/2026: as 8 pessoas de demonstração da
-- Casa de Arte e da Marina Barbosa (cadastradas em 16/09), 18 negócios delas.
--
-- O que muda:
-- 1. O gatilho que espelha o membro no Comercial ADOTA a ficha sem login de
--    mesmo nome no mesmo buffet (antes só adotava pelo login), em vez de criar
--    outra pessoa com o mesmo nome.
-- 2. O perfil do Comercial (financeiro, cozinha, logística) não é mais
--    trocado a cada edição do membro: só quando o papel muda. Antes, renomear
--    a Sandra em Minha equipe fazia dela "operacional" no Comercial.
-- 3. Cada pessoa sem login que ainda não é membro vira membro da equipe do
--    dono do buffet, sem acesso: em Minha equipe aparece "Sem acesso" com o
--    botão de criar o acesso. Gerente vira admin da equipe; os outros, editor
--    (o papel de todo login novo).
set local lock_timeout = '5s';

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
  -- Buffet que ainda não tocou no CRM não tem empresa: minha_empresa() cria na
  -- primeira visita.
  if v_empresa is null then
    return new;
  end if;

  -- Mesmo mapa de papéis que minha_empresa() usa.
  v_perfil := case coalesce(new.permissions->>'role', '')
                when 'admin_equipe' then 'gerente'
                when 'editor'       then 'comercial'
                else 'operacional'
              end;

  -- 1. Adoção pelo login: a pessoa pode ter feito login antes de virar membro.
  if new.member_user_id is not null then
    update public.usuario u
       set member_id = new.id
     where u.empresa_id = v_empresa
       and u.member_id is null
       and u.auth_user_id = new.member_user_id;
  end if;

  -- 2. Adoção pelo nome: a pessoa sem login que já estava no Comercial (uma
  --    só, a mais antiga, se houver duas com o mesmo nome).
  if not exists (select 1 from public.usuario where member_id = new.id) then
    update public.usuario u
       set member_id = new.id
     where u.id = (
       select x.id from public.usuario x
        where x.empresa_id = v_empresa
          and x.member_id is null
          and x.auth_user_id is null
          and x.perfil <> 'dono'
          and lower(btrim(x.nome)) = lower(btrim(new.name))
        order by x.criado_em, x.id
        limit 1);
  end if;

  -- 3. Atualiza a ficha que já existe ou cria uma. O perfil só acompanha o
  --    papel quando o papel muda: o Comercial tem perfis que o papel não tem.
  if exists (select 1 from public.usuario where member_id = new.id) then
    update public.usuario u
       set nome         = new.name,
           auth_user_id = coalesce(new.member_user_id, u.auth_user_id),
           perfil       = case
                            when tg_op = 'UPDATE'
                             and (new.permissions->>'role') is distinct from (old.permissions->>'role')
                            then v_perfil
                            else u.perfil
                          end
     where u.member_id = new.id;
  else
    insert into public.usuario (empresa_id, member_id, auth_user_id, nome, perfil)
    values (v_empresa, new.id, new.member_user_id, new.name, v_perfil);
  end if;

  return new;
end;
$fn$;

revoke execute on function calendario.espelhar_membro_no_crm() from public, anon, authenticated;

-- As pessoas do Comercial sem login e fora da equipe entram na equipe do dono
-- do buffet. O gatilho acima as adota pelo nome: a ficha, os negócios e o
-- perfil ficam como estão.
insert into calendario.members (owner_id, name, email, permissions)
select e.dono_user_id,
       u.nome,
       null,
       jsonb_build_object('role', case u.perfil when 'gerente' then 'admin_equipe' else 'editor' end)
  from public.usuario u
  join public.empresa e on e.id = u.empresa_id
 where u.member_id is null
   and u.auth_user_id is null
   and u.perfil <> 'dono'
   and e.dono_user_id is not null
 order by u.criado_em, u.id;

-- Conferência: ninguém sem login ficou fora da equipe, e ninguém ficou em dobro.
do $$
begin
  if exists (
    select 1 from public.usuario u join public.empresa e on e.id = u.empresa_id
     where u.member_id is null and u.auth_user_id is null and u.perfil <> 'dono'
       and e.dono_user_id is not null) then
    raise exception 'Sobrou pessoa sem login fora de Minha equipe';
  end if;
  if exists (
    select 1 from public.usuario
     group by empresa_id, lower(btrim(nome)) having count(*) filter (where auth_user_id is null) > 1) then
    raise exception 'Ficou pessoa em dobro no Comercial';
  end if;
end $$;

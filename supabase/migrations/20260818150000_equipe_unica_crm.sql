-- A equipe do buffet é uma só: membros viram pessoas do CRM.
--
-- O problema: o dropdown de "responsável" no CRM lê public.usuario, e essa
-- tabela só ganhava linha quando alguém FAZIA LOGIN e abria o CRM. Resultado
-- medido em 18/08/2026:
--
--   Casa de Arte ....... 6 membros na equipe,  1 aparecia no dropdown
--   Marina Barbosa .... 11 membros na equipe,  2 apareciam no dropdown
--
-- Ou seja: não dava para atribuir um negócio à maior parte da própria equipe.
-- Enquanto isso, Operações já usava a lista certa (calendario.members).
--
-- A regra nova: todo membro da equipe existe como pessoa no CRM, tenha login ou
-- não — `usuario.auth_user_id` já era nulável justamente para isso. Um gatilho
-- mantém os dois lados juntos: criou membro, renomeou, mudou o papel ou criou o
-- login, a ficha do CRM acompanha.
--
-- Cuidado que o gatilho toma: quem já tinha ficha por ter feito login é
-- ADOTADO, não duplicado (o caso do Rafael Araujo, que existia dos dois lados).

alter table public.usuario
  add column if not exists member_id uuid unique
    references calendario.members(id) on delete set null;

comment on column public.usuario.member_id is
  'Membro da equipe (calendario.members) que esta pessoa representa. Nulo para o dono do buffet. ON DELETE SET NULL: sair da equipe não apaga a pessoa, senão o histórico de quem atendeu cada negócio iria junto.';

-- ---------------------------------------------------------------------------
-- Espelho de um membro no CRM.
--
-- SECURITY DEFINER porque escreve em public.usuario, protegida por RLS de
-- empresa — e quem dispara é o dono mexendo na equipe, do lado do calendário.
-- ---------------------------------------------------------------------------
create or replace function calendario.espelhar_membro_no_crm()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, calendario
as $$
declare
  v_empresa uuid;
  v_perfil  text;
begin
  select id into v_empresa from public.empresa where dono_user_id = new.owner_id;
  -- Buffet que ainda não tocou no CRM não tem empresa: minha_empresa() cria na
  -- primeira visita e o backfill desta migration cuida do resto.
  if v_empresa is null then
    return new;
  end if;

  -- Mesmo mapa de papéis que minha_empresa() usa, para os dois lados
  -- concordarem sobre o que cada pessoa pode fazer.
  v_perfil := case coalesce(new.permissions->>'role', '')
                when 'admin_equipe' then 'gerente'
                when 'editor'       then 'comercial'
                else 'operacional'
              end;

  -- 1. Adoção: a pessoa já pode existir por ter feito login antes de virar
  --    membro. Marcar o vínculo evita a ficha duplicada no passo 2.
  if new.member_user_id is not null then
    update public.usuario u
       set member_id = new.id
     where u.empresa_id = v_empresa
       and u.member_id is null
       and u.auth_user_id = new.member_user_id;
  end if;

  -- 2. Cria ou atualiza.
  insert into public.usuario (empresa_id, member_id, auth_user_id, nome, perfil)
  values (v_empresa, new.id, new.member_user_id, new.name, v_perfil)
  on conflict (member_id) do update
     set nome         = excluded.nome,
         perfil       = excluded.perfil,
         -- nunca apaga um login já conhecido
         auth_user_id = coalesce(excluded.auth_user_id, public.usuario.auth_user_id);

  return new;
end;
$$;

revoke execute on function calendario.espelhar_membro_no_crm() from public, anon, authenticated;

drop trigger if exists membro_espelha_no_crm on calendario.members;
create trigger membro_espelha_no_crm
  after insert or update of name, permissions, member_user_id, owner_id
  on calendario.members
  for each row execute function calendario.espelhar_membro_no_crm();

-- ---------------------------------------------------------------------------
-- Backfill: `name` está na lista do OF, então reatribuí-lo dispara o gatilho
-- para cada membro já cadastrado sem alterar nenhum dado.
-- ---------------------------------------------------------------------------
update calendario.members set name = name;

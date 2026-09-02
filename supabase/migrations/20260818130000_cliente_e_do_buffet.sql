-- Clientes deixam de pertencer ao MÓDULO CRM e passam a pertencer ao BUFFET.
--
-- O problema: os grupos de acesso tratam 'crm' e 'operacoes' como
-- funcionalidades independentes, e o grupo "Organização 2026" (3 usuários
-- reais) tem Operações SEM CRM. Como `private.current_empresa_id()` exigia a
-- funcionalidade 'crm', esses usuários não tinham empresa alguma no schema
-- public — logo, nenhum cliente. Enquanto isso valesse, a operação teria de
-- guardar o cliente como texto livre para sempre, que é exatamente a
-- duplicação que estamos removendo.
--
-- A regra nova: o cliente é do buffet, não do módulo. Quem tem CRM **ou**
-- Operações enxerga a mesma ficha.
--
-- O que NÃO muda: fornecedores, parceiros, funil, interações, documentos e o
-- resto do CRM continuam exigindo a funcionalidade 'crm'. A função larga vale
-- só para dim_cliente — ninguém ganha módulo de graça.

-- ---------------------------------------------------------------------------
-- Empresa do usuário para efeito de CLIENTES.
-- Igual a private.current_empresa_id(), mas aceita quem só tem Operações.
-- Grants espelhados da irmã: authenticated e service_role, nunca PUBLIC/anon.
-- ---------------------------------------------------------------------------
create or replace function private.empresa_do_buffet()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select u.empresa_id
    from public.usuario u
   where u.auth_user_id = auth.uid()
     and (calendario.tem_funcionalidade('crm')
          or calendario.tem_funcionalidade('operacoes'))
$$;

revoke execute on function private.empresa_do_buffet() from public;
grant  execute on function private.empresa_do_buffet() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- minha_empresa(): a ponte que cria empresa/usuario na primeira visita precisa
-- valer para quem entra pelo lado de Operações também. Sem isto, o usuário de
-- Operações continuaria sem linha em public.usuario e a função acima devolveria
-- null. Única alteração: o gate de funcionalidade.
-- ---------------------------------------------------------------------------
create or replace function public.minha_empresa()
returns uuid
language plpgsql
security definer
set search_path = public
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

  if not (calendario.tem_funcionalidade('crm')
          or calendario.tem_funcionalidade('operacoes')) then
    return null;
  end if;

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

-- ---------------------------------------------------------------------------
-- RLS de dim_cliente passa a usar a função larga. As políticas de admin
-- (crm_admin_leitura / crm_admin_escrita) ficam como estão.
-- ---------------------------------------------------------------------------
drop policy if exists crm_leitura on public.dim_cliente;
drop policy if exists crm_escrita on public.dim_cliente;

create policy cliente_leitura on public.dim_cliente
  for select
  using (empresa_id = private.empresa_do_buffet());

create policy cliente_escrita on public.dim_cliente
  for all
  using      (empresa_id = private.empresa_do_buffet() and private.pode_editar_crm())
  with check (empresa_id = private.empresa_do_buffet() and private.pode_editar_crm());

-- ════════════════════════════════════════════════════════════════════════════
-- CRM — Admin enxerga o CRM de todos os buffets (somente leitura)
-- ════════════════════════════════════════════════════════════════════════════
-- O admin do Regra 3 precisa acompanhar como os alunos estão usando o CRM.
-- A liberação é de LEITURA apenas: escrever continua restrito ao próprio
-- buffet (`crm_escrita`), para o admin não criar ou alterar dado no cadastro
-- de um cliente por engano enquanto está só olhando.

create or replace function private.e_admin()
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select calendario.has_role(auth.uid(), 'admin'::calendario.app_role);
$$;

do $do$
declare t text;
begin
  foreach t in array array[
    'dim_cliente', 'dim_fornecedor', 'fato_lead', 'dim_tipo_evento',
    'cliente_contato', 'crm_interacao', 'fornecedor_documento', 'fornecedor_insumo'
  ] loop
    execute format('drop policy if exists crm_admin_leitura on public.%I', t);
    execute format(
      'create policy crm_admin_leitura on public.%I for select to authenticated
         using (private.e_admin())', t);
  end loop;
end;
$do$;

-- Lista de buffets do seletor: admin vê todos, usuário comum vê só o próprio.
-- É SECURITY DEFINER porque cruza `public.empresa` com `calendario.profiles`.
create or replace function public.crm_buffets()
returns table (
  empresa_id   uuid,
  dono_user_id uuid,
  nome         text,
  email        text,
  avatar_url   text
)
language sql
stable
security definer
set search_path to 'public'
as $$
  select e.id,
         e.dono_user_id,
         coalesce(nullif(p.name, ''), p.email, e.nome) as nome,
         p.email,
         p.avatar_url
  from public.empresa e
  join calendario.profiles p on p.user_id = e.dono_user_id
  where e.dono_user_id is not null           -- ignora empresa sem dono (scaffolding)
    and (calendario.has_role(auth.uid(), 'admin'::calendario.app_role)
         or e.id = private.current_empresa_id())
  order by 3;
$$;

grant execute on function public.crm_buffets() to authenticated;

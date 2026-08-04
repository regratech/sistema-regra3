-- ════════════════════════════════════════════════════════════════════════════
-- CRM — Fundação: liga o usuário logado à empresa (modelo multiempresa)
-- ════════════════════════════════════════════════════════════════════════════
-- O app roda no schema `calendario` (profiles/members), onde a separação é por
-- `owner_id`. O CRM/ERP vive no schema `public` (modelo fato/dimensão), onde o
-- RLS isola por `empresa_id` via private.current_empresa_id().
--
-- Esta migration cria a ponte entre os dois mundos de forma preguiçosa: na
-- primeira vez que alguém abre o CRM, public.minha_empresa() cria (ou
-- reaproveita) a empresa do dono e registra o usuário nela. Dono e membros do
-- mesmo buffet caem na MESMA empresa — igual ao calendário compartilhado.

-- Um auth user pertence a uma única empresa.
create unique index if not exists usuario_auth_user_id_key
  on public.usuario (auth_user_id)
  where auth_user_id is not null;

-- ── Seed da empresa nova ────────────────────────────────────────────────────
-- Tipos de evento do método, para o gestor não começar de tela vazia.
create or replace function public.seed_empresa(p_empresa_id uuid)
returns void
language sql
security definer
set search_path to 'public'
as $$
  insert into public.dim_tipo_evento (empresa_id, nome, duracao_h)
  select p_empresa_id, t.nome, t.duracao
  from (values
    ('Casamento',            6::numeric),
    ('Aniversário infantil', 4::numeric),
    ('Aniversário adulto',   5::numeric),
    ('Formatura',            5::numeric),
    ('Debutante (15 anos)',  6::numeric),
    ('Corporativo',          4::numeric),
    ('Confraternização',     4::numeric),
    ('Outro',                null::numeric)
  ) as t(nome, duracao)
  where not exists (
    select 1 from public.dim_tipo_evento d where d.empresa_id = p_empresa_id
  );
$$;

-- ── A ponte ─────────────────────────────────────────────────────────────────
-- Retorna o empresa_id do usuário logado, criando o vínculo se ainda não houver.
-- Idempotente: pode ser chamada em toda abertura do CRM.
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
  v_atual   uuid;
  v_nome    text;
  v_perfil  text;
begin
  if v_uid is null then
    return null;
  end if;

  -- Membro trabalha na empresa do dono; dono/admin trabalha na própria.
  v_dono := coalesce(calendario.meu_dono_id(), v_uid);

  select empresa_id into v_empresa
  from public.usuario
  where auth_user_id = v_dono;

  if v_empresa is null then
    select coalesce(nullif(p.name, ''), p.email, 'Meu Buffet')
      into v_nome
    from calendario.profiles p
    where p.user_id = v_dono;

    insert into public.empresa (nome)
    values (coalesce(v_nome, 'Meu Buffet'))
    returning id into v_empresa;

    insert into public.usuario (empresa_id, auth_user_id, nome, perfil)
    values (v_empresa, v_dono, coalesce(v_nome, 'Dono'), 'dono');

    perform public.seed_empresa(v_empresa);
  end if;

  -- Membro: entra na empresa do dono com o perfil equivalente ao papel dele.
  if v_uid <> v_dono then
    v_perfil := case calendario.meu_papel()
                  when 'admin_equipe' then 'gerente'
                  when 'editor'       then 'comercial'
                  else 'operacional'
                end;

    select empresa_id into v_atual
    from public.usuario
    where auth_user_id = v_uid;

    if v_atual is null then
      insert into public.usuario (empresa_id, auth_user_id, nome, perfil)
      values (v_empresa, v_uid, coalesce(calendario.meu_nome(), 'Membro'), v_perfil);
    else
      update public.usuario
         set empresa_id = v_empresa,
             perfil     = v_perfil
       where auth_user_id = v_uid
         and (empresa_id is distinct from v_empresa or perfil is distinct from v_perfil);
    end if;
  end if;

  return v_empresa;
end;
$$;

grant execute on function public.minha_empresa() to authenticated;

-- ── Permissão de escrita no CRM ─────────────────────────────────────────────
-- Papel 'leitura' do calendário vira perfil 'operacional' aqui: enxerga, não edita.
create or replace function private.pode_editar_crm()
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (
    select 1
    from public.usuario u
    where u.auth_user_id = auth.uid()
      and u.perfil in ('dono', 'gerente', 'comercial', 'financeiro')
  );
$$;

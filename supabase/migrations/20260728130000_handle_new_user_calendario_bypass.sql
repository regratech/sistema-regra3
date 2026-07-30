-- ============================================================================
-- MULTILOGIN — Fase 2: compatibilizar a criação de usuários com o app de
-- precificação (que compartilha auth.users).
--
-- Problema: o trigger public.handle_new_user (app de precificação) LANÇA exceção
-- quando o novo usuário não traz "empresa_id"/"nova_empresa" no metadata,
-- fazendo a criação de qualquer membro do calendário falhar (500 no GoTrue).
--
-- Correção: usuários criados pelo módulo Calendário (metadata app='calendario')
-- são ignorados por esse trigger — eles não pertencem ao app de precificação.
-- Mudança puramente ADITIVA: cadastros de precificação (sem essa flag) seguem
-- exatamente como antes. O trigger calendario.handle_new_user continua provendo
-- o profile + papel 'user' do calendário normalmente.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_empresa_id uuid;
  v_nome       text;
  v_perfil     text;
begin
  -- Módulo Calendário: estes usuários não têm vínculo com o app de precificação.
  if coalesce(new.raw_user_meta_data->>'app', '') = 'calendario' then
    return new;
  end if;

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
  if v_empresa_id is null then
    raise exception
      'Usuario % criado sem "empresa_id" nem "nova_empresa" no metadata. Cadastro deve ser feito pelo administrador com esses dados.', new.email;
  end if;

  insert into public.usuario (empresa_id, auth_user_id, nome, perfil)
  values (v_empresa_id, new.id, v_nome, v_perfil);

  return new;
end;
$function$;

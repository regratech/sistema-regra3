-- Quem está num grupo de acesso, com as informações principais de cada conta.
--
-- Pedido do dono em 15/09/2026: em Configurações, Grupos de acesso, clicar no
-- número de usuários de um grupo mostra a lista de quem tem aquele acesso. É o
-- primeiro passo do envio de e-mail em massa para um grupo (ainda em desenho).
--
-- Precisa ser RPC: último acesso, senha criada e e-mail confirmado moram em
-- auth.users, que a tela não lê.
--
-- Uma linha por vínculo do grupo (vigente ou vencido). Membro de equipe não
-- aparece: ele herda o grupo do dono, e a coluna `equipe` diz quantos são.

create or replace function calendario.grupo_listar_usuarios(p_group_id uuid)
returns table (
  user_id           uuid,
  nome              text,
  email             text,
  telefone          text,
  origem            text,
  data_inicio       timestamptz,
  data_fim          timestamptz,
  vigente           boolean,
  conta_criada_em   timestamptz,
  ultimo_acesso     timestamptz,
  tem_senha         boolean,
  email_confirmado  boolean,
  equipe            integer,
  compras_pagas     integer,
  ultima_compra     timestamptz,
  endereco_bloqueado boolean
)
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $$
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas administradores podem ver os usuários de um grupo.' using errcode = '42501';
  end if;

  return query
  select u.user_id,
         coalesce(nullif(btrim(pr.name), ''), nullif(btrim(au.raw_user_meta_data ->> 'nome'), ''), au.email)::text,
         lower(coalesce(au.email, pr.email))::text,
         c.telefone,
         u.origem,
         u.data_inicio,
         u.data_fim,
         (u.data_fim is null or u.data_fim > now()),
         au.created_at,
         au.last_sign_in_at,
         -- Conta criada pelo convite ou pela compra nasce com a marca, e o app
         -- tira a marca quando a pessoa cria a senha.
         not coalesce(au.raw_user_meta_data -> 'precisa_definir_senha' = 'true'::jsonb, false),
         au.email_confirmed_at is not null,
         (select count(*) from calendario.members m where m.owner_id = u.user_id)::integer,
         coalesce(c.compras_pagas, 0),
         c.ultima_compra,
         calendario.email_bloqueio_ativo(lower(au.email)) is not null
    from calendario.user_access_groups u
    join auth.users au on au.id = u.user_id
    left join calendario.profiles pr on pr.user_id = u.user_id
    -- O comprador ligado à conta; sem ligação, o do mesmo e-mail.
    left join lateral (
      select gc.telefone, gc.compras_pagas, gc.ultima_compra
        from calendario.guru_compradores gc
       where gc.user_id = u.user_id or gc.email_norm = lower(au.email)
       order by (gc.user_id = u.user_id) desc nulls last, gc.ultima_compra desc nulls last
       limit 1
    ) c on true
   where u.group_id = p_group_id
   order by (u.data_fim is null or u.data_fim > now()) desc,
            coalesce(nullif(btrim(pr.name), ''), au.email);
end;
$$;

comment on function calendario.grupo_listar_usuarios(uuid) is
  'Tela (admin). As contas de um grupo de acesso (vigentes e vencidas), com contato, origem, prazo, último acesso, senha, equipe, compras e se o e-mail está na lista de bloqueio.';

revoke all on function calendario.grupo_listar_usuarios(uuid) from public, anon;
grant execute on function calendario.grupo_listar_usuarios(uuid) to authenticated;

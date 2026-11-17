-- Encomendas dentro do Regra+: a porta de entrada no banco.
--
-- O servidor das Encomendas (outro repositório) chama esta função pelo
-- PostgREST com o token da própria pessoa logada:
--   POST /rest/v1/rpc/minha_entrada_nas_encomendas   (Content-Profile: calendario)
-- e recebe quem é, de quem é o buffet, que papel tem, se é admin do Regra+, se
-- o grupo de acesso dela liga a aba Encomendas e se a conta está bloqueada.
--
-- 1. calendario.minha_entrada_nas_encomendas(): devolve um jsonb com
--      usuario_id, email, dono_id, papel, admin, tem_aba, bloqueado
--    ou NULL quando não há ninguém logado (auth.uid() nulo).
--
--    papel é SEMPRE um destes quatro: 'dono' | 'admin_equipe' | 'editor' |
--    'leitura'. Quem não é membro de equipe é o dono ('dono'). Quem é membro
--    leva o papel de members.permissions->>'role'. Se esse papel estiver
--    ausente, vazio ou for qualquer outro valor (inclusive 'dono', que não é
--    papel de membro), a função devolve 'leitura': o mais seguro, só consulta.
--    O servidor das Encomendas trata qualquer resposta fora desse formato como
--    resposta quebrada, então a função nunca devolve um quinto valor.
--
--    tem_aba: o admin sempre; os demais quando a chave 'encomendas' está nas
--    funcionalidades dos grupos de acesso deles (conta bloqueada não tem
--    nenhuma, ver minhas_funcionalidades).
--
-- 2. calendario.funcionalidades_com_tela(): ganha a chave 'encomendas' (as 11
--    de hoje, de 20261013150000_produtos_e_precos.sql, mais a nova). Ninguém
--    ganha a funcionalidade aqui: o admin liga nos grupos de acesso.
--
-- NÃO APLICADA: o dono aplica à mão.
set local lock_timeout = '5s';

do $pre$
declare _falta text[] := '{}';
begin
  if to_regclass('calendario.members') is null then
    _falta := _falta || '20260728120000_members_multilogin (calendario.members)'::text;
  end if;
  if to_regprocedure('calendario.meu_dono_id()') is null then
    _falta := _falta || '20260729190000_multilogin_fase2_papeis (calendario.meu_dono_id)'::text;
  end if;
  if to_regprocedure('calendario.has_role(uuid, calendario.app_role)') is null then
    _falta := _falta || '20260723120000_calendario_schema (calendario.has_role)'::text;
  end if;
  if to_regprocedure('calendario.minhas_funcionalidades()') is null then
    _falta := _falta || '20261007180000_buffet_situacao_e_convites (calendario.minhas_funcionalidades)'::text;
  end if;
  if to_regprocedure('calendario.minha_conta_bloqueada()') is null then
    _falta := _falta || '20261007180000_buffet_situacao_e_convites (calendario.minha_conta_bloqueada)'::text;
  end if;
  if to_regprocedure('calendario.funcionalidades_com_tela()') is null then
    _falta := _falta || '20260915100000_emails_validacao (calendario.funcionalidades_com_tela)'::text;
  end if;
  if cardinality(_falta) > 0 then
    raise exception 'Aplique antes: %', array_to_string(_falta, '; ');
  end if;
end
$pre$;

-- ════════════════════════════════════════════════════════════════════════════
-- 1. A função da entrada
-- ════════════════════════════════════════════════════════════════════════════
create or replace function calendario.minha_entrada_nas_encomendas()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $fn$
declare
  _uid      uuid := auth.uid();
  _e_membro boolean;
  _papel    text;
  _admin    boolean;
begin
  if _uid is null then
    return null;
  end if;

  select true, m.permissions ->> 'role'
    into _e_membro, _papel
    from calendario.members m
   where m.member_user_id = _uid
   limit 1;

  if not coalesce(_e_membro, false) then
    _papel := 'dono';
  elsif _papel is null or _papel not in ('admin_equipe', 'editor', 'leitura') then
    -- Papel ausente, vazio ou desconhecido: só consulta. Nunca um valor fora
    -- dos quatro que o servidor das Encomendas aceita.
    _papel := 'leitura';
  end if;

  _admin := coalesce(calendario.has_role(_uid, 'admin'), false);

  return jsonb_build_object(
    'usuario_id', _uid,
    'email',      auth.email(),
    'dono_id',    coalesce(calendario.meu_dono_id(), _uid),
    'papel',      _papel,
    'admin',      _admin,
    'tem_aba',    _admin or 'encomendas' = any (calendario.minhas_funcionalidades()),
    'bloqueado',  calendario.minha_conta_bloqueada()
  );
end;
$fn$;

comment on function calendario.minha_entrada_nas_encomendas() is
  'Quem é a conta logada para as Encomendas (20261117120000): usuario_id, email, dono_id, papel (dono, admin_equipe, editor ou leitura; papel de membro ausente ou desconhecido vira leitura), admin, tem_aba e bloqueado. Nulo sem login.';

revoke all on function calendario.minha_entrada_nas_encomendas() from public, anon, service_role;
grant execute on function calendario.minha_entrada_nas_encomendas() to authenticated;

-- ════════════════════════════════════════════════════════════════════════════
-- 2. A chave nova do grupo de acesso
-- ════════════════════════════════════════════════════════════════════════════
create or replace function calendario.funcionalidades_com_tela()
returns text[]
language sql
immutable
set search_path to 'calendario', 'public'
as $$
  select array['eventos', 'proximas_acoes', 'operacoes', 'operacoes_acoes', 'crm',
               'financeiro', 'solucoes', 'meus_dados', 'equipe', 'conversas',
               'produtos', 'encomendas']::text[];
$$;

revoke all on function calendario.funcionalidades_com_tela() from public, anon, authenticated, service_role;

-- Conferência (rodar à mão):
-- select calendario.minha_entrada_nas_encomendas();   -- logado: o jsonb; sem login: null
-- select 'encomendas' = any (calendario.funcionalidades_com_tela());   -- true
-- select has_function_privilege('anon', 'calendario.minha_entrada_nas_encomendas()', 'execute');   -- false
-- select has_function_privilege('authenticated', 'calendario.minha_entrada_nas_encomendas()', 'execute');   -- true

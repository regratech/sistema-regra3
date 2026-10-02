-- Cliente com telefone obrigatório e único no buffet; exclusão com aviso.
--
-- Pedido do dono (28/09/2026): para cadastrar um cliente novo só o nome e o
-- telefone são obrigatórios (o resto vem com o tempo), o telefone é a chave
-- do cliente dentro do buffet e o cliente pode ser excluído, com aviso.
--
-- A CHAVE DO TELEFONE. O mesmo número está gravado de jeitos diferentes: o
-- cadastro antigo guarda o nacional com máscara ("(11) 98255-7719") e o campo
-- novo (TelefoneInput) guarda E.164 ("+5511987650001"). Comparar o texto faria
-- o mesmo telefone parecer dois. Por isso a unicidade vale sobre a chave, que
-- reduz qualquer forma aos dígitos com o DDI. A regra é a mesma de chaveDoTelefone
-- em src/lib/telefone.ts (os dois lados testam a mesma lista de casos):
--   só os dígitos; sem dígito não há chave;
--   sem "+" na frente e com 10 ou 11 dígitos é o nacional brasileiro: ganha 55;
--   "5555" na frente com mais de 13 dígitos é o DDI dobrado (o campo colou
--   "+55" num número já digitado com 55): sai um 55 por vez. Com 13 dígitos é
--   o DDD 55 (Rio Grande do Sul) e fica.
-- A unicidade é por buffet (empresa_id): o mesmo número pode ser cliente de
-- dois buffets.
--
-- A EXCLUSÃO. Sai só o cliente sem história: com negócio, contrato, NPS,
-- indicação feita por ele, operação ou lançamento no Financeiro o banco recusa
-- e diz o que está no caminho. Contatos, documentos, interações e compromissos
-- vão junto (a cascata que já existe). Só o dono, o admin da equipe e o admin
-- do sistema excluem; o vendedor continua criando e editando. Excluir passa só
-- pela RPC crm_cliente_excluir: o DELETE direto na tabela sai de authenticated.
set local lock_timeout = '5s';

-- ═══════════════════════════════════════════════════════════════════════════
-- 0. ANTES DE TUDO, A TRAVA DA AUTOPROMOÇÃO
-- ═══════════════════════════════════════════════════════════════════════════
-- Quem exclui é decidido por empresa.dono_user_id e usuario.perfil. Enquanto o
-- membro logado puder gravar nessas duas tabelas (a política tenant_isolation
-- FOR ALL e o INSERT e o UPDATE de authenticated, que a 20260927121000 tira),
-- o vendedor se promove a dono com um update e exclui cliente. Em 28/09/2026
-- o banco ainda estava assim. Sem a trava a migração para aqui, em vez de abrir
-- a exclusão para qualquer vendedor.
do $trava$
declare
  _abertos text;
begin
  select string_agg(a.o_que, ', ' order by a.o_que)
    into _abertos
    from (select format('%s de authenticated em public.%s', p.privilegio, t.tabela) as o_que
            from unnest(array['usuario', 'empresa']) as t (tabela)
           cross join unnest(array['INSERT', 'UPDATE']) as p (privilegio)
           where has_table_privilege('authenticated', format('public.%I', t.tabela), p.privilegio)
          union all
          select format('política %s em public.%s', pol.policyname, pol.tablename)
            from pg_policies pol
           where pol.schemaname = 'public'
             and pol.tablename in ('usuario', 'empresa')
             and pol.policyname = 'tenant_isolation') a;

  if _abertos is not null then
    raise exception 'Aplique 20260927121000_papeis_sem_autopromocao antes: sem ela o vendedor se promove a dono e exclui cliente. Ainda aberto: %', _abertos;
  end if;
end $trava$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. A CHAVE DO TELEFONE
-- ═══════════════════════════════════════════════════════════════════════════
-- O "+" da frente vale depois de tirar das pontas o mesmo espaço que o trim()
-- do JavaScript tira: sem isso um espaço especial colado da planilha faria os
-- dois lados discordarem. Os dígitos são só 0 a 9, como o \D do JavaScript.
create or replace function public.telefone_chave(_t text)
returns text
language plpgsql
immutable
parallel safe
set search_path to ''
as $fn$
declare
  _d text := regexp_replace(coalesce(_t, ''), '[^0-9]', '', 'g');
begin
  if _d = '' then
    return null;
  end if;
  if coalesce(_t, '') !~ '^[\t\n\v\f\r \xa0\x1680\x2000-\x200a\x2028\x2029\x202f\x205f\x3000\xfeff]*[+]'
     and length(_d) in (10, 11) then
    _d := '55' || _d;
  end if;
  while left(_d, 4) = '5555' and length(_d) > 13 loop
    _d := substr(_d, 3);
  end loop;
  return _d;
end;
$fn$;

comment on function public.telefone_chave(text) is
  'Chave do telefone do cliente: os dígitos com o DDI, a mesma regra de chaveDoTelefone em src/lib/telefone.ts. É por ela que o telefone é único no buffet.';

-- A tela e as Edge Functions usam; anon, não. O check e o índice abaixo rodam
-- com o papel de quem grava, por isso authenticated e service_role precisam.
revoke execute on function public.telefone_chave(text) from public, anon;
grant execute on function public.telefone_chave(text) to authenticated, service_role;

-- Antes das regras: nenhum cliente sem telefone e nenhum telefone repetido no
-- mesmo buffet pela chave. Havendo, a migração para aqui com a lista (o índice
-- sozinho falharia com um erro seco, sem dizer quem).
do $$
declare
  _sem       text;
  _repetidos text;
begin
  select string_agg(format('%s (%s)', c.nome, c.id), '; ' order by c.nome)
    into _sem
    from public.dim_cliente c
   where public.telefone_chave(c.telefone) is null;

  select string_agg(format('buffet %s, chave %s: %s', g.empresa_id, g.chave, g.quem), '; '
                    order by g.empresa_id, g.chave)
    into _repetidos
    from (select c.empresa_id,
                 public.telefone_chave(c.telefone) as chave,
                 string_agg(format('%s [%s]', c.nome, c.telefone), ', ' order by c.nome) as quem
            from public.dim_cliente c
           where public.telefone_chave(c.telefone) is not null
           group by 1, 2
          having count(*) > 1) g;

  if _repetidos is not null then
    raise exception 'Telefone repetido no mesmo buffet. Junte ou corrija estes clientes antes de rodar a migração: %', _repetidos;
  end if;
  if _sem is not null then
    raise exception 'Cliente sem telefone. Preencha o telefone destes clientes antes de rodar a migração: %', _sem;
  end if;
end $$;

-- O DDI dobrado ("+5555" e o resto, de um cadastro de 28/09) vira o E.164
-- certo. A chave já trata os dois como o mesmo número; aqui a tela passa a
-- mostrar (11) 98449-1012 em vez dos dígitos soltos. Só muda quem tem "+" e
-- cuja chave perdeu dígitos: o DDD 55 com 13 dígitos não entra.
update public.dim_cliente
   set telefone = '+' || public.telefone_chave(telefone)
 where btrim(telefone) like '+%'
   and public.telefone_chave(telefone) <> regexp_replace(telefone, '[^0-9]', '', 'g');

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. TELEFONE OBRIGATÓRIO E ÚNICO NO BUFFET
-- ═══════════════════════════════════════════════════════════════════════════
-- A unique antiga comparava o texto: "(11) 98765-0001" e "+5511987650001"
-- passavam como dois clientes. A nova cobre a antiga (texto igual dá chave
-- igual). Com as duas no ar a repetição exata responderia com o nome velho,
-- mas a tela reconhece a repetição pelo nome uq_dim_cliente_telefone.
alter table public.dim_cliente drop constraint if exists dim_cliente_empresa_id_telefone_key;

alter table public.dim_cliente drop constraint if exists dim_cliente_telefone_obrigatorio;
alter table public.dim_cliente add constraint dim_cliente_telefone_obrigatorio
  check (public.telefone_chave(telefone) is not null);

create unique index if not exists uq_dim_cliente_telefone
  on public.dim_cliente (empresa_id, public.telefone_chave(telefone));

comment on index public.uq_dim_cliente_telefone is
  'Um cliente por telefone no buffet, comparando pela chave (qualquer formato gravado). A tela traduz o 23505 com este nome.';

-- Para a tela conferir antes de gravar: o cliente do buffet com o mesmo
-- telefone, em qualquer formato, menos o que está sendo editado. Lê como quem
-- chama (RLS): o vendedor só enxerga o próprio buffet.
create or replace function public.crm_cliente_com_telefone(_empresa uuid, _telefone text, _ignorar uuid default null)
returns table (id uuid, nome text, ativo boolean)
language sql
stable
security invoker
set search_path to ''
as $fn$
  select c.id, c.nome, c.ativo
    from public.dim_cliente c
   where c.empresa_id = _empresa
     and public.telefone_chave(c.telefone) = public.telefone_chave(_telefone)
     and (_ignorar is null or c.id <> _ignorar)
   limit 1;
$fn$;

revoke execute on function public.crm_cliente_com_telefone(uuid, text, uuid) from public, anon;
grant execute on function public.crm_cliente_com_telefone(uuid, text, uuid) to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. A EXCLUSÃO DO CLIENTE
-- ═══════════════════════════════════════════════════════════════════════════
-- Quem exclui: o admin do sistema, ou quem enxerga o buffet no CRM e é o dono
-- (empresa.dono_user_id ou usuario com perfil dono) ou o admin da equipe
-- (calendario.members do dono com o papel admin_equipe). O gerente espelhado
-- pelo admin da equipe entra pelo members, não pelo perfil. O dono_user_id e o
-- perfil só valem porque o membro não grava neles (a trava da seção 0); no
-- members só escrevem o dono, o admin da equipe e o admin do sistema.
create or replace function private.crm_pode_excluir_cliente(_empresa uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $fn$
  select private.e_admin()
      or (coalesce(_empresa = private.empresa_do_buffet(), false)
          and (exists (select 1 from public.empresa e
                        where e.id = _empresa and e.dono_user_id = auth.uid())
               or exists (select 1 from public.usuario u
                           where u.empresa_id = _empresa and u.auth_user_id = auth.uid() and u.perfil = 'dono')
               or exists (select 1 from calendario.members m
                            join public.empresa e on e.dono_user_id = m.owner_id
                           where e.id = _empresa
                             and m.member_user_id = auth.uid()
                             and m.permissions->>'role' = 'admin_equipe')));
$fn$;

revoke execute on function private.crm_pode_excluir_cliente(uuid) from public, anon, authenticated;

-- O que segura o cliente: as chaves RESTRICT (negócio, contrato, NPS,
-- indicação) e as SET NULL que deixariam história sem dono (operação e
-- lançamento no Financeiro). A ordem é a da mensagem de crm_cliente_excluir.
create or replace function private.crm_cliente_bloqueios(_id uuid)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $fn$
  select jsonb_build_object(
    'negocios',   (select count(*) from public.fato_lead x where x.cliente_id = _id),
    'contratos',  (select count(*) from public.fato_contrato x where x.cliente_id = _id),
    'nps',        (select count(*) from public.fato_nps x where x.cliente_id = _id),
    'indicacoes', (select count(*) from public.fato_indicacao x where x.cliente_indicador_id = _id),
    'operacoes',  (select count(*) from calendario.operacoes x where x.cliente_id = _id),
    'receitas',   (select count(*) from public.fin_receita x where x.cliente_id = _id));
$fn$;

revoke execute on function private.crm_cliente_bloqueios(uuid) from public, anon, authenticated;

-- Para o aviso da tela: o que segura o cliente, o que vai junto e se quem
-- pergunta pode excluir. Lê só quem enxerga o cliente.
create or replace function public.crm_cliente_exclusao(_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $fn$
declare
  _c record;
begin
  select c.id, c.empresa_id, c.nome into _c from public.dim_cliente c where c.id = _id;
  if not found then
    raise exception 'Esse cliente não existe mais' using errcode = 'no_data_found';
  end if;
  if not coalesce(private.e_admin() or _c.empresa_id = private.empresa_do_buffet(), false) then
    raise exception 'Sem permissão para ver este cliente' using errcode = 'insufficient_privilege';
  end if;

  return jsonb_build_object(
    'nome', _c.nome,
    'pode_excluir', private.crm_pode_excluir_cliente(_c.empresa_id),
    'bloqueios', private.crm_cliente_bloqueios(_c.id),
    'vai_junto', jsonb_build_object(
      'contatos',     (select count(*) from public.cliente_contato x where x.cliente_id = _c.id),
      'documentos',   (select count(*) from public.crm_documento x where x.cliente_id = _c.id),
      'interacoes',   (select count(*) from public.crm_interacao x where x.cliente_id = _c.id),
      'compromissos', (select count(*) from public.crm_compromisso x where x.cliente_id = _c.id)));
end;
$fn$;

revoke execute on function public.crm_cliente_exclusao(uuid) from public, anon;
grant execute on function public.crm_cliente_exclusao(uuid) to authenticated, service_role;

-- Exclui de verdade. A linha fica travada do começo ao fim: negócio, operação
-- ou lançamento que chegue agora para este cliente espera (a chave estrangeira
-- segura a mesma linha) e depois falha, em vez de ficar sem cliente. A tela
-- recebe os arquivos dos documentos para tirar do Storage (crm-documentos),
-- como excluirDocumento já faz: a linha do documento sai na cascata.
create or replace function public.crm_cliente_excluir(_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  _c         record;
  _bloqueios jsonb;
  _b         record;
  _n         integer;
  _docs      jsonb;
begin
  select c.id, c.empresa_id, btrim(c.nome) as nome into _c
    from public.dim_cliente c
   where c.id = _id
     for update;
  if not found then
    raise exception 'Esse cliente não existe mais' using errcode = 'no_data_found';
  end if;
  if not private.crm_pode_excluir_cliente(_c.empresa_id) then
    raise exception 'Só o dono e o admin da equipe excluem cliente' using errcode = 'insufficient_privilege';
  end if;

  -- Uma frase só, com o primeiro que está no caminho: negócios primeiro.
  _bloqueios := private.crm_cliente_bloqueios(_c.id);
  for _b in
    select v.chave, v.singular, v.plural, v.este, v.estes
      from (values
        (1, 'negocios',   'negócio',                  'negócios',                  'o negócio',            'os negócios'),
        (2, 'contratos',  'contrato',                 'contratos',                 'o contrato',           'os contratos'),
        (3, 'nps',        'resposta de NPS',          'respostas de NPS',          'a resposta de NPS',    'as respostas de NPS'),
        (4, 'indicacoes', 'indicação registrada',     'indicações registradas',    'a indicação',          'as indicações'),
        (5, 'operacoes',  'operação em Operações',    'operações em Operações',    'a operação',           'as operações'),
        (6, 'receitas',   'lançamento no Financeiro', 'lançamentos no Financeiro', 'o lançamento',         'os lançamentos')
      ) as v (ordem, chave, singular, plural, este, estes)
     order by v.ordem
  loop
    _n := (_bloqueios ->> _b.chave)::integer;
    if _n > 0 then
      raise exception '% tem % %. Exclua % antes de excluir o cliente.',
        _c.nome, _n,
        case when _n = 1 then _b.singular else _b.plural end,
        case when _n = 1 then _b.este else _b.estes end
        using errcode = 'check_violation';
    end if;
  end loop;

  select coalesce(jsonb_agg(d.arquivo_url order by d.criado_em, d.id), '[]'::jsonb)
    into _docs
    from public.crm_documento d
   where d.cliente_id = _c.id
     and nullif(btrim(d.arquivo_url), '') is not null;

  delete from public.dim_cliente where id = _c.id;

  return jsonb_build_object('documentos', _docs);
end;
$fn$;

revoke execute on function public.crm_cliente_excluir(uuid) from public, anon;
grant execute on function public.crm_cliente_excluir(uuid) to authenticated, service_role;

-- Excluir só pela RPC. TRUNCATE sai junto: ele passa por cima do RLS e
-- apagaria os clientes de todos os buffets. As Edge Functions (service_role)
-- ficam como estão.
revoke delete, truncate on public.dim_cliente from authenticated, anon;

-- Conferência (rodar à mão):
-- select public.telefone_chave('(11) 98765-0001'), public.telefone_chave('+555511987650001');  -- as duas 5511987650001
-- select * from public.crm_cliente_com_telefone('<empresa>', '+55 11 98765-0001');           -- acha em qualquer formato
-- select public.crm_cliente_exclusao('<cliente>');                                             -- o aviso da tela
-- select has_table_privilege('authenticated', 'public.dim_cliente', 'delete');                 -- false

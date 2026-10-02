-- Cadastro sempre em dia: nenhuma cópia fica velha (pedido do dono, 29/09/2026,
-- depois de trocar o nome em "Meus dados" e o histórico continuar com o
-- antigo: "garanta que isso não aconteça mais, faça todos os testes, não
-- apenas com nome mas qualquer outro dado de cadastro").
--
-- A migração 20260929140000 já leva o nome de Meus dados para o CRM, a equipe
-- e o histórico. A auditoria do mesmo dia achou as cópias que ainda ficavam
-- para trás; esta migração fecha cada uma no banco, por gatilho, para valer
-- em qualquer caminho (tela, Edge Function, painel do Supabase, agente):
--
-- Pessoas
-- P1. O responsável das ações de campanha (calendario.actions.responsible)
--     guarda o NOME; a regra do editor compara esse nome com o da equipe.
--     Renomear alguém agora troca as ações dele. Antes só a Edge Function
--     editar-membro fazia isso; o gatilho de Meus dados deixava o editor sem
--     as próprias ações.
-- P2. Entrar no CRM não muda mais o perfil do membro: provisionar_empresa só
--     grava o perfil do dono. Quem manda no perfil do membro é o espelho da
--     equipe (calendario.espelhar_membro_no_crm).
-- P3. O nome que o dono troca em Minha equipe chega ao Meus dados do membro
--     com login. O e-mail de Meus dados é o do login (P4).
-- P4. O e-mail do login (auth.users) chega em Meus dados e na equipe.
-- P5. Quem sai da equipe sai do CRM: a ficha é apagada quando nada aponta para
--     ela, ou fica inativa (coluna nova public.usuario.ativo) para os registros
--     antigos continuarem com o nome.
-- P6. Os nomes guardados dentro do histórico (troca de responsável e
--     interação apagada) acompanham a pessoa, como o autor já acompanha.
-- P7. O nome do buffet (public.empresa.nome, o que o agente de WhatsApp fala)
--     acompanha o nome do dono em Meus dados, como já mostram as telas.
--
-- Clientes
-- C1. Renomear o cliente troca só as cópias exatas do nome dele (título do
--     negócio, nome do evento, descrição do faturamento, nome da degustação
--     individual). O que alguém digitou diferente fica como está.
-- C2. O cliente da operação é o do negócio; o do faturamento é o da
--     operação.
--
-- Travas (revisão do mesmo dia): como o nome agora anda sozinho entre as
-- tabelas, só a chave de serviço liga um login à equipe (seção 0b), o nome da
-- equipe é gravado sem espaço nas pontas (0b) e quem é da equipe não pega, em
-- Meus dados, o nome de outra pessoa da equipe (seção 1).
--
-- As decisões de 29/09/2026 que valem aqui: o NOME acompanha a pessoa em todo
-- lugar, inclusive no histórico; o CARGO no histórico fica o da época.
set local lock_timeout = '5s';

-- ── 0. A pessoa inativa (P5) ──
alter table public.usuario
  add column if not exists ativo boolean not null default true;

comment on column public.usuario.ativo is
  'Falso quando a pessoa saiu da equipe mas ainda aparece em registros antigos (29/09/2026): o nome continua, ela não entra nas listas de escolha.';

-- ── 0b. Quem liga o login à equipe e o nome da equipe (revisão de 29/09/2026) ──
-- Com os gatilhos desta migração, o nome de uma linha de calendario.members
-- chega ao Meus dados do login ligado a ela e dali ao CRM, ao nome do buffet e
-- às ações. Só que o dono grava members pela API (members_own) e
-- member_user_id não tinha trava: qualquer pessoa logada podia ligar na
-- própria equipe o login de outra (o dono de outro buffet, por exemplo) e
-- trocar o Meus dados, o nome do buffet e as ações dela. Isso já tirava o CRM
-- de quem era ligado assim, porque calendario.meu_dono_id() passava a apontar
-- para quem forjou. Quem liga o login é a criar-membro, com a chave de
-- serviço (e o admin); pela API só dá para soltar.
create or replace function private.membro_login_so_pelo_servico()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if auth.uid() is null or calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    return new;
  end if;
  if new.member_user_id is not null
     and (tg_op = 'INSERT' or new.member_user_id is distinct from old.member_user_id) then
    raise exception 'O acesso do membro só pode ser criado em Minha equipe'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$fn$;

revoke execute on function private.membro_login_so_pelo_servico() from public, anon, authenticated;

drop trigger if exists trg_membro_login_so_pelo_servico on calendario.members;
create trigger trg_membro_login_so_pelo_servico
  before insert or update of member_user_id on calendario.members
  for each row execute function private.membro_login_so_pelo_servico();

-- O nome da equipe é gravado sem espaço nas pontas, como o e-mail
-- (calendario.membro_exige_email): a regra do editor compara o responsável das
-- ações com members.name letra por letra, e um " Ana " gravado direto deixava
-- o editor sem as próprias ações.
create or replace function private.membro_nome_aparado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  new.name := btrim(new.name);
  return new;
end;
$fn$;

revoke execute on function private.membro_nome_aparado() from public, anon, authenticated;

drop trigger if exists trg_membro_nome_aparado on calendario.members;
create trigger trg_membro_nome_aparado
  before insert or update of name on calendario.members
  for each row execute function private.membro_nome_aparado();

-- ── 1. Meus dados: CRM, equipe, ações do próprio calendário e nome do buffet (P1 e P7) ──
-- O começo é o da migração 20260929140000, sem mudança. Entram duas cópias:
-- o nome do buffet (o dono de hoje é o buffet: é o que crm_buffets mostra) e o
-- responsável das ações do calendário da própria pessoa. As ações da equipe do
-- dono trocam pelo gatilho da seção 2, que dispara quando este muda
-- calendario.members.
-- Revisão de 29/09/2026: quem é da equipe de alguém não pega, em Meus dados, o
-- nome de outra pessoa dessa equipe (outro membro, o dono ou um nome que já
-- está nas ações do dono). A regra do editor (actions_member_editor_update)
-- libera as ações pelo nome: a pessoa passaria a editar as ações do outro, e
-- as dela se juntariam às do outro sem volta. Quando a troca vem de Minha
-- equipe, a equipe já tem o nome novo e nada é recusado: ali quem decide é o
-- dono. No cadastro (insert) nunca recusa: o login novo não pode falhar.
create or replace function private.nome_do_perfil_no_crm()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  _nome   text := nullif(btrim(new.name), '');
  _antigo text;
begin
  if _nome is null then
    return null;
  end if;
  if tg_op = 'UPDATE' and nullif(btrim(old.name), '') is not distinct from _nome then
    return null;
  end if;

  if tg_op = 'UPDATE'
     and exists (select 1 from calendario.members m
                  where m.member_user_id = new.user_id
                    and m.name is distinct from _nome
                    and (exists (select 1 from calendario.members o
                                  where o.owner_id = m.owner_id
                                    and o.id <> m.id
                                    and btrim(o.name) = _nome)
                         or exists (select 1 from calendario.profiles d
                                     where d.user_id = m.owner_id
                                       and btrim(d.name) = _nome)
                         or exists (select 1 from calendario.actions a
                                     where a.user_id = m.owner_id
                                       and btrim(a.responsible) = _nome))) then
    raise exception 'Já existe outra pessoa com o nome % nesta equipe. Escolha um nome diferente.', _nome
      using errcode = 'unique_violation';
  end if;

  update public.usuario u
     set nome = _nome
   where u.auth_user_id = new.user_id
     and u.nome is distinct from _nome;

  -- O membro com login também muda na equipe do dono; o espelho da equipe
  -- (calendario.espelhar_membro_no_crm) só copia o nome e não mexe no perfil.
  update calendario.members m
     set name = _nome
   where m.member_user_id = new.user_id
     and m.name is distinct from _nome;

  -- O nome do buffet é o nome do dono (29/09/2026): o agente de WhatsApp lê
  -- public.empresa.nome, que nascia como foto e ficava para trás.
  update public.empresa e
     set nome = _nome
   where e.dono_user_id = new.user_id
     and e.nome is distinct from _nome;

  -- As ações do calendário da própria pessoa em que ela é a responsável. Se
  -- alguém da equipe dela tem o nome antigo, não dá para saber de quem é cada
  -- ação; se tem o nome novo, as ações das duas pessoas se juntariam sem
  -- volta. Nos dois casos ficam como estão (quem trocou escolhe de novo na
  -- tela).
  if tg_op = 'UPDATE' then
    _antigo := nullif(btrim(old.name), '');
  end if;
  if _antigo is not null
     and not exists (select 1 from calendario.members m
                      where m.owner_id = new.user_id
                        and nullif(btrim(m.name), '') in (_antigo, _nome)) then
    update calendario.actions a
       set responsible = _nome
     where a.user_id = new.user_id
       and btrim(a.responsible) = _antigo;
  end if;
  return null;
end;
$fn$;

revoke execute on function private.nome_do_perfil_no_crm() from public, anon, authenticated;

drop trigger if exists trg_profiles_nome_no_crm on calendario.profiles;
create trigger trg_profiles_nome_no_crm
  after insert or update of name on calendario.profiles
  for each row execute function private.nome_do_perfil_no_crm();

-- ── 2. Renomear na equipe troca as ações do calendário do dono (P1) ──
-- A regra do editor (actions_member_editor_update) compara responsible com
-- calendario.meu_nome(), que lê members.name: as duas cópias precisam andar
-- juntas. O texto gravado é o de members.name, igual ao que meu_nome() devolve.
-- Homônimo: se outra pessoa do mesmo calendário (outro membro ou o próprio
-- dono) tem o nome antigo, as ações ficam como estão, porque não dá para saber
-- de quem é cada uma. Decisão de 29/09/2026: não trocar é o que não tira ação
-- de ninguém sem aviso. O mesmo vale quando o nome novo já é de outra pessoa:
-- trocar juntaria as ações das duas sem volta (revisão do mesmo dia).
create or replace function private.nome_do_membro_nas_acoes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  _antigo text := nullif(btrim(old.name), '');
  _novo   text := nullif(btrim(new.name), '');
begin
  if _antigo is null or _novo is null or _antigo = _novo then
    return null;
  end if;
  if exists (select 1 from calendario.members m
              where m.owner_id = new.owner_id
                and m.id <> new.id
                and nullif(btrim(m.name), '') in (_antigo, _novo))
     or exists (select 1 from calendario.profiles p
                 where p.user_id = new.owner_id
                   and nullif(btrim(p.name), '') in (_antigo, _novo)) then
    return null;
  end if;

  update calendario.actions a
     set responsible = new.name
   where a.user_id = new.owner_id
     and btrim(a.responsible) = _antigo;
  return null;
end;
$fn$;

revoke execute on function private.nome_do_membro_nas_acoes() from public, anon, authenticated;

drop trigger if exists trg_membro_nome_nas_acoes on calendario.members;
create trigger trg_membro_nome_nas_acoes
  after update of name on calendario.members
  for each row execute function private.nome_do_membro_nas_acoes();

-- ── 3. Da equipe para o Meus dados do membro com login (P3) ──
-- A editar-membro grava o login e a equipe, mas não calendario.profiles. Sem
-- laço com trg_profiles_nome_no_crm: os dois gatilhos param quando o valor já
-- é o mesmo (is distinct from).
-- Só o nome (revisão de 29/09/2026). O e-mail de Meus dados é o do login e
-- chega pelo gatilho da seção 4: a editar-membro troca o login antes da
-- equipe. Copiar o e-mail da equipe deixava Meus dados diferente do login
-- quando alguém gravava members.email direto pela API.
create or replace function private.membro_no_meus_dados()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  _nome text := nullif(btrim(new.name), '');
begin
  if new.member_user_id is null or _nome is null or old.name is not distinct from new.name then
    return null;
  end if;

  update calendario.profiles p
     set name = _nome
   where p.user_id = new.member_user_id
     and p.name is distinct from _nome;
  return null;
end;
$fn$;

revoke execute on function private.membro_no_meus_dados() from public, anon, authenticated;

drop trigger if exists trg_membro_no_meus_dados on calendario.members;
create trigger trg_membro_no_meus_dados
  after update of name on calendario.members
  for each row execute function private.membro_no_meus_dados();

-- ── 4. O e-mail do login chega em Meus dados e na equipe (P4) ──
-- calendario.handle_new_user copia o e-mail no cadastro; faltava a troca. Vale
-- para a editar-usuario, a editar-membro, o fluxo de troca de e-mail do Auth e
-- o painel do Supabase. Uma cópia que não cabe (e-mail repetido na equipe, por
-- exemplo) vira aviso no log e não derruba a troca do login.
create or replace function private.email_do_login_nas_copias()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  _email text := nullif(btrim(new.email), '');
begin
  if _email is null or _email is not distinct from nullif(btrim(old.email), '') then
    return null;
  end if;

  begin
    update calendario.profiles p
       set email = _email
     where p.user_id = new.id
       and p.email is distinct from _email;
  exception when unique_violation or check_violation then
    raise warning 'E-mail do login % não foi copiado para Meus dados: %', new.id, sqlerrm;
  end;

  begin
    update calendario.members m
       set email = _email
     where m.member_user_id = new.id
       and m.email is distinct from lower(_email);
  exception when unique_violation or check_violation then
    raise warning 'E-mail do login % não foi copiado para a equipe: %', new.id, sqlerrm;
  end;
  return null;
end;
$fn$;

revoke execute on function private.email_do_login_nas_copias() from public, anon, authenticated;

-- auth.users é do supabase_auth_admin: dá para criar o gatilho, mas apagar pede
-- ser dono da tabela. Por isso ele só é criado quando ainda não existe; a
-- função acima é que muda numa próxima versão.
do $$
begin
  if not exists (select 1 from pg_catalog.pg_trigger
                  where tgrelid = 'auth.users'::regclass
                    and tgname = 'on_auth_user_email_calendario') then
    create trigger on_auth_user_email_calendario
      after update of email on auth.users
      for each row execute function private.email_do_login_nas_copias();
  end if;
end $$;

-- ── 5. Entrar no CRM não muda o perfil do membro (P2) ──
-- Antes, toda entrada no CRM regravava o perfil pelo papel da equipe: a
-- cozinha e a logística viravam "comercial" e ganhavam edição no CRM; o
-- financeiro perdia o perfil. Agora o perfil só é gravado para quem não é
-- membro (o dono, perfil 'dono', ficha sem member_id), ou quando a ficha muda
-- de buffet. Na ficha nova, o perfil nasce do papel, como antes.
create or replace function public.provisionar_empresa()
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $fn$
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

  -- Membro trabalha na empresa do dono; quem não é membro é dono de si mesmo.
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

  -- Papel no calendário → perfil no CRM/ERP. Dono do próprio calendário é 'dono'.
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

  -- excluded.perfil = 'dono' quer dizer que quem entrou não é membro de
  -- ninguém. O perfil do membro fica com calendario.espelhar_membro_no_crm.
  insert into public.usuario (empresa_id, auth_user_id, nome, perfil)
  values (v_empresa, v_uid, coalesce(calendario.meu_nome(), v_nome, 'Usuário'), v_perfil)
  on conflict (auth_user_id) where auth_user_id is not null
  do update set empresa_id = excluded.empresa_id,
                perfil     = case
                               when public.usuario.empresa_id is distinct from excluded.empresa_id
                                 or (public.usuario.member_id is null and excluded.perfil = 'dono')
                               then excluded.perfil
                               else public.usuario.perfil
                             end
  where public.usuario.empresa_id is distinct from excluded.empresa_id
     or (public.usuario.member_id is null and excluded.perfil = 'dono'
         and public.usuario.perfil is distinct from excluded.perfil);

  return v_empresa;
end;
$fn$;

revoke execute on function public.provisionar_empresa() from public, anon, authenticated;

-- ── 6. Quem sai da equipe sai do CRM (P5) ──
-- Tudo o que aponta para public.usuario: as chaves estrangeiras (lidas de
-- pg_constraint, para uma chave nova não ficar de fora; em 29/09/2026 são 18,
-- todas on delete set null), as listas sem chave (participantes_usuario_ids da
-- agenda e da degustação) e os ids guardados dentro do histórico.
-- Os ids de pessoas dentro do histórico ganham índice (revisão de 29/09/2026):
-- o gatilho da seção 7 procura por eles a cada troca de nome, e este, a cada
-- pessoa que sai da equipe. Sem índice, as buscas liam o histórico inteiro.
create index if not exists idx_lead_evento_responsavel_de
  on public.lead_evento ((dados -> 'de' ->> 'id'))
  where tipo = 'campo' and subtipo = 'responsavel_usuario_id';
create index if not exists idx_lead_evento_responsavel_para
  on public.lead_evento ((dados -> 'para' ->> 'id'))
  where tipo = 'campo' and subtipo = 'responsavel_usuario_id';
create index if not exists idx_lead_evento_apagada_por
  on public.lead_evento ((dados ->> 'apagada_por_usuario_id'))
  where (dados ->> 'apagada_por_usuario_id') is not null;

create or replace function private.usuario_tem_registro(p_usuario uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  _fk  record;
  _tem boolean;
begin
  for _fk in
    select c.conrelid::regclass as tabela, a.attname as coluna
      from pg_catalog.pg_constraint c
     cross join lateral unnest(c.conkey, c.confkey) as k (coluna, referida)
      join pg_catalog.pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.coluna
      join pg_catalog.pg_attribute r on r.attrelid = c.confrelid and r.attnum = k.referida
     where c.contype = 'f'
       and c.confrelid = 'public.usuario'::regclass
       and r.attname = 'id'
  loop
    execute format('select exists (select 1 from %s where %I = $1)', _fk.tabela, _fk.coluna)
      into _tem using p_usuario;
    if _tem then
      return true;
    end if;
  end loop;

  -- O @> usa o índice GIN de crm_compromisso; o "= any" lia a tabela inteira.
  return exists (select 1 from public.crm_compromisso c where c.participantes_usuario_ids @> array[p_usuario])
      or exists (select 1 from public.crm_degustacao d where d.participantes_usuario_ids @> array[p_usuario])
      or exists (select 1 from public.lead_evento e
                  where e.tipo = 'campo' and e.subtipo = 'responsavel_usuario_id'
                    and e.dados -> 'de' ->> 'id' = p_usuario::text)
      or exists (select 1 from public.lead_evento e
                  where e.tipo = 'campo' and e.subtipo = 'responsavel_usuario_id'
                    and e.dados -> 'para' ->> 'id' = p_usuario::text)
      or exists (select 1 from public.lead_evento e
                  where e.dados ->> 'apagada_por_usuario_id' = p_usuario::text);
end;
$fn$;

revoke execute on function private.usuario_tem_registro(uuid) from public, anon, authenticated;

-- A ficha sem registro é apagada. A que tem registro fica inativa, sem membro
-- e sem login, mas com o nome, para os registros antigos. Sem o login a pessoa
-- também perde o CRM do buffet (private.current_empresa_id lê
-- usuario.auth_user_id) e o link da agenda no celular.
-- É BEFORE DELETE (não AFTER): a chave usuario_member_id_fkey (on delete set
-- null) roda antes de um gatilho AFTER e apagaria o vínculo que diz qual é a
-- ficha do membro.
create or replace function private.membro_removido_no_crm()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  _empresa uuid;
  _ficha   uuid;
begin
  select e.id into _empresa from public.empresa e where e.dono_user_id = old.owner_id;

  for _ficha in
    select u.id
      from public.usuario u
     where u.perfil <> 'dono'
       and (u.member_id = old.id
            or (old.member_user_id is not null
                and u.auth_user_id = old.member_user_id
                and u.empresa_id = _empresa))
  loop
    if private.usuario_tem_registro(_ficha) then
      update public.usuario u
         set ativo = false,
             member_id = null,
             auth_user_id = null
       where u.id = _ficha;
    else
      delete from public.usuario u where u.id = _ficha;
    end if;
  end loop;
  return old;
end;
$fn$;

revoke execute on function private.membro_removido_no_crm() from public, anon, authenticated;

drop trigger if exists trg_membro_removido_no_crm on calendario.members;
create trigger trg_membro_removido_no_crm
  before delete on calendario.members
  for each row execute function private.membro_removido_no_crm();

-- O espelho da equipe é o de 28/09/2026 (20260928190000), com uma condição a
-- mais na adoção pelo nome: a ficha inativa é registro de quem saiu. Um membro
-- novo com o mesmo nome ganha ficha própria e não herda os negócios nem o
-- histórico de outra pessoa.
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
          and x.ativo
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

-- ── 7. Os nomes dentro do histórico acompanham a pessoa (P6) ──
-- O autor já acompanhava (20260929140000). Entram o "de" e o "para" da troca
-- de responsável (só no buffet do negócio, a mesma regra de quando o nome foi
-- gravado) e quem apagou a interação, agora guardado pelo id.
create or replace function private.nome_do_usuario_no_historico()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  _nome text := nullif(btrim(new.nome), '');
  _id   text := new.id::text;
begin
  if _nome is null or _nome is not distinct from nullif(btrim(old.nome), '') then
    return null;
  end if;
  update public.lead_evento e
     set autor_nome = _nome
   where e.autor_usuario_id = new.id
     and e.autor_nome is distinct from _nome;

  update public.lead_evento e
     set dados = e.dados
              || case when e.dados -> 'de' ->> 'id' = _id
                      then jsonb_build_object('de', (e.dados -> 'de') || jsonb_build_object('nome', _nome))
                      else '{}'::jsonb end
              || case when e.dados -> 'para' ->> 'id' = _id
                      then jsonb_build_object('para', (e.dados -> 'para') || jsonb_build_object('nome', _nome))
                      else '{}'::jsonb end
   where e.tipo = 'campo'
     and e.subtipo = 'responsavel_usuario_id'
     and e.empresa_id = new.empresa_id
     and ((e.dados -> 'de' ->> 'id' = _id and e.dados -> 'de' ->> 'nome' is distinct from _nome)
       or (e.dados -> 'para' ->> 'id' = _id and e.dados -> 'para' ->> 'nome' is distinct from _nome));

  update public.lead_evento e
     set dados = e.dados || jsonb_build_object('apagada_por_nome', _nome)
   where e.fonte = 'crm_interacao'
     and e.dados ->> 'apagada_por_usuario_id' = _id
     and e.dados ->> 'apagada_por_nome' is distinct from _nome;
  return null;
end;
$fn$;

revoke execute on function private.nome_do_usuario_no_historico() from public, anon, authenticated;

drop trigger if exists trg_usuario_nome_no_historico on public.usuario;
create trigger trg_usuario_nome_no_historico
  after update of nome on public.usuario
  for each row execute function private.nome_do_usuario_no_historico();

-- A função é a de 20260929120000 letra por letra; só o ramo DELETE guarda
-- também o id de quem apagou (apagada_por_usuario_id), para o nome acompanhar.
create or replace function public.lead_evento_da_interacao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  _autor_id    uuid;
  _autor_nome  text;
  _autor_cargo text;
begin
  if tg_op = 'DELETE' then
    if old.lead_id is null then
      return null;
    end if;
    select a.usuario_id, a.nome into _autor_id, _autor_nome from private.autor_agora(old.empresa_id) a;
    update public.lead_evento
       set dados = dados || jsonb_build_object('apagada_em', now(), 'apagada_por_nome', _autor_nome, 'apagada_por_usuario_id', _autor_id)
     where fonte = 'crm_interacao' and fonte_id = old.id;
    return null;
  end if;

  if new.lead_id is null
     or not exists (select 1 from public.fato_lead l where l.id = new.lead_id and l.empresa_id = new.empresa_id) then
    return null;
  end if;

  -- Quem está logado assina o que grava: a tela nem manda usuario_id; um
  -- usuario_id de outra pessoa seria assinatura forjada (até de outro buffet,
  -- saindo como Suporte Regra 3). O usuario_id da linha só vale sem login:
  -- é o agente de WhatsApp assinando pela gestora que pediu.
  if auth.uid() is not null then
    select a.usuario_id, a.nome, a.cargo into _autor_id, _autor_nome, _autor_cargo
      from private.autor_agora(new.empresa_id) a;
  elsif new.usuario_id is not null then
    select a.usuario_id, a.nome, a.cargo into _autor_id, _autor_nome, _autor_cargo
      from private.autor_por_usuario(new.usuario_id, new.empresa_id) a;
  end if;

  insert into public.lead_evento
    (empresa_id, lead_id, tipo, subtipo, texto, dados, origem, ocorrida_em,
     autor_usuario_id, autor_nome, autor_cargo, transacao, fonte, fonte_id)
  values
    (new.empresa_id, new.lead_id, 'interacao', new.tipo, left(nullif(btrim(new.descricao), ''), 4000),
     jsonb_build_object('interacao_id', new.id), private.historico_origem(1), new.ocorrida_em,
     _autor_id, _autor_nome, _autor_cargo, txid_current(), 'crm_interacao', new.id)
  on conflict (fonte, fonte_id) where fonte in ('fato_lead_etapa', 'crm_interacao') do nothing;
  return null;
end;
$fn$;

revoke execute on function public.lead_evento_da_interacao() from public, anon, authenticated;

-- ── 8. Renomear o cliente troca só as cópias exatas (C1) ──
-- O nome do cliente vira texto em quatro lugares: o título do negócio (o
-- agente grava "nome" ou "nome · tipo"), o nome do evento e o título copiado
-- na operação (o funil sugere o título ou o nome), a descrição do faturamento
-- (sugere o nome da operação) e o nome da operação da degustação individual.
-- Só troca o texto que é o nome antigo inteiro ou que começa por
-- "nome antigo · ": o que alguém digitou diferente fica. Só nos registros
-- ligados a este cliente. A troca do título entra no histórico do negócio como
-- automática, com o nome de quem renomeou o cliente.
create or replace function private.nome_do_cliente_nas_copias()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  _antigo  text := btrim(old.nome);
  _novo    text := btrim(new.nome);
  _prefixo text;
begin
  if _antigo = '' or _novo = '' or _antigo = _novo then
    return null;
  end if;
  _prefixo := _antigo || ' · ';

  update public.fato_lead l
     set titulo = case when btrim(l.titulo) = _antigo then _novo
                       else _novo || substr(l.titulo, char_length(_antigo) + 1) end
   where l.cliente_id = new.id
     and (btrim(l.titulo) = _antigo or left(l.titulo, char_length(_prefixo)) = _prefixo);

  update calendario.operacoes o
     set name = case when btrim(o.name) = _antigo then _novo
                     when left(o.name, char_length(_prefixo)) = _prefixo
                     then _novo || substr(o.name, char_length(_antigo) + 1)
                     else o.name end,
         titulo_negocio = case when btrim(o.titulo_negocio) = _antigo then _novo
                               when left(o.titulo_negocio, char_length(_prefixo)) = _prefixo
                               then _novo || substr(o.titulo_negocio, char_length(_antigo) + 1)
                               else o.titulo_negocio end
   where (o.cliente_id = new.id
          or o.lead_id in (select l.id from public.fato_lead l where l.cliente_id = new.id))
     and (btrim(o.name) = _antigo or left(o.name, char_length(_prefixo)) = _prefixo
          or btrim(o.titulo_negocio) = _antigo or left(o.titulo_negocio, char_length(_prefixo)) = _prefixo);

  -- A degustação individual tem o nome montado por private.crm_degustacao_nome
  -- (tipo, cliente e data). Só é refeito se ainda é o nome montado com o nome
  -- antigo.
  update calendario.operacoes o
     set name = private.crm_degustacao_nome(d.id)
    from public.crm_degustacao d
   where d.operacao_id = o.id
     and d.tipo = 'degustacao_individual'
     and o.name = 'Degustação individual · ' || old.nome || ' · ' || private.crm_quando_falado(d.inicio)
     and exists (select 1 from public.crm_compromisso c
                  where c.degustacao_id = d.id and c.cliente_id = new.id);

  update public.fin_receita r
     set descricao = case when btrim(r.descricao) = _antigo then _novo
                          else _novo || substr(r.descricao, char_length(_antigo) + 1) end
   where (r.cliente_id = new.id
          or r.operacao_id in (select o.id from calendario.operacoes o
                                where o.cliente_id = new.id
                                   or o.lead_id in (select l.id from public.fato_lead l where l.cliente_id = new.id)))
     and (btrim(r.descricao) = _antigo or left(r.descricao, char_length(_prefixo)) = _prefixo);
  return null;
end;
$fn$;

revoke execute on function private.nome_do_cliente_nas_copias() from public, anon, authenticated;

drop trigger if exists trg_cliente_nome_nas_copias on public.dim_cliente;
create trigger trg_cliente_nome_nas_copias
  after update of nome on public.dim_cliente
  for each row execute function private.nome_do_cliente_nas_copias();

-- ── 9. O cliente da operação é o do negócio; o do faturamento, o da operação (C2) ──
-- A tela deixava trocar o cliente da operação que veio do funil e o do
-- faturamento que veio da operação. Agora o banco copia da fonte. Os gatilhos
-- BEFORE têm nome que vem antes dos que conferem o buffet (operacoes_confere_empresa
-- e trg_fin_receita_vinculos): a conferência já vê o cliente certo.
create or replace function private.operacao_cliente_do_negocio()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  _cliente uuid;
begin
  if new.lead_id is null then
    return new;
  end if;
  select l.cliente_id into _cliente from public.fato_lead l where l.id = new.lead_id;
  if _cliente is not null then
    new.cliente_id := _cliente;
  end if;
  return new;
end;
$fn$;

revoke execute on function private.operacao_cliente_do_negocio() from public, anon, authenticated;

drop trigger if exists operacoes_cliente_do_negocio on calendario.operacoes;
create trigger operacoes_cliente_do_negocio
  before insert or update of lead_id, cliente_id on calendario.operacoes
  for each row execute function private.operacao_cliente_do_negocio();

-- Operação sem cliente (a degustação, por exemplo) não apaga o cliente que o
-- faturamento já tem: só manda quando tem um.
create or replace function private.receita_cliente_da_operacao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  _cliente uuid;
begin
  if new.operacao_id is null then
    return new;
  end if;
  select o.cliente_id into _cliente from calendario.operacoes o where o.id = new.operacao_id;
  if _cliente is not null then
    new.cliente_id := _cliente;
  end if;
  return new;
end;
$fn$;

revoke execute on function private.receita_cliente_da_operacao() from public, anon, authenticated;

drop trigger if exists trg_fin_receita_cliente_da_operacao on public.fin_receita;
create trigger trg_fin_receita_cliente_da_operacao
  before insert or update of operacao_id, cliente_id on public.fin_receita
  for each row execute function private.receita_cliente_da_operacao();

-- E quando a fonte muda: o cliente novo do negócio desce para as operações
-- dele; o da operação desce para o faturamento.
create or replace function private.cliente_do_negocio_nas_operacoes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if new.cliente_id is not distinct from old.cliente_id then
    return null;
  end if;
  update calendario.operacoes o
     set cliente_id = new.cliente_id
   where o.lead_id = new.id
     and o.cliente_id is distinct from new.cliente_id;
  return null;
end;
$fn$;

revoke execute on function private.cliente_do_negocio_nas_operacoes() from public, anon, authenticated;

drop trigger if exists trg_lead_cliente_nas_operacoes on public.fato_lead;
create trigger trg_lead_cliente_nas_operacoes
  after update of cliente_id on public.fato_lead
  for each row execute function private.cliente_do_negocio_nas_operacoes();

create or replace function private.cliente_da_operacao_no_financeiro()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if new.cliente_id is null or new.cliente_id is not distinct from old.cliente_id then
    return null;
  end if;
  update public.fin_receita r
     set cliente_id = new.cliente_id
   where r.operacao_id = new.id
     and r.cliente_id is distinct from new.cliente_id;
  return null;
end;
$fn$;

revoke execute on function private.cliente_da_operacao_no_financeiro() from public, anon, authenticated;

drop trigger if exists operacoes_cliente_no_financeiro on calendario.operacoes;
create trigger operacoes_cliente_no_financeiro
  after update of cliente_id on calendario.operacoes
  for each row execute function private.cliente_da_operacao_no_financeiro();

-- ── 10. O que já tinha ficado para trás ──
-- O nome do buffet. Medido em 29/09/2026: 1 de 4 ("Admin Regra 3" contra
-- "Regra 3" em Meus dados).
update public.empresa e
   set nome = btrim(p.name)
  from calendario.profiles p
 where p.user_id = e.dono_user_id
   and nullif(btrim(p.name), '') is not null
   and e.nome is distinct from btrim(p.name);

-- As fichas de quem já saiu da equipe: sem membro, sem login e sem ser o dono.
-- Medido em 29/09/2026: 1, a "Aline" da Casa de Arte, sem nenhum registro
-- (é apagada).
do $$
declare
  _ficha uuid;
begin
  for _ficha in
    select u.id from public.usuario u
     where u.member_id is null
       and u.auth_user_id is null
       and u.perfil <> 'dono'
       and u.ativo
  loop
    if private.usuario_tem_registro(_ficha) then
      update public.usuario u set ativo = false where u.id = _ficha;
    else
      delete from public.usuario u where u.id = _ficha;
    end if;
  end loop;
end $$;

-- Os nomes da troca de responsável que já estão no histórico (hoje 0).
update public.lead_evento e
   set dados = jsonb_set(e.dados, '{de,nome}', to_jsonb(u.nome))
  from public.usuario u
 where e.tipo = 'campo'
   and e.subtipo = 'responsavel_usuario_id'
   and jsonb_typeof(e.dados -> 'de') = 'object'
   and u.id::text = e.dados -> 'de' ->> 'id'
   and u.empresa_id = e.empresa_id
   and e.dados -> 'de' ->> 'nome' is distinct from u.nome;

update public.lead_evento e
   set dados = jsonb_set(e.dados, '{para,nome}', to_jsonb(u.nome))
  from public.usuario u
 where e.tipo = 'campo'
   and e.subtipo = 'responsavel_usuario_id'
   and jsonb_typeof(e.dados -> 'para') = 'object'
   and u.id::text = e.dados -> 'para' ->> 'id'
   and u.empresa_id = e.empresa_id
   and e.dados -> 'para' ->> 'nome' is distinct from u.nome;

-- O e-mail do login em Meus dados e na equipe (hoje 0 diferentes).
update calendario.profiles p
   set email = a.email
  from auth.users a
 where a.id = p.user_id
   and nullif(btrim(a.email), '') is not null
   and p.email is distinct from a.email;

update calendario.members m
   set email = a.email
  from auth.users a
 where a.id = m.member_user_id
   and nullif(btrim(a.email), '') is not null
   and m.email is distinct from lower(btrim(a.email));

-- O cliente das operações com negócio e o do faturamento com operação (hoje 0).
update calendario.operacoes o
   set cliente_id = l.cliente_id
  from public.fato_lead l
 where l.id = o.lead_id
   and o.cliente_id is distinct from l.cliente_id;

update public.fin_receita r
   set cliente_id = o.cliente_id
  from calendario.operacoes o
 where o.id = r.operacao_id
   and o.cliente_id is not null
   and r.cliente_id is distinct from o.cliente_id;

-- Conferência: se algo acima não fechou, nada desta migração fica.
do $$
begin
  if exists (select 1 from public.empresa e join calendario.profiles p on p.user_id = e.dono_user_id
              where nullif(btrim(p.name), '') is not null and e.nome is distinct from btrim(p.name)) then
    raise exception 'Ficou buffet com o nome diferente do nome do dono';
  end if;
  if exists (select 1 from public.usuario u
              where u.member_id is null and u.auth_user_id is null and u.perfil <> 'dono' and u.ativo) then
    raise exception 'Ficou ficha ativa sem membro e sem login no CRM';
  end if;
  if exists (select 1 from calendario.operacoes o join public.fato_lead l on l.id = o.lead_id
              where o.cliente_id is distinct from l.cliente_id) then
    raise exception 'Ficou operação com cliente diferente do negócio';
  end if;
  if exists (select 1 from calendario.profiles p join auth.users a on a.id = p.user_id
              where nullif(btrim(a.email), '') is not null and p.email is distinct from a.email) then
    raise exception 'Ficou Meus dados com e-mail diferente do login';
  end if;
end $$;

notify pgrst, 'reload schema';

-- Conferência (rodar à mão depois de publicar; todas devem dar 0 linhas):
-- select e.nome, p.name from public.empresa e join calendario.profiles p on p.user_id = e.dono_user_id where e.nome is distinct from btrim(p.name);
-- select u.nome, p.name from public.usuario u join calendario.profiles p on p.user_id = u.auth_user_id where u.nome is distinct from btrim(p.name);
-- select m.name, p.name from calendario.members m join calendario.profiles p on p.user_id = m.member_user_id where m.name is distinct from p.name;
-- select p.email, a.email from calendario.profiles p join auth.users a on a.id = p.user_id where p.email is distinct from a.email;
-- select u.nome, u.perfil from public.usuario u where u.member_id is null and u.auth_user_id is null and u.perfil <> 'dono' and u.ativo;
-- select a.user_id, a.responsible, count(*) from calendario.actions a where coalesce(a.responsible, '') <> ''
--    and not exists (select 1 from calendario.members m where m.owner_id = a.user_id and m.name = a.responsible)
--    and not exists (select 1 from calendario.profiles p where p.user_id = a.user_id and btrim(p.name) = btrim(a.responsible))
--  group by 1, 2;
--
-- Para desfazer: drop trigger trg_membro_login_so_pelo_servico, trg_membro_nome_aparado,
-- trg_membro_nome_nas_acoes, trg_membro_no_meus_dados e
-- trg_membro_removido_no_crm on calendario.members; trg_cliente_nome_nas_copias on
-- public.dim_cliente; operacoes_cliente_do_negocio e operacoes_cliente_no_financeiro
-- on calendario.operacoes; trg_fin_receita_cliente_da_operacao on public.fin_receita;
-- trg_lead_cliente_nas_operacoes on public.fato_lead; o on_auth_user_email_calendario
-- on auth.users pede o dono da tabela (supabase_auth_admin), ou fica e a função vira
-- um "return null". Depois, voltar provisionar_empresa, espelhar_membro_no_crm,
-- nome_do_perfil_no_crm, nome_do_usuario_no_historico e lead_evento_da_interacao
-- para as versões de 20260825120000, 20260928190000, 20260929140000 e 20260929120000.
-- A coluna usuario.ativo pode ficar (sem as telas ela não muda nada), assim
-- como os três índices novos de lead_evento. Os nomes, e-mails e fichas já
-- acertados ficam como estão.

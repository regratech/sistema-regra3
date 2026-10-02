-- O nome de "Meus dados" vale no CRM e no histórico (pedido do dono,
-- 29/09/2026: "troquei o nome nos meus dados e ele continua mandando o antigo").
--
-- Meus dados grava o nome em calendario.profiles (e nos dados do login), mas o
-- CRM usa a cópia em public.usuario.nome, que ninguém atualizava: o histórico
-- (que tira o nome de lá) seguia com "Admin Regra 3" depois da troca.
--
-- 1. Trocar o nome em Meus dados troca no CRM (public.usuario) e na equipe
--    (calendario.members, que espelha no CRM pelo gatilho que já existe).
-- 2. Toda troca de public.usuario.nome, venha de Meus dados ou da equipe,
--    passa para os registros do histórico daquela pessoa. O dono escolheu
--    assim em 29/09/2026: o nome identifica a pessoa e acompanha a troca; o
--    CARGO continua o da época do registro.
-- 3. Quem já tinha trocado e ficou para trás é acertado agora (medido em
--    29/09/2026: o admin, "Admin Regra 3" para "Regra 3", e a dona da Casa de
--    Arte, "Usuário Comum" para "Casa de Arte").
set local lock_timeout = '5s';

-- ── 1. De Meus dados para o CRM e a equipe ──
create or replace function private.nome_do_perfil_no_crm()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  _nome text := nullif(btrim(new.name), '');
begin
  if _nome is null then
    return null;
  end if;
  if tg_op = 'UPDATE' and nullif(btrim(old.name), '') is not distinct from _nome then
    return null;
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
  return null;
end;
$fn$;

revoke execute on function private.nome_do_perfil_no_crm() from public, anon, authenticated;

drop trigger if exists trg_profiles_nome_no_crm on calendario.profiles;
create trigger trg_profiles_nome_no_crm
  after insert or update of name on calendario.profiles
  for each row execute function private.nome_do_perfil_no_crm();

-- ── 2. Do CRM para o histórico ──
-- O histórico só cresce para a tela; este gatilho grava como o dono da tabela
-- e troca só o nome do autor, nunca o cargo, o texto ou a data.
create or replace function private.nome_do_usuario_no_historico()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  _nome text := nullif(btrim(new.nome), '');
begin
  if _nome is null or _nome is not distinct from nullif(btrim(old.nome), '') then
    return null;
  end if;
  update public.lead_evento e
     set autor_nome = _nome
   where e.autor_usuario_id = new.id
     and e.autor_nome is distinct from _nome;
  return null;
end;
$fn$;

revoke execute on function private.nome_do_usuario_no_historico() from public, anon, authenticated;

drop trigger if exists trg_usuario_nome_no_historico on public.usuario;
create trigger trg_usuario_nome_no_historico
  after update of nome on public.usuario
  for each row execute function private.nome_do_usuario_no_historico();

-- ── 3. Quem já tinha trocado ──
-- Só quem não é membro: o nome do membro vem da equipe, e hoje não há membro
-- com o nome diferente do de Meus dados. O gatilho da seção 2 leva a troca
-- para o histórico.
update public.usuario u
   set nome = btrim(p.name)
  from calendario.profiles p
 where p.user_id = u.auth_user_id
   and u.member_id is null
   and nullif(btrim(p.name), '') is not null
   and u.nome is distinct from btrim(p.name);

-- E o histórico de quem o nome já estava certo no CRM mas não no registro
-- (não deve haver; fica por garantia).
update public.lead_evento e
   set autor_nome = u.nome
  from public.usuario u
 where u.id = e.autor_usuario_id
   and nullif(btrim(u.nome), '') is not null
   and e.autor_nome is distinct from u.nome;

notify pgrst, 'reload schema';

-- Conferência (rodar à mão):
-- select u.nome, p.name from public.usuario u join calendario.profiles p on p.user_id = u.auth_user_id where u.nome is distinct from p.name;
-- select autor_nome, count(*) from public.lead_evento group by 1 order by 2 desc;
--
-- Para desfazer: drop trigger trg_profiles_nome_no_crm on calendario.profiles;
-- drop trigger trg_usuario_nome_no_historico on public.usuario; e drop das
-- funções private.nome_do_perfil_no_crm e private.nome_do_usuario_no_historico.
-- Os nomes já trocados ficam como estão.

-- Fim do responsável em texto — inclusive no RLS.
--
-- O front já lia o nome pelo vínculo, mas quem MANDA é a policy do banco, e ela
-- também comparava string:
--
--   opacoes_member_editor_update:
--     ... and coalesce(responsible,'') = coalesce(calendario.meu_nome(),'')
--
-- Dois problemas nessa linha:
--
--   1. Homônimo na equipe dava a um editor acesso de escrita ao trabalho do
--      outro; renomear um membro tirava o acesso dele ao que era dele.
--   2. O `coalesce(...,'')` dos dois lados: editor com nome vazio no perfil
--      casava com TODA ação sem responsável. Buraco silencioso.
--
-- A regra passa a exigir vínculo explícito: a ação tem responsável E ele é
-- quem está chamando.

-- Quem sou eu como pessoa do buffet (public.usuario), a partir da sessão.
create or replace function calendario.meu_usuario_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select u.id from public.usuario u where u.auth_user_id = auth.uid()
$$;

revoke execute on function calendario.meu_usuario_id() from public;
grant  execute on function calendario.meu_usuario_id() to authenticated, service_role;

drop policy if exists opacoes_member_editor_update on calendario.operacao_acoes;
create policy opacoes_member_editor_update on calendario.operacao_acoes
  for update
  using (
    user_id = (select calendario.meu_dono_id())
    and (select calendario.meu_papel()) = 'editor'
    and responsavel_usuario_id is not null
    and responsavel_usuario_id = (select calendario.meu_usuario_id())
  )
  with check (
    user_id = (select calendario.meu_dono_id())
    and (select calendario.meu_papel()) = 'editor'
    and responsavel_usuario_id is not null
    and responsavel_usuario_id = (select calendario.meu_usuario_id())
  );

alter table calendario.operacoes      drop column if exists responsible;
alter table calendario.operacao_acoes drop column if exists responsible;

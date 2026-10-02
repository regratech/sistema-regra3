-- Membro do buffet não consegue mais se promover a dono.
--
-- A falha (achada em 23/09/2026 e conferida de novo em 27/09/2026):
-- public.usuario e public.empresa tinham a política tenant_isolation FOR ALL,
-- que só olha a empresa, e anon e authenticated tinham INSERT, UPDATE, DELETE
-- e TRUNCATE nas duas. Qualquer membro logado conseguia, pela API:
--   update usuario set perfil = 'dono' where auth_user_id = auth.uid();
--   update empresa set dono_user_id = auth.uid();
--
-- Ninguém escreve nessas tabelas pelo navegador. Quem escreve são funções do
-- banco com security definer (minha_empresa → provisionar_empresa,
-- calendario.espelhar_membro_no_crm, handle_new_user) e Edge Functions com a
-- chave de serviço. Então a escrita pelo cliente logado sai e fica só leitura.
--
-- Quem conta como gestor no CRM: o dono (perfil dono) e o admin da equipe
-- (perfil gerente). É o que private.e_gestor_crm() devolve, para as travas por
-- papel que vêm depois (destravar cartão, cancelar fechado, aprovar desconto).
--
-- De carona: fato_orcamento, orcamento_item, fato_contrato e contrato_parcela
-- também usavam tenant_isolation FOR ALL, o que deixava o papel leitura gravar
-- orçamento e contrato. Passam para as quatro políticas do CRM, iguais às de
-- fato_lead, antes de o orçamento com versões e o contrato começarem a
-- escrever nelas (hoje as quatro estão vazias).
set local lock_timeout = '5s';

-- ── usuario ────────────────────────────────────────────────────────────────
drop policy if exists tenant_isolation on public.usuario;
drop policy if exists usuario_leitura on public.usuario;
create policy usuario_leitura on public.usuario for select to authenticated
  using (empresa_id = private.current_empresa_id());
-- usuario_admin_leitura (private.e_admin()) continua como está.

revoke insert, update, delete, truncate, references, trigger on public.usuario from anon, authenticated;
revoke select on public.usuario from anon;
grant select on public.usuario to authenticated;

-- ── empresa ────────────────────────────────────────────────────────────────
drop policy if exists tenant_isolation on public.empresa;
drop policy if exists empresa_leitura on public.empresa;
create policy empresa_leitura on public.empresa for select to authenticated
  using (id = private.current_empresa_id());

revoke insert, update, delete, truncate, references, trigger on public.empresa from anon, authenticated;
revoke select on public.empresa from anon;
grant select on public.empresa to authenticated;

-- ── quem é gestor ──────────────────────────────────────────────────────────
create or replace function private.e_gestor_crm()
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $fn$
  select exists (
    select 1
    from public.usuario u
    where u.auth_user_id = auth.uid()
      and u.perfil in ('dono', 'gerente')
  );
$fn$;

comment on function private.e_gestor_crm() is
  'Gestor do CRM: dono (perfil dono) ou admin da equipe (perfil gerente).';

revoke execute on function private.e_gestor_crm() from public, anon;
grant execute on function private.e_gestor_crm() to authenticated;

-- ── orçamento: as quatro políticas do CRM ──────────────────────────────────
do $bloco$
declare
  _t text;
begin
  foreach _t in array array['fato_orcamento', 'orcamento_item', 'fato_contrato', 'contrato_parcela'] loop
    execute format('drop policy if exists tenant_isolation on public.%I', _t);

    execute format('drop policy if exists crm_leitura on public.%I', _t);
    execute format($p$create policy crm_leitura on public.%I for select to authenticated
      using (empresa_id = private.current_empresa_id())$p$, _t);

    execute format('drop policy if exists crm_escrita on public.%I', _t);
    execute format($p$create policy crm_escrita on public.%I for all to authenticated
      using (empresa_id = private.current_empresa_id() and private.pode_editar_crm())
      with check (empresa_id = private.current_empresa_id() and private.pode_editar_crm())$p$, _t);

    execute format('drop policy if exists crm_admin_leitura on public.%I', _t);
    execute format($p$create policy crm_admin_leitura on public.%I for select to authenticated
      using (private.e_admin())$p$, _t);

    execute format('drop policy if exists crm_admin_escrita on public.%I', _t);
    execute format($p$create policy crm_admin_escrita on public.%I for all to authenticated
      using (private.e_admin()) with check (private.e_admin())$p$, _t);

    execute format('revoke truncate, references, trigger on public.%I from anon, authenticated', _t);
    execute format('revoke all on public.%I from anon', _t);
  end loop;
end
$bloco$;

-- Conferência (rodar à mão, como um membro com perfil comercial):
-- update public.usuario set perfil = 'dono' where auth_user_id = auth.uid();  → 0 linhas ou permissão negada
-- update public.empresa set dono_user_id = auth.uid();                          → 0 linhas ou permissão negada
-- select private.e_gestor_crm();                                               → false

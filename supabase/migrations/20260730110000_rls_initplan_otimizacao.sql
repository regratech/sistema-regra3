-- ============================================================================
-- Otimização de RLS (aviso auth_rls_initplan): envolve auth.uid() e funções
-- estáveis em (select ...) para o planner avaliar 1x por consulta, não por linha.
-- Comportamento idêntico; só desempenho. (Aplicada via MCP em 2026-07-30.)
-- ============================================================================

-- ── actions ──
alter policy actions_admin_all on calendario.actions
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)))
  with check ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));
alter policy actions_member_admin_all on calendario.actions
  using (user_id = (select calendario.meu_dono_id()) and (select calendario.meu_papel()) = 'admin_equipe')
  with check (user_id = (select calendario.meu_dono_id()) and (select calendario.meu_papel()) = 'admin_equipe');
alter policy actions_member_editor_update on calendario.actions
  using (user_id = (select calendario.meu_dono_id()) and (select calendario.meu_papel()) = 'editor'
         and coalesce(responsible, '') = coalesce((select calendario.meu_nome()), ''))
  with check (user_id = (select calendario.meu_dono_id()) and (select calendario.meu_papel()) = 'editor'
              and coalesce(responsible, '') = coalesce((select calendario.meu_nome()), ''));
alter policy actions_member_read on calendario.actions
  using (user_id = (select calendario.meu_dono_id()));
alter policy actions_own on calendario.actions
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ── events ──
alter policy events_admin_all on calendario.events
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)))
  with check ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));
alter policy events_member_admin_all on calendario.events
  using (user_id = (select calendario.meu_dono_id()) and (select calendario.meu_papel()) = 'admin_equipe')
  with check (user_id = (select calendario.meu_dono_id()) and (select calendario.meu_papel()) = 'admin_equipe');
alter policy events_member_read on calendario.events
  using (user_id = (select calendario.meu_dono_id()));
alter policy events_own on calendario.events
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ── members ──
alter policy members_admin on calendario.members
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)))
  with check ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));
alter policy members_own on calendario.members
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
alter policy members_self_read on calendario.members
  using (member_user_id = (select auth.uid()));
alter policy members_teamadmin on calendario.members
  using (owner_id = (select calendario.meu_dono_id()) and (select calendario.membro_admin_equipe()))
  with check (owner_id = (select calendario.meu_dono_id()) and (select calendario.membro_admin_equipe()));

-- ── profiles ──
alter policy profiles_admin_select on calendario.profiles
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));
alter policy profiles_own on calendario.profiles
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ── solutions ──
alter policy sol_admin_del on calendario.solutions
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));
alter policy sol_admin_ins on calendario.solutions
  with check ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));
alter policy sol_admin_upd on calendario.solutions
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));

-- ── user_roles ──
alter policy roles_admin_del on calendario.user_roles
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));
alter policy roles_admin_ins on calendario.user_roles
  with check ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));
alter policy roles_admin_upd on calendario.user_roles
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));
alter policy roles_select_own on calendario.user_roles
  using ((select auth.uid()) = user_id);

-- ── action_categories ──
alter policy cat_admin_del on calendario.action_categories
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));
alter policy cat_admin_ins on calendario.action_categories
  with check ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));
alter policy cat_admin_upd on calendario.action_categories
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));

-- ── action_templates ──
alter policy tpl_admin_del on calendario.action_templates
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));
alter policy tpl_admin_ins on calendario.action_templates
  with check ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));
alter policy tpl_admin_upd on calendario.action_templates
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));

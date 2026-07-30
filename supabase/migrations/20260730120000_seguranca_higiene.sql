-- ============================================================================
-- Higiene de segurança (advisors):
-- 1) Funções SECURITY DEFINER do calendario não podem ser chamadas por anon.
--    (As propagate_* já checam admin internamente; isto é defesa em profundidade.)
-- 2) Buckets públicos não precisam de policy de SELECT ampla (listagem):
--    o acesso às imagens é por URL pública, que não depende dessas policies.
-- (Aplicada via MCP em 2026-07-30.)
-- ============================================================================

revoke execute on function
  calendario.has_role(uuid, calendario.app_role),
  calendario.my_buffet_name(),
  calendario.meu_dono_id(),
  calendario.meu_papel(),
  calendario.meu_nome(),
  calendario.membro_pode_editar(),
  calendario.membro_admin_equipe(),
  calendario.propagate_action_update(text, date, text, text, text, integer, date),
  calendario.propagate_category(date, text, text, text),
  calendario.propagate_delete_action_category(text, date, text),
  calendario.propagate_event_date(text, date, date),
  calendario.propagate_event_name(text, date, text),
  calendario.propagate_has_actions(text, date, boolean),
  calendario.propagate_new_action(text, date, text, text, integer),
  calendario.propagate_new_event(uuid),
  calendario.propagate_sales_potential(text, date, text),
  calendario.propagate_suggestion(text, date, text)
from anon;

-- Trigger de novo usuário: ninguém chama diretamente (roda via trigger).
revoke execute on function calendario.handle_new_user() from anon, authenticated;

-- Fecha a listagem pública dos buckets (URLs públicas continuam funcionando).
drop policy if exists avatars_public_read on storage.objects;
drop policy if exists cal_media_view on storage.objects;

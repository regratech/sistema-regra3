-- ════════════════════════════════════════════════════════════════════════════
-- FECHAR EXECUTE DE `anon` NAS FUNÇÕES SECURITY DEFINER
-- ════════════════════════════════════════════════════════════════════════════
-- No Postgres, EXECUTE de função nova nasce liberado para o papel PUBLIC. Como
-- `anon` (visitante não logado) herda de PUBLIC, toda função criada aqui virou
-- endpoint aberto em /rest/v1/rpc/<nome>. Em função SECURITY DEFINER isso é
-- grave: ela roda com os poderes do dono (postgres) e ignora RLS, então quem
-- chama de fora entra com privilégio de dentro.
--
-- O linter de segurança do Supabase (anon_security_definer_function_executable)
-- apontava 23 funções nessa situação. Esta migration fecha todas elas seguindo
-- o mesmo padrão já usado em 20260807120000 (grupos de acesso): revogar de
-- `public, anon` — revogar só de `anon` não adianta, o acesso continua chegando
-- pelo papel PUBLIC — e devolver EXECUTE a `authenticated` apenas onde o app
-- realmente chama.
--
-- Três grupos, com destinos diferentes:
--
--   1. Funções de contexto do usuário logado (meu_papel, meu_dono_id, ...).
--      Usadas dentro das policies de RLS, avaliadas com o papel de quem
--      consulta: `authenticated` precisa manter EXECUTE ou toda leitura passa a
--      dar "permission denied for function". Para `anon` não fazem sentido —
--      todas dependem de auth.uid(), que é nulo sem login.
--
--   2. Funções propagate_* e crm_buffets/minha_empresa. São RPC de verdade,
--      chamadas pelo front (src/lib/supabase-store.ts, src/lib/crm-store.ts).
--      Continuam abertas para `authenticated`.
--
--   3. Funções de gatilho e auxiliares internas (handle_new_user,
--      registrar_etapa_lead, seed_empresa). Nunca deveriam ter sido chamáveis
--      por API. O Postgres confere EXECUTE de função de trigger na criação do
--      trigger, não no disparo, então o gatilho continua funcionando sem
--      nenhum grant. E seed_empresa só é chamada de dentro de minha_empresa(),
--      que é SECURITY DEFINER e resolve a permissão como postgres.
--
-- Não há risco de quebrar leitura anônima: `anon` não tem grant em nenhuma
-- tabela do schema calendario, e no schema public as policies existentes são
-- todas restritas a `authenticated` — sem policy aplicável, `anon` não chega a
-- avaliar as expressões que chamam estas funções.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. Contexto do usuário logado (usadas nas policies de RLS) ─────────────
revoke execute on function calendario.has_role(uuid, calendario.app_role) from public, anon;
revoke execute on function calendario.meu_dono_id()                       from public, anon;
revoke execute on function calendario.meu_papel()                         from public, anon;
revoke execute on function calendario.meu_nome()                          from public, anon;
revoke execute on function calendario.my_buffet_name()                    from public, anon;
revoke execute on function calendario.membro_pode_editar()                from public, anon;
revoke execute on function calendario.membro_admin_equipe()               from public, anon;
revoke execute on function calendario.limpar_sugestoes_ocultas(uuid)      from public, anon;

grant execute on function calendario.has_role(uuid, calendario.app_role)  to authenticated;
grant execute on function calendario.meu_dono_id()                        to authenticated;
grant execute on function calendario.meu_papel()                          to authenticated;
grant execute on function calendario.meu_nome()                           to authenticated;
grant execute on function calendario.my_buffet_name()                     to authenticated;
grant execute on function calendario.membro_pode_editar()                 to authenticated;
grant execute on function calendario.membro_admin_equipe()                to authenticated;
grant execute on function calendario.limpar_sugestoes_ocultas(uuid)       to authenticated;

-- has_role é a única deste bloco que o service_role usava explicitamente
-- (as demais dependem de auth.uid(), que não existe fora de uma sessão logada).
grant execute on function calendario.has_role(uuid, calendario.app_role)  to service_role;

-- ── 2. RPC chamadas pelo front ─────────────────────────────────────────────
-- Propagação de evento-modelo para os calendários dos buffets
-- (src/lib/supabase-store.ts, via tryRpc).
revoke execute on function calendario.propagate_new_event(uuid)                                       from public, anon;
revoke execute on function calendario.propagate_event_name(text, date, text)                          from public, anon;
revoke execute on function calendario.propagate_event_date(text, date, date)                          from public, anon;
revoke execute on function calendario.propagate_category(date, text, text, text)                      from public, anon;
revoke execute on function calendario.propagate_suggestion(text, date, text)                          from public, anon;
revoke execute on function calendario.propagate_sales_potential(text, date, text)                     from public, anon;
revoke execute on function calendario.propagate_has_actions(text, date, boolean)                      from public, anon;
revoke execute on function calendario.propagate_new_action(text, date, text, text, integer)           from public, anon;
revoke execute on function calendario.propagate_action_update(text, date, text, text, text, integer, date) from public, anon;
revoke execute on function calendario.propagate_delete_action_category(text, date, text)              from public, anon;

grant execute on function calendario.propagate_new_event(uuid)                                        to authenticated, service_role;
grant execute on function calendario.propagate_event_name(text, date, text)                           to authenticated, service_role;
grant execute on function calendario.propagate_event_date(text, date, date)                           to authenticated, service_role;
grant execute on function calendario.propagate_category(date, text, text, text)                       to authenticated, service_role;
grant execute on function calendario.propagate_suggestion(text, date, text)                           to authenticated, service_role;
grant execute on function calendario.propagate_sales_potential(text, date, text)                      to authenticated, service_role;
grant execute on function calendario.propagate_has_actions(text, date, boolean)                       to authenticated, service_role;
grant execute on function calendario.propagate_new_action(text, date, text, text, integer)            to authenticated, service_role;
grant execute on function calendario.propagate_action_update(text, date, text, text, text, integer, date) to authenticated, service_role;
grant execute on function calendario.propagate_delete_action_category(text, date, text)               to authenticated, service_role;

-- CRM: minha_empresa() resolve (e cria na primeira vez) a empresa do usuário;
-- crm_buffets() lista os buffets visíveis para o admin (src/lib/crm-store.ts).
revoke execute on function public.minha_empresa() from public, anon;
revoke execute on function public.crm_buffets()   from public, anon;

grant execute on function public.minha_empresa()  to authenticated, service_role;
grant execute on function public.crm_buffets()    to authenticated, service_role;

-- ── 3. Gatilhos e auxiliares internas — sem grant para papel de API ────────
-- calendario.handle_new_user e public.registrar_etapa_lead são funções de
-- trigger (retornam `trigger`): não existe chamada legítima por RPC. Ficam
-- só com service_role, para manutenção pelo backend.
revoke execute on function calendario.handle_new_user()  from public, anon, authenticated;
revoke execute on function public.registrar_etapa_lead() from public, anon, authenticated;

grant execute on function calendario.handle_new_user()   to service_role;
grant execute on function public.registrar_etapa_lead()  to service_role;

-- seed_empresa popula as dimensões padrão de uma empresa nova. É chamada
-- exclusivamente de dentro de public.minha_empresa(); expor a API significaria
-- deixar qualquer um semear dados em empresa alheia passando o UUID.
revoke execute on function public.seed_empresa(uuid) from public, anon, authenticated;
grant  execute on function public.seed_empresa(uuid) to service_role;

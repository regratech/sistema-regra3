-- Admin passa a enxergar a equipe dos outros buffets.
--
-- Todas as tabelas do CRM ganharam `crm_admin_leitura` lá na migration
-- 20260803140000 — todas menos `public.usuario`, que ficou só com
-- `tenant_isolation`. O efeito só apareceu agora que a equipe virou pessoa do
-- CRM: o admin abrindo o negócio de outro buffet via o dropdown de responsável
-- VAZIO, porque o RLS escondia as pessoas daquele buffet.
--
-- Só leitura, de propósito. Escrever em `usuario` é trabalho do gatilho
-- `membro_espelha_no_crm` e de `minha_empresa()`, ambos SECURITY DEFINER — o
-- admin não precisa (nem deve) inserir pessoa na mão.

create policy usuario_admin_leitura on public.usuario
  for select
  using (private.e_admin());

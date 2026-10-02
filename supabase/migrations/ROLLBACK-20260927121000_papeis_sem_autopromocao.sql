-- Desfaz 20260927121000_papeis_sem_autopromocao.sql: volta a política
-- tenant_isolation FOR ALL e os grants de antes (reabre a falha: só usar se a
-- correção tiver quebrado algum caminho).
set local lock_timeout = '5s';

drop policy if exists usuario_leitura on public.usuario;
create policy tenant_isolation on public.usuario for all to authenticated
  using (empresa_id = private.current_empresa_id())
  with check (empresa_id = private.current_empresa_id());
grant select, insert, update, delete, truncate, references, trigger on public.usuario to anon, authenticated;

drop policy if exists empresa_leitura on public.empresa;
create policy tenant_isolation on public.empresa for all to authenticated
  using (id = private.current_empresa_id())
  with check (id = private.current_empresa_id());
grant select, insert, update, delete, truncate, references, trigger on public.empresa to anon, authenticated;

drop function if exists private.e_gestor_crm();

do $bloco$
declare
  _t text;
begin
  foreach _t in array array['fato_orcamento', 'orcamento_item', 'fato_contrato', 'contrato_parcela'] loop
    execute format('drop policy if exists crm_leitura on public.%I', _t);
    execute format('drop policy if exists crm_escrita on public.%I', _t);
    execute format('drop policy if exists crm_admin_leitura on public.%I', _t);
    execute format('drop policy if exists crm_admin_escrita on public.%I', _t);
    execute format($p$create policy tenant_isolation on public.%I for all to authenticated
      using (empresa_id = private.current_empresa_id())
      with check (empresa_id = private.current_empresa_id())$p$, _t);
    execute format('grant select, insert, update, delete, truncate, references, trigger on public.%I to anon, authenticated', _t);
  end loop;
end
$bloco$;

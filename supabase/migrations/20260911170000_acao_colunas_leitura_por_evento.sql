-- Leitura das colunas personalizadas: a de UMA campanha só para quem pode vê-la.
--
-- A policy de leitura era `using (true)`: qualquer usuário logado lia qualquer
-- coluna. Com as colunas globais isso não importava (elas aparecem para todo
-- mundo mesmo). Com as colunas de uma campanha, uma coluna criada numa campanha
-- OCULTA do catálogo expunha rótulo, opções e o id dela a quem nem enxerga a
-- campanha (a RLS de suggested_events esconde as ocultas). Nenhum dado de
-- cliente, mas não é para sair.
--
-- Ficam legíveis: as globais e as de operação (suggested_event_id nulo), as de
-- campanha VISÍVEL, e as de campanha que o usuário (ou o dono dele, se for da
-- equipe) já tem no calendário. Esta última é o que mantém a coluna para quem
-- ligou a campanha antes de ela ser ocultada: esse evento não é apagado ao
-- ocultar, e a coluna tem de continuar lá.
--
-- O admin não precisa de cláusula: a policy acao_colunas_admin (FOR ALL) já dá
-- SELECT a ele, e policies permissivas somam com OR.
drop policy if exists acao_colunas_leitura on calendario.acao_colunas;
create policy acao_colunas_leitura on calendario.acao_colunas
  for select to authenticated
  using (
    suggested_event_id is null
    or exists (
      select 1 from calendario.suggested_events s
       where s.id = acao_colunas.suggested_event_id and s.visible
    )
    or exists (
      select 1 from calendario.events e
       where e.suggested_event_id = acao_colunas.suggested_event_id
         and e.user_id in ((select auth.uid()), (select calendario.meu_dono_id()))
    )
  );

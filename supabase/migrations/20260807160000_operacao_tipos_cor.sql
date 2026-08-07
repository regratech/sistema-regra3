-- ════════════════════════════════════════════════════════════════════════════
-- Cor por tipo de evento
-- ════════════════════════════════════════════════════════════════════════════
-- Pinta a borda do card na lista de Operações e as etiquetas do tipo, do mesmo
-- jeito que as categorias fazem no Calendário. Quem gerencia é o admin, em
-- "Editar ações de eventos" — a paleta sugerida vive em src/lib/operacoes-store.ts.

alter table calendario.operacao_tipos
  add column if not exists color text not null default '#6b7280';

update calendario.operacao_tipos set color = '#d38f24' where key = 'social'      and color = '#6b7280';
update calendario.operacao_tipos set color = '#2563eb' where key = 'corporativo' and color = '#6b7280';
update calendario.operacao_tipos set color = '#16a34a' where key = 'encomenda'   and color = '#6b7280';

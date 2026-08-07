-- ════════════════════════════════════════════════════════════════════════════
-- Tipos de evento na paleta Regra 3
-- ════════════════════════════════════════════════════════════════════════════
-- As cores dos tipos passam a ser as mesmas das categorias do Calendário —
-- dourado, petróleo e terracota da marca — em vez de azul/verde genéricos.
-- A paleta sugerida no seletor do admin vive em src/lib/operacoes-store.ts.

update calendario.operacao_tipos set color = '#C8912E' where key = 'social';
update calendario.operacao_tipos set color = '#3E7C86' where key = 'corporativo';
update calendario.operacao_tipos set color = '#B26E4A' where key = 'encomenda';

-- Tipos criados antes desta migration com o cinza antigo passam ao novo neutro.
update calendario.operacao_tipos set color = '#7D6B57' where color = '#6b7280';

alter table calendario.operacao_tipos alter column color set default '#7D6B57';

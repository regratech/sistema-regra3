-- ════════════════════════════════════════════════════════════════════════════
-- "Usuário pode editar?" nas ações de operação
-- ════════════════════════════════════════════════════════════════════════════
-- Mesma trava que já existe nos pacotes de Ações de Vendas: o admin decide, na
-- ação padrão do tipo, se o buffet pode alterar o texto. Ação travada continua
-- aceitando status, responsável e notas — o que muda é só o enunciado do método.
--
-- Default true: nada do que já existe fica travado de surpresa.

alter table calendario.operacao_templates
  add column if not exists editable boolean not null default true;

alter table calendario.operacao_acoes
  add column if not exists editable boolean not null default true;

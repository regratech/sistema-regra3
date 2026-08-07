-- ════════════════════════════════════════════════════════════════════════════
-- Ocultar ações e travar o padrão do método
-- ════════════════════════════════════════════════════════════════════════════
-- Duas regras do checklist de operações:
--
-- 1. O buffet NÃO altera o que é padrão (blocos e ações vindos do tipo). Ele
--    acrescenta blocos e ações próprios, e OCULTA o que não se aplica ao evento
--    dele — apagar o método não é opção. Daí o `hidden`, igual ao das ações de
--    campanha.
-- 2. Por isso o padrão nasce travado (`editable` default false). O admin abre
--    exceção ação a ação no "Usuário pode editar?" de Editar ações de eventos.

alter table calendario.operacao_acoes
  add column if not exists hidden boolean not null default false;

create index if not exists operacao_acoes_visiveis_idx
  on calendario.operacao_acoes (user_id, hidden);

alter table calendario.operacao_templates alter column editable set default false;
alter table calendario.operacao_acoes     alter column editable set default false;

-- Pacotes já cadastrados seguem a mesma regra (módulo novo, sem operação real
-- dependendo do comportamento anterior).
update calendario.operacao_templates set editable = false where editable;
update calendario.operacao_acoes     set editable = false where editable and not is_user_created;

-- "O usuário pode OCULTAR esta ação?" — irmã de `editable`, que responde "pode
-- editar o texto?". Havia ação do método que o buffet escondia e depois ficava
-- fora do andamento sem o admin ter dito que aquilo era opcional.
--
-- Padrão `true`: continua valendo o que já acontecia (todo mundo podia ocultar);
-- o admin agora tem como travar caso a caso.
alter table calendario.operacao_templates
  add column if not exists hideable boolean not null default true;
alter table calendario.action_templates
  add column if not exists hideable boolean not null default true;

-- A flag viaja do modelo para a ação criada, como já acontece com `editable`.
alter table calendario.operacao_acoes
  add column if not exists hideable boolean not null default true;
alter table calendario.actions
  add column if not exists hideable boolean not null default true;

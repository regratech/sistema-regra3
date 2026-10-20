-- Desfaz 20261015120000_codigo_das_operacoes.sql: sai o código das operações.
set local lock_timeout = '5s';

drop trigger if exists aa_codigo on calendario.operacoes;
drop index if exists calendario.ux_operacoes_codigo;
alter table calendario.operacoes drop column if exists codigo;
drop function if exists private.codigo_aleatorio_operacao();
drop function if exists private.novo_codigo_operacao(uuid);

notify pgrst, 'reload schema';

-- ════════════════════════════════════════════════════════════════════════════
-- Coluna personalizada de UM evento de UM buffet
-- ════════════════════════════════════════════════════════════════════════════
-- Faltava o caso mais simples de todos: o admin está atendendo um buffet e
-- precisa de um campo que só ele usa. Os donos que existiam alcançavam sempre
-- muita gente — a campanha do catálogo (`suggested_event_id`) põe a coluna em
-- todo buffet que a tem, o pacote (`pacote_*`) em toda a categoria, o tipo
-- (`operacao_tipo_key`) em toda operação daquele tipo. Não havia como dizer
-- "esta coluna é só para este cliente".
--
-- `evento_id` aponta para a linha de `calendario.events`, que já é a cópia de
-- UM buffet — o dono sai de graça, sem uma coluna de usuário a mais. Apagar o
-- evento leva a coluna junto (cascade): coluna presa a evento que não existe
-- mais não aparece em lugar nenhum, só ocupa lista.
alter table calendario.acao_colunas
  add column if not exists evento_id uuid references calendario.events(id) on delete cascade;

-- Um dono só — agora com o evento do buffet na conta. Dois donos ao mesmo
-- tempo não teriam significado: a coluna apareceria ou não conforme a ordem em
-- que os filtros fossem escritos no front.
alter table calendario.acao_colunas drop constraint if exists acao_colunas_um_evento_so;
alter table calendario.acao_colunas add constraint acao_colunas_um_evento_so
  check (num_nonnulls(suggested_event_id, operacao_tipo_key, pacote_categoria, evento_id) <= 1);

-- Evento de buffet é do módulo calendário, como a campanha e o pacote.
alter table calendario.acao_colunas drop constraint if exists acao_colunas_evento_bate_modulo;
alter table calendario.acao_colunas add constraint acao_colunas_evento_bate_modulo
  check ((suggested_event_id is null or escopo = 'campanha')
     and (pacote_categoria  is null or escopo = 'campanha')
     and (evento_id         is null or escopo = 'campanha')
     and (operacao_tipo_key is null or escopo = 'operacao'));

create index if not exists idx_acao_colunas_evento
  on calendario.acao_colunas (evento_id) where evento_id is not null;

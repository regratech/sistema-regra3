-- Colunas personalizadas também nos PACOTES de "Ações padrão".
--
-- Um pacote é a sequência de ações de uma categoria + subcategoria (por
-- exemplo "Datas comemorativas · Principais"). Coluna criada nele vale em todo
-- evento dessa categoria e subcategoria: as campanhas do catálogo com ela e os
-- eventos que o buffet cria à mão escolhendo essa categoria.
--
-- A chave estrangeira aponta para (category_key, name) de event_subcategories,
-- que é única, com ON UPDATE CASCADE: renomear a subcategoria (a RPC
-- renomear_subcategoria) leva a coluna junto, sem código a mais. Excluir a
-- subcategoria leva as colunas do pacote dela.
alter table calendario.acao_colunas
  add column if not exists pacote_categoria text,
  add column if not exists pacote_subcategoria text;

alter table calendario.acao_colunas drop constraint if exists acao_colunas_pacote_fkey;
alter table calendario.acao_colunas add constraint acao_colunas_pacote_fkey
  foreign key (pacote_categoria, pacote_subcategoria)
  references calendario.event_subcategories (category_key, name)
  on update cascade on delete cascade;

-- Pacote é sempre o par completo.
alter table calendario.acao_colunas drop constraint if exists acao_colunas_pacote_completo;
alter table calendario.acao_colunas add constraint acao_colunas_pacote_completo
  check ((pacote_categoria is null) = (pacote_subcategoria is null));

-- Um dono só: campanha, tipo de operação OU pacote (ou nenhum = global).
alter table calendario.acao_colunas drop constraint if exists acao_colunas_um_evento_so;
alter table calendario.acao_colunas add constraint acao_colunas_um_evento_so
  check (num_nonnulls(suggested_event_id, operacao_tipo_key, pacote_categoria) <= 1);

-- Pacote é de campanha; tipo de operação é de operação.
alter table calendario.acao_colunas drop constraint if exists acao_colunas_evento_bate_modulo;
alter table calendario.acao_colunas add constraint acao_colunas_evento_bate_modulo
  check ((suggested_event_id is null or escopo = 'campanha')
     and (pacote_categoria is null or escopo = 'campanha')
     and (operacao_tipo_key is null or escopo = 'operacao'));

create index if not exists idx_acao_colunas_pacote
  on calendario.acao_colunas (pacote_categoria, pacote_subcategoria) where pacote_categoria is not null;

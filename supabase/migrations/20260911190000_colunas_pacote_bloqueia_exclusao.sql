-- Excluir subcategoria (ou categoria) NÃO apaga mais as colunas do pacote.
--
-- Com ON DELETE CASCADE, excluir "Principais" levava junto, sem aviso, as
-- colunas personalizadas do pacote e deixava órfão o que os buffets tinham
-- preenchido nelas (os eventos seguem com a etiqueta antiga). Agora a exclusão
-- é barrada enquanto o pacote tiver colunas: o admin exclui as colunas antes,
-- de propósito, e a tela explica isso. Renomear continua levando as colunas
-- junto (ON UPDATE CASCADE). Excluir a categoria também é barrado, porque a
-- cascata categoria para subcategoria esbarra aqui.
alter table calendario.acao_colunas drop constraint if exists acao_colunas_pacote_fkey;
alter table calendario.acao_colunas add constraint acao_colunas_pacote_fkey
  foreign key (pacote_categoria, pacote_subcategoria)
  references calendario.event_subcategories (category_key, name)
  on update cascade on delete restrict;

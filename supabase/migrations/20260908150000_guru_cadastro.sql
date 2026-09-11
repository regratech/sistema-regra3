-- Data de inscrição do cliente: quando a pessoa virou contato no Guru.
--
-- Não dá para deduzir do que já temos. `criado_em` é a hora em que a linha
-- entrou aqui (todo mundo com a data da importação) e `primeira_compra` é a
-- primeira venda — que pode ser bem depois do cadastro, no caso de quem entrou
-- como lead e comprou meses adiante. A data verdadeira mora no Guru e vem pela
-- API, pela função `guru-importar` no modo `contatos`.
--
-- Fica nula até essa importação rodar. A tela mostra "—" nesse meio-tempo, em
-- vez de mostrar uma data errada.
alter table calendario.guru_compradores
  add column if not exists cadastro_guru timestamptz;

comment on column calendario.guru_compradores.cadastro_guru is
  'Data em que a pessoa foi cadastrada como contato no Guru (fonte: API do Guru). Diferente de criado_em, que é a data da importação para cá.';

-- "Dias p/ entrega" vira só "Entrega": na tabela do checklist o cabeçalho de
-- três palavras ocupava mais espaço do que o número que ele nomeia, e o "dias"
-- já está claro pelo valor (40 = 40 dias antes do evento).
update calendario.acao_colunas
   set label = 'Entrega'
 where sistema and chave = 'dias';

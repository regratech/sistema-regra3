-- Fim da duplicação de clientes: o texto livre sai de cena.
--
-- Última etapa da fusão CRM ↔ Operações. As telas de Operações já leem o nome
-- do cliente pelo vínculo (`cliente_id` → public.dim_cliente), então as duas
-- estruturas que existiam só para guardar nome solto perdem a razão de ser:
--
--   • `operacoes.cliente_nome`  — cópia do nome, que divergiria da ficha no dia
--     em que alguém corrigisse o cadastro;
--   • `calendario.operacao_clientes` — cadastro paralelo de clientes, com nome
--     e nada mais, sem telefone, documento, restrição ou histórico.
--
-- As operações que restavam com texto e sem vínculo eram dados de teste
-- (confirmado com o time em 18/08/2026); nenhuma informação real se perde.
--
-- A partir daqui existe UM cadastro de cliente por buffet. Quem executa o
-- evento e quem vende para o cliente estão olhando a mesma ficha.

alter table calendario.operacoes drop column if exists cliente_nome;

drop table if exists calendario.operacao_clientes;

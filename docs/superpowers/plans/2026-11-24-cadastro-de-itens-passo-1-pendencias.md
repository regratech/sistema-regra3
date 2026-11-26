# Cadastro de itens — passo 1: pendências e decisões

Tiradas do registro da execução (24/11/2026) antes de apagá-lo. Servem de entrada para os próximos passos.

## Decisões tomadas durante a execução

- rotuloDoPreco com tipo_embalagem nulo usa "embalagem de <qtd> <un>"; preço de base tem precedência no detalhe ("preço de base") — é o que a prévia mostra — se errado, só muda texto.
- Task 8 Steps 1-2 (extração e ok do usuário) feitos pelo controlador; implementador recebe o JSON pronto e faz Steps 3-6 — subagente não pode interagir com o usuário — custo: nenhum.
- Task 9 Steps 3 e 5 (fotos e entrega) pelo controlador; Steps 1-2,4 podem ir ao implementador.
- Task 3 copia só a base (empresa_id null); buffets não têm produtos próprios (23/11) — idempotência por legado_produto_id basta — se um buffet criar produto antes do passo 3, ele não é migrado (vai na rodada do passo 3, a decidir lá).
- Important T6-1 conflita com o texto do plano ("Digitar o preço apaga preco_base_fonte e preco_base_data") — pela spec 5.1/5.5 o preço da biblioteca É preço de base; logo: em linha da biblioteca (empresa_id null, admin) preço novo/alterado grava preco_base_fonte='Regra 3' e preco_base_data=hoje; em linha do buffet, apaga como no plano — custo se errado: só a marca da origem.
- ponto em aberto — preços próprios de buffet em prod_preco (empresa_id de buffet) não são levados ao cadastro novo; decidir antes do passo 3 tornar prod_* só leitura (hoje: 0 linhas, conferido em 23/11) — custo se esquecido: preços de buffet perdidos.

## Pequenos acertos deixados para depois

- (Task 6) exclusão desmonta o Sheet sob o formulário, foco vai para body e selecionado fica velho (fechar antes de invalidar)
- (Task 6) FC no painel com 3 casas, na lista 2
- (Task 6) guarda "linha da biblioteca não editável pelo buffet" sem teste na página
- (Task 6) campo "Outra" categoria sem aria-label; erros sem aria-invalid
- (Task 6) código de barras tira letras sem avisar
- (Task 6) Sheet sem animação de fechar
- (Task 7) tirar o fornecedor preferido não promove outro (item fica sem preferido)
- (Task 7) sem teste do caminho de erro de ligarFornecedor (duplicado)
- (Task 7) teste do admin procura o texto "Fornecedores" (frágil)
- (Task 7) erro ao carregar fornecedores/ligações aparece como "Nenhum ainda"
- (Task 7) mensagem crua do Postgres (23505) no toast
- (Task 8) teste de aspas não exercita apóstrofo
- (Task 8) gerador roda main no import (sem guarda)
- (Task 8) select count(*) final sem comentário na migração (devolve resultado ao aplicar)

Da revisão final: a regra 'linha da biblioteca nunca editável pelo buffet' precisa de teste na página **antes do passo 5**; fornecedores sem CRM e erros de carga foram tratados no commit de55cd7.

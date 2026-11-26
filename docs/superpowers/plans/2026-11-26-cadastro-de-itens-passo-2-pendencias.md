# Cadastro de itens — passo 2: pendências e decisões

Tiradas do registro da execução (26/11/2026) antes de apagá-lo.

## Decisões tomadas durante a execução

- título da ficha aberta (T6) usa o mecanismo que a página de pedido das Encomendas usa, ou o nome carregado via page-title — decisão do implementador, revisada — custo se errado: só o título.
- custo_informado = custo_medio > 0 sempre (não só sem componentes, como dizia 5.5) — serve à linha "Na planilha antiga" da ficha aberta (Task 6) — custo se errado: só uma linha informativa.
- Minor da re-review (escopo.erro deixa carregando=true para sempre) vai para a Task 5: o hook useCadastroDasFichas passa a somar escopo.erro em `erro` e `carregando` fica false com erro — custo: nenhum.
- a regressão da porção vai para a Task 6 (que também mostra porção): helper `porcaoDeExibicao` (kg<1→g, L<1→ml) usado na lista e na ficha aberta — custo: só rótulo.
- com algum componente sem preço, o custo da receita aparece com "+ N sem preço", mas custo por unidade e por convidado ficam "sem preço" (não o valor parcial da prévia) — segue o Review Focus "nunca como se fosse certo" — custo se errado: o usuário pode preferir ver o número parcial com aviso (troca pequena).
- Important 1 — a spec manda: alimento/bebida com fc nulo → linha sem custo com erro "<nome>: sem fator de correção." (conta em semPreco); suprimento segue com fator 1 — custo se errado: fichas com itens novos sem FC aparecem "sem preço" até o FC ser preenchido.
- Important 2 — teste das migrações em transação desfeita (begin…rollback) no banco real só com o ok do usuário; alternativa: o usuário aplica e eu confiro (há ROLLBACK).

## Pequenos acertos deixados para depois

- (Task 1) sem memo do custo de preparo — considerar Map por chamada na lista (Task 5) se ficar lento
- (Task 1) validarFicha não exige rendimento_unidade quando ausente
- (Task 1) faltam testes de diamante, ciclo A→B→C→A, preparo dentro de preparo, rendimento 0
- (Task 1) domínio aceita ficha 'prato' como preparo — o banco (Task 2, gatilho) e o seletor (Task 7) barram
- (Task 2) corrida entre os gatilhos de tipo (for share) — raro
- (Task 2) empresa_id omitido na inserção (contrato do cliente; store da Task 4 sempre manda)
- (Task 2) ciclo indireto de preparo não barrado no banco (domínio trata)
- (Task 2) políticas chamam empresa_produtos()/e_admin() por linha
- (Task 3) cabeçalho deve dizer "aplicar o arquivo inteiro numa transação só (SQL Editor ou psql -1)" — levar para a revisão final
- (Task 3) conferência versao<>1 pode ser >0 legitimamente se uma rodada posterior completar ficha
- (Task 3) testes não cobrem a guarda tudo-ou-nada nem o /1000 da conferência
- (Task 5) botão "Nova" sem ação até a Task 7 (Task 7 tem de ligar)
- (Task 5) teste "ficha da biblioteca sem editar" só vale de verdade na página da Task 6 — Task 6 tem de trazer o teste de página
- (Task 5) falta teste do caminho de erro de consulta no hook
- (Task 5) banner de erro mostra erro.message cru (antes da migração: "tabela não encontrada")
- (Task 6) "Na planilha antiga" continua depois de a ficha ser editada (custo_informado é do banco)
- (Task 6) "+ N sem preço" conta linhas com erro também
- (Task 7) chaves React repetidas nos erros de linha (dedupe)
- (Task 7) erros ligados a campo por texto exato da mensagem (exportar constantes)
- (Task 7) pisca "Ficha não encontrada." depois de excluir
- (Task 7) Mensagem de erro dentro do label; sem aria-invalid/role=alert
- (Task 7) passos com key={i}; fechar durante o salvar; sem teste de 'grupo' no FiltroDropdown

## Antes de aplicar as migrações

- As duas migrações (20261126120000 e 20261126121000) só foram conferidas por leitura e por testes de texto; testar numa transação desfeita (begin … rollback) ou aplicar com os arquivos ROLLBACK à mão.
- Conferir depois de aplicar: 342 fichas, 1757 linhas, a leitura dos componentes pelo PostgREST (embed ficha:cad_ficha!ficha_id!inner).

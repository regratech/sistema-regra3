# Módulo 6 — Compras e Estoque

> Comprar certo, na hora certa, do fornecedor certo — e não deixar nada apodrecer na câmara fria. É o módulo que ataca o desperdício na origem.

---

## Lista de compras automática

O fim da lista de compras de cabeça:

**Cálculo:** eventos confirmados do período → necessidade bruta de cada insumo (ficha técnica × per capita × convidados, via M3) → **menos o que já existe em estoque** → lista de compras líquida.

- Agrupada por categoria (hortifrúti, proteínas, secos, bebidas, descartáveis) e por fornecedor preferencial.
- Considera prazo de entrega e perecibilidade: secos podem ser comprados na segunda; hortifrúti, na véspera.
- Ajuste manual permitido (com registro de quem ajustou e por quê — auditoria).
- Vira pedido de compra por fornecedor em um clique.

**Ataca:** comprar demais "por garantia" (desperdício) e comprar de menos (correria e compra cara de última hora).

---

## Cadastro de fornecedores

- Dados completos, formas de pagamento, prazo de entrega, pedido mínimo.
- **Catálogo por insumo**: quais fornecedores vendem cada item e a que preço (histórico).
- Avaliação do fornecedor: pontualidade, qualidade, divergência de entrega — nota composta pelo histórico real de recebimentos.
- Fornecedor preferencial e substituto por insumo.

---

## Cotações

- Lista de compras enviada para vários fornecedores por link/WhatsApp; respostas registradas no comparativo.
- **Quadro comparativo** por item: melhor preço destacado, com opção de dividir o pedido entre fornecedores.
- **Histórico de preço por insumo** com gráfico — o comprador enxerga sazonalidade e sabe quando o fornecedor está esticando o preço.
- Preço aceito na cotação atualiza a previsão de custo das fichas técnicas (M3).

---

## Entradas e saídas de estoque

- **Recebimento contra o pedido**: conferência de quantidade, preço e qualidade na chegada; divergência registrada (chegou menos, veio mais caro, qualidade recusada) e descontada do pagamento.
- Entrada atualiza: quantidade em estoque, último preço de compra (→ recálculo de fichas, M3) e contas a pagar (M7).
- **Baixa automática por produção**: quando a cozinha conclui a produção de um evento (M4), os insumos das fichas técnicas são baixados — o estoque teórico acompanha a operação sem digitação.
- Ajustes manuais sempre auditados (M1): ajuste frequente sem justificativa é sinal de desvio ou de processo quebrado.

---

## Controle de validade (PVPS — primeiro que vence, primeiro que sai)

- Entrada com **lote e data de validade** para perecíveis.
- Alerta configurável: "X itens vencem nos próximos 5 dias" (painel + WhatsApp do responsável).
- **Sugestão de uso prioritário**: o sistema indica usar primeiro o lote que vence antes, e sugere destino (evento da semana que usa aquele insumo).
- Relatório de valor em risco: quantos R$ de estoque vencem no período.

**Ataca:** o insumo vencido na prateleira — desperdício puro, 100% evitável com informação na hora certa.

---

## Estoque mínimo e ponto de pedido

- Para itens de uso contínuo (óleo, sal, descartáveis, material de limpeza): estoque mínimo e ponto de pedido por item.
- Sugestão de reposição automática entra na próxima lista de compras.
- Cálculo de consumo médio pelo histórico para sugerir os níveis (o gestor não precisa adivinhar).

---

## Registro de desperdício

Todo descarte é lançado — de preferência no celular, na hora, com foto:

- **Motivo padronizado**: vencido, erro de produção, sobra de evento, avaria no transporte, qualidade do fornecedor, erro de armazenamento.
- Custo do descarte calculado automaticamente.
- **Ranking de motivos e de insumos** no BI (M9): o gestor descobre que 60% do desperdício é sobra de evento → o problema está no per capita, não na cozinha. Ou que é "vencido" → o problema é compra/armazenamento.
- Meta mensal de desperdício (% sobre compras) com acompanhamento — indicador central do método Regra 3.

---

## Inventário periódico

- **Contagem cega** pelo celular (o contador não vê a quantidade teórica — conta o que vê).
- Relatório de divergência: estoque físico × sistema, em quantidade e R$.
- Ajuste aplicado só com aprovação (alçada, M1); divergências recorrentes no mesmo item/setor viram alerta.
- Frequência configurável: semanal para perecíveis de alto valor, mensal geral.

**Ataca:** o estoque de faz de conta — sistema diz uma coisa, câmara fria diz outra, e a diferença é prejuízo sem dono.

---

## Conexões com outros módulos

| Direção | Módulo | O quê |
|---|---|---|
| Recebe de | Precificação (M3) | necessidade de insumos por evento |
| Recebe de | Eventos (M4) | conclusão de produção → baixa de estoque |
| Fornece para | Precificação (M3) | último preço de compra → recálculo de fichas |
| Fornece para | Financeiro (M7) | pedidos recebidos → contas a pagar |
| Alimenta | BI (M9) | índice de desperdício, CMV, valor em risco |

# Módulo 7 — Financeiro (ERP)

> A saúde do caixa em tempo real. O buffet vive de eventos sazonais e parcelados — sem projeção de caixa e margem por evento, o gestor dirige olhando pelo retrovisor.

---

## Contas a receber

- **Parcelas geradas automaticamente do contrato** (M2): sinal + parcelas conforme negociado; aditivo recalcula as parcelas restantes.
- **Régua de cobrança automática**: lembrete ao cliente em D-3, no vencimento e em D+3/D+7 (WhatsApp/e-mail), com link de pagamento.
- Pagamento por **Pix, boleto e cartão** via gateway integrado (M12); baixa automática quando o pagamento cai.
- Painel de inadimplência: quem está em atraso, há quantos dias, quanto representa do mês.
- **Regra de proteção do método**: alerta forte quando um evento está a X dias de acontecer com menos de Y% pago — realizar festa de cliente inadimplente é prejuízo quase certo.

---

## Contas a pagar

- Lançamentos com categoria (plano de contas) e **centro de custo** (evento, unidade ou administrativo).
- Entradas automáticas: pedidos de compra recebidos (M6), diárias de freelancers (M8), locações (M5), comissões.
- **Recorrências**: aluguel, salários, assinaturas — lançadas sozinhas todo mês.
- Agenda de pagamentos da semana com aprovação (alçada, M1) antes de pagar.
- Anexo de nota/boleto ao lançamento (organização para o contador).

---

## Fluxo de caixa (realizado + projetado)

O diferencial para um negócio de eventos:

- **Realizado**: entradas e saídas efetivadas, por conta bancária.
- **Projetado 90 dias**: parcelas a receber dos contratos já assinados + despesas previstas (recorrências + compras dos eventos confirmados) → **saldo projetado dia a dia**.
- **Alerta de caixa futuro negativo**: "seu caixa fica negativo em 12/set" — com 60 dias de antecedência dá para agir; com 2 dias, não.
- Simulação: "e se eu antecipar recebíveis?", "e se adiar esta compra?"
- Visão por conta bancária e consolidada.

---

## DRE gerencial

- **Plano de contas padrão Regra 3 para buffets** (da Biblioteca, M3), adaptável — receitas por tipo de evento, CMV, mão de obra direta, custos de evento, despesas fixas, resultado.
- Mensal, acumulado no ano e comparativo entre períodos e unidades.
- Cada linha com % sobre a receita — o gestor aprende a ler o próprio negócio em percentuais (linguagem do treinamento Regra 3).
- Regime de competência (DRE) separado do caixa (fluxo) — diferença explicada em microconteúdo educacional na própria tela.

---

## Centro de custos por evento

Cada evento é tratado como um mini-negócio:

- Centro de custo criado automaticamente na assinatura do contrato.
- Recebe: receita das parcelas, compras vinculadas, diárias, logística, locações, comissões, perdas.
- **Fecha o ciclo com o DRE por evento do M3** (previsto × realizado) — é a mesma informação, vista pelo financeiro.
- Relatório de margem por evento e por tipo de evento no período: "casamentos me dão 28% de margem; corporativos, 12% — por que continuo priorizando corporativo?"

---

## Conciliação bancária

- Importação de extrato por **open finance** (automática) ou arquivo OFX.
- **Sugestão de match**: o sistema propõe o pareamento entre lançamentos do extrato e do sistema; o usuário confirma em lote.
- Regras de categorização automática ("todo débito do posto X = combustível/logística").
- Lançamentos no extrato sem correspondência no sistema = dinheiro entrando ou saindo sem registro — exatamente o que a conciliação existe para pegar.

---

## Emissão de notas fiscais

- Integração com emissores de **NFS-e** (serviço — o caso comum de buffet) e NF-e quando aplicável (M12).
- Emissão individual ou em lote a partir dos recebimentos do período.
- Status de cada nota (emitida, cancelada, erro) e reenvio ao cliente pelo portal (M10).

---

## Comissões

- Regra por vendedor/parceiro: % sobre o valor do contrato ou sobre a **margem** (opção recomendada pelo método — comissionar sobre margem alinha o vendedor com o lucro, não com o desconto).
- Cálculo automático no fechamento do contrato ou no recebimento (configurável).
- Relatório de comissões do período → gera lançamentos no contas a pagar.
- Comissão para indicadores externos (cerimonialistas, assessorias) com o mesmo mecanismo.

---

## Ponto de equilíbrio

O número que todo aluno do Regra 3 aprende a calcular — aqui, calculado sozinho e sempre visível:

- **Custos fixos mensais ÷ margem de contribuição média = faturamento mínimo do mês.**
- Termômetro no painel: quanto do ponto de equilíbrio já foi coberto pelos eventos confirmados do mês ("faltam R$ 32 mil contratados para o mês se pagar").
- Desdobramento em nº de eventos: "você precisa de mais 2 casamentos médios este mês".

**Ataca:** a cegueira do "entrou dinheiro, então estamos bem" — caixa positivo com prejuízo acumulado.

---

## Conexões com outros módulos

| Direção | Módulo | O quê |
|---|---|---|
| Recebe de | CRM (M2) | contratos → parcelas a receber, comissões |
| Recebe de | Compras (M6), RH (M8), Logística (M5) | contas a pagar |
| Fornece para | Precificação (M3) | custos realizados do DRE por evento |
| Fornece para | Portal do Cliente (M10) | 2ª via de parcelas, comprovantes |
| Alimenta | BI (M9) | fluxo projetado, DRE, ponto de equilíbrio, inadimplência |

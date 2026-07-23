# Módulo 11 — IA e Automações (Fase 4)

> Os assistentes que multiplicam a equipe. A vantagem competitiva: a IA aqui não é genérica — ela opera sobre os dados reais do buffet (agenda, precificação, histórico) e sobre o método Regra 3.

---

## Assistente de atendimento no WhatsApp

O vendedor que nunca dorme, atendendo o lead no momento em que ele está quente:

**Fluxo do atendimento:**
1. Lead manda mensagem (madrugada, domingo, feriado — quando as pessoas planejam festas).
2. IA responde na hora, com o tom de voz configurado pelo buffet, e qualifica: tipo de evento, data, nº de convidados, local, faixa de investimento.
3. **Consulta a disponibilidade real da agenda** (M2) — "dia 14/11 está disponível! 🎉".
4. Gera **pré-orçamento com faixa de preço** baseado na precificação real (M3) — faixa, não valor fechado, para proteger a negociação.
5. Propõe e **agenda visita/degustação** direto na agenda comercial.
6. **Transfere para humano** no momento certo (negociação, pedido explícito, assunto sensível), entregando o resumo completo da conversa — o vendedor não recomeça do zero.

- Lead criado automaticamente no funil com todos os dados coletados.
- Horário comercial configurável: IA como plantonista fora do horário ou como primeira linha o tempo todo.
- Métrica própria: leads atendidos, qualificados e convertidos pela IA (M9).

**Ataca:** o lead que esfria — em festa, quem responde primeiro geralmente leva.

---

## Copiloto de precificação

Um consultor do método dentro da tela de orçamento:

- Analisa o orçamento em edição contra o histórico do próprio buffet: "sua margem neste evento está 8 pontos abaixo da sua média para casamentos deste porte".
- Sugestões acionáveis: trocar item de cardápio com custo fora da curva, ajustar equipe superdimensionada, aplicar taxa de deslocamento esquecida.
- Alerta de anomalia: per capita muito fora do padrão para o tipo de evento (provável erro de digitação que ninguém veria).

---

## Previsão de demanda e refinamento de per capita

- Aprende com o histórico real do buffet: sobras registradas no pós-evento (M4) × per capita usado → **sugere ajuste fino por tipo de evento** ("seus casamentos noturnos consomem 12% menos sobremesa do que você calcula — ajustar economizaria ~R$ 480/evento").
- Previsão de sazonalidade: projeção de eventos e faturamento dos próximos meses pelo histórico + contratos assinados — melhora o fluxo projetado (M7) e o planejamento de compras.

---

## Análise inteligente de desperdício

- Cruza os registros de desperdício (M6), perdas (M5) e ocorrências (M4) atrás de padrões que o olho humano não pega:
  - "As quebras de louça sobem 40% nos eventos com a equipe X."
  - "O insumo Y vence recorrentemente — o lote mínimo do fornecedor é maior que seu consumo; troque de fornecedor ou de item."
  - "Eventos no salão Z têm 2× mais ocorrências de atraso na montagem."
- Cada padrão vem com recomendação concreta e estimativa de economia em R$.

---

## Assistente do gestor (linguagem natural)

- Chat dentro do sistema (e via WhatsApp) que responde com os dados reais: "qual foi minha margem nos casamentos deste semestre?", "quanto gastei com freelancer em junho?", "quais eventos deram prejuízo este ano e por quê?"
- Respostas com número + gráfico + link para a tela de origem.
- Modo proativo: resumo semanal por WhatsApp ("3 destaques e 2 atenções da sua semana").

---

## Biblioteca de automações

Automações prontas, ativáveis por switch (sem configurar fluxo nenhum):

| Automação | Gatilho → Ação |
|---|---|
| Follow-up de proposta | proposta sem resposta há X dias → mensagem sugerida ao cliente |
| Cobrança | parcela D-3 / D0 / D+3 → lembrete com link de pagamento |
| Confirmação de equipe | véspera do evento → confirmação a cada escalado |
| Pesquisa pós-evento | evento fechado → NPS D+1 |
| Alerta de validade | insumo a X dias de vencer → aviso ao responsável |
| Reativação de lead | lead perdido por "adiou" → recontato na data programada |
| Aviso de margem | orçamento salvo abaixo da margem-alvo → notificação ao dono |

---

## Conexões com outros módulos

A IA não é um módulo isolado — é uma camada sobre todos:

| Usa | Para |
|---|---|
| CRM (M2) | atendimento, qualificação, agenda, funil |
| Precificação (M3) | pré-orçamentos, copiloto, refinamento de per capita |
| Eventos (M4) + Compras (M6) + Logística (M5) | análise de desperdício e ocorrências |
| Financeiro (M7) | previsões, respostas do assistente |
| BI (M9) | dados consolidados e métricas da própria IA |
| WhatsApp (M12) | canal de tudo |

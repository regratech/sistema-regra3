# Módulo 9 — Saúde da Empresa (BI e Indicadores)

> O check-up contínuo do negócio. Os outros módulos coletam os dados durante a operação — este transforma tudo em decisão. É a materialização do método Regra 3 em números.

---

## Painel principal (visão do dono)

Uma tela, seis a oito números, zero necessidade de "montar relatório":

| Indicador | Pergunta que responde |
|---|---|
| Faturamento do mês (realizado + contratado) | Estou vendendo? |
| Margem média dos eventos do mês | Estou ganhando ou só girando dinheiro? |
| Eventos confirmados — próximos 30/60/90 dias | Como está minha agenda futura? |
| Caixa projetado 30 dias | Vou conseguir pagar as contas? |
| Índice de desperdício do mês | O método está funcionando? |
| Ponto de equilíbrio (% coberto) | O mês já se pagou? |
| NPS médio | Meus clientes me indicariam? |

- **Alertas críticos no topo**: caixa futuro negativo, evento próximo com pagamento atrasado, margem furada em orçamento aprovado, desperdício acima da meta.
- Versão consolidada e por unidade (multiunidade, M1).

---

## Indicadores do método Regra 3 (erros e desperdícios)

O grupo de indicadores que diferencia o sistema de qualquer ERP genérico:

- **CMV** (custo da mercadoria vendida): por evento, por tipo de evento e por período, em R$ e % da receita.
- **Índice de desperdício**: descartes registrados (M6) + sobras de evento (M4), em R$ e % sobre compras — com decomposição por motivo (vencido, sobra, erro de produção...).
- **Perdas e quebras de materiais** (M5): R$/mês e R$/evento.
- **Precisão da precificação**: desvio médio entre DRE previsto e realizado (M3) — quando este número cai, o gestor está dominando o método.
- **Margem por evento e por tipo de evento**: onde o buffet realmente ganha dinheiro.
- **Taxa de erro operacional**: ocorrências registradas no pós-evento (M4) por evento — itens esquecidos, atrasos, falhas de equipe.

---

## Indicadores comerciais

- **Taxa de conversão por etapa do funil** (lead → visita → proposta → contrato): onde a venda está morrendo.
- **Ticket médio** por tipo de evento e por vendedor.
- **CAC** (custo de aquisição): marketing + degustações + comissões ÷ contratos fechados.
- **Origem que converte**: não a que traz mais leads — a que traz leads que fecham.
- **Motivos de perda** consolidados; **tempo médio de fechamento**.
- Taxa de ocupação da agenda (eventos realizados ÷ capacidade) por mês — sazonalidade visível para planejar promoções na baixa.

---

## Indicadores de cliente

- **NPS pós-evento** (coletado pelo M10) com evolução no tempo.
- **Taxa de indicação**: % de novos contratos vindos de indicação (o marketing mais barato que existe).
- **Recompra**: clientes recorrentes (aniversários anuais, corporativos com eventos frequentes) — receita previsível escondida na base.

---

## Metas e alertas

- Meta mensal por indicador (desperdício ≤ 3% das compras, margem média ≥ 25%, conversão ≥ 20%...), com valores sugeridos pelo método como ponto de partida.
- **Alerta ativo quando sai da faixa** — push, e-mail ou WhatsApp; o gestor não precisa lembrar de olhar.
- Semáforo por indicador no painel (verde/amarelo/vermelho).

---

## Comparativos

- Mês contra mês, ano contra ano (essencial em negócio sazonal — comparar março com dezembro não diz nada; dezembro com dezembro passado, sim).
- Unidade contra unidade (multiunidade).
- **Benchmark entre alunos (futuro)**: comparativos anônimos por porte — "buffets do seu tamanho têm CMV médio de 32%; o seu está em 41%". Nenhum concorrente genérico tem esse dado.

---

## Relatório mensal automático

- PDF executivo gerado no fechamento do mês: os indicadores-chave, variações, destaques e pontos de atenção.
- Enviado automaticamente por e-mail/WhatsApp ao dono (e sócios).
- Formato pensado para a mentoria Regra 3: aluno chega na consultoria com o relatório pronto — integra escola e software.

---

## Conexões com outros módulos

Este módulo **só consome** dados — não gera nenhum. É alimentado por todos:

| Fonte | Dados |
|---|---|
| CRM (M2) | funil, conversão, origem, motivos de perda |
| Precificação (M3) | margens, CMV, previsto × realizado |
| Eventos (M4) | sobras, ocorrências, checklists |
| Logística (M5) | perdas e quebras |
| Compras (M6) | desperdício, preços de insumos |
| Financeiro (M7) | DRE, fluxo projetado, ponto de equilíbrio, inadimplência |
| RH (M8) | custo de MO, absenteísmo, avaliações |
| Portal (M10) | NPS, indicações |

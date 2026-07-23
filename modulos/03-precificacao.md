# Módulo 3 — Precificação (coração do método Regra 3)

> Onde o buffet para de vender no "chutômetro". Todo evento tem custo completo calculado, margem visível e comparação entre o previsto e o que realmente aconteceu.

---

## Fichas técnicas de receitas

A ficha técnica é a célula-mãe do sistema: dela derivam o custo do cardápio, a lista de compras e a ordem de produção.

**Estrutura da ficha:**
- **Ingredientes** com duas unidades: unidade de compra (kg, caixa, lata) e unidade de uso (g, ml, unidade) — o sistema converte automaticamente.
- **Fator de correção (FC)**: quanto se perde na limpeza/preparo (ex.: 1 kg de filé comprado rende 800 g limpos → FC 1,25). *Ignorar o FC é o erro nº 1 de precificação em buffet — o custo real fica sempre subestimado.*
- **Rendimento**: quantas porções a receita produz, e peso da porção.
- **Custo por porção**: calculado automaticamente a partir do último preço de compra de cada ingrediente.
- **Sub-receitas**: um molho ou massa base cadastrado uma vez e usado em várias fichas; atualizou a sub-receita, atualizou tudo.
- Foto do prato, modo de preparo resumido, tempo de preparo, equipamentos necessários, alergênicos.

---

## Cálculo per capita

Quanto cada convidado consome — o número que define se sobra comida (desperdício) ou falta (desastre).

- **Tabela de per capita parametrizada** por: tipo de evento × duração × horário × perfil do público.
  - Ex.: casamento noturno de 5h ≈ 450 g de comida + 800 ml de bebida por adulto; festa infantil vespertina de 3h tem outro perfil, com per capita separado para crianças.
- Per capita separado por categoria: entradas, prato principal, guarnições, sobremesas, bebidas alcoólicas/não alcoólicas.
- **Valores de referência da Biblioteca Regra 3** como ponto de partida; o gestor ajusta para a realidade dele.
- **Refinamento pelo histórico**: o registro de sobras do pós-evento (M4) mostra se o per capita está gordo demais — na Fase 4, a IA sugere o ajuste automaticamente.

**Ataca:** os dois vilões ao mesmo tempo — comida sobrando (dinheiro no lixo) e comida faltando (reputação no lixo).

---

## Custo real do evento

Composição completa, sem "custo invisível". O sistema soma automaticamente:

| Componente | De onde vem |
|---|---|
| Insumos | fichas técnicas × per capita × nº de convidados |
| Mão de obra | escala do evento (M8): fixos rateados + freelancers |
| Logística | km × custo do veículo + locações de terceiros (M5) |
| Descartáveis e consumíveis | lista padrão por tipo de evento, ajustável |
| Gás/energia/água | rateio configurável por evento ou por porção |
| Taxas e impostos | regime tributário configurado no Core |
| Comissão | regra do vendedor (M7) |
| Custo de aquisição | degustação/visita, se registrado (M2) |

Resultado: **custo total e custo por convidado**, atualizados a cada mudança no orçamento.

---

## Markup, margem e os três preços

Para cada orçamento, o sistema exibe três números lado a lado:

1. **Preço mínimo** — cobre 100% dos custos (margem zero). Abaixo disso é prejuízo garantido.
2. **Preço sugerido** — aplica a margem-alvo definida para aquele tipo de evento.
3. **Preço praticado** — o que o vendedor está de fato propondo.

- **Semáforo visual**: verde (na margem-alvo ou acima), amarelo (abaixo da alvo, acima do mínimo), vermelho (abaixo do mínimo — travado, exige alçada).
- Margem-alvo configurável por tipo de evento (casamento pode ter margem diferente de corporativo).

---

## Simulador de cenários

Ferramenta de negociação e de decisão, em tempo real:

- **"E se...?"** — muda o nº de convidados, troca um prato, tira um garçom, adiciona hora extra → custo e margem recalculam na hora.
- **Comparação lado a lado**: até 3 cenários do mesmo evento (ex.: cardápio A com 100 convidados vs. cardápio B com 120) para apresentar ao cliente.
- Uso comercial: em vez de "dar desconto", o vendedor **redesenha o evento** para caber no bolso do cliente sem furar a margem — técnica central do método Regra 3.

---

## DRE por evento (previsto × realizado)

O fechamento de cada evento compara, categoria por categoria, o que foi orçado com o que realmente aconteceu:

| Categoria | Previsto | Realizado | Desvio |
|---|---|---|---|
| Insumos | R$ X | R$ Y | +8% |
| Mão de obra | ... | ... | ... |
| Logística | ... | ... | ... |

- Dados realizados vêm automaticamente de: compras vinculadas ao evento (M6), diárias pagas (M8), perdas e quebras (M5), lançamentos no centro de custo do evento (M7).
- **Margem real do evento** vs. margem prevista.
- Campo de lições aprendidas ("subestimamos bebida em evento com open bar").
- **Indicador de precisão da precificação** (desvio médio) — quando o desvio cai mês a mês, o método está funcionando.

**Ataca:** a ilusão de lucro — o buffet que "acha" que ganhou dinheiro no evento mas nunca fecha a conta de verdade.

---

## Atualização de custos em cascata

- Novo preço de compra registrado (entrada de estoque ou cotação) → o sistema recalcula todas as fichas técnicas e cardápios que usam aquele insumo.
- **Alerta de margem comprometida**: "o preço do filé subiu 18% — 5 cardápios ativos ficaram abaixo da margem mínima" com lista dos afetados e sugestão de novo preço de venda.
- Histórico de custo por ficha: gráfico da evolução do custo da porção ao longo do tempo.

**Ataca:** a inflação silenciosa — insumo sobe, preço de venda fica parado, e a margem derrete sem ninguém perceber.

---

## Biblioteca Regra 3

Conteúdo do método embutido no sistema, pronto para importar e adaptar:

- Fichas técnicas de referência dos pratos mais comuns do setor.
- Tabelas de per capita por tipo de evento (validadas pela consultoria).
- Listas padrão de descartáveis e consumíveis por tipo de evento.
- Plano de contas gerencial padrão para buffet.
- Modelos de checklist operacional (usados no M4).

**Ataca:** a barreira de entrada — cadastrar tudo do zero é o que faz gestor desistir de qualquer sistema.

---

## Conexões com outros módulos

| Direção | Módulo | O quê |
|---|---|---|
| Fornece para | CRM (M2) | custo e preço sugerido dos orçamentos, trava de margem |
| Fornece para | Compras (M6) | necessidade de insumos (ficha × per capita × convidados) |
| Fornece para | Eventos (M4) | quantidades de produção, etiquetas de cozinha |
| Recebe de | M5, M6, M7, M8 | custos realizados para o DRE do evento |
| Alimenta | BI (M9) | CMV, margem por evento, precisão da precificação |

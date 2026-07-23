# Módulo 5 — Logística

> Nada sai da sede nem volta do evento sem conferência. É aqui que as perdas e quebras — um dos maiores ralos invisíveis do buffet — ficam visíveis e ganham dono.

---

## Romaneio de saída

Lista de conferência de tudo que vai para o evento, gerada automaticamente da OS (M4):

- Agrupado por categoria: equipamentos (rechauds, réchaud a álcool, forno portátil), utensílios (travessas, talheres de serviço, pinças), enxoval (toalhas, guardanapos), insumos e bebidas, descartáveis.
- **Conferência item a item no celular**: quem confere marca cada item; itens não conferidos ficam em vermelho.
- Assinatura digital do responsável pelo carregamento + do motorista.
- Divergência na saída (pediu 40 travessas, só achou 36) já dispara alerta antes de o caminhão sair — dá tempo de resolver.
- Impressão em PDF para operação sem celular.

**Ataca:** o "esqueceram o X" descoberto no local do evento, a 40 km da sede.

---

## Romaneio de retorno

O mesmo checklist, conferido na volta:

- Cada item marcado como: **voltou OK / voltou danificado / não voltou**.
- **Diferença vira registro automático de perda**, com custo unitário do item (do inventário) e vínculo ao evento e à equipe escalada.
- Item "não voltou" abre pendência: pode estar no local (recuperável — gera tarefa de busca) ou perdido de vez.
- Fechamento do romaneio de retorno é etapa obrigatória do pós-evento (M4).

**Ataca:** o sumiço crônico — travessa que fica no salão, toalha que nunca volta da festa, e ninguém nunca sabe quanto isso custa por ano.

---

## Inventário de materiais e utensílios

Cadastro do patrimônio operacional do buffet:

- Item com: foto, categoria, quantidade total, **valor unitário de reposição**, estado (novo/bom/desgastado), localização atual (sede / em evento / lavanderia / manutenção / emprestado).
- Quantidade disponível calculada em tempo real: o que está comprometido em romaneios de eventos futuros não conta como disponível.
- **Alerta de conflito de material**: dois eventos no mesmo dia precisando de mais rechauds do que existem — o sistema avisa na criação da OS, não no dia.
- Histórico de vida do item: em quantos eventos foi usado, quantas avarias.

---

## Painel de perdas e quebras

O relatório que o método Regra 3 considera obrigatório e quase nenhum buffet tem:

- **Custo de perdas por período** (R$/mês) e por evento (R$/evento — entra no DRE realizado do M3).
- Ranking por item (o que mais quebra/some), por tipo de evento e por equipe.
- Comparativo com meta de redução (ex.: meta de perdas ≤ 1% do faturamento).
- Análise de padrão: na Fase 4, a IA cruza perdas com equipes, locais e tipos de evento.

---

## Transporte e rotas

- Cadastro de veículos (capacidade, custo por km, manutenções, documentos com vencimento) e motoristas (CNH com alerta de vencimento).
- **Rotas do dia**: eventos do dia distribuídos entre veículos; horário de saída calculado de trás para frente (horário do evento − montagem − trajeto com margem).
- Custo de deslocamento por evento (km × custo do veículo) → custo real do evento (M3).
- Para catering a domicílio com múltiplas entregas no dia: sequenciamento de entregas por rota.

---

## Locação de equipamentos de terceiros

Quando o buffet aluga em vez de usar o próprio (mesas, cadeiras, gerador, tenda):

- Pedido de locação vinculado ao evento, com fornecedor, custo e período.
- **Alerta de devolução**: prazo estourado = multa; o sistema avisa antes.
- Conferência de devolução (evita cobrança indevida de avaria pelo locador).
- Custo entra automaticamente no custo real do evento (M3) e no contas a pagar (M7).

---

## Lavanderia e higienização

- Lotes de enxoval (toalhas, capas, uniformes) enviados para lavanderia com contagem.
- Conferência de retorno do lote; extravio da lavanderia registrado e cobrável.
- Status do enxoval no inventário: disponível / sujo / na lavanderia — evita escalar toalha que não existe limpa.

---

## Conexões com outros módulos

| Direção | Módulo | O quê |
|---|---|---|
| Recebe de | Eventos (M4) | lista de materiais da OS → romaneio |
| Fornece para | Precificação (M3) | custo de logística e de perdas no DRE do evento |
| Fornece para | Financeiro (M7) | locações e custos de transporte no contas a pagar |
| Alimenta | BI (M9) | indicador de perdas e quebras (central no método) |

# Módulo 4 — Eventos e Operação

> O centro de comando do dia a dia: tudo que precisa acontecer para o evento sair perfeito, com responsável e hora marcada.

---

## Calendário central

- Visões por mês, semana e dia; filtros por status (proposta, confirmado, em produção, realizado), tipo de evento, espaço e unidade.
- Cores por status e tipo — um olhar e o gestor entende a semana.
- Mostra também compromissos comerciais (visitas, degustações) para evitar conflito de agenda e de equipe.
- **Alerta de sobrecarga**: quando os eventos do mesmo dia estouram a capacidade operacional configurada (equipe, veículos, cozinha), o calendário sinaliza.
- Sincronização com Google Agenda (M12).

---

## Ordem de serviço (OS)

O documento único do evento — gerada automaticamente do contrato assinado, sem redigitação.

**Seções da OS:**
1. **Dados do evento**: cliente, data, horário, local com link de mapa, nº de convidados (adultos/crianças), contatos do dia (cerimonialista, responsável no local).
2. **Cardápio final** com quantidades calculadas (per capita × convidados) — a cozinha produz pelo número da OS, não por estimativa.
3. **Equipe escalada**: nome, função, horário de chegada de cada um.
4. **Equipamentos e materiais**: o que sai da sede (vira o romaneio do M5).
5. **Timeline do dia** (ver abaixo).
6. **Observações críticas**: restrições alimentares e alergias em destaque visual, acordos especiais com o cliente, particularidades do local (elevador de serviço, horário de barulho).

- Versão PDF/impressa para a cozinha e para o líder do evento; versão mobile para todos os escalados.
- **Qualquer aditivo no contrato atualiza a OS automaticamente** e notifica os envolvidos — mudou de 100 para 130 convidados, todo mundo fica sabendo.

**Ataca:** o telefone sem fio — a informação que o comercial combinou e a operação nunca ficou sabendo.

---

## Checklists por etapa

Modelos do método Regra 3 + checklists personalizados do buffet, organizados pela linha do tempo do evento:

| Etapa | Exemplos de itens |
|---|---|
| **D-7 (pré-produção)** | confirmar nº final de convidados, fechar escala, emitir lista de compras, confirmar locações |
| **D-1 (véspera)** | conferir romaneio, adiantar produção fria, confirmar equipe e transporte, carregar o que for possível |
| **Dia D — montagem** | conferência de chegada, montagem por praça, prova de tomadas/gás, briefing da equipe |
| **Dia D — serviço** | horários de reposição, controle de saída de bebida, registro de ocorrências |
| **Desmontagem e pós** | romaneio de retorno, registro de sobras e quebras, avaliação da equipe |

- Cada item tem **responsável, prazo/hora e, opcionalmente, foto de evidência** (ex.: foto da mesa montada).
- Percentual de conclusão por evento visível no painel — o gestor vê de longe qual evento está atrasado na preparação.
- Item crítico não concluído dispara alerta ao gerente.

**Ataca:** o erro de esquecimento — o extensor que não foi, o gelo que faltou, a torta que ficou na câmara fria.

---

## Cardápio do evento

- Versão final **aprovada pelo cliente** (aprovação registrada no Portal do Cliente, M10).
- Quantidades por item calculadas pelo per capita e pelo mix de convidados (adultos × crianças).
- **Restrições e alergias**: campo estruturado (não texto solto), replicado com destaque na OS e nas etiquetas de produção. *Alergia ignorada não é prejuízo — é tragédia; por isso o dado é estruturado e impossível de não ver.*
- Etiquetas de identificação de pratos para o dia (nome do prato + alergênicos) geradas automaticamente.

---

## Timeline do dia do evento

Cronograma hora a hora, de trás para frente a partir do horário do evento:

- Saída da cozinha → trajeto (tempo estimado pela rota, M5) → chegada → montagem → briefing → serviço → desmontagem → retorno.
- Cada bloco tem responsável; o líder do evento marca "cumprido" no celular em tempo real.
- Desvio de horário (ex.: saída atrasou 40 min) notifica o gestor imediatamente, não no dia seguinte.

---

## Escala da equipe no evento

- **Cálculo de necessidade por porte**: regras configuráveis como "1 garçom a cada 25 convidados, 1 copeiro a cada 60, 1 líder por evento" → o sistema sugere a escala ideal.
- Convocação integrada ao RH (M8): fixos alocados + freelancers convidados por WhatsApp.
- Custo total da escala (diárias + rateio de fixos) alimenta o custo real do evento (M3).
- Check-in da equipe no local (pelo celular do líder) — quem faltou fica registrado e afeta a avaliação.

---

## Produção da cozinha (agenda consolidada)

A cozinha não enxerga eventos isolados — enxerga a **semana somada**:

- Todos os eventos confirmados da semana consolidados em um plano de produção por dia: "quinta: 12 kg de molho base (eventos A+B), sexta: 400 salgados (evento A), 60 porções de risoto (evento B)".
- Ordem de produção por praça (quente, fria, confeitaria) com prioridades.
- Considera o que pode ser adiantado (congelável, produção D-2) vs. o que é do dia.
- Baixa automática de estoque conforme a produção é concluída (M6).

**Ataca:** produção duplicada, produção esquecida e o caos de sexta-feira com três eventos no sábado.

---

## Controle pós-evento

Formulário de encerramento preenchido pelo líder do evento (celular, no local ou na volta):

- **Sobras** por categoria, em kg ou porções → custo do desperdício calculado e lançado no indicador (M9).
- **Quebras e perdas de material** → integra o romaneio de retorno (M5).
- **Ocorrências**: atraso, falta de item, problema com fornecedor/local/cliente — banco de ocorrências para análise de causa raiz.
- **Avaliação rápida da equipe** (nota por colaborador, M8).
- Feedback imediato do cliente no local (opcional, complementa o NPS do M10).
- **Trava configurável**: o evento não é marcado como "fechado" (e o DRE realizado não é liberado) sem o pós-evento preenchido — é assim que a disciplina do método vira rotina.

---

## Conexões com outros módulos

| Direção | Módulo | O quê |
|---|---|---|
| Recebe de | CRM (M2) | contrato assinado cria evento + OS |
| Usa | Precificação (M3) | quantidades por per capita, cardápios |
| Gera para | Logística (M5) | romaneio a partir da lista de materiais da OS |
| Gera para | Compras (M6) | necessidade de insumos da semana |
| Usa | RH (M8) | escala, convocação, check-in |
| Alimenta | BI (M9) | sobras, ocorrências, pontualidade, % checklists |

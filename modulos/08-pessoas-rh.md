# Módulo 8 — Pessoas (RH)

> Buffet é gente: uma equipe fixa enxuta e um exército de freelancers por evento. Quem controla bem a convocação e o custo de mão de obra controla metade da margem.

---

## Cadastro da equipe fixa

- Dados pessoais e contratuais, função, salário e encargos (→ custo fixo mensal no M7 e rateio no custo por evento no M3).
- **Documentos com vencimento**: ASO, certificados de manipulação de alimentos, CNH (para motoristas) — alerta antes de vencer. *Fiscalização sanitária com ASO vencido é multa e vergonha evitáveis.*
- Controle de férias e folgas (impacta a disponibilidade para escalas).

---

## Banco de freelancers

O ativo escondido de todo buffet — organizado de verdade:

- Cadastro com: função(ões), cidade/região, dados de pagamento (Pix), documentos, tamanho de uniforme.
- **Avaliação média** acumulada das avaliações pós-evento e histórico completo (quantos eventos, faltas, atrasos).
- Status: ativo, inativo, **bloqueado** (com motivo — o freela que falhou grave não é convocado de novo por engano).
- Disponibilidade informada pelo próprio freela (dias da semana que trabalha).

---

## Convocação de freelancers

- A partir da escala do evento (M4): selecione as funções em aberto → o sistema **dispara convite por WhatsApp** com data, local, horário, função e valor da diária.
- **Aceite ou recusa pelo próprio freelancer** (link, sem precisar de app instalado); o aceite preenche a escala automaticamente.
- **Fila de substitutos**: se o primeiro recusar ou não responder em X horas, o convite vai para o próximo da fila (ordenada por avaliação).
- Confirmação de véspera automática ("confirma presença amanhã?") — a falta descoberta na véspera ainda tem solução; no dia, não.

**Ataca:** a maratona de ligações da semana do evento e o buraco na equipe descoberto no dia.

---

## Escalas

- Visão consolidada da semana: todos os eventos e quem está escalado em cada um.
- **Detecção de conflito**: a mesma pessoa escalada em dois eventos no mesmo horário é bloqueada na origem.
- Regras de descanso configuráveis (evitar o garçom que virou a madrugada no sábado escalado no domingo cedo).
- Custo da escala por evento sempre visível durante a montagem — o gestor vê a margem sendo consumida em tempo real se exagerar na equipe.

---

## Diárias e pagamentos

- **Tabela de diárias por função** (garçom, copeiro, cozinheiro, líder, motorista), com adicionais configuráveis (hora extra, feriado, evento fora da cidade).
- Fechamento por período (semanal/quinzenal/mensal): todas as diárias trabalhadas consolidadas por freelancer.
- Recibo de pagamento gerado; lançamento automático no contas a pagar (M7) com pagamento via Pix em lote.
- Histórico de pagamento por freela (transparência elimina a discussão de "aquele evento você não me pagou").

---

## Custo de mão de obra por evento

- **Freelancers**: diárias diretas do evento.
- **Fixos**: rateio configurável (por evento, por hora trabalhada ou embutido no custo fixo do ponto de equilíbrio — critério do método explicado em microconteúdo).
- Total alimenta o custo real do evento (M3) e o DRE realizado.

---

## Avaliação pós-evento

- No fechamento do evento (M4), o líder avalia cada colaborador: **nota 1–5 + tags rápidas** (pontualidade, uniforme, proatividade, postura com cliente).
- Média influencia a **ordem da fila de convocação** — os melhores trabalham mais, e ficam.
- Avaliações baixas recorrentes disparam alerta ao gestor (conversa ou bloqueio).
- O líder também é avaliado (pelo gestor) — a régua vale para todos.

---

## Treinamentos

- Registro de treinamentos do método Regra 3 e internos por colaborador (manipulação de alimentos, padrão de serviço, montagem).
- **Certificações internas**: função X exige treinamento Y — o sistema avisa se alguém for escalado sem a certificação.
- Trilha de integração para freela novo (vídeo curto + quiz antes do primeiro evento, opcional).

---

## Conexões com outros módulos

| Direção | Módulo | O quê |
|---|---|---|
| Recebe de | Eventos (M4) | necessidade de escala por evento, avaliações |
| Fornece para | Precificação (M3) | custo de mão de obra por evento |
| Fornece para | Financeiro (M7) | diárias e salários no contas a pagar |
| Usa | WhatsApp (M12) | convocação e confirmação de freelancers |
| Alimenta | BI (M9) | custo de MO %, absenteísmo, avaliação média |

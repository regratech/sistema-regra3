# Módulo 2 — CRM e Comercial

> Da captação do lead à assinatura do contrato: vender mais, mais rápido e sem nunca vender abaixo da margem.

---

## Captação de leads

Todos os interessados entram no sistema por um funil único, independente do canal.

- **Formulário público de orçamento**: link personalizável (para site, bio do Instagram, QR code) com os campos que qualificam de verdade: data desejada, tipo de evento, nº estimado de convidados, local, faixa de investimento, como conheceu o buffet.
- **Entrada via WhatsApp**: conversa iniciada no WhatsApp vira lead no funil (manual na Fase 2; automática com o assistente de IA na Fase 4).
- **Entrada manual**: telefone, indicação, visita espontânea.
- **Origem rastreada**: Instagram, Google, indicação, feiras, parceiro (cerimonialista) — alimenta o indicador de canal que mais converte.
- **Deduplicação**: mesmo telefone/e-mail não vira dois leads.

**Ataca:** leads perdidos em papelzinho, WhatsApp pessoal do vendedor e planilhas paralelas.

---

## Funil de vendas visual (kanban)

- Etapas (iguais para todos os buffets desde 27/09/2026, porque é o método e é o que a IA segue): **Novo lead → Cardápio e orçamento → Qualificado → Degustação ou visita → Negociação → Fechado / Perdido**. O preço vem antes da degustação: o cliente degusta o cardápio que já escolheu. Degustação ou visita é opcional (corporativo e encomenda pulam). A lista mora em `public.dim_etapa_funil`; cada buffet ajusta limites e cadência, não as etapas.
- Cartão do lead mostra: data do evento, nº de convidados, valor da proposta, dias parado na etapa.
- **Alerta de lead esquecido**: cartão muda de cor quando passa de X dias sem interação.
- Histórico completo por lead: toda ligação, mensagem, visita e proposta registrada na linha do tempo.
- Distribuição de leads entre vendedores (automática por rodízio ou manual).

---

## Orçamentos inteligentes

O orçamento não é uma planilha à parte — ele **nasce da precificação real** (Módulo 3).

**Fluxo:** vendedor escolhe tipo de evento + data + nº de convidados + cardápio → o sistema calcula automaticamente o custo completo (insumos, equipe, logística, taxas) e apresenta o preço sugerido pela margem-alvo.

- **Trava de margem mínima**: o vendedor vê até onde pode negociar; abaixo do mínimo, o orçamento exige aprovação do dono (alçada do Módulo 1). *Este é o mecanismo que impede o buffet de fechar evento no prejuízo.*
- **Versões**: cada renegociação gera uma versão; o histórico mostra a evolução da negociação.
- Itens opcionais com preço individual (bar de drinks, estação de massas, hora extra) — o cliente monta o pacote e vê o total mudar.
- Data provisoriamente reservada ao enviar proposta (com prazo de expiração configurável).

**Ataca:** o "chutômetro" — orçamento feito de cabeça, sem custo real, que fecha evento com margem negativa.

---

## Propostas profissionais

- PDF e **link interativo** com a marca do buffet, fotos dos pratos, descrição do cardápio e condições.
- **Opções de pacote** (ex.: Essencial / Completo / Premium) na mesma proposta — comprovadamente aumenta ticket médio.
- Validade com contagem regressiva visível para o cliente.
- **Aceite online**: cliente aceita pelo link; o sistema notifica o vendedor e já encaminha para contrato.
- Rastreio de abertura: o vendedor sabe quando o cliente visualizou a proposta (momento certo do follow-up).

---

## Agenda comercial

- Visitas ao espaço, degustações e reuniões, integradas ao calendário geral (não conflitam com eventos).
- Confirmação e lembrete automáticos ao cliente (WhatsApp/e-mail).
- **Degustação com custo registrado**: insumos e equipe da degustação entram como custo de aquisição do cliente (CAC real no BI).
- Roteiro de visita padrão do método Regra 3 (checklist do que mostrar e perguntar).

---

## Contratos digitais

- Gerado em um clique a partir do orçamento aprovado — sem redigitar nada.
- Template com cláusulas variáveis (nº de convidados, cardápio, forma de pagamento, política de cancelamento) preenchidas automaticamente.
- **Assinatura eletrônica** integrada, com validade jurídica.
- **Aditivos versionados**: mudou o nº de convidados ou o cardápio? O aditivo recalcula preço e parcelas, com aceite do cliente registrado. *Mudança de última hora sem aditivo é uma das maiores fontes de prejuízo e conflito do setor.*
- Assinado o contrato: data bloqueada em definitivo, parcelas geradas no financeiro, evento criado na agenda operacional.

---

## Follow-up automatizado

- **Cadências por etapa do funil**: ex. cardápio e orçamento enviado → lembrete interno ao vendedor em 2 dias → mensagem sugerida ao cliente em 4 dias → alerta de proposta vencendo em D-2.
- Modelos de mensagem prontos (personalizáveis) para cada situação.
- Retomada de leads frios: leads perdidos por "data indisponível" ou "vai decidir depois" voltam ao funil em data programada.

**Ataca:** o esquecimento — a maior parte das vendas perdidas em buffet morre por falta de follow-up, não por preço.

---

## Motivos de perda

- Ao marcar um lead como perdido, o vendedor **precisa** escolher um motivo padronizado: preço, data indisponível, fechou com concorrente (qual?), adiou o evento, sem retorno, outro.
- Relatório por motivo, período, vendedor e tipo de evento.
- Alimenta decisões reais: se "preço" domina em festa infantil mas não em casamento, o problema é posicionamento, não precificação.

---

## Gestão de datas e disponibilidade

- Consulta instantânea: a data está livre? Em qual espaço? Já há outro evento no mesmo dia que comprometa equipe/logística?
- **Regras de capacidade operacional**: o buffet define quantos eventos consegue atender por dia/fim de semana; o sistema avisa quando um novo contrato estoura essa capacidade.
- Reserva provisória com sinal: data segurada por X dias mediante pagamento do sinal (integra financeiro).

**Ataca:** o pior erro do setor — vender duas festas para a mesma estrutura, ou aceitar evento que a operação não dá conta.

---

## Conexões com outros módulos

| Direção | Módulo | O quê |
|---|---|---|
| Usa | Precificação (M3) | custo e preço sugerido do orçamento, trava de margem |
| Usa | Core (M1) | tipos de evento, taxas, modelos, alçadas de aprovação |
| Gera para | Eventos (M4) | contrato assinado cria o evento e a OS |
| Gera para | Financeiro (M7) | parcelas do contrato, sinal de reserva |
| Alimenta | BI (M9) | conversão, ticket médio, CAC, origem, motivos de perda |

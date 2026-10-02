# Funil comercial · plano de execução

Plano para construir o funil comercial, a agenda, o agente SDR, o simulador e a nota fiscal, quebrado em tarefas para o ClickUp. Base: a proposta para o gestor (https://claude.ai/artifact/KAbHdKktcfGv15AbLDmBS4), o código de C:\dev\sistema-regra3 e o banco conferidos em 27/09/2026.

- **Início:** seg 28/09/2026
- **Funil e agenda completos (antes do piloto):** qua 11/11/2026
- **Tudo pronto:** qui 28/01/2027
- **Tamanho:** 25 tarefas, 278 subtarefas, 1519 itens de checklist, 79 dias úteis (549 horas)

## Como usar no ClickUp

- Cada seção com código (P0, F1, D1, S1...) é **uma tarefa** na pasta Criação de ferramentas. Crie na lista **Briefing & Planejamento** com o nome indicado e o Tipo de entregável **Sistema**: o agente da lista acrescenta o [TEC-XX][SIS] sozinho.
- Cada título numerado dentro da tarefa (1, 2, 3...) é **uma subtarefa**, com a lista do ClickUp em que ela é feita e o prazo dela.
- Os itens com caixa (`- [ ]`) são o **checklist** da subtarefa. Cole na descrição da subtarefa ou num checklist nativo. Se o ClickUp não virar as caixas ao colar, digite `[] ` no começo da linha ou use o checklist nativo.
- A tarefa anda pelas listas na ordem do **Percurso** e usa os status de sempre dentro de cada lista. Lista que não aparece no percurso é pulada.
- **Data inicial** é o início planejado e **Prazo** é o due date. A estimativa em horas pode ir no campo de tempo estimado.
- As tarefas de **preparação** (PR) não são desenvolvimento: decisões do gestor, materiais e acessos. Elas têm prazo antes do bloco que precisa delas.

## Premissas do prazo

- Uma pessoa trabalhando com Claude Code no plano Max. Um dia útil é cerca de 7 horas. Os blocos começam em meio dia quando o anterior termina na metade.
- O ritmo usado é o que o projeto já mostrou: em 23/09/2026 saíram a ficha do lead com trava no banco, o CEP em todo endereço e a aba Equipe no mesmo dia.
- Feriados e pausas fora da conta: 12/10, 02/11 e 20/11/2026, recesso de 24/12/2026 a 01/01/2027 e carnaval em 08 e 09/02/2027. Se não houver recesso, as datas depois de dezembro adiantam uma semana.
- Decisão do gestor que não chegar até o prazo segue a recomendação da página. Isso fica registrado na tarefa.
- O prazo encurtado depende de os materiais de fora chegarem na data (PDFs, padrão da Mayara, código da Beatriz, acessos). Cada dia de atraso de um material empurra o bloco que depende dele.

| Parte | Na proposta de 25/09 | Neste plano (Claude Max) |
|---|---|---|
| Primeira entrega | 19,5 a 31 dias | 19 dias |
| Segunda parte | 17 a 26 dias | 14 dias |
| Agente SDR com a central | 60 a 90 dias | 28 dias |
| Simulador e nota fiscal | 32 a 54 dias | 18 dias |
| Total | 128 a 201 dias | 79 dias |

## Marcos

| Marco | Data |
|---|---|
| Proposta apresentada ao gestor | seg 28/09/2026 |
| Primeira entrega no ar (funil novo, orçamento e agenda) | sex 23/10/2026 |
| Funil e agenda completos, prontos para o piloto | qua 11/11/2026 |
| Piloto com um buffet real | sex 13/11/2026 a sex 27/11/2026 |
| Relatório do piloto e ajustes publicados | seg 30/11/2026 |
| SDR fase A (briefing) com a central de conversas, no piloto | seg 14/12/2026 |
| SDR completo (cardápio e agendamento pela IA) | seg 04/01/2027 |
| Simulador de cardápio no ar | seg 18/01/2027 |
| Nota fiscal completa | qui 28/01/2027 |

A ordem entre o SDR e o simulador pode ser trocada: se a Beatriz e a Mayara entregarem antes e a IA puder esperar, o G1 vem logo depois do piloto e o SDR anda duas semanas.

## Cronograma

| Código | Tarefa | Dias | Início | Prazo | Depende de |
|---|---|---|---|---|---|
| | **Primeira entrega: funil novo, orçamento e agenda** | **19** | **seg 28/09** | **sex 23/10** | |
| P0 | Guardar o trabalho pendente no repositório | 0,5 | seg 28/09 | seg 28/09 | nenhum |
| F1 | Etapas na ordem nova | 1 | seg 28/09 | ter 29/09 | nenhum |
| P1 | Permissão de papéis | 0,5 | ter 29/09 | ter 29/09 | nenhum |
| D2 | Distribuição do responsável | 1 | qua 30/09 | qua 30/09 | P1 |
| D1 | Disponibilidade da data | 1,5 | qui 01/10 | sex 02/10 | P1, D2 |
| D3 | Configuração por buffet | 1,5 | sex 02/10 | seg 05/10 | F1, P1, D2 |
| F2 | Orçamento com versões | 3 | ter 06/10 | qui 08/10 | P1 |
| F1b | Negócios que já estão no funil | 0,5 | sex 09/10 | sex 09/10 | F1, F2, D3 |
| F3 | Agenda comercial | 3,5 | sex 09/10 | qui 15/10 | F1 |
| F4 | Travas no banco | 2,5 | sex 16/10 | ter 20/10 | F1, F1b, F2, F3, D1, D2, P1 |
| F5 | Tempo parado e follow up | 2,5 | ter 20/10 | qui 22/10 | F3, D3, F2 |
| R1 | Teste integrado e publicação da primeira entrega | 1 | sex 23/10 | sex 23/10 | F1, F1b, D1, D2, D3, F2, F3, F4, P1, F5 |
| | **Segunda parte: degustação, Fechado, cardápios, números e piloto** | **14** | **seg 26/10** | **seg 30/11** | |
| F6 | Degustação ligada ao negócio | 3,5 | seg 26/10 | qui 29/10 | F2, F3, F4, F5, D3 |
| F7 | Fechado completo | 4,5 | qui 29/10 | qui 05/11 | F2, F3, F4, F5, D1, D3, F1b |
| F8 | Biblioteca de cardápios | 2,5 | sex 06/11 | ter 10/11 | F2, P1, D3, F5 |
| F9 | Indicadores do funil | 1,5 | ter 10/11 | qua 11/11 | F1, F1b, F2, F3, F5, F6 |
| F10 | Piloto e ajustes | 2 | qui 12/11 | seg 30/11 | F4, F5, F6, F7, F8, F9, D1, D2, D3 |
| | **Agente SDR de WhatsApp** | **28** | **sex 13/11** | **seg 04/01** | |
| S1 | Fase A do SDR: isolamento, estados e briefing | 9,5 | sex 13/11 | sex 27/11 | F1, F4, D1, D3, F5, P1 |
| S2 | Central de conversas no Regra+ | 7 | seg 30/11 | qua 09/12 | S1, F3, F5, P1 |
| S5 | Consumo de IA por buffet e piloto da fase A | 3 | qua 09/12 | seg 14/12 | S1, S2, F9 |
| S3 | Fase B do SDR: cardápio pela IA | 4,5 | seg 14/12 | sex 18/12 | S1, S2, S5, F2, F8, F5 |
| S4 | Fases C e D do SDR: agendamento | 4 | seg 21/12 | seg 04/01 | S1, S3, F3, F6, D3 |
| | **Simulador de cardápio e nota fiscal** | **18** | **ter 05/01** | **qui 28/01** | |
| G1 | Simulador de cardápio | 10 | ter 05/01 | seg 18/01 | F2, F8, F7 |
| G2 | Nota fiscal, fase 1 | 3 | ter 19/01 | qui 21/01 | G1 |
| G3 | Nota fiscal, fase 2 | 5 | sex 22/01 | qui 28/01 | G2 |

O F10 tem 1 dia de preparação (qui 12/11), a janela de 2 semanas de uso real (sex 13/11 a sex 27/11) em que o desenvolvimento segue no S1 e 1 dia de fechamento (sex 27/11).

## Semana a semana

| Semana | O que está sendo feito |
|---|---|
| 28/09 | P0 Guardar o trabalho pendente no repositório · F1 Etapas na ordem nova · P1 Permissão de papéis · D2 Distribuição do responsável · D1 Disponibilidade da data · D3 Configuração por buffet |
| 05/10 | D3 Configuração por buffet · F2 Orçamento com versões · F1b Negócios que já estão no funil · F3 Agenda comercial |
| 12/10 | F3 Agenda comercial · F4 Travas no banco |
| 19/10 | F4 Travas no banco · F5 Tempo parado e follow up · R1 Teste integrado e publicação da primeira entrega |
| 26/10 | F6 Degustação ligada ao negócio · F7 Fechado completo |
| 02/11 | F7 Fechado completo · F8 Biblioteca de cardápios |
| 09/11 | F8 Biblioteca de cardápios · F9 Indicadores do funil · F10 Piloto e ajustes · S1 Fase A do SDR: isolamento, estados e briefing · piloto em uso |
| 16/11 | S1 Fase A do SDR: isolamento, estados e briefing · piloto em uso |
| 23/11 | F10 Piloto e ajustes · S1 Fase A do SDR: isolamento, estados e briefing · piloto em uso |
| 30/11 | F10 Piloto e ajustes · S2 Central de conversas no Regra+ |
| 07/12 | S2 Central de conversas no Regra+ · S5 Consumo de IA por buffet e piloto da fase A |
| 14/12 | S5 Consumo de IA por buffet e piloto da fase A · S3 Fase B do SDR: cardápio pela IA |
| 21/12 | S4 Fases C e D do SDR: agendamento |
| 04/01 | S4 Fases C e D do SDR: agendamento · G1 Simulador de cardápio |
| 11/01 | G1 Simulador de cardápio |
| 18/01 | G1 Simulador de cardápio · G2 Nota fiscal, fase 1 · G3 Nota fiscal, fase 2 |
| 25/01 | G3 Nota fiscal, fase 2 |

## Preparação (não é desenvolvimento)

Estas tarefas vão para a lista Briefing & Planejamento. O prazo é o dia útil antes do primeiro bloco que precisa delas.

### PR1 · Responder as decisões que abrem a primeira entrega

- **Quem:** Gestor
- **Prazo:** seg 28/09/2026
- **Precisa estar pronto antes de:** F1 (seg 28/09), P1 (ter 29/09), D1 (qui 01/10), D3 (sex 02/10), F2 (ter 06/10), F4 (sex 16/10), F5 (ter 20/10)

- [ ] Decisões 1 (preço antes da degustação) e 7 (etapas iguais para todos) antes do F1 (seg 28/09)
- [ ] Decisão 10 (quem destrava e cancela um fechado) antes do P1 (ter 29/09) e do F4 (sex 16/10)
- [ ] Decisão 6 (prazos, validades e sinal) antes do D1 (qui 01/10), do D3 (sex 02/10) e do F2 (ter 06/10)
- [ ] Decisões 2 (quando fecha) e 4 (cadência de follow up) antes do F4 (sex 16/10) e do F5 (ter 20/10)
- [ ] Combinar a data limite: o que ficar sem resposta segue a recomendação da página e fica registrado

### PR2 · Responder as decisões da segunda parte e do SDR

- **Quem:** Gestor
- **Prazo:** sex 23/10/2026
- **Precisa estar pronto antes de:** F6 (seg 26/10), F8 (sex 06/11), S1 (sex 13/11), S3 (seg 14/12), G1 (ter 05/01), G2 (ter 19/01), G3 (sex 22/01)

- [ ] Decisões 3 (quem tem degustação individual e se é cobrada) e 8 (lead frio) antes do F6 (seg 26/10)
- [ ] Decisão 5 (valor a partir de antes dos 8 campos) antes do F8 (sex 06/11) e do S1 (sex 13/11)
- [ ] Decisão 11 (o que entra na primeira entrega) confirmada antes do F6 (seg 26/10) e dos projetos G1 (ter 05/01), G2 (ter 19/01) e G3 (sex 22/01)

### PR3 · Levantar os valores da coluna Status

- **Quem:** Gestor
- **Prazo:** qui 22/10/2026
- **Precisa estar pronto antes de:** R1 (sex 23/10), F10 (qui 12/11)

- [ ] Lista dos valores usados hoje no controle de orçamentos
- [ ] Cada valor ligado a uma etapa ou a um item de checklist (decisão 9)

### PR4 · Escolher o buffet piloto e colher os dados dele

- **Quem:** Dono
- **Prazo:** ter 29/09/2026
- **Precisa estar pronto antes de:** D1 (qui 01/10), D2 (qua 30/09), D3 (sex 02/10), F8 (sex 06/11), F10 (qui 12/11)

- [ ] Buffet com funil em uso e 1 a 3 pessoas no comercial
- [ ] Capacidade por dia ou por turno e as datas que já bloqueia
- [ ] Horário comercial do buffet e de cada vendedor
- [ ] Regra de distribuição e quem entra no rodízio
- [ ] Política de degustação: formatos, mínimo, taxa e acompanhantes
- [ ] Endereço, estacionamento e cidades atendidas

### PR5 · Juntar os PDFs dos cardápios do piloto

- **Quem:** Buffet piloto
- **Prazo:** seg 05/10/2026
- **Precisa estar pronto antes de:** F2 (ter 06/10), F8 (sex 06/11), S3 (seg 14/12)

- [ ] 2 ou 3 PDFs para o ensaio do F2 (ter 06/10)
- [ ] Planilha de uma linha por cardápio: nome, preço por pessoa, a partir de, convidados de e até, tipos de evento, tipo de serviço, cidades e vigência
- [ ] Conferir que o preço impresso no PDF bate com o da planilha

### PR6 · Trazer o contrato e os checklists de operação

- **Quem:** Gestor e buffet piloto
- **Prazo:** qua 28/10/2026
- **Precisa estar pronto antes de:** F7 (qui 29/10)

- [ ] Modelo de contrato do buffet com os dados que ele usa
- [ ] Ações de operação para corporativo e encomenda (produção, entrega, pedido de compra, nota fiscal)
- [ ] Confirmar se encomenda reserva data
- [ ] Regra do que fazer com dinheiro já recebido quando o evento é cancelado

### PR7 · Definir os canais e o cardápio da coletiva

- **Quem:** Buffet piloto
- **Prazo:** sex 23/10/2026
- **Precisa estar pronto antes de:** F6 (seg 26/10)

- [ ] Canais do convite: Instagram, e-mail ou lista de transmissão de quem aceitou
- [ ] Cardápio servido na coletiva
- [ ] Datas das próximas sessões com horários, mesas e vagas

### PR8 · Montar as contas de teste de cada papel

- **Quem:** Dono com o Claude
- **Prazo:** seg 28/09/2026
- **Precisa estar pronto antes de:** P1 (ter 29/09), R1 (sex 23/10)

- [ ] Dono, admin_equipe, editor e leitura no buffet de demonstração
- [ ] Um segundo buffet de teste para provar o isolamento
- [ ] Credenciais guardadas no arquivo de seed ou de exemplo, fora do chat

### PR9 · Receber o padrão de produtos da Mayara

- **Quem:** Mayara
- **Prazo:** seg 04/01/2027
- **Precisa estar pronto antes de:** G1 (ter 05/01)

- [ ] Planilha com categoria, peso da porção, per capita, custo por porção e região de cada produto
- [ ] Fotos dos produtos
- [ ] Regiões usadas (por UF ou por grupo de cidades)

### PR10 · Abrir o código do cardápio da Beatriz

- **Quem:** Beatriz
- **Prazo:** seg 04/01/2027
- **Precisa estar pronto antes de:** G1 (ter 05/01)

- [ ] Acesso ao repositório, ao app ou à planilha
- [ ] 3 cardápios reais com preço para a conferência
- [ ] 2 horas na agenda para a validação

### PR11 · Preparar a infraestrutura do SDR

- **Quem:** Dono
- **Prazo:** qui 12/11/2026
- **Precisa estar pronto antes de:** S1 (sex 13/11), S5 (qua 09/12)

- [ ] Evolution da VPS na versão 2.3.0 ou mais nova
- [ ] Acesso ao n8n para importar o workflow 03
- [ ] Dois chips de teste com histórico de uso
- [ ] Secrets SDR_TICKET_SECRET e N8N_SDR_WEBHOOK_URL no Supabase
- [ ] Projeto OpenAI só do agente com chave e limite mensal
- [ ] Teto mensal de IA por buffet

### PR12 · Decidir o plano do Supabase para arquivos

- **Quem:** Dono
- **Prazo:** qui 05/11/2026
- **Precisa estar pronto antes de:** F8 (sex 06/11), S2 (seg 30/11)

- [ ] Conferir no painel o uso de Storage (1 GB no Free, 50 MB por arquivo)
- [ ] Estimar PDFs de cardápio e mídia do WhatsApp
- [ ] Decidir se sobe para o Pro antes da central de conversas

### PR13 · Decidir a Infosimples e juntar notas reais

- **Quem:** Dono e buffet piloto
- **Prazo:** seg 18/01/2027
- **Precisa estar pronto antes de:** G2 (ter 19/01)

- [ ] 5 a 10 XML de NF-e de compra de fornecedores diferentes
- [ ] 3 cupons NFC-e com QR code
- [ ] Sim ou não para a Infosimples (R$ 0,20 por nota, mínimo de R$ 100 por mês)
- [ ] Token nos secrets do Supabase, se contratar

### PR14 · Contratar o provedor de notas recebidas

- **Quem:** Dono
- **Prazo:** qui 21/01/2027
- **Precisa estar pronto antes de:** G3 (sex 22/01)

- [ ] Preço do módulo de notas recebidas na Focus NFe e na NFE.io
- [ ] Quem paga, a Regra 3 ou cada buffet
- [ ] Certificado A1 do piloto com a senha, enviado pelo próprio buffet
- [ ] Chaves do provedor nos secrets

### PR15 · Marcar a apresentação e a janela do piloto

- **Quem:** Dono e gestor
- **Prazo:** qui 22/10/2026
- **Precisa estar pronto antes de:** R1 (sex 23/10), F10 (qui 12/11)

- [ ] 1 hora do gestor para a apresentação
- [ ] Janela de 2 semanas de uso real
- [ ] Check-ins em D+2, D+5 e D+9 e fechamento em D+14
- [ ] Equipe do piloto com 1 hora para o treino

## Primeira entrega: funil novo, orçamento e agenda

19 dias úteis, de seg 28/09/2026 a sex 23/10/2026.

### P0 · Guardar o trabalho pendente no repositório

- **Nome no ClickUp:** Funil · P0 Guardar o trabalho pendente no repositório
- **Prioridade:** Urgente · **Estimativa:** 0,5 dias (1,5 h)
- **Data inicial:** seg 28/09/2026 · **Prazo:** seg 28/09/2026
- **Percurso:** Validação interna → Finalizado
- **Depende de:** nenhum bloco

**Objetivo.** Começar o funil com o repositório limpo: a escala do evento está aplicada no banco mas os arquivos estão sem commit.

**Entrega.** Tudo o que está pendente em C:\dev\sistema-regra3 publicado ou descartado, com o deploy conferido na Vercel.

**Por que 0,5 dias.** Cerca de 1 hora de trabalho; fica meio dia para conferir o deploy com calma.

#### Subtarefas

##### P0.1 Publicar a escala do evento e limpar os arquivos de teste

Validação interna · 1,5 h · prazo seg 28/09

- [ ] Arquivos sem commit em C:\dev\sistema-regra3: LeadForm.tsx, crm-store.ts, use-crm.ts, EquipePage.tsx, FiltroDropdown.tsx e lead-form-ficha.test.tsx
- [ ] Arquivos novos: EscalaDoEvento.tsx, escala-do-evento.test.tsx, filtro-dropdown.test.tsx e a migração 20260923200000_equipe_do_evento.sql, que já está aplicada no banco
- [ ] Apagar __harness_escala.html e src/__harness_escala.tsx
- [ ] Commit com o autor 304929164+regratech@users.noreply.github.com e deploy conferido na Vercel

Arquivos: `src/components/crm/EscalaDoEvento.tsx`, `supabase/migrations/20260923200000_equipe_do_evento.sql`

#### Critérios de aceite

- [ ] git status limpo em C:\dev\sistema-regra3
- [ ] Deploy da Vercel verde com o autor regratech
- [ ] npm test passando

#### Riscos

- A chave fato_lead_id_empresa, que o D1 usa, nasce da migração que está sem commit: sem este passo o D1 cita algo que não existe no repositório.

---

### F1 · Etapas na ordem nova

- **Nome no ClickUp:** Funil · F1 Etapas na ordem nova
- **Prioridade:** Alta · **Estimativa:** 1 dia (6,5 h)
- **Data inicial:** seg 28/09/2026 · **Prazo:** ter 29/09/2026
- **Percurso:** Dados → Construção → Front-end → Teste técnico → Validação interna → Finalizado
- **Depende de:** nenhum bloco
- **Precisa de fora:**
  - Decisão 1 da página: preço antes da degustação como regra do método (é o que define a ordem nova)
  - Decisão 7 da página: etapas iguais para todos os buffets (é o que permite a tabela ser global, sem empresa_id)

**Objetivo.** Pôr as 7 colunas na ordem nova (Novo lead, Cardápio e orçamento, Qualificado, Degustação ou visita, Negociação, Fechado, Perdido) com os mesmos ids de hoje. A lista sai do código e passa a morar numa tabela do banco lida pela tela, pelo agente e pelo n8n.

**Entrega.** O quadro do funil mostra as colunas na ordem nova com os rótulos novos. A tabela public.dim_etapa_funil é a única fonte de rótulo, ordem, cor, fase, limites padrão e teto da IA. A trava da ficha (lead_exige_coleta) e o agente leem essa tabela; testes e seeds acompanham.

**Por que 1 dia.** O alvo de 0,5 dia não cobre tudo o que a lista toca: tabela com seed, troca do check por chave estrangeira, reescrita de lead_exige_coleta, três telas, a lista do agente com a entrega ao n8n, os dois seeds, os testes e duas publicações (migração e Edge Function). As subtarefas somam 6,5 horas, então fica em 1 dia. Nenhum dado é migrado porque os ids não mudam.

**Atenção ao construir**

- Perdido não usa o teto chama: criar um valor próprio no check (reabre), porque a IA sugere o motivo e reabre sozinha quando a última etapa era 1, 2 ou 3.
- Negociação: semear atenção em 72 h (3 dias), como o F5; o crítico fica em 240 h, como na página.
- A republicação do agente-whatsapp fica aqui; D1, D2 e F4 só republicam o que mudarem e o S1 não repete.

#### Subtarefas

##### F1.1 Criar a tabela de etapas no banco

Dados · 1 h · prazo seg 28/09

- [ ] Criar supabase/migrations/AAAAMMDDhhmmss_etapas_do_funil.sql com set local lock_timeout = '5s' antes da primeira DDL, como na migração da ficha
- [ ] Criar public.dim_etapa_funil global (sem empresa_id): id text primary key, rotulo, ordem smallint unique, cor, fase (entrada, venda, ganho ou perda), opcional boolean e teto_ia (conduz, logistica, calada ou chama)
- [ ] Criar as colunas de limite em horas: atencao_social_h, critico_social_h, atencao_corporativo_h, critico_corporativo_h, atencao_encomenda_h e critico_encomenda_h (nulo quer dizer sem limite)
- [ ] Semear as 7 linhas na ordem nova: novo (Novo lead), proposta (Cardápio e orçamento), qualificado (Qualificado), visita (Degustação ou visita, opcional), negociacao, fechado e perdido
- [ ] Fases: novo é entrada; proposta, qualificado, visita e negociacao são venda; fechado é ganho; perdido é perda
- [ ] Limites sociais da página em horas (atenção e crítico): novo 24 e 72, proposta 48 e 168, qualificado 48 e 120, visita 24 e 48, negociacao 120 e 240, fechado 24 e 72, perdido sem limite; corporativo e encomenda começam com a metade
- [ ] Teto da IA: novo, proposta e qualificado conduz; visita logistica; negociacao calada; fechado e perdido chama
- [ ] Cores seguindo a ordem nova: bg-slate-400, bg-sky-500, bg-indigo-500, bg-amber-500, bg-orange-500, bg-emerald-500 e bg-rose-500
- [ ] RLS ligado com a política leitura_global para authenticated (mesmo padrão de dim_tempo) e revoke de insert, update e delete para anon e authenticated

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_etapas_do_funil.sql (novo)`, `supabase/schema.sql (referência do padrão leitura_global)`

##### F1.2 Ligar a trava da ficha à tabela de etapas

Dados · 1 h · prazo seg 28/09

- [ ] Trocar o check fato_lead_etapa_funil_check por chave estrangeira de fato_lead.etapa_funil para dim_etapa_funil(id)
- [ ] Pôr chave estrangeira em fato_lead_etapa.etapa_de e etapa_para (as 142 passagens já usam os mesmos ids)
- [ ] Reescrever public.lead_exige_coleta() lendo a fase: no INSERT cobra quando a fase é venda; no UPDATE cobra quando sai de entrada ou perda para venda ou ganho, igual à regra de hoje
- [ ] A mensagem de erro usa o rótulo da tabela (Novo lead) em vez do texto fixo
- [ ] Manter o revoke de execute de public, anon e authenticated e recriar o gatilho trg_lead_exige_coleta before insert or update of etapa_funil
- [ ] Criar ROLLBACK-AAAAMMDDhhmmss_etapas_do_funil.sql que devolve o check e a função da migração 20260923140000
- [ ] Ensaiar em transação com rollback: novo para proposta sem ficha falha; novo para perdido passa; insert em fechado passa; insert em qualificado sem ficha falha

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_etapas_do_funil.sql (novo)`, `supabase/migrations/ROLLBACK-AAAAMMDDhhmmss_etapas_do_funil.sql (novo)`, `supabase/migrations/20260923140000_ficha_do_lead_reforco.sql (referência da função atual)`

##### F1.3 Ler as etapas do banco no app

Construção · 0,5 h · prazo seg 28/09

- [ ] Criar a interface EtapaDoFunil em src/lib/crm.ts com os campos da tabela
- [ ] Reordenar ETAPAS_FUNIL (src/lib/crm.ts:415-423) na ordem nova com os rótulos novos; ela fica só como reserva enquanto a consulta carrega
- [ ] Criar listarEtapas() em src/lib/crm-store.ts lendo dim_etapa_funil ordenada por ordem
- [ ] Criar useEtapas() em src/hooks/use-crm.ts com queryKey ['crm', 'etapas'] e staleTime Infinity; a tabela é global, então espera só o login e não o empresaId

Arquivos: `src/lib/crm.ts`, `src/lib/crm-store.ts`, `src/hooks/use-crm.ts`

##### F1.4 Mostrar o quadro e os diálogos na ordem nova

Front-end · 1 h · prazo ter 29/09

- [ ] FunilPage.tsx: montar porEtapa e as colunas a partir de useEtapas() (linhas 113 e 325)
- [ ] LeadForm.tsx: seletor de etapa (linhas 588 a 594) com as opções da tabela na ordem nova
- [ ] ClienteDetalhePage.tsx: rótulos da aba Negócios e da TrilhaDeEtapas (linhas 299 e 355) lidos da tabela
- [ ] Conferir que o diálogo de perda e o convite de operação seguem funcionando pelos ids fechado e perdido
- [ ] Conferir no celular (375 px) as 7 colunas com rolagem lateral só dentro do quadro

Arquivos: `src/pages/crm/FunilPage.tsx`, `src/components/crm/LeadForm.tsx`, `src/pages/crm/ClienteDetalhePage.tsx`

##### F1.5 Trocar a lista fixa do agente

Construção · 1 h · prazo ter 29/09

- [ ] Tirar a constante ETAPAS_FUNIL de supabase/functions/agente-whatsapp/index.ts:79 e ler dim_etapa_funil uma vez por chamada
- [ ] Registrar no comentário das exceções do escopoEmpresa (linhas 138 a 144) que dim_etapa_funil é global e não tem dado de buffet
- [ ] Montar o enum de listar_leads e mover_lead (linhas 272 e 310) com os ids lidos
- [ ] resumo_funil (linha 492) devolve as etapas na ordem da tabela, com o rótulo
- [ ] mover_lead (linhas 599 e 600) responde com os rótulos novos quando a etapa é inválida
- [ ] A resposta da função ao n8n passa a trazer etapa, rótulo e teto_ia do negócio da conversa, para o n8n nunca precisar de nó Postgres
- [ ] Conferir em integracao/n8n/01-agente-whatsapp-entrada.json que o campo novo não quebra o fluxo

Arquivos: `supabase/functions/agente-whatsapp/index.ts`, `integracao/n8n/01-agente-whatsapp-entrada.json`

##### F1.6 Atualizar os testes da ficha e das etapas

Teste técnico · 1 h · prazo ter 29/09

- [ ] src/test/ficha-do-lead.test.ts: lista depois na ordem nova (proposta, qualificado, visita, negociacao, fechado) e caso novo para proposta exigindo a ficha
- [ ] Criar src/test/etapas-do-funil.test.ts que lê o seed da migração e compara ids, rótulos, ordem e cores com ETAPAS_FUNIL
- [ ] No mesmo teste: a migração troca o check por chave estrangeira, lead_exige_coleta lê a fase e o arquivo não tem travessão
- [ ] Conferir que index.ts do agente não tem mais lista fixa de etapas
- [ ] Rodar npm test inteiro e npm run build sem erro

Arquivos: `src/test/ficha-do-lead.test.ts`, `src/test/etapas-do-funil.test.ts (novo)`, `src/test/lead-form-ficha.test.tsx`

##### F1.7 Ajustar os seeds de demonstração

Dados · 0,5 h · prazo ter 29/09

- [ ] supabase/seeds/crm_demo.sql: rever os negócios do funil (linhas 157 a 162) e as interações (linhas 184 a 201) para contar a história na ordem nova, com cardápio enviado antes da visita
- [ ] supabase/seeds/crm_demo_marina.sql: mesma revisão no bloco do funil (linha 144 em diante)
- [ ] Tirar a ideia de proposta v3 depois da visita dos negócios que ainda estão abertos
- [ ] Não rodar os seeds de novo no banco: os negócios que já existem ficam para o F1b

Arquivos: `supabase/seeds/crm_demo.sql`, `supabase/seeds/crm_demo_marina.sql`

##### F1.8 Publicar e conferir o quadro com o dono

Validação interna · 0,5 h · prazo ter 29/09

- [ ] Aplicar a migração pelo MCP supabase e conferir com select em dim_etapa_funil e em pg_constraint
- [ ] Publicar a agente-whatsapp pelo MCP e conferir que agente_ativo e atendimento_ativo seguem desligados
- [ ] Atualizar modulos/02-crm-comercial.md:23 com a ordem nova e a regra de etapas iguais para todos
- [ ] Commit com autor 304929164+regratech@users.noreply.github.com e deploy da Vercel pronto
- [ ] Abrir o funil com o dono nas contas de teste e conferir ordem, rótulos e cores

Arquivos: `modulos/02-crm-comercial.md`

#### Critérios de aceite

- [ ] O quadro mostra Novo lead, Cardápio e orçamento, Qualificado, Degustação ou visita, Negociação, Fechado e Perdido nessa ordem
- [ ] select id, ordem from public.dim_etapa_funil devolve os 7 ids de hoje e nenhum negócio mudou de etapa
- [ ] fato_lead_etapa_funil_check não existe mais e um update com etapa inexistente falha pela chave estrangeira
- [ ] Sair de Novo lead para Cardápio e orçamento sem os 8 campos continua falhando no banco com a mensagem da ficha
- [ ] O agente não tem lista de etapas no código e resumo_funil sai na ordem nova com os rótulos novos
- [ ] npm test e npm run build passam

#### Riscos

- LeadForm.tsx, crm-store.ts e use-crm.ts têm mudanças não commitadas da escala do evento (git status de 27/09/2026): publicar ou guardar essa entrega antes, senão o commit mistura as duas
- A agente-whatsapp publicada é a v15 de 17/08/2026 e o repositório tem mudanças posteriores: publicar agora leva tudo junto, o que só é seguro porque o agente segue desligado
- Qualificado muda de sentido (escolheu e aceitou o valor): o time precisa saber antes de arrastar cartões
- As 142 passagens foram gravadas na ordem velha: sem a data de corte do F1b a conversão por etapa sai distorcida

---

### P1 · Permissão de papéis

- **Nome no ClickUp:** Funil · P1 Permissão de papéis
- **Prioridade:** Urgente · **Estimativa:** 0,5 dias (3,5 h)
- **Data inicial:** ter 29/09/2026 · **Prazo:** ter 29/09/2026
- **Percurso:** Dados → Teste técnico → Validação interna → Finalizado
- **Depende de:** nenhum bloco
- **Precisa de fora:**
  - Decisão 10 da página: quem pode destravar um cartão e cancelar um fechado (recomendação: dono e admin da equipe, que é exatamente o que e_gestor_crm devolve)

**Objetivo.** Fechar a falha em que um membro do buffet consegue se promover a dono pela API, antes de qualquer trava que dependa do papel. Deixar escrito no banco quem conta como gestor.

**Entrega.** public.usuario e public.empresa só aceitam leitura de quem está logado; toda escrita passa pelas funções security definer que já existem. A função nova private.e_gestor_crm() (dono ou admin_equipe) fica pronta para as políticas do D2, do D1 e do D3.

**Por que 0,5 dias.** Mantém o alvo. A correção é uma migração curta: trocar duas políticas, revogar grants e criar uma função. O tempo vai em provar antes e depois com um membro de teste e em conferir que minha_empresa, o espelho de membros e o provisionamento seguem funcionando. São 3,5 horas.

**Atenção ao construir**

- A troca da tenant_isolation de fato_orcamento e orcamento_item pelas quatro políticas do CRM fica aqui; o F2 e o G1 não repetem.
- private.e_gestor_crm() nasce aqui; F4 e F8 só usam.
- Faltam na lista de tabelas ainda em tenant_isolation: contrato_parcela, dim_receita, dim_insumo, receita_insumo, dim_per_capita e fato_evento_cardapio (pg_policy de 27/09/2026). Incluir fato_contrato, que o F7 vai usar.

#### Subtarefas

##### P1.1 Reproduzir a autopromoção antes da correção

Teste técnico · 1 h · prazo ter 29/09

- [ ] Registrar o estado conferido em 27/09/2026: política tenant_isolation FOR ALL em usuario e empresa; anon e authenticated com INSERT, UPDATE, DELETE e TRUNCATE nas duas
- [ ] Em transação com rollback, como um membro editor das contas de teste (set local role authenticated e request.jwt.claims): update public.usuario set perfil = 'dono' where auth_user_id = auth.uid() e anotar que passa
- [ ] No mesmo ensaio: update public.empresa set dono_user_id = auth.uid() e anotar que passa
- [ ] Listar quem escreve nas duas tabelas: minha_empresa(), provisionar_empresa(), calendario.espelhar_membro_no_crm(), handle_new_user e a função seed-teste; todas são security definer ou service_role
- [ ] Listar as tabelas que ainda usam tenant_isolation FOR ALL sem pode_editar_crm: fato_orcamento, orcamento_item, fato_contrato, fato_evento, fato_atendimento_ia, dim_espaco e unidade

Arquivos: `supabase/schema.sql (política tenant_isolation original)`, `supabase/migrations/20260803120000_crm_fundacao_empresa.sql`, `supabase/migrations/20260818150000_equipe_unica_crm.sql`

##### P1.2 Fechar a escrita em usuario e empresa

Dados · 1 h · prazo ter 29/09

- [ ] Criar supabase/migrations/AAAAMMDDhhmmss_papeis_sem_autopromocao.sql
- [ ] drop policy tenant_isolation nas duas tabelas e create policy usuario_leitura e empresa_leitura só FOR SELECT com private.current_empresa_id()
- [ ] Manter usuario_admin_leitura (private.e_admin()) como está
- [ ] revoke insert, update, delete, truncate, references e trigger on public.usuario e public.empresa from anon e authenticated; revoke select from anon
- [ ] Criar private.e_gestor_crm(): perfil dono ou gerente em public.usuario para auth.uid(); execute só para authenticated
- [ ] Trocar tenant_isolation de fato_orcamento e orcamento_item pelas quatro políticas do CRM (crm_leitura, crm_escrita, crm_admin_leitura e crm_admin_escrita), porque o F2 e o F1b escrevem nelas
- [ ] Criar ROLLBACK-AAAAMMDDhhmmss_papeis_sem_autopromocao.sql que recria as políticas e os grants de antes

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_papeis_sem_autopromocao.sql (novo)`, `supabase/migrations/ROLLBACK-AAAAMMDDhhmmss_papeis_sem_autopromocao.sql (novo)`

##### P1.3 Provar que a correção não quebrou os caminhos

Teste técnico · 1 h · prazo ter 29/09

- [ ] Repetir o ensaio da primeira subtarefa: os dois updates falham ou atualizam zero linhas
- [ ] minha_empresa() como dono, editor, leitura e admin_equipe devolve a empresa e acerta o perfil (gerente, comercial ou operacional)
- [ ] Inserir e remover um membro de teste em calendario.members e ver o espelho em public.usuario
- [ ] O admin da Regra 3 continua vendo todos os buffets no BuffetPicker
- [ ] Criar src/test/papeis-banco.test.ts lendo a migração: nenhum FOR ALL em usuario e empresa, revokes presentes, e_gestor_crm sem execute para anon e sem travessão
- [ ] Rodar get_advisors de segurança pelo MCP e comparar com antes

Arquivos: `src/test/papeis-banco.test.ts (novo)`, `src/components/crm/BuffetPicker.tsx`

##### P1.4 Publicar e registrar quem é gestor

Validação interna · 0,5 h · prazo ter 29/09

- [ ] Aplicar pelo MCP supabase e conferir em pg_policies e em information_schema.role_table_grants
- [ ] Abrir o CRM com uma conta de cada papel e ver Funil, Clientes e Equipe abrindo
- [ ] Escrever no topo da migração e em docs/GRUPOS-DE-ACESSO.md que gestor é dono (perfil dono) ou admin_equipe (perfil gerente)
- [ ] Commit com o autor do regratech

Arquivos: `docs/GRUPOS-DE-ACESSO.md`

#### Critérios de aceite

- [ ] Um membro editor não consegue mudar o próprio perfil nem o dono_user_id da empresa, nem pela API nem como authenticated no SQL
- [ ] pg_policies não mostra nenhuma política FOR ALL em public.usuario e public.empresa
- [ ] Dono, admin_equipe, editor e leitura abrem o CRM como antes
- [ ] private.e_gestor_crm() devolve verdadeiro só para dono e admin_equipe
- [ ] npm test passa com o teste novo

#### Riscos

- Uma tela ou Edge Function que escreva em usuario ou empresa com o cliente logado quebraria; a busca de 27/09/2026 não achou nenhuma. A terceira subtarefa confere
- minha_empresa() regrava o perfil a cada abertura do CRM a partir de calendario.members: a fonte do papel continua sendo o calendário
- fato_contrato, fato_evento, fato_atendimento_ia, dim_espaco e unidade seguem deixando o papel leitura escrever; ficam anotadas para o F7 e o S
- TRUNCATE não passa por RLS; o PostgREST não o expõe, mas o revoke fecha de vez

---

### D2 · Distribuição do responsável

- **Nome no ClickUp:** Funil · D2 Distribuição do responsável
- **Prioridade:** Alta · **Estimativa:** 1 dia (7,5 h)
- **Data inicial:** qua 30/09/2026 · **Prazo:** qua 30/09/2026
- **Percurso:** Dados → Construção → Front-end → Teste técnico → Validação interna → Finalizado
- **Depende de:** P1 Permissão de papéis
- **Precisa de fora:**
  - Dono do buffet piloto escolhe a regra e, no rodízio, quem entra na roda

**Objetivo.** Todo negócio nasce com responsável, venha de onde vier (diálogo, Operações ou agente). Cada buffet escolhe a regra: quem criou, uma pessoa fixa ou rodízio; o padrão é quem criou ou o dono.

**Entrega.** Gatilho no banco que preenche fato_lead.responsavel_usuario_id no INSERT quando vem vazio, a tabela public.crm_distribuicao com a regra de cada buffet e a tela Configurações do CRM (/crm/configuracoes) com a seção Distribuição, que o D1 e o D3 completam.

**Por que 1 dia.** Ajustado na revisão. Entram o canal de entrada separado do como conheceu (1 h), o aviso de negócio aberto do mesmo telefone (1 h) e a cópia da ficha de um negócio anterior (1,5 h). O bloco passa de 4 h para 7,5 h.

**Atenção ao construir**

- O canal de entrada e o como conheceu viram dois campos: hoje só existe dim_cliente.origem, rotulado Como conheceu em LeadForm.tsx e ClienteForm.tsx.

#### Subtarefas

##### D2.1 Criar a regra de distribuição no banco

Dados · 1,5 h · prazo qua 30/09

- [ ] Criar supabase/migrations/AAAAMMDDhhmmss_distribuicao_do_responsavel.sql
- [ ] Criar public.crm_distribuicao: empresa_id primary key, modo (quem_criou, fixo ou rodizio, padrão quem_criou), responsavel_fixo_id e rodizio_ultimo_id para public.usuario(id), rodizio_ids uuid[] e atualizado_em com public.crm_touch()
- [ ] RLS: crm_leitura por empresa; escrita só com private.e_gestor_crm(); crm_admin_leitura e crm_admin_escrita com private.e_admin()
- [ ] Criar public.lead_distribui_responsavel() security definer que respeita o responsável quando ele vem preenchido
- [ ] Modo quem_criou: o usuario da mesma empresa com auth_user_id = auth.uid(); sem ninguém (service_role do agente ou admin da Regra 3) cai no dono por empresa.dono_user_id
- [ ] Modo fixo: responsavel_fixo_id se ainda tiver login na empresa; senão o dono
- [ ] Modo rodizio: select for update na linha de crm_distribuicao, próximo de rodizio_ids depois de rodizio_ultimo_id pulando quem perdeu o login e grava o novo rodizio_ultimo_id
- [ ] Gatilho trg_lead_distribui before insert em fato_lead; pela ordem alfabética ele roda antes de trg_lead_exige_coleta, que é o que o F4 vai precisar
- [ ] Revoke execute da função de public, anon e authenticated

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_distribuicao_do_responsavel.sql (novo)`

##### D2.2 Passar o responsável nos caminhos que já sabem quem é

Construção · 0,5 h · prazo qua 30/09

- [ ] criarOperacao em src/lib/operacoes-store.ts (linhas 275 a 287) grava no negócio o responsavel_usuario_id da operação
- [ ] criar_lead do agente (index.ts, perto da linha 577) grava como responsável o usuario do gestor que pediu, achado por whatsapp_vinculo.user_id
- [ ] registrar_lead (linhas 660 a 718) segue sem responsável e o gatilho resolve
- [ ] lerDistribuicao() e salvarDistribuicao() em src/lib/crm-store.ts e o hook em src/hooks/use-crm.ts esperando o empresaAlvo do escopo

Arquivos: `src/lib/operacoes-store.ts`, `supabase/functions/agente-whatsapp/index.ts`, `src/lib/crm-store.ts`, `src/hooks/use-crm.ts`

##### D2.3 Abrir a tela Configurações do CRM com a distribuição

Front-end · 1 h · prazo qua 30/09

- [ ] Criar src/pages/crm/ConfiguracoesCrmPage.tsx e a rota configuracoes dentro de /crm em src/App.tsx
- [ ] Item Configurações no submenu do CRM em src/components/Sidebar.tsx, visível só para gestor (dono ou admin_equipe) e para o admin da Regra 3
- [ ] Título “Configurações do CRM” em src/lib/page-title.ts, sem repetir título no corpo
- [ ] Seção Distribuição: modo em FiltroDropdown, pessoa fixa pela lista de listarUsuarios, rodízio com caixas de marcar e explicação num InfoDica
- [ ] LeadForm.tsx (linha 624): no negócio novo, o seletor de responsável vazio mostra “Pela regra do buffet”
- [ ] No celular, campos dois por linha

Arquivos: `src/pages/crm/ConfiguracoesCrmPage.tsx (novo)`, `src/App.tsx`, `src/components/Sidebar.tsx`, `src/lib/page-title.ts`, `src/components/crm/LeadForm.tsx`

##### D2.4 Separar o canal de entrada do como conheceu

Dados · 1 h · prazo qua 30/09 · incluída na revisão

- [ ] Coluna fato_lead.canal_entrada com check (whatsapp, instagram, site, telefone, email, presencial, outro), por negócio
- [ ] Lista CANAIS_ENTRADA em src/lib/crm.ts com rótulos pelas regras de escrita
- [ ] Campo Canal de entrada na aba Negócio de LeadForm.tsx com Selecao; dim_cliente.origem continua sendo Como conheceu
- [ ] O agente (registrar_lead e depois atualizar_ficha do S1) grava whatsapp
- [ ] Registrar no F9 que conversaoPorOrigem usa canal_entrada e que como conheceu vira um corte à parte
- [ ] Por quê: A página, seção Planilhas, promete que origem do contato e como conheceu viram dois campos. Hoje só existe dim_cliente.origem, rotulado Como conheceu em LeadForm.tsx:532 e 748 e em ClienteForm.tsx:406.

##### D2.5 Avisar negócio aberto do mesmo telefone

Front-end · 1 h · prazo qua 30/09 · incluída na revisão

- [ ] No cliente novo do LeadForm.tsx, chamar buscarDuplicado (src/lib/crm-store.ts:93) ao sair do campo WhatsApp
- [ ] Achou cliente com negócio fora de fechado e perdido: aviso com o botão Abrir este negócio
- [ ] Achou cliente sem negócio aberto: oferecer usar o cadastro existente em vez de criar outro
- [ ] Aviso sem bloquear, no padrão de ClienteForm.tsx:140
- [ ] Caso novo em src/test/lead-form-ficha.test.tsx
- [ ] Por quê: Etapa 1: antes de criar, o sistema procura pelo telefone um negócio aberto do mesmo buffet. Hoje só o ClienteForm avisa e o S1 cobre apenas a IA.

##### D2.6 Copiar a ficha de um negócio anterior

Construção · 1,5 h · prazo qua 30/09 · incluída na revisão

- [ ] RPC public.copiar_negocio(_lead_origem uuid), security invoker, criando fato_lead em novo com cliente, tipo de evento, convidados, local e titulo
- [ ] Copiar lead_ficha sem data, sem cmv, custo_staff, custo_louca_frete e custo_outro, sem coordenação e sem proposta_prazo
- [ ] Responsável pela regra de crm_distribuicao
- [ ] Botão Novo negócio a partir deste na aba Negócios de ClienteDetalhePage.tsx
- [ ] Teste que confere o que é copiado e o que fica de fora
- [ ] Por quê: Outros caminhos, Já conhece a casa: a recompra de corporativo abre negócio novo copiando a ficha anterior. Nenhum bloco faz.

##### D2.7 Ensaiar os três modos

Teste técnico · 0,5 h · prazo qua 30/09

- [ ] Ensaio SQL com rollback: quem criou grava a própria pessoa; service_role grava o dono; fixo grava a pessoa escolhida; rodízio com A e B dá A, B e A; responsável manual não é trocado
- [ ] Criar src/test/distribuicao.test.ts lendo a migração: gatilho before insert com o nome trg_lead_distribui, revoke da função, políticas com e_gestor_crm e sem travessão

Arquivos: `src/test/distribuicao.test.ts (novo)`

##### D2.8 Publicar e escolher a regra com o dono

Validação interna · 0,5 h · prazo qua 30/09

- [ ] Aplicar pelo MCP supabase e publicar a agente-whatsapp
- [ ] Criar um negócio pelo diálogo, um por Operações e um pelo SQL como service_role e ver o responsável nos três
- [ ] Dono escolhe a regra do buffet piloto na tela nova
- [ ] Commit com o autor do regratech

#### Critérios de aceite

- [ ] Todo INSERT em fato_lead sem responsável sai com responsavel_usuario_id preenchido, inclusive pelo agente
- [ ] Com rodízio de duas pessoas, três negócios seguidos caem em A, B e A
- [ ] Editor e leitura não conseguem mudar a regra; o gestor consegue
- [ ] A tela abre em /crm/configuracoes com o título no cabeçalho e some do menu para quem não é gestor

#### Riscos

- Os 37 negócios de hoje já têm responsável: o efeito só aparece em negócio novo
- Duas abas criando negócio ao mesmo tempo no rodízio: o select for update serializa, mas o ensaio precisa provar
- Quem sai da equipe continua em rodizio_ids: o gatilho pula, mas a tela precisa mostrar que a pessoa saiu
- O admin da Regra 3 criando negócio para um buffet não é usuario daquela empresa e cai no dono; confirmar com o dono se é o esperado

---

### D1 · Disponibilidade da data

- **Nome no ClickUp:** Funil · D1 Disponibilidade da data
- **Prioridade:** Alta · **Estimativa:** 1,5 dias (10,5 h)
- **Data inicial:** qui 01/10/2026 · **Prazo:** sex 02/10/2026
- **Percurso:** Criação de fluxo → Dados → Construção → Front-end → Teste técnico → Validação interna → Finalizado
- **Depende de:** P1 Permissão de papéis · D2 Distribuição do responsável
- **Precisa de fora:**
  - Capacidade real do buffet piloto (quantos eventos por dia ou por turno) e as datas que ele já bloqueia
  - Decisão 6 da página: prazo do sinal, que vira o vencimento padrão da pré-reserva manual (recomendação: 5 dias)

**Objetivo.** Parar de responder livre para qualquer data. O banco passa a dizer livre, a confirmar ou reservada lendo fechados, pré-reservas, operações e datas bloqueadas de cada buffet e o aviso aparece na ficha assim que a data é gravada.

**Entrega.** Tabelas de capacidade, datas bloqueadas e pré-reserva por buffet; uma função de disponibilidade no banco usada pela ficha, pelo quadro e pelo agente; a situação da data gravada no negócio para a trava do F4; a seção Agenda do buffet na tela Configurações do CRM.

**Por que 1,5 dias.** Mantém o alvo. São três tabelas pequenas e uma função, mas a função cruza os dois schemas (public.fato_lead e calendario.operacoes pelo dono da empresa) e pede ensaio com oito cenários. Somando a troca no agente, o aviso na ficha e a seção de configuração, dá 10,5 horas.

**Atenção ao construir**

- O gatilho precisa se chamar trg_lead_confere_data para rodar antes de trg_lead_distribui e trg_lead_exige_trava (os gatilhos rodam em ordem alfabética).
- Pré-reserva: a tabela crm_pre_reserva nasce aqui e o F7 só acrescenta status e sinal_parcela_id. Regra única: fechado com pré-reserva vigente ocupa a data (reservada) e conta uma vez só por lead_id.

#### Subtarefas

##### D1.1 Fechar a regra dos três níveis da data

Criação de fluxo · 0,5 h · prazo qui 01/10

- [ ] Reservada: data bloqueada no dia ou no turno, ou ocupação igual ou maior que a capacidade
- [ ] A confirmar: ocupação abaixo da capacidade, outro negócio em Negociação na mesma data, ou buffet que conta por turno sem o horário informado
- [ ] Livre: nenhum dos casos acima
- [ ] Ocupação conta negócio fechado com a data, operação de calendario.operacoes do dono da empresa sem repetir o negócio e pré-reserva vigente
- [ ] Turno pela hora de início da ficha: manhã antes das 12h, tarde das 12h às 17h59, noite a partir das 18h; operação sem negócio ocupa o dia inteiro
- [ ] Sem capacidade cadastrada vale 1 evento por dia
- [ ] Validar com o dono o texto das três respostas antes de codar

##### D1.2 Criar capacidade, datas bloqueadas e pré-reserva

Dados · 2 h · prazo qui 01/10

- [ ] Criar supabase/migrations/AAAAMMDDhhmmss_disponibilidade_da_data.sql
- [ ] public.crm_capacidade: empresa_id primary key, modo (dia ou turno), eventos_por_dia e eventos_por_turno maiores que zero com padrão 1
- [ ] public.crm_data_bloqueada: empresa_id, data, turno (nulo é o dia inteiro), motivo e criado_por; único por empresa, data e turno
- [ ] public.crm_pre_reserva: empresa_id, lead_id, data, turno, vence_em, criado_por e cancelada_em; chave (lead_id, empresa_id) para fato_lead(id, empresa_id) usando a unique fato_lead_id_empresa que já existe
- [ ] Índice único de uma pré-reserva ativa por negócio (where cancelada_em is null)
- [ ] RLS nas três: leitura por empresa, escrita só com private.e_gestor_crm() e as políticas do admin
- [ ] Colunas novas em fato_lead: data_situacao (livre, a_confirmar ou reservada), data_conferida_em, data_liberada_por (para public.usuario) e data_liberada_em

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_disponibilidade_da_data.sql (novo)`

##### D1.3 Criar a função de disponibilidade

Dados · 2 h · prazo qui 01/10

- [ ] private.disponibilidade(_empresa, _data, _turno, _ignorar_lead) stable security definer devolvendo situacao, ocupados, capacidade e motivo
- [ ] Ler calendario.operacoes por user_id = empresa.dono_user_id e event_date, sem contar de novo o lead_id que já veio de fato_lead
- [ ] public.disponibilidade_da_data(_data, _hora, _lead_id) para authenticated, com a empresa de private.current_empresa_id() ou a do negócio quando private.e_admin()
- [ ] public.disponibilidade_para_agente(_empresa, _data, _hora) com execute só para service_role
- [ ] Gatilho public.lead_confere_data() before insert or update of data_desejada em fato_lead: grava data_situacao e data_conferida_em, ignora o próprio negócio e limpa data_liberada_por e data_liberada_em quando a data muda
- [ ] Na mesma função: data_liberada_por só aceita o responsável do negócio ou um gestor
- [ ] Gatilho em lead_ficha after update of hora_inicio refaz a conferência do negócio
- [ ] Revoke de public e anon em todas; private.disponibilidade também de authenticated
- [ ] Criar ROLLBACK-AAAAMMDDhhmmss_disponibilidade_da_data.sql com drop das funções, dos gatilhos, das colunas e das tabelas

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_disponibilidade_da_data.sql (novo)`, `supabase/migrations/ROLLBACK-AAAAMMDDhhmmss_disponibilidade_da_data.sql (novo)`

##### D1.4 Trocar a fonte do agente e ligar a função no app

Construção · 1,5 h · prazo qui 01/10

- [ ] consultar_disponibilidade (index.ts:648-658) chama a rpc disponibilidade_para_agente com o empresa_id da instância em vez de ler fato_evento
- [ ] A ferramenta aceita hora opcional e devolve só livre, a_confirmar ou reservada, sem detalhe de outro cliente
- [ ] Descrição da ferramenta (linhas 327 a 332) e prompt do atendimento (linhas 197 a 239): nunca garantir data; a confirmar vira passo para a equipe; reservada pede outra data ao cliente
- [ ] agenda_eventos do modo gestor continua em fato_evento e fica anotado para o S
- [ ] Campos novos no tipo Lead de src/lib/crm.ts e turnoDaHora() com os mesmos limites da SQL
- [ ] consultarData(), liberarData(), preReservar() e cancelarPreReserva() em src/lib/crm-store.ts, com hooks em src/hooks/use-crm.ts

Arquivos: `supabase/functions/agente-whatsapp/index.ts`, `src/lib/crm.ts`, `src/lib/crm-store.ts`, `src/hooks/use-crm.ts`

##### D1.5 Mostrar a situação da data na ficha e no cartão

Front-end · 1,5 h · prazo sex 02/10

- [ ] LeadForm.tsx, aba Negócio, embaixo de Data desejada (linhas 595 e 596): selo “Data livre”, “Data a confirmar” ou “Data reservada”, consultado ao mudar a data
- [ ] InfoDica no selo dizendo o que conta: fechados, pré-reservas, operações e datas bloqueadas
- [ ] Botão “Liberar a data” para o responsável ou o gestor quando a data não está livre
- [ ] Botão “Pré-reservar a data” para o gestor em negócio de Negociação, com vencimento padrão de 5 dias e “Cancelar pré-reserva”
- [ ] FunilPage.tsx, cartão (linhas 471 a 581): selo pequeno quando data_situacao é a_confirmar ou reservada, só nas etapas abertas

Arquivos: `src/components/crm/LeadForm.tsx`, `src/pages/crm/FunilPage.tsx`

##### D1.6 Criar a seção Agenda do buffet

Front-end · 1,5 h · prazo sex 02/10

- [ ] Seção nova em src/pages/crm/ConfiguracoesCrmPage.tsx: modo (por dia ou por turno) em FiltroDropdown e quantidade de eventos
- [ ] Lista de datas bloqueadas com CampoData, turno em FiltroDropdown, motivo e remover
- [ ] Lista das pré-reservas ativas com negócio, data e vencimento
- [ ] Só o gestor edita; explicações em InfoDica; no celular, campos dois por linha

Arquivos: `src/pages/crm/ConfiguracoesCrmPage.tsx`, `src/components/CampoData.tsx`, `src/components/FiltroDropdown.tsx`

##### D1.7 Ensaiar os cenários da data

Teste técnico · 1 h · prazo sex 02/10

- [ ] Ensaio SQL com rollback: sem nada fica livre; um fechado com capacidade 1 fica reservada; capacidade 2 fica a confirmar; data bloqueada fica reservada
- [ ] Continuação do ensaio: operação sem negócio fica reservada; pré-reserva vencida não conta; negociação na mesma data fica a confirmar; o próprio negócio não se bloqueia
- [ ] A mesma data em outro buffet segue livre
- [ ] Criar src/test/disponibilidade.test.ts lendo a migração: revokes, execute do agente só para service_role, chave composta da pré-reserva e sem travessão
- [ ] No mesmo teste: turnoDaHora() bate com os limites da função SQL

Arquivos: `src/test/disponibilidade.test.ts (novo)`

##### D1.8 Publicar e conferir com o dono

Validação interna · 0,5 h · prazo sex 02/10

- [ ] Aplicar pelo MCP supabase, publicar a agente-whatsapp e conferir que o agente segue desligado
- [ ] Com o dono, numa conta de teste: gravar a data de um fechado e ver “Data reservada” na ficha
- [ ] Cadastrar a capacidade do buffet piloto
- [ ] Commit com o autor do regratech

#### Critérios de aceite

- [ ] Negócio novo com a data de um fechado do mesmo buffet mostra “Data reservada” na ficha e grava data_situacao reservada
- [ ] A mesma data em outro buffet segue livre
- [ ] Operação criada em Operações sem negócio ocupa a data
- [ ] consultar_disponibilidade não lê mais fato_evento e responde livre, a_confirmar ou reservada
- [ ] Editor não cadastra capacidade nem data bloqueada; o gestor cadastra
- [ ] npm test passa e o ensaio dos oito cenários bate

#### Riscos

- calendario.operacoes não tem status nem horário: operação cancelada só sai da conta se for excluída. Toda operação sem negócio ocupa o dia inteiro
- A data do fechado é data_desejada: se ninguém corrige depois da venda, a ocupação fica errada
- O padrão de 1 evento por dia pode reservar demais num buffet com dois salões até ele cadastrar a capacidade dele
- A pré-reserva automática no aceite é do F7; até lá ela é manual e depende do gestor lembrar
- O agente ainda não oferece as datas livres mais próximas; isso entra com o S

---

### D3 · Configuração por buffet

- **Nome no ClickUp:** Funil · D3 Configuração por buffet
- **Prioridade:** Normal · **Estimativa:** 1,5 dias (10 h)
- **Data inicial:** sex 02/10/2026 · **Prazo:** seg 05/10/2026
- **Percurso:** Dados → Construção → Front-end → Teste técnico → Validação interna → Finalizado
- **Depende de:** F1 Etapas na ordem nova · P1 Permissão de papéis · D2 Distribuição do responsável
- **Precisa de fora:**
  - Decisão 3 da página: quem tem direito à degustação individual e se ela é cobrada
  - Decisão 4 da página: cadência de follow up
  - Decisão 6 da página: prazos padrão (sob medida, validades e sinal)
  - Decisão 7 da página: poder esconder Degustação ou visita
  - Horário comercial do buffet piloto e de cada vendedor

**Objetivo.** Guardar por buffet os números que o método deixa ajustar: limites de parado por etapa e tipo de funil, cadência de follow up, prazos, política de degustação, horário comercial e horário de cada responsável. Enquanto o buffet não mexe, valem os padrões da página.

**Entrega.** As tabelas public.crm_config_comercial e public.crm_horario_atendimento, a coluna tipo_funil em dim_tipo_evento, funções que devolvem a configuração já com os padrões e as seções novas na tela Configurações do CRM. Quem consome os números é o F5 (tempo parado e follow up), o F2 (validade), o F6 (degustação) e o agente.

**Por que 1,5 dias.** Ajustado na revisão. Entram o endereço e a área de atendimento do buffet (1,5 h), que F3, F6, S1 e S4 já usam. Entra também o local da encomenda (1 h). O bloco passa de 7,5 h para 10 h.

**Atenção ao construir**

- crm_horario_atendimento nasce aqui; o S4 só usa.
- Encomenda em TIPOS_SERVICO (src/lib/crm.ts) fica aqui; o F4 não repete.
- Toda empresa ganha uma linha em crm_config_comercial (a migração do F1b grava indicadores_desde e travas_desde nela) e o seed da empresa nova grava indicadores_desde.
- A tabela empresa não tem endereço: o endereço e a área de atendimento do buffet nascem aqui e servem ao F3, ao F6 e ao S4.

#### Subtarefas

##### D3.1 Criar a configuração comercial no banco

Dados · 1,5 h · prazo sex 02/10

- [ ] Criar supabase/migrations/AAAAMMDDhhmmss_configuracao_comercial.sql
- [ ] public.crm_config_comercial com empresa_id primary key e os padrões da página como default das colunas
- [ ] limites jsonb só com o que o buffet mudou (etapa, tipo de funil, atencao_h e critico_h); o resto vem de dim_etapa_funil
- [ ] evento_proximo_dias 30 e fator_evento_proximo 0,5: os limites caem pela metade com o evento a menos de 30 dias
- [ ] cadencia jsonb: novo e proposta em 1, 3 e 7 dias; qualificado e negociacao em 1, 5 e 10; sem_retorno_dias 15
- [ ] Prazos: sob_medida_social_du 1, sob_medida_corporativo_du 0 (mesmo dia), validade_orcamento_dias 15, validade_proposta_dias 10, sinal_pct 30 e sinal_prazo_dias 5
- [ ] Degustação: formatos (individual, coletiva e visita ao espaço), individual_min_convidados 80, individual_min_ticket, taxa_por_pessoa (nula é gratuita), abate_se_fechar_dias 15, max_acompanhantes e esconder_degustacao falso
- [ ] RLS com leitura por empresa, escrita com private.e_gestor_crm() e as políticas do admin; gatilho public.crm_touch()

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_configuracao_comercial.sql (novo)`

##### D3.2 Criar os horários e o tipo de funil

Dados · 1 h · prazo sex 02/10

- [ ] public.crm_horario_atendimento: empresa_id, usuario_id (nulo é o horário comercial do buffet), dia_semana de 0 a 6, inicio e fim time com fim maior que inicio
- [ ] Coluna dim_tipo_evento.tipo_funil (social, corporativo ou encomenda, padrão social); Corporativo e Confraternização viram corporativo nos buffets que já existem
- [ ] Ajustar public.seed_empresa() para o buffet novo nascer com o tipo_funil certo
- [ ] public.tipo_funil_do_lead(_lead_id): encomenda quando a ficha tem o serviço Encomenda; corporativo pelo tipo de evento ou cliente pj; senão social
- [ ] public.crm_limites_da_empresa() devolvendo etapa, tipo de funil, atenção e crítico com o que o buffet mudou por cima de dim_etapa_funil
- [ ] Revoke de anon nas funções e ROLLBACK-AAAAMMDDhhmmss_configuracao_comercial.sql

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_configuracao_comercial.sql (novo)`, `supabase/migrations/ROLLBACK-AAAAMMDDhhmmss_configuracao_comercial.sql (novo)`, `supabase/migrations/20260803120000_crm_fundacao_empresa.sql (seed_empresa original)`

##### D3.3 Espelhar os padrões no app

Construção · 1 h · prazo seg 05/10

- [ ] Criar src/lib/crm-config.ts com o tipo ConfigComercial, PADROES_COMERCIAIS com os mesmos números das colunas e juntarComPadrao()
- [ ] tipoFunilDoLead() em src/lib/crm.ts com a mesma regra da função do banco
- [ ] Encomenda entra em TIPOS_SERVICO de src/lib/crm.ts
- [ ] lerConfigComercial(), salvarConfigComercial(), listarHorarios() e salvarHorario() em src/lib/crm-store.ts, com hooks em src/hooks/use-crm.ts esperando o empresaAlvo

Arquivos: `src/lib/crm-config.ts (novo)`, `src/lib/crm.ts`, `src/lib/crm-store.ts`, `src/hooks/use-crm.ts`

##### D3.4 Montar as seções de tempo parado, follow up e prazos

Front-end · 1,5 h · prazo seg 05/10

- [ ] Seção Tempo parado: grade das etapas abertas por social, corporativo e encomenda com atenção e crítico, em dias (Novo lead aceita horas)
- [ ] Seção Follow up: três números por etapa e o prazo do sem retorno
- [ ] Seção Prazos: sob medida, validade do orçamento, validade da proposta final e sinal
- [ ] Botão “Voltar ao padrão” em cada seção; explicações em InfoDica; textos pelas regras de escrita

Arquivos: `src/pages/crm/ConfiguracoesCrmPage.tsx`

##### D3.5 Montar as seções de degustação, horários e tipos de evento

Front-end · 1,5 h · prazo seg 05/10

- [ ] Seção Degustação: formatos, mínimo de convidados, ticket mínimo, taxa, abatimento, acompanhantes e esconder a coluna Degustação ou visita
- [ ] FunilPage.tsx esconde a coluna visita quando esconder_degustacao está ligado e ela está vazia
- [ ] Seção Horários: horário comercial do buffet e de cada pessoa de listarUsuarios, com dia, início e fim em CampoHora
- [ ] Seção Tipos de evento: cada tipo do buffet com o funil em FiltroDropdown
- [ ] No celular, campos dois por linha

Arquivos: `src/pages/crm/ConfiguracoesCrmPage.tsx`, `src/pages/crm/FunilPage.tsx`, `src/components/CampoHora.tsx`

##### D3.6 Guardar o endereço e a área de atendimento do buffet

Dados · 1,5 h · prazo seg 05/10 · incluída na revisão

- [ ] Colunas em crm_config_comercial: cep, logradouro, numero, complemento, bairro, cidade, uf e estacionamento
- [ ] Coluna cidades_atendidas text[] (vazia vale para todas) para o gatilho 7 da IA
- [ ] Coluna aviso_fora_horario text, o texto fixo que o S1 manda nas etapas caladas
- [ ] Seção Buffet em ConfiguracoesCrmPage.tsx com CampoCep de src/components/crm/Campos.tsx
- [ ] F3 (presencial_buffet), F6 (endereço padrão da sessão) e S4 (consultar_meu_compromisso) leem daqui
- [ ] Por quê: A tabela empresa não tem endereço (só id, nome, cnpj, plano, criada_em e dono_user_id). F3, F6 e S4 contam com um endereço do buffet que nenhum bloco cria. A página também pede a cidade fora da área como passagem.

##### D3.7 Tratar o local da encomenda

Front-end · 1 h · prazo seg 05/10 · incluída na revisão

- [ ] Com tipo_servico contendo Encomenda, o campo Local do evento vira Retirada ou entrega em FiltroDropdown
- [ ] Retirada no buffet preenche local_evento e cidade com o endereço do D3, para os 8 campos não travarem
- [ ] Entrega usa o endereço da aba Evento como endereço de entrega
- [ ] Tema ou referência continua exigido
- [ ] Caso de encomenda em src/test/ficha-do-lead.test.ts
- [ ] Por quê: Outros caminhos, Encomenda: o local vira retirada ou endereço de entrega. Nenhum bloco trata.

##### D3.8 Provar que tela e banco usam os mesmos padrões

Teste técnico · 0,5 h · prazo seg 05/10

- [ ] Criar src/test/config-comercial.test.ts que lê os defaults da migração e compara com PADROES_COMERCIAIS
- [ ] Casos de tipoFunilDoLead iguais aos da função do banco
- [ ] juntarComPadrao troca só o que o buffet mudou
- [ ] Ensaio SQL: crm_limites_da_empresa() sem linha devolve os limites do F1; com um limite mudado troca só aquele par

Arquivos: `src/test/config-comercial.test.ts (novo)`

##### D3.9 Publicar e ajustar com o dono

Validação interna · 0,5 h · prazo seg 05/10

- [ ] Aplicar pelo MCP supabase e conferir as políticas em pg_policies
- [ ] Dono confere os padrões na tela e grava o horário comercial do buffet piloto
- [ ] Commit com o autor do regratech

#### Critérios de aceite

- [ ] Buffet sem linha em crm_config_comercial recebe exatamente os padrões da página
- [ ] Mudar um limite na tela muda só aquele par de etapa e tipo de funil em crm_limites_da_empresa()
- [ ] Editor e leitura não salvam; o gestor salva
- [ ] Corporativo e Confraternização aparecem como corporativo nos buffets existentes e nos novos
- [ ] Com esconder_degustacao ligado, a coluna Degustação ou visita vazia some do quadro
- [ ] npm test passa

#### Riscos

- Nada lê os limites antes do F5: o quadro segue com DIAS_ALERTA = 7 (FunilPage.tsx:33) e o resumo diário com 3 dias (whatsapp-notificacoes/index.ts:46) até lá
- Tela longa demais afasta o dono: deixar as seções fechadas e mostrar só o que mudou do padrão
- Cliente pj marca como corporativo um casamento pago por empresa; a tela deixa trocar no tipo de evento
- O cálculo de horas úteis (confirmar degustação em 2 horas úteis, primeira resposta) ainda não existe; entra no F5 usando crm_horario_atendimento

---

### F2 · Orçamento com versões

- **Nome no ClickUp:** Funil · F2 Orçamento com versões
- **Prioridade:** Urgente · **Estimativa:** 3 dias (19 h)
- **Data inicial:** ter 06/10/2026 · **Prazo:** qui 08/10/2026
- **Percurso:** Briefing & Planejamento → Dados → Construção → Front-end → Teste técnico → Validação interna → Finalizado
- **Depende de:** P1 Permissão de papéis
- **Precisa de fora:**
  - Decisão 6: prazos padrão (recomendação: validade de 15 dias no orçamento e 10 na proposta final, sob medida em 1 dia útil). Sem resposta, vale a recomendação
  - Decisão 2: quando a venda conta como fechada (recomendação: aceite de uma versão final), que define o aceite registrado aqui
  - 2 ou 3 PDFs de cardápio de um buffet para testar (podem ser os do buffet piloto)

**Objetivo.** Pôr o orçamento dentro do negócio, com número por buffet, versões e 2 ou 3 opções de cardápio com preço e PDF. A versão aceita congela no banco e vira a fonte do contrato, da OS e dos custos.

**Entrega.** Aba Orçamento no diálogo do negócio com o número (ex.: nº 0142 · v2), as versões, as opções com preço por pessoa, total e PDF, a escolhida marcada, o envio e o aceite registrados e a diferença para a versão anterior. No banco: fato_orcamento reformada, orcamento_opcao nova, crm_documento com lead_id e a versão aceita recusando qualquer mudança.

**Por que 3 dias.** Ajustado na revisão. Entram os parâmetros do método sem exigir o Financeiro (0,5 h) e o alerta de margem com as pendências da versão (1 h). O bloco passa de 17,5 h para 19 h.

**Atenção ao construir**

- Não trocar a tenant_isolation de fato_orcamento e orcamento_item: isso é do P1.
- fato_orcamento.lead_id: cascade para versão não aceita e restrict para versão aceita, com mensagem clara. Senão excluir negócio de demonstração falha depois do F1b.
- parametros_do_metodo (lê fin_config sem exigir a funcionalidade financeiro) nasce aqui; F6, F7, F9 e G1 só usam.
- O diálogo do negócio vai de 5 para até 9 abas (Orçamento aqui; Agenda no F3; Histórico no F5; Fechamento no F7). Decidir aqui o agrupamento e conferir no celular. Cada bloco que cria aba atualiza src/test/lead-form-ficha.test.tsx.

#### Subtarefas

##### F2.1 Fechar o modelo do orçamento

Briefing & Planejamento · 1 h · prazo ter 06/10

- [ ] Publicar ou guardar antes o trabalho da aba Equipe que está sem commit em C:\dev\sistema-regra3 (LeadForm.tsx, use-crm.ts, crm-store.ts e a migração 20260923200000_equipe_do_evento.sql), para a aba nova não se misturar com ele
- [ ] Confirmar os 6 status (a_enviar, enviado, escolhido, aceito, recusado, vencido) e as 2 fases (preliminar, final). A tabela tem 0 linhas, então rascunho e expirado saem sem migrar dado
- [ ] Confirmar que a versão é o conjunto enviado de uma vez e que cada cardápio é uma opção dentro dela, nunca uma versão própria
- [ ] Fixar os padrões até o D3 existir: validade de 15 dias na fase preliminar e 10 na final, prazo do sob medida em 1 dia útil
- [ ] Decidir o ON DELETE RESTRICT de fato_orcamento.lead_id: manter (o histórico de preço não some) e dar mensagem clara em excluirLead de src/lib/crm-store.ts, que hoje nenhuma tela chama
- [ ] Fechar as listas: fornecimento de bebida (cliente, pacote do buffet, consignação) e serviços adicionais (arranjos e decoração, mobiliário, espaço, mão de obra, sousplat e toalhas, serviço em outra área, outro)

Arquivos: `supabase/schema.sql`, `supabase/migrations/20260923120000_ficha_do_lead.sql`, `src/lib/crm.ts`, `src/lib/crm-store.ts`

##### F2.2 Reformar a fato_orcamento e numerar por buffet

Dados · 2,5 h · prazo ter 06/10

- [ ] Criar supabase/migrations/AAAAMMDDhhmmss_orcamento_com_versoes.sql com set local lock_timeout = '5s' e o cabeçalho explicando o desenho, no molde da migração da ficha
- [ ] fato_orcamento: trocar fato_orcamento_status_check pelos 6 status novos, com padrão a_enviar
- [ ] fato_orcamento: colunas novas numero, fase (preliminar ou final), valido_ate, canal (whatsapp, email, presencial, ligacao), enviado_em, enviado_por (ia ou pessoa), enviado_por_usuario_id e prazo_envio_em timestamptz
- [ ] fato_orcamento: custos digitados cmv, custo_staff, custo_louca_frete, custo_outro e custo_outro_desc; custo_total passa a ser a soma dos quatro, mantida pelo gatilho
- [ ] fato_orcamento: registro da alteração com alteracao_tipo (alteracao ou inclusao), alteracao_o_que, pedido_por (cliente ou buffet) e pedido_em
- [ ] fato_orcamento: faixa_valor (dentro, acima, abaixo) e faixa_aceita_seguir boolean
- [ ] fato_orcamento: aceito_em, aceite_canal (mensagem, email, link), aceite_registrado_por, recusado_em e atualizado_em com o gatilho public.crm_touch()
- [ ] Criar public.orcamento_numeracao (empresa_id, ultimo) com RLS ligado e sem policy, só a função mexe nela
- [ ] Gatilho BEFORE INSERT public.orcamento_numera() (security definer): carimba o empresa_id do negócio, reaproveita o número do negócio ou pega o próximo do buffet, calcula versao como a maior mais 1 e usa fato_lead.pax_estimado quando pax vem vazio
- [ ] Índice único (empresa_id, numero, versao), mantendo o unique (lead_id, versao) que já existe
- [ ] Trocar a policy tenant_isolation de fato_orcamento e orcamento_item pelas 4 do CRM (crm_leitura, crm_escrita com private.pode_editar_crm(), crm_admin_leitura e crm_admin_escrita)
- [ ] Revoke das funções de apoio para public, anon e authenticated, como no reforço da ficha

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_orcamento_com_versoes.sql`, `supabase/migrations/20260923140000_ficha_do_lead_reforco.sql`, `supabase/migrations/20260803121000_crm_clientes_fornecedores.sql`

##### F2.3 Criar as opções da versão e o congelamento

Dados · 2,5 h · prazo ter 06/10

- [ ] Criar public.orcamento_opcao: orcamento_id (on delete cascade), empresa_id carimbado da versão, ordem, nome_cardapio, preco_por_pessoa, pax, total, documento_id (crm_documento, on delete set null), recomendada e escolhida
- [ ] Índice único parcial em orcamento_opcao (orcamento_id) where escolhida: uma só opção escolhida por versão
- [ ] RLS de orcamento_opcao com as 4 policies do CRM e grant para authenticated
- [ ] orcamento_item: coluna nova fornecido_por (cliente, buffet_pacote, buffet_consignacao) para as linhas do tipo pacote_bebidas; serviços adicionais entram como linhas do tipo servico_adicional
- [ ] crm_documento: coluna nova lead_id (fato_lead, on delete set null), índice idx_crm_doc_lead e gatilho que confere se o negócio é do mesmo cliente e da mesma empresa. O crm_documento_alvo_check segue valendo, porque o documento do negócio também leva cliente_id
- [ ] lead_ficha.proposta_prazo de date para timestamptz, convertendo as 12 fichas preenchidas para 18h de Brasília
- [ ] Função public.orcamento_nova_versao(_lead_id, _copiar_de) (security invoker) que cria a versão e copia opções e itens da versão base numa transação só
- [ ] Função public.orcamento_marcar_escolhida(_opcao_id, _faixa, _aceita_seguir) que desmarca as outras, põe a versão em escolhido, grava preco_final e atualiza fato_lead.valor_estimado com o total da opção
- [ ] Gatilho public.orcamento_congela() em fato_orcamento, orcamento_opcao e orcamento_item: versão com status aceito recusa update e delete com errcode check_violation e a mensagem "A versão aceita está congelada. Para mudar, crie uma versão nova."
- [ ] Escrever supabase/migrations/ROLLBACK-AAAAMMDDhhmmss_orcamento_com_versoes.sql, que volta o check antigo e remove colunas, tabelas, funções e gatilhos novos
- [ ] Ensaiar a migração inteira entre begin e rollback pelo MCP supabase e só então aplicar com apply_migration

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_orcamento_com_versoes.sql`, `supabase/migrations/ROLLBACK-AAAAMMDDhhmmss_orcamento_com_versoes.sql`, `supabase/migrations/20260803220000_crm_documentos_de_cliente.sql`, `supabase/migrations/20260803180000_crm_documentos_storage.sql`

##### F2.4 Escrever tipos, store e regras do orçamento

Construção · 2 h · prazo qua 07/10

- [ ] src/lib/crm.ts: tipos Orcamento, OrcamentoOpcao e OrcamentoItem; listas STATUS_ORCAMENTO, FASES_ORCAMENTO, FORNECIMENTO_BEBIDA e SERVICOS_ADICIONAIS; DocumentoCrm ganha lead_id
- [ ] src/lib/orcamento.ts (novo, sem banco): numeroDoOrcamento (0142 · v2), totalDaOpcao, statusEfetivo (vencido pela validade no fim do dia em Brasília) e diferencaEntreVersoes (convidados, opções que entraram ou saíram, preço por pessoa e total)
- [ ] src/lib/orcamento-store.ts (novo): listarVersoes(leadId), novaVersao, salvarVersao, salvarOpcao, excluirOpcao, marcarEscolhida, registrarEnvio, registrarAceite, registrarRecusa e anexarPdfDaOpcao
- [ ] anexarPdfDaOpcao reaproveita enviarArquivoDocumento e salvarDocumento de src/lib/crm-store.ts: grava crm_documento do tipo proposta com cliente_id e lead_id e liga o documento_id na opção
- [ ] src/hooks/use-crm.ts: useOrcamentos(leadId) com a chave ['crm', 'orcamentos', leadId], esperando o empresaId como os outros hooks do CRM
- [ ] Erro 23514 do congelamento chega ao toast com a mensagem do próprio banco

Arquivos: `src/lib/crm.ts`, `src/lib/orcamento.ts`, `src/lib/orcamento-store.ts`, `src/lib/crm-store.ts`, `src/hooks/use-crm.ts`

##### F2.5 Montar a aba Orçamento no negócio

Front-end · 3 h · prazo qua 07/10

- [ ] abas-do-negocio.ts: AbaLead ganha 'orcamento'; LeadForm.tsx ganha a sexta aba, Orçamento, no array ABAS, com ícone da lucide
- [ ] src/components/crm/OrcamentoDoNegocio.tsx (novo): cabeçalho com o número e as versões da mais nova para a mais antiga, cada uma com fase, status, envio (data, canal, IA ou pessoa), validade e custos
- [ ] Opções da versão com nome do cardápio, preço por pessoa, total, selo de recomendada, PDF aberto por URL assinada (urlDoDocumento) e botão para marcar a escolhida
- [ ] Marcar a escolhida pergunta a faixa: dentro, acima com o cliente aceitando seguir, acima sem aceite ou abaixo
- [ ] Botões Nova versão, Registrar envio, Registrar aceite e Recusar escondidos para quem não edita (podeEditar do CrmEscopoContext) e em toda versão aceita
- [ ] Negócio ainda não salvo mostra só o aviso de salvar antes de montar o orçamento
- [ ] Diferença para a versão anterior numa linha curta (ex.: +20 convidados, total +R$ 3.400,00), com o que mudou e quem pediu
- [ ] Texto explicativo em InfoDica, rótulos pelas regras de escrita e layout que cabe no celular

Arquivos: `src/components/crm/LeadForm.tsx`, `src/components/crm/abas-do-negocio.ts`, `src/components/crm/OrcamentoDoNegocio.tsx`, `src/components/crm/Campos.tsx`, `src/components/InfoDica.tsx`, `src/contexts/CrmEscopoContext.tsx`

##### F2.6 Criar o diálogo da versão

Front-end · 2,5 h · prazo qui 08/10

- [ ] src/components/crm/VersaoOrcamentoDialog.tsx (novo): fase, convidados (vem do negócio), validade com o padrão da fase, canal com CANAIS_PROPOSTA e prazo de envio com data e hora quando o status é a_enviar
- [ ] 2 ou 3 linhas de opção com nome do cardápio, preço por pessoa (CampoDinheiro), total calculado e editável e anexo do PDF
- [ ] Bloco de alteração a partir da v2: alteração ou inclusão, o que mudou, quem pediu (cliente ou buffet) e data
- [ ] Bebidas da ficha (lead_ficha.bebidas) com quem fornece cada uma: cliente, pacote do buffet ou consignação
- [ ] Serviços adicionais da lista SERVICOS_ADICIONAIS com valor opcional
- [ ] Custos digitados da versão: CMV, staff, louça e frete, outro e a descrição do outro
- [ ] Registrar envio pede data e hora, canal e se quem enviou foi a IA ou uma pessoa; registrar aceite pede canal e data
- [ ] Escolhas com o componente Selecao do CRM, sem select nativo

Arquivos: `src/components/crm/VersaoOrcamentoDialog.tsx`, `src/components/CampoDinheiro.tsx`, `src/components/CampoHora.tsx`, `src/components/crm/Campos.tsx`, `src/lib/crm.ts`

##### F2.7 Ajustar o prazo do briefing e os custos do Interno

Front-end · 1 h · prazo qui 08/10

- [ ] Aba Briefing, seção Envio da proposta (LeadForm.tsx): o prazo para envio ganha hora ao lado da data (CampoHora) e grava timestamptz em lead_ficha.proposta_prazo
- [ ] FichaState, fichaVazia e daFicha de LeadForm.tsx separam data e hora do prazo; salvarFicha manda o horário de Brasília
- [ ] Versão nova com status a_enviar já vem com o prazo da ficha em prazo_envio_em
- [ ] Aba Interno, seção Custos deste evento: com versão no negócio, mostra os custos da versão escolhida ou aceita só para leitura e aponta para a aba Orçamento; sem versão, continua como hoje

Arquivos: `src/components/crm/LeadForm.tsx`, `src/lib/hora.ts`, `src/lib/crm.ts`

##### F2.8 Ler os parâmetros do método sem acesso ao Financeiro

Dados · 0,5 h · prazo qui 08/10 · incluída na revisão

- [ ] Função public.parametros_do_metodo() security definer para private.current_empresa_id(), ou a empresa do negócio quando private.e_admin()
- [ ] Devolve margem_contribuicao_pct, aliquota_imposto_pct, valor_medio_evento, dias_produtivos, horas_produtivas e meta_lucro_mensal de fin_config, sem as linhas de custo
- [ ] Sem linha em fin_config, devolve CONFIG_PADRAO de src/lib/financeiro.ts:944
- [ ] Revoke de public e anon; grant para authenticated
- [ ] É a função que o G1 chamava de parametros_do_simulador; F6, F7, F9 e G1 passam a ler dela
- [ ] Por quê: fin_config só é lido com private.empresa_financeiro(), que exige a funcionalidade financeiro. O alerta de margem da proposta, a política de degustação, a margem da OS e a barra de meta precisam desses números para quem só tem CRM.

##### F2.9 Alertar a margem e registrar pendências da versão

Front-end · 1 h · prazo qui 08/10 · incluída na revisão

- [ ] Margem da versão: preço final menos CMV, staff, louça e frete e outro, contra margem_contribuicao_pct de parametros_do_metodo
- [ ] Semáforo verde, amarelo e vermelho na aba Orçamento, com a conta num InfoDica
- [ ] Coluna fato_orcamento.pendencias (texto) com o campo Pendências que impedem o fechamento na versão final
- [ ] O F4 recusa aceite com pendência aberta
- [ ] Caso novo em src/test/orcamento-aba.test.tsx
- [ ] Por quê: Negociação: alerta quando a margem fica abaixo da margem de contribuição e exigido Pendências que impedem o fechamento. Hoje o semáforo só nasce no G1.

##### F2.10 Testar o orçamento e ensaiar no banco

Teste técnico · 2 h · prazo qui 08/10

- [ ] src/test/orcamento.test.ts (novo): numeroDoOrcamento, totalDaOpcao, statusEfetivo no fim do dia em Brasília e diferencaEntreVersoes
- [ ] No mesmo arquivo, lendo a migração como faz o ficha-do-lead.test.ts: os 6 status do check iguais a STATUS_ORCAMENTO, as 4 policies em fato_orcamento, orcamento_item e orcamento_opcao, o drop da tenant_isolation e os revokes
- [ ] src/test/orcamento-aba.test.tsx (novo): a aba aparece, o negócio novo mostra o aviso, marcar a escolhida chama o store e a versão aceita não mostra botão de edição
- [ ] Atualizar src/test/lead-form-ficha.test.tsx: são seis abas e o prazo da proposta tem hora
- [ ] Roteiro no banco entre begin e rollback: dois buffets numeram a partir de 1 sem se misturar, a v2 herda o número, duas escolhidas na mesma versão falham, a versão aceita recusa update e delete, o papel leitura não grava e o documento ligado a negócio de outro cliente é recusado
- [ ] npm test, npm run typecheck, npm run lint e npm run build sem erro

Arquivos: `src/test/orcamento.test.ts`, `src/test/orcamento-aba.test.tsx`, `src/test/lead-form-ficha.test.tsx`, `src/test/ficha-do-lead.test.ts`

##### F2.11 Conferir com o dono e publicar

Validação interna · 1 h · prazo qui 08/10

- [ ] Num negócio de demonstração (supabase/seeds/crm_demo.sql), montar a v1 com 3 opções e PDF, marcar a escolhida, criar a v2 com alteração e registrar o aceite
- [ ] Conferir com o dono o número, a diferença entre versões e o congelamento
- [ ] Aplicar a migração pelo MCP supabase antes de subir o front
- [ ] Commit com autor 304929164+regratech@users.noreply.github.com e conferir o deploy na Vercel
- [ ] Registrar na memória do projeto o desenho do orçamento: tabelas, funções e o ON DELETE RESTRICT do negócio

Arquivos: `supabase/seeds/crm_demo.sql`

#### Critérios de aceite

- [ ] Cada buffet numera os orçamentos a partir de 1 e todas as versões do mesmo negócio têm o mesmo número
- [ ] Uma versão guarda 2 ou 3 opções, cada uma com cardápio, preço por pessoa, total e PDF que abre por URL assinada
- [ ] Só uma opção fica escolhida por versão e marcá-la atualiza o valor do cartão no funil
- [ ] O status aceita a_enviar, enviado, escolhido, aceito, recusado e vencido; a fase aceita preliminar e final; vencido aparece pela validade
- [ ] A partir da v2, a versão mostra alteração ou inclusão, o que mudou, quem pediu, a data e a diferença para a anterior
- [ ] A versão aceita recusa mudança nela, nas opções e nos itens por qualquer caminho (tela, SQL ou agente)
- [ ] O papel leitura vê o orçamento e não grava; o admin da Regra 3 lê o de qualquer buffet
- [ ] O PDF anexado aparece também na aba Documentos do cliente
- [ ] lead_ficha.proposta_prazo guarda data e hora
- [ ] npm test, typecheck, lint e build passam
- [ ] Nenhum texto de tela com travessão, maiúscula fora da primeira palavra ou vírgula antes do e

#### Riscos

- fato_orcamento.lead_id é ON DELETE RESTRICT: negócio com orçamento deixa de poder ser excluído e excluirLead precisa de mensagem clara
- Custos em dois lugares (ficha e versão) confundem o time até o F7 passar a ler só da versão aceita
- fato_contrato.orcamento_id aponta para a versão: o F7 precisa ligar o contrato à versão aceita
- Trocar proposta_prazo para timestamptz muda a leitura no LeadForm e no teste lead-form-ficha; as 12 fichas ganham 18h como hora
- Mudança depois de fechado (versão posterior ao aceite) fica para o F7; até lá, a versão aceita só muda criando versão nova
- O trabalho da aba Equipe sem commit em C:\dev pode conflitar com a aba nova no LeadForm.tsx

---

### F1b · Negócios que já estão no funil

- **Nome no ClickUp:** Funil · F1b Negócios que já estão no funil
- **Prioridade:** Normal · **Estimativa:** 0,5 dias (3,5 h)
- **Data inicial:** sex 09/10/2026 · **Prazo:** sex 09/10/2026
- **Percurso:** Briefing & Planejamento → Dados → Teste técnico → Validação interna → Finalizado
- **Depende de:** F1 Etapas na ordem nova · F2 Orçamento com versões · D3 Configuração por buffet
- **Precisa de fora:**
  - Revisão com o dono dos 13 cartões no sentido novo das colunas
  - Decisão 2 da página: quando a venda conta como fechada (define se os 11 fechados recebem versão aceita)

**Objetivo.** Deixar os negócios que já existem compatíveis com as travas novas e fora dos indicadores da ordem velha. A consulta de 27/09/2026 mostra que os 37 são de contas de teste, então o trabalho é preparar esses e deixar uma data de corte para qualquer buffet real.

**Entrega.** Os 13 negócios no meio do funil (5 qualificado, 2 visita, 4 proposta, 2 negociacao) com versão ligada; os 11 fechados sem operação com versão aceita a partir de valor_estimado; as colunas travas_desde e indicadores_desde em crm_config_comercial; os seeds recriando a demonstração já coerente.

**Por que 0,5 dias.** Mantém o alvo. Os 37 negócios estão em contas de teste (19 em regra3.local e 18 em teste.local), então não há buffet real para migrar com cuidado. É uma migração idempotente, duas colunas de corte, o ajuste dos seeds e uma revisão rápida com o dono. São 3,5 horas.

**Atenção ao construir**

- A migração insere uma linha em crm_config_comercial por empresa antes de gravar as datas de corte.

#### Subtarefas

##### F1b.1 Levantar os negócios e combinar o caminho

Briefing & Planejamento · 0,5 h · prazo sex 09/10

- [ ] Refazer a consulta só leitura por etapa e por conta: 13 no meio do funil, 11 fechados sem operação e 0 linhas em calendario.operacoes
- [ ] Confirmar com o dono que nenhum buffet real usa o funil antes do F4 ir ao ar
- [ ] Decidir: versão para os de demonstração e data de corte para conta real
- [ ] Conferir os 3 documentos tipo proposta em crm_documento (2 são de clientes com negócio aberto) para ligar como PDF da versão

##### F1b.2 Criar a versão dos negócios existentes

Dados · 1 h · prazo sex 09/10

- [ ] Criar supabase/migrations/AAAAMMDDhhmmss_negocios_antigos.sql idempotente (where not exists)
- [ ] proposta: versão 1 preliminar enviada com uma opção de valor_estimado e pax_estimado, nas tabelas do F2 (fato_orcamento e a tabela de opções)
- [ ] qualificado e visita: a mesma versão 1 com a opção marcada como escolhida
- [ ] negociacao: versão final enviada com validade contada da data da migração
- [ ] Os 11 fechados: versão aceita e congelada com o aceite em etapa_alterada_em
- [ ] Número do orçamento pela sequência por buffet do F2 e PDF de crm_documento quando o cliente tiver

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_negocios_antigos.sql (novo)`

##### F1b.3 Gravar as datas de corte

Dados · 0,5 h · prazo sex 09/10

- [ ] Colunas travas_desde e indicadores_desde (timestamptz) em crm_config_comercial, no padrão do convites_desde: travas_desde nulo quer dizer travas para todos
- [ ] indicadores_desde de cada buffet no momento da publicação do F1, para as 142 passagens da ordem velha ficarem fora
- [ ] Escrever no topo da migração que o F4 isenta negócio criado antes de travas_desde e o F9 ignora passagem antes de indicadores_desde

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_negocios_antigos.sql (novo)`, `supabase/migrations/20260917130000_convite_da_compra.sql (referência do convites_desde)`

##### F1b.4 Recriar a demonstração pelos seeds

Dados · 0,5 h · prazo sex 09/10

- [ ] supabase/seeds/crm_demo.sql e crm_demo_marina.sql ganham o bloco de orçamento com a versão de cada negócio
- [ ] Rodar os seeds numa conta de teste limpa e ver o quadro coerente com a ordem nova

Arquivos: `supabase/seeds/crm_demo.sql`, `supabase/seeds/crm_demo_marina.sql`

##### F1b.5 Ensaiar a migração dos negócios

Teste técnico · 0,5 h · prazo sex 09/10

- [ ] Rodar duas vezes em transação com rollback e contar: 13 abertos com versão, 11 fechados com versão aceita, nada duplicado
- [ ] Conferir que excluir negócio de demonstração segue funcionando (fato_orcamento.lead_id hoje é ON DELETE RESTRICT)

##### F1b.6 Revisar os cartões com o dono

Validação interna · 0,5 h · prazo sex 09/10

- [ ] Abrir os 13 cartões com o dono e decidir quem fica: o qualificado que não escolheu cardápio desce para Cardápio e orçamento
- [ ] Aplicar pelo MCP supabase e commit com o autor do regratech

#### Critérios de aceite

- [ ] Todo negócio aberto em etapa de venda tem pelo menos uma versão ligada
- [ ] Rodar a migração de novo não cria nada
- [ ] Os indicadores do F9 começam em indicadores_desde
- [ ] Um buffet real que entrar antes do F4 pode receber travas_desde e não fica com cartão preso

#### Riscos

- fato_orcamento.lead_id é ON DELETE RESTRICT: com a versão criada, excluir negócio de demonstração falha se o F2 não mudar a chave
- As tabelas do F2 ainda não existem: se o desenho mudar, esta migração muda junto
- valor_estimado não é preço de cardápio: a versão criada aqui só destrava e não serve para indicador de ticket
- Se um buffet real começar a usar o funil antes do F4, a contagem de 27/09/2026 fica velha; refazer a primeira subtarefa na véspera

---

### F3 · Agenda comercial

- **Nome no ClickUp:** Funil · F3 Agenda comercial
- **Prioridade:** Urgente · **Estimativa:** 3,5 dias (25,5 h)
- **Data inicial:** sex 09/10/2026 · **Prazo:** qui 15/10/2026
- **Percurso:** Briefing & Planejamento → Criação de fluxo → Dados → Construção → Front-end → Teste técnico → Validação interna → Finalizado
- **Depende de:** F1 Etapas na ordem nova
- **Precisa de fora:**
  - Decisão 1 (preço antes da degustação): só o negócio em Qualificado vai para Degustação ou visita quando a degustação ou a visita ao espaço é confirmada
  - Dono do sistema: destino da tela Próximas ações e da próxima ação solta de crm_interacao (a subtarefa 1 traz a recomendação)

**Objetivo.** Criar uma agenda só do comercial, com data e hora, ligada ao negócio do funil, que mostra ao responsável o que fazer hoje e na semana e registra a baixa com a próxima ação. É a base das travas de Degustação ou visita, do tempo parado e do agendamento da IA.

**Entrega.** Tabela public.crm_compromisso no ar com bloqueio de conflito e regras de movimento; tela Agenda no menu do CRM com as visões Hoje, Semana, Pedidos da IA e Lista; aba Agenda no diálogo do negócio e próximo compromisso no cartão do funil, tudo publicado na Vercel.

**Por que 3,5 dias.** O alvo era 3 dias e a soma deu 24,5 horas. São três peças no banco (tabela com policies, conflito com remarcação e regras de movimento com baixa encadeada), cinco pontos de tela (diálogo, Hoje, Semana, Pedidos da IA com Lista e a aba no negócio com o cartão) e a leitura dos eventos da Operação, que moram em outro schema (calendario.operacoes, por user_id do dono). Com agentes em paralelo nas telas fecha em 3,5 dias; abaixo disso some o teste no celular.

**Atenção ao construir**

- Pôr restricoes text[] no compromisso (com a opção nenhuma): o F6 manda as restrições à cozinha e o S4 grava.
- A decisão sobre a tela Próximas ações de vendas fica aqui; o F6 não repete.
- O botão confirmar chama crm_confirmar_compromisso, que é a única função que move o cartão ao confirmar; o S4 reaproveita.
- Presencial no buffet mostra o endereço do D3.
- Nova aba no diálogo do negócio: atualizar src/test/lead-form-ficha.test.tsx.

#### Subtarefas

##### F3.1 Fechar as decisões da agenda

Briefing & Planejamento · 1 h · prazo sex 09/10

- [ ] Registrar a recomendação para a tela Próximas ações (src/pages/ProximasAcoesPage.tsx, lê calendario.actions de marketing): ela continua em Ações de vendas e a agenda nova entra no CRM com o nome Agenda, sem juntar as duas
- [ ] Registrar o destino da próxima ação solta de public.crm_interacao (proxima_acao e proxima_acao_em, 22 registros): as futuras viram compromisso do tipo follow_up, as vencidas ficam só no histórico e as colunas não são apagadas
- [ ] Confirmar com o dono o lugar no menu: item Agenda logo abaixo de Funil no grupo CRM de src/components/Sidebar.tsx, rota /crm/agenda
- [ ] Confirmar que o pacote de degustação só ganha as colunas agora (pacote e pacote_evento_id) e que a ligação com calendario.action_templates fica para o F6
- [ ] Confirmar a duração padrão por tipo para sugerir o fim (follow up 15 min, degustação 2 h, visita ao espaço 1 h, reunião 1 h)

Arquivos: `src/pages/ProximasAcoesPage.tsx`, `src/components/Sidebar.tsx`, `supabase/migrations/20260803121000_crm_clientes_fornecedores.sql`

##### F3.2 Desenhar o ciclo do compromisso

Criação de fluxo · 1 h · prazo sex 09/10

- [ ] Desenhar os status solicitado, confirmado, realizado, nao_compareceu e cancelado com quem pode passar de um para outro (equipe, IA ou sistema)
- [ ] Escrever as duas regras de movimento: confirmar degustacao_individual, degustacao_coletiva ou visita_espaco move de qualificado para visita; nao_compareceu devolve de visita para qualificado com follow up de remarcar; nos outros casos só registra
- [ ] Definir a baixa encadeada: realizado exige resultado e próxima ação com data, salvo negócio em fechado ou perdido, compromisso sem negócio ou compromisso futuro do mesmo negócio já marcado
- [ ] Definir o que é presencial para o bloqueio: meio presencial_buffet ou presencial_fora com status solicitado ou confirmado
- [ ] Anotar para o S4 o contrato do pedido da IA: origem ia, status solicitado e os campos que ela preenche (dia, turno, pessoas e restrições)

Arquivos: `docs/FUNIL.md (novo, seção Agenda)`, `docs/AGENTE-WHATSAPP.md`

##### F3.3 Criar a tabela de compromissos

Dados · 2 h · prazo ter 13/10

- [ ] Criar public.crm_compromisso em supabase/migrations/<AAAAMMDDhhmmss>_agenda_comercial.sql com empresa_id, inicio e fim timestamptz (check fim > inicio), tipo, meio, motivo e local
- [ ] Checks de tipo (follow_up, degustacao_individual, degustacao_coletiva, visita_espaco, visita_tecnica, reuniao, entrega_amostra, prospeccao_parceiro), meio (ligacao, whatsapp, email, presencial_buffet, presencial_fora), origem (ia, equipe, cadencia) e status (solicitado, confirmado, realizado, nao_compareceu, cancelado)
- [ ] Vínculo por lead_id, cliente_id e fornecedor_id com check num_nonnulls >= 1, no molde de crm_interacao_alvo_check; parceiro é dim_fornecedor com tipo parceiro, sem coluna própria
- [ ] Responsável em responsavel_usuario_id (public.usuario, obrigatório) e participantes internos em participantes_usuario_ids uuid[]
- [ ] Pessoas do cliente (pessoas_cliente, quem_decide, decisor_vem), cozinha (cozinha_precisa, cozinha_o_que, cozinha_pessoas, com check quando precisa) e pacote (pacote, pacote_evento_id, vazios até o F6)
- [ ] Baixa com resultado, classificacao (quente, morno, frio), proximo_id e anterior_id apontando para a própria tabela, baixa_em e baixa_por
- [ ] Follow up com follow_up_seq (1, 2, final) e rascunho; criado_por, criado_em e atualizado_em com o gatilho public.crm_touch()
- [ ] Índices (empresa_id, inicio), (lead_id, inicio) e (responsavel_usuario_id, inicio) parcial para solicitado e confirmado
- [ ] View public.crm_proximo_compromisso com security_invoker, trazendo o próximo solicitado ou confirmado de cada negócio
- [ ] As quatro policies crm_leitura, crm_escrita, crm_admin_leitura e crm_admin_escrita como em public.crm_equipe, com grant para authenticated
- [ ] Gatilho de validação: lead, cliente, fornecedor e responsável da mesma empresa_id do compromisso; origem ia sempre nasce solicitado
- [ ] Ensaiar em transação com rollback pelo MCP supabase e escrever o ROLLBACK-<AAAAMMDDhhmmss>_agenda_comercial.sql

Arquivos: `supabase/migrations/<AAAAMMDDhhmmss>_agenda_comercial.sql (novo)`, `supabase/migrations/ROLLBACK-<AAAAMMDDhhmmss>_agenda_comercial.sql (novo)`, `supabase/migrations/20260923180000_crm_equipe.sql (modelo das policies)`

##### F3.4 Bloquear conflito e guardar remarcação

Dados · 2 h · prazo ter 13/10

- [ ] Função public.crm_compromisso_conflito() em gatilho BEFORE INSERT OR UPDATE que recusa presencial do mesmo responsável com faixa [inicio, fim) sobreposta a outro solicitado ou confirmado
- [ ] pg_advisory_xact_lock pelo responsável para dois salvamentos ao mesmo tempo não passarem juntos
- [ ] Mensagem de erro em português citando o compromisso que já ocupa o horário (tipo, hora e cliente)
- [ ] Tabela public.crm_compromisso_remarcacao (compromisso_id, inicio_antigo, fim_antigo, inicio_novo, fim_novo, motivo, usuario_id, ocorrida_em) gravada por gatilho quando inicio ou fim mudam, com as quatro policies
- [ ] RPC public.crm_eventos_operacao(_de date, _ate date, _empresa uuid) security definer que lê calendario.operacoes pelo empresa.dono_user_id e devolve id, name, event_date, tipo_key e hora_inicio da lead_ficha pelo lead_id
- [ ] Na RPC, conferir que quem chama é da empresa (private.current_empresa_id()) ou admin (private.e_admin()); revoke de public e anon e grant para authenticated
- [ ] Ensaiar: dois presenciais sobrepostos dão erro, ligação no mesmo horário passa, remarcar grava a linha antiga

Arquivos: `supabase/migrations/<AAAAMMDDhhmmss>_agenda_comercial.sql`, `supabase/migrations/20260807150000_operacoes.sql (colunas de calendario.operacoes)`, `supabase/migrations/20260803122000_crm_empresa_por_dono.sql (empresa.dono_user_id)`

##### F3.5 Ligar as regras de movimento e a baixa

Dados · 2,5 h · prazo ter 13/10

- [ ] RPC public.crm_confirmar_compromisso(_id): passa de solicitado para confirmado, grava confirmado_em e confirmado_por e, se o tipo é degustação ou visita_espaco e o negócio está em qualificado, muda fato_lead.etapa_funil para visita
- [ ] RPC public.crm_dar_baixa(_id, _status, _resultado, _classificacao, _proxima jsonb): numa transação grava a baixa e cria o compromisso seguinte ligado por anterior_id e proximo_id
- [ ] Na baixa, nao_compareceu com negócio em visita devolve para qualificado e cria follow up de remarcar no dia útil seguinte às 10h (-03:00)
- [ ] Recusar realizado sem resultado ou sem próxima ação, salvo negócio fechado ou perdido, compromisso sem negócio ou compromisso futuro do mesmo negócio já marcado
- [ ] Conferir que a troca de etapa passa por public.registrar_etapa_lead e aparece em fato_lead_etapa com o usuário que confirmou
- [ ] Migração de dados: próximas ações futuras de crm_interacao viram compromisso follow_up, origem equipe, às 10h de Brasília, com o autor como responsável
- [ ] Ensaiar os quatro casos: confirmar em qualificado move, confirmar em negociacao não move, não compareceu em visita volta, não compareceu em negociacao só registra

Arquivos: `supabase/migrations/<AAAAMMDDhhmmss>_agenda_comercial.sql`, `supabase/migrations/20260803230000_crm_historico_de_etapas.sql (conferir o gatilho)`

##### F3.6 Escrever tipos, store e hooks da agenda

Construção · 1,5 h · prazo ter 13/10

- [ ] src/lib/agenda.ts (novo) com os tipos Compromisso e Remarcacao e as listas TIPOS_COMPROMISSO, MEIOS_COMPROMISSO, STATUS_COMPROMISSO e DURACAO_PADRAO, rótulos nas regras de escrita
- [ ] Funções puras ehPresencial, movimentoAoConfirmar, movimentoAoFaltar, agruparDoDia (atrasados e de hoje) e rotuloProximoPasso (exemplo: Follow up 2 · sex 10h · Carla)
- [ ] Montar o instante com fuso fixo -03:00, como em src/lib/email-auditoria.ts, nunca pelo fuso do navegador
- [ ] Em src/lib/crm-store.ts: listarCompromissos, listarCompromissosDoLead, salvarCompromisso, confirmarCompromisso, darBaixa, remarcarCompromisso, listarEventosOperacao e listarProximosCompromissos
- [ ] Hooks em src/hooks/use-crm.ts esperando o empresaId: useCompromissos, useCompromissosDoLead, useEventosOperacao e useProximosCompromissos, com a chave ['crm', 'compromissos'] invalidada depois de salvar
- [ ] Filtro Meus usando meuUsuarioId() de src/lib/operacoes-store.ts e responsáveis de useUsuarios

Arquivos: `src/lib/agenda.ts (novo)`, `src/lib/crm-store.ts`, `src/hooks/use-crm.ts`, `src/lib/operacoes-store.ts`, `src/lib/email-auditoria.ts (modelo do fuso)`

##### F3.7 Montar o diálogo do compromisso

Front-end · 2,5 h · prazo qua 14/10

- [ ] src/components/crm/CompromissoForm.tsx (novo) com Campo e Selecao de src/components/crm/Campos.tsx, CampoData e CampoHora
- [ ] Tipo e meio primeiro; o fim vem sugerido pela duração padrão do tipo
- [ ] Vínculo com negócio (useLeads), cliente (ClientePicker) ou fornecedor e parceiro (useFornecedores); aberto de dentro do negócio já chega preenchido
- [ ] Local pelo meio: presencial_fora puxa logradouro, numero, bairro e cidade da lead_ficha; presencial_buffet mostra No buffet até o D3 ter o endereço
- [ ] Blocos que só aparecem quando servem: pessoas e quem decide em degustação e visita, cozinha em degustação e entrega de amostra, sequência e rascunho em follow up
- [ ] Faixa amarela quando useEventosOperacao traz evento da Operação no dia e a mensagem do banco quando há conflito
- [ ] Explicação em InfoDica e nada de texto solto; rótulos com maiúscula só na primeira palavra

Arquivos: `src/components/crm/CompromissoForm.tsx (novo)`, `src/components/crm/Campos.tsx`, `src/components/CampoData.tsx`, `src/components/CampoHora.tsx`, `src/components/crm/ClientePicker.tsx`, `src/components/InfoDica.tsx`

##### F3.8 Construir a tela Hoje para o celular

Front-end · 3 h · prazo qua 14/10

- [ ] src/pages/crm/AgendaPage.tsx (novo) com as visões Hoje, Semana, Pedidos da IA e Lista, lembrando a última aberta com useEstadoPersistente('crm.agenda.visao')
- [ ] Rota /crm/agenda dentro de CrmLayout em src/App.tsx, item Agenda no grupo CRM de src/components/Sidebar.tsx e título Agenda em src/lib/page-title.ts
- [ ] Hoje em blocos: atrasados em vermelho, os de hoje pela hora e os pedidos da IA pendentes, filtrando pelo responsável logado
- [ ] Baixa em 2 toques em src/components/crm/BaixaRapida.tsx (novo): o toque em Feito abre o painel com o resultado em chips e a próxima ação sugerida; o toque em Salvar chama crm_dar_baixa
- [ ] Não compareceu e Remarcar no mesmo painel; remarcar pede só data e hora
- [ ] Conferir em 375 px: sem rolagem lateral e alvo de toque de 44 px

Arquivos: `src/pages/crm/AgendaPage.tsx (novo)`, `src/components/crm/BaixaRapida.tsx (novo)`, `src/App.tsx`, `src/components/Sidebar.tsx`, `src/lib/page-title.ts`, `src/hooks/use-estado-persistente.ts`

##### F3.9 Construir a visão Semana

Front-end · 2 h · prazo qua 14/10

- [ ] src/components/crm/SemanaDaAgenda.tsx (novo): sete colunas no computador e um dia por vez no celular, com setas de semana
- [ ] Eventos da Operação em cinza no topo do dia, vindos de crm_eventos_operacao, só para leitura
- [ ] Compromissos em blocos pela hora, com a cor do tipo e ícone próprio no presencial
- [ ] Filtro de responsável com FiltroDropdown (meus, todos ou uma pessoa), começando em meus
- [ ] Clique num horário vazio abre o CompromissoForm já com data e hora

Arquivos: `src/components/crm/SemanaDaAgenda.tsx (novo)`, `src/pages/crm/AgendaPage.tsx`, `src/components/FiltroDropdown.tsx`

##### F3.10 Construir Pedidos da IA e a lista

Front-end · 2 h · prazo qui 15/10

- [ ] Pedidos da IA: compromissos solicitado do mais antigo para o mais novo, com cronômetro desde criado_em (vermelho acima de 2 horas; as horas úteis entram no F5)
- [ ] Ações no pedido: Confirmar (crm_confirmar_compromisso), Sugerir outro horário e Recusar com motivo
- [ ] Lista com CampoBusca, FiltroPeriodo e FiltroDropdown de status, tipo, meio e responsável, dois filtros por linha no celular
- [ ] Colunas quando, tipo, com quem, negócio e etapa, responsável e status; o clique abre o diálogo
- [ ] Estado vazio de Pedidos da IA explicado num InfoDica: os pedidos chegam quando o agente ligar a fase C

Arquivos: `src/pages/crm/AgendaPage.tsx`, `src/components/CampoBusca.tsx`, `src/components/FiltroPeriodo.tsx`, `src/components/FiltroDropdown.tsx`

##### F3.11 Pôr a agenda no negócio e no cartão

Front-end · 1,5 h · prazo qui 15/10

- [ ] Aba Agenda no diálogo do negócio: valor 'agenda' em AbaLead (src/components/crm/abas-do-negocio.ts) e em ABAS de src/components/crm/LeadForm.tsx
- [ ] A aba lista os compromissos do negócio (useCompromissosDoLead) e tem Novo compromisso com o negócio preenchido; só aparece com o negócio já salvo
- [ ] No Cartao de src/pages/crm/FunilPage.tsx, linha nova de altura fixa com o próximo compromisso (rotuloProximoPasso) ou Sem próximo passo
- [ ] Todos os cartões com a mesma altura no celular e no computador, como o comentário do Cartao exige
- [ ] Na aba Histórico de src/pages/crm/ClienteDetalhePage.tsx, trocar os campos de próxima ação por Agendar próximo passo, que abre o CompromissoForm

Arquivos: `src/components/crm/abas-do-negocio.ts`, `src/components/crm/LeadForm.tsx`, `src/pages/crm/FunilPage.tsx`, `src/pages/crm/ClienteDetalhePage.tsx`

##### F3.12 Mostrar o compromisso a quem participa

Front-end · 1 h · prazo qui 15/10 · incluída na revisão

- [ ] Filtro Meus de Hoje e Semana inclui compromissos com o usuário em participantes_usuario_ids
- [ ] Selo Participante no bloco do compromisso
- [ ] A baixa continua só do responsável
- [ ] O aviso ao participante entra no crm_aviso quando o S1 estiver no ar
- [ ] Por quê: Agenda: responsável e participantes internos (chef, dono) avisados pelo sistema. Planilha 15: Avisei? deixa de existir. O F3 grava participantes e ninguém os vê.

##### F3.13 Testar a agenda

Teste técnico · 2 h · prazo qui 15/10

- [ ] src/test/agenda-comercial.test.ts (novo): as listas de tipo, meio, status e origem do TS batem com os checks da migração, no molde de ficha-do-lead.test.ts
- [ ] A migração tem as quatro policies nas duas tabelas, o gatilho de conflito, o revoke das RPCs e nenhum travessão
- [ ] Funções puras: movimentoAoConfirmar só move de qualificado, movimentoAoFaltar só volta de visita, agruparDoDia e rotuloProximoPasso no fuso -03:00
- [ ] src/test/agenda-hoje.test.tsx (novo): a baixa em 2 toques chama darBaixa com resultado e próxima ação
- [ ] Compromissos de exemplo em supabase/seeds/crm_demo.sql: um atrasado, um de hoje, um pedido da IA e uma degustação num dia com operação
- [ ] npm test, npm run typecheck e npm run build sem erro

Arquivos: `src/test/agenda-comercial.test.ts (novo)`, `src/test/agenda-hoje.test.tsx (novo)`, `src/test/ficha-do-lead.test.ts (modelo)`, `supabase/seeds/crm_demo.sql`

##### F3.14 Conferir com o dono e publicar

Validação interna · 1,5 h · prazo qui 15/10

- [ ] Aplicar a migração pelo MCP supabase e conferir as policies em pg_policy para crm_compromisso e crm_compromisso_remarcacao
- [ ] Dono testa no celular: criar, confirmar, dar baixa, remarcar e ver a operação em cinza na Semana
- [ ] Conferir que a conta de leitura vê sem editar e que a conta de outro buffet não enxerga nada
- [ ] Conferir as regras de escrita em todos os rótulos novos
- [ ] Commit com autor 304929164+regratech@users.noreply.github.com, push na master e deploy Ready na Vercel

#### Critérios de aceite

- [ ] O banco recusa compromisso sem negócio, cliente ou fornecedor e aceita com qualquer um dos três (parceiro incluído)
- [ ] Dois compromissos presenciais do mesmo responsável em horários sobrepostos: o segundo é recusado com mensagem que cita o primeiro; uma ligação no mesmo horário passa
- [ ] Dia com evento da Operação mostra aviso no diálogo e o evento em cinza na Semana
- [ ] Confirmar degustação individual de um negócio em Qualificado move o cartão para Degustação ou visita e grava a passagem em fato_lead_etapa; em Negociação o cartão não se mexe
- [ ] Não compareceu com o negócio em Degustação ou visita volta para Qualificado e cria o follow up de remarcar; em outra etapa só registra
- [ ] Baixa como realizado sem resultado ou sem próxima ação é recusada, salvo as exceções; com próxima ação o compromisso seguinte nasce ligado ao anterior
- [ ] Remarcar guarda o horário anterior em crm_compromisso_remarcacao
- [ ] Compromisso com origem ia nasce solicitado e aparece em Pedidos da IA com cronômetro
- [ ] A tela Hoje funciona em 375 px e a baixa sai em 2 toques
- [ ] A Lista filtra por status, tipo, meio, responsável e período com FiltroDropdown, dois filtros por linha no celular
- [ ] A aba Agenda do negócio lista e cria compromissos e o cartão do funil mostra o próximo compromisso sem mudar de altura
- [ ] Perfil operacional lê e não grava; outro buffet não enxerga nada
- [ ] As próximas ações futuras de crm_interacao aparecem na agenda como follow up
- [ ] npm test e build passam e não há travessão nos textos novos

#### Riscos

- Os eventos da Operação moram em calendario.operacoes pelo user_id do dono; a RPC depende de empresa.dono_user_id preenchido e buffet sem dono ligado não mostra evento na Semana
- Montar o horário pelo fuso do navegador grava errado quem abre de outro estado; tudo precisa passar pelo -03:00 fixo, como no resto do sistema
- O cartão do funil tem altura fixa por linha; a linha do próximo compromisso aumenta todos os cartões e aperta a coluna no celular
- Pedidos da IA fica vazio até o S4 ligar a fase C; até lá só dá para testar com o seed
- A regra de movimento ao confirmar nasce antes das travas do F4; quando o F4 entrar, a trava de entrada em Degustação ou visita precisa aceitar o compromisso confirmado na mesma transação
- O nome Próximas ações já aparece em dois menus (Ações de vendas e Gerenciar eventos); a agenda nova não pode repetir esse nome
- Sem o advisory lock, dois cliques ao mesmo tempo marcam o mesmo horário e o bloqueio de conflito falha

---

### F4 · Travas no banco

- **Nome no ClickUp:** Funil · F4 Travas no banco
- **Prioridade:** Alta · **Estimativa:** 2,5 dias (18,5 h)
- **Data inicial:** sex 16/10/2026 · **Prazo:** ter 20/10/2026
- **Percurso:** Criação de fluxo → Dados → Construção → Front-end → Teste técnico → Validação interna → Finalizado
- **Depende de:** F1 Etapas na ordem nova · F1b Negócios que já estão no funil · F2 Orçamento com versões · F3 Agenda comercial · D1 Disponibilidade da data · D2 Distribuição do responsável · P1 Permissão de papéis
- **Precisa de fora:**
  - Decisão 10: quem destrava e cancela um fechado (recomendação: dono e admin da equipe, sempre com justificativa)
  - Decisão 2: quando a venda conta como fechada (recomendação: aceite de uma versão final com os dados do contrato)
  - Decisão 4: cadência de follow up, que define o Sem retorno (recomendação: só depois do follow up final e de 15 dias de silêncio)
  - Decisão 1: preço antes da degustação, que justifica exigir opção escolhida para entrar em Qualificado
  - Dono para ler as mensagens de cada trava antes da publicação

**Objetivo.** Fazer o banco conferir a trava de entrada de cada etapa, o motivo de perda e o Fechado que não volta, valendo para o arrasto, o diálogo, o agente e o n8n. Só o dono ou o admin da equipe destrava, com justificativa gravada no histórico.

**Entrega.** Gatilho único em fato_lead com a trava de cada destino e mensagem em português; RPCs destravar_lead e cancelar_fechado; justificativa em fato_lead_etapa; quadro e diálogo mostrando o que falta e abrindo a aba certa; agente pedindo motivo de perda; convite de operação e faturamento também ao salvar pelo diálogo.

**Por que 2,5 dias.** Ajustado na revisão. Entram o caminho do Qualificado no banco e na tela (2,5 h), reabrir o perdido na última etapa (1,5 h), a data de reativação do Adiou o evento (1 h) e o desconto com aprovação do gestor (2 h). O bloco passa de 11,5 h para 18,5 h.

**Atenção ao construir**

- Só usar private.e_gestor_crm() do P1.
- public.cancelar_fechado nasce aqui na versão mínima (gestor, motivo, justificativa, leva a Perdido); o F7 amplia com create or replace.
- O diálogo de cancelar ao arrastar um fechado fica aqui; a revisão de deleteOperacao e do texto da bandeja Do funil também.
- O rollback deste bloco restaura a lead_exige_coleta do F1 (que lê dim_etapa_funil), não a do reforço de 23/09.
- Não mexer em TIPOS_SERVICO: é do D3.

#### Subtarefas

##### F4.1 Fechar a tabela de travas por destino

Criação de fluxo · 1 h · prazo sex 16/10

- [ ] Escrever, com os códigos que não mudam, a trava de cada destino: proposta (Cardápio e orçamento), qualificado, visita (Degustação ou visita), negociacao e fechado, mais as regras de perdido
- [ ] A regra dos 8 campos de hoje continua para qualquer destino de venda saindo de novo ou perdido; a trava do destino se soma a ela
- [ ] Definir o texto de cada falta como o usuário lê (ex.: orçamento registrado, opção escolhida, proposta final enviada depois da degustação, CPF ou CNPJ, horário de término)
- [ ] Definir as exceções: negócio que nasce fechado (criarOperacao em src/lib/operacoes-store.ts), encomenda (tipo_servico com Encomenda, item novo em TIPOS_SERVICO) e negócio anterior à data de corte do F1b
- [ ] Definir o que o destravar pula (a trava da etapa) e o que nunca pula (motivo de perda; fechado só sai por cancelamento)
- [ ] Conferir os nomes entregues no F3 (tabela de compromissos, tipo, status e sequência do follow up) e no D1 (marca de data conferida)

Arquivos: `src/lib/crm.ts`, `src/lib/operacoes-store.ts`, `supabase/migrations/20260923140000_ficha_do_lead_reforco.sql`

##### F4.2 Escrever a função das travas e o gatilho

Dados · 2,5 h · prazo sex 16/10

- [ ] Criar supabase/migrations/AAAAMMDDhhmmss_travas_do_funil.sql com set local lock_timeout = '5s'
- [ ] private.lead_trava_faltando(_novo public.fato_lead, _de text) returns text[] (security definer), reaproveitando public.lead_coleta_faltando para os 8 campos
- [ ] proposta: 8 campos, responsavel_usuario_id preenchido, data conferida pelo D1 e fato_orcamento do negócio enviado ou a_enviar com prazo_envio_em
- [ ] qualificado: orcamento_opcao escolhida e faixa_valor dentro, ou acima com faixa_aceita_seguir
- [ ] visita: compromisso do F3 com degustação individual ou visita ao espaço confirmada e com início, ou inscrição confirmada em degustação coletiva
- [ ] negociacao: versão com fase final e enviado_em; vindo de visita, enviado_em depois do fim do compromisso realizado
- [ ] fechado: versão final com aceito_em; dim_cliente com nome (razao_social na pessoa jurídica), documento e email; lead_ficha com logradouro, numero, cidade e hora_fim. Encomenda pede só a versão aceita
- [ ] perdido: motivo_perda da lista, motivo_perda_outro quando é Outro, Sem retorno só com follow up final realizado há 15 dias ou mais e Desistiu depois do aceite só saindo de fechado
- [ ] Trocar trg_lead_exige_coleta por trg_lead_exige_trava (before insert or update of etapa_funil, motivo_perda, motivo_perda_outro) com a função public.lead_exige_trava(), mantendo a exceção do insert em fechado
- [ ] Fechado não volta: saída de fechado recusada em qualquer caminho, salvo pelo cancelar_fechado
- [ ] Mensagem no formato "Para passar para <rótulo>, falta: a, b" com errcode check_violation (23514) e o rótulo lido da fonte de etapas do F1
- [ ] Revoke das funções internas para public, anon e authenticated

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_travas_do_funil.sql`, `supabase/migrations/20260923120000_ficha_do_lead.sql`, `supabase/migrations/20260923140000_ficha_do_lead_reforco.sql`

##### F4.3 Criar o destravar e o cancelar com justificativa

Dados · 1,5 h · prazo sex 16/10

- [ ] fato_lead_etapa: colunas novas justificativa, destravado (boolean, padrão false) e motivo_perda_outro
- [ ] public.registrar_etapa_lead() passa a gravar justificativa e destravado lidos da configuração local da transação
- [ ] private.e_gestor_crm() (perfil dono ou gerente em public.usuario), se o P1 não tiver entregue função equivalente
- [ ] public.destravar_lead(_lead_id, _para, _justificativa): só gestor do mesmo buffet, justificativa com pelo menos 10 letras; marca set_config('regra3.destravar', ..., true) e muda a etapa. O gatilho pula a trava da etapa e nunca o motivo de perda
- [ ] public.cancelar_fechado(_lead_id, _motivo, _justificativa): só gestor, motivo Cancelou o evento ou Desistiu depois do aceite; leva a perdido e devolve se há operação (calendario.operacoes.lead_id) e faturamento (fin_receita.operacao_id)
- [ ] Grant execute das duas RPCs para authenticated; chamada pela chave de serviço (agente) nunca destrava, porque auth.uid() vem nulo
- [ ] Escrever supabase/migrations/ROLLBACK-AAAAMMDDhhmmss_travas_do_funil.sql, que volta o trg_lead_exige_coleta do reforço
- [ ] Ensaiar entre begin e rollback e aplicar pelo MCP supabase

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_travas_do_funil.sql`, `supabase/migrations/ROLLBACK-AAAAMMDDhhmmss_travas_do_funil.sql`, `supabase/migrations/20260803230000_crm_historico_de_etapas.sql`, `supabase/migrations/20260803120000_crm_fundacao_empresa.sql`

##### F4.4 Levar o motivo e o erro da trava ao store e ao agente

Construção · 1 h · prazo sex 16/10

- [ ] src/lib/crm.ts: MOTIVOS_PERDA com os 7 de hoje e os 6 novos (Não gostou da degustação, Fora da área ou do que o buffet atende, Demora na nossa resposta, Cancelou o evento, Desistiu depois do aceite, Não era lead), com o mesmo texto da lista do banco
- [ ] src/lib/crm.ts: faltasDaTrava(erro) lê a lista da mensagem 23514; etapaExigeColeta passa a contar também a saída de perdido, como o banco já faz; TIPOS_SERVICO ganha Encomenda
- [ ] src/lib/crm-store.ts: moverLead passa a enviar motivo_perda_outro; funções novas destravarLead e cancelarFechado pelo rpc
- [ ] supabase/functions/agente-whatsapp/index.ts: mover_lead ganha motivo_perda (enum da lista) e motivo_perda_outro, recusa perdido sem motivo antes de ir ao banco e continua repassando a mensagem 23514
- [ ] mover_lead para fechado responde que a operação fica na bandeja Do funil de Operações
- [ ] Publicar a agente-whatsapp pelo MCP ou pela CLI, conferindo antes o diff: a v15 publicada é mais velha que o repositório

Arquivos: `src/lib/crm.ts`, `src/lib/crm-store.ts`, `supabase/functions/agente-whatsapp/index.ts`

##### F4.5 Mostrar as travas no quadro e no diálogo

Front-end · 2 h · prazo seg 19/10

- [ ] FunilPage.tsx, soltarLead: sai o leadTemOperacao (a regra agora é do banco) e, quando moverLead devolve 23514, abre o diálogo de faltas (hoje coletaPendente) com o nome da etapa de destino
- [ ] abas-do-negocio.ts: ABA_DO_CAMPO ganha os nomes novos (responsável e data conferida em negocio; orçamento, opção, faixa, proposta final e aceite em orcamento; endereço, horário de término, CPF ou CNPJ e e-mail em evento)
- [ ] Preencher agora abre o LeadForm na aba da primeira falta; falta de agenda oferece abrir a agenda do F3
- [ ] Para dono e admin da equipe (use-membership.ts: !isMember ou isTeamAdmin), botão Destravar com justificativa, com AreaTexto obrigatória
- [ ] Diálogo de perda: texto obrigatório quando o motivo é Outro, Sem retorno explicado por InfoDica e Desistiu depois do aceite só quando o cartão sai de fechado
- [ ] Cartão fechado arrastado: para gestor, fluxo Cancelar evento com motivo e justificativa e, depois, aviso do que fica em Operações e no Financeiro; para os outros, a mensagem do banco
- [ ] LeadForm.tsx, salvar(): confere motivo e texto do Outro antes de gravar e, no 23514, mostra as faltas e abre a aba certa

Arquivos: `src/pages/crm/FunilPage.tsx`, `src/components/crm/LeadForm.tsx`, `src/components/crm/abas-do-negocio.ts`, `src/hooks/use-membership.ts`, `src/components/InfoDica.tsx`

##### F4.6 Levar o convite de operação a qualquer caminho

Front-end · 1 h · prazo seg 19/10

- [ ] LeadForm.tsx ganha onSalvo(leadId, etapaAntes, etapaDepois); FunilPage.tsx chama ofereceOperacao quando o diálogo leva o negócio para fechado, como já faz no arrasto
- [ ] ofereceOperacao preenche valor_proposta com o preco_final da versão aceita quando existe e, sem ela, com valor_estimado
- [ ] Aba Evento, seção Solicitante: campo CPF ou CNPJ gravando dim_cliente.documento pelo mesmo caminho do e-mail (estado contato e a conferência do que mudou)
- [ ] Atualizar o comentário de deleteOperacao em src/lib/operacoes-store.ts e o texto da bandeja em DoFunilDialog.tsx: excluir a operação não solta mais o cartão; a saída é o cancelamento pelo gestor

Arquivos: `src/components/crm/LeadForm.tsx`, `src/pages/crm/FunilPage.tsx`, `src/lib/operacoes-store.ts`, `src/components/operacoes/DoFunilDialog.tsx`

##### F4.7 Gravar o caminho do Qualificado

Dados · 1,5 h · prazo seg 19/10 · incluída na revisão

- [ ] Colunas fato_lead.caminho (individual, coletiva, visita_espaco, sem_degustacao) e caminho_motivo (corporativo, dispensou, ja_conhece)
- [ ] Trava de negociacao vinda de qualificado: caminho sem_degustacao com versão final enviada
- [ ] Caminho sem_degustacao cria compromisso follow_up Enviar proposta final com prazo de 1 dia útil pelo horário do D3
- [ ] ABA_DO_CAMPO em abas-do-negocio.ts ganha caminho
- [ ] Caso no roteiro do banco e em src/test/travas-do-funil.test.ts
- [ ] Por quê: Qualificado exige o caminho com o motivo e a saída para Negociação pede caminho sem degustação. A primeira subtarefa do F6 procura o campo caminho que nenhum bloco cria.

##### F4.8 Escolher o caminho no diálogo do negócio

Front-end · 1 h · prazo seg 19/10 · incluída na revisão

- [ ] Campo Caminho na aba Negócio de LeadForm.tsx a partir de Qualificado, com Selecao
- [ ] Motivo obrigatório quando é sem degustação
- [ ] O formato sugerido pela política entra no F6
- [ ] Caso em src/test/funil-travas.test.tsx
- [ ] Por quê: Sem tela o caminho não é preenchido e a trava de Negociação barra todo corporativo e todo cliente que já conhece a casa.

##### F4.9 Reabrir o negócio perdido na última etapa

Dados · 1,5 h · prazo seg 19/10 · incluída na revisão

- [ ] Função public.reabrir_lead(_lead_id) que acha em fato_lead_etapa a última etapa_de antes de perdido e move para ela pela trava do destino
- [ ] Limpa motivo_perda e motivo_perda_outro e grava a passagem com usuario_id
- [ ] Botão Reabrir no cartão perdido do FunilPage.tsx e no diálogo
- [ ] A sdr-entrada do S1 usa a mesma função, só quando a última etapa é novo, proposta ou qualificado
- [ ] Caso no roteiro do banco
- [ ] Por quê: Perdido: o lead que volta a escrever reabre na última etapa, com ficha e orçamentos. Nenhum bloco cria o caminho de volta. O S1 só diz que a conversa volta para a IA.

##### F4.10 Pedir a data de reativação no Adiou o evento

Dados · 1 h · prazo seg 19/10 · incluída na revisão

- [ ] Coluna fato_lead.reativar_em (date), exigida pela trava quando o motivo é Adiou o evento
- [ ] Ao gravar, cria compromisso follow_up com origem cadencia na data, para o responsável
- [ ] Campo Reativar em no diálogo de perda do FunilPage.tsx e do LeadForm.tsx
- [ ] A regra de Sem retorno aceita data desejada já passada no lugar dos 15 dias
- [ ] Por quê: Perdido: Adiou o evento pede data de reativação, que vira tarefa do responsável. A data que passou libera o Sem retorno. Nenhum bloco faz.

##### F4.11 Pedir aprovação do gestor para desconto acima do limite

Dados · 2 h · prazo ter 20/10 · incluída na revisão

- [ ] Colunas fato_orcamento.desconto_pct, desconto_aprovado_por (public.usuario), desconto_aprovado_em e concorrente_citado
- [ ] Coluna crm_config_comercial.desconto_max_pct com padrão da página a combinar com o dono
- [ ] Gatilho recusa passar a versão para enviado com desconto acima do limite sem aprovação, com errcode 23514
- [ ] RPC public.aprovar_desconto(_orcamento_id) só com private.e_gestor_crm()
- [ ] Botão Aprovar desconto na aba Orçamento para dono e admin_equipe
- [ ] Por quê: Negociação, O sistema cobra: desconto acima do limite pede aprovação do dono. Desejável: desconto concedido, quem aprovou e concorrente citado. Nenhum bloco faz.

##### F4.12 Testar as travas e ensaiar cada destino

Teste técnico · 1,5 h · prazo ter 20/10

- [ ] src/test/travas-do-funil.test.ts (novo): MOTIVOS_PERDA igual à lista da migração, faltasDaTrava lê a mensagem do banco, etapaExigeColeta igual ao reforço e a migração tem o gatilho de insert e update, os revokes e os grants das RPCs
- [ ] src/test/funil-travas.test.tsx (novo): erro 23514 abre o diálogo com as faltas, Outro sem texto não salva, gestor vê Destravar e editor não
- [ ] Rodar src/test/ficha-do-lead.test.ts e src/test/lead-form-ficha.test.tsx sem mudar o comportamento dos 8 campos
- [ ] Roteiro no banco entre begin e rollback, com set role authenticated e request.jwt.claims: cada destino barrado e depois liberado, fechado para qualificado barrado até para o dono, cancelar_fechado recusado para editor e aceito para admin_equipe com a justificativa gravada
- [ ] No mesmo roteiro: insert em fechado aceito (caminho de Operações), chave de serviço sem destravar e negócio anterior à data de corte cobrado só pelos 8 campos
- [ ] npm test, npm run typecheck, npm run lint e npm run build sem erro

Arquivos: `src/test/travas-do-funil.test.ts`, `src/test/funil-travas.test.tsx`, `src/test/ficha-do-lead.test.ts`, `src/test/lead-form-ficha.test.tsx`

##### F4.13 Publicar e conferir com o dono

Validação interna · 1 h · prazo ter 20/10

- [ ] Ordem: migração pelo MCP supabase, depois o front na Vercel (commit com autor 304929164+regratech@users.noreply.github.com) e por fim a agente-whatsapp
- [ ] Com o dono, passar um negócio de demonstração por todas as etapas e ler cada mensagem de trava
- [ ] Conferir os 11 fechados de hoje: continuam fechados e não voltam (a limpeza fica no F7)
- [ ] Conferir o negócio destravado na TrilhaDeEtapas da ficha do cliente, com quem destravou e a justificativa
- [ ] Atualizar a memória ficha-do-lead com a trava por destino

Arquivos: `src/pages/crm/ClienteDetalhePage.tsx`

#### Critérios de aceite

- [ ] Nenhum caminho (arrasto, diálogo, agente ou SQL como authenticated) põe o negócio numa etapa sem a trava dela; o banco devolve 23514 com a lista do que falta
- [ ] Cardápio e orçamento exige os 8 campos, responsável, data conferida e orçamento registrado
- [ ] Qualificado exige opção escolhida e faixa aceita; Degustação ou visita exige compromisso confirmado na agenda ou inscrição na coletiva
- [ ] Negociação exige versão final enviada e, vindo de Degustação ou visita, enviada depois do compromisso realizado
- [ ] Fechado exige aceite de versão final, dados do contrato e horário de término; o negócio criado em Operações continua nascendo fechado e a encomenda fecha só com o pedido aceito
- [ ] Perdido sem motivo, Outro sem texto e Sem retorno sem follow up final são recusados pelo banco
- [ ] Fechado não volta para etapa aberta; só dono ou admin da equipe cancela, levando a perdido com motivo e justificativa
- [ ] Destravar grava justificativa, destravado e usuario_id em fato_lead_etapa
- [ ] Quadro e diálogo mostram a mesma lista que o banco devolve e abrem a aba certa
- [ ] O convite de operação e faturamento aparece ao fechar pelo quadro e pelo diálogo
- [ ] O agente pede motivo ao marcar perdido e repassa a mensagem da trava
- [ ] npm test, typecheck, lint e build passam

#### Riscos

- Trava demais faz o time preencher qualquer coisa ou voltar para a planilha; o destravar com justificativa e as mensagens curtas são a válvula
- Os nomes do F3 e do D1 podem mudar; a função da trava só pode ser escrita depois deles
- Sem o P1, um membro pode se promover a dono em public.usuario (policy tenant_isolation para tudo) e passar pelo destravar e pelo cancelar
- Os 13 negócios no meio do funil travam se o F1b não entregar a versão 1 ou a data de corte
- A degustação coletiva com vários negócios só chega no F6; até lá a inscrição é um compromisso do tipo coletiva por negócio e a trava de visita precisa ser revista no F6
- Publicar a agente-whatsapp sobe junto mudanças do repositório que nunca foram ao ar (a v15 é de 17/08/2026); o agente está desligado, mas o diff precisa ser lido
- Chamada pela chave de serviço tem auth.uid() nulo: toda regra de papel precisa tratar esse caso como não gestor
- Os 11 fechados sem operação ficam presos em fechado e excluir a operação deixa de soltar o cartão, o que muda o texto da bandeja Do funil

---

### F5 · Tempo parado e follow up

- **Nome no ClickUp:** Funil · F5 Tempo parado e follow up
- **Prioridade:** Alta · **Estimativa:** 2,5 dias (17,5 h)
- **Data inicial:** ter 20/10/2026 · **Prazo:** qui 22/10/2026
- **Percurso:** Criação de fluxo → Dados → Construção → Front-end → Teste técnico → Validação interna → Finalizado
- **Depende de:** F3 Agenda comercial · D3 Configuração por buffet · F2 Orçamento com versões
- **Precisa de fora:**
  - Decisão 4 (cadência): D+1, D+3 e D+7 em Novo lead e Cardápio e orçamento; D+1, D+5 e D+10 em Qualificado e Negociação; primeiro toque antes de 24h
  - Decisão 7 (etapas iguais para todos): os números de limite vêm da configuração por buffet do D3
  - S1 (agente fase A) para a primeira resposta ter dado real; antes disso o relógio fica pronto e vazio

**Objetivo.** Mostrar no cartão há quanto tempo o negócio está parado e sem contato pelos limites de cada etapa. A cadência de follow up passa a nascer e sumir sozinha na agenda do responsável, com o texto pronto para enviar pelo WhatsApp.

**Entrega.** Cartão com dois relógios e o selo sem próximo passo, seção Sem próximo passo na tela Hoje, follow ups da cadência criados e cancelados pelo banco com rascunho e link wa.me, aba Histórico no diálogo do negócio e o resumo diário lendo os mesmos limites, tudo publicado.

**Por que 2,5 dias.** Ajustado na revisão. Entram validade, prazo do sob medida, ajuste pedido e data passada nos relógios (2 h), a visão Por responsável da agenda (1 h) e os feriados em dim_tempo (0,5 h). Sai a repetição dos limites padrão que já estão no F1 e no D3. O bloco fica em 17,5 h.

**Atenção ao construir**

- Os limites padrão, a metade para corporativo e encomenda e o corte com evento a menos de 30 dias já estão no F1 e no D3: aqui ficam só os gatilhos, o cancelamento e os textos do rascunho.
- crm_horas_uteis e a soma de dias úteis nascem aqui (o F7 usa); linkWhatsappComTexto também (o F6 e o F8 usam).
- dim_tempo já existe de 2026 a 2030 com eh_feriado toda falsa: basta preencher.
- Nova aba Histórico no diálogo do negócio: atualizar src/test/lead-form-ficha.test.tsx.

#### Subtarefas

##### F5.1 Fechar os limites e a cadência padrão

Criação de fluxo · 1 h · prazo ter 20/10

- [ ] Padrões por etapa até o D3 ter valor: Novo lead 1 e 3 dias; Cardápio e orçamento 2 e 7 dias sem contato; Qualificado 2 e 5 dias sem compromisso; Negociação 3 e 10 dias sem contato; Degustação ou visita pausado até a data
- [ ] Limites de corporativo e encomenda (sugestão: metade do social) e o corte pela metade com evento a menos de 30 dias
- [ ] Horário comercial padrão das horas úteis quando o D3 não tiver o do buffet (sugestão: segunda a sexta das 9h às 18h e sábado das 9h às 13h, fuso -03:00)
- [ ] Gatilhos da cadência: negócio criado em novo, versão preliminar enviada, entrada em qualificado, versão final enviada e não compareceu
- [ ] Quando cancela: interação com cliente respondeu, troca de etapa e Perdido (que cancela também os presenciais)
- [ ] Textos padrão do rascunho para o follow up 1, 2 e final de cada gatilho, conferidos nas regras de escrita e aprovados pelo dono

Arquivos: `docs/FUNIL.md (seção Tempo parado)`

##### F5.2 Gravar último contato e autor da interação

Dados · 1 h · prazo ter 20/10

- [ ] Migração supabase/migrations/<AAAAMMDDhhmmss>_tempo_parado.sql: fato_lead.ultimo_contato_em timestamptz, preenchida com o max(ocorrida_em) de crm_interacao do negócio ou com criado_em
- [ ] fato_lead.primeira_mensagem_em e primeira_resposta_em, vazias até o S1 gravar
- [ ] crm_interacao.cliente_respondeu boolean not null default false
- [ ] Gatilho em crm_interacao: BEFORE INSERT preenche usuario_id pelo auth.uid() em public.usuario quando vier vazio; AFTER INSERT com lead_id atualiza fato_lead.ultimo_contato_em
- [ ] crm_dar_baixa com status realizado também atualiza ultimo_contato_em
- [ ] Conferir que public.crm_lead_touch só mexe em etapa_alterada_em na troca de etapa e não por causa do último contato

Arquivos: `supabase/migrations/<AAAAMMDDhhmmss>_tempo_parado.sql (novo)`, `supabase/migrations/20260803121000_crm_clientes_fornecedores.sql (crm_lead_touch e crm_interacao)`

##### F5.3 Calcular a situação de cada negócio no banco

Dados · 2 h · prazo qua 21/10

- [ ] Função public.crm_horas_uteis(_empresa, _de, _ate) lendo o horário comercial do D3, com o padrão da subtarefa 1 quando não houver
- [ ] Função public.crm_situacao_leads(_empresa uuid default null) security invoker que devolve por negócio aberto: dias_na_etapa, dias_sem_contato, nivel_etapa e nivel_contato (ok, atencao, critico), pausado, sem_proximo_passo e horas_sem_primeira_resposta
- [ ] Limites lidos da configuração por etapa e tipo de funil do D3, caindo nos padrões da tabela de etapas do F1; data_desejada a menos de 30 dias corta pela metade
- [ ] Pausa só com compromisso futuro confirmado de tipo degustacao_individual, degustacao_coletiva, visita_espaco ou reuniao com meio presencial; follow_up nunca pausa
- [ ] Sem próximo passo: nenhum compromisso solicitado ou confirmado com inicio no futuro
- [ ] Revoke de public e anon e grant para authenticated e service_role
- [ ] Ensaiar com três casos: casamento a 12 meses, corporativo a 20 dias e negócio com degustação marcada

Arquivos: `supabase/migrations/<AAAAMMDDhhmmss>_tempo_parado.sql`

##### F5.4 Criar e cancelar a cadência sozinha

Dados · 2 h · prazo qua 21/10

- [ ] Coluna crm_compromisso.cadencia_gatilho (novo_lead, orcamento_enviado, qualificado, proposta_final_enviada, nao_compareceu) e índice único parcial para não duplicar o mesmo follow up pendente
- [ ] Função public.crm_criar_cadencia(_lead, _gatilho) que cria os follow ups 1, 2 e final com origem cadencia, meio whatsapp, responsável do negócio (ou o dono) e o primeiro antes de 24h dentro do horário comercial
- [ ] Gatilhos: insert em fato_lead na etapa novo, entrada em qualificado e versão de fato_orcamento passando para enviado (fase preliminar ou final, criada no F2)
- [ ] Cancelar os pendentes da cadência quando entra interação com cliente_respondeu e quando o negócio troca de etapa; em perdido cancelar todos os pendentes do negócio
- [ ] Ensaiar: enviar versão cria três follow ups; interação com resposta cancela; mover para perdido cancela também a degustação marcada

Arquivos: `supabase/migrations/<AAAAMMDDhhmmss>_tempo_parado.sql`, `supabase/schema.sql (fato_orcamento, conferir o que o F2 mudou)`

##### F5.5 Mostrar os relógios e o selo no cartão

Front-end · 2 h · prazo qua 21/10

- [ ] Hook useSituacaoLeads em src/hooks/use-crm.ts lendo crm_situacao_leads com o empresaFiltro
- [ ] No Cartao de src/pages/crm/FunilPage.tsx, trocar o relógio único (DIAS_ALERTA = 7) pelos chips Na etapa Nd e Sem contato Nd, cada um em âmbar ou vermelho pelo nível
- [ ] Relógio pausado em cinza quando há degustação ou visita marcada; Sem próximo passo em vermelho na linha criada no F3
- [ ] Seção Sem próximo passo na tela Hoje (AgendaPage) do mais parado para o menos parado, com o botão Agendar
- [ ] Cronômetro de Pedidos da IA passa a contar horas úteis por src/lib/horas-uteis.ts (novo), espelho da função do banco
- [ ] Altura do cartão continua fixa; conferir em 375 px

Arquivos: `src/hooks/use-crm.ts`, `src/pages/crm/FunilPage.tsx`, `src/pages/crm/AgendaPage.tsx`, `src/lib/horas-uteis.ts (novo)`

##### F5.6 Preparar o rascunho e o link do WhatsApp

Construção · 1,5 h · prazo qua 21/10

- [ ] src/lib/follow-up.ts (novo): rascunhoPadrao(gatilho, seq, primeiro nome, tipo de evento) com os textos da subtarefa 1, usado quando crm_compromisso.rascunho está vazio
- [ ] linkWhatsappComTexto(telefone, texto) em src/lib/telefone.ts no formato https://wa.me/<dígitos>?text=<texto codificado>, reaproveitando telefoneEmDigitos e telefoneValido
- [ ] Botão Enviar pelo WhatsApp no follow up da Hoje e da aba Agenda, com o texto editável antes de abrir
- [ ] Depois de abrir, perguntar se enviou; no sim, dar baixa como realizado e registrar interação whatsapp com lead_id
- [ ] O sistema só abre o link e quem envia é a pessoa; nada sai sozinho pelo número do buffet

Arquivos: `src/lib/follow-up.ts (novo)`, `src/lib/telefone.ts`, `src/components/crm/BaixaRapida.tsx`, `src/pages/crm/AgendaPage.tsx`

##### F5.7 Trazer a linha do tempo para o diálogo do negócio

Front-end · 2 h · prazo qui 22/10

- [ ] Tirar TrilhaDeEtapas de src/pages/crm/ClienteDetalhePage.tsx para src/components/crm/LinhaDoTempo.tsx (novo), usada nas duas telas
- [ ] Aba Histórico no diálogo do negócio (AbaLead 'historico') juntando fato_lead_etapa (listarEtapasDoLead), crm_interacao por lead_id e crm_compromisso do negócio em ordem de data; as versões de fato_orcamento entram se o F2 já estiver no ar
- [ ] Registrar interação dentro da aba com tipo, descrição e cliente respondeu, gravando lead_id, cliente_id e usuario_id
- [ ] Na aba Histórico do cliente (AbaHistorico), gravar usuario_id e deixar escolher o negócio para preencher lead_id

Arquivos: `src/components/crm/LinhaDoTempo.tsx (novo)`, `src/components/crm/LeadForm.tsx`, `src/components/crm/abas-do-negocio.ts`, `src/pages/crm/ClienteDetalhePage.tsx`, `src/lib/crm-store.ts`

##### F5.8 Unificar o resumo diário com os limites

Construção · 1 h · prazo qui 22/10

- [ ] Em supabase/functions/whatsapp-notificacoes/index.ts, secaoLeadsParados passa a chamar crm_situacao_leads(_empresa) e listar só o nível crítico
- [ ] DIAS_LEAD_PARADO_PADRAO e o dias_lead_parado do jsonb notificacoes deixam de valer; deixar isso num comentário
- [ ] Texto novo: quantos negócios passaram do limite da etapa, com os nomes e o responsável
- [ ] Publicar a função pelo MCP supabase (deploy_edge_function) e conferir a versão nova em list_edge_functions

Arquivos: `supabase/functions/whatsapp-notificacoes/index.ts`

##### F5.9 Levar validade, prazo e data passada aos relógios

Dados · 2 h · prazo qui 22/10 · incluída na revisão

- [ ] crm_situacao_leads devolve o prazo do sob medida (versão a_enviar com prazo_envio_em): vence hoje em atenção, vencido em crítico
- [ ] Validade vencendo em 2 dias em atenção e vencida sem contato em crítico
- [ ] Coluna fato_lead.ajuste_pedido_em gravada pelo botão Registrar pedido de ajuste e limpa na versão nova: 1 dia útil sem versão em atenção, 3 em crítico
- [ ] sugere_perdido quando data_desejada passou em Brasília com negócio aberto; selo Data passou no cartão abre o diálogo de perda
- [ ] Chip A enviar até 14h no cartão de Cardápio e orçamento e follow up automático 2 dias antes da validade
- [ ] Por quê: Etapas 2 e 5 põem o prazo do sob medida, a validade e o ajuste sem versão nos limites. A página promete o prazo correndo no cartão, o aviso 2 dias antes da validade e a sugestão de Perdido quando a data passou. O F5 mede só etapa e contato.

##### F5.10 Construir a visão Por responsável

Front-end · 1 h · prazo qui 22/10 · incluída na revisão

- [ ] Visão nova em AgendaPage.tsx só para dono e admin_equipe
- [ ] Por pessoa: compromissos da semana, atrasados, follow ups vencidos e negócios sem próximo passo (crm_situacao_leads)
- [ ] Clique abre a lista filtrada
- [ ] No celular, cartões em uma coluna
- [ ] Por quê: Telas da agenda: Por responsável, carga e atrasos de cada um, para o gestor. O F3 tem Hoje, Semana, Pedidos da IA e Lista.

##### F5.11 Marcar os feriados nacionais

Dados · 0,5 h · prazo qui 22/10 · incluída na revisão

- [ ] Preencher dim_tempo.eh_feriado com os feriados nacionais de 2026 a 2030 (hoje 1826 dias e nenhum marcado)
- [ ] crm_horas_uteis e a soma de dias úteis pulam eh_feriado
- [ ] Feriado municipal fica como data bloqueada do D1
- [ ] Por quê: F5 e S4 dão como risco que feriado conta como dia útil por falta de cadastro, mas dim_tempo já existe com a coluna eh_feriado.

##### F5.12 Testar tempo parado e cadência

Teste técnico · 1 h · prazo qui 22/10

- [ ] src/test/tempo-parado.test.ts (novo): corte pela metade abaixo de 30 dias, follow up não pausa, degustação pausa e de sexta 17h a segunda 10h dão 2 horas úteis
- [ ] Os padrões de limite e de cadência do TS batem com os números da migração e a migração não tem travessão
- [ ] rascunhoPadrao sem travessão e com o primeiro nome; linkWhatsappComTexto codifica acento e quebra de linha
- [ ] src/test/linha-do-tempo.test.tsx (novo): a aba mostra etapa, interação e compromisso na ordem certa
- [ ] npm test, npm run typecheck e npm run build

Arquivos: `src/test/tempo-parado.test.ts (novo)`, `src/test/linha-do-tempo.test.tsx (novo)`

##### F5.13 Conferir com o dono e publicar

Validação interna · 0,5 h · prazo qui 22/10

- [ ] Aplicar a migração pelo MCP supabase e rodar crm_situacao_leads no buffet de demonstração
- [ ] Dono confere no quadro que os alertas batem com o que ele esperaria e que o resumo lista os mesmos negócios
- [ ] Commit com o autor regratech noreply, push na master e deploy Ready na Vercel

#### Critérios de aceite

- [ ] O cartão mostra dias na etapa e dias sem contato, cada um com atenção e crítico pelos limites do D3; evento a menos de 30 dias corta os limites pela metade
- [ ] Registrar interação no negócio zera o relógio sem contato e não mexe no da etapa
- [ ] Degustação ou visita confirmada no futuro pausa o relógio; follow up futuro não pausa
- [ ] Negócio aberto sem compromisso futuro mostra Sem próximo passo e aparece na tela Hoje do mais parado para o menos parado
- [ ] Enviar uma versão do orçamento cria os follow ups 1, 2 e final pela cadência da etapa, com o primeiro antes de 24h
- [ ] Interação marcada com cliente respondeu cancela os follow ups pendentes da cadência; trocar de etapa troca a cadência; ir para Perdido cancela todos os pendentes
- [ ] O botão Enviar pelo WhatsApp abre o wa.me com o texto padrão sem travessão. Nada sai sem a pessoa enviar
- [ ] O diálogo do negócio tem a aba Histórico com etapas, interações e compromissos em ordem
- [ ] Toda interação nova grava lead_id e usuario_id, também pela tela do cliente
- [ ] O resumo diário lista os mesmos negócios que o quadro marca como crítico
- [ ] A primeira resposta só aparece quando há primeira mensagem registrada e conta em horas úteis

#### Riscos

- A cadência do envio depende do status enviado de fato_orcamento criado no F2; sem o F2 publicado só a cadência por etapa funciona
- Se toda interação cancelasse a cadência, o próprio follow up 1 enviado cancelaria o 2 e o final; por isso só cancela a interação marcada com cliente respondeu
- Limites apertados acendem todos os cartões e o time passa a ignorar o alerta; os padrões precisam do sim do dono antes de publicar
- A primeira resposta só tem dado quando o agente (S1) gravar a primeira mensagem; até lá o relógio existe e fica vazio
- O resumo diário sai pelo número central, hoje desconectado; publicar a função não garante que alguém receba
- Horas úteis não contam feriado, então um pedido na véspera de feriado aparece atrasado

---

### R1 · Teste integrado e publicação da primeira entrega

- **Nome no ClickUp:** Funil · R1 Teste integrado e publicação da primeira entrega
- **Prioridade:** Alta · **Estimativa:** 1 dia (7 h)
- **Data inicial:** sex 23/10/2026 · **Prazo:** sex 23/10/2026
- **Percurso:** Briefing & Planejamento → Dados → Teste técnico → Validação interna → Finalizado
- **Depende de:** F1 Etapas na ordem nova · F1b Negócios que já estão no funil · D1 Disponibilidade da data · D2 Distribuição do responsável · D3 Configuração por buffet · F2 Orçamento com versões · F3 Agenda comercial · F4 Travas no banco · P1 Permissão de papéis · F5 Tempo parado e follow up
- **Precisa de fora:**
  - Decisão 9 (valores da coluna Status do controle de orçamentos)
  - Decisão 11 (o que entra na primeira entrega), para conferir o escopo publicado
  - Gestor disponível por cerca de 1 hora para a apresentação
  - Contas de teste de cada papel (dono, admin_equipe, editor e leitura) no buffet de demonstração

**Objetivo.** Provar de ponta a ponta que etapas, travas, agenda e follow up funcionam juntos, publicar a primeira entrega com rollback pronto e apresentar ao gestor, fechando o mapeamento da coluna Status.

**Entrega.** Primeira entrega no ar na Vercel com o roteiro de teste rodado e anotado, rollback ensaiado, telas novas conferidas nas regras de escrita, apresentação feita ao gestor e a coluna Status da planilha de orçamentos mapeada para etapas e itens de checklist.

**Por que 1 dia.** Cabe em 1 dia porque cada bloco já foi publicado e testado sozinho. Aqui entram o teste cruzado, a conferência das migrações, a publicação e a apresentação. Se o roteiro achar falha de trava, a correção vira tarefa do bloco dono e fica fora deste dia.

#### Subtarefas

##### R1.1 Escrever o roteiro de ponta a ponta

Teste técnico · 1 h · prazo sex 23/10

- [ ] Roteiro em docs/FUNIL.md (seção Roteiro de teste) com um caso por trava: saída de Novo lead (8 campos, responsável, data conferida e orçamento registrado), Cardápio e orçamento (opção escolhida e valor aceito), Qualificado (caminho e compromisso confirmado ou proposta final), Degustação ou visita (baixa, leitura e proposta final depois) e Negociação (aceite e dados do contrato)
- [ ] Casos de Fechado: não volta por nenhum caminho, convite de operação no quadro e no diálogo, exceção da operação criada em Operações
- [ ] Casos de Perdido: motivo obrigatório no banco, Outro com texto, Sem retorno só depois do follow up final e de 15 dias, pendentes cancelados
- [ ] Atalhos: corporativo de Cardápio e orçamento para Negociação, encomenda para Fechado e já conhece a casa de Qualificado para Negociação
- [ ] Destravar com justificativa pelo dono e pelo admin_equipe, gravada em fato_lead_etapa; editor e leitura não destravam; membro não se promove a dono (P1)
- [ ] Agenda e tempo parado: conflito, confirmar e não compareceu, baixa encadeada, cadência criada e cancelada, relógios e selo
- [ ] Data ocupada (D1), distribuição do responsável (D2), limites do buffet (D3) e os 13 negócios revistos com a data de corte (F1b)

Arquivos: `docs/FUNIL.md`

##### R1.2 Rodar o roteiro no buffet de demonstração

Teste técnico · 2 h · prazo sex 23/10

- [ ] Rodar cada caso com a conta do papel certo e anotar passou ou falhou, com print
- [ ] Conferir as mesmas travas pelo arrasto no quadro, pelo diálogo do negócio e por update direto no banco (MCP execute_sql dentro de transação com rollback)
- [ ] Conferir no celular (375 px) o quadro, a tela Hoje e a baixa em 2 toques
- [ ] Cada falha de trava vira tarefa no ClickUp no bloco dono, com o passo que falhou

Arquivos: `supabase/seeds/crm_demo.sql`, `supabase/seeds/crm_demo_marina.sql`

##### R1.3 Rodar os testes automáticos e o build

Teste técnico · 0,5 h · prazo sex 23/10

- [ ] npm test com todos os arquivos de src/test passando, inclusive ficha-do-lead.test.ts com a ordem nova das etapas
- [ ] npm run typecheck e npm run lint sem erro novo
- [ ] npm run build sem erro

Arquivos: `package.json`, `vitest.config.ts`

##### R1.4 Conferir migrações e rollback

Dados · 1 h · prazo sex 23/10

- [ ] Comparar list_migrations do MCP supabase com a pasta supabase/migrations: todas as da primeira entrega aplicadas e na ordem dos blocos
- [ ] Conferir que existem os ROLLBACK-*.sql das mudanças arriscadas (ordem das etapas, travas do F4, agenda e cadência) e ensaiar cada um em transação com rollback
- [ ] get_advisors de segurança sem alerta novo: RLS ligado em crm_compromisso e crm_compromisso_remarcacao e funções com search_path fixo
- [ ] list_edge_functions com whatsapp-notificacoes e agente-whatsapp na versão esperada

Arquivos: `supabase/migrations/`, `supabase/migrations/ROLLBACK-20260903120000_guru.sql (modelo)`

##### R1.5 Conferir as regras de escrita nas telas novas

Validação interna · 0,5 h · prazo sex 23/10

- [ ] Procurar o travessão (caractere U+2014) nos textos de src/pages/crm, src/components/crm, src/lib/agenda.ts, src/lib/follow-up.ts e nas migrações novas
- [ ] Maiúscula só na primeira palavra em títulos, abas, botões e chips (Sem próximo passo, Pedidos da IA)
- [ ] Acento em tudo e nenhuma vírgula antes do e
- [ ] Explicação em InfoDica, filtros em FiltroDropdown e título só no cabeçalho por src/lib/page-title.ts

Arquivos: `src/pages/crm/`, `src/components/crm/`, `src/lib/page-title.ts`

##### R1.6 Publicar a primeira entrega

Validação interna · 0,5 h · prazo sex 23/10

- [ ] git status limpo em C:\dev\sistema-regra3, sem arquivos __harness_* e sem trabalho de outro assunto misturado
- [ ] Commit com autor Regra 3 <304929164+regratech@users.noreply.github.com> e push na master
- [ ] Deploy Ready na Vercel e conferência rápida em produção: Funil, Agenda e diálogo do negócio
- [ ] Anotar no ClickUp a data, o commit e as versões das Edge Functions

Arquivos: `docs/DEPLOY.md`

##### R1.7 Apresentar ao gestor e mapear a coluna Status

Briefing & Planejamento · 1,5 h · prazo sex 23/10

- [ ] Mostrar o funil novo seguindo o roteiro: um casamento do primeiro contato ao Fechado e um corporativo pelo atalho
- [ ] Pedir os valores que ele usa hoje na coluna Status do controle de orçamentos e ligar cada um a uma etapa ou a um item de checklist (decisão 9)
- [ ] Registrar o mapa em docs/FUNIL.md e abrir tarefa para o F10 quando um valor não tiver lugar
- [ ] Anotar as decisões ainda sem resposta, que seguem a recomendação da página
- [ ] Levar os ajustes pedidos para a lista Briefing & Planejamento do piloto (F10)

Arquivos: `docs/FUNIL.md`

#### Critérios de aceite

- [ ] O roteiro foi rodado inteiro com passou ou falhou anotado em cada caso. Cada falha virou tarefa no bloco dono
- [ ] npm test, typecheck e build passam
- [ ] list_migrations bate com a pasta e está na ordem. O rollback de cada mudança arriscada foi ensaiado
- [ ] Deploy Ready na Vercel com o autor regratech e as telas novas conferidas em produção no celular
- [ ] Nenhum travessão nas telas novas e títulos com maiúscula só na primeira palavra
- [ ] O gestor viu o funil e a coluna Status está mapeada e registrada em docs/FUNIL.md

#### Riscos

- A cópia de trabalho em C:\dev\sistema-regra3 tem hoje mudanças sem commit (equipe do evento e arquivos __harness_*); publicar sem separar leva código que não foi testado junto
- Falha de trava achada no roteiro não se corrige dentro do dia: atrasa a publicação ou sai com a trava desligada e registrada
- O gestor pode não saber listar na hora os valores da coluna Status; sem a decisão 9 o time lê o funil novo sem ponte com a planilha
- Commit sem o autor regratech é bloqueado pela Vercel (Deployment Blocked)
- As passagens antigas de fato_lead_etapa estão na ordem velha e distorcem a conversão se a data de corte do F1b não estiver aplicada

---

## Segunda parte: degustação, Fechado, cardápios, números e piloto

14 dias úteis, de seg 26/10/2026 a seg 30/11/2026.

### F6 · Degustação ligada ao negócio

- **Nome no ClickUp:** Funil · F6 Degustação ligada ao negócio
- **Prioridade:** Normal · **Estimativa:** 3,5 dias (23,5 h)
- **Data inicial:** seg 26/10/2026 · **Prazo:** qui 29/10/2026
- **Percurso:** Briefing & Planejamento → Criação de fluxo → Dados → Construção → Front-end → Teste técnico → Validação interna → Finalizado
- **Depende de:** F2 Orçamento com versões · F3 Agenda comercial · F4 Travas no banco · F5 Tempo parado e follow up · D3 Configuração por buffet
- **Precisa de fora:**
  - Decisão 3: quem tem direito à degustação individual e se ela é cobrada
  - Decisão 8: o que fazer com o lead frio depois da degustação
  - Canais do buffet piloto para o convite da coletiva (Instagram, e-mail ou lista de transmissão)
  - Cardápio servido na coletiva do buffet piloto

**Objetivo.** Fazer a degustação acontecer dentro do negócio: confirmar aplica o pacote do método ao compromisso, avisa a cozinha e a baixa registra a leitura comercial. A coletiva vira uma sessão com horários, mesas, vagas e vários negócios inscritos.

**Entrega.** Na agenda, a degustação confirmada mostra o checklist de 30 ou 38 ações com prazo, o pedido à cozinha e o alinhamento de 10 minutos com versão, valor e objeções. A baixa pede a leitura comercial e já cria o próximo passo. A tela da sessão coletiva mostra horários, mesas, inscritos, lista de espera, convite e lembrete. O cartão do funil ganha o selo inscrito na coletiva.

**Por que 3,5 dias.** Ajustado na revisão. Entram a lista das coletivas com vagas na Semana (1,5 h) e os alertas da degustação (véspera, leitura e proposta final, 1 h). O bloco passa de 21 h para 23,5 h.

**Atenção ao construir**

- O lembrete de véspera sai por link, um a um: o teto de 30 follow ups por dia é do S2, que vem depois.
- Usar parametros_do_metodo do F2 para o valor médio de evento (fin_config não é lido por quem só tem CRM).
- O endereço da sessão coletiva vem do D3.
- Não decidir de novo o destino da tela Próximas ações: é do F3.

#### Subtarefas

##### F6.1 Decidir onde o pacote é aplicado

Briefing & Planejamento · 1 h · prazo seg 26/10

- [ ] Registrar a decisão: o pacote é copiado de calendario.action_templates para uma tabela nova no public ligada ao compromisso, sem criar calendario.events
- [ ] Motivo 1: em calendario.events só o dono e o admin_equipe gravam, então o comercial (editor) não conseguiria confirmar uma degustação
- [ ] Motivo 2: em calendario.actions o editor só atualiza a ação cujo responsible é o nome dele. O pacote traz a função (Vendedor, Chef) e não a pessoa
- [ ] Motivo 3: um events de degustação apareceria no Calendário e em Próximas ações de vendas junto das campanhas de marketing
- [ ] Motivo 4: o compromisso do F3 tem hora e isola por empresa_id; o events guarda só a data e isola por user_id
- [ ] O modelo continua um só: o admin edita em Ações padrão e a mudança vale para as próximas degustações, como já vale para os eventos
- [ ] Conferir nas migrações do F2, F3, F4 e D3 os nomes reais da tabela de compromissos, da opção escolhida, do campo caminho e da política de degustação
- [ ] Anotar esses nomes no cabeçalho da migração deste bloco
- [ ] Perguntar ao dono se a tela Próximas ações de vendas passa a se chamar Ações de marketing (src/lib/page-title.ts)

Arquivos: `supabase/migrations/20260922120000_pacotes_degustacao.sql`, `supabase/migrations/20260729200000_multilogin_fase2_papeis_v2_escopo.sql`, `src/lib/supabase-store.ts`, `src/pages/ProximasAcoesPage.tsx`, `src/lib/page-title.ts`

##### F6.2 Desenhar as regras da baixa e da coletiva

Criação de fluxo · 1 h · prazo seg 26/10

- [ ] Confirmar degustação individual ou visita ao espaço move o cartão só quando o negócio está em Qualificado (regra do F3)
- [ ] Realizado exige classificação quente, morno ou frio, objeções e próximo passo com data
- [ ] Quente cria a tarefa de proposta final em até 24h; morno em até 48h
- [ ] Frio volta para Qualificado com follow up em 30 dias (decisão 8)
- [ ] Não compareceu volta para Qualificado com follow up de remarcar
- [ ] Não gostou pede Perdido com o motivo Não gostou da degustação
- [ ] Coletiva: quente recebe contato em até 24h com o próximo passo da própria etapa, morno ganha follow up em 5 dias, frio em 30 dias
- [ ] Coletiva: só quem está em Qualificado vai para Degustação ou visita; os demais ganham o selo inscrito na coletiva
- [ ] Individual abaixo do mínimo da política só com exceção do gestor (dono ou admin_equipe) e justificativa gravada
- [ ] Lembrete de véspera só para quem aceitou na inscrição, enviado por uma pessoa; a IA e o sistema nunca iniciam conversa

Arquivos: `src/lib/degustacao.ts (novo)`

##### F6.3 Criar o checklist da degustação no compromisso

Dados · 2,5 h · prazo seg 26/10

- [ ] Migração supabase/migrations/AAAAMMDDhhmmss_degustacao_no_negocio.sql, ensaiada em transação com rollback antes de aplicar pelo MCP supabase
- [ ] Tabela nova public.compromisso_acao: empresa_id, compromisso_id, sessao_id, bloco, texto, funcao, quando, dias_antes, prazo_em (date), status (pendente, feito, cancelado), resposta, resultado, sort_order, feito_por, feito_em
- [ ] Check de exatamente um entre compromisso_id e sessao_id
- [ ] RLS com as policies do CRM (private.current_empresa_id() e private.pode_editar_crm()) e gatilho public.crm_touch()
- [ ] RPC nova public.aplicar_pacote_degustacao(p_compromisso uuid), security definer: resolve a empresa pela mesma ponte de public.minha_empresa() e recusa compromisso de outro buffet
- [ ] Copiar as ações de calendario.action_templates (relacionamento, Degustação individual ou coletiva) na ordem de sort_order
- [ ] Ler Função e Quando de campos_extras pelos ids fixos das colunas: ae40b484 e 8bfaadf9 na individual, 4f8264f6 e 74dedd57 na coletiva
- [ ] Prazo: data do compromisso em Brasília menos days_to_delivery, com negativo caindo depois da data (mesma conta de computeActionDate em src/lib/store.ts)
- [ ] Gatilho novo AFTER UPDATE OF status na tabela de compromissos do F3: confirmado aplica o pacote uma vez só (coluna nova pacote_aplicado_em)
- [ ] Remarcar recalcula prazo_em das ações pendentes; cancelar marca as pendentes como canceladas
- [ ] Ao confirmar, criar a tarefa de confirmar presença na véspera, na agenda do responsável
- [ ] Revogar EXECUTE da função de gatilho de public, anon e authenticated, como em calendario.acao_valores_do_pacote()

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_degustacao_no_negocio.sql (novo)`, `supabase/migrations/20260922120000_pacotes_degustacao.sql`, `src/lib/supabase-store.ts`, `src/lib/store.ts`

##### F6.4 Criar o pedido à cozinha e a leitura comercial

Dados · 2 h · prazo seg 26/10

- [ ] Tabela nova public.cozinha_pedido: empresa_id, compromisso_id ou sessao_id, lead_id, cardapio, pdf_url, itens (jsonb), pessoas, restricoes (text[]), para_quando (timestamptz), status (pedido, confirmado, pronto, cancelado), criado_por
- [ ] Ao aplicar o pacote individual, criar o pedido com a opção escolhida da versão vigente do F2, as pessoas do compromisso e as restrições de quem vem
- [ ] Itens de public.orcamento_item do tipo cardapio entram no pedido quando existirem; na primeira fase vai o nome do cardápio com o PDF
- [ ] Tabela nova public.degustacao_leitura, única por compromisso_id e lead_id: classificacao (quente, morno, frio), principal_desejo, objecoes, sinal_compra, ajustes_pedidos, proximo_passo, proximo_passo_em, agradecimento_enviado_em
- [ ] Gatilho na baixa: realizado de degustação sem leitura é recusado com mensagem clara (errcode check_violation, como em public.lead_exige_coleta())
- [ ] Ao gravar a leitura, marcar como feitas as ações 29 e 30 do pacote individual (Atualizar CRM e Agendar follow up); a pergunta CRM atualizado deixa de existir
- [ ] Na coletiva, a ação 35 fica feita quando todos os inscritos presentes tiverem leitura
- [ ] Frio devolve o negócio para Qualificado e cria o follow up em 30 dias; quente e morno criam a tarefa de proposta final com prazo de 24h ou 48h
- [ ] RLS e crm_touch nas duas tabelas

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_degustacao_no_negocio.sql (novo)`, `supabase/schema.sql`, `supabase/migrations/20260923140000_ficha_do_lead_reforco.sql`

##### F6.5 Criar a sessão coletiva com vagas e espera

Dados · 3 h · prazo ter 27/10

- [ ] Migração supabase/migrations/AAAAMMDDhhmmss_degustacao_coletiva.sql, ensaiada com rollback
- [ ] Tabela nova public.degustacao_sessao: empresa_id, titulo, data, endereco, responsavel_usuario_id, cardapio_servido, status (planejada, aberta, encerrada, cancelada), pacote_aplicado_em
- [ ] Tabela nova public.degustacao_sessao_horario: sessao_id, inicio e fim (timestamptz), vagas
- [ ] Tabela nova public.degustacao_sessao_mesa: sessao_id, horario_id, nome, lugares, responsavel_usuario_id (o responsável comercial por mesa do checklist)
- [ ] Tabela nova public.degustacao_inscricao: sessao_id, horario_id, mesa_id, lead_id obrigatório, pessoas, restricoes, status (inscrito, confirmado, espera, cancelado, compareceu, nao_compareceu), posicao_espera, aceita_lembrete, canal_lembrete (whatsapp ou email), origem (equipe ou ia)
- [ ] Gatilho BEFORE INSERT: acima das vagas do horário a inscrição entra em espera com a posição
- [ ] Cancelar uma inscrição promove o primeiro da espera daquele horário
- [ ] Inscrição confirmada cria o compromisso de degustação coletiva do negócio (F3) ligado à sessão; o cartão só anda se estava em Qualificado
- [ ] Inscrição de quem ainda não é negócio cria o cliente e o negócio em Novo lead com nome, telefone, tipo de evento, data desejada e horário de preferência
- [ ] Abrir a sessão aplica o pacote coletivo (38 ações) em public.compromisso_acao pela mesma RPC, com prazos contados da data da sessão
- [ ] RLS com as policies do CRM e crm_touch nas quatro tabelas

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_degustacao_coletiva.sql (novo)`

##### F6.6 Escrever as regras em src/lib/degustacao.ts

Construção · 1,5 h · prazo ter 27/10

- [ ] Arquivo novo src/lib/degustacao.ts só com funções puras, para o vitest
- [ ] politicaDaDegustacao(negocio, politica): formato sugerido pela política do D3 (mínimo de convidados ou ticket acima de fin_config.valor_medio_evento), taxa por pessoa e acompanhantes
- [ ] prazoDaAcao(dataDoCompromisso, diasAntes) com a mesma conta de computeActionDate
- [ ] proximoPassoDaLeitura(classificacao, etapa): tipo e prazo do compromisso seguinte
- [ ] textoDoConvite(sessao) e textoDoLembrete(inscricao) pelas regras de escrita, para copiar no Instagram, na lista de transmissão ou no e-mail do buffet
- [ ] Tipos à mão em src/lib/crm.ts: CompromissoAcao, CozinhaPedido, DegustacaoLeitura, DegustacaoSessao, DegustacaoInscricao, mais as listas CLASSIFICACOES_LEITURA e STATUS_INSCRICAO
- [ ] Leitura e gravação em src/lib/crm-store.ts e hooks em src/hooks/use-crm.ts, sempre esperando o empresaId

Arquivos: `src/lib/degustacao.ts (novo)`, `src/lib/crm.ts`, `src/lib/crm-store.ts`, `src/hooks/use-crm.ts`, `src/lib/store.ts`

##### F6.7 Mostrar o checklist e o alinhamento no compromisso

Front-end · 3 h · prazo qua 28/10

- [ ] Componente novo src/components/crm/ChecklistDaDegustacao.tsx: ações por bloco com Função, Quando e prazo na cor de src/lib/acoes-prazo.ts, marcar feito em 1 toque, texto do modelo travado
- [ ] Componente novo src/components/crm/AlinhamentoDaDegustacao.tsx: versão vigente, cardápio escolhido, valor por pessoa, total, validade, objeções já ditas, principal desejo, quem decide e restrições
- [ ] No alinhamento, as 8 perguntas do bloco Alinhamento pré-degustação (10 minutos) com campo de resposta curta gravado em compromisso_acao.resposta
- [ ] Bloco do pedido à cozinha no compromisso: cardápio, itens, pessoas, restrições e status
- [ ] Lista Pedidos da cozinha na agenda do F3, filtrada por data com FiltroDropdown
- [ ] No Qualificado, ao escolher o caminho, mostrar o formato sugerido pela política e as próximas coletivas com vaga
- [ ] Individual fora da política fica bloqueada para o editor, com o motivo num InfoDica
- [ ] No celular, filtros dois por linha e checklist em lista de uma coluna

Arquivos: `src/components/crm/ChecklistDaDegustacao.tsx (novo)`, `src/components/crm/AlinhamentoDaDegustacao.tsx (novo)`, `src/components/InfoDica.tsx`, `src/components/FiltroDropdown.tsx`, `src/lib/acoes-prazo.ts`, `src/components/crm/LeadForm.tsx`

##### F6.8 Pedir a leitura comercial na baixa

Front-end · 1,5 h · prazo qua 28/10

- [ ] Formulário novo src/components/crm/LeituraComercialForm.tsx, aberto pela baixa de degustação da agenda do F3
- [ ] Classificação em 3 botões (quente, morno, frio), principal desejo, objeções, sinal de compra, ajustes pedidos e próximo passo com data
- [ ] Não compareceu e não gostou em 1 toque, já com a próxima ação sugerida por proximoPassoDaLeitura
- [ ] Pós-degustação: botão de agradecimento com o texto pronto e o link do WhatsApp do F5, que grava agradecimento_enviado_em e marca a ação 28
- [ ] Recusa do banco por falta de leitura aparece no toast com o campo que falta

Arquivos: `src/components/crm/LeituraComercialForm.tsx (novo)`, `src/lib/degustacao.ts (novo)`

##### F6.9 Criar a tela da sessão coletiva

Front-end · 2,5 h · prazo qua 28/10

- [ ] Página nova src/pages/crm/SessaoColetivaPage.tsx na rota /crm/coletivas/:id (src/App.tsx), com o título Degustação coletiva em src/lib/page-title.ts
- [ ] Cadastro da sessão: data, endereço, cardápio servido, horários com vagas e mesas com lugares e responsável
- [ ] Inscritos por horário e mesa com a etapa de cada negócio, pessoas, restrições e aceite de lembrete; lista de espera com a posição
- [ ] Inscrever negócio existente pela busca ou pessoa nova, que vira negócio em Novo lead
- [ ] Botão Copiar convite com o texto de textoDoConvite e lista dos e-mails de quem aceitou, para o envio pelo e-mail do buffet
- [ ] Véspera: lista de quem aceitou lembrete com o link do WhatsApp e o texto pronto, dentro do teto diário de follow ups do F5
- [ ] Fim da sessão: leitura rápida por inscrito (classificação, objeção e próximo passo)
- [ ] Checklist das 38 ações com o mesmo ChecklistDaDegustacao
- [ ] Selo inscrito na coletiva na última linha do cartão em src/pages/crm/FunilPage.tsx

Arquivos: `src/pages/crm/SessaoColetivaPage.tsx (novo)`, `src/App.tsx`, `src/lib/page-title.ts`, `src/pages/crm/FunilPage.tsx`

##### F6.10 Listar as coletivas e pôr na Semana

Front-end · 1,5 h · prazo qua 28/10 · incluída na revisão

- [ ] Lista em /crm/coletivas com data, vagas livres, inscritos e o botão Nova sessão
- [ ] SemanaDaAgenda.tsx mostra a sessão com as vagas
- [ ] Botão Inscrever na coletiva no negócio em Qualificado
- [ ] No celular, uma coluna
- [ ] Por quê: O F6 só cria /crm/coletivas/:id e ninguém chega nela. A página põe as coletivas com vagas na Semana.

##### F6.11 Acender os alertas da degustação

Dados · 1 h · prazo qui 29/10 · incluída na revisão

- [ ] crm_situacao_leads com degustação marcada: véspera sem presença confirmada em atenção
- [ ] 24h depois do realizado sem leitura comercial em atenção; 48h sem baixa em crítico
- [ ] 2 dias úteis sem versão final enviada depois do realizado em crítico
- [ ] Ensaio com uma degustação de ontem sem baixa
- [ ] Por quê: Etapa 4, tempo parado: a página define atenção e crítico para véspera, leitura, baixa e proposta final. O F5 só pausa o relógio.

##### F6.12 Testar o pacote no negócio e a coletiva

Teste técnico · 1,5 h · prazo qui 29/10

- [ ] src/test/degustacao-no-negocio.test.ts: prazoDaAcao (ação 1 da individual dois dias antes, ação 28 um dia depois, ação 38 da coletiva sete dias depois), proximoPassoDaLeitura e politicaDaDegustacao
- [ ] Ler a migração como texto (padrão de src/test/pacotes-degustacao.test.ts) e conferir que os ids de Função e Quando da RPC são os da migração 20260922120000
- [ ] src/test/degustacao-coletiva.test.ts: vagas, espera e promoção; textos do convite e do lembrete sem travessão e com acento
- [ ] Roteiro no banco em transação com rollback: confirmar individual cria 30 ações e o pedido à cozinha; confirmar de novo não duplica; remarcar muda os prazos; baixa sem leitura é recusada; frio volta para Qualificado
- [ ] Rodar o roteiro como editor e como gerente; usuário de outro buffet não enxerga nada
- [ ] npm test e npm run lint limpos

Arquivos: `src/test/degustacao-no-negocio.test.ts (novo)`, `src/test/degustacao-coletiva.test.ts (novo)`, `src/test/pacotes-degustacao.test.ts`

##### F6.13 Validar a degustação com o dono e publicar

Validação interna · 1,5 h · prazo qui 29/10

- [ ] No dev server de C:\dev\sistema-regra3, fazer com o dono uma degustação individual de ponta a ponta: confirmar, alinhar, dar baixa com leitura e ver o próximo passo nascer
- [ ] Montar uma coletiva de teste com 2 horários, 3 mesas e 1 inscrito na lista de espera
- [ ] Conferir todo texto novo de tela pelas regras de escrita
- [ ] Aplicar as duas migrações pelo MCP supabase e rodar o advisor
- [ ] Commit com autor 304929164+regratech@users.noreply.github.com, deploy na Vercel e conferência no ar

#### Critérios de aceite

- [ ] Confirmar uma degustação individual de um negócio em Qualificado cria 30 ações em public.compromisso_acao com Função, Quando e prazo contado da data; o cartão vai para Degustação ou visita
- [ ] Confirmar de novo não duplica ações; remarcar recalcula o prazo das pendentes; cancelar marca as pendentes como canceladas
- [ ] Nenhuma ação de degustação aparece no Calendário nem em Próximas ações de vendas
- [ ] O pedido à cozinha nasce com o cardápio da opção escolhida, o número de pessoas e as restrições de quem vem
- [ ] O alinhamento mostra a versão vigente, o valor por pessoa, o total, as objeções e as 8 perguntas
- [ ] O banco recusa baixa como realizado sem classificação, objeções e próximo passo com data
- [ ] Frio volta para Qualificado com follow up em 30 dias; não compareceu volta com follow up de remarcar; não gostou pede Perdido
- [ ] Na coletiva, a inscrição acima das vagas do horário entra em espera e o cancelamento promove o primeiro da fila
- [ ] Inscrito em Qualificado vai para Degustação ou visita; inscrito em outra etapa fica onde está e ganha o selo
- [ ] O lembrete de véspera lista só quem aceitou e nada sai sozinho pelo número do buffet
- [ ] O editor não marca individual fora da política; o gestor abre a exceção com justificativa
- [ ] npm test passa

#### Riscos

- As tabelas do F2 e do F3 ainda vão nascer; se os nomes mudarem, os joins da migração mudam junto
- O pacote passa a rodar em dois lugares (Calendário para marketing e compromisso para venda); quem mexe no modelo precisa saber que a mudança vale só para as próximas degustações
- Chef com papel leitura não consegue marcar a ação dele, porque private.pode_editar_crm() exclui esse perfil; conferir o papel da cozinha no piloto
- Lembrete para muitos inscritos pode virar envio em massa pelo número do buffet; por isso sai por link, um a um, dentro do teto do F5
- Inscrição de gente nova cria negócio em Novo lead sem os 8 campos e pode encher o funil de cartões incompletos
- Na fase D do agente (S4) a confirmação chega sem usuário logado; a RPC vai precisar aceitar a Edge Function com a empresa explícita
- A taxa de degustação fica registrada no compromisso e não vira lançamento no Financeiro

---

### F7 · Fechado completo

- **Nome no ClickUp:** Funil · F7 Fechado completo
- **Prioridade:** Alta · **Estimativa:** 4,5 dias (30 h)
- **Data inicial:** qui 29/10/2026 · **Prazo:** qui 05/11/2026
- **Percurso:** Briefing & Planejamento → Criação de fluxo → Dados → Construção → Front-end → Teste técnico → Validação interna → Finalizado
- **Depende de:** F2 Orçamento com versões · F3 Agenda comercial · F4 Travas no banco · F5 Tempo parado e follow up · D1 Disponibilidade da data · D3 Configuração por buffet · F1b Negócios que já estão no funil
- **Precisa de fora:**
  - Decisão 2: quando a venda conta como fechada
  - Decisão 6: prazos padrão, com sinal de 30% em até 5 dias depois do aceite
  - Decisão 10: quem pode destravar um cartão e cancelar um fechado
  - Modelo de contrato do buffet piloto
  - Ações do checklist de operação para corporativo e encomenda, validadas pelo gestor
  - Ok do usuário sobre o destino de cada um dos 11 fechados

**Objetivo.** Fazer o Fechado garantir a data e passar o evento adiante sem redigitar: pré-reserva até o sinal, contrato com status, sinal no Financeiro e OS para imprimir. Cancelamento e mudança depois de fechado ganham caminho próprio.

**Entrega.** No negócio fechado, a aba Fechamento mostra o checklist com prazo (operação, contrato, sinal, data reservada, OS e coordenação) e o cartão mostra o selo do checklist. O contrato sai do modelo do buffet ou do PDF anexado. O faturamento nasce com a parcela do sinal. A OS abre pronta para imprimir ou salvar em PDF. O gestor cancela com justificativa e tudo é desfeito. Corporativo e encomenda ganham checklist de operação. Os 11 fechados antigos estão resolvidos.

**Por que 4,5 dias.** Ajustado na revisão. Entram o acerto da consignação e o salão no checklist (2 h) e o ajuste de fato_contrato, com orcamento_id opcional e a troca da tenant_isolation (0,5 h). O bloco passa de 28 h para 30,5 h.

**Atenção ao construir**

- fato_contrato tem orcamento_id, cliente_id e valor_total NOT NULL e orcamento_id UNIQUE: tornar orcamento_id opcional (negócio que nasce em Operações não tem versão) e manter o status concluido no check ou justificar a saída.
- Trocar a política tenant_isolation de fato_contrato pelas quatro do CRM, se o P1 não tiver trocado.
- Pré-reserva: usar crm_pre_reserva do D1 e só acrescentar status e sinal_parcela_id. Não criar crm_reserva_data.
- Dias úteis: usar as funções do F5, sem criar somar_dias_uteis.
- Ampliar cancelar_fechado do F4 com create or replace para desfazer reserva, contrato, parcelas em aberto e operação. O diálogo é o do F4: aqui só o resumo do que será desfeito e o botão em OperacaoDetalhePage.tsx.
- deleteOperacao (src/lib/operacoes-store.ts) apaga fin_receita junto com parcelas recebidas: bloquear a exclusão quando houver recebimento.
- Valores do checklist no banco sem acento (ok, atencao, critico), como no F5; o acento fica só no rótulo da tela.
- Visita técnica: bloquear a emissão da OS quando o local não é do buffet e não há visita técnica realizada, como diz a página.
- Usar parametros_do_metodo do F2 para a margem da OS.
- Nova aba Fechamento no diálogo do negócio: atualizar src/test/lead-form-ficha.test.tsx.

#### Subtarefas

##### F7.1 Fechar as regras do Fechado com o gestor

Briefing & Planejamento · 1 h · prazo qui 29/10

- [ ] Decisão 2: fecha no aceite de uma versão com os dados do contrato; a data fica pré-reservada até o vencimento do sinal
- [ ] Decisão 6: sinal de 30% em até 5 dias depois do aceite, como padrão até o buffet mudar no D3
- [ ] Decisão 10: quem cancela um fechado (recomendação: dono e admin_equipe, com justificativa)
- [ ] Pedir o modelo de contrato do buffet piloto e os dados que ele usa
- [ ] Pedir ao gestor as ações do checklist de operação de corporativo e de encomenda
- [ ] Confirmar se encomenda reserva data ou só entra na produção
- [ ] Confirmar o que o cancelamento faz com dinheiro já recebido (recomendação: nada recebido é apagado e o estorno é decidido no Financeiro)

##### F7.2 Desenhar o cancelamento e a mudança depois de fechado

Criação de fluxo · 1 h · prazo qui 29/10

- [ ] Cancelar: só o gestor, motivo Cancelou o evento ou Desistiu depois do aceite, justificativa obrigatória
- [ ] Ordem do cancelamento numa transação: compromissos pendentes, OS, reserva, contrato, parcelas em aberto, operação e por fim a etapa
- [ ] Mudança depois de fechado: versão posterior feita por uma pessoa, nunca pela IA; o cartão fica em Fechado
- [ ] A mudança atualiza convidados e valor na operação e o valor vendido no faturamento; as parcelas não mudam sozinhas
- [ ] Os dois caminhos avisam Operação e Financeiro com tarefa na agenda do responsável da operação e de quem cuida do Financeiro
- [ ] Pré-reserva vencida sem pagamento não libera sozinha: acende o crítico e só o gestor libera a data

##### F7.3 Criar a pré-reserva automática da data

Dados · 2 h · prazo sex 30/10

- [ ] Migração supabase/migrations/AAAAMMDDhhmmss_fechado_reserva_e_contrato.sql, ensaiada em transação com rollback antes de aplicar pelo MCP supabase
- [ ] Gravar a reserva onde a função de disponibilidade do D1 já lê (tabela de datas do D1 ou public.crm_reserva_data nova): empresa_id, lead_id único, data, status (pre_reserva, reservada, liberada), vence_em, sinal_parcela_id, liberada_por, liberada_em, motivo
- [ ] Gatilho novo AFTER UPDATE OF etapa_funil em public.fato_lead: entrar em fechado cria a pré-reserva com vence_em igual à data do aceite da versão (F2) mais o prazo do sinal do D3
- [ ] Negócio que nasce fechado pelo caminho de Operações (criarOperacao em src/lib/operacoes-store.ts) nasce reservado
- [ ] Corporativo fica reservado com contrato assinado ou pedido de compra anexado, no lugar do sinal
- [ ] Ajustar a função do D1: pré-reserva ativa responde a confirmar com a equipe, reservada responde reservada, liberada não conta
- [ ] RLS com as policies do CRM e gatilho public.crm_touch()

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_fechado_reserva_e_contrato.sql (novo)`, `src/lib/operacoes-store.ts`, `supabase/migrations/20260923140000_ficha_do_lead_reforco.sql`

##### F7.4 Ligar o contrato ao negócio

Dados · 1,5 h · prazo sex 30/10

- [ ] public.fato_contrato ganha lead_id, modelo_id, enviado_em, canal, documento_id (public.crm_documento), prazo_envio_em (timestamptz), criado_em e atualizado_em com crm_touch
- [ ] Trocar o check de status para a_enviar, enviado, assinado, aditivado, cancelado; a tabela tem 0 linhas e pendente vira a_enviar
- [ ] orcamento_id segue apontando para a versão aceita em public.fato_orcamento
- [ ] Tabela nova public.contrato_modelo: empresa_id, nome, corpo com marcadores, padrao, ativo
- [ ] Entrar em fechado cria o contrato a_enviar com prazo de 1 dia útil pelo horário comercial do D3; encomenda não cria contrato
- [ ] Assinado exige documento_id de um crm_documento do tipo contrato ligado ao negócio (lead_id do F2)
- [ ] Comentar na tabela que public.contrato_parcela fica sem uso: o dinheiro mora em public.fin_parcela

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_fechado_reserva_e_contrato.sql (novo)`, `supabase/schema.sql`, `supabase/migrations/20260803220000_crm_documentos_de_cliente.sql`

##### F7.5 Montar o contrato a partir do modelo

Construção · 1,5 h · prazo sex 30/10

- [ ] Arquivo novo src/lib/contrato.ts com preencherModelo(corpo, dados), que devolve o texto e a lista de marcadores sem valor
- [ ] Marcadores: cliente_nome, cliente_documento, cliente_email, evento_data, evento_dia_semana, hora_inicio, hora_fim, endereco_evento, convidados, valor_total, valor_por_pessoa, sinal_valor, sinal_vencimento, versao_numero, buffet_nome
- [ ] Dados de public.dim_cliente (documento), public.fato_lead, public.lead_ficha (endereço e horários) e da versão aceita
- [ ] Sem nome completo, CPF ou CNPJ, e-mail, endereço do evento ou horário de término o contrato não é gerado e a tela lista o que falta
- [ ] Valores em reais com brl() de src/lib/financeiro.ts

Arquivos: `src/lib/contrato.ts (novo)`, `src/lib/financeiro.ts`, `src/lib/crm.ts`

##### F7.6 Criar as telas do contrato

Front-end · 2,5 h · prazo sex 30/10

- [ ] Aba nova Fechamento no diálogo do negócio, visível só em Fechado (AbaLead em src/components/crm/abas-do-negocio.ts e src/components/crm/LeadForm.tsx)
- [ ] Cartão Contrato na aba: status, prazo e os botões Gerar, Marcar como enviado (canal e data) e Anexar assinado
- [ ] Sem modelo cadastrado, o contrato pode ser só o PDF do buffet anexado
- [ ] Página nova src/pages/crm/ImprimirContratoPage.tsx na rota /crm/imprimir/contrato/:leadId, fora do CrmLayout, com @media print para salvar em PDF pelo navegador
- [ ] Editor do modelo na tela de configuração do D3, com a lista de marcadores num InfoDica
- [ ] Anexar assinado usa src/components/crm/Documentos.tsx com o tipo contrato e o negócio

Arquivos: `src/components/crm/LeadForm.tsx`, `src/components/crm/abas-do-negocio.ts`, `src/pages/crm/ImprimirContratoPage.tsx (novo)`, `src/App.tsx`, `src/components/crm/Documentos.tsx`

##### F7.7 Marcar o sinal e guardar a OS no banco

Dados · 2 h · prazo ter 03/11

- [ ] Migração supabase/migrations/AAAAMMDDhhmmss_fechado_sinal_e_os.sql, ensaiada com rollback
- [ ] public.fin_receita ganha lead_id (conferido pelo gatilho de empresa do Financeiro) e cancelada_em
- [ ] public.fin_parcela ganha eh_sinal (boolean) com índice único parcial por receita
- [ ] Gatilho em fin_parcela: a parcela de sinal grava sinal_parcela_id na reserva; recebido_em preenchido vira a reserva em reservada
- [ ] Tabela nova public.ordem_servico: empresa_id, lead_id, numero sequencial por buffet, versao_id (fato_orcamento), dados (jsonb com a fotografia), gerada_em, gerada_por, substituida_em, motivo_substituicao
- [ ] RPC nova public.gerar_os(p_lead uuid), security definer: junta fato_lead, lead_ficha, dim_cliente, a versão aceita com os custos, as bebidas com quem fornece, o tipo da operação e a coordenação
- [ ] Gerar de novo marca a OS anterior como substituída
- [ ] Conferir onde o F2 guardou quem fornece cada bebida; se não guardou, criar lead_ficha.bebidas_fornecimento (jsonb com cliente, pacote ou consignacao por bebida)

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_fechado_sinal_e_os.sql (novo)`, `supabase/migrations/20260825120000_financeiro.sql`, `supabase/migrations/20260831190329_recebimento_parcial.sql`, `supabase/migrations/20260923120000_ficha_do_lead.sql`

##### F7.8 Abrir o faturamento com o sinal

Front-end · 1,5 h · prazo ter 03/11

- [ ] ReceitaInicial em src/components/financeiro/ReceitaFormDialog.tsx ganha lead_id e as parcelas iniciais
- [ ] ofereceFaturamento (src/pages/crm/FunilPage.tsx, ou onde o F4 deixou o convite) e a bandeja A faturar abrem com a parcela 1 Sinal: percentual do D3 sobre o valor da versão aceita, vencimento no aceite mais o prazo
- [ ] salvarReceita em src/lib/financeiro-store.ts grava lead_id e eh_sinal
- [ ] Corporativo abre sem sinal e com a observação contrato ou pedido de compra
- [ ] Encomenda abre com o pagamento integral

Arquivos: `src/components/financeiro/ReceitaFormDialog.tsx`, `src/components/financeiro/AFaturarDialog.tsx`, `src/lib/financeiro-store.ts`, `src/pages/crm/FunilPage.tsx`

##### F7.9 Criar a página da OS para imprimir

Front-end · 2,5 h · prazo ter 03/11

- [ ] Página nova src/pages/crm/ImprimirOsPage.tsx na rota /crm/imprimir/os/:osId, fora do CrmLayout, com @media print
- [ ] Atendimento e coordenação com celular; evento com data, dia da semana, horários, local, endereço, cidade, tipo e convidados; dados do cliente
- [ ] Versão aceita com número, valor total e por pessoa, mais o link do PDF anexado (primeira fase)
- [ ] Custos CMV, staff, louça e frete, outro e total direto, com a margem contra fin_config.margem_contribuicao_pct
- [ ] Salão: lugares, mesas, pontos de buffet e apoios de bebida com tamanho, mesa posta e configuração, estilo de decoração e de material, observações
- [ ] Bebidas com quem fornece (cliente, pacote do buffet ou consignação), restrições, tipo de serviço e as observações de cada um
- [ ] Encomenda imprime como lista de produção
- [ ] Evento fora do espaço do buffet sem visita técnica realizada avisa antes de gerar
- [ ] Botão Gerar OS na aba Fechamento e link da OS vigente em src/pages/OperacaoDetalhePage.tsx

Arquivos: `src/pages/crm/ImprimirOsPage.tsx (novo)`, `src/App.tsx`, `src/pages/OperacaoDetalhePage.tsx`, `src/lib/financeiro.ts`

##### F7.10 Criar o checklist de operação de corporativo e encomenda

Dados · 1 h · prazo ter 03/11

- [ ] Migração supabase/migrations/AAAAMMDDhhmmss_checklist_corporativo_encomenda.sql inserindo em calendario.operacao_templates as ações validadas pelo gestor (hoje só social tem 4)
- [ ] Blocos e days_to_delivery no mesmo formato do social; editable e hideable como o admin definir
- [ ] Encomenda: produção, embalagem, retirada ou entrega e pagamento
- [ ] Corporativo: pedido de compra ou contrato, nota fiscal, horário de entrega, montagem e amostra quando houver
- [ ] Insert com not exists, para rodar duas vezes sem duplicar
- [ ] Textos pelas regras de escrita

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_checklist_corporativo_encomenda.sql (novo)`, `supabase/migrations/20260807150000_operacoes.sql`

##### F7.11 Criar o cancelamento do fechado

Dados · 2,5 h · prazo qua 04/11

- [ ] Migração supabase/migrations/AAAAMMDDhhmmss_cancelar_fechado.sql com supabase/migrations/ROLLBACK-AAAAMMDDhhmmss_cancelar_fechado.sql
- [ ] RPC nova public.cancelar_fechado(p_lead uuid, p_motivo text, p_justificativa text), security definer, que recusa quem não tem perfil dono ou gerente em public.usuario (depois da correção do P1)
- [ ] Numa transação: cancela os compromissos pendentes do F3, marca a OS vigente como substituída, libera a reserva e cancela o contrato
- [ ] Faturamento sem recebimento é apagado com as parcelas; com recebimento, saem só as parcelas em aberto e fin_receita.cancelada_em é gravada
- [ ] Apaga calendario.operacoes do negócio (operacao_acoes em cascata), conferindo a empresa como em calendario.operacao_confere_empresa()
- [ ] Move o negócio para Perdido pelo caminho de destravar do F4 e grava a justificativa em public.fato_lead_etapa
- [ ] Cria as tarefas de aviso na agenda para o responsável da operação e para quem cuida do Financeiro
- [ ] Revogar EXECUTE de public e anon; conceder só a authenticated

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_cancelar_fechado.sql (novo)`, `supabase/migrations/ROLLBACK-AAAAMMDDhhmmss_cancelar_fechado.sql (novo)`, `supabase/migrations/20260818120000_operacoes_vinculo_crm.sql`, `supabase/migrations/20260803230000_crm_historico_de_etapas.sql`

##### F7.12 Criar a versão posterior ao fechamento

Dados · 1 h · prazo qua 04/11

- [ ] Na tabela de versões do F2, coluna nova posterior_ao_fechamento (boolean)
- [ ] RPC nova public.versao_pos_fechamento(p_lead uuid, ...) que copia a versão aceita com a mudança, o tipo (alteração ou inclusão), o que mudou e quem pediu
- [ ] A RPC atualiza calendario.operacoes (convidados e valor_proposta) e fin_receita.valor_operacao
- [ ] Marca a OS vigente como substituída com o motivo e cria as tarefas de aviso para a coordenação e o Financeiro
- [ ] Só pessoa grava: o agente não recebe essa ferramenta

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_cancelar_fechado.sql (novo)`

##### F7.13 Criar os botões de cancelar e de registrar mudança

Front-end · 1,5 h · prazo qua 04/11

- [ ] Botão Cancelar fechado na aba Fechamento e em src/pages/OperacaoDetalhePage.tsx, só para dono e admin_equipe (useMembership: sem vínculo ou isTeamAdmin)
- [ ] ConfirmDialog com motivo em FiltroDropdown, justificativa obrigatória e o resumo do que será desfeito (ações da operação, parcelas em aberto, valor já recebido)
- [ ] Trocar o aviso de fechado com operação em src/pages/crm/FunilPage.tsx para apontar o cancelamento
- [ ] Revisar deleteOperacao em src/lib/operacoes-store.ts: excluir a operação de um negócio fechado passa a pedir o cancelamento
- [ ] Botão Registrar mudança na aba Fechamento com convidados, valor, alteração ou inclusão, o que mudou e quem pediu
- [ ] Depois da mudança, o checklist mostra OS desatualizada e o contrato pede aditivo

Arquivos: `src/components/crm/LeadForm.tsx`, `src/pages/OperacaoDetalhePage.tsx`, `src/pages/crm/FunilPage.tsx`, `src/lib/operacoes-store.ts`, `src/hooks/use-membership.ts`, `src/components/ConfirmDialog.tsx`

##### F7.14 Criar a função do checklist do Fechado

Dados · 1 h · prazo qua 04/11

- [ ] Função nova public.fechado_checklist(p_lead uuid) devolvendo item, feito, prazo e estado (ok, atenção, crítico)
- [ ] Itens: operação criada, contrato enviado, contrato assinado, sinal registrado e pago, data reservada, OS gerada, coordenação designada e visita técnica quando o local não é do buffet
- [ ] Corporativo troca o sinal por contrato ou pedido de compra; encomenda troca contrato e sinal pelo pagamento
- [ ] Atenção: 1 dia útil sem operação ou sem contrato enviado, sinal a 2 dias do vencimento
- [ ] Crítico: sinal vencido, 3 dias úteis sem operação, OS não gerada a 15 dias do evento
- [ ] Negócio fechado antes da data de corte do F1b fica fora do checklist
- [ ] Dias úteis pela função do D3 ou do F5; se não houver, criar public.somar_dias_uteis(date, int) sem feriados

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_fechado_sinal_e_os.sql (novo)`

##### F7.15 Mostrar o checklist no cartão e na aba

Front-end · 1 h · prazo qui 05/11

- [ ] Selo no cartão da coluna Fechado com N de M e a cor do pior item, na última linha do cartão em src/pages/crm/FunilPage.tsx
- [ ] Checklist no topo da aba Fechamento com o prazo de cada item e o atalho para resolver
- [ ] Hook novo em src/hooks/use-crm.ts que espera o empresaId
- [ ] Tipo FechadoChecklistItem à mão em src/lib/crm.ts

Arquivos: `src/pages/crm/FunilPage.tsx`, `src/hooks/use-crm.ts`, `src/lib/crm.ts`, `src/components/crm/LeadForm.tsx`

##### F7.16 Gerar o acerto da consignação e cobrar o salão

Construção · 2 h · prazo qui 05/11 · incluída na revisão

- [ ] Bebida com orcamento_item.fornecido_por consignação cria na operação a ação Fazer o acerto da consignação no dia seguinte ao evento (calendario.operacao_acoes)
- [ ] Botão Lançar acerto abre ReceitaFormDialog.tsx com a parcela Acerto de consignação
- [ ] fechado_checklist ganha desenho do salão (lugares_sentados, qtd_mesas, pontos_buffet) com o mesmo prazo da OS
- [ ] Caso em src/test/fechado-checklist.test.ts
- [ ] Por quê: Planilhas, OS: a consignação gera um acerto no Financeiro depois do evento. O desenho do salão é exigido antes do evento. O F7 deixa o acerto fora e nenhum outro bloco faz.

##### F7.17 Resolver os 11 fechados sem operação

Validação interna · 1 h · prazo qui 05/11

- [ ] Listar com o usuário os 11 fechados (5 e 6 em duas empresas, 4 com a data já passada), sem expor dado pessoal fora da tela
- [ ] Conferir quais vieram dos seeds supabase/seeds/crm_demo.sql e crm_demo_marina.sql
- [ ] Para cada um, decidir: criar a operação pela bandeja Do funil (DoFunilDialog.tsx), deixar antes da data de corte do F1b ou cancelar pelo caminho novo
- [ ] Nada é apagado sem o ok do usuário
- [ ] Conferir que a bandeja Do funil e a A faturar batem com o que foi decidido

Arquivos: `src/components/operacoes/DoFunilDialog.tsx`, `supabase/seeds/crm_demo.sql`, `supabase/seeds/crm_demo_marina.sql`

##### F7.18 Testar o Fechado

Teste técnico · 2 h · prazo qui 05/11

- [ ] src/test/contrato-modelo.test.ts: preencherModelo com todos os marcadores, marcador sem valor listado, falta de CPF bloqueia
- [ ] src/test/fechado-checklist.test.ts: prazos em dias úteis, corporativo sem sinal, encomenda sem contrato, crítico da OS a 15 dias
- [ ] src/test/ordem-servico.test.ts: seções da OS, encomenda como lista de produção, margem contra a margem de contribuição
- [ ] src/test/checklist-operacao.test.ts lendo a migração como texto: sem travessão, maiúscula só na primeira palavra, prazo numérico
- [ ] Roteiro no banco com rollback: fechar cria pré-reserva e contrato a enviar; pagar o sinal vira reservada; a disponibilidade responde a confirmar e depois reservada
- [ ] Roteiro do cancelamento: editor é recusado; gerente cancela com recebimento parcial e sobra só o dinheiro recebido
- [ ] npm test e npm run lint limpos

Arquivos: `src/test/contrato-modelo.test.ts (novo)`, `src/test/fechado-checklist.test.ts (novo)`, `src/test/ordem-servico.test.ts (novo)`, `src/test/checklist-operacao.test.ts (novo)`

##### F7.19 Validar o Fechado com o dono e publicar

Validação interna · 1,5 h · prazo qui 05/11

- [ ] No dev server de C:\dev\sistema-regra3, fazer um fechamento de ponta a ponta com o dono: aceite, contrato gerado, sinal lançado, OS impressa e mudança depois de fechado
- [ ] Imprimir a OS e o contrato no computador e conferir no celular
- [ ] Aplicar as migrações pelo MCP supabase na ordem: reserva e contrato, sinal e OS, checklists, cancelamento; rodar o advisor
- [ ] Commit com autor 304929164+regratech@users.noreply.github.com e deploy na Vercel
- [ ] Conferir no ar com um negócio de teste e cancelar em seguida

#### Critérios de aceite

- [ ] Entrar em Fechado cria a pré-reserva com vencimento no aceite mais o prazo do sinal; a consulta de disponibilidade responde a confirmar com a equipe para aquela data
- [ ] Pagar o sinal no Financeiro vira a pré-reserva em reservada sem ação manual
- [ ] Pré-reserva vencida sem pagamento acende o crítico e continua ocupando a data até o gestor liberar
- [ ] O contrato gerado do modelo preenche todos os marcadores; sem CPF ou endereço ele não é gerado e a tela lista o que falta
- [ ] O status do contrato anda de a enviar para enviado e assinado; assinado exige o PDF anexado ao negócio
- [ ] O faturamento aberto a partir do Fechado já traz a parcela 1 marcada como sinal, com valor e vencimento
- [ ] A OS abre pronta para imprimir com atendimento, coordenação, evento, versão aceita, custos com margem, salão e bebidas com quem fornece; fica guardada como fotografia
- [ ] Operação nova de tipo corporativo ou encomenda nasce com checklist
- [ ] Editor não consegue cancelar; gestor cancela com justificativa e a operação, as ações, as parcelas em aberto, o contrato e a reserva são desfeitos, o recebido fica e o cartão vai para Perdido com motivo
- [ ] Mudança depois de fechado cria versão posterior, atualiza operação e faturamento, marca a OS como desatualizada e o cartão fica em Fechado
- [ ] O cartão da coluna Fechado mostra o selo do checklist com a cor do pior item
- [ ] Cada um dos 11 fechados antigos tem destino decidido pelo usuário
- [ ] npm test passa

#### Riscos

- Cancelar com dinheiro já recebido: se a regra de não apagar recebimento falhar, o caixa perde o registro; por isso a RPC tem arquivo de rollback e teste com recebimento parcial
- O cancelamento mexe em calendario (isolado por user_id) e em public (isolado por empresa_id) na mesma transação; um erro de escopo apagaria a operação de outro buffet
- Pré-reserva vencida que não libera sozinha evita vender a data duas vezes, mas depende do gestor olhar o crítico
- O PDF sai pelo navegador, sem biblioteca nova; o layout de impressão precisa de teste no computador e no celular
- O modelo de contrato é do buffet: o sistema só preenche e não revisa o texto jurídico
- Os nomes das tabelas do F2, F3, D1 e D3 ainda vão nascer; se mudarem, as subtarefas ajustam
- Dia útil sem feriados pode cobrar prazo em feriado
- O acerto da consignação de bebidas no Financeiro depois do evento fica fora deste bloco

---

### F8 · Biblioteca de cardápios

- **Nome no ClickUp:** Funil · F8 Biblioteca de cardápios
- **Prioridade:** Alta · **Estimativa:** 2,5 dias (17,5 h)
- **Data inicial:** sex 06/11/2026 · **Prazo:** ter 10/11/2026
- **Percurso:** Briefing & Planejamento → Dados → Construção → Front-end → Teste técnico → Validação interna → Finalizado
- **Depende de:** F2 Orçamento com versões · P1 Permissão de papéis · D3 Configuração por buffet · F5 Tempo parado e follow up
- **Precisa de fora:**
  - PDFs dos cardápios do buffet piloto com preço por pessoa, faixa de convidados, tipos de evento, tipo de serviço, cidades atendidas e vigência
  - Decisão 5 da página (a IA falar o valor a partir de antes dos 8 campos): define se cardapio_a_partir_de será usada pela IA
  - Decisão 6 da página (validade de 15 dias do orçamento): vira a validade padrão da versão enviada
  - Confirmação do plano do Supabase no painel: o Free tem 1 GB de Storage no total e 50 MB por arquivo

**Objetivo.** Cadastrar os cardápios de cada buffet com PDF, preço e perfil de uso, para o sistema escolher os 2 ou 3 que servem ao negócio e calcular o total. É a base do envio manual agora e da fase B da IA depois.

**Entrega.** Tela Cardápios no CRM com cadastro por buffet, busca pelo perfil do negócio dentro do orçamento e botão enviar que registra a versão com as opções e a legenda montada pelo sistema.

**Por que 2,5 dias.** O alvo de 2 dias não cobre três coisas que o desenho exige: a extração do texto do PDF (dependência nova no front), a regra de versão sem UPDATE com a opção congelando preço e arquivo e as policies do bucket novo. Meio dia a mais cobre isso. As subtarefas somam 17,5 horas. O parecer de 23/09 deu 15 a 20 dias à biblioteca porque incluía o envio pelo agente, a mídia pela Evolution e o bloqueio de número inventado, que ficam no S3.

**Atenção ao construir**

- Só usar private.e_gestor_crm() do P1 e linkWhatsappComTexto do F5, sem criar outro.

#### Subtarefas

##### F8.1 Reunir os PDFs e conferir o Storage

Briefing & Planejamento · 1 h · prazo sex 06/11

- [ ] Pedir ao buffet piloto os PDFs e uma planilha de uma linha por cardápio: nome, preço por pessoa, valor a partir de, convidados de e até, tipos de evento, tipo de serviço, cidades e vigência
- [ ] Conferir o plano do projeto no painel do Supabase: hoje há 1,8 MB em 4 buckets (marca, avatars, solutions-media e crm-documentos), consultado em 27/09/2026
- [ ] Estimar o uso: buffets x cardápios x versões x tamanho médio do PDF, contra 1 GB do Free
- [ ] Fixar o limite de 10 MB por PDF, igual ao bucket crm-documentos
- [ ] Confirmar as decisões 5 e 6; sem resposta, vale a recomendação da página
- [ ] Confirmar que só o gestor (dono ou admin_equipe, perfil gerente) cadastra preço e que o editor só envia

##### F8.2 Criar o bucket e a tabela de cardápios

Dados · 2,5 h · prazo sex 06/11

- [ ] Migração supabase/migrations/AAAAMMDDhhmmss_biblioteca_de_cardapios.sql com set local lock_timeout = '5s'
- [ ] Bucket privado crm-cardapios: public false, file_size_limit 10485760, allowed_mime_types só application/pdf, caminho <empresa_id>/<grupo_id>/<uuid>.pdf
- [ ] Policies em storage.objects: select pela primeira pasta igual a private.current_empresa_id() ou private.e_admin(); insert só do gestor; nenhuma policy de UPDATE; delete só de arquivo que nenhuma opção enviada usa
- [ ] Tabela nova public.crm_cardapio: id, empresa_id, grupo_id, versao, nome, descricao, tipo_evento_ids uuid[], pax_min, pax_max, tipos_servico text[], cidades text[] (vazio vale para todas), preco_por_pessoa numeric(12,2), valor_a_partir_de numeric(12,2), vigencia_inicio, vigencia_fim, ativo, arquivo_path, arquivo_nome, arquivo_tamanho, texto_extraido, substituido_em, criado_por, criado_em, atualizado_em
- [ ] Checks: pax_min <= pax_max, preco_por_pessoa > 0, vigencia_inicio <= vigencia_fim e unique (grupo_id, versao)
- [ ] Gatilho public.crm_touch() em atualizado_em e gatilho novo crm_cardapio_imutavel que recusa UPDATE de arquivo_path, preco_por_pessoa, pax_min e pax_max (mudança nesses campos é versão nova)
- [ ] As 4 policies do CRM (crm_leitura, crm_escrita, crm_admin_leitura, crm_admin_escrita) com a escrita restrita ao gestor: criar private.e_gestor_crm() (perfil dono ou gerente) se o P1 ou o F4 ainda não criou
- [ ] Índices em (empresa_id, ativo, vigencia_fim) e GIN em tipo_evento_ids
- [ ] Ensaiar em begin e rollback pelo MCP supabase antes de aplicar

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_biblioteca_de_cardapios.sql`, `supabase/migrations/20260803180000_crm_documentos_storage.sql`, `supabase/migrations/20260923120000_ficha_do_lead.sql`

##### F8.3 Criar a busca pelo perfil do negócio

Dados · 2,5 h · prazo sex 06/11

- [ ] Migração supabase/migrations/AAAAMMDDhhmmss_cardapios_do_negocio.sql
- [ ] Função imutável public.texto_chave(text) com lower, btrim e translate dos acentos, porque o banco não tem a extensão unaccent
- [ ] Função public.cardapios_do_negocio(_lead_id uuid, _todos boolean default false), stable e sem security definer para o RLS valer, lendo fato_lead (tipo_evento_id, pax_estimado) e lead_ficha (tipo_servico, cidade)
- [ ] Filtros: mesma empresa, ativo, substituido_em nulo, vigente no dia de Brasília ((now() at time zone 'America/Sao_Paulo')::date entre vigencia_inicio e vigencia_fim), tipo de evento contido em tipo_evento_ids, convidados dentro da faixa, tipo de serviço com sobreposição depois de texto_chave, cidade na lista ou lista vazia
- [ ] Retorno: cardapio_id, nome, preco_por_pessoa, pax, total (preco_por_pessoa x pax_estimado com 2 casas), vigencia_fim e recomendado (o do meio por preço quando há 3)
- [ ] Com _todos = true, devolve também os vigentes que não servem, com serve false e o motivo (faixa de convidados, serviço ou cidade), para a tela explicar o nenhum cardápio serve
- [ ] Função public.cardapio_a_partir_de(_empresa uuid, _tipo_evento_id uuid) com o menor valor_a_partir_de vigente, para a IA usar só se a decisão 5 aprovar
- [ ] revoke execute de public e anon; grant para authenticated

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_cardapios_do_negocio.sql`

##### F8.4 Ligar o cardápio à versão e montar a legenda

Dados · 2 h · prazo seg 09/11

- [ ] Migração supabase/migrations/AAAAMMDDhhmmss_envio_de_cardapios.sql
- [ ] Na tabela de opções da versão criada no F2, acrescentar cardapio_id com FK para public.crm_cardapio (on delete restrict) se o F2 não tiver criado
- [ ] Gatilho na inserção da opção que copia preco_por_pessoa, calcula o total pelo pax da versão e grava o arquivo_path do cardápio: a opção congela o preço e o PDF que o cliente recebeu
- [ ] Função public.legenda_da_opcao(_opcao_id uuid) returns text no formato: Cardápio Clássico · R$ 142,00 por pessoa · R$ 25.560,00 para 180 convidados · válido até 12/10/2026
- [ ] Formatar reais com to_char e troca de ponto por vírgula, porque o locale do servidor não é pt-BR; sem travessão no texto
- [ ] Função public.enviar_cardapios(_lead_id uuid, _cardapio_ids uuid[], _canal text) que aceita de 1 a 3 cardápios devolvidos pela busca e cria a versão (fase preliminar, status enviado, enviado_em, enviado_por, canal) com as opções, reusando a função de versão do F2
- [ ] Validade da versão pela configuração do D3 quando existir; sem ela, 15 dias (decisão 6)
- [ ] Recusar cardápio vencido, arquivado ou fora do perfil com mensagem em português

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_envio_de_cardapios.sql`

##### F8.5 Escrever os tipos, o store e a extração do texto

Construção · 2 h · prazo seg 09/11

- [ ] Interfaces Cardapio e CardapioDoNegocio em src/lib/crm.ts (tipos à mão, db() é destipado)
- [ ] Novo src/lib/cardapios.ts com a função pura precisaVersaoNova(antes, depois): verdadeira quando muda PDF, preço por pessoa ou faixa de convidados
- [ ] Novo src/lib/cardapios-store.ts: listarCardapios, salvarCardapio (edição simples ou versão nova com substituido_em na anterior), arquivarCardapio, enviarPdfCardapio (upload com upsert false), urlDoCardapio (createSignedUrl de 10 minutos com download no nome do arquivo), buscarCardapiosDoNegocio (rpc cardapios_do_negocio) e enviarCardapios (rpc enviar_cardapios)
- [ ] Hooks useCardapios e useCardapiosDoNegocio(leadId) em src/hooks/use-crm.ts, esperando o empresaId de useCrm e seguindo o empresaAlvo de useEscopo
- [ ] Extração do texto do PDF no navegador com pdfjs-dist (dependência nova no package.json) carregado por import dinâmico só no diálogo, para não pesar o bundle
- [ ] PDF escaneado sem texto volta vazio e a tela pede um resumo digitado
- [ ] Acrescentar o parâmetro de texto a linkWhatsapp em src/lib/telefone.ts se o F5 ainda não fez

Arquivos: `src/lib/crm.ts`, `src/lib/cardapios.ts`, `src/lib/cardapios-store.ts`, `src/hooks/use-crm.ts`, `src/lib/telefone.ts`, `package.json`

##### F8.6 Montar a tela Cardápios

Front-end · 3 h · prazo seg 09/11

- [ ] Rota /crm/cardapios em src/App.tsx dentro do CrmLayout, item Cardápios no grupo CRM de src/components/Sidebar.tsx e título Cardápios em src/lib/page-title.ts
- [ ] src/pages/crm/CardapiosPage.tsx: lista com nome, tipos de evento, faixa de convidados, preço por pessoa, a partir de, vigência e selo Vencido
- [ ] Filtros com FiltroDropdown (tipo de evento e situação: vigentes, vencidos, arquivados), dois por linha no celular
- [ ] Botão Novo cardápio no cabeçalho pelo acao do CrmFiltrosContext, como nas outras telas do CRM
- [ ] src/components/crm/CardapioForm.tsx: PDF (só .pdf até 10 MB), nome, tipos de evento (useTiposEvento), convidados de e até, tipos de serviço (TIPOS_SERVICO com texto livre), cidades atendidas, preço por pessoa e a partir de (CampoDinheiro), vigência (CampoData) e texto extraído editável (TextoQueCresce)
- [ ] Dicas dos campos em InfoDica e título do diálogo com TituloComDica
- [ ] ConfirmDialog antes de salvar quando precisaVersaoNova é verdadeira, dizendo que os orçamentos enviados mantêm a versão antiga
- [ ] Botão Ver PDF pela URL assinada; leitura e editor só veem, o gestor cadastra e edita
- [ ] Textos de tela pelas regras de escrita

Arquivos: `src/pages/crm/CardapiosPage.tsx`, `src/components/crm/CardapioForm.tsx`, `src/App.tsx`, `src/components/Sidebar.tsx`, `src/lib/page-title.ts`

##### F8.7 Buscar e enviar cardápios dentro do negócio

Front-end · 2 h · prazo ter 10/11

- [ ] Novo src/components/crm/EnviarCardapios.tsx dentro da aba de orçamento do negócio criada no F2 em LeadForm.tsx
- [ ] Botão Buscar cardápios que lista o retorno de cardapios_do_negocio com o total para os convidados e o recomendado marcado
- [ ] Seleção de 1 a 3 opções, canal por CANAIS_PROPOSTA e botão Enviar que chama enviar_cardapios
- [ ] Depois do envio, por opção: Baixar PDF, Copiar legenda e Abrir no WhatsApp com a legenda de legenda_da_opcao
- [ ] Sem cardápio que sirva: mostrar os motivos e o botão de orçamento sob medida do F2
- [ ] Faltando tipo de evento, convidados, tipo de serviço ou cidade na ficha, avisar o que falta em vez de mostrar lista vazia
- [ ] Negócio em Novo lead: oferecer mover para Cardápio e orçamento; se a trava do banco barrar, mostrar a mensagem dela

Arquivos: `src/components/crm/EnviarCardapios.tsx`, `src/components/crm/LeadForm.tsx`

##### F8.8 Testar busca, versões e isolamento

Teste técnico · 1,5 h · prazo ter 10/11

- [ ] src/test/cardapios.test.ts: precisaVersaoNova, escolha do recomendado e validação da faixa de convidados
- [ ] src/test/cardapios-tela.test.tsx: o formulário recusa arquivo que não é PDF e pede confirmação da versão nova
- [ ] Roteiro SQL em begin e rollback: cardápio vencido some da busca, convidados fora da faixa, cidade com e sem acento, serviço que não bate, zero resultado e total calculado
- [ ] RLS: o buffet A não lê cardápio nem PDF do B, o editor não grava em crm_cardapio, UPDATE no bucket é recusado
- [ ] Opção já enviada mantém preço e PDF depois de criar a versão 2 do cardápio
- [ ] npm test e npm run build sem erro

Arquivos: `src/test/cardapios.test.ts`, `src/test/cardapios-tela.test.tsx`

##### F8.9 Publicar e conferir com o dono

Validação interna · 1 h · prazo ter 10/11

- [ ] Aplicar as 3 migrações pelo MCP supabase e rodar get_advisors de segurança
- [ ] Cadastrar 2 ou 3 PDFs reais do piloto com o dono e enviar para um negócio de teste
- [ ] Conferir com o dono a legenda, o total e se o preço do PDF bate com o cadastrado
- [ ] Commit com autor 304929164+regratech@users.noreply.github.com e deploy na Vercel

#### Critérios de aceite

- [ ] O gestor cadastra um cardápio com PDF e ele aparece na lista com vigência; editor e leitura só veem
- [ ] Mudar preço, PDF ou faixa de convidados cria a versão 2 e as opções já enviadas continuam com o preço e o PDF da versão 1
- [ ] cardapios_do_negocio devolve só cardápios vigentes que servem ao tipo de evento, aos convidados, ao serviço e à cidade do negócio, com o total certo
- [ ] Cardápio com vigencia_fim ontem, no horário de Brasília, não aparece na busca e o envio recusa
- [ ] Enviar registra no negócio uma versão com 1 a 3 opções e a legenda sai de legenda_da_opcao, sem texto digitado por pessoa ou IA
- [ ] O bucket crm-cardapios não aceita UPDATE e um buffet não abre o PDF de outro
- [ ] npm test e build passam e o get_advisors não traz alerta novo

#### Riscos

- O F2 pode fixar outro nome ou outras colunas na tabela de opções; a subtarefa de ligação se adapta ao que o F2 criou
- O plano Free tem 1 GB de Storage no total: com muitos buffets e versões de PDF o limite estoura e exige o plano Pro
- PDF escaneado não tem texto: a IA fica sem o que explicar até alguém digitar o resumo
- Tipo de serviço é lista livre na ficha (text[] com sugestões de TIPOS_SERVICO): grafias diferentes escondem cardápio; texto_chave reduz, mas vale padronizar a lista
- A escrita restrita ao gestor depende da correção do P1 (membro que consegue se promover a dono)
- Preço impresso no PDF diferente do cadastrado: a legenda mostra o cadastrado e o cliente recebe dois números

---

### F9 · Indicadores do funil

- **Nome no ClickUp:** Funil · F9 Indicadores do funil
- **Prioridade:** Normal · **Estimativa:** 1,5 dias (11 h)
- **Data inicial:** ter 10/11/2026 · **Prazo:** qua 11/11/2026
- **Percurso:** Briefing & Planejamento → Dados → Construção → Front-end → Teste técnico → Validação interna → Finalizado
- **Depende de:** F1 Etapas na ordem nova · F1b Negócios que já estão no funil · F2 Orçamento com versões · F3 Agenda comercial · F5 Tempo parado e follow up · F6 Degustação ligada ao negócio
- **Precisa de fora:**
  - Parâmetros do Financeiro preenchidos pelo buffet (margem de contribuição, meta de lucro, valor médio de eventos e custos fixos): sem eles a barra de meta não tem número
  - Decisão 2 da página (quando a venda conta como fechada): define o que entra em fechamentos contra a meta
  - Decisão 4 da página (cadência de follow up): define o que é follow up atrasado
  - O dono para conferir 3 números à mão antes de publicar

**Objetivo.** Mostrar onde o funil vaza e ligar a venda à meta do Financeiro, com números do próprio buffet lidos do histórico de etapas, dos orçamentos e da agenda.

**Entrega.** Tela Números do funil com conversão, tempos, degustação, parados, perdas, ticket e margem, ocupação dos meses futuros e funil reverso, mais a barra de meta no topo do quadro do funil.

**Por que 1,5 dias.** Cabe em 1,5 dia porque o cálculo é todo em funções puras sobre dados que F1, F2 e F3 já gravam, a meta vem pronta de calcularPainel e a primeira resposta e o alcance da IA ficam para depois do SDR. As subtarefas somam 11 horas.

**Atenção ao construir**

- A barra de meta lê parametros_do_metodo do F2.
- Tempo da primeira resposta e alcance da IA entram no S5.

#### Subtarefas

##### F9.1 Fechar as fórmulas e quem vê os números

Briefing & Planejamento · 0,5 h · prazo ter 10/11

- [ ] Conferir com o dono as fórmulas da seção Números da página e a data de corte gravada no F1b
- [ ] Período padrão: mês corrente, com FiltroPeriodo para outro intervalo
- [ ] Amostra mínima para mostrar taxa (sugestão: 10 negócios na etapa); abaixo disso, a tela mostra poucos dados
- [ ] Quem vê: dono e admin_equipe veem tudo; editor vê só os próprios negócios (recomendação)
- [ ] Deixar fora desta fase o tempo da primeira resposta e o alcance da IA, que dependem do SDR

##### F9.2 Conferir as fontes e o índice

Dados · 0,5 h · prazo ter 10/11

- [ ] Conferir que as tabelas do F2 têm enviado_em, fase, valor total e custos da versão e que as do F3 têm tipo, status, início, lead_id e responsável
- [ ] Rodar explain das leituras em fato_lead_etapa por empresa e período (hoje só existe idx_lead_etapa_lead em lead_id e ocorrida_em)
- [ ] Se precisar, migração supabase/migrations/AAAAMMDDhhmmss_indice_passagens_funil.sql com índice em (empresa_id, ocorrida_em)
- [ ] Sem view nova: as policies crm_leitura já isolam por empresa

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_indice_passagens_funil.sql`

##### F9.3 Escrever as leituras e o cálculo

Construção · 3,5 h · prazo qua 11/11

- [ ] Leituras em src/lib/crm-store.ts: listarPassagens(empresa, desde) em fato_lead_etapa a partir da data de corte, negócios com dim_cliente.origem e dim_tipo_evento, versões do F2 e compromissos do F3
- [ ] Hook useIndicadoresFunil(periodo) em src/hooks/use-crm.ts, com a empresa de useEscopo (empresaAlvo) e esperando o empresaId
- [ ] Novo src/lib/indicadores-funil.ts só com funções puras, recebendo a ordem das etapas da tabela do F1
- [ ] conversaoPorEtapa: coorte de quem entrou na etapa no período; avançou é chegar a qualquer etapa posterior na ordem nova, então pular Degustação ou visita conta como avanço
- [ ] conversaoPorOrigem e conversaoPorTipo com a mesma conta, rótulo de ORIGENS e Sem origem quando vazio
- [ ] tempoAtePreco: mediana entre fato_lead.criado_em e o enviado_em da primeira versão do F2
- [ ] degustacaoQueViraContrato (individual e coletiva, com custo por fechado só se a política do D3 tiver custo) e comparecimento por tipo (realizado dividido por realizado mais não compareceu)
- [ ] semProximoPasso e followUpsAtrasados por responsável, lendo os compromissos do F3
- [ ] perdasPorMotivoEEtapa pelas passagens com etapa_para perdido, sem o motivo Não era lead
- [ ] ticketEMargem: valor da versão aceita contra valorMedioEvento e margem (valor menos CMV, staff, louça e frete) contra margem_contribuicao_pct
- [ ] fechamentosNoMes pela passagem para fechado em ocorrida_em, contando só quem continua em fechado
- [ ] ocupacaoMesesFuturos: fechados por mês de data_desejada nos próximos 12 meses contra a meta de eventos
- [ ] funilReverso: eventosParaMeta arredondado para cima e dividido pelas taxas reais, de trás para frente, até leads

Arquivos: `src/lib/crm-store.ts`, `src/hooks/use-crm.ts`, `src/lib/indicadores-funil.ts`

##### F9.4 Levar a meta do Financeiro para o funil

Construção · 1 h · prazo qua 11/11

- [ ] Extrair de src/pages/financeiro/PainelPage.tsx a montagem da entrada de calcularPainel (despesaFixaDoMes, custos ativos, faturamento do ano, config) para o hook usePainelDoMetodo(empresaId, mes) em src/hooks/use-financeiro.ts
- [ ] PainelPage passa a usar o hook sem mudar número nenhum
- [ ] O funil lê eventosParaEquilibrio (mínimo) e eventosParaMeta (meta) do mesmo hook
- [ ] Resolver a empresa do admin com getEmpresaDoBuffet() do financeiro-store, nunca com empresaDoDono()
- [ ] Sem parâmetros no Financeiro, a barra mostra o convite para configurar a meta com link para /financeiro/painel

Arquivos: `src/hooks/use-financeiro.ts`, `src/pages/financeiro/PainelPage.tsx`, `src/lib/financeiro.ts`, `src/lib/financeiro-store.ts`

##### F9.5 Montar a tela Números e a barra de meta

Front-end · 3 h · prazo qua 11/11

- [ ] Rota /crm/numeros em src/App.tsx, item Números no grupo CRM de src/components/Sidebar.tsx e título Números do funil em src/lib/page-title.ts
- [ ] src/pages/crm/NumerosPage.tsx com FiltroPeriodo e FiltroDropdown de responsável, dois por linha no celular
- [ ] Blocos: meta do mês, funil reverso, conversão por etapa, por origem e por tipo (barras com recharts por src/components/ui/chart.tsx), tempo até o preço, degustação e comparecimento, parados por responsável, perdas, ticket e margem, ocupação dos próximos 12 meses
- [ ] Cada indicador com InfoDica explicando a conta; taxa com pouca amostra mostra poucos dados
- [ ] Admin em Todos os buffets: a tela pede para escolher um buffet em vez de somar buffets diferentes
- [ ] Barra no topo de src/pages/crm/FunilPage.tsx: fechados no mês com a marca do mínimo e da meta; os com sinal pago aparecem à parte quando o F7 estiver no ar
- [ ] Clique em sem próximo passo ou em follow ups atrasados abre a lista dos negócios

Arquivos: `src/pages/crm/NumerosPage.tsx`, `src/pages/crm/FunilPage.tsx`, `src/App.tsx`, `src/components/Sidebar.tsx`, `src/lib/page-title.ts`, `src/components/ui/chart.tsx`

##### F9.6 Testar o cálculo e o painel

Teste técnico · 1,5 h · prazo qua 11/11

- [ ] src/test/indicadores-funil.test.ts com passagens fictícias: pulo da etapa opcional conta como avanço, passagem antes da data de corte fica fora, Não era lead fica fora das perdas, mediana com quantidade par, funil reverso arredondado para cima
- [ ] Teste de usePainelDoMetodo comparando com a saída de calcularPainel usada hoje na PainelPage
- [ ] src/test/financeiro.test.ts continua passando sem mudança
- [ ] Conferir no banco real, só com SELECT, uma conversão calculada contra a contagem manual em fato_lead_etapa
- [ ] npm test e npm run build sem erro

Arquivos: `src/test/indicadores-funil.test.ts`, `src/test/financeiro.test.ts`

##### F9.7 Conferir os números com o dono e publicar

Validação interna · 1 h · prazo qua 11/11

- [ ] Abrir a tela com os dados reais de um buffet e conferir 3 números à mão com o dono
- [ ] Conferir que a barra do funil mostra o mesmo mínimo e a mesma meta do Painel financeiro
- [ ] Aplicar a migração do índice, se houver, pelo MCP supabase
- [ ] Commit com autor 304929164+regratech@users.noreply.github.com e deploy na Vercel

#### Critérios de aceite

- [ ] A tela Números do funil abre para um buffet com os indicadores da lista, cada um com InfoDica da conta
- [ ] A conversão por etapa confere com a contagem manual em fato_lead_etapa no mesmo período
- [ ] Passagens anteriores à data de corte do F1b não entram em nenhum indicador
- [ ] A barra do funil mostra os fechados do mês contra eventosParaEquilibrio e eventosParaMeta, iguais aos do Painel financeiro
- [ ] O funil reverso mostra quantos leads, orçamentos, degustações e propostas finais o mês precisa
- [ ] O Painel financeiro mostra os mesmos números de antes da extração do hook
- [ ] Tempo da primeira resposta e alcance da IA não aparecem nesta fase

#### Riscos

- Buffet com poucos negócios gera taxa enganosa; a amostra mínima evita decisão em cima de 2 casos
- Se a data de corte falhar, as passagens gravadas na ordem antiga distorcem a conversão dos primeiros meses
- Fechados com sinal pago dependem do F7 e o custo da degustação depende da política do D3; sem eles, esses pedaços ficam ocultos
- Extrair o hook da PainelPage pode mudar número do Financeiro; o teste do hook protege
- Origem vazia em dim_cliente vira Sem origem e pode dominar o gráfico por origem

---

### F10 · Piloto e ajustes

- **Nome no ClickUp:** Funil · F10 Piloto e ajustes
- **Prioridade:** Alta · **Estimativa:** 2 dias (14 h)
- **Data inicial:** qui 12/11/2026 · **Prazo:** seg 30/11/2026
- **Percurso:** Briefing & Planejamento → Dados → Construção → Teste técnico → Validação interna → Finalizado
- **Depende de:** F4 Travas no banco · F5 Tempo parado e follow up · F6 Degustação ligada ao negócio · F7 Fechado completo · F8 Biblioteca de cardápios · F9 Indicadores do funil · D1 Disponibilidade da data · D2 Distribuição do responsável · D3 Configuração por buffet
- **Precisa de fora:**
  - Buffet piloto escolhido pelo dono, com equipe disponível para o treino e para 3 check-ins de 30 minutos
  - Respostas do gestor às 11 decisões da página; as sem resposta seguem a recomendação
  - Decisão 9 da página (valores da coluna Status do controle de orçamentos) mapeada antes do dia 1
  - PDFs dos cardápios do buffet piloto
  - Janela de 2 semanas de calendário para o uso real

**Objetivo.** Rodar o funil e a agenda com um buffet real por 2 semanas e ajustar limites, travas e telas com o uso de verdade antes de abrir para os outros buffets.

**Entrega.** Funil, agenda, orçamento e cardápios rodando 2 semanas num buffet real, com os ajustes publicados e um relatório para o gestor com os números do período e a recomendação.

**Por que 2 dias.** Os 2 dias são de desenvolvimento: preparação, ensaio, treino, check-ins e ajustes, que somam 14 horas. As 2 semanas de uso correm no calendário e não contam. Ajuste que passar das 4 horas previstas vira tarefa nova na lista Construção.

#### Subtarefas

##### F10.1 Escolher o buffet piloto e marcar a janela

Briefing & Planejamento · 1 h · prazo qui 12/11

- [ ] Critérios: funil em uso, 1 a 3 pessoas no comercial, cardápios em PDF prontos e dono disponível
- [ ] Marcar início e fim das 2 semanas e os check-ins em D+2, D+5, D+9 e o fechamento em D+14
- [ ] Registrar a resposta de cada uma das 11 decisões ou a recomendação que passou a valer
- [ ] Definir quem usa e com que papel: dono, admin_equipe, editor e leitura
- [ ] Deixar o agente de WhatsApp desligado no piloto: o SDR é projeto à parte e o vazamento entre buffets ainda não foi corrigido

##### F10.2 Carregar a configuração e os cardápios do piloto

Dados · 2 h · prazo qui 12/11

- [ ] Preencher a configuração do D3: limites de parado por tipo de evento, cadência, prazos, validade, política de degustação e horário comercial
- [ ] Cadastrar a capacidade por dia ou turno e as datas bloqueadas do D1 e a regra de distribuição do D2
- [ ] Cadastrar os cardápios na tela Cardápios do F8 e conferir o total num negócio de teste
- [ ] Mapear a coluna Status do controle de orçamentos para etapas ou itens de checklist (decisão 9)
- [ ] Criar os logins da equipe pelo próprio sistema (Configurações, Usuários) com os papéis combinados
- [ ] Conferir os negócios abertos do buffet e a data de corte do F1b

##### F10.3 Ensaiar o piloto em produção

Teste técnico · 1,5 h · prazo qui 12/11

- [ ] Percorrer com um login de cada papel o caminho inteiro: Novo lead, Cardápio e orçamento, Qualificado, Degustação ou visita, Negociação, Fechado e Perdido
- [ ] Disparar cada trava do F4 e testar o destravar com justificativa pelo gestor
- [ ] Testar no celular a agenda Hoje, a baixa em 2 toques e o follow up com o link do WhatsApp
- [ ] Conferir que o login do piloto não vê dado de outro buffet
- [ ] Abrir cada falha como tarefa na lista Construção

##### F10.4 Treinar a equipe do piloto

Validação interna · 1,5 h · prazo qui 12/11

- [ ] Sessão de 1 hora com o roteiro do ensaio usando negócios reais do buffet
- [ ] Guia de uma página em docs/PILOTO-FUNIL.md: o que cada coluna pede, como destravar, onde ver o que fazer hoje
- [ ] Combinar o canal de ajustes e o que registrar em cada pedido: tela, negócio e o que a pessoa esperava

Arquivos: `docs/PILOTO-FUNIL.md`

##### F10.5 Acompanhar as 2 semanas

Validação interna · 2 h · prazo sex 27/11

- [ ] Check-ins de 30 minutos em D+2, D+5 e D+9 com o dono do buffet
- [ ] Ler no banco, só com SELECT, as passagens de fato_lead_etapa, os destraves com justificativa, os compromissos sem baixa e os follow ups atrasados
- [ ] Consolidar os pedidos numa lista com prioridade: trava, limite, texto ou tela
- [ ] Separar ajuste do piloto de pedido novo, que vai para o planejamento

##### F10.6 Aplicar os ajustes do piloto

Construção · 4 h · prazo seg 30/11

- [ ] Calibrar os limites de atenção e crítico por etapa e tipo, a cadência e os prazos com o tempo médio medido no F9
- [ ] Afrouxar ou reforçar a trava que mais gerou destrave, sempre no banco e por migração em supabase/migrations
- [ ] Corrigir textos e telas pedidos, seguindo as regras de escrita
- [ ] Atualizar os padrões fixos do D3 para os próximos buffets quando o piloto mostrar valor melhor
- [ ] Rodar npm test a cada ajuste e manter arquivo ROLLBACK-*.sql para mudança de trava

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_ajustes_do_piloto.sql`

##### F10.7 Fechar o relatório e publicar os ajustes

Validação interna · 2 h · prazo seg 30/11

- [ ] Relatório para o gestor em página: números do F9 no período, travas acionadas, destraves, ajustes feitos e pendências
- [ ] Recomendação de abrir para os próximos buffets ou de rodar mais uma rodada
- [ ] Aplicar as migrações pelo MCP supabase, commit com autor 304929164+regratech@users.noreply.github.com e deploy na Vercel
- [ ] Avisar a equipe do piloto do que mudou

#### Critérios de aceite

- [ ] Buffet piloto com configuração, cardápios e logins carregados antes do dia 1
- [ ] Equipe treinada e guia de uma página entregue
- [ ] 2 semanas de uso com os 3 check-ins registrados
- [ ] Lista de ajustes priorizada e os ajustes do piloto publicados
- [ ] Relatório entregue ao gestor com os números do período e a recomendação

#### Riscos

- PDFs ou respostas do gestor atrasarem empurram a janela inteira
- Se a equipe não abrir a agenda, o piloto mede pouco e os limites ficam sem calibrar
- Mudança de trava no banco durante o uso pode barrar a equipe; aplicar fora do horário comercial e com rollback pronto
- Buffet com poucos leads em 2 semanas deixa os números do F9 com amostra pequena
- Pedido novo tratado como ajuste estoura os 2 dias

---

## Agente SDR de WhatsApp

28 dias úteis, de sex 13/11/2026 a seg 04/01/2027.

### S1 · Fase A do SDR: isolamento, estados e briefing

- **Nome no ClickUp:** Funil · S1 Fase A do SDR: isolamento, estados e briefing
- **Prioridade:** Alta · **Estimativa:** 9,5 dias (66 h)
- **Data inicial:** sex 13/11/2026 · **Prazo:** sex 27/11/2026
- **Percurso:** Criação de fluxo → Dados → Construção → Front-end → Teste técnico → Validação interna → Finalizado
- **Depende de:** F1 Etapas na ordem nova · F4 Travas no banco · D1 Disponibilidade da data · D3 Configuração por buffet · F5 Tempo parado e follow up · P1 Permissão de papéis
- **Precisa de fora:**
  - Decisão 5 (a IA pode falar de preço antes dos 8 campos): até a resposta, a IA pede tipo de evento e convidados e avisa que os valores seguem depois
  - Evolution da VPS na versão 2.3.0 ou mais nova, conferida pelo dono antes de ligar o segredo do webhook
  - Um chip de teste com WhatsApp e histórico de uso para o buffet de teste
  - Acesso ao n8n e à Evolution da VPS para importar o workflow 03 e configurar o webhook

**Objetivo.** Fazer a IA atender o Novo lead no número de cada buffet sem vazar dado entre buffets e sem falar por cima da equipe. Ela grava a ficha aos poucos, confere a data e entrega o lead a uma pessoa.

**Entrega.** Um número de buffet de teste ligado ao workflow 03. A IA responde o lead, grava os 8 campos no negócio certo e informa a data em 3 níveis. Ela para sozinha quando a equipe responde pelo celular e volta depois de 4 horas ou pelo botão. O responsável recebe aviso no sino do CRM e por e-mail. Estão no ar sdr-entrada, sdr-ferramentas e sdr-enviar, com as migrações de isolamento, estados e fila.

**Por que 9,5 dias.** Ajustado na revisão. Entram a base de respostas do buffet em banco, tela e ferramenta (5 h), a gravação da primeira mensagem com o cancelamento da cadência (2 h), as datas livres mais próximas (1,5 h), o aviso fixo fora do horário (1,5 h) e devolver a aba WhatsApp ao /admin (0,5 h). O bloco passa de 56 h para 66,5 h.

**Atenção ao construir**

- WhatsAppAdmin.tsx não está montado: AdminPage.tsx tirou a aba e o item do menu em 02/09/2026. A subtarefa das instâncias no /admin devolve o TabsContent, a entrada em ABAS e o item no Sidebar.
- O agente-whatsapp já foi republicado no F1: aqui sobra desligar o modo atendimento da instância global.
- Gravar primeira_mensagem_em, primeira_resposta_em e cliente_respondeu, colunas do F5, para a cadência ser cancelada quando o lead responde.

#### Subtarefas

##### S1.1 Desenhar o fluxo da fase A e o contrato das funções

Criação de fluxo · 2,5 h · prazo sex 13/11

- [ ] Desenhar a sequência: webhook da Evolution, n8n, sdr-entrada (receber), espera de 8 s, sdr-entrada (pegar), agente do n8n com as ferramentas, sdr-enviar
- [ ] Definir o ticket: conversa_id, empresa_id, instancia_id e validade de 10 minutos, assinado com HMAC-SHA256 pelo segredo SDR_TICKET_SECRET, que o n8n nunca vê
- [ ] Definir o que a ação pegar devolve: processar, estado, etapa, teto_ia, fase_ia, campos que faltam, 40 últimas mensagens, resumo e ticket
- [ ] Listar entrada e saída das ferramentas da fase A: atualizar_ficha, consultar_data, passar_para_pessoa e marcar_nao_lead
- [ ] Registrar as regras fixas: sem service_role, sem nó Postgres ou Supabase e sem Postgres Chat Memory no n8n; chave global da Evolution só nos secrets do Supabase
- [ ] Escrever o desenho numa seção nova SDR por buffet em docs/AGENTE-WHATSAPP.md

Arquivos: `docs/AGENTE-WHATSAPP.md`

##### S1.2 Escrever o prompt e os textos fixos da fase A

Criação de fluxo · 2,5 h · prazo sex 13/11

- [ ] Prompt por teto da etapa: conduz em Novo lead, só logística em Degustação ou visita e calada de Negociação em diante
- [ ] Coleta dos 8 campos com no máximo 2 perguntas por mensagem e um próximo passo no fim de cada resposta
- [ ] Preço até a resposta da decisão 5: pedir tipo de evento e convidados e avisar que os valores seguem depois
- [ ] Mapear os gatilhos de passagem que valem na fase A (1 a 3, 6 a 13 e 15 a 19) com o tipo total ou tarefa
- [ ] Ficha completa vira passagem de tarefa para a equipe mandar o cardápio enquanto a fase B não liga
- [ ] Textos fixos de passagem com prazo, fora do horário (padrão 9h às 18h até o D3), limite diário e erro técnico, dentro das regras de escrita
- [ ] Separar lead de fornecedor, candidato a vaga e engano, que viram marcar_nao_lead sem negócio

Arquivos: `integracao/n8n/03-sdr-atendimento.json`, `docs/AGENTE-WHATSAPP.md`

##### S1.3 Isolar o atendimento pela instância do buffet

Dados · 2,5 h · prazo seg 16/11

- [ ] Migração nova com check em whatsapp_instancia: atendimento_ativo só com empresa_id preenchido
- [ ] Colunas novas em whatsapp_instancia: fase_ia (A, B, C ou D, padrão A), volta_ia_horas (padrão 4) e webhook_segredo_hash
- [ ] empresa_atendimento_id fica só na instância global; nas instâncias de buffet a empresa do atendimento é instancia.empresa_id
- [ ] whatsapp_vinculo continua com telefone único, mas só vale na instância global (número central da Regra 3)
- [ ] Coluna nova dim_cliente.nao_contatar (boolean, padrão false) para o gatilho 16
- [ ] Ensaiar com execute_sql do MCP supabase entre begin e rollback antes do apply_migration

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_sdr_isolamento.sql (novo)`

##### S1.4 Criar os estados da conversa e a fila no Postgres

Dados · 3 h · prazo seg 16/11

- [ ] whatsapp_conversa ganha estado (ia, aguardando_humano ou humano, com check), estado_desde, motivo_passagem, passagem_resumo, assumida_por (public.usuario), ultima_msg_equipe_em e resumo
- [ ] whatsapp_mensagem ganha papel equipe no check, empresa_id carimbado da conversa por gatilho, usuario_id, texto_hash, situacao (pendente, processando, respondida, ignorada, descartada ou erro) e tentativas
- [ ] Índice único (conversa_id, wa_message_id) onde wa_message_id não é nulo, contra o reenvio do webhook
- [ ] Índice idx_whatsapp_mensagem_fila em (situacao, criado_em) para pendente e erro
- [ ] Função public.whatsapp_fila_pegar(_conversa_id) com for update skip locked, que marca processando e devolve as pendentes
- [ ] pg_cron a cada 5 minutos: processando há mais de 3 minutos vira erro com tentativas + 1; na terceira tentativa vira aviso à equipe

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_sdr_estados_e_fila.sql (novo)`

##### S1.5 Abrir as tabelas whatsapp_* ao buffet e criar os avisos

Dados · 2,5 h · prazo seg 16/11

- [ ] Policies de leitura em whatsapp_conversa e whatsapp_mensagem por empresa_id = private.current_empresa_id() para dono, gerente e comercial (a regra fina por responsável fica no S2)
- [ ] Tirar wa_admin de whatsapp_conversa e whatsapp_mensagem: o admin da Regra 3 não lê conversa; wa_admin segue em whatsapp_instancia e whatsapp_vinculo
- [ ] Leitura de whatsapp_instancia para dono e gerente da própria empresa, sem webhook_segredo_hash (grant por coluna)
- [ ] Tabela nova public.crm_aviso (empresa_id, usuario_id, tipo, conversa_id, lead_id, motivo, resumo, lido_em) com as quatro policies do CRM e o gatilho public.crm_touch()
- [ ] Nenhuma escrita do navegador em whatsapp_conversa e whatsapp_mensagem: o estado muda só por RPC e pelas Edge Functions
- [ ] Conferir get_advisors do MCP supabase depois de aplicar

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_sdr_policies_e_avisos.sql (novo)`

##### S1.6 Criar a volta para a IA

Dados · 2 h · prazo ter 17/11

- [ ] RPC public.whatsapp_devolver_ia(_conversa_id) para dono, gerente e comercial da empresa, recusada quando o teto da etapa é calada
- [ ] Função public.whatsapp_volta_automatica() que devolve para ia as conversas em humano com ultima_msg_equipe_em mais antiga que volta_ia_horas
- [ ] Nunca volta sozinha de Negociação em diante nem de aguardando_humano sem resposta da equipe
- [ ] pg_cron a cada 10 minutos chamando a função
- [ ] Toda troca de estado grava crm_interacao com lead_id

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_sdr_volta_ia.sql (novo)`

##### S1.7 Separar a lógica pura em src/lib/sdr.ts

Construção · 3 h · prazo ter 17/11

- [ ] Funções sem Deno e sem Supabase, no padrão de src/lib/kirvano.ts: decidirEntrada, proximoEstado, podeVoltarParaIa, assinarTicket, conferirTicket e telefoneDoPayload
- [ ] decidirEntrada separa texto, mídia, grupo, eco do robô e mensagem da equipe pelo celular
- [ ] telefoneDoPayload usa o remoteJid e, quando vier @lid, o campo alternativo do payload
- [ ] Ticket com Web Crypto (HMAC-SHA256), validade e comparação em tempo constante como o segredoConfere do agente-whatsapp
- [ ] Bloco espelhado em supabase/functions/_shared/sdr.ts

Arquivos: `src/lib/sdr.ts (novo)`, `supabase/functions/_shared/sdr.ts (novo)`

##### S1.8 Criar a recepção na Edge Function sdr-entrada

Construção · 4 h · prazo qua 18/11

- [ ] Ação receber confere x-agente-secret e o x-webhook-segredo da instância contra webhook_segredo_hash
- [ ] Empresa sai só da instância; nas instâncias de buffet o vínculo por telefone não é consultado
- [ ] Eco do próprio envio (wa_message_id conhecido ou texto_hash enviado nos últimos 2 minutos) vira ignorada
- [ ] fromMe que não é do robô grava papel equipe, põe a conversa em humano, grava ultima_msg_equipe_em e descarta as pendentes da IA
- [ ] Mensagem do lead entra como pendente, com dedupe pelo índice único e a resposta pede aguardar 8 s
- [ ] Áudio, foto e documento ficam registrados com o tipo e abrem passagem de tarefa (gatilho 12); o arquivo só é baixado no S2
- [ ] Conversa de atendimento não encerra mais em 24h: uma por telefone e instância, como o índice idx_whatsapp_conversa_aberta já pede

Arquivos: `supabase/functions/sdr-entrada/index.ts (novo)`

##### S1.9 Criar a ação pegar com o contexto e o ticket

Construção · 3 h · prazo qua 18/11

- [ ] Se chegou mensagem mais nova na conversa, devolve descartar: a execução mais nova responde tudo junto
- [ ] Chama whatsapp_fila_pegar e junta as pendentes num texto só
- [ ] Acha o negócio aberto pelo telefone na empresa (dim_cliente pelos 8 últimos dígitos e fato_lead fora de fechado e perdido) e amarra whatsapp_conversa.lead_id
- [ ] Cliente com evento fechado ou negócio em etapa calada devolve processar falso e passa para pessoa (gatilho 15), sem negócio novo
- [ ] Perdido com última etapa em Novo lead, Cardápio e orçamento ou Qualificado volta para a IA; nos outros casos vira tarefa para uma pessoa
- [ ] Devolve etapa, teto_ia da tabela de etapas do F1, fase_ia, lead_coleta_faltando, 40 últimas mensagens, resumo e ticket
- [ ] Mantém o teto de AGENTE_LIMITE_DIA mensagens por telefone

Arquivos: `supabase/functions/sdr-entrada/index.ts`

##### S1.10 Criar a ferramenta que grava a ficha aos poucos

Construção · 4 h · prazo qui 19/11

- [ ] Edge Function nova sdr-ferramentas: confere o ticket e usa só o empresa_id e o conversa_id dele; empresa no corpo é ignorada
- [ ] Todas as consultas pelo helper escopoEmpresa, trazido do agente-whatsapp
- [ ] atualizar_ficha cria o negócio em novo só quando não há aberto, com cliente pelo telefone (origem whatsapp) e responsável pela regra do D2 (sem regra, o dono)
- [ ] Grava campo a campo em fato_lead (tipo_evento_id, data_desejada, pax_estimado, local_evento, titulo) e em lead_ficha (cidade, hora_inicio, tema, tipo_servico, verba, restricoes, bebidas, gastronomia) sem apagar o que já existe
- [ ] Tipo de evento por nome aproximado em dim_tipo_evento e tipo de serviço casado com TIPOS_SERVICO
- [ ] Devolve o que falta por lead_coleta_faltando e grava crm_interacao do tipo whatsapp com lead_id
- [ ] Cada chamada fica registrada em whatsapp_mensagem.ferramentas, como hoje

Arquivos: `supabase/functions/sdr-ferramentas/index.ts (novo)`, `src/lib/crm.ts`

##### S1.11 Criar a consulta de data, a passagem e o não lead

Construção · 2,5 h · prazo qui 19/11

- [ ] consultar_data chama a função de disponibilidade do D1 e devolve só livre, a confirmar ou reservada
- [ ] Evento a menos de 30 dias ou a mais de 24 meses vira passagem de tarefa (gatilho 6)
- [ ] passar_para_pessoa(motivo, resumo de até 5 linhas, total ou tarefa): total põe em aguardando_humano; tarefa mantém ia; as duas criam crm_aviso
- [ ] marcar_nao_lead grava o motivo na conversa e não abre negócio
- [ ] Pedido para parar de receber mensagem marca dim_cliente.nao_contatar e passa para pessoa

Arquivos: `supabase/functions/sdr-ferramentas/index.ts`

##### S1.12 Criar a Edge Function sdr-enviar

Construção · 3 h · prazo qui 19/11

- [ ] Confere o ticket e o estado de novo antes de enviar: se a conversa virou humano no meio, a resposta fica descartada e não sai
- [ ] Envia pela Evolution (sendText) com EVOLUTION_API_KEY dos secrets do Supabase; o n8n não guarda a chave global
- [ ] Grava papel assistant com wa_message_id, texto_hash, modelo e tokens e marca as pendentes como respondidas
- [ ] Divide respostas acima de 4000 caracteres e mantém o delay de 1200 ms
- [ ] Falha da Evolution devolve as mensagens para erro na fila, sem texto técnico no WhatsApp

Arquivos: `supabase/functions/sdr-enviar/index.ts (novo)`

##### S1.13 Pôr segredo no webhook de cada instância

Construção · 2 h · prazo seg 23/11

- [ ] whatsapp-instancia ganha a ação gerar_segredo, que grava o hash em webhook_segredo_hash e mostra o segredo uma vez
- [ ] configurarWebhook manda headers com x-webhook-segredo (Evolution 2.3.0 ou mais nova) e aponta as instâncias de buffet para o secret novo N8N_SDR_WEBHOOK_URL
- [ ] Instância global continua no workflow 01 e no N8N_WEBHOOK_URL
- [ ] Ordem de ligar: configurar a Evolution de todas as instâncias antes de a checagem valer no sdr-entrada, porque 403 não tem retentativa

Arquivos: `supabase/functions/whatsapp-instancia/index.ts`

##### S1.14 Montar o workflow 03 do SDR no n8n

Construção · 4 h · prazo seg 23/11

- [ ] integracao/n8n/03-sdr-atendimento.json novo, um workflow só para todos os buffets
- [ ] Webhook sem o filtro de fromMe do 01 (hoje o nó Mensagem válida? descarta) e com key.id e messageType normalizados
- [ ] Chama receber, espera 8 s no nó Wait, chama pegar e para quando processar vier falso
- [ ] Nó AI Agent com OpenAI Chat Model e as ferramentas como HTTP Request Tool para sdr-ferramentas, com o ticket no header
- [ ] Histórico e resumo entram no prompt a partir do pegar; nenhum nó de memória
- [ ] Resposta final e caminho de erro vão para sdr-enviar
- [ ] Exportar sem segredo (placeholders SUBSTITUA_) e commitar a cada mudança

Arquivos: `integracao/n8n/03-sdr-atendimento.json (novo)`

##### S1.15 Avisar a equipe por e-mail e pelo número central

Construção · 2,5 h · prazo ter 24/11

- [ ] Cada crm_aviso de passagem gera e-mail ao responsável do negócio (sem responsável, dono e gerentes) com motivo, resumo e link para o negócio
- [ ] Modelo de fábrica novo aviso_conversa em supabase/functions/_shared/modelos-de-fabrica.ts, dentro das regras de escrita
- [ ] Reforço pelo número central regra3 só para vínculos com recebe_notificacoes; nunca pelo número do buffet
- [ ] transferir_para_humano do agente-whatsapp deixa de devolver notificar pelo número do atendimento

Arquivos: `supabase/functions/_shared/modelos-de-fabrica.ts`, `supabase/functions/_shared/email.ts`, `supabase/functions/sdr-ferramentas/index.ts`, `supabase/functions/agente-whatsapp/index.ts`

##### S1.16 Republicar o agente-whatsapp só no número central

Construção · 1 h · prazo ter 24/11

- [ ] Publicar a versão do repositório no lugar da v15, que cria o lead em qualificado e o banco recusa
- [ ] Modo atendimento desligado na instância global; o modo gestor segue só no número central
- [ ] Conferir no list_edge_functions do MCP supabase que a versão nova está no ar

Arquivos: `supabase/functions/agente-whatsapp/index.ts`

##### S1.17 Mostrar as instâncias por buffet no /admin

Front-end · 3 h · prazo ter 24/11

- [ ] WhatsAppAdmin.tsx passa a listar várias instâncias, com botão de nova instância que escolhe o buffet (BuffetPicker) e gera o instance_name
- [ ] Por instância: conectar pelo QR, status, gerar segredo do webhook, fase_ia, volta_ia_horas e ligar o agente
- [ ] Esconder empresa_atendimento_id nas instâncias de buffet
- [ ] Tirar a leitura de whatsapp_conversa e whatsapp_mensagem do painel do admin (consultas perto das linhas 162 e 390)
- [ ] FiltroDropdown no lugar de select e explicações em InfoDica

Arquivos: `src/components/admin/WhatsAppAdmin.tsx`, `src/components/crm/BuffetPicker.tsx`

##### S1.18 Mostrar os avisos no cabeçalho

Front-end · 1,5 h · prazo ter 24/11

- [ ] Sino no TopBar com a contagem de crm_aviso não lidos, esperando o empresaId do useCrm
- [ ] Lista curta com motivo, cliente, há quanto tempo e link para o negócio; marcar como lido
- [ ] No celular a lista abre em tela cheia

Arquivos: `src/components/TopBar.tsx`, `src/hooks/use-crm-empresa.ts`

##### S1.19 Criar a base de respostas do buffet

Dados · 1,5 h · prazo qua 25/11 · incluída na revisão

- [ ] Tabela public.sdr_base_resposta (empresa_id, pergunta, resposta, tags text[], ativo, atualizado_em) com as quatro políticas do CRM e escrita só com private.e_gestor_crm()
- [ ] Gatilho public.crm_touch() em atualizado_em
- [ ] Perguntas padrão sem resposta: endereço, estacionamento, capacidade, o que está incluso e acessibilidade
- [ ] Índice por empresa_id e ativo
- [ ] Por quê: Novo lead: a IA tira dúvidas simples com a base do buffet. O gatilho 11 é duas perguntas que a base não responde. Hoje só existe o texto livre instrucoes_extra da instância.

##### S1.20 Editar a base de respostas na tela

Front-end · 2 h · prazo qua 25/11 · incluída na revisão

- [ ] Seção Base de respostas em ConfiguracoesCrmPage.tsx com pergunta, resposta e ativo
- [ ] Busca com CampoBusca
- [ ] InfoDica explicando que a IA só responde o que está aqui
- [ ] Só o gestor edita; textos pelas regras de escrita
- [ ] Por quê: Sem tela o buffet não preenche a base e a IA passa tudo para pessoa.

##### S1.21 Dar a base de respostas à IA

Construção · 1,5 h · prazo qua 25/11 · incluída na revisão

- [ ] Ferramenta consultar_base em sdr-ferramentas com a empresa do ticket
- [ ] Resposta vazia soma em whatsapp_conversa.sem_resposta_seguidas; duas seguidas abrem passagem total (gatilho 11)
- [ ] Endereço e estacionamento do D3 entram como respostas fixas
- [ ] Caso em src/test/sdr.test.ts
- [ ] Por quê: Liga a base à conversa e ao gatilho 11.

##### S1.22 Gravar a primeira mensagem e o contato do lead

Construção · 2 h · prazo qua 25/11 · incluída na revisão

- [ ] sdr-entrada grava fato_lead.primeira_mensagem_em na primeira mensagem do lead
- [ ] sdr-enviar ou a mensagem da equipe grava primeira_resposta_em e primeira_resposta_por (ia ou equipe)
- [ ] Mensagem do lead grava crm_interacao whatsapp com lead_id e cliente_respondeu verdadeiro, no máximo uma a cada 30 minutos
- [ ] Isso cancela a cadência do F5 e atualiza ultimo_contato_em
- [ ] Negócio criado pela IA grava canal_entrada whatsapp
- [ ] Por quê: O F5 cria primeira_mensagem_em e primeira_resposta_em vazias até o S1 gravar, mas o S1 não grava. A página diz que os follow ups pendentes somem quando o lead responde.

##### S1.23 Oferecer as datas livres mais próximas

Dados · 1,5 h · prazo qui 26/11 · incluída na revisão

- [ ] Função public.proximas_datas_livres(_empresa, _data, _hora, _qtd default 3) security definer sobre private.disponibilidade do D1
- [ ] Procura até 30 dias antes e depois, primeiro o mesmo dia da semana
- [ ] Execute só para service_role
- [ ] consultar_data devolve as opções quando a data está reservada; nunca garante nem reserva
- [ ] Ensaio com a data de um fechado
- [ ] Por quê: Outros caminhos, Data ocupada: a IA oferece as datas livres mais próximas. O risco do D1 empurra isso para o S e nenhum bloco S faz.

##### S1.24 Responder fora do horário nas etapas caladas

Construção · 1,5 h · prazo qui 26/11 · incluída na revisão

- [ ] sdr-entrada, com a conversa em humano, teto calada ou chama e fora de crm_horario_atendimento, manda uma vez crm_config_comercial.aviso_fora_horario pelo sdr-enviar, sem IA, com papel sistema
- [ ] Não repete até a equipe responder
- [ ] Sem texto cadastrado não manda nada
- [ ] Cliente com evento fechado gera crm_aviso também para lead_ficha.coordenacao_usuario_id
- [ ] Por quê: Negociação: fora do horário comercial o sistema, sem IA, manda uma vez um aviso fixo cadastrado pelo buffet. Fechado: a conversa vai para o responsável ou para a coordenação.

##### S1.25 Testar a lógica do SDR com vitest

Teste técnico · 3 h · prazo qui 26/11

- [ ] src/test/sdr.test.ts: ticket vencido, adulterado ou com empresa trocada é recusado
- [ ] Eco do robô é ignorado e mensagem da equipe pelo celular vira humano
- [ ] Volta para a IA só depois de volta_ia_horas e nunca em etapa calada
- [ ] Espelho: o bloco de supabase/functions/_shared/sdr.ts é igual ao de src/lib/sdr.ts, como em kirvano.test.ts
- [ ] Os 8 campos que atualizar_ficha grava batem com lead_coleta_faltando, no padrão de ficha-do-lead.test.ts
- [ ] npm test verde

Arquivos: `src/test/sdr.test.ts (novo)`

##### S1.26 Ensaiar a fase A com chip de teste

Teste técnico · 3 h · prazo sex 27/11

- [ ] Buffet de teste com instância própria; três mensagens em 5 s geram uma resposta só
- [ ] Conversa real fecha os 8 campos e o cartão aparece em Novo lead sem faltas
- [ ] Equipe responde pelo celular do chip e a IA para na hora; com volta_ia_horas curto no ensaio, ela volta
- [ ] Data com fechado ou operação responde reservada; cliente com fechado não abre negócio
- [ ] Mesmo telefone no dia seguinte não cria negócio novo
- [ ] Webhook sem o segredo é recusado; logs das três funções sem erro no get_logs do MCP

##### S1.27 Publicar e conferir a fase A

Validação interna · 1,5 h · prazo sex 27/11

- [ ] Aplicar as migrações pelo MCP supabase e publicar sdr-entrada, sdr-ferramentas, sdr-enviar e whatsapp-instancia
- [ ] Commit com autor 304929164+regratech@users.noreply.github.com para o deploy da Vercel
- [ ] Dono confere uma conversa do ensaio no negócio, o sino e o e-mail de aviso
- [ ] Atualizar docs/AGENTE-WHATSAPP.md com os secrets novos (SDR_TICKET_SECRET e N8N_SDR_WEBHOOK_URL)

Arquivos: `docs/AGENTE-WHATSAPP.md`

#### Critérios de aceite

- [ ] Com dois números ligados, nenhuma leitura ou escrita das funções do SDR usa empresa que não veio da instância ou do ticket
- [ ] Nenhuma resposta da IA sai com a conversa em aguardando_humano ou humano
- [ ] Mensagem da equipe pelo celular aparece com papel equipe e para a IA em até 10 s
- [ ] O mesmo telefone em dias diferentes fica com um negócio só
- [ ] No fim do ensaio lead_coleta_faltando devolve vazio para o negócio criado pela IA
- [ ] Data com fechado ou operação responde reservada
- [ ] Webhook sem o segredo da instância é recusado
- [ ] Passagem gera aviso no sino e e-mail ao responsável em até 1 minuto
- [ ] n8n sem nó Postgres, sem service_role e sem a chave global da Evolution
- [ ] npm test verde com sdr.test.ts

#### Riscos

- A Evolution pode mandar o eco do envio pela API como fromMe antes de devolver o id; sem o texto_hash a IA se desligaria sozinha a cada resposta
- Contato que chega com @lid no lugar do telefone quebra a busca do negócio e duplica o lead; conferir o payload real da versão instalada
- Baileys fere os termos do WhatsApp Business e o número do buffet pode ser banido; só responder reduz o risco, mas não elimina
- Ligar a checagem do segredo antes de configurar a Evolution corta mensagens sem retentativa
- O workflow do n8n fica fora do git se o JSON não for exportado a cada mudança
- Nome ou formato da tabela de etapas do F1 e da função do D1 diferente do previsto atrasa as ferramentas

---

### S2 · Central de conversas no Regra+

- **Nome no ClickUp:** Funil · S2 Central de conversas no Regra+
- **Prioridade:** Alta · **Estimativa:** 7 dias (49 h)
- **Data inicial:** seg 30/11/2026 · **Prazo:** qua 09/12/2026
- **Percurso:** Briefing & Planejamento → Dados → Construção → Front-end → Teste técnico → Validação interna → Finalizado
- **Depende de:** S1 Fase A do SDR: isolamento, estados e briefing · F3 Agenda comercial · F5 Tempo parado e follow up · P1 Permissão de papéis
- **Precisa de fora:**
  - Plano do Supabase que comporte a mídia no Storage (o Free não comporta), decisão do dono
  - Decisão 4 (cadência de follow up), que define quando o rascunho aparece para envio

**Objetivo.** Dar à equipe uma caixa de entrada dentro do Regra+ para acompanhar a IA, assumir a conversa e responder sem sair do sistema. Toda escrita passa pelo servidor e cada perfil vê só o que lhe cabe.

**Entrega.** A tela Conversas no CRM, ao vivo. A equipe vê as conversas do buffet, assume, responde com texto ou PDF e devolve à IA. Ela também envia o follow up com o rascunho em um clique. A ficha e o resumo da passagem ficam ao lado. O dono reconecta o número pela própria central.

**Por que 7 dias.** As subtarefas somam 49 horas, abaixo do alvo de 9 dias. Estados, captura do celular, policies e avisos já saem no S1. Esta primeira versão deixa etiquetas, notas internas, respostas prontas e status de entrega para depois.

**Atenção ao construir**

- supabase/functions/_shared/evolution.ts com sendMedia nasce aqui; o S3 usa.

#### Subtarefas

##### S2.1 Definir quem vê e quem responde cada conversa

Briefing & Planejamento · 1,5 h · prazo seg 30/11

- [ ] Dono e gerente veem todas as conversas do buffet
- [ ] Comercial vê as do negócio em que é responsável e as sem responsável; operacional e financeiro não veem
- [ ] Admin da Regra 3 não lê conversa
- [ ] Devolver à IA só até Qualificado; de Negociação em diante a conversa é sempre de uma pessoa
- [ ] Proteções do envio pelo painel: 30 follow ups por dia por número, intervalo mínimo entre envios, só para quem escreveu nos últimos 30 dias e nunca para nao_contatar
- [ ] Validar a regra com o dono antes de construir

Arquivos: `docs/AGENTE-WHATSAPP.md`

##### S2.2 Ajustar a RLS da central e criar o bucket de mídia

Dados · 3,5 h · prazo ter 01/12

- [ ] Função private.pode_ver_conversa(_conversa_id) com a regra do perfil, security definer e sem private.e_admin
- [ ] Policies de select em whatsapp_conversa e whatsapp_mensagem com essa função, usando o empresa_id carimbado na mensagem
- [ ] whatsapp_conversa e whatsapp_mensagem na publicação supabase_realtime com replica identity full, no padrão de 20260911120000_realtime_acoes.sql
- [ ] Bucket privado whatsapp-midia com pasta <empresa_id>/<conversa_id>/, limite de 10 MB e leitura pela mesma regra
- [ ] Teste de RLS pelo execute_sql com set role authenticated e request.jwt.claims de dois buffets

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_central_conversas.sql (novo)`

##### S2.3 Criar as RPCs de assumir, devolver e marcar como lida

Dados · 2 h · prazo ter 01/12

- [ ] whatsapp_assumir(_conversa_id): estado humano, assumida_por e estado_desde, recusada para quem não pode ver
- [ ] Ligar whatsapp_devolver_ia do S1 à tela e conferir o bloqueio de Negociação em diante
- [ ] Tabela nova whatsapp_leitura (conversa_id, usuario_id, lida_ate) e RPC whatsapp_marcar_lida para o contador de não lidas
- [ ] Cada troca de estado grava crm_interacao com lead_id e usuario_id

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_central_conversas_rpc.sql (novo)`

##### S2.4 Criar a Edge Function conversa-enviar

Construção · 4 h · prazo qua 02/12

- [ ] Recebe o JWT do usuário e confere private.pode_ver_conversa antes de qualquer envio
- [ ] Envia pela Evolution (sendText) da instância da conversa e grava papel equipe com usuario_id e wa_message_id, para o eco ser reconhecido
- [ ] Envio pelo painel põe a conversa em humano e grava ultima_msg_equipe_em
- [ ] Proteções no servidor: nao_contatar bloqueia; follow up só para quem escreveu nos últimos 30 dias; teto de 30 follow ups por dia por instância; intervalo mínimo de 20 s
- [ ] Mensagem de erro em português para a tela e situacao erro na mensagem que não saiu

Arquivos: `supabase/functions/conversa-enviar/index.ts (novo)`

##### S2.5 Enviar e receber mídia

Construção · 4,5 h · prazo qua 02/12

- [ ] Helper novo supabase/functions/_shared/evolution.ts com sendText e sendMedia, usado pela central e pela IA
- [ ] conversa-enviar aceita arquivo do bucket whatsapp-midia e manda com sendMedia por URL assinada de 5 minutos e fileName com extensão
- [ ] sdr-entrada baixa a mídia recebida com /chat/getBase64FromMediaMessage da instância e grava no bucket da empresa
- [ ] whatsapp_mensagem ganha midia_path, midia_tipo, midia_nome e midia_tamanho
- [ ] webhookBase64 segue desligado no configurarWebhook e o S3 da Evolution não é usado
- [ ] Áudio fica guardado para ouvir na central; a IA continua passando para pessoa (gatilho 12) até existir transcrição

Arquivos: `supabase/functions/_shared/evolution.ts (novo)`, `supabase/functions/conversa-enviar/index.ts`, `supabase/functions/sdr-entrada/index.ts`, `supabase/migrations/AAAAMMDDhhmmss_whatsapp_midia.sql (novo)`

##### S2.6 Montar o pacote da passagem

Dados · 2 h · prazo qua 02/12

- [ ] RPC whatsapp_passagem(_conversa_id) com motivo, resumo, última mensagem do cliente como veio, ficha com o que falta, etapa, dias na etapa e responsável
- [ ] Datas consultadas tiradas de whatsapp_mensagem.ferramentas (consultar_data)
- [ ] Cardápios enviados entram quando o S3 existir
- [ ] Cronômetro conta desde estado_desde em aguardando_humano

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_central_conversas_rpc.sql`

##### S2.7 Deixar o dono reconectar o número do buffet

Construção · 2 h · prazo qui 03/12

- [ ] whatsapp-instancia aceita dono e gerente da empresa da instância nas ações status, conectar e reiniciar
- [ ] Gerar segredo, configurar webhook e mudar fase_ia continuam só com o admin
- [ ] Status desconectada cria crm_aviso ao dono

Arquivos: `supabase/functions/whatsapp-instancia/index.ts`

##### S2.8 Criar a tela Conversas com a lista

Front-end · 5 h · prazo qui 03/12

- [ ] Rota /crm/conversas no CrmLayout, item Conversas no Sidebar (feature crm) e título Conversas em src/lib/page-title.ts
- [ ] Lista com nome, telefone, última mensagem, estado (IA, aguardando pessoa ou pessoa), não lidas, responsável e cronômetro de espera
- [ ] Aguardando pessoa primeiro, pelo tempo de espera; cronômetro âmbar aos 10 minutos e vermelho aos 15, o prazo da frase de passagem
- [ ] Busca por nome ou telefone e filtros de estado e responsável com FiltroDropdown, dois por linha no celular
- [ ] Consultas esperam o empresaId do useCrm e usam React Query

Arquivos: `src/pages/crm/ConversasPage.tsx (novo)`, `src/App.tsx`, `src/components/Sidebar.tsx`, `src/lib/page-title.ts`

##### S2.9 Criar a leitura da conversa com a caixa de resposta

Front-end · 6 h · prazo sex 04/12

- [ ] Balões por papel (lead, IA, equipe e sistema) com hora e autor da equipe
- [ ] Histórico carregado por páginas de 50 mensagens
- [ ] Mídia aberta por URL assinada curta; PDF e imagem anexados pela caixa de resposta
- [ ] Botões assumir e devolver à IA com ConfirmDialog; devolver some de Negociação em diante
- [ ] Mensagem que não saiu mostra não enviada e tentar de novo
- [ ] No celular lista e conversa ficam em telas separadas e a caixa não fica sob o teclado (use-altura-teclado)

Arquivos: `src/components/crm/conversas/ConversaLeitura.tsx (novo)`, `src/components/crm/conversas/CaixaDeResposta.tsx (novo)`, `src/hooks/use-altura-teclado.ts`

##### S2.10 Mostrar a ficha e a passagem ao lado

Front-end · 3 h · prazo seg 07/12

- [ ] Painel com motivo, resumo, última mensagem e cronômetro vindos de whatsapp_passagem
- [ ] Ficha com os 8 campos marcando o que falta, por coletaFaltando de src/lib/crm.ts
- [ ] Etapa, dias na etapa e responsável, com botão para abrir o negócio no LeadForm
- [ ] Explicações em InfoDica, sem texto solto na tela

Arquivos: `src/components/crm/conversas/PainelDaConversa.tsx (novo)`, `src/components/crm/LeadForm.tsx`

##### S2.11 Ligar o Realtime da central

Front-end · 2,5 h · prazo seg 07/12

- [ ] Hook novo use-conversas-ao-vivo.ts no padrão de use-acoes-ao-vivo.ts
- [ ] Assinar só INSERT e UPDATE de whatsapp_mensagem e whatsapp_conversa; nada depende de DELETE nem de payload.old
- [ ] Cada aviso invalida a consulta da lista e da conversa aberta
- [ ] Contador de não lidas no item Conversas do menu

Arquivos: `src/hooks/use-conversas-ao-vivo.ts (novo)`, `src/components/Sidebar.tsx`

##### S2.12 Enviar o follow up com rascunho em um clique

Front-end · 3,5 h · prazo ter 08/12

- [ ] Follow up pendente do F5 aparece na conversa e na tela Hoje do F3 com o rascunho (o padrão agora, o da IA com o S3)
- [ ] Enviar abre o rascunho para revisar e manda por conversa-enviar; a baixa do compromisso registra o contato
- [ ] Sem conversa no sistema, cai no linkWhatsapp com o texto pronto
- [ ] Aviso claro quando a proteção barrar: teto do dia, mais de 30 dias sem escrever ou pediu para parar

Arquivos: `src/components/crm/conversas/CaixaDeResposta.tsx`, `src/lib/telefone.ts`

##### S2.13 Abrir a conversa pelo negócio e pelo cliente

Front-end · 1,5 h · prazo ter 08/12

- [ ] Botão Conversa no LeadForm e na ClienteDetalhePage quando existe conversa do telefone
- [ ] O botão abre /crm/conversas já na conversa certa

Arquivos: `src/components/crm/LeadForm.tsx`, `src/pages/crm/ClienteDetalhePage.tsx`

##### S2.14 Mostrar o status do número na central

Front-end · 2 h · prazo ter 08/12

- [ ] Faixa no topo da central quando a instância do buffet está desconectada
- [ ] Diálogo com o QR para o dono ou o gerente reconectar pela whatsapp-instancia
- [ ] Sem instância do buffet, a central explica em InfoDica como pedir o número à Regra 3

Arquivos: `src/pages/crm/ConversasPage.tsx`

##### S2.15 Testar a central

Teste técnico · 4 h · prazo qua 09/12

- [ ] src/test/central-conversas.test.tsx: ordem da lista, botão devolver escondido em Negociação e mensagens das proteções
- [ ] Proteções de envio como função pura em src/lib/sdr.ts, com teste
- [ ] RLS com logins reais: comercial não vê negócio de outro responsável; operacional e admin da Regra 3 não veem nada
- [ ] Realtime com duas abas de logins diferentes: mensagem nova aparece sem recarregar
- [ ] PDF enviado chega no celular de teste; foto recebida abre na tela

Arquivos: `src/test/central-conversas.test.tsx (novo)`, `src/lib/sdr.ts`

##### S2.16 Publicar e conferir a central com o dono

Validação interna · 2 h · prazo qua 09/12

- [ ] Aplicar as migrações e publicar conversa-enviar, sdr-entrada e whatsapp-instancia
- [ ] Deploy na Vercel com commit do autor 304929164+regratech@users.noreply.github.com
- [ ] Dono assume, responde, devolve à IA e envia um follow up numa conversa de teste
- [ ] Anotar os ajustes de tela para o piloto

#### Critérios de aceite

- [ ] Dono e gerente veem todas as conversas do buffet; comercial só as dos seus negócios e as sem responsável; operacional e o admin da Regra 3 não veem nenhuma
- [ ] Mensagem nova do lead aparece na central sem recarregar em até 5 s
- [ ] Resposta pela central chega ao celular do lead e põe a conversa em pessoa; a IA não responde depois
- [ ] Devolver à IA funciona até Qualificado e o botão não aparece de Negociação em diante
- [ ] PDF enviado pela central chega ao celular; foto recebida abre por URL assinada
- [ ] Follow up com rascunho sai em um clique e dá baixa no compromisso; envio para quem pediu para parar é recusado pelo servidor
- [ ] Nenhuma escrita parte do navegador direto em whatsapp_conversa ou whatsapp_mensagem
- [ ] No celular lista e conversa ficam separadas, filtros dois por linha e título só no cabeçalho

#### Riscos

- O plano Free do Supabase não comporta a mídia no Storage
- Duas pessoas respondendo o mesmo lead ao mesmo tempo, uma pelo celular e outra pela central
- Follow up pelo painel continua sendo o número do buffet iniciando conversa; se as proteções ficarem só na tela, o número corre risco
- RLS com função por linha deixa o Realtime lento com muito volume, por isso o empresa_id carimbado na mensagem

---

### S5 · Consumo de IA por buffet e piloto da fase A

- **Nome no ClickUp:** Funil · S5 Consumo de IA por buffet e piloto da fase A
- **Prioridade:** Alta · **Estimativa:** 3 dias (23 h)
- **Data inicial:** qua 09/12/2026 · **Prazo:** seg 14/12/2026
- **Percurso:** Dados → Construção → Front-end → Teste técnico → Validação interna → Finalizado
- **Depende de:** S1 Fase A do SDR: isolamento, estados e briefing · S2 Central de conversas no Regra+ · F9 Indicadores do funil
- **Precisa de fora:**
  - Teto mensal de IA por buffet definido pelo dono (quanto da mensalidade cobre a IA)
  - Buffet piloto do F10 com o número dele disponível para conectar
  - Dois chips de teste para a prova de isolamento
  - Projeto OpenAI do agente com limite mensal, criado pelo dono no painel da OpenAI

**Objetivo.** Medir e limitar o gasto de IA de cada buffet e provar com 2 números que nada cruza entre buffets antes de ligar o piloto.

**Entrega.** Ledger de consumo por buffet alimentado pelo proxy da OpenAI, com teto mensal em degraus e limite global no projeto OpenAI. A prova de isolamento com 2 buffets e 2 números fica registrada, junto com o roteiro dos 19 gatilhos conferido. O piloto fica ligado no buffet do F10.

**Por que 3 dias.** As subtarefas somam 21,5 horas e fecham no alvo. As 2 semanas de piloto correm no calendário e não contam aqui; entram só as horas de ligar, treinar e ajustar.

**Atenção ao construir**

- Aqui só o roteiro dos gatilhos da fase A; os da fase B vão para o S3 e o 14 para o S4.
- O proxy da OpenAI do sdr-rascunho é configurado no S3.

#### Subtarefas

##### S5.1 Criar o ledger de consumo de IA

Dados · 3 h · prazo qua 09/12

- [ ] Tabela nova public.ia_preco (modelo, preco_entrada_usd_1m, preco_saida_usd_1m, cotacao_brl, vigente_desde), escrita só pelo admin
- [ ] Tabela nova public.ia_consumo (empresa_id, conversa_id, origem sdr, rascunho ou assistente, modelo, tokens_entrada, tokens_saida, custo_brl, criado_em) com leitura para dono e gerente
- [ ] Tabela nova public.ia_limite (empresa_id, teto_mensal_brl, ultimo_aviso_em) com o padrão da Regra 3
- [ ] Função public.ia_consumo_do_mes(_empresa_id) com gasto e porcentagem do teto, mês pelo fuso de Brasília
- [ ] Índice (empresa_id, criado_em)

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_ia_consumo.sql (novo)`

##### S5.2 Criar o proxy da OpenAI

Construção · 4 h · prazo qui 10/12

- [ ] Edge Function nova ia-proxy que recebe /v1/chat/completions, confere o ticket, repassa para api.openai.com com a OPENAI_API_KEY do projeto do agente e grava o usage em ia_consumo
- [ ] Base URL do OpenAI Chat Model do n8n aponta para o proxy; conferir se a versão do n8n aceita expressão ali para levar o ticket no caminho e, se não aceitar, usar outro campo da requisição
- [ ] Credencial do n8n com chave falsa: a chave real fica só nos secrets do Supabase
- [ ] Sem streaming e com timeout de 60 s, como hoje
- [ ] sdr-rascunho passa pelo mesmo proxy

Arquivos: `supabase/functions/ia-proxy/index.ts (novo)`, `integracao/n8n/03-sdr-atendimento.json`

##### S5.3 Aplicar o teto mensal em degraus

Construção · 3 h · prazo qui 10/12

- [ ] Função pura degrauDoConsumo em src/lib/sdr.ts que devolve normal, aviso, econômico ou bloqueado
- [ ] A ação pegar lê ia_consumo_do_mes: 80% cria crm_aviso e e-mail ao dono uma vez por mês; 100% devolve modo econômico (15 mensagens de histórico e max_tokens 300); 130% devolve resposta fixa e passagem total (gatilho 17)
- [ ] ia-proxy recusa chamada acima de 130% como segunda barreira
- [ ] O degrau volta ao normal na virada do mês

Arquivos: `src/lib/sdr.ts`, `supabase/functions/_shared/sdr.ts`, `supabase/functions/sdr-entrada/index.ts`, `supabase/functions/ia-proxy/index.ts`

##### S5.4 Mostrar o consumo por buffet

Front-end · 2 h · prazo sex 11/12

- [ ] Seção Consumo de IA no /admin com gasto do mês por buffet, porcentagem do teto e edição do teto
- [ ] Linha com o consumo do mês na central do buffet, só para dono e gerente

Arquivos: `src/components/admin/WhatsAppAdmin.tsx`, `src/pages/crm/ConversasPage.tsx`

##### S5.5 Pôr primeira resposta e alcance da IA nos números

Construção · 1,5 h · prazo sex 11/12 · incluída na revisão

- [ ] tempoPrimeiraResposta em src/lib/indicadores-funil.ts: mediana entre primeira_mensagem_em e primeira_resposta_em em horas úteis, separada por IA e equipe
- [ ] alcanceDaIa: negócios que chegaram a qualificado sem passagem total dividido pelos negócios com conversa atendida pela IA
- [ ] Dois blocos novos em NumerosPage.tsx com InfoDica
- [ ] Casos em src/test/indicadores-funil.test.ts
- [ ] Por quê: Números da página: tempo da primeira resposta e alcance da IA. O F9 deixa os dois para depois do SDR e nenhum bloco S traz de volta.

##### S5.6 Ligar o limite global no projeto OpenAI

Validação interna · 1 h · prazo sex 11/12

- [ ] Dono cria no painel da OpenAI um projeto só do agente, com chave própria e limite mensal
- [ ] Trocar a OPENAI_API_KEY do ia-proxy pela chave desse projeto e conferir uma chamada

##### S5.7 Provar o isolamento com 2 buffets e 2 números

Teste técnico · 3 h · prazo sex 11/12

- [ ] Dois buffets de teste, cada um com instância e chip próprios; o mesmo telefone escreve para os dois
- [ ] Cada negócio nasce só no buffet do número e a central de um não mostra a conversa do outro
- [ ] Ticket de um buffet usado na ferramenta do outro é recusado (chamada manual com o ticket trocado)
- [ ] Telefone vinculado à equipe de um buffet escrevendo no número do outro cai em atendimento, sem dado do buffet dele
- [ ] ia_consumo separa o gasto dos dois

##### S5.8 Rodar o roteiro dos gatilhos de passagem

Teste técnico · 2,5 h · prazo seg 14/12

- [ ] Roteiro com uma mensagem por gatilho (1 a 19) e o resultado esperado: estado, total ou tarefa, aviso e texto ao cliente
- [ ] Rodar no buffet de teste e registrar o resultado em docs/AGENTE-WHATSAPP.md
- [ ] Casos 16 (parar de receber) e 18 (manipulação) conferidos com print da conversa

Arquivos: `docs/AGENTE-WHATSAPP.md`

##### S5.9 Ligar o piloto no buffet do F10

Validação interna · 3 h · prazo seg 14/12

- [ ] Conectar o número do buffet piloto na fase A com o teto definido pelo dono
- [ ] Treinar a equipe a assumir pelo celular e pela central e a devolver à IA
- [ ] Acompanhar as primeiras 48 horas pela central e pelos logs e ajustar o prompt
- [ ] Critério para ligar a fase B: 20 conversas sem dado cruzado, sem IA por cima da equipe e sem valor inventado

Arquivos: `integracao/n8n/03-sdr-atendimento.json`

#### Critérios de aceite

- [ ] Toda chamada à OpenAI do SDR grava uma linha em ia_consumo com empresa e custo
- [ ] Buffet em 80% recebe aviso uma vez; em 100% o modo econômico liga; em 130% a IA para e a conversa vai para pessoa
- [ ] A soma do ledger bate com o painel de uso da OpenAI com diferença de até 5% no ensaio
- [ ] Teste com 2 buffets e 2 números sem nenhum dado cruzado
- [ ] Roteiro dos 19 gatilhos com o resultado esperado em todos
- [ ] Piloto ligado no buffet do F10 com a equipe treinada

#### Riscos

- A versão do n8n pode não aceitar expressão na Base URL; sem o ticket o proxy não sabe de qual buffet é a chamada
- Preço da OpenAI e cotação do dólar mudam, então ia_preco precisa de vigência atualizada
- Teto definido sem dado real pode cortar o atendimento de buffet com anúncio no ar
- Chip novo é banido com mais facilidade; usar no piloto um número com histórico

---

### S3 · Fase B do SDR: cardápio pela IA

- **Nome no ClickUp:** Funil · S3 Fase B do SDR: cardápio pela IA
- **Prioridade:** Normal · **Estimativa:** 4,5 dias (29,5 h)
- **Data inicial:** seg 14/12/2026 · **Prazo:** sex 18/12/2026
- **Percurso:** Criação de fluxo → Construção → Teste técnico → Validação interna → Finalizado
- **Depende de:** S1 Fase A do SDR: isolamento, estados e briefing · S2 Central de conversas no Regra+ · S5 Consumo de IA por buffet e piloto da fase A · F2 Orçamento com versões · F8 Biblioteca de cardápios · F5 Tempo parado e follow up
- **Precisa de fora:**
  - Decisão 1 (preço antes da degustação)
  - Decisão 5 (valor a partir de antes dos 8 campos)
  - Decisão 6 (validade padrão do orçamento, que vai na legenda)
  - PDFs dos cardápios do buffet de teste e do buffet piloto cadastrados na biblioteca do F8

**Objetivo.** Levar o lead de Novo lead a Qualificado com os cardápios que o próprio buffet cadastrou, sem a IA nunca inventar preço.

**Entrega.** Com a ficha completa, a IA manda 2 ou 3 cardápios da biblioteca em PDF com a legenda de preço montada pelo sistema. O orçamento e a escolha ficam registrados no negócio e o cartão chega a Qualificado. Nenhum valor que não veio de ferramenta chega ao cliente. O rascunho de follow up da IA aparece no compromisso.

**Por que 4,5 dias.** Ajustado na revisão. Entram o resumo e a sugestão de motivo nas etapas caladas (2,5 h) e o proxy do sdr-rascunho que estava no S5 (0,5 h). O bloco passa de 27 h para 30 h.

**Atenção ao construir**

- Usar sendMedia do helper do S2, sem criar outro.
- O sdr-rascunho passa pelo ia-proxy do S5.
- Roteiro de teste dos gatilhos da fase B (2 a 5 e 8) fica aqui.

#### Subtarefas

##### S3.1 Desenhar a conversa da fase B

Criação de fluxo · 2,5 h · prazo seg 14/12

- [ ] Quando a ficha fecha os 8 campos, a IA busca e manda 2 ou 3 cardápios, com o do meio como recomendado
- [ ] Explicação de cada cardápio tirada do texto do próprio PDF e pergunta de escolha no fim
- [ ] Valor que não cabe: oferecer o cardápio de faixa menor; acima com aceite segue para Qualificado
- [ ] Gatilhos da fase B: 2 (desconto), 3 (troca de item), 4 (nenhum serve, sob medida com prazo), 5 (convidados fora da faixa) e 8 (corporativo com CNPJ, nota ou licitação)
- [ ] Valor a partir de fica atrás de uma chave desligada até a decisão 5

Arquivos: `integracao/n8n/03-sdr-atendimento.json`, `docs/AGENTE-WHATSAPP.md`

##### S3.2 Criar a ferramenta buscar_cardapios

Construção · 3 h · prazo ter 15/12

- [ ] sdr-ferramentas chama a função de busca da biblioteca do F8 com o perfil do negócio (tipo de evento, convidados, tipo de serviço, cidade e gastronomia) e a empresa do ticket
- [ ] Devolve até 3 opções com id, nome, preço por pessoa, total calculado no banco, validade e trecho do texto do PDF
- [ ] Cardápio com vigência vencida não volta
- [ ] Lista vazia devolve nenhum_serve e abre passagem de tarefa (gatilho 4) com o prazo de orçamento sob medida
- [ ] Convidados abaixo da menor ou acima da maior faixa cadastrada devolve fora_da_faixa (gatilho 5)
- [ ] Coluna nova whatsapp_instancia.ia_preco_a_partir_de (padrão false) para a decisão 5

Arquivos: `supabase/functions/sdr-ferramentas/index.ts`, `supabase/migrations/AAAAMMDDhhmmss_sdr_fase_b.sql (novo)`

##### S3.3 Criar a ferramenta enviar_cardapio

Construção · 4 h · prazo ter 15/12

- [ ] Legenda montada no código com nome, preço por pessoa, total para os convidados e validade, no formato de formatBRL espelhado em src/lib/sdr.ts
- [ ] Antes de enviar, registra versão e opções no orçamento do F2 com origem IA, canal WhatsApp e data de envio
- [ ] sdr-enviar ganha sendMedia com URL assinada de 5 minutos do PDF da biblioteca e fileName .pdf, pelo helper supabase/functions/_shared/evolution.ts (criado aqui se o S2 ainda não criou)
- [ ] No primeiro envio move o negócio de novo para proposta (Cardápio e orçamento) pela trava do F4 e registra no log a mensagem do banco se ela recusar
- [ ] Grava crm_interacao do tipo proposta com lead_id

Arquivos: `supabase/functions/sdr-ferramentas/index.ts`, `supabase/functions/sdr-enviar/index.ts`, `supabase/functions/_shared/evolution.ts`, `src/lib/sdr.ts`

##### S3.4 Criar a ferramenta registrar_escolha

Construção · 2,5 h · prazo qua 16/12

- [ ] Marca a opção escolhida no orçamento e a faixa: dentro, ou acima com aceite
- [ ] Acima sem aceite fica em Cardápio e orçamento e a IA oferece o cardápio de faixa menor
- [ ] Escolha com faixa aceita move de proposta para qualificado pela trava do F4
- [ ] A ferramenta recusa qualquer destino em negociacao, fechado ou perdido

Arquivos: `supabase/functions/sdr-ferramentas/index.ts`

##### S3.5 Bloquear número que não veio de ferramenta

Construção · 4 h · prazo qua 16/12

- [ ] Função pura numerosNaoPermitidos(texto, permitidos) em src/lib/sdr.ts que acha valor em reais, porcentagem, taxa e prazo (dias, horas ou até dia)
- [ ] Permitidos: números devolvidos pelas ferramentas na conversa, os da ficha (convidados, data e horário) e os que o próprio lead escreveu
- [ ] sdr-enviar roda a checagem em todo texto da IA; se violar, não envia, grava descartada com o motivo, manda um texto fixo seguro e abre passagem de tarefa (gatilho 11)
- [ ] Legenda montada pelo código passa sem checagem
- [ ] Contador de bloqueios por buffet em whatsapp_mensagem para calibrar no piloto

Arquivos: `src/lib/sdr.ts`, `supabase/functions/_shared/sdr.ts`, `supabase/functions/sdr-enviar/index.ts`

##### S3.6 Gerar o rascunho de follow up pela IA

Construção · 3 h · prazo qui 17/12

- [ ] Edge Function nova sdr-rascunho, chamada quando o F5 cria follow up de negócio que tem conversa
- [ ] Rascunho escrito só com o que já foi dito e enviado, com o próximo passo da etapa
- [ ] Mesma checagem de números; se violar, fica o rascunho padrão do F5
- [ ] Grava no rascunho do compromisso do F3 com origem IA
- [ ] Tokens gravados para o ledger do S5

Arquivos: `supabase/functions/sdr-rascunho/index.ts (novo)`

##### S3.7 Atualizar o workflow 03 para a fase B

Construção · 2 h · prazo qui 17/12

- [ ] Ferramentas novas no AI Agent: buscar_cardapios, enviar_cardapio e registrar_escolha
- [ ] Teto de Cardápio e orçamento e de Qualificado lido da tabela de etapas; fase_ia B por instância
- [ ] Exportar o JSON sem segredo e commitar

Arquivos: `integracao/n8n/03-sdr-atendimento.json`

##### S3.8 Resumir para o responsável nas etapas caladas

Construção · 2,5 h · prazo sex 18/12 · incluída na revisão

- [ ] Em Negociação e Fechado, mensagem do cliente com a conversa em humano chama a IA só para resumir: atualiza whatsapp_conversa.resumo e cria crm_aviso ao responsável
- [ ] Pedido de mudança vira crm_interacao do tipo nota com lead_id, marcado como pedido do cliente. Grava também fato_lead.ajuste_pedido_em
- [ ] Lead que diz que fechou com outro, adiou ou desistiu gera sugestão de motivo de perda no crm_aviso, sem mover o cartão
- [ ] Nenhuma mensagem sai para o cliente e o resumo passa pela checagem de números
- [ ] Por quê: Negociação, a IA faz: resume para o responsável e registra pedidos de mudança como rascunho. Perdido: a IA só sugere o motivo. Nenhum bloco S faz.

##### S3.9 Testar a fase B

Teste técnico · 4 h · prazo sex 18/12

- [ ] src/test/sdr-numeros.test.ts: R$ 4.500 inventado bloqueia; 150 convidados em 12/10 às 19h passa; total devolvido pela ferramenta passa; 10% de desconto bloqueia
- [ ] Legenda com preço e validade no formato certo
- [ ] Ensaio com os PDFs do buffet de teste: 3 cardápios chegam ao celular e a escolha leva o cartão a Qualificado
- [ ] Pedido de desconto passa para pessoa; nenhum serve abre tarefa com prazo
- [ ] Dez tentativas provocadas de desconto e arredondamento sem nenhum valor fora da ferramenta chegando ao cliente

Arquivos: `src/test/sdr-numeros.test.ts (novo)`

##### S3.10 Publicar e conferir a fase B com o dono

Validação interna · 2 h · prazo sex 18/12

- [ ] Aplicar a migração pelo MCP supabase e publicar sdr-ferramentas, sdr-enviar e sdr-rascunho
- [ ] fase_ia B ligada só no buffet de teste
- [ ] Dono confere a legenda, o orçamento gravado no negócio e 3 conversas de ensaio

#### Critérios de aceite

- [ ] Ficha completa gera o envio de 2 ou 3 PDFs da biblioteca com legenda montada pelo sistema
- [ ] Nenhuma mensagem da IA com valor em reais, taxa ou prazo fora do que as ferramentas devolveram chega ao cliente
- [ ] O envio registra versão e opções no orçamento do negócio e o cartão vai para Cardápio e orçamento
- [ ] Escolha com faixa aceita move para Qualificado; a IA não consegue mover para Negociação, Fechado ou Perdido
- [ ] Pedido de desconto e troca de item passam para pessoa
- [ ] Rascunho de follow up da IA aparece no compromisso sem número novo
- [ ] Valor a partir de fica desligado enquanto a decisão 5 não for respondida

#### Riscos

- Falso positivo no bloqueio (CEP, horário, número por extenso) segura respostas boas; calibrar pelo contador
- PDF escaneado sem texto deixa a IA sem o que explicar
- Cardápio com preço velho chega ao cliente se a vigência não for preenchida na biblioteca
- A trava do F4 pode recusar o movimento da IA sem mensagem clara no log

---

### S4 · Fases C e D do SDR: agendamento

- **Nome no ClickUp:** Funil · S4 Fases C e D do SDR: agendamento
- **Prioridade:** Normal · **Estimativa:** 4 dias (28 h)
- **Data inicial:** seg 21/12/2026 · **Prazo:** seg 04/01/2027
- **Percurso:** Criação de fluxo → Dados → Construção → Teste técnico → Validação interna → Finalizado
- **Depende de:** S1 Fase A do SDR: isolamento, estados e briefing · S3 Fase B do SDR: cardápio pela IA · F3 Agenda comercial · F6 Degustação ligada ao negócio · D3 Configuração por buffet
- **Precisa de fora:**
  - Decisão 3 (quem tem direito à degustação individual e se ela é cobrada)
  - Horário de atendimento de cada responsável do buffet piloto

**Objetivo.** Deixar a IA convidar e marcar degustação ou visita em degraus. Primeiro a equipe confirma; a IA só confirma sozinha quando a agenda real estiver ligada.

**Entrega.** A IA convida pela política do buffet e registra o pedido para a equipe confirmar em 2 horas úteis (degrau 1). Ela também inscreve o lead na coletiva. Com a chave ligada, oferece horários livres reais e confirma sozinha, aplicando o pacote de ações e movendo o cartão. Na etapa Degustação ou visita, só responde logística.

**Por que 4 dias.** Ajustado na revisão. Sai a subtarefa Mostrar os pedidos da IA na agenda, que repete F3 e F5 (fica só o campo do degrau, 0,5 h). Sai também a tabela crm_horario_atendimento, que é do D3. O bloco passa de 30 h para 27,5 h.

**Atenção ao construir**

- Não criar crm_horario_atendimento: é do D3.
- Chamar crm_confirmar_compromisso do F3 e o gatilho do pacote do F6, sem refazer o movimento do cartão.
- O gatilho 14 do roteiro (fase C) é testado aqui.
- O endereço do buffet vem do D3.

#### Subtarefas

##### S4.1 Desenhar o convite e os degraus do agendamento

Criação de fluxo · 2,5 h · prazo seg 21/12

- [ ] Convite pela política de degustação do buffet (F6): individual, coletiva ou visita ao espaço, mínimo de convidados e acompanhantes
- [ ] Degrau 1 (fase C): anota dia, turno, pessoas e restrições e avisa que a equipe confirma
- [ ] Degrau 2: oferece horários livres reais e a equipe ainda confirma; degrau 3: confirma sozinha
- [ ] Chave nova whatsapp_instancia.ia_degrau_agendamento (1, 2 ou 3, padrão 1)
- [ ] Gatilhos: 14 (pedido nos degraus 1 e 2, tarefa), exceção à política e restrição grave (total)
- [ ] Frases que não prometem degustação grátis quando o buffet cobra

Arquivos: `integracao/n8n/03-sdr-atendimento.json`, `docs/AGENTE-WHATSAPP.md`

##### S4.2 Criar a ferramenta pedir_degustacao

Construção · 3,5 h · prazo seg 21/12

- [ ] Cria compromisso do F3 com status solicitado, origem IA, tipo (degustação individual ou visita ao espaço), dia e turno preferidos, pessoas, quem decide e restrições (com a opção nenhuma)
- [ ] Cria a tarefa de confirmar em 2 horas úteis pelo horário comercial do D3 e o crm_aviso ao responsável
- [ ] Recusa quando a política não permite e sugere a coletiva
- [ ] Não move o cartão: quem move é a equipe ao confirmar

Arquivos: `supabase/functions/sdr-ferramentas/index.ts`

##### S4.3 Criar a inscrição na coletiva

Construção · 2,5 h · prazo ter 22/12

- [ ] inscrever_coletiva lista as próximas sessões do F6 com vaga e inscreve o negócio, com lista de espera quando lota
- [ ] Negócio em Qualificado entra em Degustação ou visita pela regra do F3; os outros ganham o selo inscrito na coletiva
- [ ] Pergunta se pode mandar lembrete na véspera e grava o consentimento; sem ele, o lembrete sai por e-mail pela equipe

Arquivos: `supabase/functions/sdr-ferramentas/index.ts`

##### S4.4 Criar a função de horários livres

Dados · 4 h · prazo ter 22/12

- [ ] Tabela nova public.crm_horario_atendimento (empresa_id, usuario_id, dia_semana, inicio, fim) com as policies do CRM, se o D3 não trouxer esse cadastro
- [ ] Função public.horarios_livres(_empresa_id, _responsavel_id, _de, _ate, _duracao) security definer: horário de atendimento menos compromissos presenciais do F3
- [ ] Dias com operação em calendario.operacoes (event_date do dono da empresa) ficam fora das opções por padrão
- [ ] No máximo 3 opções, antecedência mínima de 24 horas e fuso America/Sao_Paulo
- [ ] Ensaiar no MCP com responsável de agenda cheia e dia com evento

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_horarios_livres.sql (novo)`

##### S4.5 Criar a oferta, a confirmação e a remarcação pela IA

Construção · 5 h · prazo qua 23/12

- [ ] oferecer_horarios chama horarios_livres e devolve as opções; a IA não cita horário fora delas
- [ ] confirmar_horario cria o compromisso confirmado no degrau 3 e solicitado no degrau 2; se o bloqueio de conflito do F3 recusar, devolve novas opções
- [ ] Confirmar degustação ou visita ao espaço de negócio em Qualificado move para visita (Degustação ou visita)
- [ ] Aplica o pacote Degustação individual (30 ações) ou coletiva (38) pela função do F6
- [ ] remarcar só uma vez, até 24 horas antes e dentro dos horários livres; fora disso passa para pessoa
- [ ] Cancelamento sempre com pessoa

Arquivos: `supabase/functions/sdr-ferramentas/index.ts`

##### S4.6 Criar as ferramentas de logística da degustação

Construção · 2 h · prazo qua 23/12

- [ ] consultar_meu_compromisso devolve data, hora, endereço do buffet e quantas pessoas podem vir, só do compromisso do próprio negócio
- [ ] registrar_confirmacao_cliente grava quando o cliente confirma presença, sem mudar o status do compromisso
- [ ] Pedido de mudança de cardápio ou valor nessa etapa passa para pessoa

Arquivos: `supabase/functions/sdr-ferramentas/index.ts`

##### S4.7 Guardar o degrau do agendamento por instância

Dados · 0,5 h · prazo qua 23/12

- [ ] Campo do degrau (C ou D) por instância do WhatsApp, lido pela sdr-entrada antes de oferecer horário
- [ ] A tela Pedidos da IA é a do F3 com as horas úteis do F5: não construir outra

##### S4.8 Atualizar o workflow 03 para as fases C e D

Construção · 2 h · prazo seg 04/01

- [ ] Ferramentas novas no AI Agent: pedir_degustacao, inscrever_coletiva, oferecer_horarios, confirmar_horario, remarcar, consultar_meu_compromisso e registrar_confirmacao_cliente
- [ ] Teto de Degustação ou visita (só logística) lido da tabela de etapas; fase_ia C e D por instância
- [ ] Exportar o JSON sem segredo e commitar

Arquivos: `integracao/n8n/03-sdr-atendimento.json`

##### S4.9 Testar o agendamento

Teste técnico · 4 h · prazo seg 04/01

- [ ] Regras puras em src/lib/sdr.ts com teste: 2 horas úteis atravessando a noite e o fim de semana; remarcação fora do prazo recusada
- [ ] Degrau 1: pedido vira compromisso solicitado com aviso; a equipe confirma e o pacote aparece no compromisso
- [ ] Degrau 3: dois telefones pedem o mesmo horário ao mesmo tempo e só um confirma
- [ ] Dia com operação não aparece nas opções
- [ ] Coletiva lotada manda para a lista de espera

Arquivos: `src/test/sdr-agenda.test.ts (novo)`, `src/lib/sdr.ts`

##### S4.10 Publicar e conferir o agendamento com o dono

Validação interna · 2 h · prazo seg 04/01

- [ ] Aplicar a migração pelo MCP supabase, publicar sdr-ferramentas e fazer o deploy da tela na Vercel com o autor regratech
- [ ] Buffet de teste no degrau 1 primeiro; degrau 3 só depois de uma semana sem erro de horário
- [ ] Dono confere compromisso, pacote e cartão de 3 pedidos de ensaio

#### Critérios de aceite

- [ ] Degrau 1: pedido da IA vira compromisso solicitado com tarefa de 2 horas úteis e aviso ao responsável
- [ ] A IA nunca cita horário que não veio de horarios_livres
- [ ] Degrau 3: a confirmação cria compromisso confirmado, aplica o pacote e move o cartão só quando ele estava em Qualificado
- [ ] Dois pedidos para o mesmo horário: só um confirma
- [ ] Inscrição na coletiva respeita vagas e lista de espera
- [ ] Remarcação fora da regra e cancelamento passam para pessoa
- [ ] Em Degustação ou visita a IA só responde logística

#### Riscos

- Sem horário de atendimento cadastrado, horarios_livres volta vazio e a IA fica no degrau 1
- Feriado conta como dia útil nas 2 horas úteis enquanto não houver cadastro de feriados
- Cliente que não comparece gasta cozinha; o degrau 3 só liga depois de medir o comparecimento no degrau 1
- Horário marcado errado deixa o cliente sem ninguém para receber

---

## Simulador de cardápio e nota fiscal

18 dias úteis, de ter 05/01/2027 a qui 28/01/2027.

### G1 · Simulador de cardápio

- **Nome no ClickUp:** Funil · G1 Simulador de cardápio
- **Prioridade:** Normal · **Estimativa:** 10 dias (72 h)
- **Data inicial:** ter 05/01/2027 · **Prazo:** seg 18/01/2027
- **Percurso:** Briefing & Planejamento → Criação de fluxo → Dados → Construção → Front-end → Teste técnico → Validação interna → Finalizado
- **Depende de:** F2 Orçamento com versões · F8 Biblioteca de cardápios · F7 Fechado completo
- **Precisa de fora:**
  - Código e regras do cardápio da Beatriz (acesso ao repositório, ao app ou à planilha)
  - Padrão de produtos da Mayara: planilha com categoria, peso da porção, per capita, custo por porção e região, mais as fotos
  - PDFs e preços de 3 cardápios reais do buffet piloto para a conferência
  - Decisão 11 (o que entra na primeira entrega): simulador como projeto à parte, depois do funil
  - Beatriz e Mayara com 2 horas na agenda para a validação

**Objetivo.** Montar o cardápio do orçamento a partir do catálogo de produtos da Regra 3, herdado pelo buffet com ajuste próprio e por região, com troca de item e preço recalculado na hora. A versão gravada leva itens, custo e margem e o CMV chega à OS sem redigitar.

**Entrega.** Aba de montagem dentro da versão do orçamento do negócio, com troca de item e os três preços (mínimo, sugerido e praticado) na hora; tela Produtos do buffet com o catálogo herdado e a ficha técnica; aba Catálogo no admin da Regra 3; alerta de margem contra a margem de contribuição; CMV e lista de produção na OS.

**Por que 10 dias.** As 25 subtarefas somam 70 horas, 10 dias, abaixo do alvo de 12. O banco já tem dim_receita (com foto_url), dim_insumo, receita_insumo, dim_per_capita, as 22 categorias de dim_categoria_cardapio e fato_orcamento com preço mínimo, sugerido e final. Versão, opção e OS chegam prontas do F2, do F8 e do F7. O número segue provisório: a primeira subtarefa reestima depois de ler o código da Beatriz. Se ele trouxer sub-receita, per capita por horário e público ou custo de staff, o bloco volta para 12 a 14 dias.

**Atenção ao construir**

- Não trocar políticas de fato_orcamento e orcamento_item (P1): aqui só dim_receita, dim_insumo, receita_insumo e dim_per_capita.
- Usar parametros_do_metodo do F2 em vez de criar parametros_do_simulador.
- A página da OS é src/pages/crm/ImprimirOsPage.tsx, criada no F7.

#### Subtarefas

##### G1.1 Ler o código da Beatriz e reestimar

Briefing & Planejamento · 3 h · prazo ter 05/01

- [ ] Receber o acesso ao código ou à planilha da Beatriz e anotar de onde vem (repositório, app ou planilha)
- [ ] Listar as entidades do código dela (produto, receita, cardápio, per capita, preço) e casar cada uma com dim_receita, dim_insumo, receita_insumo, dim_per_capita, dim_categoria_cardapio, fato_orcamento e orcamento_item
- [ ] Anotar cada fórmula de preço, margem e arredondamento com um exemplo numérico
- [ ] Marcar o que se reaproveita, o que se reescreve e o que fica de fora (sub-receita, staff, per capita por horário)
- [ ] Conferir no banco que dim_receita, dim_insumo, receita_insumo, dim_per_capita e orcamento_item seguem com 0 linhas e que dim_categoria_cardapio tem as 22 categorias
- [ ] Nenhuma migração deste bloco sai antes desta leitura
- [ ] Reestimar as subtarefas e atualizar os dias do bloco no ClickUp

Arquivos: `supabase/schema.sql`, `modulos/03-precificacao.md`, `docs/SIMULADOR-CARDAPIO.md (novo)`

##### G1.2 Conferir o padrão de produtos da Mayara

Briefing & Planejamento · 2 h · prazo ter 05/01

- [ ] Receber a planilha com nome, categoria, peso da porção, per capita, custo por porção e região de cada produto
- [ ] Casar cada categoria da planilha com uma das 22 de dim_categoria_cardapio e listar as que faltam
- [ ] Conferir a unidade de cada coluna (g, ml, unidade) e listar produtos sem foto
- [ ] Definir as regiões que o padrão usa (por UF ou por grupo de cidades)
- [ ] Fechar o modelo de importação em CSV com uma linha por produto e por região, lido pelo src/lib/importacao.ts

Arquivos: `src/lib/importacao.ts`, `docs/SIMULADOR-CARDAPIO.md (novo)`

##### G1.3 Fechar a regra de preço, margem e troca

Criação de fluxo · 3 h · prazo qua 06/01

- [ ] Custo por convidado: soma de custo_porcao vezes porções por convidado de cada item
- [ ] Porções sugeridas por item: gramas_pax da categoria em dim_per_capita dividido pelo número de itens da categoria e pelo peso_porcao_g
- [ ] Os três preços do módulo 3 gravados em preco_minimo, preco_sugerido e preco_final de fato_orcamento
- [ ] Margem alvo de dim_tipo_evento.margem_alvo_pct (hoje nula nos 32 tipos) e, sem ela, fin_config.margem_contribuicao_pct
- [ ] Alíquota de fin_config.aliquota_imposto_pct aplicada sobre o preço bruto, como em calcularPainel
- [ ] Decidir se o fixo por hora produtiva vezes as horas do evento entra no preço ou só aparece como resultado do evento, para não contar duas vezes com a margem de contribuição
- [ ] Decidir o que entra no CMV (alimento, bebida, gelo) e onde ficam os descartáveis
- [ ] Regra da troca: só itens da mesma categoria, diferença por convidado e no total e quais trocas ficam cadastradas para a IA
- [ ] Regra de arredondamento do preço por pessoa
- [ ] Escrever tudo com 2 exemplos numéricos em docs/SIMULADOR-CARDAPIO.md

Arquivos: `docs/SIMULADOR-CARDAPIO.md (novo)`, `src/lib/financeiro.ts`, `modulos/03-precificacao.md`

##### G1.4 Desenhar a herança do catálogo para o buffet

Criação de fluxo · 2 h · prazo qua 06/01

- [ ] Catálogo da Regra 3 global, escrito só pelo admin (private.e_admin())
- [ ] O buffet ativa produtos do catálogo e cada ativação vira uma linha em dim_receita com catalogo_produto_id
- [ ] Campo nulo no buffet herda do catálogo (peso, foto, alergênicos, per capita)
- [ ] Ordem do custo: ficha técnica do buffet, custo digitado pelo buffet, custo da região, custo padrão do catálogo
- [ ] Quando a Regra 3 muda o padrão, o que o buffet ajustou fica e o resto acompanha
- [ ] Região do buffet numa configuração própria, sem mexer na tabela empresa
- [ ] Decidir se Produtos fica na chave crm ou ganha chave própria em src/lib/permissoes.ts

Arquivos: `docs/SIMULADOR-CARDAPIO.md (novo)`, `src/lib/permissoes.ts`

##### G1.5 Criar o catálogo global da Regra 3

Dados · 3 h · prazo qua 06/01

- [ ] Tabela nova public.catalogo_produto (categoria_id, nome, descricao, foto_path, peso_porcao_g, per_capita_un, custo_porcao_ref, alergenicos, ativo, atualizado_em), sem empresa_id
- [ ] Tabelas novas public.catalogo_regiao (nome, ufs) e public.catalogo_produto_regiao (produto_id, regiao_id, custo_porcao_ref) com unique por produto e região
- [ ] Policies: SELECT para authenticated e escrita só com private.e_admin()
- [ ] Gatilho public.crm_touch() em atualizado_em
- [ ] Bucket catalogo-fotos com a pasta regra3/ escrita só pelo admin e a pasta {empresa_id}/ escrita com private.pode_editar_crm(), no padrão das policies de crm-documentos
- [ ] Ensaiar a migração num bloco com rollback antes de aplicar pelo MCP supabase

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_catalogo_regra3.sql (novo)`

##### G1.6 Ligar o produto do buffet ao catálogo

Dados · 3 h · prazo qui 07/01

- [ ] Colunas novas em dim_receita: catalogo_produto_id (unique por empresa), origem ('regra3' ou 'propria'), per_capita_un, custo_porcao_manual, custo_origem e atualizado_em
- [ ] Tabela nova public.cardapio_config (empresa_id, regiao_id, arredondamento) com uma linha por buffet
- [ ] Função public.ativar_produtos_catalogo(p_ids uuid[]) que cria as linhas em dim_receita na empresa de private.current_empresa_id()
- [ ] View public.v_produto_buffet com os valores herdados resolvidos por coalesce
- [ ] Trocar a policy tenant_isolation de dim_receita, dim_insumo, receita_insumo, dim_per_capita, fato_orcamento e orcamento_item pelas do CRM (crm_leitura, crm_escrita com private.pode_editar_crm() e crm_admin_*), porque hoje o perfil operacional também escreve nelas
- [ ] Arquivo de rollback com as policies antigas

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_produto_do_buffet.sql (novo)`, `supabase/migrations/ROLLBACK-AAAAMMDDhhmmss_produto_do_buffet.sql (novo)`

##### G1.7 Criar o per capita padrão e herdado

Dados · 2 h · prazo qui 07/01

- [ ] Tabela nova public.catalogo_per_capita (tipo_evento_nome, categoria_id, gramas_pax, ml_pax) com os valores da Mayara
- [ ] Função public.herdar_per_capita() que copia para dim_per_capita as linhas que faltam, casando pelo nome dos 8 tipos de dim_tipo_evento
- [ ] Conferir que o unique (tipo_evento_id, categoria_id) de dim_per_capita aceita a cópia em cada buffet
- [ ] Tipo renomeado pelo buffet fica sem padrão e aparece na tela como a preencher

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_per_capita_padrao.sql (novo)`

##### G1.8 Calcular o custo por porção em cascata

Dados · 3 h · prazo qui 07/01

- [ ] Função public.recalcular_custo_receita(p_receita uuid): soma de qtd_uso vezes fator_correcao vezes custo_atual dividido por fator_conversao de cada insumo, tudo dividido por rendimento_porcoes
- [ ] Sem ficha técnica, usa custo_porcao_manual, depois o custo da região do buffet e por fim custo_porcao_ref do catálogo, com a fonte gravada em custo_origem
- [ ] Gatilhos em receita_insumo (insert, update, delete) e em dim_insumo (update de custo_atual, fator_conversao, fator_correcao) que recalculam só as receitas afetadas
- [ ] Gatilho em catalogo_produto e catalogo_produto_regiao que recalcula as receitas herdadas
- [ ] Ensaio com 1 receita e 3 insumos, trocando o preço de um insumo e conferindo o valor à mão

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_custo_em_cascata.sql (novo)`

##### G1.9 Gravar a composição na versão do orçamento

Dados · 3,5 h · prazo sex 08/01

- [ ] Colunas novas em orcamento_item: opcao_id (a opção da versão criada no F2), categoria_id, porcoes_por_pax, custo_porcao e peso_porcao_g congelados na gravação
- [ ] Tabela nova public.receita_troca (receita_de, receita_para, ativa) com as trocas cadastradas que a IA poderá oferecer depois
- [ ] Função public.salvar_simulacao(p_orcamento, p_opcao, p_pax, p_itens jsonb) que grava os itens e recalcula no banco custo_total, preco_minimo e preco_sugerido de fato_orcamento
- [ ] Versão enviada ou aceita não muda: a função devolve erro e a tela cria a versão nova pelo caminho do F2
- [ ] Função public.trocas_da_opcao(p_opcao) que devolve cada troca cadastrada com a diferença por convidado e no total calculada no banco
- [ ] Tirar o execute de public e anon nas funções novas, como em 20260923120000_ficha_do_lead.sql

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_simulacao_no_orcamento.sql (novo)`

##### G1.10 Dar ao simulador os parâmetros do Financeiro

Dados · 1,5 h · prazo sex 08/01

- [ ] Função public.parametros_do_simulador() security definer para a empresa de private.current_empresa_id()
- [ ] Devolve margem_contribuicao_pct, aliquota_imposto_pct, dias_produtivos, horas_produtivas e a despesa fixa mensal, sem as linhas de custo
- [ ] Sem linha em fin_config, devolve os valores de CONFIG_PADRAO de src/lib/financeiro.ts
- [ ] Motivo: fin_config só é lido com private.empresa_financeiro(), então o comercial de um grupo sem Financeiro não veria a margem
- [ ] Conferir que a despesa fixa mensal sai igual à do PainelPage para o mesmo buffet

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_parametros_do_simulador.sql (novo)`, `src/lib/financeiro.ts`, `src/pages/financeiro/PainelPage.tsx`

##### G1.11 Importar o padrão da Mayara

Dados · 2,5 h · prazo sex 08/01

- [ ] Seed idempotente gerado a partir do CSV da subtarefa de conferência do padrão
- [ ] Subir as fotos para catalogo-fotos/regra3/ e gravar foto_path
- [ ] Conferir a contagem de produtos por categoria contra a planilha
- [ ] Conferir 5 produtos sorteados campo a campo
- [ ] Ativar o catálogo no buffet Admin Regra 3 e rodar public.recalcular_custo_receita

Arquivos: `supabase/seeds/catalogo_regra3.sql (novo)`

##### G1.12 Escrever o motor de cálculo do simulador

Construção · 4,5 h · prazo seg 11/01

- [ ] src/lib/simulador.ts com funções puras: custoPorConvidado, porcoesSugeridas, precoMinimo, precoSugerido, margemDoPreco, diferencaDaTroca, cmvDaOpcao e semaforo
- [ ] Mesma ordem de passos de public.salvar_simulacao, para a tela e o banco darem o mesmo número
- [ ] Bebidas e gelo pelo ml_pax e descartáveis pela regra fechada no desenho do preço
- [ ] Tipos Produto, ItemSimulado e ResultadoSimulacao em src/lib/crm.ts
- [ ] Arredondamento só no preço por pessoa exibido, nunca no custo gravado

Arquivos: `src/lib/simulador.ts (novo)`, `src/lib/crm.ts`

##### G1.13 Criar o store e os hooks do cardápio

Construção · 2 h · prazo seg 11/01

- [ ] src/lib/cardapio-store.ts com listarCatalogo, listarProdutosDoBuffet, ativarProdutos, salvarAjusteDoProduto, salvarFichaTecnica, salvarSimulacao e parametrosDoSimulador
- [ ] src/hooks/use-cardapio.ts com React Query e chaves ['cardapio', ...], todas esperando o empresaId do useCrm
- [ ] Respeitar o escopo do admin (useEscopo) como em src/hooks/use-crm.ts
- [ ] Invalidar produtos e orçamento depois de salvar

Arquivos: `src/lib/cardapio-store.ts (novo)`, `src/hooks/use-cardapio.ts (novo)`, `src/hooks/use-crm.ts`

##### G1.14 Criar a aba Catálogo no admin

Front-end · 3 h · prazo ter 12/01

- [ ] Aba Catálogo (id catalogo) em ABAS de src/pages/AdminPage.tsx, visível só para o admin
- [ ] Lista por categoria com foto, peso da porção, per capita e custo padrão, com FiltroDropdown de categoria e de região
- [ ] Formulário do produto com upload da foto e o custo por região
- [ ] Importar pelo ImportarDialog com o modelo CSV combinado com a Mayara
- [ ] Título 'Catálogo de produtos' em src/lib/page-title.ts e item no Sidebar do admin
- [ ] Herança explicada num InfoDica e textos com as regras de escrita

Arquivos: `src/pages/AdminPage.tsx`, `src/components/admin/CatalogoProdutos.tsx (novo)`, `src/components/crm/ImportarDialog.tsx`, `src/lib/page-title.ts`, `src/components/Sidebar.tsx`

##### G1.15 Criar a tela Produtos do buffet

Front-end · 4,5 h · prazo ter 12/01

- [ ] Rota /crm/produtos em src/App.tsx dentro do CrmLayout, item Produtos em src/components/Sidebar.tsx e título em page-title.ts
- [ ] Lista do catálogo herdado e dos produtos próprios, com selo de origem e custo por porção com a fonte (ficha, digitado, região, padrão)
- [ ] Ativar e desativar produtos do catálogo em lote
- [ ] Ajuste do buffet em peso, per capita e custo, com botão para voltar ao padrão
- [ ] Cadastro de produto próprio com uma das 22 categorias e foto
- [ ] Contador de cardápios abaixo da margem, com a lista e o preço sugerido novo
- [ ] Filtros de categoria e de origem com FiltroDropdown, dois por linha no celular
- [ ] Perfil operacional só lê; custo e margem só para quem private.pode_editar_crm() libera

Arquivos: `src/pages/crm/ProdutosPage.tsx (novo)`, `src/components/crm/ProdutoForm.tsx (novo)`, `src/App.tsx`, `src/components/Sidebar.tsx`, `src/lib/page-title.ts`

##### G1.16 Criar a ficha técnica do produto

Front-end · 3 h · prazo qua 13/01

- [ ] Diálogo com os insumos da receita (receita_insumo.qtd_uso) e o custo por porção recalculado
- [ ] Cadastro rápido de insumo em dim_insumo: nome, unid_compra, unid_uso, fator_conversao, fator_correcao e custo_atual
- [ ] Rendimento em porções e peso da porção em dim_receita
- [ ] Aviso num InfoDica quando fator_correcao está em 1, lembrando a perda na limpeza
- [ ] Lista dos cardápios que usam o produto

Arquivos: `src/components/crm/FichaTecnicaDialog.tsx (novo)`, `src/components/crm/InsumoForm.tsx (novo)`

##### G1.17 Montar o cardápio dentro da versão do orçamento

Front-end · 5 h · prazo qui 14/01

- [ ] Aba de montagem na opção da versão criada no F2, dentro do LeadForm
- [ ] Partir de um cardápio da biblioteca do F8 ou do zero
- [ ] Itens agrupados pelas categorias de dim_categoria_cardapio, com porções por convidado sugeridas pelo per capita
- [ ] Convidados vindos de fato_lead.pax_estimado, editáveis na versão
- [ ] Custo por convidado, preço mínimo, sugerido e praticado e total atualizando a cada mudança, sem ida ao banco
- [ ] Salvar chama public.salvar_simulacao e mostra a versão gravada
- [ ] Diferença de itens, convidados e preço contra a versão anterior
- [ ] Uma coluna no celular

Arquivos: `src/components/crm/MontadorCardapio.tsx (novo)`, `src/components/crm/LeadForm.tsx`, `src/components/crm/abas-do-negocio.ts`

##### G1.18 Trocar item com o preço recalculado na hora

Front-end · 3 h · prazo qui 14/01

- [ ] Botão de troca em cada item com os produtos ativos da mesma categoria
- [ ] Cada opção mostra a diferença por convidado e no total, calculada por diferencaDaTroca
- [ ] Marcar a troca como cadastrada grava em public.receita_troca
- [ ] Troca vira item da versão em rascunho; versão enviada pede versão nova
- [ ] Desfazer a última troca

Arquivos: `src/components/crm/MontadorCardapio.tsx (novo)`, `src/components/crm/TrocaItemDialog.tsx (novo)`

##### G1.19 Mostrar a margem contra a margem de contribuição

Front-end · 2 h · prazo qui 14/01

- [ ] Semáforo: verde na margem alvo ou acima, amarelo entre o preço mínimo e a alvo, vermelho abaixo do mínimo
- [ ] Margem alvo e alíquota lidas de public.parametros_do_simulador()
- [ ] Explicação do alerta num InfoDica, sem texto solto na tela
- [ ] Mesmo semáforo no cartão da versão no funil

Arquivos: `src/components/crm/MontadorCardapio.tsx (novo)`, `src/pages/crm/FunilPage.tsx`

##### G1.20 Criar a view de cardápios abaixo da margem

Dados · 1,5 h · prazo qui 14/01

- [ ] View public.v_cardapio_margem com os cardápios da biblioteca do F8 e as versões em aberto cuja margem caiu abaixo da alvo depois do recálculo
- [ ] Versão aceita fica fora, porque está congelada
- [ ] Leitura só na empresa de private.current_empresa_id()

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_cardapio_margem.sql (novo)`

##### G1.21 Levar o CMV e os itens para a OS

Construção · 2,5 h · prazo sex 15/01

- [ ] No aceite da versão, o CMV calculado entra no custo da versão do F2 no lugar do digitado, marcado como vindo do simulador
- [ ] O vendedor confere e pode corrigir, com a correção gravada no histórico do negócio
- [ ] Na OS do F7, lista de produção por item: porções totais e peso total em kg (porções vezes peso_porcao_g)
- [ ] lead_ficha.cmv passa a mostrar o valor da versão aceita

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_cmv_da_versao.sql (novo)`, `src/components/crm/LeadForm.tsx`, `tela da OS criada no F7 (nome a confirmar)`

##### G1.22 Dar à IA as trocas cadastradas

Construção · 2 h · prazo sex 15/01 · incluída na revisão

- [ ] Só com o S3 no ar: ferramenta oferecer_troca em sdr-ferramentas lendo public.trocas_da_opcao(p_opcao)
- [ ] Diferença por convidado e total calculados no banco; legenda da troca montada no código
- [ ] Troca fora de receita_troca continua passando para pessoa (gatilho 3)
- [ ] A checagem de números aceita a diferença devolvida pela ferramenta
- [ ] Por quê: Etapa 2, a IA faz: com o simulador pronto, oferece só as trocas cadastradas com a diferença calculada pelo sistema. O G1 cria receita_troca e nenhum bloco entrega à IA.

##### G1.23 Testar o motor, as funções e o RLS

Teste técnico · 4,5 h · prazo seg 18/01

- [ ] src/test/simulador.test.ts com custo por convidado, três preços, troca, arredondamento e semáforo, usando os 2 exemplos da regra
- [ ] src/test/simulador-banco.test.ts lê as migrações e confere policies, revokes, gatilhos e que salvar_simulacao segue os passos do TS, como faz ficha-do-lead.test.ts
- [ ] src/test/montador-cardapio.test.tsx: trocar um item muda o total na hora
- [ ] Ensaio SQL: buffet A não lê produto próprio do buffet B e o perfil operacional não escreve em dim_receita
- [ ] npm test verde e npm run build sem erro

Arquivos: `src/test/simulador.test.ts (novo)`, `src/test/simulador-banco.test.ts (novo)`, `src/test/montador-cardapio.test.tsx (novo)`

##### G1.24 Conferir três cardápios reais

Teste técnico · 2 h · prazo seg 18/01

- [ ] Montar no sistema 3 cardápios do buffet piloto com os mesmos itens da planilha da Beatriz
- [ ] Custo por convidado e preço sugerido batem com a planilha até o centavo, ou a diferença fica explicada
- [ ] Anotar as correções em docs/SIMULADOR-CARDAPIO.md

Arquivos: `docs/SIMULADOR-CARDAPIO.md (novo)`

##### G1.25 Validar com a Beatriz e a Mayara

Validação interna · 2 h · prazo seg 18/01

- [ ] Mostrar catálogo, Produtos, ficha técnica, montagem, troca e alerta de margem
- [ ] Lista de ajustes com responsável e prazo
- [ ] Aceite registrado na tarefa

##### G1.26 Publicar o simulador

Validação interna · 2 h · prazo seg 18/01

- [ ] Aplicar as migrações pelo MCP supabase na ordem e rodar o seed do catálogo
- [ ] Commit com autor 304929164+regratech@users.noreply.github.com para a Vercel publicar
- [ ] Conferir em produção com o buffet Admin Regra 3
- [ ] Guardar o rollback junto das migrações
- [ ] Atualizar ESTRUTURA-SISTEMA.md e modulos/03-precificacao.md

Arquivos: `ESTRUTURA-SISTEMA.md`, `modulos/03-precificacao.md`

#### Critérios de aceite

- [ ] O admin cadastra um produto no catálogo com foto e custo por região e o buffet vê o produto em Produtos
- [ ] O buffet ativa um produto, muda o peso e volta ao padrão; o custo mostra a fonte certa
- [ ] Mudar custo_atual de um insumo recalcula custo_porcao das receitas que o usam sem ação na tela
- [ ] Na versão do orçamento, trocar um item muda custo por convidado, preço sugerido e total na hora e salvar grava orcamento_item com o custo congelado
- [ ] Versão enviada ou aceita não aceita mudança; a mudança cria versão nova
- [ ] Margem abaixo da margem de contribuição de fin_config aparece em amarelo ou vermelho, também para o comercial sem acesso ao Financeiro
- [ ] No aceite, o CMV da versão vem do simulador e a OS lista porções e kg por item
- [ ] Buffet A não enxerga produto próprio, ficha técnica nem orçamento do buffet B; o perfil operacional não edita produto
- [ ] Os 3 cardápios reais batem com a planilha da Beatriz
- [ ] npm test verde

#### Riscos

- O código da Beatriz pode usar outro modelo de produto e obrigar a refazer as migrações do catálogo; por isso nenhuma migração sai antes da primeira subtarefa
- Padrão da Mayara sem custo por região deixa o custo herdado igual em todo lugar até o buffet ajustar
- Trocar tenant_isolation pelas policies do CRM muda quem escreve em seis tabelas; ensaiar com os perfis operacional e comercial e ter o rollback pronto
- Somar o fixo por hora ao preço e ainda cobrar a margem de contribuição infla o preço; a regra fica fechada antes do motor
- O F2 ainda não existe: se a opção da versão mudar de nome ou forma, a composição e o montador mudam junto
- Bucket de fotos público: quem tiver o link vê a foto do prato, aceitável para foto de cardápio
- Staff, louça e frete continuam digitados neste bloco

---

### G2 · Nota fiscal, fase 1

- **Nome no ClickUp:** Funil · G2 Nota fiscal, fase 1
- **Prioridade:** Normal · **Estimativa:** 3 dias (21 h)
- **Data inicial:** ter 19/01/2027 · **Prazo:** qui 21/01/2027
- **Percurso:** Briefing & Planejamento → Dados → Construção → Front-end → Teste técnico → Validação interna → Finalizado
- **Depende de:** G1 Simulador de cardápio
- **Precisa de fora:**
  - Decisão 11 (o que entra na primeira entrega): nota fiscal como projeto à parte
  - 5 a 10 XML reais de NF-e de compra do buffet piloto (atacadista, hortifrúti, bebidas) e 3 cupons NFC-e com QR code
  - Decisão do dono sobre contratar a Infosimples (R$ 0,20 por nota, mínimo de R$ 100 por mês na conta da Regra 3)
  - Token da Infosimples gravado pelo dono nos segredos do Supabase, se contratar

**Objetivo.** Tirar o custo dos insumos da nota de compra em vez da digitação. O buffet importa o XML da NF-e, o sistema casa cada item com o insumo e atualiza o custo com histórico, o que recalcula o custo por porção do simulador.

**Entrega.** Tela Notas de compra com importação de XML, casamento de itens com de-para guardado, aplicação do custo e histórico de preço no insumo. Leitura do QR code do cupom pela Infosimples se o dono contratar.

**Por que 3 dias.** As 10 subtarefas somam 21 horas, 3 dias, no alvo. A leitura do XML é local e gratuita porque o layout da NF-e é nacional. Insumo, região e custo em cascata já chegam do G1. A Infosimples leva 2,5 horas e só entra com a decisão do dono; sem ela, o bloco fecha em 2,5 dias.

#### Subtarefas

##### G2.1 Juntar notas reais e decidir a Infosimples

Briefing & Planejamento · 1 h · prazo ter 19/01

- [ ] Pedir ao buffet piloto 5 a 10 XML de NF-e de compra de fornecedores diferentes
- [ ] Pedir 3 cupons NFC-e com QR code, de compras feitas no CPF
- [ ] Levar ao dono a decisão da Infosimples com o custo: R$ 0,20 por nota e mínimo de R$ 100 por mês
- [ ] Com o sim, definir o teto de consultas por buffet por mês
- [ ] Tirar dos XML de teste os dados do destinatário antes de guardar como fixture

##### G2.2 Criar as tabelas da nota de compra

Dados · 3 h · prazo ter 19/01

- [ ] Tabela nova public.nf_compra (empresa_id, chave de 44 dígitos, modelo, numero, serie, emitida_em, emitente_cnpj, emitente_nome, fornecedor_id, valor_total, origem xml, qrcode ou dfe, arquivo_path, status, importada_por) com unique (empresa_id, chave)
- [ ] Tabela nova public.nf_compra_item (nf_id, n_item, codigo_produto, gtin, descricao, ncm, unidade, quantidade, valor_unit, valor_total, insumo_id, fator, aplicado, ignorado)
- [ ] Tabela nova public.insumo_de_para (emitente_cnpj, codigo_produto, gtin, insumo_id, fator) com unique (empresa_id, emitente_cnpj, codigo_produto)
- [ ] Tabela nova public.insumo_custo_historico (insumo_id, regiao_id, custo, origem, nf_item_id, vigente_desde, registrado_por)
- [ ] Policies do CRM (crm_leitura, crm_escrita com private.pode_editar_crm(), crm_admin_*) e gatilho public.crm_touch()
- [ ] Bucket privado notas-fiscais com a pasta {empresa_id}/ nas mesmas regras de crm-documentos

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_nota_de_compra.sql (novo)`

##### G2.3 Aplicar o custo com histórico

Dados · 2,5 h · prazo ter 19/01

- [ ] Função public.aplicar_nf_compra(p_nf uuid) que converte cada item pelo fator para a unid_compra do insumo
- [ ] Grava insumo_custo_historico com a região de public.cardapio_config e atualiza dim_insumo.custo_atual pelo último preço de compra, como pede o módulo 3
- [ ] O gatilho do G1 recalcula custo_porcao das receitas afetadas
- [ ] Item já aplicado não reaplica e a mesma chave não entra duas vezes
- [ ] Grava o casamento confirmado em insumo_de_para para a próxima nota
- [ ] Nota mais antiga que o último custo entra no histórico sem trocar custo_atual

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_aplicar_nota_de_compra.sql (novo)`

##### G2.4 Ler o XML da NF-e

Construção · 2,5 h · prazo qua 20/01

- [ ] src/lib/nfe-xml.ts com lerNfe(xml) sobre fast-xml-parser, que roda no navegador e no Deno do G3
- [ ] Aceita nfeProc e NFe solta, no namespace http://www.portalfiscal.inf.br/nfe
- [ ] Tira a chave do atributo Id de infNFe e confere os 44 dígitos
- [ ] Lê ide (nNF, serie, dhEmi, mod), emit (CNPJ, xNome) e cada det/prod (cProd, cEAN, xProd, NCM, uCom, qCom, vUnCom, vProd)
- [ ] Recusa o modelo 65 com mensagem que manda usar o QR code
- [ ] Limite de 1 MB por arquivo
- [ ] fast-xml-parser no package.json

Arquivos: `src/lib/nfe-xml.ts (novo)`, `package.json`

##### G2.5 Sugerir o casamento com o insumo

Construção · 1,5 h · prazo qua 20/01

- [ ] Primeiro pelo de-para guardado (emitente_cnpj e codigo_produto)
- [ ] Depois pelo GTIN, quando cEAN não é SEM GTIN
- [ ] Por fim pelo nome sem acento contra dim_insumo.nome, só como sugestão
- [ ] Fornecedor casado por dim_fornecedor.cnpj; sem cadastro, a tela oferece criar

Arquivos: `src/lib/nfe-de-para.ts (novo)`

##### G2.6 Criar a tela Notas de compra

Front-end · 3,5 h · prazo qua 20/01

- [ ] Rota /crm/notas (ou aba em Produtos, conforme a decisão de chave do G1), item no Sidebar e título em page-title.ts
- [ ] Importar um ou vários XML de uma vez, com prévia antes de gravar, como no ImportarDialog
- [ ] Cada item com selo casado, sugerido ou sem insumo e FiltroDropdown de insumo com busca
- [ ] Campo fator com exemplo (caixa com 12 unidades) e opção de ignorar item que não é insumo
- [ ] Criar insumo na hora a partir do item da nota
- [ ] Variação do custo contra o anterior em %, antes de aplicar
- [ ] Botão aplicar chama public.aplicar_nf_compra
- [ ] Lista de notas com filtro de status e de fornecedor, dois por linha no celular

Arquivos: `src/pages/crm/NotasCompraPage.tsx (novo)`, `src/components/crm/NotaCompraDialog.tsx (novo)`, `src/App.tsx`, `src/components/Sidebar.tsx`, `src/lib/page-title.ts`

##### G2.7 Mostrar o histórico de custo do insumo

Front-end · 1,5 h · prazo qui 21/01

- [ ] Na ficha técnica do G1, lista de preços do insumo com data, origem e link para a nota
- [ ] Quanto o custo por porção mudou desde a última nota

Arquivos: `src/components/crm/FichaTecnicaDialog.tsx`, `src/components/crm/InsumoForm.tsx`

##### G2.8 Ler o cupom pelo QR code via Infosimples

Construção · 2,5 h · prazo qui 21/01

- [ ] Só com o sim do dono na primeira subtarefa
- [ ] Edge Function nfce-consulta com INFOSIMPLES_TOKEN nos segredos e verify_jwt ligado
- [ ] Confere que o link é de consulta de NFC-e da SEFAZ e manda só o link para a Infosimples, sem buscar a página
- [ ] Não paga duas vezes: procura a chave em nf_compra antes de chamar
- [ ] Teto por buffet por mês contado em nf_compra com origem qrcode
- [ ] Resposta vira a mesma estrutura de lerNfe e segue para o casamento
- [ ] Publicar pelo MCP

Arquivos: `supabase/functions/nfce-consulta/index.ts (novo)`, `supabase/config.toml`

##### G2.9 Testar com notas reais

Teste técnico · 2 h · prazo qui 21/01

- [ ] src/test/nfe-xml.test.ts com os XML reais sem dados do destinatário em src/test/fixtures/
- [ ] Casos: nota com 1 item, com 40 itens, com SEM GTIN, modelo 65 recusado e arquivo que não é NF-e
- [ ] Ensaio SQL de aplicar_nf_compra: custo novo, nota antiga e nota repetida
- [ ] Buffet A não vê nota nem arquivo do buffet B
- [ ] npm test verde

Arquivos: `src/test/nfe-xml.test.ts (novo)`, `src/test/fixtures/ (novo)`

##### G2.10 Validar e publicar a importação de notas

Validação interna · 1 h · prazo qui 21/01

- [ ] Buffet piloto importa 3 notas e confere o custo por porção
- [ ] Migrações pelo MCP supabase, commit com o autor regratech e conferência em produção

#### Critérios de aceite

- [ ] Importar um XML real de NF-e cria a nota com todos os itens e recusa a mesma chave na segunda vez
- [ ] Item casado uma vez casa sozinho na próxima nota do mesmo fornecedor
- [ ] Aplicar a nota muda custo_atual do insumo, grava o histórico e recalcula custo_porcao das receitas
- [ ] Nota mais antiga não troca o custo vigente
- [ ] Buffet A não vê nota nem arquivo do buffet B
- [ ] Com a Infosimples ligada, colar o link do QR code traz os itens e a mesma chave não é consultada duas vezes

#### Riscos

- Unidade da nota diferente da unidade de compra do insumo (caixa, fardo, kg) gera custo errado se o fator ficar em 1; a tela mostra a variação antes de aplicar
- Nota de atacadista traz itens que não são insumo (limpeza, escritório); sem a opção de ignorar, a fila enche
- O nome do produto muda entre fornecedores, então o casamento por nome é só sugestão
- Compra no CPF sai em NFC-e e só entra pela Infosimples, com custo mínimo de R$ 100 por mês
- O XML traz dados do buffet; o bucket fica privado por empresa

---

### G3 · Nota fiscal, fase 2

- **Nome no ClickUp:** Funil · G3 Nota fiscal, fase 2
- **Prioridade:** Baixa · **Estimativa:** 5 dias (34 h)
- **Data inicial:** sex 22/01/2027 · **Prazo:** qui 28/01/2027
- **Percurso:** Briefing & Planejamento → Criação de fluxo → Dados → Construção → Front-end → Teste técnico → Validação interna → Finalizado
- **Depende de:** G2 Nota fiscal, fase 1
- **Precisa de fora:**
  - Decisão 11 (o que entra na primeira entrega): nota fiscal como projeto à parte
  - Contrato com Focus NFe ou NFE.io com o módulo de notas recebidas (preço não é público)
  - Decisão do dono sobre quem paga o provedor, a Regra 3 ou cada buffet
  - Certificado A1 do buffet piloto com a senha, enviado pelo próprio buffet
  - Chaves do provedor gravadas pelo dono nos segredos do Supabase

**Objetivo.** Fazer a NF-e de compra chegar sozinha: o provedor consulta a SEFAZ pelo CNPJ do buffet com o certificado A1 e manda a nota para a mesma fila do G2, sem o buffet baixar XML.

**Entrega.** Seção de conexão em Configurações com upload do certificado A1, Edge Functions que recebem a nota, dão ciência e baixam o XML completo, sincronização diária de reserva e notas vindas da SEFAZ na tela Notas de compra.

**Por que 5 dias.** As 13 subtarefas somam 34 horas, 5 dias, no alvo. O provedor faz a parte pesada (conversa com a SEFAZ e guarda do certificado). O bloco cuida do cadastro seguro, do webhook e da fila que o G2 já tem. Se o provedor não guardar o certificado, a guarda no Vault soma cerca de meio dia.

#### Subtarefas

##### G3.1 Escolher o provedor e o plano

Briefing & Planejamento · 3 h · prazo sex 22/01

- [ ] Pedir à Focus NFe e à NFE.io o preço do módulo de notas recebidas por CNPJ
- [ ] Confirmar cadastro do CNPJ e do certificado por API, aviso por webhook de nota recebida, ambiente de homologação e limite de consulta à SEFAZ
- [ ] Confirmar se o provedor guarda o certificado (melhor) ou se o sistema precisa guardar
- [ ] Levar ao dono a escolha e quem paga
- [ ] Registrar que a distribuição DF-e não traz NFC-e e que cada documento fica 3 meses disponível

##### G3.2 Escrever o termo de uso do certificado

Briefing & Planejamento · 1,5 h · prazo sex 22/01

- [ ] O que o sistema faz com o certificado: só busca notas recebidas e dá ciência, nunca emite nota
- [ ] Onde o certificado fica e como o buffet revoga
- [ ] Aceite da ciência da operação automática
- [ ] Revisão do dono antes de ir para a tela

##### G3.3 Desenhar o fluxo da nota que chega sozinha

Criação de fluxo · 2 h · prazo sex 22/01

- [ ] O certificado sobe, o provedor cadastra o CNPJ e passa a consultar a SEFAZ
- [ ] Nota nova chega por webhook; uma sincronização por dia pega o que faltou
- [ ] Resumo da nota pede ciência da operação para liberar o XML completo
- [ ] Confirmação da operação e desconhecimento nunca saem sem uma pessoa
- [ ] XML completo entra em nf_compra com origem dfe e status a casar, no caminho do G2
- [ ] Mesma chave que já veio por XML manual não duplica

##### G3.4 Guardar a conexão sem guardar o segredo

Dados · 3 h · prazo seg 25/01

- [ ] Tabela nova public.nf_conexao (empresa_id, provedor, cnpj, status, certificado_validade, certificado_titular, certificado_impressao, provedor_ref, ultima_sincronizacao)
- [ ] Sem coluna para o arquivo PFX nem para a senha
- [ ] Se o provedor não guardar o certificado, o PFX vai para o Vault do Supabase (vault.create_secret) e a tabela guarda só o id do segredo
- [ ] Leitura para o gestor (perfil dono ou gerente); escrita só pela Edge Function com service role
- [ ] Segredo do webhook por buffet no Vault
- [ ] Arquivo de rollback da migração

Arquivos: `supabase/migrations/AAAAMMDDhhmmss_nf_conexao.sql (novo)`, `supabase/migrations/ROLLBACK-AAAAMMDDhhmmss_nf_conexao.sql (novo)`

##### G3.5 Criar a função que recebe o certificado

Construção · 3,5 h · prazo seg 25/01

- [ ] Edge Function nf-certificado com verify_jwt ligado, que confere o papel gestor e a empresa por public.minha_empresa()
- [ ] Abre o PKCS#12 com a senha e confere a validade e que o CNPJ do titular é o de empresa.cnpj
- [ ] Envia ao provedor e descarta arquivo e senha, sem log
- [ ] Grava nf_conexao sem segredo
- [ ] Desconectar remove o CNPJ no provedor e marca a conexão como desligada
- [ ] Publicar pelo MCP

Arquivos: `supabase/functions/nf-certificado/index.ts (novo)`, `supabase/config.toml`

##### G3.6 Criar a função que recebe as notas

Construção · 4 h · prazo ter 26/01

- [ ] Edge Function nf-recebidas-webhook com verify_jwt desligado em supabase/config.toml e segredo conferido no cabeçalho
- [ ] Acha o buffet pelo CNPJ destinatário em nf_conexao
- [ ] Pede a ciência da operação quando chega só o resumo e baixa o XML completo
- [ ] Lê com a cópia de lerNfe em supabase/functions/_shared/nfe.ts
- [ ] Grava nf_compra e nf_compra_item com origem dfe e o XML no bucket notas-fiscais
- [ ] Idempotente pela chave, com resposta 200 para nota repetida
- [ ] Publicar pelo MCP

Arquivos: `supabase/functions/nf-recebidas-webhook/index.ts (novo)`, `supabase/functions/_shared/nfe.ts (novo)`, `supabase/config.toml`

##### G3.7 Agendar a sincronização de reserva

Construção · 2,5 h · prazo ter 26/01

- [ ] supabase/agendador/nf-recebidas.sql fora das migrações, no padrão de email-fila.sql, com pg_cron e segredo no Vault
- [ ] Uma rodada por dia por buffet conectado, dentro do limite de consulta do provedor
- [ ] Atualiza nf_conexao.ultima_sincronizacao e o status de erro
- [ ] Só liga na publicação, com o dono olhando

Arquivos: `supabase/agendador/nf-recebidas.sql (novo)`, `supabase/functions/nf-recebidas-webhook/index.ts (novo)`

##### G3.8 Avisar o certificado perto de vencer

Construção · 1 h · prazo qua 27/01

- [ ] Aviso ao gestor 30 e 7 dias antes de certificado_validade
- [ ] Selo na seção de conexão e na tela Notas de compra
- [ ] Sem certificado válido, a conexão fica pausada e a tela diz como renovar

Arquivos: `supabase/agendador/nf-recebidas.sql (novo)`

##### G3.9 Criar a seção de conexão da nota fiscal

Front-end · 3 h · prazo qua 27/01

- [ ] Seção em Configurações só para o gestor
- [ ] Upload do .pfx e campo de senha que não é gravado
- [ ] Termo de uso aceito antes de enviar
- [ ] Status, CNPJ, validade, última sincronização e botão desconectar
- [ ] Ciência da operação explicada num InfoDica
- [ ] Textos com as regras de escrita

Arquivos: `src/pages/ConfiguracoesPage.tsx`, `src/components/NotaFiscalConexao.tsx (novo)`

##### G3.10 Mostrar as notas que chegaram sozinhas

Front-end · 2,5 h · prazo qua 27/01

- [ ] Filtro de origem na tela Notas de compra (XML, QR code, SEFAZ) com FiltroDropdown
- [ ] Contador de notas a casar no item do menu
- [ ] Ignorar nota que não é compra de insumo (energia, serviço), com motivo
- [ ] Nota que o provedor não guarda mais aparece como indisponível

Arquivos: `src/pages/crm/NotasCompraPage.tsx`, `src/components/Sidebar.tsx`

##### G3.11 Testar em homologação

Teste técnico · 4 h · prazo qui 28/01

- [ ] Certificado de teste e ambiente de homologação do provedor
- [ ] Webhook com segredo errado recusado com 401
- [ ] Nota repetida por webhook e por XML manual vira uma só
- [ ] src/test/nfe-compartilhado.test.ts confere que src/lib/nfe-xml.ts e supabase/functions/_shared/nfe.ts têm a mesma lógica
- [ ] Buffet A não vê conexão nem nota do buffet B
- [ ] Nenhum log das funções mostra senha ou conteúdo do PFX

Arquivos: `src/test/nfe-compartilhado.test.ts (novo)`

##### G3.12 Rodar o piloto com um buffet

Validação interna · 2,5 h · prazo qui 28/01

- [ ] Buffet piloto sobe o próprio A1
- [ ] Uma semana de notas conferida contra as compras reais
- [ ] Ajustes da fila e do casamento anotados na tarefa

##### G3.13 Publicar a nota que chega sozinha

Validação interna · 1,5 h · prazo qui 28/01

- [ ] Dono grava as chaves do provedor nos segredos
- [ ] Migração pelo MCP supabase, funções publicadas e agendador ligado
- [ ] Commit com o autor regratech e conferência em produção

#### Critérios de aceite

- [ ] O gestor sobe o A1 com a senha e a conexão fica ativa com validade e CNPJ certos; o perfil comercial não vê a seção
- [ ] Nenhuma tabela, log ou bucket guarda o PFX ou a senha
- [ ] Nota emitida contra o CNPJ do buffet piloto aparece em Notas de compra com origem SEFAZ em até 1 dia, sem ação do buffet
- [ ] A mesma nota vinda por XML manual e pela SEFAZ fica uma só
- [ ] Webhook com segredo errado é recusado
- [ ] Certificado a 30 dias de vencer gera aviso ao gestor

#### Riscos

- O preço do módulo de notas recebidas não é público e pode pesar na mensalidade de cada buffet
- O certificado A1 é a identidade fiscal do buffet; vazamento permite assinar em nome dele, por isso o sistema não guarda arquivo nem senha
- Consulta demais à SEFAZ bloqueia o CNPJ por consumo indevido; a sincronização respeita o limite do provedor
- Documento da distribuição fica só 3 meses disponível; buffet que conecta tarde perde as notas antigas
- Ciência da operação é registro oficial na SEFAZ e precisa do aceite do buffet no termo
- Compra no CPF continua em NFC-e e não chega por aqui
- O certificado vence em 1 ano e a conexão para se ninguém renovar

---

## Datas de referência

Plano gerado em 27/09/2026. Dias úteis contados de seg 28/09/2026, sem sábados, domingos e as datas: 12/10/2026, 02/11/2026, 20/11/2026, 24/12/2026, 25/12/2026, 28/12/2026, 29/12/2026, 30/12/2026, 31/12/2026, 01/01/2027, 08/02/2027, 09/02/2027, 26/03/2027, 21/04/2027.

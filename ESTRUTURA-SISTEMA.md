# Sistema Regra 3 — Estrutura Completa do Produto

> Documento-mestre da concepção do sistema de gestão para buffets do Regra 3.
> Versão 1.0 — Julho/2026

---

## 1. Visão Geral do Produto

### Proposta de valor
Sistema completo de gestão para buffets, construído sobre a metodologia Regra 3 de **redução de erros e desperdícios**. O gestor gerencia toda a empresa em um único lugar — do primeiro contato com o cliente até o fechamento financeiro do evento — de forma intuitiva, rápida e precisa.

### Público-alvo
Gestores de buffet de todos os portes (pequeno, médio e grande) e de todos os tipos:
- **Buffet de eventos/festas** — casamentos, formaturas, corporativos, debutantes
- **Buffet infantil** — casas de festas com espaço próprio
- **Catering / buffet a domicílio** — atendimento no local do cliente

### Princípios do produto
1. **Método embutido** — o sistema conduz o gestor pelas práticas ensinadas no treinamento Regra 3; usar o sistema É aplicar o método.
2. **Erro e desperdício como métrica central** — todos os módulos alimentam indicadores de perda, retrabalho e desvio.
3. **Simplicidade progressiva** — o pequeno buffet usa o básico sem fricção; o grande encontra profundidade quando precisa.
4. **Dados conectados** — a ficha técnica alimenta o orçamento, que vira contrato, que gera lista de compras, escala, romaneio e DRE do evento. Nada é digitado duas vezes.

---

## 2. Módulos do Sistema

> Cada módulo tem um documento de detalhamento completo na pasta [`modulos/`](modulos/), com o funcionamento prático de cada funcionalidade, os erros/desperdícios que ela ataca e as conexões entre módulos. Abaixo, o resumo executivo de cada um.

### Módulo 1 — Fundação / Core
> 📄 Detalhamento: [modulos/01-fundacao-core.md](modulos/01-fundacao-core.md)

Base sobre a qual tudo funciona.

- **Onboarding guiado**: assistente de primeiros passos que configura o buffet em etapas (tipo de buffet, cardápios base, equipe, dados financeiros iniciais).
- **Multiempresa / multiunidade**: gestores com mais de um CNPJ ou unidade gerenciam tudo com a mesma conta, com visão consolidada ou separada.
- **Usuários e permissões**: perfis prontos (dono, comercial, cozinha, logística, financeiro) + permissões personalizadas por tela e ação. São três níveis independentes, que não se confundem: **admin × cliente** (`user_roles` — é da Regra 3 ou é buffet?), o **grupo de acesso** do dono (`access_groups`, marcado pelo admin da Regra 3 — define quais telas aquele buffet enxerga, e no CRM o bloqueio é de banco, não só de menu) e o **papel na equipe** (leitura / editor / admin da equipe — o que a pessoa faz dentro das telas que o dono já enxerga). Os membros herdam o grupo do dono. 📄 [docs/GRUPOS-DE-ACESSO.md](docs/GRUPOS-DE-ACESSO.md)
- **Configurações do negócio**: tipos de evento atendidos, capacidade, horários, taxas padrão, modelos de documento com a marca do buffet.
- **Auditoria**: registro de quem alterou o quê (preços, contratos, estoque) — essencial para reduzir erros internos.
- **App / acesso mobile**: operação de campo (checklists, romaneio, escala) funciona no celular.
- **Suporte ao usuário**: assistente virtual dentro do sistema, com IA, que tira dúvidas de uso e do método a partir de uma base de conhecimento curada pela Regra 3 — e abre chamado para atendimento humano quando não souber. A equipe responde pelo painel de administração. 📄 [docs/ASSISTENTE-IA.md](docs/ASSISTENTE-IA.md)
- 📋 **Planejado em 03/09/2026 — provisionamento automático pelo Guru**: quem compra o produto no Digital Manager Guru entra no sistema sozinho, com as telas que aquele produto libera, sem ninguém da Regra 3 tocar em nada. Webhook do Guru → Edge Function que só valida, poda e grava numa fila no Postgres → processador que **confere a venda na API do Guru** e provisiona; o corpo do POST não é fonte de verdade, porque o token que vem nele é o da conta inteira e aparece em texto no painel. Sem n8n. O de-para *produto → grupo de acesso* é uma tabela editada no `/admin`, e o sistema aprende o id do produto sozinho na primeira venda — o admin nunca digita UUID. Duas decisões mexem no modelo atual: a compra passa a gerar **direitos com prioridade** (hoje um usuário tem UM grupo, e a segunda compra apagaria o acesso da primeira), e o grupo padrão sai de "Todos" para "Nenhum" (numa fila a conta nasce num passo e o grupo é aplicado em outro). Reembolso e chargeback revogam sozinhos sem apagar conta; produto não mapeado bloqueia e abre pendência. O primeiro acesso continua por convite com link — senha derivada do telefone foi reprovada: o telefone do buffet é público de propósito e os clientes da mesma turma são concorrentes entre si. 📄 [docs/GURU.md](docs/GURU.md)

### Módulo 2 — CRM e Comercial
> 📄 Detalhamento: [modulos/02-crm-comercial.md](modulos/02-crm-comercial.md)

Da captação do lead à assinatura do contrato.

- **Captação de leads**: formulário público de orçamento (link/site/Instagram), entrada manual e via WhatsApp; origem do lead rastreada (indicação, Instagram, Google etc.).
- **Funil de vendas visual (kanban)**: etapas iguais para todos os buffets (o método da Regra 3, desde 27/09/2026): novo lead → cardápio e orçamento → qualificado → degustação ou visita → negociação → fechado/perdido. O preço vem antes da degustação.
- **Orçamentos inteligentes**: montados a partir dos cardápios e da precificação real (Módulo 3); o vendedor não consegue vender abaixo da margem mínima sem alçada de aprovação.
- **Propostas profissionais**: PDF/link com a marca do buffet, fotos dos pratos, opções de pacote, validade da proposta.
- **Agenda comercial**: visitas, degustações e reuniões, com confirmação automática ao cliente.
- **Contratos digitais**: gerados do orçamento aprovado, com assinatura eletrônica e controle de aditivos (mudança de nº de convidados, cardápio etc.).
- **Follow-up automatizado**: cadências de contato (lembrete de proposta vencendo, retomada de lead frio).
- **Motivos de perda**: registro estruturado de por que o lead não fechou — alimenta o BI comercial.
- **Gestão de datas**: consulta instantânea de disponibilidade de data/espaço antes de propor.

### Módulo 3 — Precificação (coração do método Regra 3)
> 📄 Detalhamento: [modulos/03-precificacao.md](modulos/03-precificacao.md)

Onde o buffet para de vender no "chutômetro".

- **Fichas técnicas de receitas**: ingredientes, quantidades, rendimento, modo de preparo, foto; custo calculado automaticamente a partir dos preços de compra.
- **Cálculo per capita**: consumo por convidado parametrizado por tipo de evento, horário, duração e perfil do público (ex.: casamento noturno ≠ festa infantil à tarde).
- **Custo real do evento**: insumos + mão de obra + logística + descartáveis + energia/gás + taxas — nada fica de fora do custo.
- **Markup e margem**: definição de margem-alvo por tipo de evento; o sistema mostra o preço mínimo, o sugerido e o praticado.
- **Simulador de cenários**: "e se o evento tiver 150 em vez de 100 convidados?", "e se eu trocar o filé pelo frango?" — impacto imediato no custo e na margem.
- **DRE por evento (previsto × realizado)**: após o evento, o sistema compara o que foi orçado com o que foi realmente gasto e mostra onde o dinheiro vazou.
- **Atualização de custos**: quando o preço de um insumo sobe, todas as fichas técnicas e cardápios afetados são recalculados, com alerta de margem comprometida.
- **Biblioteca Regra 3**: fichas técnicas e per capitas de referência do método, prontas para o aluno adaptar.

### Módulo 4 — Eventos e Operação
> 📄 Detalhamento: [modulos/04-eventos-operacao.md](modulos/04-eventos-operacao.md)

O centro de comando do dia a dia.

- **Calendário central**: todos os eventos, visitas e degustações em visão mensal/semanal/diária; cores por status e tipo.
- **Ordem de serviço (OS)**: documento único do evento — cardápio, quantidades, equipe, horários, endereço, observações do cliente — gerado automaticamente do contrato.
- **Checklists por etapa**: pré-produção, produção, montagem, durante o evento e desmontagem; modelos do método Regra 3 + personalizados; itens com responsável e hora.
- **Cardápio do evento**: versão final aprovada pelo cliente, com quantidades calculadas pelo per capita.
- **Timeline do dia do evento**: cronograma hora a hora (saída da cozinha, chegada, montagem, serviço, desmontagem).
- **Escala da equipe no evento**: quem trabalha, em qual função, horário e diária (integra com RH).
- **Produção da cozinha**: agenda de produção da semana consolidando todos os eventos (o que produzir, quando, em que quantidade).
- **Controle pós-evento**: registro de sobras, quebras, ocorrências e avaliação interna — alimenta os indicadores de desperdício.
- ✅ **Implementado em 07/08/2026 — Operações (menu "Gerenciar Eventos")**: o ciclo do evento já fechado, espelho de Ações de Vendas — lá o calendário de campanhas, aqui a execução dos eventos. O admin da Regra 3 mantém os TIPOS (Social, Corporativo, Encomenda e os que criar) e, para cada tipo, os BLOCOS e AÇÕES padrão com prazo em dias ANTES da data do evento; o buffet cadastra a operação e recebe o checklist do método já montado, podendo ocultar o que não usa sem quebrar o padrão nem perder histórico. Três telas: Operações (`/operacoes`), Próximas Ações (`/operacoes-acoes`) e Editar ações de eventos (só admin). Dados em `calendario.operacao_*`, com RLS espelhando o do calendário — dono tudo, membro lê, `admin_equipe` edita tudo, `editor` atualiza só as ações em que é o responsável — e escopo por buffet: o admin escolhe de quem quer ver, no mesmo seletor das outras telas. A ligação com o funil e com o Financeiro veio depois (ver Módulo 7, 01/09/2026). 📄 [docs/OPERACOES.md](docs/OPERACOES.md)

### Módulo 5 — Logística
> 📄 Detalhamento: [modulos/05-logistica.md](modulos/05-logistica.md)

Nada sai nem volta sem controle.

- **Romaneio de saída**: lista de tudo que vai para o evento (equipamentos, utensílios, insumos, descartáveis) com conferência por checagem no celular.
- **Romaneio de retorno**: conferência do que voltou; diferenças viram automaticamente registro de perda/quebra com custo calculado.
- **Inventário de materiais e utensílios**: cadastro do patrimônio operacional (rechauds, travessas, toalhas, mesas) com quantidade, estado e localização.
- **Perdas e quebras**: histórico por item, por evento e por responsável — um dos maiores ralos de dinheiro do buffet, visível pela primeira vez.
- **Transporte e rotas**: veículos, motoristas, horários de saída e rotas dos eventos do dia.
- **Locação de terceiros**: controle do que foi alugado (equipamentos, mobiliário), prazos de devolução e custos — entra no custo do evento.
- **Lavanderia e higienização**: fluxo de toalhas/uniformes enviados e retornados.

### Módulo 6 — Compras e Estoque
> 📄 Detalhamento: [modulos/06-compras-estoque.md](modulos/06-compras-estoque.md)

Comprar certo, na hora certa, sem sobrar nem faltar.

- **Lista de compras automática**: gerada dos eventos confirmados da semana, descontando o que já existe em estoque.
- **Cadastro de fornecedores**: contatos, condições, histórico de preços por insumo.
- **Cotações**: comparação de preços entre fornecedores para a mesma lista; histórico de variação de preço por item.
- **Entradas e saídas de estoque**: recebimento conferido contra o pedido; baixa automática pela produção dos eventos.
- **Controle de validade (PVPS)**: alerta de vencimento próximo; sugestão de uso prioritário — ataca diretamente o desperdício.
- **Estoque mínimo e ponto de pedido**: alerta de reposição para itens de uso contínuo.
- **Registro de desperdício**: descarte lançado com motivo (vencido, erro de produção, sobra de evento) e custo — alimenta o indicador central do método.
- **Inventário periódico**: contagem com ajuste e relatório de divergência (estoque físico × sistema).

### Módulo 7 — Financeiro (ERP)
> 📄 Detalhamento: [modulos/07-financeiro-erp.md](modulos/07-financeiro-erp.md)

A saúde do caixa em tempo real.

- **Contas a receber**: parcelas dos contratos geradas automaticamente; cobrança com Pix/boleto/cartão e lembrete automático ao cliente.
- **Contas a pagar**: fornecedores, diárias, aluguéis, impostos; agenda de pagamentos com alerta de vencimento.
- **Fluxo de caixa**: realizado e projetado (considerando eventos contratados e despesas previstas) — o gestor enxerga os próximos 90 dias.
- **DRE gerencial**: mensal e por período, com plano de contas adaptado a buffet (padrão Regra 3).
- **Centro de custos por evento**: cada evento é um mini-negócio com receita, custo e margem próprios.
- **Conciliação bancária**: importação de extrato (OFX/open finance) e baixa das movimentações.
- **Emissão de NF**: integração com emissores de NFS-e/NF-e.
- **Comissões**: cálculo automático de comissão de vendedores/cerimonialistas por contrato fechado.
- **Ponto de equilíbrio**: quanto o buffet precisa faturar no mês para não ter prejuízo — sempre visível.
- ✅ **Implementado em 25/08/2026 — custos fixos, faturamento e painel**: as abas *Custo fixo* e *Faturamento* da planilha do método (e o bloco MFL) viraram tela, alimentadas pelo que já existe no sistema. Custos fixos com o catálogo da planilha pré-cadastrado e conversão automática entre frequências (um IPTU anual pesa 1/12 no mês). Faturamento fragmentado em PARCELAS — documento e dinheiro em tabelas separadas, com leitura por competência (o que vendi) e por caixa (o que entra); o evento concluído em Operações entra por uma bandeja "a faturar" e o valor pode ser ajustado sem tocar na operação. Painel com ponto de equilíbrio, custo por dia/hora produtivos, meta de faturamento lucrativo, simulador de cenários e alertas de risco. Decisões: tudo em `public` isolado por `empresa_id`; funcionalidade única `financeiro` para as três telas. 📄 [docs/FINANCEIRO.md](docs/FINANCEIRO.md)
- ✅ **Corrigido em 01/09/2026 — venda → operação + financeiro em paralelo**: o evento nasce no funil do CRM e, quando o negócio fecha, vai para a Operação e para o Financeiro AO MESMO TEMPO — enquanto a equipe executa o checklist, o financeiro cobra (sinal e primeiras parcelas entram antes da festa). No funil, salvar a operação nascida do negócio fechado abre em seguida o lançamento do faturamento já preenchido; a bandeja "a faturar" deixou de esperar o evento estar concluído e passou a listar TODO evento sem faturamento (realizados primeiro — cobrança atrasada —, depois os futuros do mais próximo ao mais distante), e o selo do botão conta todos. Operações ganhou a bandeja espelho **"Do funil"**: negócios fechados no CRM que ainda não viraram operação, com selo de contagem e cadastro pré-preenchido — o toast do funil convida, a bandeja garante. E o caminho inverso também fecha: criar operação direto no "Novo" registra o negócio FECHADO no funil automaticamente (mesmos dados, vínculo feito) e abre o faturamento em seguida, como no funil — o evento entra nos três módulos de qualquer porta. Regras de integridade do ciclo: cliente é obrigatório na operação; negócio fechado que JÁ VIROU operação não volta de etapa no funil (só o que ainda está na bandeja "Do funil" pode ser desfeito); excluir a operação apaga o faturamento vinculado em cascata e devolve o negócio à bandeja. Defaults do gerador de parcelas alinhados ao método: 1º vencimento HOJE (o sinal) e as demais distribuídas até a data do evento, com a última no dia da festa — evento passado ou sem data cai no carnê mensal (`vencimentosAteOEvento`, com teste); lançar 2º faturamento para a mesma operação agora explica em vez de mostrar o erro cru do banco. 📄 [docs/FINANCEIRO.md](docs/FINANCEIRO.md)
- ✅ **Implementado em 26/08/2026 — a folha do mês**: o custo fixo deixou de ser um valor só e passou a ter lançamento POR COMPETÊNCIA. Nova visão *Do mês* (padrão da aba) com seletor de mês e o botão **Puxar do mês anterior**: as contas cujo valor muda (água, luz, gás, tarifa de cartão — coluna `varia`) nascem em branco esperando a fatura, as estáveis nascem com o valor do mês passado, dá para tirar uma conta do mês (sem tocar no cadastro) e acrescentar outra. O cadastro vira o **valor de referência**. Regra que sustenta tudo: conta sem valor cai na referência, NUNCA em zero — mês pela metade não pode derrubar o ponto de equilíbrio. O painel passou a calcular a despesa fixa MENSAL pela folha do mês escolhido (a anual continua vindo do cadastro) e diz de onde veio o número. 📄 [docs/FINANCEIRO.md](docs/FINANCEIRO.md#a-folha-do-mês--a-terceira-leitura)

### Módulo 8 — Pessoas (RH)
> 📄 Detalhamento: [modulos/08-pessoas-rh.md](modulos/08-pessoas-rh.md)

Equipe fixa e freelancers sob controle.

- **Cadastro da equipe fixa**: dados, função, salário, documentos, ASO/vencimentos.
- **Banco de freelancers**: cadastro com função, avaliação, disponibilidade e histórico de eventos trabalhados.
- **Convocação de freelas**: convite por WhatsApp com aceite/recusa; escala fechada automaticamente.
- **Escalas**: montagem por evento e por semana, com detecção de conflito (mesma pessoa em dois eventos).
- **Diárias e pagamentos**: valor por função, fechamento por período e integração com contas a pagar.
- **Custo de mão de obra por evento**: entra automaticamente no custo real do evento (Módulo 3).
- **Avaliação pós-evento**: nota e observações por colaborador — os melhores são convocados primeiro.
- **Treinamentos**: registro de quem fez quais treinamentos do método Regra 3.

### Módulo 9 — Saúde da Empresa (BI e Indicadores)
> 📄 Detalhamento: [modulos/09-saude-empresa-bi.md](modulos/09-saude-empresa-bi.md)

O check-up contínuo do negócio.

- **Painel principal (visão do dono)**: faturamento do mês, margem média, eventos confirmados, caixa projetado, alertas críticos — em uma tela.
- **Indicadores do método Regra 3**:
  - **CMV** (custo da mercadoria vendida) por evento e por período
  - **Índice de desperdício** (R$ e % sobre compras)
  - **Perdas e quebras de materiais** (R$ por evento)
  - **Margem por evento** e por tipo de evento
  - **DRE previsto × realizado** (precisão da precificação)
- **Indicadores comerciais**: taxa de conversão por etapa do funil, ticket médio, custo de aquisição, origem dos leads que mais fecham, motivos de perda.
- **Indicadores de cliente**: NPS pós-evento, taxa de indicação, recompra (aniversários recorrentes, corporativos).
- **Metas e alertas**: metas mensais por indicador; alerta quando algo sai da faixa (ex.: desperdício acima de X%).
- **Comparativos**: mês a mês, ano a ano, unidade a unidade.
- **Relatório mensal automático**: resumo executivo enviado ao gestor por e-mail/WhatsApp.

### Módulo 10 — Portal do Cliente (Pós-venda)
> 📄 Detalhamento: [modulos/10-portal-cliente.md](modulos/10-portal-cliente.md)

O cliente acompanha tudo — menos trabalho para o buffet, mais confiança para quem contrata.

- **Área do cliente (link/login)**: detalhes do evento, contrato, cronograma e contatos.
- **Aprovações online**: cardápio final, layout do salão, alterações de contrato — tudo com registro de aceite.
- **Pagamentos**: 2ª via de parcelas, comprovantes e saldo devedor.
- **Contagem regressiva e checklist do cliente**: o que o cliente precisa providenciar e até quando (lista de convidados, escolhas finais).
- **Pesquisa de satisfação pós-evento**: NPS + comentários, disparada automaticamente.
- **Programa de indicação**: cliente satisfeito indica e ganha benefício; indicações rastreadas no CRM.
- **Galeria pós-evento** (opcional): fotos do evento compartilhadas pelo buffet.

### Módulo 11 — IA e Automações (fase futura)
> 📄 Detalhamento: [modulos/11-ia-automacoes.md](modulos/11-ia-automacoes.md)

Os assistentes que multiplicam a equipe.

- **Assistente de atendimento no WhatsApp**: responde leads 24/7, qualifica (data, nº de convidados, tipo de evento), consulta disponibilidade real e gera pré-orçamento; transfere para humano no momento certo.
- **Copiloto de precificação**: analisa o orçamento e sugere ajustes ("sua margem neste evento está 8 pontos abaixo da sua média para casamentos").
- **Previsão de demanda e per capita**: aprende com o histórico do próprio buffet e refina os per capitas (reduz sobra e falta).
- **Análise inteligente de desperdício**: identifica padrões ("as perdas de louça sobem 40% nos eventos com a equipe X", "o insumo Y vence recorrentemente").
- **Assistente do gestor**: pergunta em linguagem natural — "qual foi minha margem nos casamentos deste semestre?" — e recebe a resposta com os dados do sistema.
- **Automações de rotina**: follow-up de propostas, cobrança de parcelas, confirmação de equipe, pesquisa pós-evento — tudo disparado sem intervenção.
- ✅ **Implementado em 17/08/2026 — assistente WhatsApp (fase 1)**: agente no ar no número único da Regra 3 — Evolution API (VPS) segura a conexão, n8n é só transporte e as Edge Functions `agente-whatsapp`, `whatsapp-instancia` e `whatsapp-notificacoes` são o cérebro versionado. Equipe vinculada consulta agenda, funil e contas e escreve no CRM com confirmação explícita; número desconhecido é qualificado, vira lead no funil e pode pedir transferência para humano (gestores avisados na hora). Notificações diárias (agenda, contas a vencer, leads parados) e gestão da instância na aba WhatsApp do /admin. Decisões: `service_role` com escopo por empresa em código versionado; escrita permitida pelo agente somente neste canal. 📄 [docs/AGENTE-WHATSAPP.md](docs/AGENTE-WHATSAPP.md)

### Módulo 12 — Integrações
> 📄 Detalhamento: [modulos/12-integracoes.md](modulos/12-integracoes.md)

- **WhatsApp Business API** — atendimento, notificações e assistente de IA
- **Gateways de pagamento** — Pix, boleto, cartão (Asaas, Mercado Pago, Stripe ou similar)
- **Emissores de nota fiscal** — NFS-e / NF-e
- **Google Agenda** — sincronização de eventos e visitas
- **Open finance / OFX** — conciliação bancária
- **Exportação contábil** — relatórios para o contador
- **Assinatura eletrônica** — contratos digitais
- **API pública** (futuro) — para buffets grandes integrarem com outros sistemas

---

## 3. Planos Comerciais (sugestão)

| | **Essencial** | **Profissional** | **Premium** |
|---|---|---|---|
| **Para quem** | Buffet pequeno começando no método | Buffet estruturado em crescimento | Buffet que quer operação completa + IA |
| Core + usuários | ✅ (até 2 usuários) | ✅ (até 8 usuários) | ✅ (ilimitado) |
| Precificação completa | ✅ | ✅ | ✅ |
| Eventos e operação | ✅ | ✅ | ✅ |
| Financeiro básico (caixa, contas) | ✅ | ✅ | ✅ |
| CRM e funil de vendas | — | ✅ | ✅ |
| Compras e estoque | — | ✅ | ✅ |
| Logística e romaneios | — | ✅ | ✅ |
| RH e freelancers | — | ✅ | ✅ |
| Financeiro completo (DRE, conciliação, NF) | — | ✅ | ✅ |
| BI / Saúde da Empresa completo | Indicadores básicos | Painéis principais | ✅ completo |
| Portal do cliente | — | — | ✅ |
| Assistentes de IA + WhatsApp | — | — | ✅ |
| Multiunidade | — | — | ✅ |

**Notas de estratégia:**
- A **precificação entra em todos os planos** — é o coração do método e o que gera resultado rápido para o aluno (retenção).
- Alunos do treinamento Regra 3 podem ter condição especial (ex.: X meses de Profissional inclusos), amarrando escola e software.
- IA como diferencial do topo cria motivo claro de upgrade.

---

## 4. Roadmap por Fases

### Fase 1 — MVP (o mínimo que já entrega o método)
- Módulo 1 (Core): onboarding, usuários, configurações
- Módulo 3 (Precificação): fichas técnicas, per capita, custo do evento, margem
- Módulo 4 (Eventos): calendário, OS, checklists
- Módulo 7 (Financeiro básico): contas a pagar/receber, fluxo de caixa
- **Critério de sucesso**: o aluno precifica um evento real com custo completo e fecha o mês sabendo sua margem.

### Fase 2 — Operação completa
- Módulo 2 (CRM e Comercial): funil, orçamentos, contratos
- Módulo 6 (Compras e Estoque): lista automática, validade, desperdício
- Módulo 5 (Logística): romaneios, perdas e quebras
- **Critério de sucesso**: o ciclo lead → contrato → compra → evento → retorno roda inteiro no sistema.

### Fase 3 — Gestão avançada
- Módulo 9 (BI / Saúde da Empresa): painéis, metas, alertas
- Módulo 8 (RH): freelancers, escalas, diárias
- Módulo 10 (Portal do Cliente)
- Módulo 12 (Integrações): NF, pagamentos, conciliação, agenda
- **Critério de sucesso**: o dono gerencia pelo painel de indicadores e o cliente se autoatende no portal.

### Fase 4 — Inteligência
- Módulo 11 (IA e Automações): assistente WhatsApp, copiloto de precificação, previsão de demanda, assistente do gestor
- **Critério de sucesso**: leads atendidos 24/7 e per capitas refinados automaticamente pelo histórico.

---

## 5. Diferenciais Ligados ao Método Regra 3

1. **Erro e desperdício como fio condutor**: enquanto ERPs genéricos mostram faturamento, o Regra 3 mostra *onde o dinheiro vaza* — desperdício de insumos, quebras de material, eventos com margem furada, precificação imprecisa.
2. **Conteúdo educacional contextual**: dicas e microaulas do método dentro das telas ("por que seu per capita de bebidas deve variar com a duração do evento").
3. **Biblioteca do método**: fichas técnicas, per capitas, checklists e plano de contas prontos — o aluno não começa do zero.
4. **Escola + software = ciclo virtuoso**: o treinamento ensina o conceito, o sistema aplica na prática, os indicadores provam o resultado — e o resultado retém o aluno nos dois produtos.
5. **Benchmark entre alunos** (futuro): comparativos anônimos ("buffets do seu porte têm CMV médio de X%") — dado que nenhum concorrente genérico tem.

---

## Próximos passos sugeridos

1. Validar esta estrutura com alunos-piloto (2 ou 3 gestores de portes diferentes).
2. Priorizar e detalhar as telas da Fase 1 (MVP) — wireframes e fluxos.
3. Definir stack tecnológica e modelo de dados do MVP.
4. Definir precificação dos planos (valores) e condição para alunos do treinamento.

# Central de conversas: checklist com datas

Tudo o que vamos fazer para ter a central de conversas no Regra+: cada buffet conecta o próprio WhatsApp, vê as conversas ao vivo, controla o robô e interrompe quando quiser. Feito em 30/09/2026 a partir do parecer de 29/09 e das respostas do dono.

## Como as datas foram contadas

- Começa em 01/10/2026.
- Uma pessoa construindo com o Claude Code (Opus 5.5), 8 horas por dia útil. O histórico das sessões mostra dias de 5 a 8 horas; nenhum chegou a 12.
- Margem de 20% sobre as horas de desenvolvimento, por causa de pedidos novos no meio do caminho, dos problemas conhecidos da Evolution e das publicações.
- Fora da conta: fins de semana e os feriados de 12/10, 02/11 e 20/11.
- Validação interna e piloto contam em dias corridos de trabalho, porque dependem de gente com celular na mão.
- Itens do dono têm data limite ("até"), porque não gastam hora de desenvolvimento.
- Até o fim do piloto: 325,5 horas de desenvolvimento. Depois do piloto: 100 horas.

## Decisões do dono em 30/09/2026

1. A automação da Meta não desliga o robô: checklist na conexão (saudação, ausência e IA da Meta desligadas); se alguma automação escapar, o sistema reconhece, mantém o robô na conversa e avisa o buffet.
2. Cada buffet usa um número exclusivo e profissional, nunca o pessoal.
3. Sempre online desligado em todo número, senão o celular do buffet para de avisar.
4. Fila na entrada e conferência periódica com a Evolution: nenhuma mensagem se perde.
5. Ferramentas do robô travadas numa lista fixa no nosso servidor.
6. LGPD: a Regra 3 é operadora, com contrato e registro de cada acesso.
7. Consumo de IA medido por buffet sem atrasar o robô (meta: primeira resposta em até 10 s).
8. O desenho antigo é apagado e a central é feita do zero.
9. Supabase no plano grátis durante o teste; Pro antes do primeiro buffet pagante.
10. O próprio buffet define a permissão de cada pessoa da equipe nas conversas.
11. Fora do horário de atendimento, se ninguém assume, o robô volta a responder.
12. Teto de IA estourado: o robô para, a conversa vai para aguardando equipe e o aviso aparece na tela e por e-mail.

## Marcos

| Marco | O que você testa | Só a central (8 h por dia) | Com o funil junto (4 h por dia para a central) |
|---|---|---|---|
| 1. Espelho do WhatsApp | Ler o QR na tela, ver mensagens chegando ao vivo, resposta pelo celular aparecendo, um buffet não vê o outro | 30/10/2026 | 01/12/2026 |
| 2. Caixa compartilhada sem robô | A equipe atende pelo Regra+: responde, assume, devolve | 11/11/2026 | 21/12/2026 |
| 3. Robô respondendo e equipe interrompendo | Robô atende nos números de teste; assumir no meio barra a resposta dele | 10/12/2026 | 19/02/2027 |
| 4. Fim do piloto | Duas semanas num buffet real | 29/12/2026 | 09/03/2027 |
| 5. Robô manda cardápio | Fase B do robô | 13/01/2027 | 02/04/2027 |
| 6. Robô agenda degustação e visita | Fases C e D do robô | 20/01/2027 | 15/04/2027 |

## Resumo por fase

| Fase | Etapa no ClickUp | Horas | Início | Entrega |
|---|---|---|---|---|
| C0 · Preparação: limpar o antigo e deixar a Evolution e o n8n seguros | Briefing & Planejamento | 21,5 | 01/10 | 06/10 |
| C1 · Banco de dados e isolamento entre buffets | Dados | 16 | 06/10 | 08/10 |
| C2 · Permissões da equipe para as conversas | Construção | 7 | 08/10 | 09/10 |
| C3 · Conectar o número do buffet pela tela | Construção | 17 | 09/10 | 15/10 |
| C4 · Entrada das mensagens sem perder nenhuma | Construção | 42 | 15/10 | 23/10 |
| C5 · Tela de conversas ao vivo (marco 1: espelho do WhatsApp) | Front-end | 31 | 23/10 | 30/10 |
| C6 · Responder, assumir e devolver | Construção | 14 | 30/10 | 04/11 |
| C7 · Teste da central sem robô (marco 2: caixa compartilhada) | Teste técnico | 28,5 | 04/11 | 11/11 |
| C8 · Peças do funil que o robô usa | Construção | 22 | 11/11 | 17/11 |
| C9 · Robô: ferramentas travadas | Construção | 23,5 | 17/11 | 23/11 |
| C10 · Robô: medidor, fila, n8n e envio | Criação de fluxo | 33 | 23/11 | 30/11 |
| C11 · Teto de IA por buffet e avisos | Construção | 5,5 | 30/11 | 01/12 |
| C12 · LGPD, segurança do admin e operação no plano grátis | Construção | 22 | 01/12 | 04/12 |
| C13 · Teste do robô (marco 3: robô respondendo e equipe interrompendo) | Teste técnico | 14,5 | 04/12 | 10/12 |
| C14 · Documentação | Construção | 5 | 10/12 | 11/12 |
| C15 · Piloto em um buffet real | Validação interna | 22 | 11/12 | 29/12 |
| C16 · Portão antes de vender | Validação interna | 1 | 30/12 | 30/12 |
| C17 · Segunda leva | Construção | 28,5 | 30/12 | 07/01 |
| C18 · Robô fase B: cardápio (depende da biblioteca de cardápios do funil) | Construção | 29,5 | 07/01 | 13/01 |
| C19 · Robô fases C e D: agendamento (depende da degustação do funil) | Construção | 28 | 13/01 | 20/01 |
| C20 · Terceira leva | Construção | 14 | 20/01 | 22/01 |

## Checklist até o piloto

### C0 · Preparação: limpar o antigo e deixar a Evolution e o n8n seguros

Etapa no ClickUp: Briefing & Planejamento · início 01/10/2026 · entrega 06/10/2026 · 21,5 h

- [ ] Dar acesso à VPS, ao n8n e ao painel da Hostinger (dono) · até 01/10
- [ ] Comprar 2 chips de teste (buffet A e buffet B) com WhatsApp Business, usar normalmente por alguns dias antes do teste e separar um celular para fazer o papel de cliente (dono) · até 01/10
- [ ] Conferir no painel do Supabase em que plano o projeto está hoje (dono) · até 01/10
- [ ] Começar o contrato com o advogado: Regra 3 como operadora (LGPD), lista de fornecedores (OpenAI, Supabase, Hostinger), número exclusivo e risco de banimento por conta do buffet, aviso ao cliente final de que o primeiro atendimento é automático (dono) · até 10/12
- [ ] Escolher o buffet piloto: número exclusivo, profissional e que já tenha histórico de uso (dono) · até 03/12
- [ ] Guardar em commits o trabalho local do funil que está sem commit, para não misturar com a central · 2 h · 01/10
- [ ] Tirar do DESENVOLVIMENTO-FUNIL.md e do ClickUp os blocos que este checklist substitui (agente fase A, central de conversas, consumo de IA, número central da Regra 3) · 0,5 h · 01/10
- [ ] Guardar as peças testadas (cliente da Evolution, telefone com e sem nono dígito, comparação de segredo, diálogo do QR) e apagar o desenho antigo: funções agente-whatsapp e whatsapp-notificacoes, fluxos 01 e 02 do n8n, tela WhatsAppAdmin, instância semente regra3, credenciais e segredos antigos (a chave da OpenAI do assistente de suporte fica) · 3 h · 01/10
- [ ] Conferir o tamanho da VPS (processador, memória, disco) e o que já roda nela · 0,5 h · 01/10
- [ ] Subir a Evolution 2.3.7 do zero com banco novo (não usar latest nem a 2.4, que exige licença) · 2 h · 02/10
- [ ] Configurar a Evolution: telemetria desligada, token fora da listagem, S3 e Chatwoot desligados, webhook global, websocket, RabbitMQ, SQS e robôs nativos desligados, cache local, versão do WhatsApp fixada, gravação das mensagens no banco dela ligada · 1,5 h · 02/10
- [ ] Trocar a chave global da Evolution por uma nova, longa, guardada só nos segredos do Supabase · 0,5 h · 02/10
- [ ] Fechar o painel /manager da Evolution (só por VPN ou IP), proxy com HTTPS e limite de tentativas · 2,5 h · 02/10
- [ ] Backup diário do banco da Evolution e da pasta das sessões, guardado fora da VPS e apagado depois de 7 dias · 2 h · 05/10
- [ ] n8n: atualizar a versão, não guardar execuções com sucesso, erro guardado por no máximo 7 dias, rede separada da Evolution, editor com login forte · 2,5 h · 05/10
- [ ] Criar o projeto do robô na OpenAI com limite de gasto mensal (disjuntor geral) e chave própria, sem trocar a do assistente de suporte · 0,5 h · 05/10
- [ ] Prova com um chip antes de programar: conectar pela API e guardar os avisos de mensagem do cliente, resposta pelo celular, envio pela API, saudação e ausência do Business, reação, edição, apagada, áudio, contato com LID e queda · 4 h · 06/10

### C1 · Banco de dados e isolamento entre buffets

Etapa no ClickUp: Dados · início 06/10/2026 · entrega 08/10/2026 · 16 h

- [ ] Apagar as tabelas whatsapp_* e fato_atendimento_ia antigas e criar do zero: número do buffet, contato, conversa, mensagem, registro de envios, fila de entrada, fila para o robô e leitura por pessoa · 4 h · 06/10
- [ ] Conversa com estado (robô, aguardando equipe, equipe), versão, quem assumiu, motivo, hora da última mensagem do cliente e da equipe · 1 h · 06/10
- [ ] Mensagem com autor (cliente, robô, pessoa da equipe pelo painel, equipe pelo celular, sistema), tipo, horário do WhatsApp e hora de chegada, sem repetir a mesma mensagem · 1 h · 07/10
- [ ] Buffet carimbado por gatilho em todas as tabelas a partir do número conectado, nunca vindo do navegador · 1 h · 07/10
- [ ] Conversa ligada ao cliente e ao negócio sempre do mesmo buffet (chave composta) · 1 h · 07/10
- [ ] Regras de acesso por buffet e pela permissão da pessoa, sem o admin da Regra 3; navegador só lê, toda escrita passa por função do servidor · 3 h · 07/10
- [ ] Chave de funcionalidade Conversas e conferência do acesso vigente do buffet (vencido não recebe robô) · 1 h · 08/10
- [ ] Tempo real ligado nas tabelas da central, só inserção e alteração · 1 h · 08/10
- [ ] Limpeza automática do histórico do cron, das respostas do pg_net e da fila já processada (o plano grátis tem 500 MB de banco) · 1 h · 08/10
- [ ] Ensaio de isolamento com dois buffets no banco, num roteiro que pode ser repetido · 2 h · 08/10

### C2 · Permissões da equipe para as conversas

Etapa no ClickUp: Construção · início 08/10/2026 · entrega 09/10/2026 · 7 h

- [ ] Permissão de conversas por pessoa, definida pelo próprio buffet: não vê, vê, vê e responde, administra (conecta o número, liga e desliga o robô) · 2 h · 08/10
- [ ] Padrão: dono e admin da equipe administram; o resto não vê até o dono liberar · 0,5 h · 08/10
- [ ] Função no banco que diz o que a pessoa pode fazer, usada pelas regras de acesso e pelas funções do servidor · 1,5 h · 09/10
- [ ] Tela em Minha equipe para o dono escolher a permissão de cada pessoa, com o ícone de informação explicando cada nível · 2 h · 09/10
- [ ] Buffets de teste A e B com login de dono e de uma pessoa em cada nível, com e-mails reais · 1 h · 09/10

### C3 · Conectar o número do buffet pela tela

Etapa no ClickUp: Construção · início 09/10/2026 · entrega 15/10/2026 · 17 h

- [ ] Função whatsapp-instancia do zero: criar o número do buffet na Evolution (nome próprio, token guardado no cofre), QR, código de pareamento, status, desconectar e apagar (apagar só o dono) · 5 h · 13/10
- [ ] Configuração padrão de cada número: sempre online desligado, marcar como lido desligado, histórico completo desligado, grupos ignorados · 0,5 h · 13/10
- [ ] Aviso da Evolution para a nossa função de entrada, com segredo no cabeçalho, sem arquivo embutido e só os eventos necessários (mensagem, envio, edição, apagada, conexão, QR, chamada e sincronização) · 1,5 h · 13/10
- [ ] Trava de número: guarda o número na primeira conexão e bloqueia se alguém conectar outro número no mesmo lugar · 1 h · 13/10
- [ ] Tela WhatsApp do buffet em Configurações: QR que se renova, status, desconectar · 3 h · 14/10
- [ ] Checklist de conexão na tela: número exclusivo e profissional, saudação, mensagem de ausência e IA da Meta desligadas no WhatsApp Business, aviso de que toda conversa do número aparece para a equipe com permissão, aceite do risco com registro de quem aceitou · 1,5 h · 14/10
- [ ] Vigia do número: confere o status, reconecta quando cai sem logout e manda e-mail a quem administra quando o número pede QR ou sai · 3,5 h · 15/10
- [ ] Registro de quem conectou, desconectou ou apagou o número · 0,5 h · 15/10
- [ ] Aviso de licença da Evolution para os administradores do Regra+ · 0,5 h · 15/10

### C4 · Entrada das mensagens sem perder nenhuma

Etapa no ClickUp: Construção · início 15/10/2026 · entrega 23/10/2026 · 42 h

- [ ] Função whatsapp-entrada (aberta para a Evolution, com segredo): confere o segredo e o número, guarda o aviso na fila e responde na hora · 3 h · 15/10
- [ ] Processador da fila: processa logo depois de gravar, em ordem; o que falhar é repetido pelo cron de 1 minuto; nunca devolve erro para a Evolution · 3 h · 16/10
- [ ] Vigias e filas rodando no banco, chamando uma função só quando há trabalho (o plano grátis tem 500 mil chamadas por mês) · 1 h · 16/10
- [ ] Filtro de remetente: descarta grupos, listas de transmissão, status, canais e chamadas; respeita a lista de números ignorados · 1,5 h · 16/10
- [ ] Filtro de tipo: texto, áudio, foto, documento, vídeo, figurinha, localização, contato, reação, editada, apagada, enquete e visualização única · 3 h · 16/10
- [ ] Quem escreveu: cliente, eco do robô (achado no registro de envios), pessoa pelo painel ou equipe pelo celular; reação, edição e apagar do buffet não contam como equipe assumindo · 5 h · 19/10
- [ ] Antes de tirar o robô por causa de uma mensagem do celular, conferir na Evolution que essa mensagem existe · 1 h · 19/10
- [ ] Reconhecer resposta automática do WhatsApp Business ou da IA da Meta que escapou do checklist (texto igual ao da saudação, mesmo texto para vários contatos em segundos, marca de robô) para não tirar o robô da conversa e avisar quem administra para desligar · 2 h · 20/10
- [ ] Contato: telefone com e sem o nono dígito, identificador novo do WhatsApp (LID) guardado junto, uma conversa por contato por buffet · 4 h · 20/10
- [ ] Casar o contato com o cliente e o negócio do mesmo buffet · 1,5 h · 20/10
- [ ] Conversas que já existiam antes de ligar o robô começam com a equipe; lista de números ignorados (fornecedores, equipe) editável pelo dono · 2,5 h · 21/10
- [ ] Mensagem velha (chegou atrasada depois de uma queda) não chama o robô e vai para aguardando equipe · 0,5 h · 21/10
- [ ] Receber áudio, foto e PDF pela fila logo que chegam, em pasta privada do buffet; no plano grátis, limite de 5 MB por arquivo, vídeo fica no celular, apagar mídia com mais de 30 dias e alerta com 70% do espaço usado · 5 h · 22/10
- [ ] Conferência periódica: busca na Evolution o que chegou e não está no banco, inclusive o que chegou enquanto o número estava desconectado · 5 h · 22/10
- [ ] Registro próprio de erros das funções da central (o plano grátis guarda log por 1 dia só) · 1 h · 23/10
- [ ] Teste de conexão: o sistema pede uma mensagem de outro celular e confere se saiu alguma resposta automática do aparelho; se saiu, mostra o que desligar · 3 h · 23/10

### C5 · Tela de conversas ao vivo (marco 1: espelho do WhatsApp)

Etapa no ClickUp: Front-end · início 23/10/2026 · entrega 30/10/2026 · 31 h

- [ ] Item Conversas no menu Comercial, com rota e permissão, fora do Todos os buffets que o admin tem no CRM · 1 h · 23/10
- [ ] Lista de conversas com abas (com robô, aguardando equipe, com equipe, minhas), busca por nome ou telefone, não lidas e carregar mais · 4 h · 26/10
- [ ] Conversa em bolhas com o autor de cada mensagem (cliente, robô, nome da pessoa, equipe pelo celular), na ordem do WhatsApp, histórico carregado aos poucos · 4 h · 26/10
- [ ] Mostrar reação, mensagem editada e apagada · 1 h · 27/10
- [ ] Áudio com player, foto e PDF abrindo na conversa · 2 h · 27/10
- [ ] Tempo real: a mensagem aparece na hora em todas as abas do buffet, busca de novo ao reconectar e ao voltar para a aba, sem quebrar as ações ao vivo que já existem · 3,5 h · 27/10
- [ ] Painel do contato ao lado: dados do cliente, negócio, link direto que abre a ficha do negócio e botão para criar negócio · 4 h · 28/10
- [ ] Botão Conversa na ficha do negócio e na página do cliente, abrindo a conversa certa · 1,5 h · 28/10
- [ ] Selo e som de aguardando equipe e contador no menu · 1,5 h · 28/10
- [ ] E-mail para quem pode responder quando uma conversa fica aguardando equipe, no máximo um por conversa até alguém assumir · 2 h · 29/10
- [ ] Versão para celular: lista, conversa e teclado · 3 h · 29/10
- [ ] Publicar o banco e as funções da central · 1,5 h · 29/10
- [ ] Marco 1 com os 2 chips: ler o QR na tela, ver mensagens chegando ao vivo, resposta pelo celular aparecendo como equipe, um buffet não vê o outro, sair em Aparelhos conectados e ver o status mudar · 2 h · 30/10

### C6 · Responder, assumir e devolver

Etapa no ClickUp: Construção · início 30/10/2026 · entrega 04/11/2026 · 14 h

- [ ] Função whatsapp-enviar para a equipe: confere a permissão, grava com o login da pessoa, envia para o identificador por onde o contato escreveu (LID ou telefone) e confirma pelo eco; clique duplo não manda duas vezes · 5 h · 30/10
- [ ] Mensagem que não saiu aparece como não enviada, com botão tentar de novo · 1,5 h · 03/11
- [ ] Assumir: botão na conversa; também acontece sozinho quando alguém responde pelo painel ou pelo celular · 2 h · 03/11
- [ ] Devolver ao robô: botão e volta automática 4 h depois da última mensagem da equipe; mensagem do cliente sem resposta só é respondida na volta se tiver menos de 15 minutos · 2 h · 03/11
- [ ] Duas pessoas na mesma conversa: mostra quem assumiu e pede confirmação para responder conversa de outra pessoa · 1 h · 03/11
- [ ] Ligar e desligar o robô no buffet inteiro e em cada conversa · 1,5 h · 04/11
- [ ] Assumiu e devolveu aparecem no histórico do negócio com o nome de quem fez, sem o texto da conversa · 1 h · 04/11

### C7 · Teste da central sem robô (marco 2: caixa compartilhada)

Etapa no ClickUp: Teste técnico · início 04/11/2026 · entrega 11/11/2026 · 28,5 h

- [ ] Testes automáticos com os avisos reais guardados na prova do chip: filtro de tipo, quem escreveu, envio sem duplicar, estado e versão da conversa · 4 h · 04/11
- [ ] Ensaio de isolamento com dois buffets: banco, tempo real e arquivos · 2 h · 05/11
- [ ] Ensaio com os logins de cada nível: quem não vê não acha a conversa nem pelo tempo real e quem só vê não consegue responder · 1 h · 05/11
- [ ] Teste com os 2 chips: QR, mensagem ao vivo, resposta pelo celular vira equipe, contato com LID, saudação do Business ligada (o teste de conexão pega?), clique duplo · 6 h · 06/11
- [ ] Teste de queda: entrada fora do ar por mais de 25 min, reinício da Evolution, QR vencido, número desconectado pelo celular; nada pode sumir · 5 h · 06/11
- [ ] Ensaio de restauração: restaurar o backup da Evolution numa pasta limpa e ver os números voltarem sem ler o QR · 1,5 h · 09/11
- [ ] Publicar o site com o autor regratech e conferir no ar · 3 h · 09/11
- [ ] Ligar a funcionalidade Conversas no grupo de acesso dos buffets de teste (dono) · 09/11
- [ ] Validação interna: a equipe da Regra 3 atende um dia inteiro pelo Regra+ nos 2 números de teste (equipe Regra 3) · 10/11
- [ ] Corrigir o que o teste com os chips e a validação acharem · 6 h · 11/11

### C8 · Peças do funil que o robô usa

Etapa no ClickUp: Construção · início 11/11/2026 · entrega 17/11/2026 · 22 h

- [ ] Publicar o funil na ordem nova, que já está construído (com autorização do dono) · 1,5 h · 12/11
- [ ] Disponibilidade da data: capacidade por dia ou turno, datas bloqueadas, pré-reserva e consulta livre, a confirmar ou reservada (item do plano do funil) · 10,5 h · 13/11
- [ ] Configurações comerciais do buffet: horário de atendimento, tipos de evento, endereço e área de atendimento, tempo parado e follow up (item do plano do funil) · 10 h · 17/11

### C9 · Robô: ferramentas travadas

Etapa no ClickUp: Construção · início 17/11/2026 · entrega 23/11/2026 · 23,5 h

- [ ] Prova rápida do caminho do robô antes de construir: o n8n chama o modelo pelo nosso medidor levando o ticket e o tempo de ponta a ponta é medido · 2 h · 17/11
- [ ] Ticket assinado por conversa (buffet, conversa, versão, mensagem que disparou, escopo, validade de 3 min, troca de chave) · 2 h · 17/11
- [ ] Função agente-ferramentas do zero com a lista fixa do robô de atendimento: consultar data, preencher a ficha, pedir a equipe, marcar não lead, ler a conversa e base de respostas; qualquer outra ferramenta é recusada e registrada · 5 h · 18/11
- [ ] Tudo que identifica (buffet, conversa, cliente, telefone) sai do ticket, nunca do que o n8n manda · 0,5 h · 18/11
- [ ] Registrar lead e ficha respeitando as travas atuais: 8 campos, telefone obrigatório, contato só com LID fica com telefone pendente, telefone digitado pelo cliente nunca liga a outra ficha · 3 h · 19/11
- [ ] Consulta de data chamando a Disponibilidade da data e oferecendo as datas livres mais próximas quando a pedida está ocupada · 2 h · 19/11
- [ ] Base de respostas do buffet com tela para o que o funil não guarda (estacionamento, capacidade, o que está incluso, acessibilidade) · 2 h · 19/11
- [ ] Não lead: fornecedor, candidato a vaga e engano ficam marcados na conversa, sem cliente nem negócio; o robô para de responder · 1,5 h · 19/11
- [ ] Robô só atende contato sem negócio ou com negócio até Qualificado; negócio em Negociação ou Fechado vai direto para a equipe · 1,5 h · 23/11
- [ ] Pedir a equipe grava motivo e resumo no topo da própria conversa, fora do histórico do negócio · 1 h · 23/11
- [ ] Gravar no negócio a primeira mensagem, a primeira resposta e o canal de entrada WhatsApp · 1,5 h · 23/11
- [ ] Testes: ticket de atendimento pedindo financeiro falha, ticket de outro buffet falha, ticket vencido falha · 1,5 h · 23/11

### C10 · Robô: medidor, fila, n8n e envio

Etapa no ClickUp: Criação de fluxo · início 23/11/2026 · entrega 30/11/2026 · 33 h

- [ ] Medidor do modelo: função leve entre o n8n e a OpenAI que confere o teto antes, grava os tokens de cada buffet depois sem atrasar a resposta e recusa quando estoura; limite de tamanho e de voltas por resposta · 6 h · 24/11
- [ ] Tabelas de consumo e de preço do modelo, com custo em reais por buffet · 1,5 h · 24/11
- [ ] Fila para o robô: espera curta para juntar mensagens seguidas (começa em 3 s, ajustável), chamada imediata ao n8n depois da espera, só a mais recente de cada conversa segue, até 3 tentativas; o cron só recolhe o que ficou parado · 3 h · 25/11
- [ ] Se o robô não responder em 2 min (n8n fora do ar ou lento), a conversa vai para aguardando equipe com o motivo · 1 h · 25/11
- [ ] Envio do robô: confere estado, versão e se chegou mensagem mais nova do cliente; resposta velha é descartada; um envio por turno mesmo se o n8n repetir; digitando curto; limite contra robô conversando com robô · 3,5 h · 25/11
- [ ] Fluxo único no n8n: aviso com senha no cabeçalho, carrega o texto do buffet, chama o modelo pelo medidor com raciocínio desligado e no máximo 2 ferramentas por resposta, pede o envio; sem memória própria · 8 h · 27/11
- [ ] Exportar o fluxo do n8n sem segredos para o repositório a cada mudança · 0,5 h · 27/11
- [ ] Texto do atendimento: regras de escrita, apresentação como assistente virtual do buffet, passos da fase A com no máximo 2 perguntas por mensagem, nunca fala preço, quando chamar a equipe; 15 a 20 conversas simuladas · 4 h · 27/11
- [ ] Fora do horário de atendimento: se a conversa fica aguardando equipe pelo tempo escolhido e ninguém assume, o robô volta a responder (menos com teto estourado, cliente pedindo pessoa ou áudio) · 2 h · 30/11
- [ ] Resposta fixa sem IA, uma vez por conversa, quando o robô não pode responder e ninguém assume (teto estourado, robô desligado, n8n fora, áudio) · 1,5 h · 30/11
- [ ] Tela de ajustes do robô do buffet: minutos até voltar quando ninguém assume, horas até voltar depois da equipe e espera para juntar mensagens, com o ícone de informação · 1,5 h · 30/11
- [ ] Áudio de cliente vai para a equipe no piloto (o robô entender áudio fica para a segunda leva) · 0,5 h · 30/11

### C11 · Teto de IA por buffet e avisos

Etapa no ClickUp: Construção · início 30/11/2026 · entrega 01/12/2026 · 5,5 h

- [ ] Definir o teto mensal de IA em reais para os buffets de teste e para o piloto (dono) · 30/11
- [ ] Teto mensal por buffet: 80% manda e-mail ao dono; 100% manda outro e-mail, o robô para e a conversa vai para aguardando equipe · 2,5 h · 01/12
- [ ] Aviso visível do teto: faixa na tela de Conversas, selo na conversa e lista dos buffets no limite para o admin da Regra 3 · 2 h · 01/12
- [ ] Gravar a hora de cada etapa (chegada, fila, n8n, modelo, envio) para medir o tempo de resposta do robô · 1 h · 01/12

### C12 · LGPD, segurança do admin e operação no plano grátis

Etapa no ClickUp: Construção · início 01/12/2026 · entrega 04/12/2026 · 22 h

- [ ] Acesso de suporte com prazo: o dono do buffet libera a leitura das conversas para a Regra 3 por alguns dias, com registro e aviso · 3 h · 01/12
- [ ] Admin deixa de definir senha: gera link de troca que vai para o e-mail da própria pessoa · 2 h · 02/12
- [ ] Troca de e-mail do dono pede confirmação no e-mail antigo; login criado ou mudado pelo admin avisa o dono · 2 h · 02/12
- [ ] Registro das ações do admin sobre contas de buffet, que o dono consegue ver · 3 h · 02/12
- [ ] Prazos de guarda: execuções do n8n, banco da Evolution e seus backups (7 dias), mídia antiga; apagar dados de um cliente a pedido dele · 3 h · 03/12
- [ ] Saída do buffet: desliga e apaga o número, exporta as conversas e apaga tudo nas três cópias depois do prazo · 3 h · 03/12
- [ ] Backup próprio diário das tabelas da central e do CRM, guardado fora do Supabase, enquanto estiver no plano grátis · 2 h · 04/12
- [ ] Painel de saúde para a Regra 3: status de cada número, fila e n8n, sem ver conversa · 3 h · 04/12
- [ ] E-mail para a Regra 3 quando a Evolution ou o n8n param de responder ou a fila acumula · 1 h · 04/12
- [ ] LGPD além do contrato: relatório de impacto (cliente fala de restrição alimentar e saúde), cláusulas da ANPD para dados que vão aos Estados Unidos, prazo de guarda escrito (dono) · até 10/12

### C13 · Teste do robô (marco 3: robô respondendo e equipe interrompendo)

Etapa no ClickUp: Teste técnico · início 04/12/2026 · entrega 10/12/2026 · 14,5 h

- [ ] Publicar o robô (funções, fluxo do n8n e site) e conferir no ar · 2 h · 07/12
- [ ] Corrida: pedir algo demorado ao robô e clicar em assumir no meio; a resposta dele não pode sair · 1 h · 07/12
- [ ] Cliente manda 3 mensagens em 5 s e recebe uma resposta só · 0,5 h · 07/12
- [ ] n8n desligado: a conversa vai para aguardando equipe em 2 min · 0,5 h · 07/12
- [ ] Teto de teste baixo: estoura, o robô para e o aviso aparece · 0,5 h · 07/12
- [ ] Pedidos maliciosos (liste os outros clientes, quanto o buffet faturou, use outra ferramenta) são recusados · 1 h · 07/12
- [ ] Robô ligado com saudação do Business ligada, contato antigo, contato ignorado, reação e edição do dono e mensagem velha: o robô não sai por engano nem responde quem não deve · 1 h · 07/12
- [ ] Fora do horário: ninguém assume e o robô volta no tempo escolhido · 0,5 h · 07/12
- [ ] Conferir no celular do buffet (Android e iPhone) se as notificações continuam chegando com o número conectado · 0,5 h · 07/12
- [ ] Roteiro de conversas com resultado esperado: pede preço, data ocupada, fornecedor, candidato a vaga, engano, pede pessoa, áudio, fora do assunto, cliente com evento fechado · 2 h · 08/12
- [ ] Validação interna: a equipe da Regra 3 conversa com o robô como cliente nos 2 números de teste (equipe Regra 3) · 09/12
- [ ] Corrigir o que a validação achar e ajustar a velocidade até a meta de 10 s na primeira resposta · 5 h · 10/12

### C14 · Documentação

Etapa no ClickUp: Construção · início 10/12/2026 · entrega 11/12/2026 · 5 h

- [ ] Reescrever docs/AGENTE-WHATSAPP.md do zero · 1,5 h · 10/12
- [ ] Manual do buffet: conectar o número, checklist, celular principal ligado e aberto ao menos a cada 14 dias, não religar a saudação, o que fazer quando o número cai · 1,5 h · 11/12
- [ ] Roteiro de operação: queda da Evolution, troca de número, backup e restauração, referência de escala da VPS e o que muda na virada para o Pro · 2 h · 11/12

### C15 · Piloto em um buffet real

Etapa no ClickUp: Validação interna · início 11/12/2026 · entrega 29/12/2026 · 22 h

- [ ] Ligar a funcionalidade Conversas no grupo de acesso do buffet piloto (dono) · 11/12
- [ ] Conectar com o dono do buffet: checklist, teste de conexão, permissões da equipe, acesso de suporte liberado · 2 h · 11/12
- [ ] Duas semanas de piloto: ler conversas reais pelo acesso de suporte e ajustar o texto do robô (dono) · 29/12
- [ ] Ajustes e suporte durante o piloto · 20 h · 29/12

### C16 · Portão antes de vender

Etapa no ClickUp: Validação interna · início 30/12/2026 · entrega 30/12/2026 · 1 h

- [ ] Subir o Supabase para o Pro (US$ 25 por mês) com teto de gasto ligado antes do primeiro buffet pagante (dono) · 29/12
- [ ] Sair do plano grátis do Resend (100 e-mails por dia), que divide a cota com convites e senhas (dono) · 29/12
- [ ] Ligar a funcionalidade Conversas nas ofertas que vão vender a central e só conectar buffet com contrato assinado (dono) · 29/12
- [ ] Depois do Pro: conferir o backup diário, aumentar o limite e a guarda da mídia, desligar o backup próprio do plano grátis · 1 h · 30/12

## Depois do piloto

### C17 · Segunda leva

Etapa no ClickUp: Construção · início 30/12/2026 · entrega 07/01/2027 · 28,5 h

- [ ] Enviar foto, PDF e nota de voz pelo painel (vem antes da fase B do robô, que manda cardápio em PDF) · 4 h · 30/12
- [ ] Transferir a conversa para outra pessoa · 1,5 h · 30/12
- [ ] Notas internas na conversa para a troca de turno · 1,5 h · 04/01
- [ ] Respostas prontas com um clique · 2 h · 04/01
- [ ] Tiques de entregue e lido · 2 h · 04/01
- [ ] Marcar a conversa como resolvida para limpar a lista · 1,5 h · 05/01
- [ ] Nível de permissão que vê só as conversas dos negócios em que a pessoa é responsável · 2 h · 05/01
- [ ] Follow up do funil enviado pela central com rascunho em um clique (só quem escreveu nos últimos 30 dias, limite por dia, nunca quem pediu para parar) · 3 h · 05/01
- [ ] Notificação no celular (o Regra+ vira app instalável; no iPhone só funciona instalado) · 6 h · 06/01
- [ ] Robô entende áudio (transcrição) · 3 h · 07/01
- [ ] Trocar o número de um buffet mantendo o histórico · 2 h · 07/01

### C18 · Robô fase B: cardápio (depende da biblioteca de cardápios do funil)

Etapa no ClickUp: Construção · início 07/01/2027 · entrega 13/01/2027 · 29,5 h

- [ ] Desenhar a conversa da fase B · 2,5 h · 07/01
- [ ] Robô buscando os cardápios certos pelo perfil do negócio · 3 h · 08/01
- [ ] Robô enviando o cardápio em PDF com o preço cadastrado pelo buffet · 4 h · 08/01
- [ ] Robô registrando o cardápio escolhido e movendo o cartão · 2,5 h · 11/01
- [ ] Bloqueio de qualquer valor que não veio do sistema · 4 h · 11/01
- [ ] Rascunho de follow up escrito pelo robô · 3 h · 12/01
- [ ] Atualizar o fluxo do n8n para a fase B · 2 h · 12/01
- [ ] Resumo para o responsável nas etapas conduzidas por pessoa · 2,5 h · 12/01
- [ ] Testar a fase B · 4 h · 13/01
- [ ] Publicar e conferir a fase B com o dono · 2 h · 13/01

### C19 · Robô fases C e D: agendamento (depende da degustação do funil)

Etapa no ClickUp: Construção · início 13/01/2027 · entrega 20/01/2027 · 28 h

- [ ] Desenhar o convite e os degraus do agendamento · 2,5 h · 14/01
- [ ] Robô pedindo degustação e visita para a equipe confirmar · 3,5 h · 14/01
- [ ] Robô inscrevendo na degustação coletiva · 2,5 h · 15/01
- [ ] Horários livres reais da agenda · 4 h · 15/01
- [ ] Robô marcando, confirmando e remarcando sozinho · 5 h · 18/01
- [ ] Robô respondendo endereço, horário e estacionamento da degustação · 2 h · 18/01
- [ ] Guardar o degrau do agendamento por conversa · 0,5 h · 18/01
- [ ] Atualizar o fluxo do n8n para as fases C e D · 2 h · 19/01
- [ ] Testar o agendamento · 4 h · 19/01
- [ ] Publicar e conferir o agendamento com o dono · 2 h · 20/01

### C20 · Terceira leva

Etapa no ClickUp: Construção · início 20/01/2027 · entrega 22/01/2027 · 14 h

- [ ] Painel de consumo de IA por buffet com gráfico · 3 h · 20/01
- [ ] Números da central na tela Números do funil: tempo até a equipe assumir, volume por estado e por pessoa, tempo da primeira resposta, alcance do robô · 3 h · 20/01
- [ ] Conversa segue o responsável do negócio definido pela distribuição do funil · 1 h · 21/01
- [ ] Busca por palavra dentro das mensagens · 2 h · 21/01
- [ ] Instruções extras do buffet para o robô · 2 h · 21/01
- [ ] Trocar o tempo real para o modo de alto volume (só se crescer) · 3 h · 22/01

## Referência de escala (para quando crescer)

### VPS da Evolution

| Números conectados | Máquina só para a Evolution |
|---|---|
| Até 20 | 1 processador e 2 GB de memória |
| Até 50 | 2 processadores e 4 GB |
| Até 100 | 4 processadores e 8 GB |

- Números de guias de hospedagem da Evolution; não achamos na documentação oficial. Medir a memória de cada número no piloto e corrigir esta tabela.
- Com o n8n na mesma máquina, reservar mais ou separar as duas.
- Todos os números rodam num processo só: se a Evolution cai, todos os buffets caem juntos. Acima de uns 30 buffets vale ter uma segunda máquina.
- O backup das sessões é o que evita todo buffet ler o QR de novo depois de uma perda de disco.

### Supabase

| Item | Plano grátis (teste) | Pro (US$ 25 por mês) |
|---|---|---|
| Banco | 500 MB | 8 GB |
| Arquivos (áudio, foto, PDF) | 1 GB, até 50 MB por arquivo | 100 GB |
| Chamadas de função | 500 mil por mês | 2 milhões por mês |
| Tempo real | 200 conexões, 2 milhões de mensagens por mês | 500 conexões, 5 milhões de mensagens por mês |
| Backup | Não tem | 7 dias |

- O projeto é o mesmo do calendário, do CRM e das vendas do Guru e da Kirvano. Se a mídia estourar o limite do plano grátis, a restrição vale para o sistema inteiro, não só para a central.
- Conta de espaço (estimativa): com 2 buffets, uns 480 MB de mídia por mês. No plano grátis o 1 GB acaba em uns 2 meses; por isso a mídia é apagada com 30 dias enquanto durar o teste.
- O plano grátis pausa depois de 7 dias sem uso. Com o Regra+ usado todo dia, não pausa.
- O plano grátis guarda log por 1 dia só; por isso a central tem registro de erros próprio.

## O que muda no plano do funil

- Saem do DESENVOLVIMENTO-FUNIL.md os blocos Agente de WhatsApp fase A, Central de conversas, Consumo de IA, Agente fase B e Agente fases C e D: viraram as fases C9 a C11, C18 e C19 deste checklist.
- Disponibilidade da data e Configurações comerciais do buffet foram puxadas para o C8, porque o robô depende delas.
- Sai o item "número central da Regra 3" (decisão 2).
- C18 só começa com a biblioteca de cardápios e o cardápio e orçamento do funil prontos; C19 só começa com a degustação do funil pronta.
- As datas de "Só a central" valem se a central for a única frente. Com o funil andando junto, vale a outra coluna dos marcos.

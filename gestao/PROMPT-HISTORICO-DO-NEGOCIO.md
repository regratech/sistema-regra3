# Prompt: aba Histórico do negócio (dossiê da negociação)

Copie tudo daqui para baixo e mande para o outro sistema.

---

Quero que você construa, no meu sistema, uma aba **Histórico** dentro da tela do negócio (a oportunidade de venda do funil comercial). Ela é o **dossiê da negociação**: tudo o que acontece com aquele negócio aparece ali, em ordem, sempre com **data, hora, nome de quem fez e cargo de quem fez**. Funciona como um SDR: toda atualização do negócio entra sozinha, e quem da empresa fizer um contato registra ali o que aconteceu.

Adapte nomes de tabelas, colunas e componentes ao que já existe no meu sistema. O que está abaixo é o comportamento que precisa ficar igual. Antes de começar, leia o código e o banco do meu sistema para achar: a tabela do negócio, a tabela do histórico de etapas (se existir), a agenda ou os compromissos do negócio, as anotações ou interações do cliente, a tabela de usuários com nome e cargo ou perfil, e como o sistema separa os dados de cada empresa.

## 1. Princípios (não negociáveis)

1. **Só cresce.** Ninguém edita nem apaga um registro do histórico, nem pela tela nem pela API. Quem errou registra uma nova anotação corrigindo. É isso que faz o histórico valer como dossiê.
2. **O banco carimba a autoria.** O nome e o cargo de quem fez são gravados como uma foto no momento do registro. Se a pessoa mudar de cargo ou de nome depois, o passado não muda. A tela nunca manda o autor: o banco descobre quem está logado.
3. **O automático entra sozinho.** Mudança de etapa, de valor e de dados do negócio, e cada passo da agenda entram por gatilho no banco, sem depender de alguém lembrar de anotar.
4. **O manual é só o que o banco não enxerga:** a anotação, o contato feito com o cliente e a proposta enviada (e, na fase 2, o documento).
5. **Cada empresa só vê o dela.** O admin da plataforma que mexe no negócio de um cliente aparece como "Suporte" (ver 3.3).
6. **Hora sempre no fuso do negócio** (no meu caso, Brasília), nunca no fuso do navegador nem em UTC.

## 2. O banco

### 2.1 A tabela de eventos

Uma tabela só, por exemplo `lead_evento`:

| coluna | tipo | regra |
|---|---|---|
| id | uuid | chave |
| empresa_id | uuid | a empresa do negócio (o banco força, não confia na tela) |
| lead_id | uuid | o negócio; apagar o negócio apaga o histórico dele junto |
| tipo | texto | etapa, campo, nota, contato, proposta, compromisso, interacao (e documento na fase 2) |
| subtipo | texto | depende do tipo (tabela abaixo) |
| texto | texto | até 4000 caracteres |
| dados | json | o detalhe de cada tipo (tabela abaixo) |
| origem | texto | equipe, automatico, ia, sistema |
| ocorrida_em | data e hora com fuso | quando aconteceu |
| criado_em | data e hora com fuso | quando foi gravado |
| autor_usuario_id | uuid | quem fez (pode ficar nulo) |
| autor_nome | texto | FOTO do nome no momento |
| autor_cargo | texto | FOTO do cargo no momento |
| transacao | número | identificador da transação do banco que gravou: o que nasceu da mesma ação vira um cartão só na tela |
| fonte, fonte_id | texto, uuid | de que tabela e linha o evento veio (para o passado entrar sem duplicar) |

Travas no banco:
- **tipo:** só os valores da lista.
- **subtipo:** o certo para cada tipo.
- **texto:** obrigatório em nota e contato, e no máximo 4000 caracteres.
- **dados:** sempre um objeto.
- **Chave do negócio:** composta por negócio e empresa, para o evento nunca ficar em outra empresa.

Índices:
- (lead_id, ocorrida_em desc);
- (empresa_id);
- único em (fonte, fonte_id) para as fontes que são uma linha por evento (etapa e interação).

| tipo | subtipo | dados |
|---|---|---|
| etapa | nenhum | {de, para, motivo_perda} (de nulo = negócio criado) |
| campo | valor_estimado, data_desejada, pax_estimado (convidados), responsavel_usuario_id, titulo, tipo_evento, local_evento, observacoes | {de, para}; o responsável vai como {id, nome} |
| nota | nenhum | {} |
| contato | ligacao, whatsapp, email, reuniao, visita | {} |
| proposta | whatsapp, email, presencial, outro | {valor} (número ou nulo) |
| compromisso | marcado, pedido, confirmado, remarcado, realizado, nao_compareceu, cancelado | {compromisso_id, tipo, meio, inicio, fim, status, classificacao, de_inicio} |
| interacao | o tipo da anotação do cliente | {interacao_id, apagada_em, apagada_por_nome} |

### 2.2 Quem lê e quem escreve

- Liga a segurança por linha (RLS ou equivalente).
- **Ler:** só quem é da empresa do evento, ou o admin da plataforma.
- **Inserir:** só quem pode editar o comercial daquela empresa, ou o admin.
- **Editar, apagar e truncar:** ninguém. Tira essas permissões inclusive da conta de serviço que o robô de WhatsApp usa. O apagar do negócio passa pela cascata da chave.

### 2.3 O registro que vem da tela

Um gatilho **antes do insert**, que roda com as permissões de quem grava. É o usuário da sessão que separa a tela dos gatilhos automáticos: estes gravam como dono da tabela. Quando o insert vem da tela, o gatilho:

- aceita só nota, contato e proposta (e documento na fase 2); qualquer outro tipo é recusado;
- confere o subtipo: nota não tem canal; contato e proposta precisam de um canal válido;
- apara o texto: nota e contato sem texto são recusados, e texto acima de 4000 caracteres também;
- **reconstrói o `dados`** só com as chaves permitidas (na proposta, só o `valor`, número a partir de zero ou nulo) e descarta o resto;
- lê o negócio com as permissões de quem grava: negócio de outra empresa "não existe";
- força `empresa_id` = a do negócio, `origem` = equipe, o autor e o cargo de quem está logado, `transacao` = a transação atual, `fonte` e `fonte_id` nulos e `criado_em` = agora;
- aceita `ocorrida_em` escolhida pela pessoa ("liguei ontem às 15h"), mas só entre 90 dias atrás e 5 minutos à frente.

Mensagens de recusa em português, claras, por exemplo: "Escreva o que aconteceu antes de registrar".

### 2.4 Os gatilhos automáticos (depois do insert ou do update, gravando como dono)

1. **Etapa:** a cada troca de etapa (espelhe o histórico de etapas que o sistema já tenha), um evento com {de, para} e o motivo da perda quando for para Perdido.
   - **Armadilha de segurança:** se a tabela de etapas puder ser gravada direto pela tela, ignore as linhas que não vieram da troca de etapa de verdade (no meu caso, pela profundidade do gatilho). Senão a tela forja uma etapa, uma data e um autor.
2. **Dados do negócio:** um evento por campo que **mudou de verdade**:
   - compare com "é diferente de" tratando nulo;
   - texto vazio conta como nulo, porque a tela costuma mandar o objeto inteiro a cada salvar, e salvar sem mudar nada **não pode** gerar evento;
   - fora de propósito: a ordem do quadro, a data de atualização e a própria etapa (já vem pelo item 1);
   - o tipo do evento sai com o nome que a tela mostra, e com o texto livre quando o tipo é "Outro";
   - o nome do responsável só entra se ele for da mesma empresa.
3. **Agenda do negócio:**
   - nasceu: "pedido" se nasceu como pedido (por exemplo, pedido pela IA), senão "marcado";
   - mudou de status para confirmado, realizado (com o resultado da baixa no texto), não compareceu ou cancelado;
   - mudou o horário sem ser cancelamento: "remarcado", guardando o horário de antes;
   - o gatilho roda depois dos gatilhos que já existem na agenda.
4. **Anotações do cliente** ligadas ao negócio: entram com a data delas. Se a anotação for apagada no cadastro do cliente, o evento **não** some: ganha `apagada_em` e `apagada_por_nome`.
   - **Armadilha de segurança:** quem está logado assina pelo próprio login, nunca pelo usuario_id que veio na linha. O usuario_id da linha só vale sem login, que é o robô assinando por alguém.

### 2.5 Autor, cargo e origem

- **Cargo:** o cargo da equipe, se o sistema tiver; senão o rótulo do perfil (Dono, Gerente, Comercial, Cozinha, Logística, Financeiro…).
- **Admin da plataforma** de outra empresa: o cargo vira **"Suporte"** (no meu caso "Suporte Regra 3"). Assim o nome dele não some por causa das permissões e fica claro que não é alguém da equipe.
- **Origem:**
  - **equipe:** alguém logado fez direto;
  - **automatico:** o banco reagiu a algo que alguém logado fez; o autor é quem disparou. Exemplo: confirmar a degustação move o negócio sozinho de etapa;
  - **ia:** sem login e com a conta de serviço do robô de WhatsApp;
  - **sistema:** o resto (migração, rotina agendada).
- Use funções pequenas e fechadas (sem acesso público, com caminho de busca fixo): uma para o rótulo do perfil, uma para o autor de um usuário numa empresa, uma para o autor de quem está logado e uma para a origem.

### 2.6 O passado

A migração já traz o que existe:
- **O que entra:** toda a trilha de etapas, as anotações do cliente ligadas a negócio e os compromissos, pelos carimbos que já têm (criado, confirmado, baixa, cancelado).
- **Autoria:** criado_em = a data original e autor pelo usuário da linha. Sem autor, a origem vira sistema.
- **Sem duplicar:** use o índice único de fonte, para poder rodar de novo.
- **Mudança de valor e de dados:** não há como recuperar, então elas aparecem só a partir do dia em que o histórico for ligado. Diga isso na tela (ver 3.8).

### 2.7 Como publicar

Ensaie a migração inteira no banco numa transação que termina com erro de propósito, para tudo ser desfeito. Confira as contagens e os ataques do item 5. Só depois aplique de verdade. E me peça autorização antes de aplicar.

## 3. A tela

### 3.1 Onde fica

Uma aba "Histórico" (ícone de relógio com seta, como o `History` do lucide) no diálogo do negócio, depois da Agenda. Só aparece em negócio já salvo. A aba grava sozinha, fora do botão Salvar do diálogo: o que se digita nela não acende o Salvar.

A consulta traz os eventos do negócio (mais recente primeiro, limite de 500). Ela é atualizada quando alguém registra, quando o negócio é salvo, quando o cartão muda de etapa no quadro e quando algo muda na agenda.

### 3.2 O cartão de registro (no topo)

Um cartão com borda suave e fundo do cartão. Só aparece para quem pode editar.

- **Cabeçalho:** "Registrar no histórico" com um ícone "i" que abre a explicação (ver 3.8).
- **Segmentos** (radiogroup, setas do teclado trocam), cada um com ícone:
  - **Anotação** (nota): placeholder "O que aconteceu?";
  - **Contato** (telefone): placeholder "Como foi o contato?";
  - **Proposta enviada** (avião de papel): placeholder "O que foi enviado (opcional)". No celular o rótulo encurta para "Proposta".
- **Contato:** chips do canal, obrigatório (Ligação, WhatsApp, E-mail, Reunião, Visita).
- **Proposta:** chips do canal (WhatsApp, E-mail, Em mãos, Outro) e o campo de dinheiro "Valor da proposta", já preenchido com o valor do negócio e mudando junto com ele até alguém mexer. Valor vazio ou zero vai como nulo.
- **Caixa de texto:** começa com UMA linha e cresce conforme se digita, até uns 320px; depois disso rola por dentro.
  - **Armadilha:** meça a altura de novo quando a largura mudar, com um observador de tamanho. Se ela for medida enquanto está estreita (diálogo abrindo, tela girando), a caixa vazia nasce com 300px e empurra a linha do tempo para fora da tela.
- **Rodapé do cartão:**
  - à esquerda, "Agora · Outra data e hora", com o link discreto na cor de destaque;
  - "Outra data e hora" abre o campo de dia e o de hora, já com o agora do fuso do negócio, e a mesma folga do banco (até 90 dias para trás, até 5 minutos à frente), avisando em cor de atenção;
  - à direita, o botão **Registrar**, desabilitado enquanto falta algo. O title diz o que falta: "Escolha o canal", "Escreva o que aconteceu", "O texto passou de 4.000 caracteres" etc.
- **Ctrl+Enter** no texto registra.
- **Depois de registrar:** toast "Registrado no histórico". O tipo escolhido continua e o resto zera.
- **Rascunho:** fica guardado por negócio (sessionStorage ou localStorage) e não some se o diálogo fechar. Ao registrar, limpe o rascunho na hora, para ele não voltar.
- **Erros:** toast com o título em português ("Não foi possível registrar") e o motivo na descrição. Nunca a mensagem crua do banco no título.

### 3.3 Os filtros

Uma linha de chips com contagem: Tudo, Anotações e contatos (nota, contato e interação), Etapas, Valores e dados, Agenda, Propostas (e Documentos na fase 2).
- **Chip escolhido:** com a cor de destaque.
- **Contagem zero:** o chip some, menos "Tudo" e o que está escolhido.
- **No celular:** a linha rola de lado, sem barra.
- **O filtro age evento por evento antes de agrupar.**

### 3.4 A linha do tempo

- **Agrupada por dia**, no fuso do negócio. O cabeçalho do dia é pequeno, em negrito cinza, com uma linha fina até o fim: "Hoje", "Ontem", "Qua 23/09", e com o ano quando não for o ano corrente ("Qua 23/09/2025").
- **Cada item:**
  - à esquerda, um disco de 32px com o ícone do tipo no tom do tipo (fundo com 10% da cor e ícone na cor cheia);
  - uma linha vertical fina liga um disco ao próximo;
  - à direita, o **título** (o que aconteceu), um **detalhe** opcional em cinza, o **texto** registrado numa caixinha de fundo suave, os **arquivos** (fase 2) e a **autoria**.
- **Texto longo** (mais de ~360 caracteres ou 6 linhas): fecha em 6 linhas, com "Ver tudo" e "Ver menos".
- **Autoria:** "Patrícia Nogueira · Comercial · 14:32", com o nome em peso médio e o resto em cinza.
  - **IA:** "Assistente do WhatsApp · 14:32", com o selo **IA** (cor petróleo).
  - **Automático:** o nome e o cargo de quem disparou, mais o selo **Automático** (cinza).
  - **Sistema:** "Sistema · 14:32".
  - **Sem autor:** "Autor não registrado · 14:32".
  - **Registro atrasado:** quando a hora do acontecimento e a hora da gravação diferem mais de 1 hora, a hora ganha sublinhado pontilhado e o title "Registrado em 28/09/2026 às 10:15".
- **Cartão agrupado:** eventos seguidos, da mesma transação e da mesma pessoa, no mesmo dia, viram um cartão só. Exemplo: "Não compareceu" e, logo abaixo, "Etapa: Degustação → Qualificado".
  - O disco e a autoria são do principal.
  - As linhas de dentro levam só o ícone pequeno colorido, e o próprio selo (Automático ou IA) quando a origem delas for diferente da do cartão.
  - Ordem dentro do cartão: o que a pessoa fez antes do automático, depois pela importância do tipo (compromisso, proposta, contato, nota, interação, etapa, campo).
- **Ordem geral:** a mais recente primeiro. No empate de horário, desempate pela gravação, pela transação e pela importância do tipo.

### 3.5 Os títulos de cada tipo

- **Etapa:**
  - negócio novo: "Negócio criado em {Etapa}";
  - perdido: "Marcado como perdido", com "Motivo: …" no detalhe;
  - reaberto (saindo de Perdido): "Reaberto em {Etapa}";
  - o resto: "Etapa: {De} → {Para}", com a bolinha da cor de cada etapa. O "de" vai em cinza, para o olho ir ao que ficou.
- **Campo:**
  - "Valor: R$ 30.000,00 → R$ 32.000,00", com a diferença em cinza e com sinal ("+R$ 2.000,00" ou "−R$ 2.500,00"; não use verde de lucro);
  - de nulo: "Valor definido: R$ X"; para nulo: "Valor apagado", com "Era R$ X" no detalhe;
  - o mesmo padrão nos outros campos: "Data do evento: 10/03/2027 → 12/03/2027" (data pura, sem fuso), "Convidados: 120 → 150", "Responsável: Fulano → Ciclano" ("Negócio ficou sem responsável" quando tiram), "Título", "Tipo de evento", "Local";
  - observações: "Observações do negócio alteradas", com o texto novo no corpo.
- **Nota:** "Anotação".
- **Contato:** o nome do canal ("Ligação", "WhatsApp", "E-mail", "Reunião", "Visita").
- **Proposta:** "Proposta enviada por WhatsApp · R$ 18.600,00", "Proposta enviada por e-mail · …", "Proposta entregue em mãos · …" ou "Proposta enviada · …".
- **Compromisso** (o tipo em minúscula no meio da frase, a data falada no fuso do negócio):
  - "Marcou degustação individual para sáb 03/10 14h";
  - "Pedido de visita para …";
  - "Confirmou … de …";
  - "Remarcou …: {de} → {para}";
  - "Degustação individual feita" ("Follow up feito" para tipo masculino), com o resultado da baixa no corpo e o selo da leitura: quente, morno ou frio;
  - "Não compareceu: … de …";
  - "Cancelou … de …".
- **Interação:** o rótulo do tipo dela. Quando foi apagada no cliente, título em cinza e a linha "Apagada do cadastro do cliente por Fulano".

### 3.6 Ícones e cores (use a paleta do seu sistema, com estes papéis)

| papel | onde |
|---|---|
| destaque da marca (no meu caso, âmbar) | proposta (avião de papel); valor (cifrão); etapa que avançou (seta para frente); negócio criado |
| sucesso ou concluído | etapa Fechado; compromisso feito (check) |
| informação (no meu caso, petróleo) | contato e interação (telefone, balão do WhatsApp, e-mail, pessoas, pino); compromisso marcado, confirmado ou remarcado (calendário); selo IA; robô quando veio da IA |
| erro, atraso ou perda | etapa Perdido; não compareceu |
| neutro (cinza) | anotação (bloco de nota); outros dados (lápis); etapa que voltou (seta para trás); cancelado; selo Automático |
| atenção (no meu caso, terracota) | leitura "quente" e avisos de validação |

Nada de cores soltas fora da paleta. O verde de dinheiro fica só para dinheiro que entrou, e aqui nada entrou ainda.

### 3.7 Estados

- **Carregando:** um spinner discreto.
- **Erro:** "Não foi possível carregar o histórico deste negócio." com o botão "Tentar de novo".
- **Vazio:** ícone de relógio apagado e "Nada registrado ainda".
- **Filtro sem nada:** "Nada neste filtro".
- **Tabela ainda não existe no banco** (migração não aplicada): só "O histórico ainda não está ligado neste banco.", sem o cartão de registro.
- **Quem só pode ler:** vê a linha do tempo sem o cartão de registro. A explicação vai para perto dos filtros.

### 3.8 Texto de apoio

Todo texto explicativo fica num ícone "i" que abre no clique, nunca em parágrafo solto na tela. O "i" do registro diz:

"Tudo o que acontece neste negócio fica aqui, com data, hora e quem fez. O que é registrado não se edita nem se apaga."

E também: "Mudanças de valor e de dados aparecem a partir de {data em que foi ligado}: antes disso o sistema não guardava."

### 3.9 Celular e acessibilidade

- **Toque:** todo controle com área de toque de 44px no celular (chips, segmentos, botões). O chip pode ter 32px de desenho e o resto de área invisível.
- **Rótulos:** rótulo em tudo. "Registrar no histórico" no cartão, "O que registrar" nos segmentos, "Canal" no grupo do canal (obrigatório), "Filtrar o histórico" nos filtros, e a hora com `<time dateTime>`.
- **Nada estoura a largura:** textos longos quebram em qualquer ponto.
- **Tamanhos:** bom em 375px e num diálogo de desktop de ~720px.

## 4. Fase 2: documentos e anexos

- **Na tela:**
  - quarto segmento "Documento", com o tipo em chips obrigatórios (Contrato, Comprovante, Foto, Outro), o arquivo obrigatório e o texto opcional ("Do que é o documento (opcional)");
  - nos outros tipos, um botão discreto "Anexar arquivo" (clipe) no rodapé do cartão.
- **Limites:** até 5 arquivos por registro, até 10 MB cada, só PDF ou foto (JPG, PNG, WEBP, HEIC). Cada arquivo que fica de fora é avisado por toast em português: "Ficou de fora: contrato.docx".
- **Os escolhidos** aparecem como chips com nome, tamanho e X para tirar. Os arquivos não entram no rascunho, porque arquivo não se guarda como texto.
- **Registrar:**
  - sobe os arquivos um por um para um armazenamento privado da empresa (caminho `empresa/negocio/{negocio}/{uuid}.{ext}`), com o botão dizendo "Enviando 1 de 3…";
  - depois grava o evento com `dados.anexos = [{caminho, nome, tamanho, mime}]`;
  - se o registro falhar, apaga os arquivos que subiram (órfãos).
- **No banco:**
  - o gatilho da tela valida cada anexo: o caminho é deste negócio e desta empresa, o arquivo existe no armazenamento, o mesmo arquivo não está em outro evento, o mime e o tamanho estão dentro do limite e há no máximo 5;
  - o armazenamento proíbe apagar ou trocar um arquivo que está no histórico, mas deixa limpar o órfão;
  - índice GIN no `dados -> 'anexos'`.
- **Na linha do tempo:**
  - cada arquivo vira um chip clicável com ícone (documento para PDF, imagem para foto), nome cortado com title completo e tamanho;
  - clicar gera um link temporário (5 minutos) e abre numa aba nova;
  - o documento tem o título "{Tipo}: documento anexado" ("Contrato: documento anexado"), ou só "Documento anexado" no tipo Outro;
  - o filtro "Documentos" conta o documento e todo evento com anexo.

## 5. Critérios de aceite (testes)

- **Salvar e mover:** salvar o negócio sem mudar nada não gera evento, e texto vazio contra nulo também não. Mudar só a ordem no quadro não gera evento. Mudar o valor gera 1 evento com autor e cargo.
- **Automático:** confirmar a degustação num negócio que muda de etapa por isso gera o evento do compromisso e o da etapa com origem "automatico", no mesmo cartão.
- **Tentativas de forjar, todas recusadas:**
  - pela tela, mandando outro autor ou outra origem: sai com o autor de quem está logado;
  - pela tela, tipo etapa, campo ou compromisso;
  - editar, apagar ou truncar, inclusive pela conta de serviço;
  - ler ou gravar evento de outra empresa;
  - registro com mais de 90 dias para trás ou no futuro.
- **Pelas tabelas de origem:** gravar a etapa direto na tabela de etapas não vira evento. Anotação com o usuario_id de outra pessoa sai com o autor de quem está logado.
- **O passado:** rodar de novo não duplica.
- **Fuso:** um evento às 23:30 de Brasília (02:30 UTC do dia seguinte) fica no dia certo.
- **Na tela:**
  - cada tipo e subtipo com o título certo;
  - a autoria com cargo, IA, automático, sistema e sem autor;
  - o agrupamento por transação;
  - os filtros com contagem;
  - o registro manda o payload certo e trava o vazio;
  - sem permissão de editar, o cartão de registro não aparece.

## 6. Regras de escrita (todo texto da tela)

Sem travessão (use dois pontos, vírgula ou ponto). Maiúscula só na primeira palavra do texto. Acento sempre. Sem vírgula antes do "e". Tudo em português do Brasil. Nada de select nativo do navegador: use o dropdown do sistema.

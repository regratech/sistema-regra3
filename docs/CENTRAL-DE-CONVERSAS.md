# Central de conversas

O WhatsApp de cada buffet dentro do Regra+ (Comercial, Conversas). O buffet
conecta o próprio número lendo um QR code e as conversas aparecem ao vivo na
tela, inclusive o que a equipe responde pelo celular. Um buffet nunca vê o
outro.

Este é o **marco 1, o espelho**: só leitura. Responder pelo painel, robô, n8n e
IA vêm depois, mas o banco já nasce com os campos para eles. O desenho antigo
(agente-whatsapp, whatsapp-notificacoes, fluxos 01 e 02 do n8n, número único
`regra3`) foi apagado em 30/09/2026 por decisão do dono.

## Como funciona o espelho

```
 celular do buffet ── WhatsApp ── Evolution API 2.3.7 (VPS), instância r3-<id>
                                        │ webhook com x-r3-segredo
                                        ▼
                     Edge Function whatsapp-entrada
                       1. confere o segredo pelo hash da instância (401 se errado)
                       2. grava o evento cru em whatsapp_entrada e responde 200
                       3. processa em segundo plano (waitUntil):
                          conversa, mensagem, arquivo, status, conexão
                                        │
                                        ▼
            whatsapp_conversa / whatsapp_mensagem / whatsapp_numero
                                        │ Realtime, filtrado por empresa_id
                                        ▼
                          tela Comercial, Conversas
```

- **O buffet é decidido pela instância**, nunca pelo telefone de quem escreve.
  Cada instância tem um segredo próprio; o banco guarda só o sha256
  (`whatsapp_numero_segredo`, que a tela não lê). Cada "Conectar" na tela gera
  um segredo novo e refaz o webhook; o anterior continua valendo por 30
  minutos (a Evolution repete com o cabeçalho da hora em que emitiu o
  evento). Um "Conectar" por vez em cada número: o segundo, ao mesmo tempo,
  recebe "Outra pessoa está conectando" (409). Se a Evolution recusa o
  webhook, o segredo de antes volta; se a chamada cai no meio, os dois valem
  por uma semana, até o próximo "Conectar". A troca automática do QR a cada
  40 s (`conectar` com `renovar_qr`) só pede o QR de novo e não mexe no
  segredo. Segredo errado para uma instância que existe vai para o registro
  (`segredo_recusado`, no máximo um por minuto).
- **Fila**: o evento cru fica em `whatsapp_entrada` com chave única (a Evolution
  repete o mesmo evento até 10 vezes). Quem pega a linha fica com ela até o
  fim da execução (`proxima_em`): o webhook e o agendador nunca rodam a mesma
  linha juntos. Se o processamento falhar, a linha espera cada vez mais (2,5
  min, 5, 10, 20, 40, 60) até 8 tentativas. A sincronização grande
  (`MESSAGES_SET`, `CHATS_SET`) entra em pedaços de 50 itens, cada um numa
  linha. Nada do que a função faz duplica quando repetido. Fora da fila ficam
  o apikey que a Evolution manda no corpo, o QR code, o base64 dos arquivos,
  os outros campos binários (miniatura, chaves do arquivo) e o conteúdo das
  mensagens antigas (da sincronização fica só quem é o contato; ver
  "Histórico ao conectar").
- **Quem escreveu**: mensagem sem `fromMe` é do cliente. Mensagem do buffet cujo
  id está em `whatsapp_envio` foi do sistema (robô ou painel); fora do registro,
  foi a equipe pelo celular. No marco 1 o sistema não envia nada.
- **Reação, edição e apagada** mexem só em mensagem da conversa de quem mandou
  e, na edição e na apagada, só do lado de quem escreveu (o cliente não
  reescreve a mensagem da equipe). A edição guarda o texto de antes em
  `texto_original`. Quando o alvo ainda não chegou, o evento volta para a fila
  duas vezes antes de desistir.
- **Arquivos**: áudio, foto e PDF até 5 MB são baixados pela Evolution
  (`getBase64FromMediaMessage`) e guardados no bucket privado `whatsapp-midia`,
  em `<empresa>/<conversa>/<id da mensagem>.<ext>`. O arquivo que ficou
  pendente (a execução caiu no meio) é baixado na repetição do evento. Vídeo,
  figurinha, arquivo maior e outro formato ficam só no celular. Do histórico
  não vem arquivo nenhum: ele nem traz a mensagem.
- **Troca de número** (decisão do dono, 01/10/2026; a trava de número saiu): o
  buffet conecta e troca de número quantas vezes quiser, por qualquer número.
  Cada conversa é do número do buffet em que aconteceu
  (`whatsapp_conversa.telefone_do_buffet`), tirado do `sender` de cada evento
  (o número conectado quando o evento saiu da Evolution): as conversas de cada
  número ficam separadas, as do número anterior continuam guardadas e o evento
  velho do número anterior (repetido pela fila) cai nas conversas dele. O
  `CONNECTION_UPDATE` (e o status da tela e o vigia) com outro número só troca
  `whatsapp_numero.telefone` e registra `troca_de_numero` com os 4 últimos
  dígitos. Na tela, "Trocar de número" (ação `trocar_numero`) desconecta o
  número atual com o motivo "Troca de número" e segue o QR de sempre; o
  filtro de número usa a RPC `whatsapp_numeros_do_buffet()` (a falha de uma
  busca de novo em segundo plano mantém o filtro que já veio). O status
  `numero_diferente` ficou só no check do banco. **Checklist a cada número**
  (decisão do dono, 01/10/2026): a `trocar_numero` zera `checklist_aceito_em`
  e `checklist_aceito_por` e a tela pede o checklist antes do QR; a troca sem
  o botão também zera sem derrubar a conexão e quem administra vê
  "Conectado · checklist pendente" e confirma pela `aceitar_checklist` com o
  número conectado. A troca é a do botão quando o último registro de troca é
  o `trocar_numero`; a janela fecha com a `troca_de_numero` (o celular novo
  conectou) ou com a `troca_desfeita`, gravada quando o mesmo número conecta
  com a janela aberta (a pessoa clicou em "Trocar de número", confirmou o
  checklist e leu o QR com o mesmo celular). Sem ela, o outro número
  conectado sem o botão semanas depois herdava o checklist. As duas funções
  gravam a `troca_desfeita`; uma linha a mais não muda nada. A entrada, no
  `CONNECTION_UPDATE` que chegou depois do `trocar_numero`; a instância, no
  status e no vigia, só com o `connectionStatus` open no `fetchInstances` (na
  2.3.7 o `connectionState` vira open antes de o `ownerJid` novo ir para o
  banco da Evolution, e nesse intervalo o número ainda é o anterior). A troca
  com o checklist que já estava pendente vai para o registro com
  `checklist_ja_pendente`.
- **Foto do contato**: depois de gravar a mensagem nova do cliente (fora do
  histórico), se a conversa não tem foto válida e ninguém buscou nas últimas
  24 horas, a entrada pede `POST /chat/fetchProfilePictureUrl/<instância>`
  `{ number: "<telefone>@s.whatsapp.net" }` e grava `foto_url`,
  `foto_expira_em` (o parâmetro `oe` da URL, hexadecimal em segundos, ou 7
  dias) e `foto_buscada_em`. Sem foto (privacidade): `foto_url` nula e a busca
  gravada. Roda depois da marca de processado e nunca derruba a mensagem. A
  tela pede as que faltam pela ação `fotos` da `whatsapp-instancia` (até 30,
  uma de cada vez com 250 ms de intervalo). A foto que não carrega no
  navegador (a URL morreu antes do `oe`: o contato trocou a foto) volta com
  `nao_abriu: true`, e aí a busca vale mesmo com a foto no prazo, no máximo
  uma vez por hora por conversa; as que falham juntas vão num pedido só (as
  de um segundo, até 30, um lote de cada vez). Com a conexão caída a
  Evolution responde "sem foto" para todas, então nada é buscado com o número
  "Reconectando" (nem a tela pede) e a ação `fotos` confere o
  `connectionState` antes da primeira busca: fechada, todas ficam puladas,
  sem gravar. A regra mora em `_shared/foto-do-contato.ts`.
- **Edição cifrada**: desde 2026 o WhatsApp manda a edição como
  `secretEncryptedMessage` (`secretEncType` 2) dentro do `MESSAGES_UPSERT`. O
  texto novo sai com o `messageSecret` da mensagem ORIGINAL, que a entrada
  guarda em `whatsapp_mensagem_segredo` (só o servidor lê; a limpeza apaga o
  de mais de 30 dias). O algoritmo (o do whatsmeow, `msgsecret.go`):
  `HKDF-SHA256(segredo, salt vazio, info = id || jid do autor || jid de quem
  editou || "Message Edit")` e `AES-256-GCM(encIv, sem AAD)`; o resultado é um
  `Message` com `protocolMessage { type: 14, editedMessage }`, lido por um
  leitor mínimo de protobuf (`_shared/segredo-da-mensagem.ts`). A conversa em
  modo lid só abre com o `@lid` do cliente, que a Evolution 2.3.7 tira da
  mensagem: a conversa aprende o lid pelo tique da mensagem do buffet e pelo
  aviso de leitura da mensagem do cliente (os dois `MESSAGES_UPDATE`, o
  `remoteJid`; a leitura chega quando a equipe abre a conversa no celular,
  antes de responder) e pela apagada (`MESSAGES_DELETE`, `remoteJid` com o
  `remoteJidAlt`). Sem o lid na conversa, vale como candidato o da conversa do
  mesmo cliente com outro número do buffet (o lid é da pessoa). Sem o segredo,
  sem o lid ou sem o cifrado, a mensagem fica
  com `editada_sem_texto` (o texto de antes e "Editada no celular") e o
  registro `edicao_sem_texto` com o motivo, sem conteúdo. A edição nunca vira
  bolha.
- **Ruído do protocolo**: a Evolution manda `MESSAGES_EDITED` para qualquer
  `protocolMessage`, inclusive o interno do WhatsApp
  (`APP_STATE_SYNC_KEY_SHARE` traz em `keyData` as chaves do aparelho,
  `HISTORY_SYNC_NOTIFICATION`, `INITIAL_SECURITY_NOTIFICATION_SETTING_SYNC`,
  `PEER_DATA_OPERATION_REQUEST_RESPONSE_MESSAGE`). A entrada responde 200 sem
  gravar nada (`semRuido`); a migração 20261001150000 apagou os que já tinham
  entrado. Da fila só saem os binários que não servem: o `messageSecret` da
  mensagem nova e o `encPayload` e o `encIv` da edição ficam em base64
  (`podarBinarios`). O filtro do ruído roda no corpo inteiro e dentro dos 2 s
  de CPU da função: não entra nos binários que a poda tira (miniaturas byte a
  byte custavam 1,1 s numa sincronização com 500 fotos).
- **Histórico ao conectar** (decisão do dono, 05/10/2026): ao conectar (QR,
  troca de número, reconexão que sincroniza) o Regra+ não traz as mensagens
  antigas do celular. O `MESSAGES_SET` e o `CHATS_SET` só anotam quem já era
  contato do buffet. A conversa nasce vazia, com `existia_antes = true`, o
  telefone, o lid e o nome quando vierem; sem mensagem ela fica fora da lista
  da tela (que esconde conversa sem `ultima_mensagem_em`). A conversa que já
  existe ganha a marca e o lid e o telefone que faltavam; o nome que faltava
  vem só do `MESSAGES_SET` (o `pushName` do cliente), porque o nome do
  `CHATS_SET` só batiza a conversa que nasce. É com `existia_antes` que o
  robô vai deixar de responder sozinho o cliente que já conversava com o
  buffet (com o limite abaixo). Do histórico não sai mensagem, arquivo,
  segredo da edição nem busca de foto.
  - **Só o que veio antes da conexão**: o item do `MESSAGES_SET` com
    `messageTimestamp` depois da última mudança de status do número (o
    `status_em`: o open, ou o QR logo antes dele) não marca. A sincronização
    leva minutos (em 05/10/2026, de 14:04 a 14:09) e o cliente novo que
    escreve nesse meio tempo podia cair num pedaço posterior e virar
    `existia_antes`. A mensagem dele entra pelo `MESSAGES_UPSERT`. Sem a hora
    (no item ou no número) marca como antes; o `CHATS_SET` não traz hora.
  - **Na fila** fica só o mínimo: cada item do `MESSAGES_SET` vira `key`
    (`id`, `remoteJid`, `remoteJidAlt`, `fromMe`), `pushName` (nulo quando
    é só número e na mensagem do buffet, que traz o nome do próprio buffet)
    e `messageTimestamp`, sem o `message`; cada conversa do `CHATS_SET` vira
    o jid e o nome. O que não é contato (grupo, canal,
    status) nem entra; a sincronização só com isso recebe 200 sem gravar. A
    redução mora em `historicoReduzido` (`_shared/whatsapp-mensagem.ts`) e a
    entrada lê a fila com a mesma função: a linha que entrou inteira antes
    da decisão também só anota o contato.
  - **A mensagem nova continua entrando**, inclusive a que chega atrasada
    depois de uma queda: ela vem como `MESSAGES_UPSERT`, que não é histórico,
    vira bolha e acende o ponto de não lida.
  - **Contato só pelo lid**: a sincronização manda o contato só pelo `@lid` e
    a mensagem ao vivo chega já trocada para o telefone. Do histórico, o
    contato só com lid não cria conversa (seria uma segunda conversa da mesma
    pessoa, com 15 dígitos que não são telefone): só marca a que já existe com
    aquele lid. O resto é contado no registro (`historico_so_lid`, um por
    pedaço da fila). O lid procurado sem achar não é procurado de novo no
    mesmo pedaço (a sincronização vem conversa por conversa e o mesmo lid se
    repete): em 05/10/2026 eram 2.844 consultas, quase todas repetidas.
  - **Limite (alto, bloqueia o robô)**: o contato que o histórico manda só
    pelo lid, que é a maioria, fica sem a marca. Na conexão real de 05/10/2026
    (14:03 a 14:09, ainda com a função antiga, que tem a mesma regra) foram
    135 conversas marcadas pelo `CHATS_SET`, 883 contatos do
    `CHATS_SET` só pelo lid e os 2.844 itens do `MESSAGES_SET` todos só pelo
    lid (no teste de 01/10/2026 tinham sido 103 e 23). Outros furos:
    - marcar quando a conversa aprender o lid (tique, aviso de leitura,
      apagada) chega tarde: isso só acontece depois da primeira mensagem, que
      vem só com o telefone (a conversa de 05/10/2026 com mensagem está sem
      lid). Na hora em que o robô decidiria responder, a marca ainda não
      existe;
    - a conversa é por número do buffet: o cliente antigo que escreve para o
      número novo nasce com `existia_antes = false`;
    - a Evolution 2.3.7 pula no `CHATS_SET` a conversa que já está na
      tabela de conversas dela e no `MESSAGES_SET` a mensagem cujo id já está
      lá (conferido no código dela; a tabela é por instância e a troca de
      número usa a mesma instância). Na troca de número, o cliente que já
      conversava com o número anterior não chega no histórico do novo.

    Até isso ser resolvido (ver "O que vem depois"), `existia_antes = false`
    não garante que o cliente é novo. Não bloqueia a publicação: nada lê a
    marca hoje.
- **Não lida**: o ponto compara a chegada da última mensagem do cliente ao
  Regra+ com a leitura da pessoa (as duas no relógio do banco). O histórico
  não traz mensagem, então não acende o ponto (`do_historico` fica falso em
  toda mensagem nova; a coluna continua no banco).
- **Vigia**: a cada 10 minutos a `whatsapp-instancia` confere cada número na
  Evolution; se caiu estando conectado, pede uma reconexão e registra. O
  número pareado que está religando sozinho (a Evolution manda `connecting`)
  continua conectado com o motivo "Reconectando", sem pedir QR.
- O que as funções fazem fica em `whatsapp_registro` (erros e ações com autor).

As peças que leem o formato da Evolution moram em
`supabase/functions/_shared/whatsapp-mensagem.ts` (código puro, testado em
`src/test/whatsapp-mensagem.test.ts`); o decifrar da edição em
`_shared/segredo-da-mensagem.ts` (`src/test/segredo-da-mensagem.test.ts`, com o
vetor sintético da pesquisa e ida e volta). As duas funções rodam no vitest com
um banco em memória (`src/test/whatsapp-funcao-falsa.ts`,
`whatsapp-entrada.test.ts` e `whatsapp-instancia.test.ts`).

O algoritmo da edição foi conferido na pesquisa de 01/10/2026 contra um vetor
público de uma edição real (o teste do omni,
`automagik-dev/omni@63b31af`, `msg-secret.test.ts`): abre com o `@lid` dos dois
lados, salt vazio e sem AAD; pelo telefone não abre. O vetor não está no
repositório porque traz o telefone e o lid reais de quem editou.

## Segredos

Supabase, Edge Functions, Secrets:

| Nome | Valor | Quem usa |
|---|---|---|
| `EVOLUTION_API_URL` | endereço da Evolution na VPS, sem barra no fim | as duas funções |
| `EVOLUTION_API_KEY` | a chave global da Evolution (só no servidor, nunca no n8n nem na tela) | as duas funções |
| `WHATSAPP_FILA_SECRET` | texto aleatório longo (`openssl rand -hex 32`); o mesmo vai no Vault para o agendador | as duas funções |

`SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` a plataforma põe
sozinha. Os segredos antigos (`AGENTE_WHATSAPP_SECRET`, `EVOLUTION_INSTANCE`,
`N8N_WEBHOOK_URL`, `AGENTE_LIMITE_DIA`) podem ser apagados; a `OPENAI_API_KEY`
fica, porque o assistente de suporte usa.

## Ordem de publicação

### Rodada 3 (checklist a cada número e o histórico só anota quem já era contato)

O que está no ar (conferido em 05/10/2026): `whatsapp-entrada` e
`whatsapp-instancia` publicadas em 01/10/2026 às 16:54 de Brasília (versões
7 e 22 na lista do Supabase), antes do checklist a cada número: nenhuma das
duas tem a troca sem o botão zerando o checklist. A tela do commit `e0712dc`
(com "Conectado · checklist pendente") já está no ar.

1. **As duas funções juntas**, `whatsapp-entrada` e `whatsapp-instancia` (o
   `_shared/whatsapp-mensagem.ts` e o `_shared/evolution.ts` vão junto com
   as duas). Com só uma delas nova, a regra do checklist depende de quem
   acha a troca primeiro: a função antiga não zera o checklist na troca sem
   o botão nem grava a `troca_desfeita`.
2. **Tela**, junto com as funções ou antes (não depende delas): o
   `DialogoDoNumero.tsx` sem commit (aceitar o checklist já chama o
   conectar) e o aviso da Evolution API, que saiu da tela do buffet e foi
   para o "i" de Conversas em Grupos de acesso (`permissoes.ts` e
   `GrupoAcessoDialog.tsx`).
3. Sem migração e sem mexer no agendador.

O banco em 05/10/2026, antes de publicar (só contagens): 135 conversas, 134
vazias com `existia_antes` e uma com mensagem; 1 mensagem, nenhuma com
`do_historico`. Não há mensagem antiga para limpar. As linhas de
`MESSAGES_SET` e `CHATS_SET` da sincronização de 05/10/2026 já foram apagadas
da fila (faltam os ids 137 a 351 e 353 a 530), então a fila também não
guarda conteúdo antigo.

### Rodada 2 (troca de número, foto, edição cifrada, ruído)

O marco 1 está no ar desde 01/10/2026 (migração aplicada como `20260930212555`,
`whatsapp-entrada` v2 e `whatsapp-instancia` v17; na lista de funções do
Supabase aparecem como versão 6 e 21, as duas publicadas em 01/10/2026 às 11:21
de Brasília). Para a rodada 2, nesta ordem:

1. **Migração** `supabase/migrations/20261001150000_central_conversas_troca_e_foto.sql`
   (número do buffet na conversa e as uniques por ele, foto, editada sem texto,
   o segredo das mensagens, `numero_diferente` vira desconectado, a RPC
   `whatsapp_numeros_do_buffet`, a fila sem o ruído). As funções antigas
   continuam funcionando com ela (a conversa que nasce sem o número do
   buffet fica com o número gravado, por gatilho).
2. **Funções** `whatsapp-entrada` e `whatsapp-instancia` (as duas juntas: a
   antiga desfaria a conexão do número novo; as novas aceitam a troca).
3. **Agendador**: rodar de novo só o bloco D de `supabase/agendador/whatsapp.sql`
   (a limpeza passa a apagar o segredo de mais de 30 dias).
4. **Tela** (filtro de número, foto, "Editada no celular", trocar de número).
5. **Teste com o chip real** (a lista da rodada 2, abaixo).

Para desfazer: `ROLLBACK-20261001150000_central_conversas_troca_e_foto.sql`,
depois de voltar as funções (ele para se o mesmo cliente já tem conversa em
dois números do buffet).

### Marco 1

1. **Migração** `supabase/migrations/20260930200000_central_conversas_espelho.sql`
   (apaga as tabelas antigas, cria as novas, o bucket e a publicação do
   Realtime).
2. **Segredos** da tabela acima.
3. **Funções**: `whatsapp-entrada` e `whatsapp-instancia`, as duas com
   `verify_jwt = false` (já anotado em `supabase/config.toml`). Apagar as
   funções `agente-whatsapp` e `whatsapp-notificacoes` publicadas (v15) e os
   fluxos 01 e 02 do n8n.
4. **Agendador**: rodar `supabase/agendador/whatsapp.sql` no SQL Editor (fila a
   cada minuto, vigia a cada 10 minutos, limpeza diária).
5. **Evolution API** na VPS:
   - versão fixa `v2.3.7` (a `latest` do Docker não bate com versão nenhuma e a
     2.4 exige ativação de licença);
   - `TELEMETRY_ENABLED=false` (senão manda o caminho de cada chamada, com o
     nome da instância, para fora);
   - `AUTHENTICATION_EXPOSE_IN_FETCH_INSTANCES=false`;
   - `DEL_INSTANCE=false`, `S3_ENABLED=false`, `CHATWOOT_ENABLED=false`;
   - `DATABASE_SAVE_DATA_NEW_MESSAGE=true` (o download do arquivo acha a
     mensagem pelo id no banco da Evolution; confira no `.env`).
   A função configura sozinha cada instância: `alwaysOnline` desligado (o
   celular continua recebendo notificação), `readMessages` desligado, grupos
   ignorados e sem o histórico completo.
6. **Tela** e a funcionalidade `conversas` ligada no grupo de acesso de quem
   vai usar. A tela mostra o aviso de que usa a Evolution API (condição da
   licença dela).
7. **Teste com o chip real**, antes de liberar para um buffet (a lista abaixo).

## Teste com o chip real

O código supõe o formato da Evolution 2.3.7 lido no código dela. Com um número
de teste, conferir em `whatsapp_entrada.corpo`:

- texto, texto com citação (`contextInfo.stanzaId` no topo do item), foto com
  legenda, áudio de voz, PDF, reação, apagar para todos, editar, mensagem
  temporária e de visualização única;
- mensagem que a equipe manda pelo celular: chega como `MESSAGES_UPSERT` com
  `fromMe: true` e vira "pelo celular";
- contato que chega por `@lid`: se vem `remoteJidAlt` com o telefone, e se a
  sincronização (`MESSAGES_SET`, `CHATS_SET`) vem só pelo lid;
- `MESSAGES_UPDATE` com `keyId` e `status` (os tiques), `MESSAGES_EDITED` e
  `MESSAGES_DELETE` no formato suposto. Na edição do cliente, se a key do
  protocolMessage vem com `remoteJid` no número do buffet e `fromMe: true`
  (vista por quem editou) ou já trocada para o lado do buffet;
- `sender` em todo corpo (o número do buffet de cada conversa vem dele);
- `CONNECTION_UPDATE` com `wuid` ao abrir (a troca de número usa), o
  `statusReason` ao cair e o `connecting` da queda que religa sozinha (o
  número continua conectado com "Reconectando");
- os campos binários (`jpegThumbnail`, `mediaKey`) no formato de objeto com
  uma chave por byte (saem da fila) e a leitura da mensagem sem eles;
- o fuso do `date_time` da VPS (a função usa a hora de chegada, não ele);
- o `hash` devolvido pelo `/instance/create` (vira o token da instância) e se
  o `/settings/set` aceita o corpo plano;
- o tempo de processar a sincronização ao conectar (`CHATS_SET` e
  `MESSAGES_SET`) num celular com muitas conversas.

### Rodada 2 (o que só o chip confirma)

- **Edição do cliente com o texto novo**: o cliente manda uma mensagem e a
  equipe só abre a conversa no celular (o aviso de leitura ensina o `@lid`);
  depois o cliente edita. Repetir com a equipe respondendo antes (o tique
  ensina).
  Conferir `whatsapp_conversa.lid` preenchido, `whatsapp_mensagem_segredo` com
  a linha da original e a mensagem com o texto novo e `texto_original`. Se
  ficar `editada_sem_texto`, o motivo está em `whatsapp_registro`
  (`edicao_sem_texto`): `sem_segredo` (a mensagem do cliente não trouxe o
  `messageSecret`; contar quantas trazem), `chave` (o lid não abriu) ou
  `sem_dados`.
- **Edição da equipe pelo celular**: espera-se `editada_sem_texto` com
  `sem_segredo` (na 2.3.7 a mensagem do celular do buffet chega sem o
  `messageContextInfo`).
- **Foto**: a foto de quem tem foto pública aparece na lista; a de quem esconde
  fica com as iniciais e `foto_buscada_em` preenchido; a de quem trocou a foto
  (a URL guardada para de abrir antes do `oe`) dá erro no `<img>` e a tela pede
  outra com `nao_abriu` (uma busca por hora); a URL vencida (depois do `oe`) a
  tela nem mostra e pede outra na próxima vez que a conversa aparecer na lista.
  Conferir também se a URL vencida dá 403 (suposição da pesquisa) e se, com
  o celular do buffet sem internet por uns minutos, a lista aberta não deixa
  as fotos em iniciais (a ação `fotos` deve responder tudo pulado).
- **Troca de número**: "Trocar de número", confirmar o checklist do número
  novo, ler o QR com outro celular, ver
  `whatsapp_numero.telefone` trocado, o registro `troca_de_numero` com os 4
  últimos dígitos, as conversas novas com o `telefone_do_buffet` novo e as
  antigas no filtro. Voltar ao número anterior e ver as conversas dele de
  volta. Fazer uma vez pelo código de pareamento (a instrução fala do celular
  do número novo).
- **Ruído**: depois de conectar, `whatsapp_entrada` não ganha mais
  `MESSAGES_EDITED` de protocolo interno nem linha com `keyData`.

### Rodada 3 (o histórico ao conectar e a troca desistida)

- **Conectar pelo QR** um celular com conversas: as linhas de `MESSAGES_SET`
  e `CHATS_SET` em `whatsapp_entrada` só com `key`, `pushName`,
  `messageTimestamp` (ou jid e nome), sem `message`; `whatsapp_mensagem` sem
  nada novo; `whatsapp_conversa` com `existia_antes = true` para os contatos
  que vieram com telefone; a lista da tela vazia até chegar mensagem nova.
  Contar quantos vieram só pelo lid (`historico_so_lid`).
- **Mensagem durante a queda**: tirar a internet do celular do buffet não
  testa nada (o aparelho conectado funciona sem o celular e a Evolution
  continua recebendo). A queda que importa é a da Evolution ou da VPS:
  parar a instância ou o container, mandar mensagens de outro número,
  religar e conferir que elas chegam como `MESSAGES_UPSERT` (entram, viram
  bolha e acendem o ponto). Fazer duas vezes: parada de alguns minutos e de
  algumas horas. Se alguma chegar dentro de um `MESSAGES_SET`, ela fica de
  fora (antes da decisão de 05/10/2026 entrava marcada como histórico):
  avisar antes de liberar.
- **Reconexão sem QR** (o vigia religando): ver se a Evolution manda outro
  `MESSAGES_SET`; se mandar, ele só marca, sem bolha.
- **Troca desistida**: "Trocar de número", confirmar o checklist e ler o QR
  com o mesmo celular. Conferir no registro a `troca_desfeita` e o checklist
  aceito. Depois desconectar, conectar e ler o QR com outro celular: o
  checklist tem de zerar ("Conectado · checklist pendente"). Conferir que o
  `fetchInstances` traz o `connectionStatus` (sem ele, quem fecha a janela é
  só a entrada) e, na troca pelo botão com o celular novo, que o checklist
  confirmado fica.
- **Cópia do histórico na VPS**: a Evolution 2.3.7 grava as conversas e as
  mensagens do histórico no banco dela quando o `SAVE_DATA.HISTORIC` está
  ligado (no `.env`, `DATABASE_SAVE_DATA_HISTORIC`). Se a intenção é não
  guardar as mensagens antigas em lugar nenhum, desligar lá; o download do
  arquivo da mensagem nova depende só do `DATABASE_SAVE_DATA_NEW_MESSAGE`.

## Onde olhar quando algo falha

- `whatsapp_entrada` com `erro` preenchido e `tentativas` subindo: o evento que
  não entrou e por quê.
- `whatsapp_registro`: troca de número (`trocar_numero` pela tela,
  `troca_de_numero` quando o outro número conecta, `troca_desfeita` quando o
  mesmo número conecta depois do botão), conversa duplicada, vigia,
  erros das ações da tela, `segredo_recusado` (o webhook chegou com o segredo
  errado: conectar de novo resolve), `historico_so_lid` e `edicao_sem_texto`
  (com o motivo).
- Logs das funções no Supabase (só a mensagem do erro, nunca o corpo: tem
  telefone e texto de cliente).

## O que vem depois

- Responder pelo painel (grava em `whatsapp_envio` antes de enviar, para a
  mensagem voltar como "equipe pelo painel").
- Robô com n8n e IA (`robo_ligado`, estados da conversa), com espera e
  reconferência do eco antes de marcar "pelo celular".
- Juntar a conversa duplicada (o mesmo contato por telefone e por lid).
- Antes do robô (ele usa `existia_antes`), resolver o limite do histórico
  só pelo lid:
  - o par lid e telefone: o Baileys traz o `lidJid` e o `pnJid` de cada
    conversa do histórico, mas a Evolution 2.3.7 repassa só o id e o nome
    (no `CHATS_SET` e no `CONTACTS_UPSERT`; conferido no código dela). O
    `whatsappNumbers` devolve o lid só do cache dela, que as mensagens ao
    vivo preenchem: conferir com o chip se a primeira mensagem já deixa o lid
    ali, ou usar uma versão da Evolution que repasse o par;
  - ou guardar os lids do histórico por número do buffet (tabela nova,
    migração) e, na primeira mensagem de um telefone novo, perguntar o lid
    dele à Evolution e conferir na lista. Marcar só quando a conversa
    aprende o lid (tique, aviso de leitura, apagada) chega tarde: é depois
    da primeira mensagem;
  - o robô olhar também a conversa do mesmo telefone em outro número do
    buffet e o `cliente_id` (cliente já cadastrado), não só a marca.
- Reconciliação periódica com o `findMessages` da Evolution (webhook se perde).
- Nova tentativa do arquivo que `falhou` (o `pendente` já é baixado na
  repetição do evento).
- E-mail ao dono quando o número cai.
- Decifrar a edição feita no celular do buffet: depende de a Evolution passar
  o `messageSecret` da mensagem que sai do celular (o PR 2743 do Baileys
  corrige; a 2.3.7 descarta).
- Assinar `CONTACTS_UPDATE` (a Evolution já busca a foto a cada mensagem) em
  vez de pedir a foto, se o volume de webhooks valer a troca.

# Prompt: central de conversas do WhatsApp (estilo Chatwoot) para outro sistema

Copie tudo abaixo da linha e cole na outra sessão. Antes, troque os campos entre colchetes.

---

Quero construir no **[NOME DO SISTEMA]** (repositório em **[PASTA DO REPOSITÓRIO]**) uma central de conversas do WhatsApp parecida com o Chatwoot, dentro do próprio sistema: cada cliente do sistema (cada **[EMPRESA / CONTA / TENANT]**) conecta o próprio WhatsApp lendo um QR na tela, vê as conversas chegando em tempo real, a equipe dele vê e responde conforme a permissão de cada pessoa, e mais para frente um robô de IA atende e a equipe pode interromper a qualquer momento.

Esse mesmo desenho já foi construído, testado com chip real e publicado em outro sistema meu, o Regra+. O código dele está nesta máquina em `C:\dev\sistema-regra3` e você pode (e deve) ler como modelo, sem mexer nele:
- banco: `supabase/migrations/20260930200000_central_conversas_espelho.sql` e `20261001150000_central_conversas_troca_e_foto.sql`;
- agendador: `supabase/agendador/whatsapp.sql`;
- funções: `supabase/functions/whatsapp-entrada`, `whatsapp-instancia` e `_shared/` (`evolution.ts`, `segredo.ts`, `whatsapp-mensagem.ts`, `segredo-da-mensagem.ts`, `foto-do-contato.ts`);
- tela: `src/pages/comercial/ConversasPage.tsx`, `src/components/conversas/`, `src/lib/conversas.ts`, `src/hooks/use-conversas-ao-vivo.ts`, `src/hooks/use-fotos-das-conversas.ts`;
- testes: `src/test/whatsapp-*.test.ts`, `src/test/conversas-*.test.tsx`, `src/test/segredo-da-mensagem.test.ts`;
- guia: `docs/CENTRAL-DE-CONVERSAS.md` e o plano completo com datas em `gestao/PLANO-CENTRAL-CONVERSAS.md`.

Não copie às cegas: o [NOME DO SISTEMA] tem outra estrutura. Primeiro entenda como ele separa os clientes, como faz login e permissões, qual é o banco e onde roda o código do servidor, e adapte o desenho. Se a stack for a mesma (React + Supabase com RLS + Edge Functions), dá para seguir quase igual.

## Como trabalhar comigo
- Antes de escrever código, me mostre um resumo curto do que entendeu do sistema e do plano de adaptação.
- Nada vai para o ar sem eu aprovar: migração, publicação de função, segredo e agendador, cada um com o meu "pode".
- Antes de aplicar uma migração, ensaie numa transação desfeita (begin, migração, consultas de conferência, rollback).
- Não faça commit sem eu pedir.
- Responda em português, de forma simples.
- **[SE FOR O MESMO DONO: texto de tela sem travessão, maiúscula só na primeira palavra, acento sempre, sem vírgula antes do "e"; explicação vira ícone de informação.]**

## Decisões já tomadas (ponto de partida)
1. **Conexão:** Evolution API **2.3.7** (Baileys) numa VPS própria, com **[ENDEREÇO DA EVOLUTION]**. Não usar a imagem `latest` (não bate com versão nenhuma) nem a 2.4 (exige ativar licença). A chave global (`AUTHENTICATION_API_KEY`) vai só nos segredos do servidor. Não confundir com o token de uma instância, que aparece no cartão do painel da Evolution.
2. **Número:** um número por cliente, exclusivo e profissional (nunca o pessoal). Quem conecta é quem administra; a equipe não conecta o próprio celular, todos veem a mesma caixa. O cliente pode trocar de número quantas vezes quiser: as conversas ficam separadas por número e as do número anterior continuam guardadas num filtro.
3. **Checklist de conexão**, confirmado de novo a cada número novo: número exclusivo e profissional; saudação, mensagem de ausência e IA da Meta desligadas no WhatsApp Business (senão elas parecem "a equipe respondendo" e desligam o robô); aviso de que toda conversa do número aparece para a equipe; aceite do risco de bloqueio (conexão não oficial).
4. **Chatwoot hospedado foi descartado:** login separado, papéis pagos e dados fora do controle de acesso do sistema.
5. **n8n** só entra na fase do robô, como cérebro do texto. Ele nunca toca no banco nem recebe a chave da Evolution. O webhook da Evolution aponta para uma função NOSSA, nunca para o n8n, porque o corpo do webhook leva o token da instância.

## Arquitetura do espelho (primeira entrega)
**Caminho de uma mensagem:** cliente escreve → Evolution manda o webhook → função de entrada confere o segredo da instância, grava o aviso cru numa fila e responde 200 na hora → processa logo em seguida (descobre o cliente do sistema PELA INSTÂNCIA, nunca pelo telefone de quem escreve) → grava conversa e mensagem → o tempo real avisa a tela.

**Banco (adaptar nomes):**
- `numero` (um por cliente): empresa, instance_name (`r3-<uuid>`), telefone conectado, status (`nao_conectado`, `aguardando_qr`, `conectado`, `desconectado`, `recusado`), motivo, checklist aceito em/por, robô ligado.
- `numero_segredo` (só servidor, sem permissão nenhuma para usuário logado): token da instância, hash do segredo do webhook, hash anterior com validade de 30 min (para a troca não perder evento).
- `conversa` (uma por contato por número do cliente): jid, telefone, lid, telefone_do_numero (o número do cliente em que a conversa aconteceu), nome, cliente/negócio ligados, estado (`robo`, `aguardando_equipe`, `equipe`), versão, quem assumiu, última mensagem e prévia, horas da última do cliente e da equipe, `existia_antes`, `ignorada`, foto (url, validade, buscada em).
- `mensagem`: wa_id, de_mim, autor (`cliente`, `robo`, `equipe_painel`, `equipe_celular`, `automacao`, `sistema`), tipo, texto, texto_original, mídia, reações, editada/apagada, `editada_sem_texto`, status de entrega, horário do WhatsApp e de chegada. Única por (número, wa_id, de_mim).
- `mensagem_segredo` (só servidor): o messageSecret de cada mensagem nova, para decifrar edição; apagar com 30 dias.
- `envio` (registro de tudo que o sistema manda, com chave de idempotência): é por ele que se separa o eco do sistema da equipe respondendo pelo celular.
- `leitura` (até onde cada pessoa leu), `entrada` (fila crua), `registro` (erros e ações com autor; telefone sempre mascarado).

**Segurança (o que mais dá problema):**
- Usuário logado só LÊ; toda escrita passa por função do servidor ou RPC. Política de leitura por cliente e pelo nível da pessoa (`nao_ve`, `ve`, `responde`, `administra`, definido pelo dono na tela da equipe; o dono sempre administra).
- O admin da plataforma NÃO lê conversa (LGPD: a empresa é operadora, com contrato e registro de acesso).
- Se as funções usadas na política de leitura não tiverem permissão de execução para o usuário logado, o tempo real do sistema INTEIRO para. Conferir isso no fim da migração.
- Segredo por instância no cabeçalho do webhook, guardado só o hash, comparado em tempo constante. A função de entrada só devolve 4xx quando o segredo está errado: a Evolution não tenta de novo depois de 4xx.
- Arquivos em pasta privada por cliente, lidos por URL assinada curta.
- Liberar a tela por uma chave de funcionalidade própria (ex.: `conversas`), não junto com o CRM.

**Recebimento (armadilhas reais encontradas no teste):**
- A Evolution repete o webhook até 10 vezes e desiste em uns 25 min: fila crua + processamento na hora + agendador a cada minuto que só chama a função quando há pendente.
- Ignorar grupos, listas de transmissão, status, canais e chamadas.
- O evento `MESSAGES_EDITED` também traz mensagens internas do WhatsApp, inclusive `APP_STATE_SYNC_KEY_SHARE` com chaves do aparelho: NÃO guardar.
- Binários chegam como objeto de chaves numéricas: tirar todos da fila, menos `messageSecret`, `encPayload` e `encIv`, que viram base64.
- Horário pode vir como número, texto ou `{low, high}`. Telefone brasileiro com e sem o nono dígito. O identificador novo do WhatsApp (LID) guardado junto do telefone.
- Ao conectar, o histórico recente chega em lote (`CHATS_SET`, `MESSAGES_SET`): processar em pedaços de 50, não acender "não lida", não baixar mídia antiga.
- Mensagem enviada pelo celular do cliente do sistema chega como `fromMe` no `MESSAGES_UPSERT`: se o id não está no registro de envios, é "equipe pelo celular".
- **Edição** chega cifrada (`secretEncryptedMessage`, tipo 2). Para decifrar: HKDF-SHA256 com salt vazio sobre o messageSecret da mensagem ORIGINAL, info = id da mensagem + jid do autor + jid de quem editou + "Message Edit" (jids sem aparelho, LID com LID), AES-256-GCM sem AAD; o texto vem em `protocolMessage.editedMessage`. Limites da 2.3.7: edição feita pelo celular do próprio número não decifra (a Evolution não manda o segredo); edição do contato só decifra quando já se conhece o LID dele (aprendido pelo aviso de leitura). Quando não decifra, marcar a original "Editada no celular", nunca criar bolha estranha.
- **Foto do contato** (`/chat/fetchProfilePictureUrl`): na 2.3.7 só volta foto de conta de empresa, porque o Baileys dela não manda o token de privacidade do WhatsApp; as pessoas físicas aparecem com as iniciais. Buscar em lote de no máximo 30, só com o número conectado, no máximo uma vez por dia por contato.

**Configuração da Evolution:** `TELEMETRY_ENABLED=false`, `AUTHENTICATION_EXPOSE_IN_FETCH_INSTANCES=false`, `DEL_INSTANCE=false`, `S3_ENABLED=false`, `CHATWOOT_ENABLED=false`, `DATABASE_SAVE_DATA_NEW_MESSAGE=true`. A função cria cada instância com `alwaysOnline=false` (ligado, o celular do cliente para de receber notificação), `readMessages=false`, `groupsIgnore=true`, `syncFullHistory=false`, webhook com `base64=false` e só os eventos necessários.

**Tela:** item Conversas no menu; lista à esquerda e conversa à direita no computador, telas separadas no celular; busca, filtro (todas, não lidas, por número); avatar com foto ou iniciais; bolhas com quem escreveu ("pelo celular", nome da pessoa, robô); áudio, foto e PDF; reação, editada, apagada; tempo real que busca de novo ao reconectar e ao voltar para a aba. Botão "WhatsApp do [cliente]" para quem administra: checklist, QR que se renova a cada 40 s (vence em 45), código de pareamento, status, trocar de número, desconectar, apagar (só o dono) e o aviso de que usa a Evolution API (exigência da licença dela).

## Ordem de construção
1. **Espelho (marco 1):** banco, conectar pelo QR, receber, tela ao vivo, níveis da equipe. Teste com chip real: mensagem ao vivo, resposta pelo celular, áudio, foto, PDF, reação, edição, apagar, desconectar, trocar de número, dois clientes sem um ver o outro.
2. **Caixa compartilhada (marco 2):** responder pelo painel (envio com chave de idempotência e confirmação pelo eco), assumir e devolver, mensagem que não saiu com "tentar de novo".
3. **Robô (marco 3):** n8n com um ticket assinado por conversa, ferramentas numa lista fixa no servidor, fila para o robô com espera curta para juntar mensagens, prazo de 2 min (senão vai para a equipe), resposta velha descartada quando alguém assume, medidor de tokens por cliente com teto, volta ao robô fora do horário se ninguém assumir.

**Publicação, nesta ordem e com o meu "pode" em cada passo:** migração → segredos (`EVOLUTION_API_URL`, `EVOLUTION_API_KEY`, o segredo da fila) → as duas funções (as duas sem verificação de JWT no gateway: a Evolution e o agendador chamam sem login; a função de conexão confere o login dentro) → agendador (fila, vigia de 10 em 10 min, limpeza diária) → configuração da Evolution → funcionalidade ligada no grupo de teste → teste com chip.

Comece lendo o [NOME DO SISTEMA] e os arquivos de referência do Regra+, e me traga o resumo e o plano de adaptação.

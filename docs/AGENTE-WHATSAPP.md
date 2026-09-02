# Agente de WhatsApp

O assistente que atende no número da Regra 3: a equipe do buffet consulta agenda,
funil e contas (e escreve no CRM, com confirmação) e o lead desconhecido é
qualificado 24/7 e vira lead no funil. É a fase 1 do Módulo 11.

## Como está montado

```
   WhatsApp (número único 'regra3')
        │ mensagem recebida
        ▼
   Evolution API (VPS Hostinger) ──webhook MESSAGES_UPSERT──▶ n8n (VPS)
        ▲                                                       │ POST + x-agente-secret
        │ sendText                                              ▼
        └───────────── resposta ─────────────  Edge Function `agente-whatsapp`
                                                    │ service_role + escopo empresa_id
                                                    ▼
                                          OpenAI (tool calling, máx. 5 voltas)
                                                    ⇅
                                     CRM/ERP no schema `public` (fato_lead,
                                     fato_evento, fato_lancamento_financeiro...)
```

Três peças, cada uma com um papel só:

- **Evolution API** segura a conexão com o WhatsApp (instância `regra3`).
- **n8n** é transporte puro: recebe o webhook, chama a Edge Function, devolve a
  resposta via `sendText`. Zero lógica de negócio — mesma decisão do assistente
  in-app ([ASSISTENTE-IA.md](ASSISTENTE-IA.md)): o cérebro fica versionado no git.
- **Edge Functions** são o cérebro:
  - `agente-whatsapp` — identifica quem fala, escolhe o modo, roda a OpenAI com
    tool calling e grava a conversa;
  - `whatsapp-instancia` — gestão da conexão (QR, status, webhook) pelo /admin,
    só admin da plataforma;
  - `whatsapp-notificacoes` — monta o digest diário; o n8n agenda e despacha.

Quem escreve decide o modo:

| Modo | Quem entra | O que pode |
|---|---|---|
| `gestor` | telefone em `whatsapp_vinculo` (ativo) | agenda, funil, contas; papel `gestor` também cria/move leads e registra interações |
| `atendimento` | número desconhecido | é qualificado (tipo, data, convidados, faixa), consulta disponibilidade, vira lead; pede humano → gestores são avisados na hora |

## Decisões registradas

Quatro decisões sustentam o desenho — vale conhecer antes de mexer:

1. **Evolution API, não a API oficial do WhatsApp.** A Evolution já roda na VPS,
   não cobra por conversa e conecta pelo QR de um chip comum. É o princípio de
   **fornecedores substituíveis** do Módulo 12: toda chamada à Evolution passa
   pelo n8n ou pela `whatsapp-instancia` — trocar para a API oficial (ou outro
   gateway) no futuro não mexe no cérebro do agente.
2. **Número único agora, por-empresa depois.** A fase 1 usa uma instância global
   da plataforma (`instance_name = 'regra3'`, `empresa_id` nulo), e os leads do
   atendimento caem na empresa configurada em `empresa_atendimento_id`. O schema
   já tem `empresa_id` na tabela de instância — cada buffet ter seu número é só
   inserir linhas, sem migração.
3. **`service_role` com escopo em código versionado** (decisão de 17/08/2026).
   O canal WhatsApp não tem JWT de usuário — quem chega é um telefone, não uma
   sessão. Diferente do assistente in-app (que usa o token do usuário e deixa o
   RLS isolar), aqui as functions usam a `service_role`, que bypassa RLS. Em
   troca, **nenhuma query de negócio é escrita à mão**: todas passam pelo helper
   `escopoEmpresa`, que amarra `.eq('empresa_id', ...)` resolvido a partir do
   vínculo (modo gestor) ou da instância (modo atendimento). O escopo mora na
   Edge Function, versionada e revisável no git — nunca no n8n.
4. **O agente escreve — com confirmação.** O assistente in-app é read-only por
   decisão; **este canal supera essa decisão, e só ele**. Guarda-corpos: o prompt
   exige confirmação explícita do usuário antes de qualquer escrita ("confirma?"),
   toda tool call fica logada em `whatsapp_mensagem.ferramentas`, e cada escrita
   gera um registro em `crm_interacao` — dá para auditar tudo depois.

## Segredos

Supabase → **Project Settings → Edge Functions → Secrets**:

| Nome | Valor | Obrigatório |
|---|---|---|
| `EVOLUTION_API_URL` | URL da Evolution na VPS, **sem barra final** | sim |
| `EVOLUTION_API_KEY` | apikey global da Evolution | sim |
| `EVOLUTION_INSTANCE` | nome da instância (default `regra3`) | não |
| `N8N_WEBHOOK_URL` | URL de produção do webhook do n8n (`.../webhook/regra3-whatsapp`) | sim (p/ ação Configurar webhook) |
| `AGENTE_WHATSAPP_SECRET` | string longa aleatória; o n8n manda em `x-agente-secret` | sim |
| `OPENAI_API_KEY` | já existe (assistente in-app) | sim |
| `OPENAI_MODEL` | modelo a usar (default `gpt-4o-mini`) | não |
| `AGENTE_LIMITE_DIA` | mensagens por telefone por dia (default `200`) | não |

Para gerar o segredo do agente:

```bash
openssl rand -hex 32
```

O `Bearer` que o n8n manda no `Authorization` é a **anon key** do projeto — serve
só para passar no gateway do Supabase. Quem autentica de verdade é o
`x-agente-secret`, comparado em tempo constante.

## Setup passo a passo

### Passo 1 — secrets

Configure a tabela acima. Depois aplique a migration e publique as functions:

```bash
supabase db push
supabase functions deploy whatsapp-instancia
supabase functions deploy agente-whatsapp
supabase functions deploy whatsapp-notificacoes
```

### Passo 2 — importar os workflows no n8n

Os dois JSONs estão em [`integracao/n8n/`](../integracao/n8n/):

| Arquivo | O que faz |
|---|---|
| `01-agente-whatsapp-entrada.json` | webhook da Evolution → filtro → `agente-whatsapp` → resposta |
| `02-notificacoes-diarias.json` | cron 07h30 → `whatsapp-notificacoes` → um envio por gestor |

No n8n: **Workflows → Import from File**. Em cada workflow, troque os
placeholders `SUBSTITUA_*` (o sticky note "Leia-me" dentro do próprio workflow
lista todos): ref do projeto Supabase, anon key, o valor de
`AGENTE_WHATSAPP_SECRET`, URL e apikey da Evolution.

### Passo 3 — ativar os workflows

Ative os dois (toggle **Active**). Anote a URL de **produção** do webhook do
workflow 01 (`https://SEU_N8N/webhook/regra3-whatsapp`) — é ela que vai no
secret `N8N_WEBHOOK_URL`.

### Passo 4 — conectar o número

No sistema: **/admin → aba WhatsApp**:

1. **Conectar** — escaneie o QR com o WhatsApp do número da Regra 3
   (Aparelhos conectados → Conectar aparelho). O status vira `conectada`.
2. **Configurar webhook** — aponta a Evolution para o n8n (evento
   `MESSAGES_UPSERT`). Ao criar a instância pelo botão Conectar isso já é
   tentado automaticamente; o botão existe para reconfigurar.
3. Na seção **Agente**: ligue `agente_ativo` (e `atendimento_ativo`, se for
   responder desconhecidos), escolha a empresa de atendimento e salve.

### Passo 5 — cadastrar a equipe

Ainda na aba WhatsApp, seção **Equipe vinculada**: adicione os telefones
autorizados (só dígitos com DDI, ex.: `5511999999999`), cada um com empresa e
papel (`gestor` faz tudo; `equipe` só consulta).

### Passo 6 — testar

De um telefone vinculado, mande para o número conectado:

> resumo do funil

A resposta deve vir com os números reais do funil da empresa do vínculo. Depois
teste de um número desconhecido — o agente deve qualificar e criar o lead.

## Notificações diárias

Todo dia às 07h30 (America/Sao_Paulo) cada empresa com vínculos ativos recebe um
digest com o que a instância tiver ligado em `notificacoes`:

- 📅 **agenda_diaria** — eventos de hoje e de amanhã;
- 💰 **contas_a_vencer** — lançamentos abertos vencendo em até 3 dias;
- ⚠️ **leads_parados** — leads sem movimento há mais de `dias_lead_parado` dias.

Sem nada relevante no dia, ninguém recebe nada — silêncio é uma feature.

## Custo e limites

- Teto de `AGENTE_LIMITE_DIA` mensagens por telefone por dia (default 200) —
  estourou, o agente responde um aviso fixo sem chamar a OpenAI.
- Máximo 12 turnos de histórico por chamada e `max_tokens: 600` na resposta.
- Conversa parada há mais de 24h é encerrada; a próxima mensagem abre outra.
- Consumo registrado em `whatsapp_mensagem` (`tokens_entrada`, `tokens_saida`,
  `modelo`) — a mesma consulta de gasto do [ASSISTENTE-IA.md](ASSISTENTE-IA.md)
  funciona aqui trocando a tabela.

## Problemas comuns

| Sintoma | Causa provável |
|---|---|
| Mensagem chega no celular e nada acontece | Webhook não configurado ou apontando para a URL de teste do n8n (a de produção termina em `/webhook/`, a de teste em `/webhook-test/`). Rode **Configurar webhook** no /admin e confira o workflow 01 ativo. |
| Webhook chega no n8n mas ninguém responde | `agente_ativo` desligado; ou número sem vínculo com `atendimento_ativo` desligado; ou atendimento sem `empresa_atendimento_id`. Em todos esses casos a função responde `{ ignorar: true }` de propósito. |
| Execução do n8n com erro 401 | `x-agente-secret` do workflow diferente do secret `AGENTE_WHATSAPP_SECRET`, ou anon key errada no `Authorization`. |
| Agente responde no log do n8n, mas o `sendText` volta 401 | A Evolution distingue duas chaves: a **global** (gerencia instâncias) e o **token da instância** (o campo `hash` devolvido no `/instance/create`). A global costuma valer para tudo; se esta instalação recusar, troque a `apikey` dos dois nodes `sendText` pelo token da instância — os nodes de gestão (no /admin) continuam com a global. |
| "Você chegou ao limite diário de mensagens" | Rate limit. Suba `AGENTE_LIMITE_DIA`. |
| "Opa, tive um problema técnico aqui agora" | Erro interno (OpenAI sem crédito, chave inválida...). O detalhe está nos logs da função — nunca no WhatsApp. |
| Instância cai sozinha (status `desconectada`) | Celular do número ficou sem internet ou sessão foi encerrada no aparelho. **Reiniciar** e, se não voltar, **Conectar** de novo (novo QR). |
| Digest das 07h30 não chegou | Workflow 02 inativo, timezone do n8n errada, ou nenhum vínculo com `recebe_notificacoes`. Sem conteúdo relevante também não há envio — é o esperado. |

Logs: Supabase → **Edge Functions → agente-whatsapp → Logs** (e as execuções do
n8n em **Executions**).

## O que fica para a fase 2

- **Áudio** — transcrever com Whisper antes de mandar para o agente (hoje só
  texto; mídia é descartada no filtro do n8n).
- **Mídia** — receber e enviar imagens/PDF (proposta, cardápio).
- **RAG** — base de conhecimento do método nas respostas de atendimento (mesmo
  racional do assistente in-app: só quando o prompt inteiro não couber mais).
- **Instância por empresa** — cada buffet com seu número; o schema já suporta.
- **Biblioteca de automações do M11** — follow-up de proposta, cobrança,
  confirmação de equipe etc., disparadas por este mesmo canal.

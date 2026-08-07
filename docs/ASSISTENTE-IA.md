# Assistente virtual de suporte

Chat dentro do sistema que responde dúvidas de uso e do método, e abre chamado
para a equipe da Regra 3 quando não souber. É o item 21 da lista de
funcionalidades.

## Como está montado

```
Widget (React)  ──fetch SSE──▶  Edge Function `assistente`  ──▶  OpenAI
                                        │
                                        │  client Supabase criado com o JWT
                                        ▼  de quem perguntou
                                   RLS decide o que ele enxerga
```

Três decisões que sustentam o desenho — vale conhecer antes de mexer:

1. **A função nunca usa a `service_role` para ler dado de usuário.** O client é
   criado com o token de quem perguntou. Se o RLS não deixa a pessoa ver, o
   assistente também não vê. Foi o motivo de não usar n8n aqui: um workflow
   externo precisaria da `service_role`, que ignora RLS, e o isolamento entre
   buffets viraria código nosso.
2. **A resposta sai em SSE, não em JSON.** É o que faz o texto aparecer palavra
   a palavra. Por isso o frontend usa `fetch` direto em vez de
   `supabase.functions.invoke` — o invoke espera o corpo inteiro e mata o efeito.
3. **A base de conhecimento vai inteira no prompt, sem RAG.** Com algumas dezenas
   de artigos, isso responde melhor e sai mais barato que um RAG mal calibrado —
   o prompt caching da OpenAI cobra bem menos pelo prefixo repetido. Se a base
   passar de ~40 mil tokens, aí sim vale trocar por busca (`pg_trgm` + `unaccent`,
   ou `pgvector`; as duas extensões estão disponíveis no projeto, nenhuma
   instalada).

## Configuração

### Passo 1 — chave da OpenAI

Em `platform.openai.com` → **API keys** → **Create new secret key**. Coloque
crédito na conta (**Billing**) — sem crédito a chave existe mas toda chamada
falha.

### Passo 2 — guardar como segredo no Supabase

**Nunca** ponha essa chave no `.env` do front. Tudo que começa com `VITE_` é
embutido no bundle e fica público — qualquer pessoa com o site aberto leria a
chave e gastaria o crédito de vocês. Ela mora nos segredos das Edge Functions:

Supabase → **Project Settings → Edge Functions → Secrets** → **Add new secret**:

| Nome | Valor | Obrigatório |
|---|---|---|
| `OPENAI_API_KEY` | a chave (`sk-...`) | sim |
| `OPENAI_MODEL` | modelo a usar (default `gpt-4o-mini`) | não |
| `ASSISTENTE_LIMITE_DIA` | perguntas por usuário por dia (default `50`) | não |

Pelo CLI, se preferir:

```bash
supabase secrets set OPENAI_API_KEY=cole-a-chave-aqui
```

Sem `OPENAI_API_KEY` a função responde `503` com uma mensagem clara para o
usuário. O resto do sistema continua funcionando normalmente.

### Passo 3 — aplicar a migration e publicar a função

```bash
supabase db push
```

```bash
supabase functions deploy assistente
```

## Base de conhecimento

Fica na tabela `calendario.kb_artigo`. A migration já entra com ~11 artigos
cobrindo login, campanhas, ações, funil, clientes, fornecedores, equipe e
suporte.

O campo `escopo` separa `sistema` (como usar o produto) de `metodo` (conteúdo
Regra 3). Só admin escreve; todo usuário lê o que está `ativo`.

**Enquanto não existe tela de edição**, o conteúdo é editado por SQL:

```sql
update calendario.kb_artigo set conteudo = '...' where titulo = 'Como criar uma campanha (evento)';
```

Qualidade da resposta depende quase inteiramente daqui. O assistente é instruído
a dizer "não sei" quando a informação não está na base — então artigo faltando
vira "não sei", não vira invenção. É o comportamento desejado.

## Limites atuais (fase 1)

O assistente **não consulta os dados do buffet**. Perguntas como "quantos leads
eu tenho" recebem a indicação da tela onde ver, não o número. O prompt proíbe
explicitamente citar qualquer número, nome ou data como se fosse do usuário —
inclusive a título de exemplo.

Ligar a consulta ao vivo é a fase 2: *tool calling* com ferramentas somente
leitura (`listar_acoes`, `resumo_funil`, `listar_clientes`...) rodando pelo
mesmo client com JWT, de modo que o RLS continue sendo quem isola.

## Custo

Cada pergunta manda a base inteira no prompt. Com ~11 artigos isso dá poucos
milhares de tokens, e o cache da OpenAI cobre a parte repetida. As proteções:

- teto de `ASSISTENTE_LIMITE_DIA` perguntas por usuário (default 50);
- no máximo 12 turnos de histórico por chamada — conversa longa não vira bola de
  neve;
- `max_tokens: 700` na resposta;
- fechar o painel aborta a requisição em voo.

O consumo fica registrado em `calendario.assistente_mensagem`
(`tokens_entrada`, `tokens_saida`, `modelo`). Para ver o gasto do mês:

```sql
select modelo, sum(tokens_entrada) entrada, sum(tokens_saida) saida, count(*) perguntas
from calendario.assistente_mensagem
where created_at >= date_trunc('month', now())
group by modelo;
```

## Chamados

Quando o assistente não resolve, o usuário clica em **Falar com o suporte** e
descreve o problema. A conversa vai anexada — e ele vê no diálogo que vai.

O assistente **não abre chamado sozinho**: quem grava no banco é o clique da
pessoa. Vale a mesma lógica de não deixar o modelo escrever em lugar nenhum.

A equipe responde em **/admin → aba Chamados**. A resposta aparece para o
usuário no painel do assistente, aba **Meus chamados**.

Um detalhe de privacidade: o admin **não** lê as conversas do assistente. As
políticas de `assistente_conversa` e `assistente_mensagem` são estritamente do
dono. O suporte só vê o que o usuário deliberadamente anexou a um chamado.

## Problemas comuns

| Sintoma | Causa provável |
|---|---|
| "O assistente ainda não foi configurado" | Falta `OPENAI_API_KEY` nos segredos. |
| "A base de conhecimento está vazia" | A migration não foi aplicada, ou todos os artigos estão `ativo = false`. |
| "Você já fez N perguntas nas últimas 24 horas" | Rate limit. Suba `ASSISTENTE_LIMITE_DIA`. |
| "O assistente está indisponível no momento" | A OpenAI recusou. Veja o log da função — costuma ser crédito zerado ou chave inválida. |
| Resposta chega toda de uma vez, sem streaming | Algum proxy no meio bufferizando o `text/event-stream`. |

Log: Supabase → **Edge Functions → assistente → Logs**.

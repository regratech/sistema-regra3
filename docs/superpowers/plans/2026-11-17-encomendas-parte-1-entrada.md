# Encomendas no Regra+ — Parte 1: entrar pelo Regra+ (vínculo + aba) — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** quem está logado no Regra+ abre a aba **Encomendas** e o servidor das Encomendas o reconhece como ADM (ou leitura)
da loja ligada ao buffet dele; a dona liga cada buffet do Regra+ à sua loja no `/admin` do Regra+.

**Architecture:** o Regra+ chama o servidor das Encomendas (`menu.festasalva.com.br/api/*`) com o token do Supabase do
Regra+ (`Authorization: Bearer`, sem cookies). O servidor confere o token chamando uma função nova do banco do Regra+
(`calendario.minha_entrada_nas_encomendas()`) com o próprio token, acha a loja pela tabela nova `vinculos_do_regramais`
e trata o pedido como ADM (ou leitura) daquela loja, sem tocar nas sessões de cookie de hoje (vitrine, cozinha,
entregador, ADM antigo).

**Tech Stack:** Encomendas: Hono, Supabase (service role), Vitest. Regra+: React, react-router, @tanstack/react-query,
supabase-js, shadcn, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-17-encomendas-no-regramais-design.md` (§5.1 e o passo 1 de §5.2).

**Repositórios e ramos:**
- Encomendas: `C:\Users\regra\Downloads\encomendas\sistema` → worktree novo
  `C:\Users\regra\Downloads\encomendas\ramos\regramais-parte-1`, ramo `regramais-parte-1` a partir de `origin/main`
  (tarefas 1–4). Nunca copiar o `.env` para o worktree.
- Regra+: `C:\dev\sistema-regra3`, ramo `encomendas-no-regramais` (já existe, com o desenho) (tarefas 5–7).

## Global Constraints

- Código, comentários, nomes e telas em português, como os dois repositórios já fazem.
- Nada é publicado (push em `main` das Encomendas ou `master` do Regra+) sem o ok da dona. As duas migrações são
  escritas como arquivo e **aplicadas por ela**.
- Testes nunca leem nem gravam dados reais; nada de chaves no código, no git ou no chat.
- Regra+: seguir o `CLAUDE.md` dele (InfoDica, FiltroDropdown em vez de `<select>`, título só no cabeçalho via
  `src/lib/page-title.ts`, página `max-w-7xl px-4 md:px-8` sem `mx-auto`, sem `<h1>` no corpo).
- Regra+: migração no padrão do repositório (bloco `do $pre$` conferindo pré-requisitos, `set local lock_timeout`,
  arquivo `ROLLBACK-<mesmo nome>.sql`).
- Encomendas: testes de API com a conferência estrita de chaves (`server/chaves-dos-metodos.ts`) continuam passando;
  `npm test` inteiro verde nos dois repositórios antes de pedir a publicação.
- **Textos de tela abaixo são provisórios: vão para a aprovação da dona com a prévia (tarefa 8) antes de publicar.**
- Ambiente (só os NOMES; os valores ela cola no Vercel):
  Encomendas: `REGRAMAIS_SUPABASE_URL`, `REGRAMAIS_SUPABASE_CHAVE_PUBLICA`, `REGRAMAIS_ORIGENS` (lista separada por
  vírgula, ex.: `https://regramais.regra3.com.br`). Regra+: `VITE_ENCOMENDAS_API` (padrão `https://menu.festasalva.com.br`).
- Sem as variáveis `REGRAMAIS_*` o servidor das Encomendas se comporta exatamente como hoje (a ponte fica desligada).

Textos provisórios (constantes exportadas, para a aprovação):
- `MENSAGEM_REGRAMAIS_SEM_SESSAO` = "Sua sessão do Regra+ terminou. Entre de novo."
- `MENSAGEM_REGRAMAIS_SEM_VINCULO` = "Esta conta ainda não está ligada a uma loja de Encomendas. Fale com a Regra 3."
- `MENSAGEM_REGRAMAIS_BLOQUEADO` = "A aba Encomendas está bloqueada para esta conta."
- `MENSAGEM_REGRAMAIS_SEM_ABA` = "A aba Encomendas não está liberada para esta conta."
- `MENSAGEM_REGRAMAIS_FORA_DO_AR` = "Não foi possível conferir o acesso agora. Tente de novo em instantes."
- `MENSAGEM_LOJA_JA_LIGADA` = "Esta loja já está ligada a outro buffet."
- `MENSAGEM_LOJA_NAO_ENCONTRADA` = "Loja não encontrada."
- Aba (Regra+): título "Encomendas"; texto "As telas das Encomendas vão chegar aqui aos poucos. Enquanto isso,
  continue usando o endereço de sempre."; botão "Abrir as Encomendas" (abre `https://menu.festasalva.com.br/adm` em
  outra aba); linha "Vitrine: <endereço da loja>".
- Grupo de acesso (Regra+): rótulo "Encomendas", descrição "Encomendas de Natal: pedidos, produtos, receitas e a vitrine
  da loja."
- `/admin` (Regra+): aba "Encomendas"; colunas "Buffet" e "Loja"; primeira opção do filtro "Sem loja".

## Review Focus

1. Token de um buffet do Regra+ usado com o endereço de outra loja (`/<outra>/api`, cabeçalho `x-encomendas-loja`,
   `x-forwarded-host`): a loja vem **só** do vínculo — teste na tarefa 3.
2. Pedido com `Bearer` num navegador que também tem cookie de ADM/plataforma de outra loja: o cookie é ignorado e vale o
   Regra+ — teste na tarefa 3.
3. Loja ligada que está suspensa ou em exclusão: resposta 423 com `MENSAGEM_BUFFET_INDISPONIVEL`, como hoje — teste na
   tarefa 3.
4. O Regra+ fora do ar ou respondendo erro ao conferir: 503 com `MENSAGEM_REGRAMAIS_FORA_DO_AR`, nunca cair para os
   cookies — teste na tarefa 3.
5. Ligar a biblioteca (`…0002`) ou um id que não é loja: recusado com `MENSAGEM_LOJA_NAO_ENCONTRADA` — teste na tarefa 1.

---

### Task 1: Encomendas — tabelas e o cadastro dos vínculos

**Files:**
- Create: `supabase/migrations/20261117120000_regramais-parte-1.sql`
- Create: `server/regramais.ts` (vínculos; o conferidor entra na tarefa 2 no mesmo arquivo)
- Test: `server/regramais.test.ts`

**Interfaces:**
- Produces:
  - `export interface VinculoDoRegramais { donoId: string; buffetId: string }`
  - `export interface VinculosDoRegramais { lojaDoDono(donoId: string): Promise<string | undefined>; listar(): Promise<VinculoDoRegramais[]>; ligar(donoId: string, buffetId: string): Promise<void>; desligar(donoId: string): Promise<void>; ehAdministradora(usuarioId: string): Promise<boolean> }`
  - `export class ErroDeVinculo extends Error {}` (mensagem = um dos textos acima)
  - `export function criarVinculosNaMemoria(opcoes?: { lojas?: Iterable<string>; administradoras?: Iterable<string> }): VinculosDoRegramais`
  - `export function criarVinculosSupabase(cliente: SupabaseClient): VinculosDoRegramais`
  - `MENSAGEM_LOJA_JA_LIGADA`, `MENSAGEM_LOJA_NAO_ENCONTRADA`

- [ ] **Step 1: Migração** — tabelas `vinculos_do_regramais (regramais_dono_id uuid primary key, buffet_id uuid not null unique references buffets(id) on delete cascade, criado_em timestamptz not null default now())` e `administradores_da_plataforma_no_regramais (regramais_usuario_id uuid primary key, email text not null, criado_em timestamptz not null default now())`; as duas com RLS ligada e sem políticas, grants só para `service_role`, no padrão das outras migrações deste repositório; check que impede `buffet_id = '00000000-0000-4000-8000-000000000002'`. No fim, em comentário, o SQL que a dona roda para se incluir: `insert into administradores_da_plataforma_no_regramais (regramais_usuario_id, email) values ('<id dela no Regra+>', '<e-mail>');`.
- [ ] **Step 2: Testes que falham** em `server/regramais.test.ts`:
  - `ligar e achar`: `ligar('d1','b1')` → `lojaDoDono('d1')` é `'b1'`; `listar()` é `[{ donoId: 'd1', buffetId: 'b1' }]`.
  - `ligar de novo troca a loja do mesmo dono`: `ligar('d1','b1')`, `ligar('d1','b2')` → `lojaDoDono('d1')` é `'b2'`.
  - `loja de outro dono é recusada`: `ligar('d1','b1')`, `ligar('d2','b1')` rejeita com `MENSAGEM_LOJA_JA_LIGADA`.
  - `loja que não existe ou a biblioteca é recusada`: `ligar('d1','00000000-0000-4000-8000-000000000002')` e `ligar('d1','x')` rejeitam com `MENSAGEM_LOJA_NAO_ENCONTRADA` (a memória recebe `lojas: ['b1','b2']`).
  - `desligar`: depois de `desligar('d1')`, `lojaDoDono('d1')` é `undefined`.
  - `administradora`: `criarVinculosNaMemoria({ administradoras: ['u9'] }).ehAdministradora('u9')` é `true`; `'u1'` é `false`.
- [ ] **Step 3: Rodar** `npx vitest run server/regramais.test.ts` → falha (módulo não existe).
- [ ] **Step 4: Implementar** a memória e o Supabase (o Supabase traduz a violação de `unique` em `MENSAGEM_LOJA_JA_LIGADA` e a de chave estrangeira/check em `MENSAGEM_LOJA_NAO_ENCONTRADA`; "existe e não é a biblioteca" na memória = está em `lojas`).
- [ ] **Step 5: Rodar** de novo → passa.
- [ ] **Step 6: Commit** `feat(regramais): tabelas e cadastro dos vínculos entre buffets do Regra+ e lojas`.

### Task 2: Encomendas — o conferidor do token do Regra+

**Files:**
- Modify: `server/regramais.ts`
- Test: `server/regramais.test.ts`

**Interfaces:**
- Produces:
  - `export type PapelNaEquipeDoRegramais = 'dono' | 'admin_equipe' | 'editor' | 'leitura'`
  - `export interface EntradaDoRegramais { usuarioId: string; email: string; donoId: string; papel: PapelNaEquipeDoRegramais; admin: boolean; temAba: boolean; bloqueado: string | null }`
  - `export interface ConferidorDoRegramais { conferir(token: string): Promise<EntradaDoRegramais | undefined> }` — `undefined` = token não vale; lança `ErroDoRegramaisForaDoAr` quando não conseguiu perguntar.
  - `export class ErroDoRegramaisForaDoAr extends Error {}`
  - `export function criarConferidorNaMemoria(porToken: Record<string, EntradaDoRegramais>): ConferidorDoRegramais`
  - `export function criarConferidorSupabase(config: { url: string; chavePublica: string }, buscar: typeof fetch = fetch): ConferidorDoRegramais`
  - `export function configuracaoDoRegramais(ambiente: NodeJS.ProcessEnv): { url: string; chavePublica: string; origens: string[] } | undefined`
  - `export const papelNasEncomendas = (e: EntradaDoRegramais): 'adm' | 'leitura'` — `leitura` só para `papel === 'leitura'`.

- [ ] **Step 1: Testes que falham:**
  - `configuração`: sem as três variáveis → `undefined`; com `REGRAMAIS_ORIGENS=' https://a.com , https://b.com '` → `origens` é `['https://a.com','https://b.com']`.
  - `conferidor Supabase chama a função do Regra+ com o token`: com um `buscar` falso, `conferir('t1')` faz `POST {url}/rest/v1/rpc/minha_entrada_nas_encomendas` com os cabeçalhos `apikey: chavePublica`, `Authorization: Bearer t1`, `Content-Profile: calendario`, `Accept-Profile: calendario`, e converte `{usuario_id, email, dono_id, papel, admin, tem_aba, bloqueado}` em `EntradaDoRegramais`.
  - `token que não vale`: resposta 401 ou corpo `null` → `undefined`.
  - `Regra+ fora do ar`: `buscar` que rejeita, ou resposta 500 → rejeita com `ErroDoRegramaisForaDoAr`.
  - `papel`: `papelNasEncomendas` dá `'adm'` para `dono`, `admin_equipe` e `editor`, e `'leitura'` para `leitura`.
- [ ] **Step 2: Rodar** `npx vitest run server/regramais.test.ts` → falha.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** → passa.
- [ ] **Step 5: Commit** `feat(regramais): conferir o token do Regra+ pela função do banco dele`.

### Task 3: Encomendas — a ponte no servidor (CORS, quem pede, papel leitura, rotas)

**Files:**
- Modify: `server/app.ts` (opção nova, middleware, `quemPede`, rotas `/api/regramais/*`)
- Modify: `server/politica.ts` (`Papel` ganha `'leitura'`; `QuemPede` ganha `leitura?: boolean`; `regraPara` põe `'leitura'` primeiro quando `quem.leitura`)
- Test: `server/regramais-ponte.test.ts`

**Interfaces:**
- Consumes: tarefas 1 e 2.
- Produces:
  - `OpcoesDoApp.regramais?: { conferidor: ConferidorDoRegramais; vinculos: VinculosDoRegramais; origens: readonly string[] }`
  - variável do contexto Hono `regramais: { entrada: EntradaDoRegramais; papel: 'adm' | 'leitura' }`
  - `GET /api/regramais/entrada` → 200 `{ loja: { id: string; nome: string; endereco: string }, papel: 'adm' | 'leitura', plataforma: boolean }`; sem vínculo 404 `{ erro: MENSAGEM_REGRAMAIS_SEM_VINCULO, motivo: 'sem-vinculo', plataforma: boolean }`. `endereco` = o endereço público da vitrine (`https://<host principal>/<subdominio>`; o Regra 3, `/regra3`).
  - `GET /api/regramais/vinculos` (só administradora) → `{ vinculos: VinculoDoRegramais[]; lojas: { id: string; nome: string; endereco: string }[] }` (`lojas` = o catálogo, sem a biblioteca, só ativas e suspensas).
  - `PUT /api/regramais/vinculos/:donoId` corpo `{ buffetId: string }` → 204; `DELETE /api/regramais/vinculos/:donoId` → 204. Erro de vínculo → 400 `{ erro }`.
  - mensagens `MENSAGEM_REGRAMAIS_SEM_SESSAO`, `MENSAGEM_REGRAMAIS_SEM_VINCULO`, `MENSAGEM_REGRAMAIS_BLOQUEADO`, `MENSAGEM_REGRAMAIS_SEM_ABA`, `MENSAGEM_REGRAMAIS_FORA_DO_AR` exportadas de `server/regramais.ts`.

Regras da ponte (o que os testes prendem):
- Só existe com `opcoes.regramais`. Sem ela, um `Authorization: Bearer` é ignorado como hoje.
- CORS (`hono/cors`) em `/api/*` só para `origens`; cabeçalhos `Authorization`, `Content-Type`, `X-Area-Da-Tela`, `X-Sessao-Da-Aba`; métodos GET, POST, PUT, DELETE; sem `credentials`.
- Pedido com `Bearer` e cabeçalho `Origin` fora de `origens` → 403 `{ erro: 'Pedido inválido ao sistema.' }`.
- Pedido com `Bearer` em `/api/sessao/*` ou `/api/plataforma/*` → 400 `{ erro: 'Pedido inválido ao sistema.' }` (essas continuam só com cookie nesta parte).
- `conferir` → `undefined`: 401 `MENSAGEM_REGRAMAIS_SEM_SESSAO`; lança `ErroDoRegramaisForaDoAr`: 503 `MENSAGEM_REGRAMAIS_FORA_DO_AR`.
- `bloqueado !== null` (e não `admin`): 403 `{ erro: MENSAGEM_REGRAMAIS_BLOQUEADO, motivo: 'bloqueado' }`; `!temAba` (e não `admin`): 403 `{ erro: MENSAGEM_REGRAMAIS_SEM_ABA, motivo: 'sem-aba' }`.
- Fora de `/api/regramais/vinculos`: a loja vem de `vinculos.lojaDoDono(entrada.donoId)`; sem vínculo → 404 (`/api/regramais/entrada` com o corpo acima; as outras rotas `{ erro: MENSAGEM_REGRAMAIS_SEM_VINCULO, motivo: 'sem-vinculo' }`); loja não ativa → 423 `MENSAGEM_BUFFET_INDISPONIVEL`. Com a loja: `c.set('buffet', …)` por cima do que o endereço disse, `c.set('regramais', …)`, e o middleware da plataforma (`entradaDaAba`) não roda.
- `quemPede` com `regramais` no contexto: devolve `{ adm: papel === 'adm', leitura: papel === 'leitura', perdida: false, lidas: {} }` sem ler cookie nenhum.
- `/api/regramais/vinculos*`: só quando `vinculos.ehAdministradora(entrada.usuarioId)`; senão 403 `{ erro: 'Pedido inválido ao sistema.' }`. `plataforma` em `/api/regramais/entrada` = o mesmo teste.
- Nesta parte nenhum método tem regra `leitura` (cada parte seguinte acrescenta os de ler das telas que traz).

- [ ] **Step 1: Testes que falham** em `server/regramais-ponte.test.ts`, montando `criarApp` com armazenamento em memória, `criarConferidorNaMemoria` e `criarVinculosNaMemoria` (lojas: Regra 3 e duas outras de teste já usadas nos testes de vários buffets):
  - `sem a opção, Bearer não muda nada`: `GET /api/regramais/entrada` → 404 do Hono (rota inexistente) e `/api/repositorio` sem cookie → recusado como hoje.
  - `entrada do dono ligado`: token do dono `d1` ligado à loja A → 200 com `loja.id === A`, `papel === 'adm'`, `plataforma === false`.
  - `membro de leitura`: papel `leitura` → `papel === 'leitura'`; `POST /api/repositorio {grupo:'produtos', metodo:'salvar', …}` → 403.
  - `dono ADM grava na loja dele`: `POST /api/repositorio {grupo:'configuracao', metodo:'obter'}` → 200 com os dados da loja A.
  - `a loja vem só do vínculo` (Review Focus 1): token de `d1` (loja A) em `/<endereço da loja B>/api/repositorio`, e também com `x-encomendas-loja: B` e `x-forwarded-host` de B → os dados lidos são os da loja A.
  - `cookie de outra loja é ignorado` (Review Focus 2): o mesmo pedido com cookie válido de ADM da loja B → dados da loja A.
  - `loja suspensa` (Review Focus 3): loja A suspensa → 423 com `MENSAGEM_BUFFET_INDISPONIVEL`.
  - `Regra+ fora do ar` (Review Focus 4): conferidor que lança `ErroDoRegramaisForaDoAr` → 503 `MENSAGEM_REGRAMAIS_FORA_DO_AR`, mesmo com cookie válido de ADM no pedido.
  - `token que não vale` → 401; `bloqueado` → 403 `motivo:'bloqueado'`; `sem aba` → 403 `motivo:'sem-aba'`; admin do Regra+ bloqueado/sem aba não é barrado por isso.
  - `sem vínculo` → 404 `motivo:'sem-vinculo'`.
  - `origem estranha` → 403; `Bearer em /api/sessao` → 400; `OPTIONS` de `origens` → cabeçalhos de CORS presentes.
  - `vínculos só para a administradora`: `u9` em `administradoras` lista, liga (`PUT`) e desliga (`DELETE`); o dono comum recebe 403; ligar loja de outro dono → 400 `MENSAGEM_LOJA_JA_LIGADA`.
- [ ] **Step 2: Rodar** `npx vitest run server/regramais-ponte.test.ts` → falha.
- [ ] **Step 3: Implementar** em `server/app.ts` e `server/politica.ts` (o middleware novo entra depois de `resolverBuffet` e antes do da plataforma; os métodos novos de repositório, se algum, entram em `server/chaves-dos-metodos.ts`).
- [ ] **Step 4: Rodar** o arquivo → passa; **rodar** `npm test` inteiro → tudo verde (inclusive o projeto `sem-estado`).
- [ ] **Step 5: Commit** `feat(regramais): a ponte — o Regra+ entra na loja ligada com o token dele (ADM ou leitura)`.

### Task 4: Encomendas — ligar a ponte na Vercel

**Files:**
- Modify: `server/sem-estado.ts`
- Modify: `.env.example` (só os nomes `REGRAMAIS_*`, sem valores)
- Test: `server/sem-estado.test.ts` (ou o teste que já cobre `criarAppSemEstado`)

- [ ] **Step 1: Teste que falha:** com `REGRAMAIS_SUPABASE_URL`, `REGRAMAIS_SUPABASE_CHAVE_PUBLICA` e `REGRAMAIS_ORIGENS` no ambiente de teste, `criarAppSemEstado` responde ao `OPTIONS /api/regramais/entrada` com `Access-Control-Allow-Origin` da origem; sem elas, não.
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar:** `regramais: { conferidor: criarConferidorSupabase(cfg), vinculos: criarVinculosSupabase(cliente), origens: cfg.origens }` quando `configuracaoDoRegramais(ambiente)` existir.
- [ ] **Step 4: Rodar** `npm test` → verde.
- [ ] **Step 5: Commit** `feat(regramais): a ponte liga sozinha na Vercel com as variáveis REGRAMAIS_*`.

### Task 5: Regra+ — a função do banco e a chave nova do grupo de acesso

**Files:**
- Create: `supabase/migrations/20261117120000_encomendas_entrada.sql`
- Create: `supabase/migrations/ROLLBACK-20261117120000_encomendas_entrada.sql`
- Test: `src/test/encomendas-entrada-migracao.test.ts`

**Interfaces:**
- Produces: `calendario.minha_entrada_nas_encomendas() returns jsonb` (security definer, `search_path` `calendario, public`; `revoke all … from public, anon, service_role; grant execute … to authenticated`), com:
  `usuario_id` = `auth.uid()`; `email` = `auth.email()`; `dono_id` = `coalesce(calendario.meu_dono_id(), auth.uid())`;
  `papel` = `'dono'` quando não é membro, senão `members.permissions->>'role'` da linha `member_user_id = auth.uid()`;
  `admin` = `calendario.has_role(auth.uid(), 'admin')`; `tem_aba` = `admin or 'encomendas' = any(calendario.minhas_funcionalidades())`;
  `bloqueado` = `calendario.minha_conta_bloqueada()`; `null` quando `auth.uid()` é nulo.
- `calendario.funcionalidades_com_tela()` redefinida com as 11 chaves de hoje **mais** `'encomendas'`, mesmo `revoke`.

- [ ] **Step 1: Teste que falha** (no estilo de `src/test/central-conversas-migracao.test.ts`, lendo o texto do arquivo): a função existe com `security definer`; tem o `grant execute … to authenticated` e o `revoke … anon`; `funcionalidades_com_tela` lista exatamente `eventos, proximas_acoes, operacoes, operacoes_acoes, crm, financeiro, solucoes, meus_dados, equipe, conversas, produtos, encomendas`; há o bloco `do $pre$` e o `lock_timeout`; o ROLLBACK volta `funcionalidades_com_tela` às 11 e faz `drop function calendario.minha_entrada_nas_encomendas()`.
- [ ] **Step 2: Rodar** `npx vitest run src/test/encomendas-entrada-migracao.test.ts` → falha.
- [ ] **Step 3: Escrever** as duas migrações (com a seção "Conferência (rodar à mão)" no fim, como as outras: `select calendario.minha_entrada_nas_encomendas();` logado, e `select 'encomendas' = any (calendario.funcionalidades_com_tela());` → true).
- [ ] **Step 4: Rodar** → passa.
- [ ] **Step 5: Commit** `feat(encomendas): função da entrada nas Encomendas e a chave do grupo de acesso (migração NÃO aplicada)`.

### Task 6: Regra+ — a aba Encomendas

**Files:**
- Modify: `src/lib/permissoes.ts` (`FuncionalidadeKey` + item em `FUNCIONALIDADES`: `key 'encomendas'`, `rota '/encomendas'`, rótulo e descrição dos textos provisórios)
- Create: `src/encomendas/dados/api.ts`
- Create: `src/pages/encomendas/EncomendasPage.tsx`
- Modify: `src/App.tsx` (rota `/encomendas` com `<ProtectedRoute feature="encomendas">`, carregada com `lazy`)
- Modify: `src/components/Sidebar.tsx` (item de topo `{ label: 'Encomendas', href: '/encomendas', icon: ShoppingBag, feature: 'encomendas' }`, logo depois do grupo "Produtos e preços")
- Modify: `src/lib/page-title.ts` (`/encomendas` → "Encomendas")
- Test: `src/test/encomendas-tela.test.tsx`, `src/test/permissoes.test.ts` (se ele conferir o catálogo)

**Interfaces:**
- Produces (`src/encomendas/dados/api.ts`):
  - `export const ENDERECO_DAS_ENCOMENDAS: string` (= `import.meta.env.VITE_ENCOMENDAS_API` ou `'https://menu.festasalva.com.br'`)
  - `export class ErroDasEncomendas extends Error { status: number; motivo?: 'sem-vinculo' | 'bloqueado' | 'sem-aba' }`
  - `export async function chamarEncomendas<T>(caminho: string, init?: RequestInit): Promise<T>` — pega o token com `supabase.auth.getSession()`, `fetch(ENDERECO_DAS_ENCOMENDAS + caminho, { credentials: 'omit', headers: { Authorization: 'Bearer …', 'Content-Type': 'application/json' } })`; resposta não-ok vira `ErroDasEncomendas` com o `erro` e o `motivo` do corpo; 204 devolve `undefined`.
  - `export interface LojaDasEncomendas { id: string; nome: string; endereco: string }`
  - `export interface EntradaNasEncomendas { loja: LojaDasEncomendas; papel: 'adm' | 'leitura'; plataforma: boolean }`
  - `export const buscarEntrada = () => chamarEncomendas<EntradaNasEncomendas>('/api/regramais/entrada')`
  - `export const listarVinculos`, `ligarLoja(donoId: string, buffetId: string)`, `desligarLoja(donoId: string)` (usados na tarefa 7)
  - `export const useEntradaNasEncomendas = () => useQuery({ queryKey: ['encomendas', 'entrada'], queryFn: buscarEntrada, retry: false })`

- [ ] **Step 1: Testes que falham** em `src/test/encomendas-tela.test.tsx` (mockando `@/encomendas/dados/api` e os hooks de acesso como em `src/test/menu-admin.test.tsx`):
  - `com a loja ligada`: mostra o nome da loja, "Vitrine: <endereço>", o texto da aba e o link "Abrir as Encomendas" com `href` `https://menu.festasalva.com.br/adm` e `target="_blank"`.
  - `sem vínculo`: `ErroDasEncomendas` com `motivo 'sem-vinculo'` → mostra `MENSAGEM_REGRAMAIS_SEM_VINCULO` (a mensagem vem do servidor; a tela mostra `erro.message`).
  - `outro erro`: mostra a mensagem do erro e um botão "Tentar de novo" que chama a busca outra vez.
  - `menu`: com `pode('encomendas')` verdadeiro, a `Sidebar` tem o link "Encomendas" para `/encomendas`; falso, não tem.
  - `título`: `getPageTitle('/encomendas')` é `'Encomendas'`.
  - `chamarEncomendas`: com `fetch` falso, manda `Authorization: Bearer <token da sessão>` e `credentials: 'omit'`; resposta 404 com `{erro, motivo}` vira `ErroDasEncomendas` com esses campos.
- [ ] **Step 2: Rodar** `npx vitest run src/test/encomendas-tela.test.tsx` → falha.
- [ ] **Step 3: Implementar** a página (estado de carregando na coluna `max-w-7xl`, card com o nome da loja; sem `<h1>`).
- [ ] **Step 4: Rodar** o arquivo e `npm test` → verde; `npm run typecheck` e `npm run lint` sem erro novo.
- [ ] **Step 5: Commit** `feat(encomendas): aba Encomendas no menu, liberada pelo grupo de acesso`.

### Task 7: Regra+ — ligar buffet ↔ loja no `/admin`

**Files:**
- Create: `src/components/admin/LojasDasEncomendas.tsx`
- Modify: `src/pages/AdminPage.tsx` (`ABAS` ganha `'encomendas'`; `TabsContent value="encomendas"`)
- Modify: `src/components/Sidebar.tsx` (em Configurações do admin: `{ label: 'Encomendas', href: '/admin/encomendas', icon: ShoppingBag, soAdmin: true }`)
- Modify: `src/lib/page-title.ts` (se o `/admin/*` tiver título por aba)
- Test: `src/test/encomendas-admin-tela.test.tsx`; ajustar `src/test/menu-admin.test.tsx` (Configurações do admin passa a ter cinco telas)

**Interfaces:**
- Consumes: `getAllOwners()` (`src/lib/supabase-store.ts`), `listarVinculos`, `ligarLoja`, `desligarLoja` (tarefa 6).

- [ ] **Step 1: Testes que falham:**
  - `lista os buffets com a loja de cada um`: com dois donos e um vínculo, a tabela tem as colunas "Buffet" e "Loja", e a linha do dono ligado mostra o nome da loja.
  - `ligar`: escolher uma loja no `FiltroDropdown` da linha chama `ligarLoja(donoId, buffetId)` e recarrega a lista.
  - `desligar`: escolher "Sem loja" chama `desligarLoja(donoId)`.
  - `loja já ligada a outro buffet não aparece` nas opções das outras linhas.
  - `erro do servidor` (ex.: `MENSAGEM_LOJA_JA_LIGADA`) aparece num toast com a mensagem dele.
  - `menu do admin`: Configurações mostra Usuários, Grupos de acesso, Clientes, E-mails e Encomendas.
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** o arquivo e `npm test` → verde; typecheck e lint.
- [ ] **Step 5: Commit** `feat(encomendas): no /admin, ligar cada buffet do Regra+ à sua loja das Encomendas`.

### Task 8: Prévia, aprovação e publicação (com a dona)

Sem código novo; cada item espera a resposta dela.

- [ ] **Step 1: Prévia** do Regra+ (servidor de desenvolvimento dele) com `VITE_ENCOMENDAS_API` apontando para um servidor local das Encomendas com dados de mentira (`npm run previa` no worktree da parte 1, com `regramais` ligado por um conferidor na memória). Fotos: a aba Encomendas com a loja ligada, a aba sem vínculo, e o `/admin/encomendas`, no computador e no celular. Mandar as fotos e a lista de textos provisórios.
- [ ] **Step 2:** Com os textos aprovados (ajustar as constantes se ela mudar algum), pedir para ela:
  1. aplicar `supabase/migrations/20261117120000_regramais-parte-1.sql` no Supabase das Encomendas;
  2. aplicar `supabase/migrations/20261117120000_encomendas_entrada.sql` no Supabase do Regra+;
  3. incluir-se em `administradores_da_plataforma_no_regramais` (o SQL do comentário da migração, com o id dela no Regra+);
  4. colar no Vercel das Encomendas `REGRAMAIS_SUPABASE_URL`, `REGRAMAIS_SUPABASE_CHAVE_PUBLICA`, `REGRAMAIS_ORIGENS`, e no do Regra+ `VITE_ENCOMENDAS_API`.
- [ ] **Step 3:** Com o ok dela: publicar as Encomendas (`git push origin HEAD:main` do worktree; esperar o status do commit; conferir `/` 200, `/api/sessao` 200, `/api/plataforma/biblioteca/modelos` 401), depois o Regra+ (merge do ramo em `master` e push; conferir `regramais.regra3.com.br` abrindo).
- [ ] **Step 4:** Ela marca a chave **Encomendas** nos grupos de acesso e liga as lojas em `/admin/encomendas`; conferimos juntos, com a conta dela, que a aba abre na loja Regra 3.

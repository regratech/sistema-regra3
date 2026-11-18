# Encomendas no Regra+ — Parte 2: Pedidos — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** as telas de Pedidos das Encomendas (lista, detalhe, comanda, entregas, avaliações) passam a existir dentro da aba
Encomendas do Regra+, com o visual do Regra+, lendo e gravando no servidor das Encomendas pela ponte da parte 1.

**Architecture:** o Regra+ ganha um cliente genérico do `POST /api/repositorio` (mesmo envelope `{resultado, vazio}` do
`src/dados/remotos.ts` das Encomendas), os módulos de domínio puros copiados das Encomendas (`src/encomendas/dominio/`) e
as cinco telas refeitas com os componentes do Regra+. O comportamento, as regras e os textos são **os mesmos de hoje**;
muda a casa e a cara. No servidor das Encomendas só entram as regras de **leitura** para o papel `leitura` e o
comprovante pela ponte.

**Tech Stack:** Regra+: React, react-router, @tanstack/react-query, shadcn (`src/components/ui`), Vitest. Encomendas: Hono, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-17-encomendas-no-regramais-design.md` (§5.2, item 2 "Pedidos").

**Fonte do comportamento (Encomendas, `C:\Users\regra\Downloads\encomendas\sistema\src\`):**
`adm/pedidos.tsx`, `adm/acoes-em-lote.tsx`, `adm/usar-lixeira.ts`, `adm/usar-aviso-de-pedido.ts`, `adm/pedido-adm.tsx`,
`adm/usar-mudar-entrega.ts`, `adm/atribuir-entrega.tsx`, `adm/escolher-veiculo.tsx`, `adm/notificacoes.tsx`,
`adm/comanda.tsx`, `adm/entregas.tsx`, `adm/veiculos.tsx`, `adm/avaliacoes.tsx` (só `Avaliacoes`/`CartaoNoAdm`), e os
testes `adm/pedidos*.test.tsx`, `adm/cancelar-pedido.test.tsx`, `adm/abrir-comprovante.test.tsx`, `adm/entregas*.test.tsx`,
`adm/avaliacoes.test.tsx`, `adm/veiculos.test.tsx`, `adm/usuarios-e-atribuicao.test.tsx` (as partes de atribuição e
comanda), `adm/notificacoes.test.tsx`.

**Repositórios e ramos:**
- Encomendas: worktree novo `C:\Users\regra\Downloads\encomendas\ramos\regramais-parte-2`, ramo `regramais-parte-2` a
  partir de `origin/main` (tarefa 1). Nunca copiar o `.env`.
- Regra+: `C:\dev\sistema-regra3`, ramo novo `encomendas-parte-2` a partir de `origin/master` (tarefas 2–8).

## Global Constraints

- **Mesmo comportamento de hoje.** Cada tela faz exatamente o que a tela de origem faz (filtros, ações, regras, travas,
  mensagens). Na dúvida, a tela de origem manda. Nada de função nova.
- **Mesmos textos de hoje**, copiados literalmente da tela de origem (já aprovados pela dona). Texto que não existe hoje e
  precisar aparecer vai para a lista de aprovação da tarefa 9 — o implementador marca com o comentário `// TEXTO NOVO`.
- **Visual do Regra+:** seguir o `CLAUDE.md` do Regra+ — `FiltroDropdown` no lugar de todo `<select>` (filtros e os
  seletores de situação/veículo), `InfoDica` para explicação, título só no cabeçalho (`src/lib/page-title.ts`), página
  `max-w-7xl px-4 md:px-8` sem `mx-auto`, sem `<h1>` no corpo, confirmação com o `ConfirmDialog` do Regra+, aviso curto
  com o toast que as outras telas do Regra+ usam.
- **Papel `leitura`** (membro de leitura no Regra+): vê tudo, não vê nenhum botão ou seletor que grava; o servidor recusa
  a gravação de qualquer jeito.
- Rotas do Regra+ debaixo de `/encomendas/`: `/encomendas/pedidos`, `/encomendas/pedidos/:id`,
  `/encomendas/pedidos/:id/comanda`, `/encomendas/entregas`, `/encomendas/avaliacoes`; todas com
  `<ProtectedRoute feature="encomendas">`.
- Links que hoje vão para telas que ainda não vieram (ex.: "Entregadores" → Configurações) abrem o endereço de sempre
  (`https://menu.festasalva.com.br/adm/...`) em outra aba.
- Nada de chaves no código; testes sem rede e sem dados reais. Regra+: `npm test`, `npm run typecheck` verdes e lint
  limpo nos arquivos tocados; Encomendas: `npm test` verde.
- Publicação só com o ok da dona, depois da prévia (tarefa 9). A ordem é: Encomendas primeiro, depois o Regra+.

## Review Focus

1. Duas pessoas mexendo no mesmo pedido: a gravação por `pedidos.salvar` (lê, muda, grava o pedido inteiro) é a de hoje;
   o Regra+ não pode piorar isso — sempre ler o pedido do servidor imediatamente antes de mudar (`pedidos.obter`) e nunca
   gravar a partir de uma cópia velha da lista — teste na tarefa 4.
2. Sessão do Regra+ que termina no meio do uso (401): a tela mostra `MENSAGEM_SESSAO_TERMINOU` e não perde o que estava
   aberto sem avisar — teste na tarefa 2.
3. O comprovante: abre pela ponte (fetch com o token → blob), inclusive quando o servidor responde com redirecionamento
   para o armazenamento — testes nas tarefas 1 e 4.
4. Membro de leitura: nenhuma ação de gravar aparece em nenhuma das cinco telas — teste em cada tarefa de tela.
5. Pedido novo chegando com a lista aberta: a lista atualiza sozinha (a vigia da versão) e o aviso de novo pedido toca —
   teste na tarefa 3.

---

### Task 1: Encomendas — leitura e comprovante pela ponte

**Files:**
- Modify: `server/politica.ts` (regras `leitura` para os métodos de ler destas telas)
- Modify: `server/app.ts` só se o comprovante precisar (rota `/api/midia/comprovante/:pedidoId`)
- Test: `server/regramais-pedidos.test.ts`

**Interfaces:**
- Produces: o papel `leitura` pode chamar `pedidos.listar`, `pedidos.obter`, `configuracao.obter`, `veiculos.listar`,
  `entregadores.listar`, `avaliacoes.listar`, `notificacoes.doPedido` (devolvendo o mesmo que o ADM recebe); qualquer
  outro método continua recusado. `GET /api/midia/comprovante/:pedidoId` com `Bearer` de ADM ou leitura da loja ligada
  responde como hoje responde ao ADM (o arquivo, ou o redirecionamento para o endereço assinado).

- [ ] **Step 1: Testes que falham** (montando `criarApp` como em `server/regramais-ponte.test.ts`):
  - `leitura lê os pedidos`: cada um dos 7 métodos acima → 200 com os dados da loja ligada.
  - `leitura não grava`: `pedidos.salvar`, `pedidos.cancelar`, `pedidos.mudarEmLote`, `avaliacoes.responder`, `veiculos.salvar` → 403.
  - `comprovante pela ponte`: ADM e leitura da loja A → 200 (ou 302 com `Location`) para um pedido da loja A; pedido da loja B → 404 como hoje; sem token → como hoje.
- [ ] **Step 2: Rodar** `npx vitest run server/regramais-pedidos.test.ts` → falha.
- [ ] **Step 3: Implementar** (a regra `leitura` devolve o mesmo que o método devolve ao ADM; não inventar recorte).
- [ ] **Step 4: Rodar** o arquivo e o `npm test` inteiro → verde.
- [ ] **Step 5: Commit** `feat(regramais): o membro de leitura vê os pedidos, e o comprovante abre pela ponte`.

### Task 2: Regra+ — cliente do repositório, domínio e vigia da versão

**Files:**
- Modify: `src/encomendas/dados/api.ts`
- Create: `src/encomendas/dados/repositorio.ts`, `src/encomendas/dados/vigia.ts`
- Create: `src/encomendas/dominio/*` — cópias literais de `pedidos.ts`, `agenda.ts`, `frete.ts`, `atribuicao.ts`,
  `veiculos.ts`, `pagamentos.ts`, `dinheiro.ts`, `avaliacoes.ts`, `recebimento.ts`, `retirada.ts`,
  `aviso-ao-cliente.ts`, `entregadores.ts`, `notificacoes.ts`, `titulo.ts` (de `lib/titulo.ts`) e o que eles importarem,
  com os imports ajustados; mais os tipos que eles usam (`Pedido`, etc.).
- Create: `src/test/encomendas-dominio-*.test.ts` — os testes de domínio das Encomendas que cobrem esses módulos, copiados.
- Test: `src/test/encomendas-repositorio.test.ts`

**Interfaces:**
- Produces:
  - `export async function chamarRepositorio<T>(grupo: string, metodo: string, ...args: unknown[]): Promise<T>` —
    `POST /api/repositorio` com `{ grupo, metodo, args }` via `chamarEncomendas`; devolve `resultado` (ou `undefined`
    quando `vazio`); erros como `ErroDasEncomendas`.
  - `export function useVigiaDasEncomendas(): void` — consulta `GET /api/versao` a cada 4 s com a janela visível e
    10 s escondida, de novo ao voltar o foco; quando a versão muda, invalida as consultas com a chave começando por
    `['encomendas']`. Montado uma vez no layout da aba (tarefa 8).
  - `export const usePapelNasEncomendas = (): 'adm' | 'leitura' | undefined` — do `useEntradaNasEncomendas`.
  - Chaves de consulta: `['encomendas', 'pedidos']`, `['encomendas', 'pedido', id]`, `['encomendas', 'configuracao']`,
    `['encomendas', 'veiculos']`, `['encomendas', 'entregadores']`, `['encomendas', 'avaliacoes']`,
    `['encomendas', 'notificacoes', id]`.

- [ ] **Step 1: Testes que falham:** `chamarRepositorio` manda o corpo certo e devolve `resultado`; `vazio` → `undefined`; 403 vira `ErroDasEncomendas`; 401 vira `MENSAGEM_SESSAO_TERMINOU` (Review Focus 2); a vigia invalida quando `versao` muda e não invalida quando não muda (temporizadores falsos); os testes de domínio copiados passam.
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar** (domínio: cópia literal, sem mudar regra; se algum módulo puxar algo impuro ou de tela, parar e reportar).
- [ ] **Step 4: Rodar** → verde; `npm test`, typecheck.
- [ ] **Step 5: Commit** `feat(encomendas): cliente do repositório, regras dos pedidos e vigia da versão no Regra+`.

### Task 3: Regra+ — lista de pedidos

**Files:**
- Create: `src/pages/encomendas/PedidosPage.tsx` e o que precisar em `src/encomendas/telas/pedidos/` (linha, ações em lote, lixeira, aviso de novo pedido)
- Test: `src/test/encomendas-pedidos-tela.test.tsx` — os testes de `adm/pedidos.test.tsx`, `adm/pedidos-lote-e-filtros.test.tsx` e `adm/pedidos-celular-e-a-combinar.test.tsx` trazidos para o Regra+ (mesmos casos, mesmas expectativas de texto e comportamento; só muda a forma de montar e de escolher nos filtros)

**Interfaces:**
- Consumes: tarefa 2.
- Produces: `PedidosPage` (default export) para `/encomendas/pedidos`; links de cada pedido para `/encomendas/pedidos/:id`.

- [ ] **Step 1: Testes que falham** (os trazidos), mais: `leitura não vê ações` (sem caixas de seleção, sem ações em lote, sem "Apagar de vez"/"Restaurar"); `pedido novo atualiza a lista e avisa` (a versão muda → a lista relê e o aviso toca, como no teste de origem) (Review Focus 5).
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar** (filtros na URL como hoje, com `FiltroDropdown`; contagens em cada opção).
- [ ] **Step 4: Rodar** → verde; `npm test`, typecheck, lint.
- [ ] **Step 5: Commit** `feat(encomendas): a lista de pedidos no Regra+`.

### Task 4: Regra+ — detalhe do pedido

**Files:**
- Create: `src/pages/encomendas/PedidoPage.tsx` e `src/encomendas/telas/pedido/` (situação, cancelar, atribuir entrega, veículo, notificações, comprovante)
- Test: `src/test/encomendas-pedido-tela.test.tsx` — os casos de `adm/pedidos.test.tsx` sobre o detalhe, `adm/cancelar-pedido.test.tsx`, `adm/abrir-comprovante.test.tsx`, `adm/notificacoes.test.tsx` e a parte de atribuição de `adm/usuarios-e-atribuicao.test.tsx`

**Interfaces:**
- Consumes: tarefa 2.
- Produces: `PedidoPage` para `/encomendas/pedidos/:id`; `export async function abrirComprovante(pedidoId: string): Promise<void>` em `src/encomendas/dados/comprovante.ts` — `fetch` com o token (seguindo redirecionamento) → `blob` → `URL.createObjectURL` → abre em outra aba; erro vira toast com a mensagem do servidor.

- [ ] **Step 1: Testes que falham** (os trazidos), mais: `mudar a situação lê o pedido de novo antes de gravar` — com a lista em cache velha, a mudança chama `pedidos.obter(id)` e grava o que veio dele (Review Focus 1); `comprovante pela ponte` — `fetch` com `Authorization` e abertura do blob, inclusive quando a resposta veio de um redirecionamento (Review Focus 3); `leitura não vê ações` (sem seletores de situação, cancelar, excluir, quem leva, trocar veículo).
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** → verde; `npm test`, typecheck, lint.
- [ ] **Step 5: Commit** `feat(encomendas): o detalhe do pedido no Regra+`.

### Task 5: Regra+ — comanda para imprimir

**Files:**
- Create: `src/pages/encomendas/ComandaPage.tsx`
- Modify: `src/App.tsx` (a regex `ROTA_DE_IMPRESSAO` passa a aceitar também `/encomendas/pedidos/:id/comanda`, para a página sair sem o menu e o cabeçalho)
- Test: `src/test/encomendas-comanda-tela.test.tsx` — a parte da comanda de `adm/usuarios-e-atribuicao.test.tsx` e de `adm/producao-comanda-relatorio.test.tsx`

**Interfaces:**
- Produces: `ComandaPage` para `/encomendas/pedidos/:id/comanda`. O logo vem de `GET {ENDERECO_DAS_ENCOMENDAS}/api/logo-do-buffet` chamado com o token (blob), já que pela ponte a loja vem do vínculo.

- [ ] **Step 1: Testes que falham** (os trazidos), mais: `sem o menu do Regra+` (a rota está em `ROTA_DE_IMPRESSAO`) e `o botão Imprimir chama window.print`.
- [ ] **Step 2–4:** rodar → falha; implementar; rodar → verde; `npm test`, typecheck, lint.
- [ ] **Step 5: Commit** `feat(encomendas): a comanda do pedido no Regra+`.

### Task 6: Regra+ — entregas e veículos

**Files:**
- Create: `src/pages/encomendas/EntregasPage.tsx`, `src/encomendas/telas/entregas/` (quadro, cartão, veículos)
- Test: `src/test/encomendas-entregas-tela.test.tsx` — os casos de `adm/entregas.test.tsx`, `adm/entregas-retirada.test.tsx` e `adm/veiculos.test.tsx`

- [ ] **Step 1: Testes que falham** (os trazidos), mais `leitura não vê ações` (sem arrastar, sem setas, sem seletor de veículo, sem "quem leva", sem editar veículos).
- [ ] **Step 2–4:** rodar → falha; implementar (as colunas, o arrastar e as setas como hoje; no celular, uma coluna por vez); rodar → verde; `npm test`, typecheck, lint. O botão "Entregadores" abre `https://menu.festasalva.com.br/adm/configuracoes` em outra aba até a parte 7.
- [ ] **Step 5: Commit** `feat(encomendas): as entregas no Regra+`.

### Task 7: Regra+ — avaliações

**Files:**
- Create: `src/pages/encomendas/AvaliacoesPage.tsx` (e as `Estrelas`/`RespostaDaLoja` que hoje vêm de `cliente/avaliacoes.tsx`, trazidas para `src/encomendas/telas/avaliacoes/`)
- Test: `src/test/encomendas-avaliacoes-tela.test.tsx` — os casos de `adm/avaliacoes.test.tsx`

- [ ] **Step 1: Testes que falham** (os trazidos), mais `leitura não vê Responder nem Esconder`.
- [ ] **Step 2–4:** rodar → falha; implementar; rodar → verde; `npm test`, typecheck, lint.
- [ ] **Step 5: Commit** `feat(encomendas): as avaliações no Regra+`.

### Task 8: Regra+ — menu, rotas e títulos

**Files:**
- Modify: `src/App.tsx` (as rotas da parte 2, `lazy`, `ProtectedRoute feature="encomendas"`), `src/components/Sidebar.tsx`, `src/lib/page-title.ts`, `src/pages/encomendas/EncomendasPage.tsx`
- Create: `src/encomendas/telas/LayoutDasEncomendas.tsx` (monta `useVigiaDasEncomendas` uma vez; mostra o estado sem vínculo/bloqueado da parte 1 para qualquer rota da aba)
- Test: `src/test/encomendas-menu.test.tsx`

**Decisões (nossas):**
- O item "Encomendas" do menu vira um grupo com **Início** (`/encomendas`, a tela da parte 1), **Pedidos**, **Entregas**
  e **Avaliações**, todos com `feature: 'encomendas'`.
- Títulos: "Pedidos", "Pedido", "Comanda", "Entregas", "Avaliações" (os mesmos nomes das telas de hoje).
- Na tela Início, o texto da parte 1 continua (ainda faltam telas).

- [ ] **Step 1: Testes que falham:** o grupo no menu com os quatro itens e os endereços certos; cada rota abre a tela certa; sem vínculo, qualquer rota da aba mostra a mensagem da parte 1; os títulos.
- [ ] **Step 2–4:** rodar → falha; implementar; rodar → verde; `npm test`, typecheck, lint.
- [ ] **Step 5: Commit** `feat(encomendas): Pedidos, Entregas e Avaliações no menu do Regra+`.

### Task 9: Prévia, aprovação e publicação (com a dona)

- [ ] **Step 1: Prévia** com dados de mentira (harness temporário como na parte 1, nada gravado no git): lista de pedidos (filtros abertos, seleção em lote), detalhe (pago/não pago, cancelado), comanda, entregas (computador e celular), avaliações; e uma foto como membro de leitura. Mandar as fotos e a lista dos `// TEXTO NOVO` para aprovação.
- [ ] **Step 2:** Com o ok dela: publicar as Encomendas (worktree da parte 2 → `main`; conferir o status do commit e `/` 200, `/api/sessao` 200, `/api/plataforma/biblioteca/modelos` 401), depois o Regra+ (ramo → `master`; conferir `regramais.regra3.com.br`).
- [ ] **Step 3:** Conferir com ela, na conta dela, a lista de pedidos da loja Regra 3 aberta pelo Regra+.

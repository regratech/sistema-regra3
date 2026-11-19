# Encomendas no Regra+ — Parte 3: Produção — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** as telas de Produção das Encomendas (Ordem de produção, Lista de compras e Cozinha, a visão das comandas e da
equipe que hoje fica no ADM) passam a existir na aba Encomendas do Regra+, com o visual do Regra+, lendo e gravando no
servidor das Encomendas pela ponte.

**Architecture:** igual à parte 2: `chamarRepositorio` (já existe), os módulos de domínio que faltam copiados das
Encomendas, as consultas com chaves começando por `'encomendas'` (a vigia já invalida), e as três telas refeitas com os
componentes do Regra+. Comportamento, regras e textos **os mesmos de hoje**. No servidor das Encomendas só entram as
regras de **leitura** dos métodos de ler destas telas.

**Tech Stack:** Regra+: React, react-router, @tanstack/react-query, shadcn (`src/components/ui`), Vitest. Encomendas: Hono, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-17-encomendas-no-regramais-design.md` (§5.2, item 3 "Produção, Compras e a visão da cozinha").
Plano anterior (mesmo padrão): `docs/superpowers/plans/2026-11-18-encomendas-parte-2-pedidos.md`.

**Fonte do comportamento (Encomendas, `C:\Users\regra\Downloads\encomendas\sistema\src\`):**
`adm/producao.tsx`, `adm/compras.tsx`, `adm/compras-janelas.tsx`, `adm/cozinha.tsx`, `adm/tarefas-comum.tsx`,
as partes usadas de `adm/estoque-comum.tsx` (`Janela`, `ListaDeErros`, `RodapeDaJanela`, `AvisoDeSucesso`, `textoDoNumero`),
`cozinha/comandas.tsx` (`QuadroDeComandas`), `cozinha/janelas-da-etapa.tsx`, `cozinha/imprimir-comanda.tsx`,
`dados/consultas.ts` (`useProdutos`, `usePrecos`, `useReceitas`, `useListaDeCompras`, `useFaltasDaProducao`, `invalidarCompras`),
`dados/consultas-cozinha.ts`, `dados/consultas-estoque.ts` (`useInsumos`, `usePreparos`, `invalidarEstoque`),
os tipos e mensagens de `dados/repositorios-cozinha.ts` (`TarefaNoQuadro`, `ComandaDaCozinha`, `MENSAGEM_*`).
Testes de origem: `adm/producao-comanda-relatorio.test.tsx` (só os `describe` de Produção e "Por item"),
`adm/compras.test.tsx`, `adm/compras-estoque.test.tsx`, `adm/cozinha.test.tsx`, `cozinha/imprimir-comanda.test.tsx`,
`dominio/compras*.test.ts`, `dominio/producao.test.ts`, `dominio/tarefas.test.ts`, `dominio/estoque.test.ts`,
`dominio/insumos*.test.ts`, `dominio/custos.test.ts`.
Fora desta parte: `Relatório`, a tela própria da cozinha (`/cozinha`, continua no sistema antigo até janeiro),
`cozinha/celular.test.tsx`.

**Repositórios e ramos:**
- Encomendas: worktree novo `C:\Users\regra\Downloads\encomendas\ramos\regramais-parte-3`, ramo `regramais-parte-3` a
  partir de `origin/main` (tarefa 1). Nunca copiar o `.env`.
- Regra+: `C:\dev\sistema-regra3`, ramo `encomendas-parte-3` (já criado a partir de `origin/master`) (tarefas 2–7).

## Global Constraints

- **Mesmo comportamento de hoje.** Cada tela faz exatamente o que a tela de origem faz (visões, marcações, faltas,
  compras, entradas, etapas, responsáveis, equipe, travas, mensagens). Na dúvida, a tela de origem manda. Nada de função nova.
- **Mesmos textos de hoje**, copiados literalmente. Texto que não existe hoje e precisar aparecer vai para a lista de
  aprovação da tarefa 8 — o implementador marca com o comentário `// TEXTO NOVO`.
- **Visual do Regra+:** seguir o `CLAUDE.md` do Regra+ — `FiltroDropdown` no lugar de todo `<select>`/`Seletor`,
  `InfoDica` para explicação, título só no cabeçalho (`src/lib/page-title.ts`), página `max-w-7xl px-4 md:px-8` sem
  `mx-auto`, sem `<h1>` no corpo, `ConfirmDialog` do Regra+ para confirmar, o toast das outras telas para aviso curto,
  `Dialog` do Regra+ no lugar de `Janela`. Caixa de seleção: o `Checkbox` do Regra+.
- **Papel `leitura`:** vê tudo, não vê nenhum botão, caixa ou seletor que grava; o servidor recusa de qualquer jeito.
- Rotas: `/encomendas/producao`, `/encomendas/compras`, `/encomendas/cozinha`, todas dentro do
  `<ProtectedRoute feature="encomendas"><LayoutDasEncomendas/>` que já existe. Os parâmetros de endereço de hoje
  continuam (`?visao=item` na produção, `?pedido=<id>` na cozinha, e os da cozinha de hoje).
- Links internos de hoje viram as rotas novas: `/adm/producao` → `/encomendas/producao`, `/adm/compras` →
  `/encomendas/compras`, `/adm/cozinha?pedido=` → `/encomendas/cozinha?pedido=`. Links para telas que ainda não vieram
  (`AREAS.insumos` "Registrar entrada primeiro", etc.) abrem `https://menu.festasalva.com.br/adm/insumos` em outra aba.
- Chaves de consulta sempre começando por `'encomendas'`; cada `invalidar*` de hoje vira um igual com as chaves novas
  (mesmo conjunto de chaves invalidadas).
- Nada de chaves no código; testes sem rede e sem dados reais. Regra+: `npm test`, `npm run typecheck` verdes e lint
  limpo nos arquivos tocados (testes pesados com `vi.setConfig({ testTimeout: 20_000 })`); Encomendas: `npm test` verde.
- Publicação só com o ok da dona, depois da prévia (tarefa 8). Encomendas primeiro, depois o Regra+.

## Review Focus

1. Duas pessoas na mesma comanda (a cozinha no sistema antigo e o ADM no Regra+): toda gravação vai pelo método do
   servidor de hoje (`tarefas.comecarEtapa` etc.), nunca gravando a partir de cópia velha; depois de gravar, invalida
   tarefas, comandas, equipe, estoque e pedidos (como `invalidarTarefas`) — teste na tarefa 6.
2. Erro de regra do servidor (falta no estoque, etapa já pronta, comanda incompleta, 409/400): a janela mostra a
   mensagem do servidor (`mensagemDaRegra`/`mensagemDoErro` de hoje), não a genérica, e não fecha — testes nas tarefas 5 e 6.
3. Impressão de Ordem de produção e Lista de compras: sai só o conteúdo, sem o menu e o topo do Regra+ — teste na tarefa 7.
4. Membro de leitura: nenhuma ação de gravar nas três telas (marcar falta, comprar, entrada, item manual, limpar,
   começar/concluir/cancelar etapa, responsável, nova pessoa/editar) — teste em cada tarefa de tela.
5. Clique rápido em "Por item" (a "piscada" de 16/10/2026): a caixa clicada fica marcada enquanto grava e as outras
   não apagam — teste na tarefa 4 (trazido da origem).

---

### Task 1: Encomendas — leitura das telas de produção

**Files:**
- Modify: `server/politica.ts`
- Test: `server/regramais-producao.test.ts` (montando `criarApp` como em `server/regramais-pedidos.test.ts`)

**Interfaces:**
- Produces: o papel `leitura` pode chamar, recebendo o mesmo que o ADM (`comoAdm`): `produtos.listar`,
  `receitas.listar`, `precos.obter`, `insumos.listar`, `preparos.listar`, `compras.listar`, `compras.faltas`,
  `tarefas.listar`, `tarefas.comandas`, `equipeDaCozinha.listar`, `planosDeEvento.listar`. As regras existentes de
  `anonimo` e `cozinha` desses métodos ficam como estão.

- [ ] **Step 1: Testes que falham:**
  - `leitura lê a produção`: cada um dos 11 métodos → 200 com os dados da loja ligada (o mesmo que o ADM recebe).
  - `leitura não grava`: `compras.adicionar`, `compras.adicionarManual`, `compras.comprar`, `compras.registrarEntrada`,
    `compras.limparComprados`, `tarefas.comecarEtapa`, `tarefas.concluirEtapa`, `tarefas.cancelar`,
    `tarefas.concluirComanda`, `tarefas.atribuirEtapa`, `equipeDaCozinha.salvar`, `estoque.lancar` → 403.
  - `ADM pela ponte grava`: `compras.adicionarManual` e `tarefas.atribuirEtapa` com `Bearer` de ADM → não 403.
  - a checagem estrita de `chaves-dos-metodos` continua verde.
- [ ] **Step 2: Rodar** `npx vitest run server/regramais-producao.test.ts` → falha.
- [ ] **Step 3: Implementar** as regras `leitura: comoAdm(grupo, metodo)`.
- [ ] **Step 4: Rodar** o arquivo e o `npm test` inteiro → verde.
- [ ] **Step 5: Commit** `feat(regramais): o membro de leitura vê a produção, as compras e a cozinha`.

### Task 2: Regra+ — domínio e consultas da produção

**Files:**
- Create: `src/encomendas/dominio/comandas.ts` (cópia literal) e `src/encomendas/dominio/cozinha.ts` (só os tipos
  `TarefaNoQuadro`, `ComandaDaCozinha`, `SituacaoDoPedidoDaTarefa`, `ResponsavelDaEtapa`, `DadosDaEtapa` e as constantes
  `MENSAGEM_*` de `dados/repositorios-cozinha.ts`, literais); qualquer outro módulo de domínio que as telas importem e
  ainda não esteja em `src/encomendas/dominio/`.
- Create: `src/encomendas/dados/consultas-da-producao.ts`
- Modify: `src/encomendas/dados/repositorio.ts` (chaves novas)
- Create: `src/test/encomendas-dominio-{compras,producao,tarefas,estoque,insumos,custos}.test.ts` — os testes de
  domínio das Encomendas desses módulos, copiados (os módulos já estão no Regra+ desde a parte 2; se algum teste
  falhar, parar e reportar — não mudar o módulo).
- Test: `src/test/encomendas-consultas-producao.test.tsx`

**Interfaces:**
- Produces, em `chavesDasEncomendas`: `produtos: ['encomendas','produtos']`, `receitas: ['encomendas','receitas']`,
  `precos: ['encomendas','precos']`, `insumos: ['encomendas','insumos']`, `preparos: ['encomendas','preparos']`,
  `movimentacoes: ['encomendas','movimentacoes']`, `listaDeCompras: ['encomendas','lista-de-compras']`,
  `faltas: ['encomendas','producao-faltas']`, `tarefas: ['encomendas','tarefas']`, `comandas: ['encomendas','comandas']`,
  `equipe: ['encomendas','equipe-da-cozinha']`, `planos: ['encomendas','planos-de-evento']` (a de pedidos já existe).
- Produces, em `consultas-da-producao.ts`, os mesmos ganchos de hoje com `chamarRepositorio`: `useProdutos()` (mesmo
  cálculo de custo de `dados/consultas.ts`), `usePrecos()`, `useReceitas()`, `useInsumos()`, `usePreparos()`,
  `useListaDeCompras()`, `useFaltasDaProducao()`, `useTarefas()`, `useComandas()`, `useEquipeDaCozinha()`,
  `usePlanosDeEvento()`, e `invalidarCompras(qc)`, `invalidarEstoque(qc)`, `invalidarTarefas(qc)` com o mesmo conjunto
  de chaves de hoje (em `invalidarTarefas`, "pedidos-adm" vira `chavesDasEncomendas.pedidos`).

- [ ] **Step 1: Testes que falham:** cada gancho chama `POST /api/repositorio` com o `{grupo, metodo}` certo;
  `useProdutos` devolve o custo calculado como na origem (um produto com receita, um `criadoNoAdm`);
  `invalidarTarefas` invalida tarefas, comandas, equipe, pedidos e o estoque (Review Focus 1); os testes de domínio copiados.
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** → verde; typecheck.
- [ ] **Step 5: Commit** `feat(encomendas): regras e consultas da produção no Regra+`.

### Task 3: Regra+ — peças comuns das telas de produção

**Files:**
- Create: `src/encomendas/telas/producao/tarefas-comum.tsx` (de `adm/tarefas-comum.tsx`: `quantidadeDaEtapa`,
  `rotuloDasUnidades`, `rotuloDoPedido`, `mensagemDaRegra`, `SeloDaTarefa`, `Vazio`, `Visoes`, `ListaDaBaixa`,
  `TabelaDaConferencia`), `src/encomendas/telas/producao/janela.tsx` (o equivalente de `Janela`/`RodapeDaJanela`/
  `ListaDeErros`/`AvisoDeSucesso`/`textoDoNumero` sobre o `Dialog` do Regra+, mesmos textos)
- Test: `src/test/encomendas-producao-comum.test.tsx`

**Interfaces:**
- Produces: os mesmos nomes e assinaturas das funções e componentes de origem listados acima (as telas das tarefas 4–6
  importam daqui); `TABELA` e `quantidadeDoIngrediente` (hoje exportados de `adm/producao.tsx` e usados em
  `compras.tsx`) ficam em `tarefas-comum.tsx`.

- [ ] **Step 1: Testes que falham:** `mensagemDaRegra` devolve a mensagem do servidor para um `ErroDasEncomendas` 400/403/409 e a padrão para os outros (Review Focus 2); `Visoes` marca a visão escolhida; a janela fecha no Cancelar e mostra `ListaDeErros`.
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar** (`ErroDeAcesso` da origem vira o `ErroDasEncomendas` com `status` 403).
- [ ] **Step 4: Rodar** → verde; typecheck, lint.
- [ ] **Step 5: Commit** `feat(encomendas): peças comuns das telas de produção`.

### Task 4: Regra+ — Ordem de produção

**Files:**
- Create: `src/pages/encomendas/ProducaoPage.tsx` e o que precisar em `src/encomendas/telas/producao/` (por pedido, por item, impressão)
- Test: `src/test/encomendas-producao-tela.test.tsx` — os `describe` "ADM: Produção" e "ADM: Ordem de produção
  'Por item'" de `adm/producao-comanda-relatorio.test.tsx` trazidos (mesmos casos e textos; só muda a montagem)

**Interfaces:**
- Consumes: tarefas 2 e 3; `useComandas` para o "Ver a comanda".
- Produces: `ProducaoPage` (default export) para `/encomendas/producao`.

- [ ] **Step 1: Testes que falham** (os trazidos, incluindo a "piscada" — Review Focus 5), mais: `leitura não marca` (sem caixas de falta, sem botões de gravar); "Ver a comanda" aponta para `/encomendas/cozinha?pedido=<id>`; o link da lista de compras aponta para `/encomendas/compras`.
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** → verde; typecheck, lint.
- [ ] **Step 5: Commit** `feat(encomendas): a ordem de produção no Regra+`.

### Task 5: Regra+ — Lista de compras

**Files:**
- Create: `src/pages/encomendas/ComprasPage.tsx` e `src/encomendas/telas/compras/` (tabela, `JanelaDeEntrada`,
  `JanelaDeItemManual`, `QuantidadeNaCelula`, `partePendente`, `mensagemDoErro` de `compras-janelas.tsx`)
- Test: `src/test/encomendas-compras-tela.test.tsx` — os casos de `adm/compras.test.tsx` e `adm/compras-estoque.test.tsx` trazidos

**Interfaces:**
- Consumes: tarefas 2 e 3 (`TABELA`, `quantidadeDoIngrediente`).
- Produces: `ComprasPage` (default export) para `/encomendas/compras`.

- [ ] **Step 1: Testes que falham** (os trazidos), mais: `leitura só vê` (sem Comprar, Desfazer, Entrada, Item manual, Limpar, Remover, Apagar); a entrada recusada pelo servidor mostra a mensagem dele e a janela fica aberta (Review Focus 2); o link de insumos abre `https://menu.festasalva.com.br/adm/insumos` em outra aba.
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar** (o `Seletor` da situação vira `FiltroDropdown`).
- [ ] **Step 4: Rodar** → verde; typecheck, lint.
- [ ] **Step 5: Commit** `feat(encomendas): a lista de compras no Regra+`.

### Task 6: Regra+ — Cozinha (comandas e equipe)

**Files:**
- Create: `src/pages/encomendas/CozinhaPage.tsx` e `src/encomendas/telas/cozinha/` (`QuadroDeComandas`, janelas da
  etapa — começar, concluir, cancelar, concluir comanda —, imprimir comanda, equipe da cozinha com nova pessoa/editar)
- Test: `src/test/encomendas-cozinha-tela.test.tsx` — os casos de `adm/cozinha.test.tsx` e `cozinha/imprimir-comanda.test.tsx` trazidos

**Interfaces:**
- Consumes: tarefas 2 e 3.
- Produces: `CozinhaPage` (default export) para `/encomendas/cozinha` (lê `?pedido=`).

- [ ] **Step 1: Testes que falham** (os trazidos), mais: `leitura só vê` (sem começar/concluir/cancelar, sem responsável, sem nova pessoa/editar, "Imprimir comanda" continua); `concluir etapa com falta no estoque` mostra a mensagem do servidor e não fecha; depois de concluir, as consultas de tarefas, comandas, equipe, estoque e pedidos são invalidadas (Review Focus 1).
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar** (o "Imprimir comanda" usa o portal de hoje; conferir que sai só a comanda dentro do Regra+).
- [ ] **Step 4: Rodar** → verde; typecheck, lint.
- [ ] **Step 5: Commit** `feat(encomendas): a cozinha (comandas e equipe) no Regra+`.

### Task 7: Regra+ — rotas, menu, títulos e impressão

**Files:**
- Modify: `src/App.tsx` (3 rotas, lazy), `src/components/Sidebar.tsx` (no grupo Encomendas, depois de Avaliações:
  "Ordem de produção", "Lista de compras", "Cozinha", com os ícones de hoje `ListChecks`, `ShoppingCart`, `Soup`),
  `src/lib/page-title.ts` (os mesmos três nomes), o menu e o topo do Regra+ com `print:hidden` (para o "Imprimir" de
  produção e compras sair sem eles)
- Test: `src/test/encomendas-menu.test.tsx` (já existe: ampliar)

**Interfaces:**
- Consumes: as páginas das tarefas 4–6.

- [ ] **Step 1: Testes que falham:** os três links no grupo com a liberação e nenhum sem ela; os três títulos; o menu e o topo têm `print:hidden` (Review Focus 3).
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** → verde; `npm test` inteiro, typecheck, lint.
- [ ] **Step 5: Commit** `feat(encomendas): produção, compras e cozinha no menu do Regra+`.

### Task 8: Prévia, textos e revisão

- [ ] Prévia com o servidor local das Encomendas e dados de mentira (como na parte 2): capturas das três telas no
  computador e no celular, em claro e escuro, e de uma impressão.
- [ ] Lista dos `// TEXTO NOVO` (se houver) para a dona aprovar.
- [ ] Revisão final do ramo inteiro (Encomendas e Regra+) e uma rodada de correções.
- [ ] Mostrar à dona; publicar só com o ok dela (Encomendas primeiro, depois Regra+), conferir o deploy e os endereços.

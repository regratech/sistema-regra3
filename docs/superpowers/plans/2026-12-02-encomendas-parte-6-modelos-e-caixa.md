# Encomendas no Regra+ — Parte 6: Modelos festa salva e Caixa de entrada — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a página "Modelos festa salva" (copiar produtos e receitas do catálogo) e a Caixa de entrada da loja (avisos do
Festa salva, avisos da loja e o sino) passam a existir na aba Encomendas do Regra+, pela ponte.

**Architecture:** igual às partes 2–5 (domínio copiado, chaves `'encomendas'`, telas com os componentes do Regra+), mas
estas telas falam com rotas próprias do servidor (`/api/nossos-modelos*`, `/api/produtos-festasalva/*`,
`/api/caixa-de-entrada*`) por `chamarEncomendas`, não pelo repositório. As fotos, os vídeos e os PDF são protegidos: o
navegador não manda o token numa `<img>`, então a tela pede o arquivo pela ponte.

**Tech Stack:** Regra+: React, react-router, @tanstack/react-query, shadcn, Vitest. Encomendas: Hono, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-17-encomendas-no-regramais-design.md` (§5.2, item 6). Planos anteriores, mesmo
padrão: `2026-11-23-encomendas-parte-4-produtos.md`, `2026-11-26-encomendas-parte-5-receitas-insumos.md`.

**Fonte do comportamento (`C:\Users\regra\Downloads\encomendas\sistema\src\`):** `adm/nossos-modelos.tsx` (só o ramo da
loja), `adm/modelo-do-festa-salva.tsx`, `adm/produtos-festasalva.tsx`, `dados/nossos-modelos.ts`,
`dados/produtos-festasalva.ts`, `adm/caixa-de-entrada.tsx`, `dados/caixa-de-entrada.ts`, `adm/anexos-do-aviso.tsx` (só
`AnexosDoAviso`). Testes: `adm/nossos-modelos.test.tsx`, `adm/abrir-modelos.test.tsx`, `adm/caixa-de-entrada.test.tsx`,
`adm/anexos-do-aviso.test.tsx`, e os de domínio dos módulos que vierem.

**Fora desta parte (é a parte 8, Administração geral):** tudo de `gestao` e de `dados.regra3` (`NoRegra3`,
`ComoAsLojasVeem`, `EventosNoRegra3`, Oferecer, `AvisarAsLojas`), `JanelaDeCompartilhar`, Novo aviso, Novidades,
`EscolhaDosAnexos`. Desde 12/11 o servidor devolve `regra3: false` para toda loja, a Regra 3 inclusive.

## Global Constraints

- **Mesmo comportamento e mesmos textos de hoje**, copiados literalmente. Texto que não existe hoje leva `// TEXTO NOVO`.
- O nome da página é a constante `NOME_DOS_MODELOS` ("Modelos festa salva").
- **Visual do Regra+** (`CLAUDE.md`): título só no cabeçalho, sem `<h1>`, `max-w-7xl px-4 md:px-8` sem `mx-auto`, nunca
  `bg-accent` com `text-primary`, janelas sem rolagem lateral e com rodapé cobrindo o conteúdo.
- **Papel `leitura`:** vê as duas telas; não copia, não exclui, não atualiza e **não marca nada como lido** (a marca é da
  loja). Sem as caixinhas, "Copiar…", "Adicionar todos…", "Atualizar…", "Marcar todas como lidas". O servidor recusa de
  qualquer jeito. Papel ainda carregando vale como leitura.
- Chaves de consulta: `['encomendas','nossos-modelos']`, `['encomendas','modelo-do-festa-salva', item, id]`,
  `['encomendas','caixa-de-entrada']`. Onde a origem invalida tudo, invalidar `['encomendas']` menos a `entrada`.
- Links `/adm/...` viram `/encomendas/...`.
- Testes sem rede e sem dados reais; servidores de mentira com a forma real das rotas (`server/app.ts`,
  `server/plataforma.ts`, `server/caixa-de-entrada.ts`).
- Regra+: typecheck, lint dos arquivos tocados e testes verdes. Encomendas: `npm test`, `npm run build:api` e
  `npm run build` verdes (o `build` confere os tipos dos testes; foi o que travou a publicação da parte 5).
- Publicação só com o ok da dona, Encomendas primeiro.

## Review Focus

1. Marcas de lido pendentes quando a conta ou a loja muda na mesma aba: nunca são gravadas na outra loja — tarefa 2.
2. Copiar ou atualizar um modelo: Produtos, Receitas, Insumos e Embalagens abertos no Regra+ são relidos — tarefas 3 e 4.
3. Excluir um produto copiado com encomenda em aberto: ele fica, com o aviso de hoje, e os outros saem — tarefa 3.
4. Foto, vídeo ou PDF que não carrega (sem permissão, apagado): a tela continua e o resto do aviso aparece — tarefa 4.
5. Membro de leitura: abrir um aviso não manda `POST /lidas` — tarefa 4.

---

### Task 1: Encomendas — a leitura e os arquivos pela ponte

**Files:** Modify `server/app.ts`; Test `server/regramais-modelos-e-caixa.test.ts`

**Interfaces — Produces:**
- `leitura` recebe o mesmo que o ADM em `GET /api/nossos-modelos`, `/nossos-modelos/produtos/:id`,
  `/nossos-modelos/receitas/:id`, `/nossos-modelos/midia/:produto/:midia`, `/caixa-de-entrada`,
  `/caixa-de-entrada/anexos/:aviso/:anexo`. Nenhuma gravação nova.
- As duas rotas de arquivo aceitam `?endereco=1`: depois das mesmas conferências, respondem JSON `{ url: string | null }`
  (`url` = o endereço assinado; `null` sem `fonte.enderecoDoArquivo`) com `Cache-Control: private, no-store`. Sem o
  parâmetro, nada muda. (Para o `<video>` tocar aos pedaços sem o token.)

- [ ] Testes que falham: leitura lê os seis iguais ao ADM; leitura recebe 403 em `produtos-festasalva/importar`,
  `/excluir`, `nossos-modelos/receitas/copiar`, `caixa-de-entrada/lidas`, `/atualizar`, `/copiar`; ADM pela ponte copia um
  produto e marca como lido **na loja do vínculo**, nunca em outra; `?endereco=1` com e sem endereço assinado; aviso para
  outra loja dá 404 no anexo, também com `?endereco=1`.
- [ ] Implementar (uma função `doAdmOuDaLeitura(c)` ao lado de `doAdmDeOutroBuffet`, com a mesma recusa da biblioteca).
- [ ] `npm test`, `npm run build:api`, `npm run build` verdes; commit
  `feat(regramais): modelos festa salva e caixa de entrada pela ponte`.

### Task 2: Regra+ — domínio, dados e arquivos protegidos

**Files:**
- Create em `src/encomendas/dominio/` (cópia literal, só os imports mudam, com os testes): `caixa-de-entrada`,
  `anexos-do-aviso`, `modelos-para-ver`, `eventos-dos-modelos` e o que eles importarem
- Create `src/encomendas/dados/nossos-modelos.ts`, `src/encomendas/dados/caixa-de-entrada.ts`
- Modify `src/encomendas/dados/midias.ts`
- Test `src/test/encomendas-modelos-e-caixa-dados.test.tsx`

**Interfaces — Produces:**
- `nossos-modelos.ts`: os tipos `NossosModelos`, `ProdutoDosModelos`, `ReceitaDosModelos`, `EventoDosModelosNaTela`;
  funções `listarModelos()`, `copiarProdutos(ids)`, `excluirProdutos(ids): Promise<{ mantidos: string[] }>`,
  `copiarReceitas(ids)`, `verProduto(id)`, `verReceita(id)` com os mesmos caminhos e corpos da origem;
  `useNossosModelos()`; `relerAsEncomendas(qc)` (invalida `['encomendas']` menos `entrada`).
- `caixa-de-entrada.ts`: `lerCaixa()`, `marcarComoLidas(ids, { aoSair? })`, `marcarTodas()`, `atualizarModelo(id)`,
  `copiarModelo(id)`; `useCaixaDeEntrada(ligada)` (relê a cada 60 s, já com as marcas pendentes); e a fila das marcas da
  origem (`lidasAGravar`, espera de 2 s, uma gravação só, falhou volta para a fila) **presa à conta e ao id da loja da
  entrada**: trocou uma ou outra, a fila velha é esquecida (Review Focus 1).
- `midias.ts`: `useArquivoProtegido(caminho): { url?: string; falhou: boolean }` — pede `<caminho>?endereco=1`; com
  `url`, usa; com `null`, busca o arquivo com o token e vira `blob:` (liberado ao desmontar); e
  `baixarArquivoProtegido(caminho, nome): Promise<void>`.

- [ ] Testes que falham: cada função com o caminho, o método e o corpo da origem; a fila junta duas marcas numa gravação,
  volta na falha e não grava na loja nova; `useArquivoProtegido` nos três casos (endereço, blob, recusa).
- [ ] Implementar; typecheck, lint; commit `feat(encomendas): dados dos modelos e da caixa de entrada no Regra+`.

### Task 3: Regra+ — Modelos festa salva

**Files:**
- Create `src/pages/encomendas/ModelosPage.tsx` (default) e `src/encomendas/telas/modelos/` (a página com as três abas e
  `?aba=`, `ListaParaCopiar`, `EventoParaCopiar`, `AbrirModelo`, `JanelaDoModelo`, e um `.ts` de regras: `copiaDoProduto`,
  `copiaDaReceita`, avisos)
- Test `src/test/encomendas-modelos-tela.test.tsx` — os casos da loja de `nossos-modelos.test.tsx` e os de Modelos de
  `abrir-modelos.test.tsx`

**Interfaces — Consumes:** tarefa 2; `AbasDasSecoes`, `PilulasDeCategoria`, `ContagemDaSelecao`, `JanelaDoProduto`,
`semAcento` de `telas/produtos`. **Produces:** `AbrirModelo({ aberto: { item, id, noBuffet }, aoFechar })` (sem `regra3`).

- [ ] Testes que falham: os trazidos; mais Review Focus 2 e 3; a cópia abre a janela do produto ou vai para
  `/encomendas/receitas/:id`; a leitura vê as listas e abre os itens, sem nada que grava.
- [ ] Implementar; typecheck, lint; commit `feat(encomendas): Modelos festa salva no Regra+`.

### Task 4: Regra+ — Caixa de entrada e o sino

**Files:**
- Create `src/pages/encomendas/CaixaDeEntradaPage.tsx` (default) e `src/encomendas/telas/caixa/` (a página com as duas
  abas, a lista dos avisos, `AcaoDoModelo`, `AtualizarModelo`, a lista da loja, `AnexosDoAviso`, `SinoDaCaixa`)
- Test `src/test/encomendas-caixa-tela.test.tsx` — os casos da loja de `caixa-de-entrada.test.tsx`, os de `AnexosDoAviso`
  de `anexos-do-aviso.test.tsx` e os da caixa de `abrir-modelos.test.tsx`

**Interfaces — Consumes:** tarefas 2 e 3 (`AbrirModelo`). **Produces:** `SinoDaCaixa({ className })` (default export do
arquivo dele, para ser carregado só quando preciso), link para `/encomendas/caixa-de-entrada`.

- Para quem é da plataforma na loja Regra 3 (`entrada.plataforma` e `loja.id === '00000000-0000-4000-8000-000000000001'`),
  a aba "Festa salva" mostra a dica de hoje, com o link para `https://menu.festasalva.com.br/adm/geral/avisos` em outra
  aba (a parte 8 traz essa tela).
- [ ] Testes que falham: os trazidos; mais Review Focus 2, 4 e 5; "Minha loja" leva a `/encomendas/pedidos/:id` e
  `/encomendas/produtos/:id`; a leitura não vê "Marcar todas", "Copiar" nem "Atualizar".
- [ ] Implementar; typecheck, lint; commit `feat(encomendas): a caixa de entrada da loja no Regra+`.

### Task 5: Regra+ — rotas, menu, sino e links

**Files:**
- Modify `src/App.tsx` (`/encomendas/modelos`, `/encomendas/caixa-de-entrada`), `src/lib/menu.ts` ("Modelos festa salva",
  ícone `LibraryBig`, antes de "Produtos" no grupo Encomendas), `src/lib/page-title.ts`, `src/components/Sidebar.tsx` (o
  sino ao lado do `AtalhoAgenda`, no celular e no computador, **só nas telas `/encomendas`**, com `lazy`, só com
  `pode('encomendas')` e com a entrada lida)
- Modify `telas/produtos/ver-em-nossos-modelos.tsx` e `produtos-regras.ts`: link do app para `/encomendas/modelos?aba=…`,
  agora também para a leitura
- Test `src/test/encomendas-menu.test.tsx`, `src/test/menu-abas.test.ts` (ampliar), `src/test/encomendas-rotas-dos-modelos.test.tsx`

- [ ] Testes que falham: o item do menu com e sem a liberação; as duas rotas e os títulos ("Modelos festa salva", "Caixa
  de entrada"); o sino com o número nas telas das Encomendas e ausente fora delas (e sem nenhum pedido ao servidor das
  Encomendas fora delas); nenhum `menu.festasalva.com.br/adm/nossos-modelos` sobra em `src/encomendas`.
- [ ] Implementar; `npm test` inteiro, typecheck, lint; commit `feat(encomendas): modelos e caixa de entrada no menu do Regra+`.

### Task 6: Prévia e revisão

- [ ] Prévia com dados de mentira na forma real do servidor: as três abas dos modelos, a janela de um produto, a caixa nas
  duas abas, um aviso com anexos, o sino; computador e celular; leitura.
- [ ] Revisão final dos dois ramos e uma rodada de correções; lista dos `// TEXTO NOVO`.
- [ ] Mostrar à dona; publicar só com o ok dela.

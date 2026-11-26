# Encomendas no Regra+ — Parte 5: Receitas, Insumos e Preparos — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** as telas de Receitas (lista, receita, nova/editar, passo a passo), Insumos (com a contagem de estoque e o
"Não uso"), Preparos prontos e o "Importar planilha" das Encomendas passam a existir na aba Encomendas do Regra+, com
o visual do Regra+, lendo e gravando no servidor das Encomendas pela ponte.

**Architecture:** igual às partes 2–4 (`chamarRepositorio`, domínio copiado, chaves `'encomendas'`, telas refeitas com
os componentes do Regra+). Esta parte não tem fotos. O importador lê e gera o `.xlsx` com a mesma biblioteca da origem
(`exceljs`, carregada só ao abrir a janela). Ao fim, os links "para o endereço de sempre" das partes 3 e 4 que vão para
Receitas e Insumos passam a ir para as telas novas, e o "Importar planilha" de Produtos passa a abrir a janela nova.
Comportamento, regras e textos **os mesmos de hoje**.

**Tech Stack:** Regra+: React, react-router, @tanstack/react-query, shadcn, Vitest; `exceljs` (nova, a mesma versão da
origem). Encomendas: Hono, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-17-encomendas-no-regramais-design.md` (§5.2, item 5 "Receitas, Insumos (com a
contagem de estoque e o 'Não uso') e Preparos"). Planos anteriores, mesmo padrão: `2026-11-19-encomendas-parte-3-producao.md`,
`2026-11-23-encomendas-parte-4-produtos.md`.

**Fonte do comportamento (Encomendas, `C:\Users\regra\Downloads\encomendas\sistema\src\`):**
Receitas — `adm/receitas.tsx`, `adm/receitas-em-lote.tsx`, `adm/excluir-receita.tsx`, `adm/receita.tsx`,
`adm/passo-a-passo.tsx`, `adm/tabela-de-ingredientes.tsx`, `adm/formulario-receita.tsx`, `adm/ficha-da-receita-nova.tsx`.
Insumos — `adm/insumos.tsx`, `adm/janela-do-insumo.tsx`, `adm/formulario-insumo.tsx`, `adm/inventario.tsx`,
`adm/inventario-na-tela.ts`, e o que falta de `adm/estoque-comum.tsx` (lançamentos, `ESTILO_DO_LANCAMENTO`, selos,
`Dado`, rótulos). Preparos — `adm/preparos.tsx`. Importar — `adm/importar-planilha.tsx`, `adm/botao-importar-planilha.tsx`,
`lib/planilha-de-importacao.ts`. Consultas — `dados/consultas-estoque.ts` (`useMovimentacoes`, `useCadastro`).
Testes de origem: `adm/receitas.test.tsx`, `adm/receitas-novas.test.tsx`, `adm/receitas-passos-e-escala.test.tsx`,
`adm/receitas-excluir-e-categoria.test.tsx`, os casos de Receitas de `adm/produtos-festasalva.test.tsx` e de
`adm/festa-salva-lote-e-categorias.test.tsx`, `adm/insumos.test.tsx`, `adm/insumos-nao-uso.test.tsx`,
`adm/inventario.test.tsx`, `adm/preparos-e-movimentacoes.test.tsx`, `adm/importar-planilha.test.tsx`,
`adm/celular-estoque-e-receitas.test.tsx`, e os testes de domínio dos módulos que vierem.
Fora desta parte: o **modo biblioteca** (`useNaBiblioteca`, `AvisarAsLojas`, a oferta de receitas em
`criarNossosModelos` — parte 8: no Regra+ a tela é sempre a da loja); Nossos modelos (parte 6: "Ver em Nossos modelos"
continua no endereço de sempre e escondido para a leitura, como na parte 4).

**Repositórios e ramos:**
- Encomendas: worktree novo `C:\Users\regra\Downloads\encomendas\ramos\regramais-parte-5`, ramo `regramais-parte-5` a
  partir de `origin/main` (tarefa 1). Nunca copiar o `.env`.
- Regra+: `C:\dev\sistema-regra3`, ramo `encomendas-parte-5` (já criado a partir de `origin/master`) (tarefas 2–9).

## Global Constraints

- **Mesmo comportamento de hoje.** Cada tela faz exatamente o que a tela de origem faz (abas, busca, pílulas, seleção
  e ações em lote, excluir com o motivo, ficha e custos, escala, passos, insumos com saldo, alertas, "Não uso",
  lançamentos de entrada/perda/ajuste, contagem de estoque só para o ADM com o motivo "Inventário", preparos com
  produção e baixa, histórico de movimentações, importação com prévia). Na dúvida, a tela de origem manda. Nada de
  função nova.
- **Mesmos textos de hoje**, copiados literalmente. Texto que não existe hoje vai para a lista da tarefa 10, marcado com
  `// TEXTO NOVO`.
- **Visual do Regra+:** `CLAUDE.md` do Regra+ — `FiltroDropdown` no lugar de `<select>`/`Seletor` (com `id`, `ariaLabel`
  e `disabled` por opção quando a origem usa), `InfoDica`, título só no cabeçalho, `max-w-7xl px-4 md:px-8` sem
  `mx-auto`, sem `<h1>`, `ConfirmDialog`, `Dialog` e `Checkbox` do Regra+. Nunca `bg-accent` com `text-primary`.
  Janelas sem rolagem lateral e com rodapé cobrindo o conteúdo, no computador e no celular (lição da parte 4).
- **Papel `leitura`:** vê tudo, não vê nada que grava (sem caixas de seleção, ações em lote, Nova receita, Editar,
  Excluir, Salvar, lançamentos, contagem, "Não uso", produzir, Importar planilha); o servidor recusa de qualquer jeito.
- Rotas: `/encomendas/receitas`, `/encomendas/receitas/nova`, `/encomendas/receitas/:id`,
  `/encomendas/receitas/:id/editar`, `/encomendas/insumos`, `/encomendas/preparos`, dentro do
  `<ProtectedRoute feature="encomendas"><LayoutDasEncomendas/>`; os parâmetros de endereço de hoje continuam.
- Links internos de hoje: `/adm/receitas...` → `/encomendas/receitas...`, `/adm/insumos` → `/encomendas/insumos`,
  `/adm/preparos` → `/encomendas/preparos`, `/adm/produtos...` → `/encomendas/produtos...`.
- Chaves de consulta sempre começando por `'encomendas'`; cada `invalidar*` com o mesmo conjunto de chaves da origem.
- Testes sem rede e sem dados reais; os servidores de mentira devolvem **a forma real** do repositório das Encomendas
  (`src/dados/repositorios.ts` da origem), nunca a forma que a tela espera (lição da parte 4). Testes da leitura esperam
  a entrada assentar (`esperarOPapel`). Regra+: `npm test`, `npm run typecheck` verdes, lint limpo nos arquivos tocados;
  Encomendas: `npm test` verde.
- Publicação só com o ok da dona, depois da prévia (tarefa 10). Encomendas primeiro, depois o Regra+.

## Review Focus

1. Receita usada por um produto: excluir (uma ou em lote) recusa com o motivo de sempre e não apaga nada; a outra sai —
   teste na tarefa 3.
2. Contagem de estoque e lançamentos: o saldo e os alertas da Lista de compras mudam depois de gravar (as chaves de
   estoque e de compras são invalidadas juntas, como `invalidarEstoque` da origem) — testes nas tarefas 6 e 7.
3. Editar uma receita enquanto outra pessoa mexe nela (no sistema antigo): salvar relê do servidor e grava pelo método
   de hoje; sair com mudanças avisa nos links do app — teste na tarefa 5.
4. Planilha com erro (aba faltando coluna, linha inválida, arquivo errado): a prévia mostra os erros com os textos de
   hoje e nada é gravado até confirmar — teste na tarefa 8.
5. Membro de leitura: nenhuma ação de gravar nas telas desta parte — teste em cada tarefa de tela.

---

### Task 1: Encomendas — leitura das receitas, insumos e preparos

**Files:**
- Modify: `server/politica.ts`; `server/politica-matriz.test.ts` (ampliar a lista da leitura)
- Test: `server/regramais-estoque.test.ts` (como `server/regramais-produtos.test.ts`)

**Interfaces:**
- Produces: o papel `leitura` pode chamar `estoque.movimentacoes` e `insumos.usos` recebendo o mesmo que o ADM
  (`comoAdm`); `receitas.listar`, `insumos.listar`, `preparos.listar`, `categorias.listar`, `precos.obter`,
  `fornecedores.listar` já respondem (conferir no teste). Nenhuma gravação nova para a leitura.

- [ ] **Step 1: Testes que falham:** `leitura lê o estoque` (os métodos acima, iguais ao ADM); `leitura não grava`: `receitas.criar`, `receitas.salvar`, `receitas.excluir`, `insumos.salvar`, `insumos.excluir`, `insumos.definirAtivo`, `preparos.salvar`, `preparos.excluir`, `preparos.definirAtivo`, `preparos.produzir`, `estoque.lancar`, `estoque.inventario`, `compras.adicionarFaltasDaReceita`, `importacao.aplicarInsumos`, `importacao.aplicarEstoque`, `importacao.aplicarReceitas`, `importacao.aplicarProdutos` → 403; ADM pela ponte grava `estoque.lancar` (e o saldo muda).
- [ ] **Step 2: Rodar** `npx vitest run server/regramais-estoque.test.ts` → falha.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** o arquivo e o `npm test` inteiro → verde.
- [ ] **Step 5: Commit** `feat(regramais): o membro de leitura vê as receitas, os insumos e os preparos`.

### Task 2: Regra+ — domínio, consultas e peças comuns do estoque

**Files:**
- Create: em `src/encomendas/dominio/`, cópia literal de cada módulo que as telas desta parte importam e ainda não está
  lá (ex.: `inventario`, `importacao*`, `passos`, `escala` — conferir pelos imports), com os testes de domínio de origem
- Create: `src/encomendas/dados/consultas-do-estoque.ts`
- Create: `src/encomendas/telas/estoque/` — o restante de `adm/estoque-comum.tsx` (`SeloDoEstoque`, `SeloNaoUso`, `Dado`,
  `ROTULO_DO_TIPO`, `ROTULO_DA_ACAO`, `rotuloDaOrigem`, `dataEHora`, `quantidadeComUnidade`, `quantidadeComSinal`,
  `LANCAMENTOS_MANUAIS`, `ESTILO_DO_LANCAMENTO`, a janela de lançamento) e `adm/tabela-de-ingredientes.tsx`
- Test: `src/test/encomendas-estoque-comum.test.tsx`, `src/test/encomendas-consultas-estoque.test.tsx`

**Interfaces:**
- Consumes: `Janela`, `RodapeDaJanela`, `ListaDeErros`, `AvisoDeSucesso` (`telas/producao/janela`), `textoDoNumero`
  (`telas/producao/janela-texto`), `mensagemDaRegra` (`telas/producao/regras-da-producao`), `useInsumos`, `usePreparos`,
  `useReceitas`, `invalidarEstoque` (`dados/consultas-da-producao`) — reusar, não copiar.
- Produces: em `consultas-do-estoque.ts`, `useMovimentacoes(filtro?: { alvo: AlvoDoEstoque; alvoId: string }, ligada = true)`
  com a chave `['encomendas','movimentacoes', alvo ?? 'tudo', alvoId ?? 'tudo']` e `useCadastro()` como na origem;
  nas peças comuns, os mesmos nomes e assinaturas de origem (componentes em `.tsx`, funções e constantes em `.ts` de
  nome diferente).

- [ ] **Step 1: Testes que falham:** `useMovimentacoes` chama `estoque.movimentacoes` com o filtro e a chave certa; `useCadastro` junta insumos, preparos e receitas; `quantidadeComSinal(-2,'kg')` = "−2 kg"; a janela de lançamento grava `estoque.lancar` com os argumentos de origem e invalida o estoque (Review Focus 2); os testes de domínio copiados passam (se algum falhar com o módulo intacto, parar e reportar).
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** → verde; typecheck, lint.
- [ ] **Step 5: Commit** `feat(encomendas): consultas e peças comuns do estoque no Regra+`.

### Task 3: Regra+ — lista de Receitas

**Files:**
- Create: `src/pages/encomendas/ReceitasPage.tsx` e `src/encomendas/telas/receitas/` (lista com as abas "Minhas
  receitas"/"Receitas Festa salva", busca, pílulas, seleção e ações em lote, `ExcluirReceita`, `VerEmNossosModelos`)
- Test: `src/test/encomendas-receitas-tela.test.tsx` — os casos de `adm/receitas.test.tsx` (lista),
  `adm/receitas-excluir-e-categoria.test.tsx`, e os de Receitas de `adm/produtos-festasalva.test.tsx` e
  `adm/festa-salva-lote-e-categorias.test.tsx`

**Interfaces:**
- Consumes: tarefa 2; `BarraDaSelecao`, `PilulasDeCategoria`, `AbasDasSecoes` (`telas/produtos/`); `ehRegra3` pela
  regra da parte 4 (`loja.id === '00000000-0000-4000-8000-000000000001'`); `VerEmNossosModelos` da parte 4.
- Produces: `ReceitasPage` (default) para `/encomendas/receitas`; links de cada receita para `/encomendas/receitas/:id`.

- [ ] **Step 1: Testes que falham** (os trazidos), mais: excluir em lote uma receita ligada a produto recusa com o motivo de sempre e mantém a outra (Review Focus 1); `leitura só vê` (sem caixas, ações em lote, Nova receita, Importar planilha, Ver em Nossos modelos).
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar** (o botão "Importar planilha" desta tela fica como um ponto único `aoImportar` que a tarefa 8 liga; até lá abre `https://menu.festasalva.com.br/adm/receitas` em outra aba).
- [ ] **Step 4: Rodar** → verde; typecheck, lint.
- [ ] **Step 5: Commit** `feat(encomendas): a lista de receitas no Regra+`.

### Task 4: Regra+ — a Receita (página, escala e passo a passo)

**Files:**
- Create: `src/pages/encomendas/ReceitaPage.tsx` e, em `src/encomendas/telas/receitas/`, `receita.tsx`, `passo-a-passo.tsx`
- Test: `src/test/encomendas-receita-tela.test.tsx` — os casos de página de `adm/receitas.test.tsx` e os de `adm/receitas-passos-e-escala.test.tsx`

**Interfaces:**
- Consumes: tarefas 2 e 3 (`TabelaDeIngredientes`); `invalidarCustos` (`dados/consultas-dos-produtos`).
- Produces: `ReceitaPage` (default) para `/encomendas/receitas/:id`; link "Editar" para `/encomendas/receitas/:id/editar`.

- [ ] **Step 1: Testes que falham** (os trazidos), mais: `leitura só vê` (sem Editar, sem gravar passos, sem "faltas na lista de compras"); "adicionar as faltas" grava `compras.adicionarFaltasDaReceita` e invalida as compras.
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** → verde; typecheck, lint.
- [ ] **Step 5: Commit** `feat(encomendas): a receita (página, escala e passos) no Regra+`.

### Task 5: Regra+ — Nova receita e Editar receita

**Files:**
- Create: `src/pages/encomendas/FormularioDaReceitaPage.tsx` e, em `src/encomendas/telas/receitas/`,
  `formulario-receita.tsx`, `ficha-da-receita-nova.tsx`
- Test: `src/test/encomendas-receita-formulario-tela.test.tsx` — os casos de `adm/receitas-novas.test.tsx`

**Interfaces:**
- Consumes: tarefas 2–4.
- Produces: `FormularioDaReceitaPage` (default) para `/encomendas/receitas/nova` e `/encomendas/receitas/:id/editar`.

- [ ] **Step 1: Testes que falham** (os trazidos), mais: salvar relê a receita do servidor antes de gravar e o aviso de sair funciona nos links do app (Review Focus 3); a leitura que abrir o endereço de editar vê os campos só de leitura e sem Salvar.
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** → verde; typecheck, lint.
- [ ] **Step 5: Commit** `feat(encomendas): nova receita e editar receita no Regra+`.

### Task 6: Regra+ — Insumos (com a contagem e o "Não uso")

**Files:**
- Create: `src/pages/encomendas/InsumosPage.tsx` e `src/encomendas/telas/insumos/` (lista, `JanelaDoInsumo` com o
  histórico e os usos, `FormularioInsumo`, a contagem de estoque de `adm/inventario.tsx`, o "Não uso")
- Test: `src/test/encomendas-insumos-tela.test.tsx` — os casos de `adm/insumos.test.tsx`, `adm/insumos-nao-uso.test.tsx`,
  `adm/inventario.test.tsx` e os de Insumos de `adm/celular-estoque-e-receitas.test.tsx`

**Interfaces:**
- Consumes: tarefa 2 (peças do estoque, `useMovimentacoes`).
- Produces: `InsumosPage` (default) para `/encomendas/insumos`.

- [ ] **Step 1: Testes que falham** (os trazidos), mais: a contagem grava `estoque.inventario` com o motivo "Inventário" e o saldo e os alertas da Lista de compras são relidos (Review Focus 2); `leitura só vê` (sem lançamentos, contagem, Novo insumo, Editar, Excluir, "Não uso", Importar planilha).
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar** ("Importar planilha" como ponto único `aoImportar`, como na tarefa 3).
- [ ] **Step 4: Rodar** → verde; typecheck, lint.
- [ ] **Step 5: Commit** `feat(encomendas): os insumos no Regra+`.

### Task 7: Regra+ — Preparos prontos

**Files:**
- Create: `src/pages/encomendas/PreparosPage.tsx` e `src/encomendas/telas/preparos/`
- Test: `src/test/encomendas-preparos-tela.test.tsx` — os casos de `adm/preparos-e-movimentacoes.test.tsx` e os de Preparos de `adm/celular-estoque-e-receitas.test.tsx`

**Interfaces:**
- Consumes: tarefa 2.
- Produces: `PreparosPage` (default) para `/encomendas/preparos`.

- [ ] **Step 1: Testes que falham** (os trazidos), mais: produzir grava `preparos.produzir`, baixa os insumos e invalida o estoque e as compras (Review Focus 2); a falta de insumo mostra a mensagem do servidor e a janela fica aberta; `leitura só vê` (sem produzir, lançar, Editar, Excluir, ativar).
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** → verde; typecheck, lint.
- [ ] **Step 5: Commit** `feat(encomendas): os preparos prontos no Regra+`.

### Task 8: Regra+ — Importar planilha

**Files:**
- Modify: `package.json` (`exceljs` na versão de `C:\Users\regra\Downloads\encomendas\sistema\package.json`)
- Create: `src/encomendas/telas/importar/` (`ImportarPlanilha`, `BotaoImportarPlanilha`) e `src/encomendas/lib/planilha-de-importacao.ts`
  (cópia literal, carregada por `import()` dinâmico como na origem)
- Modify: as telas de Produtos (parte 4), Receitas (tarefa 3) e Insumos (tarefa 6), trocando o link do endereço de
  sempre pelo botão novo (`tipos` iguais aos de origem em cada tela)
- Test: `src/test/encomendas-importar-tela.test.tsx` — os casos de `adm/importar-planilha.test.tsx`

**Interfaces:**
- Consumes: tarefas 2, 3, 6; a lista de Produtos da parte 4.
- Produces: `BotaoImportarPlanilha({ tipos })` com a assinatura de origem.

- [ ] **Step 1: Testes que falham** (os trazidos), mais: planilha com coluna obrigatória faltando, linha inválida e arquivo que não é `.xlsx`/`.csv` mostram os erros de hoje e nada é gravado até confirmar (Review Focus 4); confirmar grava os `importacao.aplicar*` de origem e invalida as mesmas chaves; o botão não aparece para a leitura; `exceljs` só é carregado ao escolher o arquivo ou baixar o modelo.
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** → verde; typecheck, lint.
- [ ] **Step 5: Commit** `feat(encomendas): importar planilha no Regra+`.

### Task 9: Regra+ — rotas, menu, títulos e links

**Files:**
- Modify: `src/App.tsx` (6 rotas, lazy), `src/components/Sidebar.tsx` (no grupo Encomendas, depois de Embalagens:
  "Receitas" com `BookOpen`, "Insumos" com `Wheat`, "Preparos prontos" com `CookingPot`), `src/lib/page-title.ts`
  ("Receitas", "Nova receita"/"Editar receita" se a origem tiver, senão "Receitas"; "Insumos"; "Preparos prontos")
- Modify: os links "endereço de sempre" das partes 3 e 4 que vão para receitas, insumos ou preparos (grep
  `menu.festasalva.com.br/adm/receitas`, `/adm/insumos`, `/adm/preparos` em `src/encomendas`) para as rotas novas, sem `target="_blank"`
- Test: `src/test/encomendas-menu.test.tsx` (ampliar) e `src/test/encomendas-rotas-do-estoque.test.tsx`

- [ ] **Step 1: Testes que falham:** os três links com a liberação e nenhum sem ela; o grupo nasce aberto nas seis rotas; os títulos; cada rota renderiza a página de verdade; nenhum link para `menu.festasalva.com.br/adm/(receitas|insumos|preparos)` sobra em `src/encomendas`.
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** → verde; `npm test` inteiro, typecheck, lint.
- [ ] **Step 5: Commit** `feat(encomendas): receitas, insumos e preparos no menu do Regra+`.

### Task 10: Prévia, textos e revisão

- [ ] Prévia com dados de mentira **na forma real do servidor** (o arnês descartável das partes 2–4): Receitas nas duas
  abas, a receita com a escala, o passo a passo, Nova receita, Insumos com a janela, a contagem, Preparos produzindo, a
  janela de importação com a prévia e com erros; computador e celular (janelas medidas sem rolagem lateral); o papel leitura.
- [ ] Lista dos `// TEXTO NOVO` (se houver) para a dona aprovar.
- [ ] Revisão final do ramo inteiro (Encomendas e Regra+) e uma rodada de correções.
- [ ] Mostrar à dona; publicar só com o ok dela (Encomendas primeiro, depois Regra+), conferir o deploy e os endereços.

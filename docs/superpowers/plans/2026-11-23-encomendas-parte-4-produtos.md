# Encomendas no Regra+ — Parte 4: Produtos e Embalagens — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** as telas de Produtos (lista, abas, categorias, novo produto, janela e página do produto) e de Embalagens das
Encomendas passam a existir na aba Encomendas do Regra+, com o visual do Regra+, lendo e gravando no servidor das
Encomendas pela ponte, incluindo as fotos.

**Architecture:** igual às partes 2 e 3 (`chamarRepositorio`, domínio copiado, chaves começando por `'encomendas'`).
Novo nesta parte: as **fotos**. O cliente do repositório do Regra+ passa a fazer o que o `src/dados/remotos.ts` das
Encomendas faz — subir cada data URL dos argumentos pelo `POST /api/envios` + `PUT` no endereço assinado, trocando-a
por `envio:<id>`, e reescrever os endereços `/api/midia/...` das respostas para o endereço completo da loja (a foto do
produto é pública e acha a loja pelo caminho `/<endereço-da-loja>/api/midia/...`). A imagem da embalagem é só do ADM:
abre pela ponte (fetch com o token → blob), como o comprovante da parte 2. Comportamento, regras e textos **os mesmos
de hoje**.

**Tech Stack:** Regra+: React, react-router, @tanstack/react-query, shadcn, Vitest. Encomendas: Hono, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-17-encomendas-no-regramais-design.md` (§5.2, item 4 "Produtos e Embalagens").
Planos anteriores (mesmo padrão): `docs/superpowers/plans/2026-11-18-encomendas-parte-2-pedidos.md`,
`docs/superpowers/plans/2026-11-19-encomendas-parte-3-producao.md`.

**Fonte do comportamento (Encomendas, `C:\Users\regra\Downloads\encomendas\sistema\src\`):**
`adm/produtos.tsx`, `adm/produto-adm.tsx`, `adm/janela-do-produto.tsx`, `adm/cadastro-do-produto.tsx`,
`adm/novo-produto.tsx`, `adm/rascunho-do-produto.tsx`, `adm/usar-salvar-produto.ts`, `adm/campo-de-preco.tsx`,
`adm/escolha-da-embalagem.tsx`, `adm/janela-das-categorias.tsx`, `adm/escolha-do-icone.tsx`, `adm/selecao-em-lote.tsx`,
`adm/secao-de-configuracao.tsx` (`AbasDasSecoes`), `adm/usar-salvar-configuracao.ts`, `adm/produtos-festasalva.tsx`
(`VerEmNossosModelos`, `semAcento`), `adm/embalagens.tsx`, `adm/formulario-embalagem.tsx`, `componentes/logo.tsx`
(`QuadroEnviarFoto`), `dados/consultas.ts` (`useEmbalagens`, `useFornecedores`, `useConfiguracao`, `useCategorias`,
`useIconesDasCategorias`, `invalidarCustos`, `invalidarCategorias`), `dados/remotos.ts` (`enviarArquivos`,
`comAbaNasMidias`, `MENSAGEM_ENVIO_FALHOU`).
Testes de origem: `adm/produtos.test.tsx`, `adm/produtos-busca-e-selecao.test.tsx`, `adm/produtos-cadastro.test.tsx`,
`adm/produtos-na-vitrine.test.tsx`, `adm/produtos-salvar-novos-esgotados.test.tsx`, `adm/produtos-festasalva.test.tsx`
(os casos de Produtos), `adm/festa-salva-lote-e-categorias.test.tsx` (os casos de Produtos), `adm/janela-das-categorias.test.tsx`,
`adm/embalagens.test.tsx`, e os de `dados/remotos*.test.ts` sobre envio e endereços das mídias.
Fora desta parte: o **modo biblioteca** (`useNaBiblioteca`, `AvisarAsLojas`, `criarCaixaDeEntrada` — é da
Administração geral, parte 8: no Regra+ a tela é sempre a da loja); **Importar planilha** (o mesmo importador de
Receitas, Insumos e Estoque: vem na parte 5; até lá o botão abre `https://menu.festasalva.com.br/adm/produtos` em outra
aba); Nossos modelos (parte 6: "Ver em Nossos modelos" abre o endereço de sempre).

**Repositórios e ramos:**
- Encomendas: worktree novo `C:\Users\regra\Downloads\encomendas\ramos\regramais-parte-4`, ramo `regramais-parte-4` a
  partir de `origin/main` (tarefa 1). Nunca copiar o `.env`.
- Regra+: `C:\dev\sistema-regra3`, ramo `encomendas-parte-4` (já criado a partir de `origin/master`) (tarefas 2–7).

## Global Constraints

- **Mesmo comportamento de hoje.** Cada tela faz exatamente o que a tela de origem faz (abas, busca, pílulas, seleção
  em lote, disponibilidade, destaques, categorias, ícones, cadastro, preços, embalagem, fotos, vídeos, rascunho e aviso
  de sair). Na dúvida, a tela de origem manda. Nada de função nova.
- **Mesmos textos de hoje**, copiados literalmente. Texto que não existe hoje vai para a lista da tarefa 8, marcado
  com `// TEXTO NOVO`.
- **Visual do Regra+:** `CLAUDE.md` do Regra+ — `FiltroDropdown` no lugar de `<select>`/`Seletor`, `InfoDica`, título
  só no cabeçalho, `max-w-7xl px-4 md:px-8` sem `mx-auto`, sem `<h1>`, `ConfirmDialog`, `Dialog` e `Checkbox` do
  Regra+. Nunca `bg-accent` com `text-primary` (são o mesmo laranja): selecionado é `bg-accent text-accent-foreground`.
- **Papel `leitura`:** vê tudo, não vê nada que grava (sem caixas de seleção, ações em lote, estrela de destaque,
  Categorias, Novo produto, Salvar, enviar foto, Nova embalagem, Excluir); o servidor recusa de qualquer jeito.
- Rotas: `/encomendas/produtos`, `/encomendas/produtos/:id`, `/encomendas/embalagens`, dentro do
  `<ProtectedRoute feature="encomendas"><LayoutDasEncomendas/>` que já existe; os parâmetros de endereço de hoje continuam.
- Links internos de hoje: `/adm/produtos` → `/encomendas/produtos`, `/adm/produtos/:id` → `/encomendas/produtos/:id`,
  `/adm/embalagens` → `/encomendas/embalagens`. Links para telas que ainda não vieram (Receitas, Insumos, Nossos
  modelos, Importar planilha) abrem `https://menu.festasalva.com.br/adm/<área>` em outra aba.
- Chaves de consulta sempre começando por `'encomendas'`; cada `invalidar*` de hoje com o mesmo conjunto de chaves.
- Nada de chaves no código; testes sem rede e sem dados reais (as sementes de `src/test/fixtures-encomendas/` servem).
  Regra+: `npm test`, `npm run typecheck` verdes e lint limpo nos arquivos tocados (testes pesados com
  `vi.setConfig({ testTimeout: 20_000 })`); Encomendas: `npm test` verde.
- Testes do papel `leitura` esperam a entrada assentar (`esperarOPapel` de `src/test/encomendas-compras-tela.test.tsx`)
  antes de conferir que um controle não aparece.
- Publicação só com o ok da dona, depois da prévia (tarefa 8). Encomendas primeiro, depois o Regra+.

## Review Focus

1. Foto nova num produto ou embalagem: sobe direto para o armazenamento (`/api/envios` com o token + `PUT` no endereço
   assinado, sem o token); se a subida falha, aparece `MENSAGEM_ENVIO_FALHOU` e nada é gravado pela metade — teste na tarefa 2.
2. As fotos dos produtos aparecem no Regra+ (endereço completo da loja, sem token) e a imagem da embalagem abre pela
   ponte para ADM e leitura, nunca para quem não é da loja — testes nas tarefas 1 e 2.
3. Duas pessoas no mesmo produto (uma no sistema antigo): salvar relê do servidor e grava pelo método de hoje; o
   rascunho e o aviso de sair funcionam como hoje — teste na tarefa 6.
4. Membro de leitura: nenhuma ação de gravar nas três telas — teste em cada tarefa de tela.
5. A vitrine pública nunca recebe os dados do ADM por causa da leitura (a lição da parte 3): depois de um pedido da
   leitura, o anônimo recebe `embalagens.listar` sem imagem e `produtos.listar` na forma da vitrine — teste na tarefa 1.

---

### Task 1: Encomendas — leitura dos produtos e das embalagens

**Files:**
- Modify: `server/politica.ts`, `server/app.ts` (rota `/api/midia/embalagem/:id`)
- Test: `server/regramais-produtos.test.ts` (montando `criarApp`/`criarFonteSemEstado` como em `server/regramais-producao.test.ts`)

**Interfaces:**
- Produces: o papel `leitura` pode chamar `embalagens.listar` e `fornecedores.listar` recebendo o mesmo que o ADM
  (`comoAdm`); `categorias.listar`, `categorias.icones`, `configuracao.obter` e `produtos.listar` já respondem à leitura
  (conferir no teste). `GET /api/midia/embalagem/:id` com `Bearer` de ADM ou leitura da loja ligada responde como hoje
  responde ao ADM; os outros continuam recusados.

- [ ] **Step 1: Testes que falham:**
  - `leitura lê produtos e embalagens`: `embalagens.listar`, `fornecedores.listar`, `categorias.listar`, `categorias.icones`, `configuracao.obter` → 200, igual ao ADM.
  - `leitura não grava`: `produtos.salvar`, `produtos.criar`, `embalagens.salvar`, `embalagens.excluir`, `fornecedores.garantir`, `categorias.criar`, `categorias.renomear`, `categorias.excluir`, `categorias.mover`, `categorias.definirIcone`, `configuracao.salvar` → 403; `POST /api/envios` com `Bearer` de leitura → recusado.
  - `imagem da embalagem pela ponte`: ADM e leitura da loja A → 200 ou 302; anônimo → recusado como hoje.
  - `a vitrine não muda` (Review Focus 5): leitura chama `embalagens.listar` e `produtos.listar`, depois o anônimo recebe embalagens sem imagem e produtos na forma da vitrine (sem custo, sem `receitaId`).
  - `chaves-dos-metodos` e `politica-matriz` continuam verdes (ampliar a lista da leitura nesta última).
- [ ] **Step 2: Rodar** `npx vitest run server/regramais-produtos.test.ts` → falha.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** o arquivo e o `npm test` inteiro → verde.
- [ ] **Step 5: Commit** `feat(regramais): o membro de leitura vê os produtos e as embalagens`.

### Task 2: Regra+ — fotos pela ponte, domínio e consultas dos produtos

**Files:**
- Modify: `src/encomendas/dados/repositorio.ts` (envio dos arquivos e endereços das mídias; chaves novas)
- Create: `src/encomendas/dados/midias.ts`, `src/encomendas/dados/consultas-dos-produtos.ts`
- Create: em `src/encomendas/dominio/`, cópia literal de cada módulo que as telas desta parte importam e ainda não está lá
- Create: `src/test/encomendas-dominio-*.test.ts` dos módulos novos (cópias dos testes de origem)
- Test: `src/test/encomendas-midias.test.ts`, `src/test/encomendas-consultas-produtos.test.tsx`

**Interfaces:**
- Produces, em `repositorio.ts`: `chamarRepositorio` passa a (a) subir cada data URL dos `args` como o `enviarArquivos`
  de origem — `POST /api/envios` `{ tipo, tamanho }` por `chamarEncomendas`, depois `PUT` dos bytes no `url` devolvido
  com os `cabecalhos` devolvidos e **sem** o token, trocando o valor por `referencia`; falha → `ErroDasEncomendas` com
  `MENSAGEM_ENVIO_FALHOU` ("Não foi possível enviar o arquivo. Tente novamente.") — e (b) reescrever na resposta todo
  texto que começa por `/api/midia/` (fora `/api/midia/embalagem/` e `/api/midia/comprovante/`) para
  `enderecoDaMidia(caminho)`.
- Produces, em `midias.ts`: `enderecoDaMidia(caminho: string): string` → `${BASE}/${caminhoDaLoja}${caminho}`, com
  `BASE` igual à de `api.ts` e `caminhoDaLoja` tirado do `loja.endereco` da entrada (o que vem depois da primeira `/`);
  `useImagemProtegida(caminho: string | undefined): string | undefined` → busca com o token (do mesmo jeito que
  `src/encomendas/dados/comprovante.ts`), devolve um `blob:` e o libera ao desmontar.
- Produces, em `chavesDasEncomendas`: `embalagens: ['encomendas','embalagens']`, `fornecedores: ['encomendas','fornecedores']`,
  `categorias: ['encomendas','categorias']`, `iconesDasCategorias: ['encomendas','categorias','icones']`.
- Produces, em `consultas-dos-produtos.ts`: `useEmbalagens()`, `useFornecedores()`, `useCategorias()`,
  `useIconesDasCategorias()`, `invalidarCustos(qc)` (precos, receitas, produtos), `invalidarCategorias(qc)` (categorias,
  produtos, receitas), com o mesmo conjunto de chaves de origem. `useConfiguracao` e `useProdutos` já existem (partes 2 e 3): reusar.

- [ ] **Step 1: Testes que falham:** envio de uma data URL dentro de um objeto aninhado vira `envio:<id>` e o `PUT` vai sem `Authorization`; `PUT` que falha → `MENSAGEM_ENVIO_FALHOU` e o método do repositório nem é chamado (Review Focus 1); `/api/midia/abc` numa resposta vira `https://menu.festasalva.com.br/<caminho-da-loja>/api/midia/abc`, e `/api/midia/embalagem/x` não muda; `useImagemProtegida` busca com o token e devolve um `blob:` (Review Focus 2); os ganchos chamam o `{grupo, metodo}` certo; os `invalidar*` invalidam o conjunto exato.
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** → verde; `npm test`, typecheck.
- [ ] **Step 5: Commit** `feat(encomendas): fotos pela ponte e consultas dos produtos no Regra+`.

### Task 3: Regra+ — peças comuns dos produtos

**Files:**
- Create: em `src/encomendas/telas/produtos/`: `campo-de-preco.tsx` (+ as regras puras num `.ts` à parte),
  `selecao-em-lote.tsx`, `abas-das-secoes.tsx`, `escolha-do-icone.tsx`, `quadro-enviar-foto.tsx`,
  `usar-salvar-produto.ts`, `usar-salvar-configuracao.ts`, `rascunho-do-produto.tsx`
- Test: `src/test/encomendas-produtos-comum.test.tsx`

**Interfaces:**
- Consumes: tarefa 2; `ESTILO` de `src/encomendas/telas/producao/ordem-regras.ts` (não copiar).
- Produces: os mesmos nomes e assinaturas de origem — `CAMPOS_DE_PRECO`, `CampoDePreco`, `SeletorDeEmbalagem`,
  `lerCampoDePreco`, `type CampoEditavel`; `BarraDaSelecao`, `BOTAO_DA_BARRA`, `PilulasDeCategoria`; `AbasDasSecoes`;
  `EscolhaDoIcone`; `QuadroEnviarFoto`; `useSalvarProduto`, `mensagemDoErroAoSalvarProduto`; `useSalvarConfiguracao`;
  `useRascunhoDoProduto`, `useAvisoDeSair`. Componentes nos `.tsx`, funções e constantes em `.ts` de nome diferente
  (regra do lint `react-refresh/only-export-components`, como na parte 3).

- [ ] **Step 1: Testes que falham:** `lerCampoDePreco` lê "12,50" e recusa texto; `BarraDaSelecao` mostra a contagem e "Limpar seleção"; `useSalvarConfiguracao` relê a configuração antes de gravar (passa a guardada para a função); `useAvisoDeSair` avisa com rascunho sujo e não avisa limpo.
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** → verde; typecheck, lint.
- [ ] **Step 5: Commit** `feat(encomendas): peças comuns das telas de produtos`.

### Task 4: Regra+ — Embalagens

**Files:**
- Create: `src/pages/encomendas/EmbalagensPage.tsx` e `src/encomendas/telas/embalagens/` (lista, `FormularioEmbalagem`,
  `JanelaDaEmbalagem`, `useSalvarEmbalagem`, `mensagemDoErro`, `EscolhaDaEmbalagem` — esta usada também pela tarefa 6)
- Test: `src/test/encomendas-embalagens-tela.test.tsx` — os casos de `adm/embalagens.test.tsx` trazidos

**Interfaces:**
- Consumes: tarefas 2 e 3; `useImagemProtegida` para a imagem da embalagem.
- Produces: `EmbalagensPage` (default) para `/encomendas/embalagens`; `EscolhaDaEmbalagem`, `FormularioEmbalagem`,
  `JanelaDaEmbalagem`, `useSalvarEmbalagem`, `mensagemDoErro` com as assinaturas de origem.

- [ ] **Step 1: Testes que falham** (os trazidos), mais: `leitura só vê` (sem Nova embalagem, Salvar, Excluir, enviar imagem); a imagem da embalagem aparece por `useImagemProtegida`; salvar com imagem nova sobe pelo envio (Review Focus 1).
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** → verde; typecheck, lint.
- [ ] **Step 5: Commit** `feat(encomendas): as embalagens no Regra+`.

### Task 5: Regra+ — lista de Produtos

**Files:**
- Create: `src/pages/encomendas/ProdutosPage.tsx` e `src/encomendas/telas/produtos/` (lista com as abas "Na vitrine",
  "Meus produtos", "Produtos Festa salva"; busca, pílulas, seleção e disponibilidade em lote, estrelas de destaque,
  `JanelaDasCategorias`, `JanelaDoProdutoNovo`, `VerEmNossosModelos` com o link de sempre)
- Test: `src/test/encomendas-produtos-tela.test.tsx` — os casos de `adm/produtos.test.tsx`, `adm/produtos-busca-e-selecao.test.tsx`,
  `adm/produtos-na-vitrine.test.tsx`, `adm/produtos-salvar-novos-esgotados.test.tsx`, os de Produtos de
  `adm/produtos-festasalva.test.tsx` e de `adm/festa-salva-lote-e-categorias.test.tsx`, e `adm/janela-das-categorias.test.tsx`

**Interfaces:**
- Consumes: tarefas 2–4. A janela de um produto da lista é a `JanelaDoProduto` da tarefa 6: nesta tarefa a linha abre
  a janela por um ponto único (`aoAbrir(id)`), e a tarefa 6 liga a janela nele.
- Produces: `ProdutosPage` (default) para `/encomendas/produtos`.

- [ ] **Step 1: Testes que falham** (os trazidos; "loja Regra 3" = a loja da entrada com o id do Regra 3, como `ehRegra3` na origem), mais: `leitura só vê` (sem caixas, ações em lote, estrelas, Categorias, Novo produto); "Importar planilha" abre `https://menu.festasalva.com.br/adm/produtos` em outra aba; as fotos da lista usam o endereço completo da loja (Review Focus 2).
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** → verde; typecheck, lint.
- [ ] **Step 5: Commit** `feat(encomendas): a lista de produtos no Regra+`.

### Task 6: Regra+ — o produto (janela e página)

**Files:**
- Create: `src/pages/encomendas/ProdutoPage.tsx` e, em `src/encomendas/telas/produtos/`, `janela-do-produto.tsx`,
  `cadastro-do-produto.tsx` (`CamposDoCadastro`, `cadastroEmBranco`, `lerCadastro`, `cadastroDe`), `produto-adm.tsx`
- Modify: a lista da tarefa 5, para abrir a `JanelaDoProduto`
- Test: `src/test/encomendas-produto-tela.test.tsx` — os casos de `adm/produtos-cadastro.test.tsx` e os de detalhe de `adm/produtos.test.tsx`

**Interfaces:**
- Consumes: tarefas 2–5 (`EscolhaDaEmbalagem`, `FormularioEmbalagem`, `JanelaDaEmbalagem` da tarefa 4).
- Produces: `ProdutoPage` (default) para `/encomendas/produtos/:id`; `JanelaDoProduto` ligada na lista.

- [ ] **Step 1: Testes que falham** (os trazidos), mais: `leitura só vê` (sem Salvar, sem enviar foto, campos só de leitura); salvar relê o produto do servidor antes de gravar e mostra o aviso de sair com rascunho sujo (Review Focus 3); foto nova sobe pelo envio; links de receita abrem `https://menu.festasalva.com.br/adm/receitas/...` em outra aba.
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** → verde; typecheck, lint.
- [ ] **Step 5: Commit** `feat(encomendas): o produto (janela e página) no Regra+`.

### Task 7: Regra+ — rotas, menu e títulos

**Files:**
- Modify: `src/App.tsx` (3 rotas, lazy), `src/components/Sidebar.tsx` (no grupo Encomendas, depois de Cozinha:
  "Produtos" e "Embalagens", com os ícones de hoje `Package` e `Box`), `src/lib/page-title.ts` ("Produtos" para
  `/encomendas/produtos` e `/encomendas/produtos/:id`, "Embalagens")
- Test: `src/test/encomendas-menu.test.tsx` (ampliar)

- [ ] **Step 1: Testes que falham:** os dois links com a liberação e nenhum sem ela; o grupo nasce aberto nas três rotas e fechado em `/eventos`; os títulos.
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** → verde; `npm test` inteiro, typecheck, lint.
- [ ] **Step 5: Commit** `feat(encomendas): produtos e embalagens no menu do Regra+`.

### Task 8: Prévia, textos e revisão

- [ ] Prévia com dados de mentira (o arnês de vista descartável das partes 2 e 3): Produtos nas três abas, a janela de
  um produto, a página do produto, Categorias, Embalagens com a janela aberta, celular, e o papel leitura.
- [ ] Lista dos `// TEXTO NOVO` (se houver) para a dona aprovar.
- [ ] Revisão final do ramo inteiro (Encomendas e Regra+) e uma rodada de correções.
- [ ] Mostrar à dona; publicar só com o ok dela (Encomendas primeiro, depois Regra+), conferir o deploy e os endereços.

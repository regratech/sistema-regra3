# Cardápios no Regra+ — Parte 3 (Finalizar, impressões, proposta do cliente e adicionais) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fechar o fluxo do gerador dentro do Regra+:
- o passo 6, **Finalizar**: o editor da proposta, com abas, seções, textos, ícones, paletas, fotos e prévia;
- a **impressão em PDF** do cardápio e o **resumo em PDF** da proposta;
- a **proposta do cliente**, com dados do cliente, cardápio, adicionais com planilha editável, resumo e visual;
- a guarda que impede um cardápio novo pela metade de ficar salvo quando a pessoa sai pelo Voltar, pela troca de
  buffet ou pelo Sair da conta.

Tudo continua **fora do menu**.

**Architecture:** Como na parte 2, as telas do gerador são **copiadas** (`src/features/proposta/*`,
`src/features/proposta-cliente/*`) para `src/cardapios/telas/proposta/` e `src/cardapios/telas/proposta-cliente/`.
Os testes vêm junto. O núcleo, os modelos, as consultas e as rotas do servidor em memória já existem; a parte 3 não
cria rota de servidor.

As duas telas de impressão ficam **fora da moldura** do app, como a comanda das Encomendas, e cada uma monta o seu
próprio servidor dos cardápios. O PDF é o do gerador: `window.print()` com `@page`, sem biblioteca.

O app usa `BrowserRouter`, sem roteador de dados. A guarda de saída da parte 2 (`AvisoDeSaida`, links internos) ganha
o botão Voltar e uma ponte simples para a troca de buffet e o Sair.

**Tech Stack:** o mesmo da parte 2. Nenhuma dependência nova.

**Spec:** `docs/superpowers/specs/2026-11-26-cardapios-no-regramais-design.md`. Valem as seções 2, 5.1, 5.3, 5.4 e 5.5,
item 3. Andamento e decisões da parte 2: `.superpowers/sdd/2026-11-27-cardapios-parte-2-telas/progress.md`. Fonte do
comportamento, só para leitura: `C:\Users\regra\Downloads\gerador-cardapios`.

**Fica para a parte 4:** o menu, a saída da Precificação, a carga dos dados do gerador, "Mostrar para os buffets" e
"Da Regra 3". A cópia antiga de outubro (`src/proposta/**`, `src/components/proposta/**`) serve à Precificação e
**não é mexida** nesta parte.

## Global Constraints

- **O gerador nunca é alterado.** O fluxo, os campos, os textos e as regras são os do gerador.
  - Toda diferença em arquivo copiado, além de `import` e caminho, leva um comentário `// MUDANÇA NO REGRA+` e entra no
    relatório da tarefa com o motivo.
  - Texto que não existe no gerador leva `// TEXTO NOVO`.
- **Caminhos sempre por `caminhos.*`** (`src/cardapios/telas/caminhos.ts`). Nenhum caminho do gerador (`/`,
  `/?aba=propostas`, `/propostas/:id`, `/cardapios/:id/imprimir`) fica escrito à mão. Na Meus cardápios, a aba
  "propostas" é `caminhos.inicio + '?aba=propostas'`.
- **Os testes de tela do gerador vêm junto** e têm que passar com as mesmas contagens.
  - Um teste só muda onde a moldura obriga: o título que foi para o cabeçalho vira `passoAberto(…, 'Sobre …')`/InfoDica.
  - Cada mudança é listada.
  - `it.skip` só com o motivo e a tarefa que o reativa.
- **Roteador:** só APIs de `BrowserRouter`/`MemoryRouter` simples. Nada de `useBlocker`, loader, `useFetcher` ou
  `createBrowserRouter`. Os testes de tela usam `abrirApp`, que já é um `MemoryRouter` simples.
- **Ação no topo** só por `Cabecalho` / `useAcaoNaMoldura`, nunca `useSetHeaderActions` direto. Um teste já procura isso.
- **CSS de impressão:**
  - Nenhuma regra global de `@page` nem de `@media print` pode valer fora da tela de impressão que a usa.
  - `@page` vai num `<style>` montado pela própria tela, como faz o `impressao.tsx` do gerador.
  - Regras de `@media print` ficam presas a uma classe da própria tela.
- **Fontes dos modelos:** quem mostra um modelo importa `@/cardapios/modelos/assets/fontes/fontes.css`, num arquivo do
  Regra+, nunca num copiado.
- **Fotos:** a URL assinada vem de `prepararImagens` (já feito em `api.cardapio`/`api.lixeira`/`useEnviarImagem`). A
  impressão só chama `window.print()` depois de `esperarFontesEFotos()`.
- **Nada no menu (`Sidebar` NAV).** Rotas novas usam `ProtectedRoute feature="produtos"`.
- **Banco:** nenhuma migração. Testes sem dados reais do Supabase.
- Commits em português, terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nada de push.
- Antes de cada commit rodar:
  - `npm run typecheck`, em segundo plano, porque é lento;
  - `npx eslint <arquivos tocados>`;
  - `npx vitest run src/cardapios src/test/cardapios-*`.

  Os testes que caem só sob carga (`fluxo-do-modelo`, `etapa-tipo`, `nucleo-puro`, `cardapios-tema`) são rodados de
  novo sozinhos e citados pelo nome.

## Review Focus

- **Imprimir a comanda das Encomendas ou a proposta da Precificação** depois de ter aberto uma impressão dos Cardápios
  na mesma aba tem que sair no tamanho de sempre. Nenhum `@page` ou `@media print` dos Cardápios pode sobrar (Task 2).
- **O admin vendo um buffet clica "Baixar PDF":** sai o cardápio **daquele buffet**, com as fotos e o logo dele, e não o
  da Regra 3. A escolha do seletor fica no `localStorage` (`CrmEscopoContext`), e a rota de impressão tem que lê-la
  (Task 2).
- **Fotos e logo na impressão:** aparecem impressas. Uma foto que não carrega não segura a impressão para sempre: vale o
  limite de 10 s do gerador (Task 2).
- **Botão Voltar do navegador num cardápio novo ainda sem nada:** pergunta como o link interno pergunta. "Sair mesmo
  assim" descarta o cardápio, como no gerador. O mesmo vale para a troca de buffet e o Sair da conta (Task 4).
- **Endereço de proposta de outro buffet digitado à mão** (`/cardapios/propostas/<id de B>` estando em A): a RLS devolve
  "não encontrado", e a tela mostra a mensagem do gerador para cardápio que não existe. Não pode travar no carregando nem
  mostrar erro cru (Task 3).

---

### Task 1: O passo Finalizar (editor da proposta, paletas e fotos)

**Files:**
- Create, copiados de `gerador/src/features/proposta/` para `src/cardapios/telas/proposta/`:
  - `etapa-finalizar.tsx`, `abas.tsx`, `previa.tsx`, `secoes.tsx`, `secao-cardapio.tsx`, `textos.tsx`,
    `seletor-de-icone.tsx`, `paletas.tsx`, `fotos.tsx`, `proposta.css`;
  - testes `proposta.test.tsx` (46 testes) e `campos.test.tsx` (3 testes).
- Modify: `src/cardapios/telas/cardapio/pagina-cardapio.tsx`:
  - `TELAS` 6 e 7 passam a usar `EtapaFinalizar` em vez do aviso;
  - o `Rodape` volta a receber `aoConcluir`, como no gerador;
  - sai a constante do aviso "O passo Finalizar chega na próxima etapa.".
- Modify: os testes com "Volta na parte 3":
  - `pagina-cardapio.test.tsx`: 7 `it.skip`;
  - `fluxo-do-modelo.test.tsx:527`;
  - `meu-buffet.test.tsx:164`;
  - `abrir-no-passo.test.tsx`: o passo 6 passa a esperar a tela do Finalizar, e não o aviso.
- Modify: `src/cardapios/telas/testes-apoio/telas-apoio.tsx`: as rotas de teste `caminhos.impressao(':id')` e
  `caminhos.resumo(':id')` mostram `<p>Impressão aberta</p>` / `<p>Resumo aberto</p>`. Assim os testes do Finalizar
  conferem o destino do "Baixar PDF".

**Interfaces:**
- Consumes:
  - `useEditor` (`telas/cardapio/editor.tsx`), `EtapaLayout` e `proposta.ts` (`telas/proposta/`), `campos.tsx`;
  - `usePaletasSalvas`/`useSalvarPaletas`/`useEnviarImagem`/`useBuffet` (`lib/consultas.ts`);
  - `caminhos`.
- Produces:
  - `EtapaFinalizar` (export de `telas/proposta/etapa-finalizar.tsx`), usada por `pagina-cardapio.tsx`;
  - o "Baixar PDF" chama `salvar()` e depois `navigate(caminhos.impressao(id))`. A Task 2 cria essa rota.

- [ ] **Step 1: Baseline no gerador.** Rodar `npx vitest run src/features/proposta` em
  `C:\Users\regra\Downloads\gerador-cardapios`, só leitura. Anotar as contagens: proposta.test 46 e campos.test 3.
- [ ] **Step 2: Copiar os testes e ver falhar.** Copiar `proposta.test.tsx` e `campos.test.tsx`, trocando só imports
  (`@/dev/exemplo-02` → `@/cardapios/testes/exemplos/exemplo-02`) e caminhos. Rodar
  `npx vitest run src/cardapios/telas/proposta`. Esperado: FAIL, porque `etapa-finalizar` não existe.
- [ ] **Step 3: Copiar as telas.** Copiar os 10 arquivos. Trocar imports e os caminhos de `etapa-finalizar.tsx:107,115`
  por `caminhos.inicio + '?aba=propostas'`, `caminhos.inicio` e `caminhos.impressao(id)`. O `proposta.css` não pode ter
  `@page` global: se tiver regra de impressão, prender a `.barra-da-impressao`/`.pagina-impressa`, como no gerador, e
  conferir. `previa.tsx` já usa o `fontes.css` por meio de `MeusCardapiosPage`; conferir se a tela do cardápio também o
  importa e, se não, importar em `src/pages/cardapios/CardapioPage.tsx`.
- [ ] **Step 4: Ligar o passo 6** em `pagina-cardapio.tsx`, como descrito em Files, com `MUDANÇA NO REGRA+` removido
  onde o código volta a ser igual ao gerador.
- [ ] **Step 5: Reativar os testes da parte 3.** Tirar os `it.skip` marcados "Volta na parte 3 (Finalizar)", voltando o
  corpo literal do gerador. No `meu-buffet.test.tsx`, o teste da galeria do passo Modelo (TEXTO NOVO) fica, e o do passo
  6 volta. `grep -rn "Volta na parte 3" src/cardapios` tem que dar vazio, menos os que dependem da proposta do cliente
  (Task 3), que passam a dizer "Volta com a Task 3".
- [ ] **Step 6: Rodar.** `npx vitest run src/cardapios src/test/cardapios-*`. Esperado: proposta 46 e campos 3
  passando, e nenhum `it.skip` sem dono.
- [ ] **Step 7: Commit.** `feat(cardapios): passo Finalizar (editor da proposta, paletas e fotos)`.

### Task 2: As impressões (cardápio em PDF e resumo da proposta)

**Files:**
- Create, copiados:
  - `src/cardapios/telas/proposta/impressao.tsx` (exporta `RotaDeImpressao` e `esperarFontesEFotos`) e
    `impressao.test.tsx` (3 testes);
  - `src/cardapios/telas/proposta-cliente/resumo-impresso.tsx` (exporta `RotaDoResumoImpresso`),
    `resumo-impresso.css` e `resumo-impresso.test.tsx` (3 testes).
- Create:
  - `src/pages/cardapios/ImpressaoDoCardapioPage.tsx` e `src/pages/cardapios/ResumoDaPropostaPage.tsx`. Cada uma
    monta `<ServidorDosCardapios>` (o mesmo de `dados/servidor-do-escopo.tsx`, que já lê o seletor do admin) **sem**
    `LayoutDosCardapios`, importa `fontes.css` e renderiza a rota copiada.
  - Um teste `src/test/cardapios-impressoes.test.tsx`.
- Modify:
  - `src/App.tsx`: rotas `caminhos.impressao(':id')` e `caminhos.resumo(':id')` com `ProtectedRoute feature="produtos"`,
    fora do grupo do `LayoutDosCardapios`;
  - `src/lib/rota-de-impressao.ts`: `ROTA_DE_IMPRESSAO` passa a aceitar `/cardapios/[^/]+/imprimir` e
    `/cardapios/propostas/[^/]+/resumo`, além das duas que já tem;
  - `src/test/encomendas-comanda-tela.test.tsx`: os casos de `ROTA_DE_IMPRESSAO` ganham as duas rotas novas, e as
    antigas continuam.

**Interfaces:**
- Consumes: `caminhos.impressao`/`caminhos.resumo`, `useCardapioParaImprimir` (`lib/consultas.ts`), modelos
  (`modelos/registro.ts`), `ServidorDosCardapios`.
- Produces: as rotas `/cardapios/:id/imprimir` e `/cardapios/propostas/:id/resumo`. A Task 1 (Baixar PDF) e a Task 3
  (`passo-resumo.tsx`) navegam para elas.

- [ ] **Step 1: Baseline no gerador.** Rodar `impressao.test` e `resumo-impresso.test`. Esperado: 3 e 3.
- [ ] **Step 2: Copiar os 2 testes e ver falhar.** Trocar os caminhos de volta (`impressao.tsx:29`
  `/propostas/:id?passo=visual` → `caminhos.proposta(id) + '?passo=visual'`; `resumo-impresso.tsx:30` →
  `caminhos.proposta(id) + '?passo=resumo'`).
- [ ] **Step 3: Copiar as telas.** O `@page { size: A4; margin: 0 }` global de `resumo-impresso.css` sai do CSS e vai
  para um `<style>` montado por `RotaDoResumoImpresso`, como `impressao.tsx` já faz. As regras de `@media print` ficam
  presas à classe raiz do resumo. Marcar `MUDANÇA NO REGRA+`.
- [ ] **Step 4: Escrever `cardapios-impressoes.test.tsx`.** Ele tem três testes:
  - `ROTA_DE_IMPRESSAO.test('/cardapios/abc/imprimir')` e `…('/cardapios/propostas/abc/resumo')` são `true`;
    `…('/cardapios/abc')` é `false`.
  - **Nenhuma regra de impressão sobra:** montar `RotaDoResumoImpresso` e depois desmontar. Esperar que nenhum
    `<style>` com `@page` fique em `document.head`, e que nenhuma folha carregada tenha `@page` fora de um seletor da
    tela. Use `document.styleSheets` e o texto dos `<style>`.
  - **O admin com o buffet B escolhido no seletor** (`localStorage`, a chave do `CrmEscopoContext`): ao abrir
    `/cardapios/abc/imprimir`, a impressão pede o cardápio pelos repositórios de B, e não pelos da Regra 3. Simular com
    o mock de `repositoriosNoSupabase` dos testes da parte 2 (`src/test/cardapios-layout.test.tsx`).
- [ ] **Step 5: Páginas e rotas.** Criar as duas páginas e as duas rotas, e mudar `ROTA_DE_IMPRESSAO`.
- [ ] **Step 6: Rodar.** `npx vitest run src/cardapios src/test/cardapios-* src/test/encomendas-comanda-tela.test.tsx`.
  Esperado: os testes copiados com 3 e 3, e todos passando.
- [ ] **Step 7: Commit.** `feat(cardapios): impressão do cardápio e resumo da proposta em PDF`.

### Task 3: A proposta do cliente (com os adicionais e o resumo)

**Files:**
- Create, copiados de `gerador/src/features/proposta-cliente/` para `src/cardapios/telas/proposta-cliente/`:
  - `pagina-proposta.tsx` (exporta `RotaDaProposta`), `dados-do-cliente.tsx`, `passo-adicionais.tsx` e
    `passo-resumo.tsx`;
  - o teste `pagina-proposta.test.tsx` (38 testes).
- Create: `src/pages/cardapios/PropostaPage.tsx`, que renderiza `RotaDaProposta`, como `CardapioPage.tsx` faz com
  `RotaDoCardapio`. Ela passa o nome ao título com `nome-no-titulo`.
- Modify:
  - `src/App.tsx`: `/cardapios/propostas/:id` passa a ser `PropostaPage`, dentro do `LayoutDosCardapios`.
  - `src/cardapios/telas/em-andamento.tsx`: sai `PropostaPendente`. Se o arquivo ficar vazio, apagar.
  - `src/test/cardapios-layout.test.tsx` e `src/__harness_cardapios.tsx`: trocar `PropostaPendente` pela página nova.
  - `src/lib/page-title.ts`: `/cardapios/propostas/:id` mostra o nome da proposta, como `/cardapios/:id`.
  - `telas-apoio.tsx`: a rota de teste de propostas passa a renderizar `RotaDaProposta`, como no gerador.

**Interfaces:**
- Consumes:
  - `useAdicionais`/`useSalvarAdicionais` (`lib/consultas.ts`), `EtapaFinalizar` (Task 1, no passo "visual");
  - `caminhos.resumo` (Task 2), `nucleo/adicionais*`, `nucleo/copia-para-cliente`.
- Produces: `RotaDaProposta` em `/cardapios/propostas/:id`, com os passos
  `?passo=cliente|cardapio|adicionais|resumo|visual` e `?dados=cliente`, como no gerador.

- [ ] **Step 1: Baseline no gerador.** Rodar `pagina-proposta.test`. Esperado: 38.
- [ ] **Step 2: Copiar o teste e ver falhar.** Trocar só imports e caminhos.
- [ ] **Step 3: Copiar as 4 telas.** Os caminhos de `pagina-proposta.tsx:53,117,120,182,185` e `passo-resumo.tsx:23`
  passam por `caminhos.*`.
- [ ] **Step 4: Teste do endereço de outro buffet.** Em `pagina-proposta.test.tsx`, como `// TEXTO NOVO`: abrir
  `caminhos.proposta('nao-existe')`. O servidor em memória devolve 404, e a tela tem que mostrar o mesmo aviso que o
  gerador mostra para cardápio que não existe (o texto vem de `pagina-proposta.tsx`). Não pode ficar só o carregando.
- [ ] **Step 5: Ligar a rota e o título.** Fazer o que está em Files. Reativar os testes marcados "Volta com a Task 3".
- [ ] **Step 6: Rodar.** `npx vitest run src/cardapios src/test/cardapios-*`. Esperado: 38 passando mais o novo, e
  `grep -rn "PropostaPendente\|chega na próxima etapa" src` vazio.
- [ ] **Step 7: Commit.** `feat(cardapios): proposta do cliente, adicionais e resumo`.

### Task 4: A guarda de saída do cardápio novo (Voltar, troca de buffet e Sair)

O gerador segura toda saída com `useBlocker`: links, Voltar e `navigate()`. No Regra+ (`BrowserRouter`), a parte 2 só
segura os links. Esta tarefa completa a guarda sem trocar o roteador do app.

**Files:**
- Create:
  - `src/cardapios/lib/guarda-de-saida.ts`, uma ponte em memória do módulo:
    `registrarGuarda(g: GuardaDeSaida): () => void` e `pedirParaSair(): Promise<boolean>`. Quando não há guarda, ou
    a guarda está inativa, `pedirParaSair` resolve `true` na hora.
    `type GuardaDeSaida = { ativo: () => boolean; perguntar: () => Promise<boolean> }`.
  - `src/cardapios/lib/guarda-de-saida.test.ts`.
- Modify: `src/cardapios/componentes/aviso-de-saida.tsx` (`MUDANÇA NO REGRA+`):
  - **Voltar/Avançar:** ao montar com a guarda ativa, empurra uma entrada a mais no histórico
    (`history.pushState(history.state, '', location.href)`). No `popstate`, se estiver ativo, empurra de novo e abre o
    mesmo diálogo, com destino "voltar". "Sair mesmo assim" roda `aoSairMesmoAssim` e depois `history.go(-2)`.
    "Continuar" fica na tela. Ao desmontar sem sair, a entrada extra não pode deixar o Voltar "preso". Documente a
    escolha no comentário.
  - Registra `registrarGuarda({ ativo, perguntar })`, em que `perguntar` abre o mesmo diálogo e resolve `true` só depois
    de `aoSairMesmoAssim`.
- Modify: `src/cardapios/telas/LayoutDosCardapios.tsx`. A troca de dono só segue depois de `await pedirParaSair()`.
  Se vier `false`, o seletor volta ao dono anterior. Usar a função de troca que `ServidorDosCardapios`/`BuffetPicker`
  já expõem; se o `BuffetPicker` não deixar desfazer, envolver a troca na moldura.
- Modify: o botão Sair da conta (achar em `src/components/layout/`, onde `signOut` é chamado). Ele chama
  `pedirParaSair()` antes do `signOut`. Fora dos Cardápios não há guarda, então não muda nada.
- Test: `src/cardapios/telas/cardapio/sem-roteador-de-dados.test.tsx`, que já existe, ganha três casos:
  - **Voltar num cardápio novo sem nada:** `window.history.back()` ou o disparo de `popstate` abre o diálogo.
    "Sair mesmo assim" descarta o cardápio: o servidor em memória fica sem ele, igual ao link interno.
  - **Troca de buffet:** com a guarda ativa, `pedirParaSair()` abre o diálogo. "Continuar" resolve `false` e o
    cardápio fica.
  - **Sem guarda:** fora de um cardápio, `pedirParaSair()` resolve `true` sem diálogo.

**Interfaces:**
- Consumes: `AvisoDeSaida` (parte 2), `ativo`/`antesDeSair`/`aoSairMesmoAssim`, que vêm de `MolduraDoEditor`.
- Produces: `pedirParaSair(): Promise<boolean>` para a moldura e para o Sair.

- [ ] **Step 1: Testes da ponte** (`guarda-de-saida.test.ts`): sem guarda resolve `true`; com guarda inativa resolve
  `true`; com guarda ativa usa `perguntar`; o retorno de `registrarGuarda` desfaz o registro. Ver falhar.
- [ ] **Step 2: Implementar `guarda-de-saida.ts`.** Rodar e ver passar.
- [ ] **Step 3: Os 3 casos novos em `sem-roteador-de-dados.test.tsx`.** Ver falhar.
- [ ] **Step 4: Voltar e registro no `AvisoDeSaida`.** Rodar e ver passar. Conferir que os testes de link interno e o
  de `beforeunload` da parte 2 continuam passando.
- [ ] **Step 5: Ligar a moldura e o Sair.** Um teste na `cardapios-troca-de-dono` existente: com um cardápio novo
  aberto, trocar de buffet e responder "Continuar". O dono fica o mesmo e nada é gravado no outro.
- [ ] **Step 6: Rodar.** `npx vitest run src/cardapios src/test/cardapios-*`.
- [ ] **Step 7: Commit.** `feat(cardapios): guarda de saída também no Voltar, na troca de buffet e no Sair`.

### Task 5: Prévia, conferência em navegador e fechamento

**Files:**
- Modify: `src/__harness_cardapios.tsx` e `src/__harness_cardapios_dados.ts`:
  - novas partes `?parte=cardapio-passo6`, `imprimir`, `proposta-cliente`, `proposta-adicionais` e `resumo`;
  - um cardápio de exemplo com o Modelo 01 completo e outro com o Modelo Bar;
  - uma proposta de cliente com adicionais;
  - tudo no servidor em memória, com `urlsEmMemoria()` para as fotos.
- Modify: `src/test/cardapios-harness.test.ts`: os dados novos validam contra o esquema.

- [ ] **Step 1: Prévia.** Criar as partes novas e o teste dos dados. Rodar `npx vitest run src/test/cardapios-harness.test.ts`.
- [ ] **Step 2: Suíte e build.** Em segundo plano:
  - `npx vitest run` inteiro, citando cada falha e rodando-a de novo sozinha;
  - `npm run typecheck`;
  - `npm run build`.

  Conferir que os woff2 e as fotos estão em `dist/assets`, e que nem a prévia nem `repositorios-em-memoria` estão no
  dist.
- [ ] **Step 3: Commit.** `test(cardapios): prévia da parte 3`.
- [ ] **Step 4 (controlador): Navegador.** Pela launch `cadastro-itens-harness`, abrir cada parte nova. Conferir:
  - o passo 6 com cada modelo (01, 02, 03, Carta e Bar) e uma troca de paleta;
  - na impressão, a folha no tamanho do modelo, com as fotos e o logo, no modo de impressão (emular `print`);
  - a proposta do cliente passando por todos os passos;
  - os adicionais editando uma linha;
  - o resumo em A4;
  - o Voltar num cardápio novo.

  Fotos para a usuária antes do PR.

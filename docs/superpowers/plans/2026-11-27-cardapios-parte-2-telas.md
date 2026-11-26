# Cardápios no Regra+ — Parte 2 (Meus cardápios e os passos até a Planilha) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trazer para o Regra+ as telas do gerador de cardápios, com o mesmo comportamento: Meus cardápios (com pastas,
lixeira, criar, duplicar e "usar para um cliente"), o cardápio com os passos 1 a 5 (Modelo, Serviços, Formato, Itens,
Planilha), o Banco de itens e o Meu buffet. Tudo em `/cardapios/*`, ainda **fora do menu**.

**Architecture:** As telas (`src/features/*`), as peças comuns (`src/components/*`), os modelos (`src/templates/*`) e
os ajudantes de tela (`src/lib/consultas.ts`, `src/lib/formato.ts`) do gerador são **copiados**. Os `import` passam a
apontar para:
- o núcleo e a api da parte 1;
- os componentes shadcn do Regra+ (mesmas variantes: `default`, `outline`, `ghost`, `link`, `destructive`;
  tamanhos `sm` e `icon`).

O visual do Regra+ vem dos tokens: as classes do gerador (`bg-card`, `text-muted-foreground`, `bg-accent`,
`text-fraca`, `text-primary-forte`…) passam a ler a paleta do Regra+. Um escopo `.tema-cardapios` ajusta os poucos
tokens que têm sentido diferente nos dois sistemas. A moldura do gerador (`topo.tsx`) e o `Cabecalho` com `<h1>` são
trocados pelo jeito do Regra+: título no cabeçalho, abas dentro de Cardápios e o seletor do admin.

**Tech Stack:** o mesmo da parte 1. React Router 6, TanStack Query e zustand (já instalados no Regra+).

**Fica para a parte 4**, com a carga dos dados: o que não existe no gerador e só faz sentido com os prontos da Regra 3
no banco. Isso é o botão "Mostrar para os buffets" do admin, a seção "Da Regra 3" em Meus cardápios do buffet, e a
cópia de um pronto da Regra 3 com as fotos (seção 5.3 do desenho). O passo Finalizar, a proposta do cliente, os
adicionais e as impressões ficam para a parte 3.

**Spec:** `docs/superpowers/specs/2026-11-26-cardapios-no-regramais-design.md` (seções 3, 5.1, 5.3, 5.4 e 5.5, item 2).
Pendências que esta parte resolve: `docs/superpowers/plans/2026-11-26-cardapios-parte-1-pendencias.md`. Fonte do
comportamento, só para leitura: `C:\Users\regra\Downloads\gerador-cardapios` (commit `50dcc97`).

## Global Constraints

- **O gerador nunca é alterado.** **O fluxo, os campos, os textos e as regras são os do gerador.** Toda diferença em
  arquivo copiado, além de `import` e caminho, entra no relatório da tarefa com o motivo e com um comentário
  `// MUDANÇA NO REGRA+`. Texto que não existe no gerador leva `// TEXTO NOVO`.
- **Os testes de tela do gerador vêm junto** com cada tela e têm que passar. Um teste só pode mudar onde a mudança de
  moldura obriga (por exemplo, o título que saiu do corpo para o cabeçalho), e cada mudança é listada.
- Convenções do `CLAUDE.md` do Regra+ nas peças **novas**:
  - título só no cabeçalho (`src/lib/page-title.ts`), sem `<h1>` no corpo;
  - InfoDica no lugar de parágrafo explicativo;
  - `FiltroDropdown` no lugar de `<select>` em filtro;
  - página `max-w-7xl px-4 md:px-8` sem `mx-auto`.
- **Nada no menu (`Sidebar` NAV).** As rotas existem com `ProtectedRoute feature="produtos"`.
- **Um só `ServidorDosCardapios` montado**, no layout de Cardápios (`ligarServidor` é global).
- TypeScript: o código copiado e puro dos modelos entra no projeto estrito (`tsconfig.cardapios.json`), como o núcleo.
  As telas e as peças comuns ficam no projeto do app (`tsconfig.app.json`), porque importam código do Regra+.
  `npm run typecheck` roda os dois.
- Banco: nenhuma migração nesta parte.
- Commits em português, terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nada de push. Testes
  sem dados reais do Supabase.
- Antes de cada commit: `npm run typecheck`, `npx eslint <arquivos tocados>` e os testes focados. A suíte completa roda
  na Task 9.

## Review Focus

- Erro de rede, de sessão vencida ou de RLS: a tela mostra uma mensagem em português que faz sentido no navegador.
  Nunca "Erro inesperado no servidor (veja o terminal)" (Task 1).
- Membro só de leitura (sem `pode_editar_crm`): não consegue começar uma edição que o banco vai recusar. Vê o aviso de
  só leitura, e não um 409 enganoso no meio do passo (Task 3).
- O admin trocando de buffet no seletor: a tela do cardápio aberta não grava no buffet novo, e o rascunho não se perde
  sem aviso (Task 3).
- Voltar para o cardápio depois de recarregar a página no meio de um passo: abre no mesmo passo, com o que foi salvo,
  como no gerador (Task 5).
- Um link interno do gerador (`/`, `/itens`, `/buffet`, `/propostas/:id`) apontando para fora de `/cardapios`: nenhum
  pode sobrar (Tasks 3 a 8).

---

### Task 1: Tema, peças comuns e mensagens de erro

**Files:**
- Modify: `tailwind.config.ts` e `src/index.css` do Regra+. Acrescentar as cores que o gerador usa e o Regra+ não tem:
  `fraca` (`--fraca`), `primary.forte` (`--primary-forte`) e `success.suave` (`--success-suave`). Os valores ficam na
  paleta do Regra+: `--fraca` = cinza de texto apagado, `--primary-forte` = âmbar escuro, `--success-suave` = verde
  claro do `--lucro`. Nenhuma cor que já existe muda.
- Create: `src/cardapios/tema-cardapios.css`:
  - `.tema-cardapios { … }` redefine, só dentro dos Cardápios, `--accent` como âmbar bem claro e `--accent-foreground`
    como âmbar escuro (no gerador, `bg-accent` é destaque suave, não âmbar cheio), e `--success` como o verde
    `--lucro`;
  - as classes de `@layer components` do `src/index.css` do gerador (`campo-editavel`, `campo-caixa`, `cartao`,
    `sobretitulo`, `numeros`, `grade-itens`, `rotulo-celula`, `no-meio`, `amostra-de-cor` e `so-para-ver`), copiadas e
    aninhadas em `.tema-cardapios`.
- Create: `src/cardapios/componentes/`, cópia de `src/components/*` do gerador (`aviso-de-saida`, `botao-icone`,
  `campo-do-nome`, `campo-numero`, `campo-texto-longo`, `campo-texto`, `cartao-de-escolha` e `trilha-de-passos`, com
  `campos.test.tsx`).
  - `@/components/ui/*` passa a ser o do Regra+.
  - `pagina.tsx` vem com `Alerta` igual, mas com `Cabecalho({ titulo, texto, acao })` **trocado** (`// MUDANÇA NO REGRA+`):
    - não desenha `<h1>`, porque o título vem do `page-title.ts`;
    - `texto` vira uma `InfoDica` e `acao` vai para o cabeçalho por `useSetHeaderActions`.
  - `topo.tsx` **não** vem: a moldura é a da Task 3.
- Create: `src/cardapios/lib/formato.ts` (+ `formato.test.ts`) e `src/cardapios/lib/consultas.ts`, cópias de
  `src/lib/formato.ts`, `formato.test.ts` e `consultas.ts`, com a api de `@/cardapios/dados/api`.
- Modify: `src/cardapios/dados/api.ts`, mudança marcada. Quando a resposta for 500 com o texto genérico do servidor
  ("Erro inesperado no servidor (veja o terminal)"), o `ErroApi` passa a ter a mensagem
  `'Não foi possível concluir agora. Confira a sua conexão e tente de novo.'` (`// TEXTO NOVO`), com o mesmo status. O
  erro original vai para `console.error`.

- [ ] **Step 1: Linha de base.** No gerador, rode `npx vitest run src/components src/lib` e anote os números.
- [ ] **Step 2: Escrever os testes que falham:**
  - `src/test/cardapios-tema.test.tsx`: um elemento com `bg-accent` dentro de `.tema-cardapios` tem um fundo diferente
    do de fora. Confira pela regra CSS gerada ou pela presença das variáveis no arquivo.
  - `api.test.ts`: um servidor que responde 500 genérico vira `ErroApi` com a mensagem nova e status 500. Um 409 do
    servidor chega com a mensagem do gerador e status 409. Isso cobre a pendência "ErroApi com status ≠ 0 não testado".
  - O teste do `Cabecalho`: não há `heading` de nível 1 e o `texto` aparece numa InfoDica.
- [ ] **Step 3:** Copiar e implementar.
- [ ] **Step 4: Rodar** `npx vitest run src/cardapios src/test/cardapios-tema.test.tsx`. Esperado: os números do
  Step 1 e os novos, todos passando.
- [ ] **Step 5: Commit.** `feat(cardapios): tema, peças comuns e mensagens de erro do gerador no Regra+`

---

### Task 2: Os modelos de proposta

**Files:**
- Create: `src/cardapios/modelos/**`, cópia literal de `src/templates/**` do gerador (comum, modelo-01, modelo-02,
  modelo-03, modelo-bar, modelo-carta, `registro.ts`, `tipos.ts`, com os testes e o CSS).
- Create: as fontes e imagens de `src/assets/**` que os modelos usam, num lugar equivalente (por exemplo,
  `src/cardapios/modelos/assets/`), com os caminhos ajustados.
- O `comum/paletas.ts` da parte 1 é substituído pela cópia completa, que é idêntica.

- [ ] **Step 1: Linha de base:** no gerador, `npx vitest run src/templates`. Anote os números.
- [ ] **Step 2:** Copiar e ajustar só imports e caminhos de assets. Entram no projeto estrito
  (`tsconfig.cardapios.json` já inclui `src/cardapios/modelos/**`, com `jsx` ligado). Se um modelo importar algo de
  tela do gerador, pare e relate.
- [ ] **Step 3: Rodar** `npx vitest run src/cardapios/modelos`. Esperado: os números do Step 1.
- [ ] **Step 4:** `npm run build` e conferir que as fontes e imagens vão para `dist/assets`.
- [ ] **Step 5: Commit.** `feat(cardapios): modelos de proposta do gerador (01, 02, 03, Carta e Bar)`

---

### Task 3: Moldura, rotas, escopo e só leitura

**Files:**
- Create: `src/cardapios/telas/LayoutDosCardapios.tsx`, no modelo de `src/encomendas/telas/LayoutDasEncomendas.tsx`:
  - monta **um** `ServidorDosCardapios` e o `div.tema-cardapios`;
  - mostra as abas "Meus cardápios" (`/cardapios`), "Banco de itens" (`/cardapios/banco-de-itens`) e "Meu buffet"
    (`/cardapios/meu-buffet`), com os nomes do gerador;
  - leva o seletor do admin para o cabeçalho;
  - desenha o `<Outlet/>`.
- Create: `src/cardapios/telas/caminhos.ts`:
  ```ts
  export const caminhos = { inicio: '/cardapios', cardapio: (id: string) => `/cardapios/${id}`, bancoDeItens: '/cardapios/banco-de-itens', meuBuffet: '/cardapios/meu-buffet', proposta: (id: string) => `/cardapios/propostas/${id}`, impressao: (id: string) => `/cardapios/${id}/imprimir`, resumo: (id: string) => `/cardapios/propostas/${id}/resumo` } as const;
  ```
  Todo link copiado do gerador passa a usar `caminhos` (`// MUDANÇA NO REGRA+`).
- Modify: `src/App.tsx`, com rotas lazy dentro de `<ProtectedRoute feature="produtos"><LayoutDosCardapios/></ProtectedRoute>`:
  - `/cardapios`, `/cardapios/:id`, `/cardapios/banco-de-itens` e `/cardapios/meu-buffet`;
  - `/cardapios/propostas/:id`, que nesta parte mostra só o aviso `'A proposta do cliente chega na próxima etapa.'`
    (`// TEXTO NOVO`).
  Nada no NAV.
- Modify: `src/lib/page-title.ts`, com "Cardápios", "Banco de itens", "Meu buffet" e o nome do cardápio aberto (ou
  "Cardápio").
- Modify: `src/cardapios/dados/servidor-do-escopo.tsx`. O app e os repositórios passam a ser montados por
  `[catalogo, dono]`, e não mais por `pronto`, para que um `pronto` que pisca não recrie nada (pendência da parte 1).
- Modify: `src/cardapios/dados/escopo-dos-cardapios.tsx`. No seletor, a opção que hoje se chama "Todos os buffets"
  aparece, só nos Cardápios, como `'Regra 3'` (`// TEXTO NOVO`), porque é isso que ela mostra (pendência da parte 1).
  Se o `BuffetPicker` não aceitar um rótulo trocado, acrescente uma prop opcional com valor padrão igual ao de hoje.
- **Só leitura:** com `podeEditar` falso (membro sem `canEdit`), o layout mostra no lugar das telas o aviso
  `'Seu acesso a Cardápios é só para ver. Peça a quem administra o buffet para liberar a edição.'` (`// TEXTO NOVO`).
  Um modo de só ver os cardápios fica para depois (decisão registrada).
- **Troca de buffet no seletor com um cardápio aberto:** o `ServidorDosCardapios` já desmonta as telas. Quando há
  alteração não salva, o aviso de saída do gerador (`aviso-de-saida.tsx`) aparece antes da troca. Se isso não couber
  sem mexer no seletor, a troca leva para `/cardapios`.

- [ ] **Step 1: Escrever os testes que falham** (`src/test/cardapios-layout.test.tsx`):
  - as abas levam aos 3 endereços;
  - o membro só de leitura vê o aviso e nenhuma tela;
  - o admin vê o seletor com "Regra 3";
  - existe um único `ServidorDosCardapios` mesmo navegando entre as abas (conte as chamadas a `criarApp` ou a
    `ligarServidor`);
  - `/cardapios/propostas/x` mostra o aviso;
  - nenhum item novo no NAV da `Sidebar`;
  - os títulos novos no `page-title`.
- [ ] **Step 2:** Ver falhar. **Step 3:** Implementar. **Step 4:** Ver passar.
- [ ] **Step 5: Commit.** `feat(cardapios): moldura, rotas e escopo dos cardápios (fora do menu)`

---

### Task 4: Meus cardápios e Criar

**Files:**
- Create: `src/cardapios/telas/inicio/` (`meus-cardapios.tsx` e `capa-do-cartao.tsx`, com os testes) e
  `src/cardapios/telas/criar/` (`etapa-criar.tsx`, com o teste), cópias de `src/features/inicio` e
  `src/features/criar`.
- Create: `src/cardapios/telas/testes-apoio/`, cópia de `testes/telas-apoio.tsx`, `testes/editor-apoio.tsx` e
  `testes/preparar-telas.ts` (os ajudantes dos testes de tela do gerador), no projeto do app.
- Create: `src/pages/cardapios/MeusCardapiosPage.tsx`, que é só o embrulho da rota.

Meus cardápios faz o mesmo que no gerador: lista, pastas, lixeira (restaurar e apagar de vez), duplicar, renomear,
apagar, criar e "usar para um cliente". O último cria a proposta e leva para `caminhos.proposta(id)`, o aviso da
Task 3.

- [ ] **Step 1: Linha de base:** no gerador, `npx vitest run src/features/inicio src/features/criar`.
- [ ] **Step 2:** Copiar. As mudanças são: imports, `caminhos`, o `Cabecalho` da Task 1 e a api da parte 1. Os testes
  vêm com as mesmas mudanças.
- [ ] **Step 3: Rodar.** Esperado: os números do Step 1, com as mudanças de teste listadas.
- [ ] **Step 4: Commit.** `feat(cardapios): Meus cardápios e criar cardápio (telas do gerador)`

---

### Task 5: O cardápio e os passos 1 a 3 (Modelo, Serviços, Formato)

**Files:**
- Create: `src/cardapios/telas/cardapio/`, cópia de `src/features/cardapio/` **sem** `editor.tsx` e `editor.test.tsx`,
  que são do passo Finalizar e vêm na parte 3.
- Create: `src/cardapios/telas/modelo/` e `src/cardapios/telas/tipo/`, cópias de `src/features/modelo` e
  `src/features/tipo`, com os testes.
- Create: `src/pages/cardapios/CardapioPage.tsx`.

**Única mudança no passo 6:** onde o gerador desenha o passo Finalizar (o editor), entra o aviso
`'O passo Finalizar chega na próxima etapa.'` (`// TEXTO NOVO`). Avançar até o passo 6 funciona e salva como no
gerador.

- [ ] **Step 1: Linha de base:** no gerador, `npx vitest run src/features/cardapio src/features/modelo src/features/tipo`,
  sem `editor.test.tsx`.
- [ ] **Step 2:** Copiar e ajustar.
- [ ] **Step 3: Teste novo** (Review Focus): com o servidor em memória da parte 1, salvar no passo 3, recriar a tela
  (como um recarregar) e conferir que ela abre no passo 3 com o que foi salvo.
- [ ] **Step 4: Rodar.** Esperado: os números do Step 1 e o novo.
- [ ] **Step 5: Commit.** `feat(cardapios): o cardápio e os passos Modelo, Serviços e Formato`

---

### Task 6: Passo 4 (Itens)

**Files:**
- Create: `src/cardapios/telas/estrutura/`, cópia de `src/features/estrutura` (`adicionar-categoria`, `busca`,
  `etapa-estrutura`, `linha-do-item`, `parte`, `titulo-da-estrutura`), com o teste.

- [ ] **Step 1:** Linha de base no gerador. **Step 2:** Copiar e ajustar. **Step 3:** Rodar (os números da linha de
  base). **Step 4: Commit.** `feat(cardapios): passo Itens`

---

### Task 7: Passo 5 (Planilha)

**Files:**
- Create: `src/cardapios/telas/planilha/`, cópia de `src/features/planilha` (`calculo-da-quantidade`, `equipe`,
  `etapa-planilha`, `outros-custos`, `resumo`, `tabela-de-itens`), com o teste.

- [ ] **Step 1:** Linha de base no gerador.
- [ ] **Step 2:** Copiar e ajustar.
- [ ] **Step 3: Teste novo** de números iguais: um cardápio do catálogo mini, com 100 convidados, mostra na Planilha
  o mesmo subtotal, total e por convidado que `calcularCardapio` do núcleo devolve. É a prova de tela dos "mesmos
  números".
- [ ] **Step 4:** Rodar. **Step 5: Commit.** `feat(cardapios): passo Planilha`

---

### Task 8: Banco de itens e Meu buffet

**Files:**
- Create: `src/cardapios/telas/itens/` (`banco-de-itens.tsx` e `ficha-do-item.tsx`, com o teste) e
  `src/cardapios/telas/buffet/` (`meu-buffet.tsx`, com o teste), cópias de `src/features/itens` e
  `src/features/buffet`.
- Create: `src/pages/cardapios/BancoDeItensPage.tsx` e `MeuBuffetPage.tsx`.
- Os logos do Meu buffet usam `api.enviarImagem` e `urlDaImagem`. Depois de enviar e ao abrir a tela, chame
  `prepararImagens([...arquivos])` antes de desenhar, para que a URL assinada exista (pendência da parte 1). Com a URL
  vazia, o comportamento é o mesmo do gerador sem logo.

- [ ] **Step 1:** Linha de base no gerador.
- [ ] **Step 2:** Copiar e ajustar.
- [ ] **Step 3: Teste novo:** enviar um logo PNG chama `prepararImagens` com o nome devolvido, e o `<img>` recebe a
  URL resolvida.
- [ ] **Step 4:** Rodar. **Step 5: Commit.** `feat(cardapios): Banco de itens e Meu buffet`

---

### Task 9: Prévia, navegador de verdade e conferência

**Files:**
- Create: `harness-cardapios.html` e `src/__harness_cardapios.tsx`, no jeito do `harness-itens.html` da parte 1:
  - as telas de verdade com o `criarApp` da parte 1 sobre **repositórios em memória**, sem Supabase e sem login;
  - o catálogo real do código e dados de exemplo (2 cardápios prontos e 1 proposta);
  - `?parte=inicio|cardapio-passo1…passo5|banco-de-itens|meu-buffet|celular`.
  Não entra na build (conferir `vite.config.ts`).
- Create, se faltar: repositórios em memória para os 7 de configuração, para os cardápios e para as fotos, em
  `src/cardapios/telas/testes-apoio/repositorios-em-memoria.ts`.

- [ ] **Step 1:** `npm run typecheck`, `npm run lint` (sem erro novo nos arquivos desta parte) e `npm test` completo.
  Rode os instáveis conhecidos sozinhos, com `--testTimeout=30000` se for o caso, e relate.
- [ ] **Step 2:** `npm run build`. Agora que as rotas importam as telas, confira:
  - que o catálogo sai em chunks próprios (não no chunk de entrada);
  - que não há `node:` vindo de `cardapios` em `dist/assets/*.js`.
- [ ] **Step 3 (controlador): navegador de verdade.** Abrir o harness no Chrome (o navegador do app) e no Firefox, se
  disponível. Em cada um:
  - enviar um logo no Meu buffet, o que testa o FormData pelo `app.request` e o `bodyLimit` do hono;
  - criar um cardápio, ir até a Planilha e voltar;
  - conferir que não há erro no console.
  Tirar as fotos no desktop (1366) e no celular (375).
- [ ] **Step 4 (controlador): entregar ao usuário, sem push:**
  - as fotos para aprovação;
  - os `// TEXTO NOVO`;
  - a lista das mudanças em arquivos copiados.

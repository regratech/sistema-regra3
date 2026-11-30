# Biblioteca da Regra 3 para os buffets — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o buffet copia da Biblioteca da Regra 3 (itens, fichas, preparos, materiais), vê o que a Regra 3 atualizou
depois e escolhe "Trazer a mudança" ou "Manter o meu"; mais a tela Início do cadastro.

**Architecture:** a cópia e a atualização acontecem **no banco**, em funções `security invoker` numa operação só (tudo ou
nada), com um índice único `(empresa_id, origem_id)` que impede duplicar. O domínio puro (`src/itens/dominio/biblioteca.ts`)
decide quem está atualizado e monta o antes → depois; a camada de dados chama as funções e copia as fotos no Storage; as
telas reaproveitam as listas e painéis de hoje.

**Tech Stack:** React 18 + TS + Vite + Tailwind + shadcn, TanStack Query, Supabase (Postgres + RLS + Storage), Vitest +
Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-30-biblioteca-para-os-buffets-design.md` (aprovado 30/11/2026). Base:
`docs/superpowers/specs/2026-11-23-cadastro-de-itens-design.md` (5.2, 5.6).

## Global Constraints

- Código, comentários, interface e commits em **português**; commit termina com
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Textos novos com `// TEXTO NOVO`.
- `CLAUDE.md`: InfoDica no lugar de parágrafo explicativo; `FiltroDropdown`, nunca `<select>`; rótulo de filtro sem prefixo;
  título só no cabeçalho (`src/lib/page-title.ts`), sem `<h1>`; página `max-w-7xl px-4 md:px-8` sem `mx-auto`. Só tokens de
  `src/index.css`, `rounded-md/lg`, ícones `lucide-react`, telas claras.
- **Banco: só acrescenta.** Nada muda de sentido em `cad_item*`, `cad_ficha*`, `cad_acervo`, `prod_*`, `prec_*`, `dim_*`,
  `cardapio_*`. Migração com `do $pre$`, `set local lock_timeout = '5s'`, arquivo `ROLLBACK-<nome>.sql`, cabeçalho "Aplicar
  o arquivo inteiro numa transação só". Número a partir de **`20261130120000`**. Aplicada **à mão pelo usuário**; o agente
  não aplica. ROLLBACK que apaga bucket usa o bloco `do $bucket$ … exception when others then raise warning` (neste
  projeto o Supabase recusa apagar bucket por SQL).
- Funções novas **`security invoker`**: a RLS de hoje continua sendo a porta (o buffet lê a biblioteca e escreve só no dele).
- Rotas novas fora do menu (`NAV` não muda), com `<ProtectedRoute feature="produtos">`.
- Nada de push nem publicação sem o ok do usuário. Trabalhar em `C:\dev\regramais-acervo`, ramo
  `biblioteca-para-os-buffets`. Não mexer em `C:\dev\regramais-cadastro` (Cardápios, outra conversa).
- Testes nunca leem nem gravam dados reais. `npm run typecheck`, `npx eslint <arquivos>` e o teste focado antes de cada
  commit. Teste de outra área que estoure 5 s com a máquina carregada: rodar de novo com `--testTimeout=60000`.
- **Regras do produto (decididas com o usuário):**
  - O custo que o buffet digitou vale sempre: a mudança de custo da Regra 3 só chega como "Usar o da Regra 3" /
    "Dispensar". Item: preço, embalagem e unidade andam juntos (`preco_embalagem`, `quantidade_embalagem`,
    `tipo_embalagem`, `unidade`, `preco_base_fonte`, `preco_base_data`). Acervo: `preco_compra`, `preco_base_fonte`,
    `preco_base_data`.
  - "Trazer a mudança" nunca traz fornecedores, observações, `ativo`; no Acervo nunca traz `quantidade` nem
    `fator_locacao_pct`; a foto só vem se o buffet ainda tem a foto que veio da Regra 3.
  - Preço da biblioteca sem fonte conta como preço de base: a cópia grava `coalesce(fonte, 'Regra 3')` e
    `coalesce(data, current_date)`.

## Review Focus

- **Copiar a mesma ficha duas vezes (ou duas fichas que usam o mesmo item)** → nenhum item ou preparo duplicado no buffet
  (Task 1, teste no banco na Task 7).
- **Preparo dentro de preparo** → a cópia da ficha traz os dois níveis e nenhuma linha do buffet aponta para a biblioteca
  (Task 1).
- **Buffet com preço próprio e a Regra 3 muda a embalagem** → "Trazer a mudança" mantém preço e embalagem do buffet; só
  "Usar o da Regra 3" troca o bloco (Tasks 1, 2 e 4).
- **Admin (Regra 3) abrindo a biblioteca** → não vê "Copiar" nem avisos; o banco recusa copiar sem empresa (Tasks 1 e 5).
- **Foto que o buffet subiu** → nunca trocada por "Trazer"; foto copiada da Regra 3 é trocada e a antiga sai (Tasks 2 e 3).

---

## File Structure

- `supabase/migrations/20261130120000_biblioteca_para_os_buffets.sql` (+ ROLLBACK): índices únicos e as funções.
- `src/itens/dominio/biblioteca.ts`: quem está atualizado, antes → depois, regras de custo e de foto. Puro.
- `src/itens/dados/biblioteca-store.ts` e `biblioteca-consultas.ts`: chamadas às funções, cópia de foto, a biblioteca vista
  pelo buffet, as atualizações.
- `src/itens/telas/atualizacao-da-regra3.tsx`: o bloco "A Regra 3 atualizou…" (usado nos 3 painéis).
- `src/pages/itens/BibliotecaPage.tsx`, `src/itens/telas/selecao-da-biblioteca.tsx`: a biblioteca para o buffet.
- `src/pages/itens/InicioDosItensPage.tsx`: a tela Início.
- Modificar: `ItensCompradosPage.tsx`, `FichasPage.tsx`, `FichaPage.tsx`, `AcervoPage.tsx`, `painel-do-item.tsx`,
  `painel-do-acervo.tsx`, `ficha-tecnica.tsx`, `lista-de-itens.tsx`, `lista-de-fichas.tsx`, `lista-do-acervo.tsx`,
  `src/App.tsx`, `src/lib/page-title.ts`, `src/__harness_itens.tsx`.

---

### Task 1: As funções da biblioteca no banco

**Files:**
- Create: `supabase/migrations/20261130120000_biblioteca_para_os_buffets.sql`,
  `supabase/migrations/ROLLBACK-20261130120000_biblioteca_para_os_buffets.sql`
- Test: `src/test/itens-biblioteca-migracao.test.ts` (contrato no texto do SQL, no estilo de
  `src/test/itens-acervo-migracao.test.ts`)

**Interfaces:**
- Produces (chamadas por `supabase.rpc`):
  - `public.cad_copiar_da_biblioteca(p_itens uuid[], p_fichas uuid[], p_acervo uuid[]) returns jsonb` →
    `{ "copiados": int, "ja_tinha": int, "junto": int, "acervo": [{ "id": uuid, "foto_da_biblioteca": text|null }] }`
    (`acervo` = os materiais **novos** do buffet que precisam da cópia da foto).
  - `public.cad_trazer_mudanca(p_tipo text, p_id uuid, p_usar_custo boolean default false) returns jsonb` →
    `{ "foto_da_biblioteca": text|null, "foto_antiga": text|null }` (`p_tipo` ∈ `'item' | 'ficha' | 'acervo'`; a foto só
    vem preenchida quando a tela deve copiar a foto nova e apagar a antiga).
  - `public.cad_manter_o_meu(p_tipo text, p_ids uuid[]) returns int` (quantos marcou).
  - `public.cad_usar_foto_copiada(p_id uuid, p_caminho text) returns void` (grava o caminho da foto copiada no material
    do buffet).

- [ ] **Step 1: Teste de contrato que falha.** O SQL tem:
  - `create unique index if not exists … on public.cad_item (empresa_id, origem_id) where empresa_id is not null and origem_id is not null`, e o mesmo em `cad_ficha` e `cad_acervo`;
  - as 4 funções `language plpgsql security invoker set search_path to 'public'`, `grant execute … to authenticated`,
    `revoke … from public, anon`;
  - `cad_copiar_da_biblioteca` começa com `v_empresa := private.empresa_produtos();` e recusa nulo
    (`'Só um buffet copia da biblioteca.'`); pega `pg_advisory_xact_lock(hashtext('cad_biblioteca:' || v_empresa::text))`;
    acha as dependências das fichas com `with recursive` sobre `cad_ficha_componente.preparo_id`; insere com
    `on conflict … do nothing` / reaproveita por `origem_id`; troca `item_id`/`preparo_id` dos componentes pela cópia do
    buffet; grava `preco_base_fonte = coalesce(b.preco_base_fonte, 'Regra 3')` e
    `preco_base_data = coalesce(b.preco_base_data, current_date)` só onde há preço; no acervo `quantidade` nula,
    `foto_caminho` nulo, `observacoes` nula; nunca copia `legado_*`;
  - `cad_trazer_mudanca`: compara `b.versao > m.origem_versao`; não traz `observacoes`, `ativo`, fornecedores; no acervo
    não traz `quantidade` nem `fator_locacao_pct`; o bloco de custo só quando o preço do buffet é de base ou vazio
    (`m.preco_base_fonte is not null` ou sem preço) **ou** `p_usar_custo`; na ficha, apaga e regrava os componentes com a
    troca para as cópias do buffet (copiando o que faltar); grava `origem_versao = b.versao`;
  - `cad_manter_o_meu` só grava `origem_versao = b.versao` nas linhas do buffet;
  - `notify pgrst, 'reload schema';`. O ROLLBACK tira as 4 funções e os 3 índices (sem `APAGA DADO`: nenhum dado sai).
- [ ] **Step 2:** `npx vitest run src/test/itens-biblioteca-migracao.test.ts` → FAIL (arquivo não existe).
- [ ] **Step 3:** Escrever os dois arquivos. A ordem dentro de `cad_copiar_da_biblioteca`: itens (pedidos + os das
  fichas e preparos), depois preparos em ordem de profundidade (os mais fundos primeiro), depois as fichas pedidas, depois
  os componentes, depois o acervo. `ja_tinha` conta o que já existia pela origem; `junto` conta as dependências novas.
- [ ] **Step 4:** O teste passa; `npm run typecheck`.
- [ ] **Step 5:** Commit `feat(itens): funções da biblioteca da Regra 3 para os buffets`.

### Task 2: O domínio da biblioteca

**Files:**
- Create: `src/itens/dominio/biblioteca.ts`
- Test: `src/test/itens-biblioteca-dominio.test.ts`

**Interfaces:**
- Consumes: `ItemComprado`, `situacaoDoPreco` (`itens.ts`); `FichaTecnica`, `ComponenteDaFicha` (`fichas.ts`);
  `ItemDeAcervo` (`acervo.ts`).
- Produces:
  ```ts
  export type TipoDaBiblioteca = 'item' | 'ficha' | 'acervo';
  export interface Versionado { id: string; versao: number; origem_id: string | null; origem_versao: number | null }
  export function estaAtualizadoNaRegra3(meu: Versionado, daBiblioteca: Map<string, Versionado>): boolean;
  export function contarAtualizados(meus: readonly Versionado[], daBiblioteca: Map<string, Versionado>): number;
  export interface Diferenca { campo: string; rotulo: string; antes: string; depois: string; grupo: 'geral' | 'custo' | 'foto' }
  export function diferencasDoItem(meu: ItemComprado, daBiblioteca: ItemComprado): Diferenca[];
  export function diferencasDoAcervo(meu: ItemDeAcervo, daBiblioteca: ItemDeAcervo): Diferenca[];
  export function diferencasDaFicha(meu: FichaTecnica, daBiblioteca: FichaTecnica): Diferenca[];
  export interface MudancaDosComponentes { entram: string[]; saem: string[]; mudam: string[] } // nomes, para a tela
  export function mudancaDosComponentes(meus: readonly ComponenteDaFicha[], daBiblioteca: readonly ComponenteDaFicha[], nomeDe: (c: ComponenteDaFicha) => string, origemDe: (c: ComponenteDaFicha) => string | null): MudancaDosComponentes;
  export function custoEhDoBuffet(meu: Pick<ItemComprado, 'preco_embalagem' | 'quantidade_embalagem' | 'preco_base_fonte'>): boolean; // situacaoDoPreco === 'proprio'
  export const PREFIXO_DA_FOTO_COPIADA = 'r3-';
  export function nomeDaFotoCopiada(fotoDaBiblioteca: string, empresaId: string): string; // `${empresaId}/r3-${basename}`
  export function fotoVeioDaRegra3(fotoDoBuffet: string | null): boolean;
  export function fotoMudouNaRegra3(fotoDoBuffet: string | null, fotoDaBiblioteca: string | null): boolean;
  ```
- [ ] **Step 1: Testes que falham:**
  - `estaAtualizadoNaRegra3`: `origem_versao 1` e biblioteca `versao 2` → `true`; versão igual → `false`; `origem_id` nulo
    ou ausente do mapa → `false`.
  - `diferencasDoItem`: só os campos que mudaram; nunca `observacoes`, `ativo`; preço/embalagem/unidade com
    `grupo: 'custo'` e rótulos pt-BR ("Preço da embalagem", "Embalagem", "Unidade"); valores formatados
    ("R$ 8,00", "395 g").
  - `diferencasDoAcervo`: nunca `quantidade`, `fator_locacao_pct`, `observacoes`; `preco_compra` em `'custo'`; foto em
    `'foto'` só quando `fotoVeioDaRegra3(meu) && fotoMudouNaRegra3(…)`.
  - `custoEhDoBuffet`: preço com fonte → `false`; sem preço → `false`; preço sem fonte → `true`.
  - `nomeDaFotoCopiada('regra3/abc.webp', 'emp1')` → `'emp1/r3-abc.webp'`; `fotoVeioDaRegra3('emp1/r3-abc.webp')` →
    `true`, `('emp1/xyz.jpg')` → `false`; `fotoMudouNaRegra3('emp1/r3-abc.webp', 'regra3/abc.webp')` → `false`,
    `('emp1/r3-abc.webp', 'regra3/def.webp')` → `true`.
  - `mudancaDosComponentes` compara pela origem (a linha do buffet aponta para a cópia; a da biblioteca, para o
    original): entra, sai, muda de quantidade/unidade.
- [ ] **Step 2:** `npx vitest run src/test/itens-biblioteca-dominio.test.ts` → FAIL.
- [ ] **Step 3:** Implementar em `src/itens/dominio/biblioteca.ts` (as listas de campos vêm dos gatilhos de versão de cada
  tabela, menos as exceções das Global Constraints).
- [ ] **Step 4:** PASS; typecheck; eslint.
- [ ] **Step 5:** Commit `feat(itens): domínio da biblioteca (atualizados e antes → depois)`.

### Task 3: Dados da biblioteca

**Files:**
- Create: `src/itens/dados/biblioteca-store.ts`, `src/itens/dados/biblioteca-consultas.ts`
- Test: `src/test/itens-biblioteca-dados.test.ts`

**Interfaces:**
- Consumes: Task 1 (as 4 RPCs); Task 2 (`nomeDaFotoCopiada`, `TipoDaBiblioteca`); `listarItens(tipo, null)`,
  `listarFichas(null)`, `listarComponentes(null)`, `listarAcervo(null)` (a biblioteca, já existentes); `BUCKET_ACERVO`,
  `removerFoto`, `fotoEhDoDono` (`acervo-store.ts`); `ProdutosEscopo`.
- Produces:
  ```ts
  export interface SelecaoDaBiblioteca { itens: string[]; fichas: string[]; acervo: string[] }
  export interface ResultadoDaCopia { copiados: number; ja_tinha: number; junto: number; fotosQueFalharam: number }
  export async function copiarDaBiblioteca(empresaId: string, sel: SelecaoDaBiblioteca): Promise<ResultadoDaCopia>; // RPC e depois copia as fotos
  export async function trazerMudanca(empresaId: string, tipo: TipoDaBiblioteca, id: string, usarCusto?: boolean): Promise<void>;
  export async function manterOMeu(tipo: TipoDaBiblioteca, ids: string[]): Promise<number>;
  export const chavesDaBiblioteca = { todos: ['biblioteca'] as const };
  export function useBibliotecaDaRegra3(escopo: ProdutosEscopo): { itens: ItemComprado[]; fichas: FichaTecnica[]; componentes: ComponenteDaFicha[]; acervo: ItemDeAcervo[]; carregando: boolean; erro: Error | null };
  export function useOrigensDoBuffet(escopo: ProdutosEscopo): Set<string>; // origem_id de tudo o que o buffet já copiou ("Já está no seu cadastro")
  export function useCopiarDaBiblioteca(escopo: ProdutosEscopo): UseMutationResult<ResultadoDaCopia, Error, SelecaoDaBiblioteca>;
  export function useTrazerMudanca(escopo: ProdutosEscopo): UseMutationResult<void, Error, { tipo: TipoDaBiblioteca; id: string; usarCusto?: boolean }>;
  export function useManterOMeu(escopo: ProdutosEscopo): UseMutationResult<number, Error, { tipo: TipoDaBiblioteca; ids: string[] }>;
  ```
  A biblioteca só carrega para buffet (`escopo.pronto && !escopo.isAdmin`); as mutações invalidam `['biblioteca']`,
  `chavesDosItens`, `chavesDasFichas`, `chavesDoAcervo` do dono.
- [ ] **Step 1: Testes que falham** (com o falso do supabase dos testes de `itens-acervo-dados`):
  - `copiarDaBiblioteca` chama `rpc('cad_copiar_da_biblioteca', { p_itens, p_fichas, p_acervo })`; para cada
    `acervo[i]` com foto, `storage.from('acervo-fotos').copy('regra3/abc.webp', 'emp1/r3-abc.webp')` e
    `rpc('cad_usar_foto_copiada', { p_id, p_caminho: 'emp1/r3-abc.webp' })`; uma cópia de foto que falha conta em
    `fotosQueFalharam` e não lança.
  - `trazerMudanca` com `foto_da_biblioteca` e `foto_antiga` no retorno: copia a nova, grava o caminho, depois remove a
    antiga **só se** `fotoEhDoDono(empresaId, antiga)`.
  - erro da RPC vira `Error` com a mensagem do banco; `'Só um buffet copia da biblioteca.'` chega igual.
  - `manterOMeu` devolve o número da RPC.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** PASS; typecheck; eslint.
- [ ] **Step 5:** Commit `feat(itens): dados da biblioteca (copiar, trazer, manter)`.

### Task 4: Avisos nas listas e nos painéis do buffet

**Files:**
- Create: `src/itens/telas/atualizacao-da-regra3.tsx`
- Modify: `src/pages/itens/ItensCompradosPage.tsx`, `FichasPage.tsx`, `FichaPage.tsx`, `AcervoPage.tsx`,
  `src/itens/telas/painel-do-item.tsx`, `painel-do-acervo.tsx`, `ficha-tecnica.tsx`, `lista-de-itens.tsx`,
  `lista-de-fichas.tsx`, `lista-do-acervo.tsx`
- Test: `src/test/itens-biblioteca-avisos.test.tsx`

**Interfaces:**
- Consumes: Task 2 (`estaAtualizadoNaRegra3`, `diferencas*`, `mudancaDosComponentes`, `custoEhDoBuffet`); Task 3
  (`useBibliotecaDaRegra3`, `useTrazerMudanca`, `useManterOMeu`).
- Produces: `export function AtualizacaoDaRegra3(props: { tipo: TipoDaBiblioteca; diferencas: Diferenca[]; componentes?: MudancaDosComponentes; custoEhDoBuffet: boolean; ocupado: boolean; onTrazer: () => void; onUsarCusto: () => void; onManter: () => void }): JSX.Element`.
- [ ] **Step 1: Testes que falham** (páginas com o store falso, como `itens-acervo-tela.test.tsx`):
  - buffet com 2 itens copiados, 1 atualizado → etiqueta "1 atualizado na Regra 3" (`// TEXTO NOVO`); clicar filtra; a
    linha tem a marca; o admin não vê etiqueta nem bloco.
  - painel do item atualizado mostra "A Regra 3 atualizou este item", o antes → depois (ex.: "Marca: Nestlé → Italac") e
    "Trazer a mudança" / "Manter o meu"; clicar chama `trazerMudanca(empresa, 'item', id, false)` / `manterOMeu('item', [id])`.
  - buffet com preço próprio e embalagem mudada: o custo aparece à parte, "A Regra 3 tem outro custo: R$ 12,90 a caixa
    de 1 kg", com "Usar o da Regra 3" (→ `usarCusto: true`) e "Dispensar" (→ `manterOMeu`); "Trazer a mudança" não manda
    `usarCusto`.
  - ficha atualizada mostra "Os ingredientes mudaram" com o que entra/sai/muda.
  - lista filtrada em "atualizados" tem "Trazer todas" e "Manter todas" (o custo próprio fica fora do "Trazer todas").
  - lista vazia do buffet mostra "Copiar da biblioteca →" (link para `/itens/biblioteca?tipo=<tipo>`); o cabeçalho tem
    "Copiar da biblioteca" para o buffet, não para o admin.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** `npx vitest run src/test/itens-`; typecheck; eslint.
- [ ] **Step 5:** Commit `feat(itens): avisos de atualização da Regra 3 nas listas e painéis`.

### Task 5: A Biblioteca da Regra 3 para o buffet

**Files:**
- Create: `src/pages/itens/BibliotecaPage.tsx`, `src/itens/telas/selecao-da-biblioteca.tsx`
- Modify: `src/App.tsx` (rota lazy `/itens/biblioteca`, sem item no `NAV`), `src/lib/page-title.ts`
  ("Biblioteca da Regra 3"), as listas (prop opcional de seleção)
- Test: `src/test/itens-biblioteca-tela.test.tsx`

**Interfaces:**
- Consumes: Task 3 (`useBibliotecaDaRegra3`, `useOrigensDoBuffet`, `useCopiarDaBiblioteca`); as listas e painéis de hoje.
- Produces: a rota `/itens/biblioteca?tipo=alimento|bebida|suprimento|acervo|preparo|prato` (padrão `alimento`).
- [ ] **Step 1: Testes que falham:**
  - abas/filtro por tipo; busca e filtros como nas listas; a linha já copiada mostra "Já está no seu cadastro" e não é
    selecionável.
  - selecionar 2 e "Copiar 2" chama `copiar({ itens: [a, b], fichas: [], acervo: [] })`; "Selecionar todos" respeita a
    busca.
  - copiar uma ficha mostra antes a confirmação "e mais N itens e M preparos que ela usa" (contando só o que o buffet
    ainda não tem); depois, o toast "Copiados: 3 (2 que vieram junto)".
  - `fotosQueFalharam > 0` → toast de aviso "N fotos não vieram; dá para enviar pelo material.".
  - admin abrindo a rota → mensagem "A biblioteca é o seu cadastro." com link para as listas; sem "Copiar".
  - a rota não está no `NAV`.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** PASS; typecheck; eslint.
- [ ] **Step 5:** Commit `feat(itens): biblioteca da Regra 3 para o buffet (fora do menu)`.

### Task 6: A tela Início do cadastro

**Files:**
- Create: `src/pages/itens/InicioDosItensPage.tsx`
- Modify: `src/App.tsx` (rota lazy `/itens`), `src/lib/page-title.ts` ("Itens do buffet")
- Test: `src/test/itens-inicio-tela.test.tsx`

**Interfaces:**
- Consumes: `useItens`, `useCadastroDasFichas`, `useAcervo`, Task 3 `useBibliotecaDaRegra3`, Task 2 `contarAtualizados`.
- [ ] **Step 1: Testes que falham:**
  - aviso no topo "A Regra 3 atualizou 3 itens que você copiou" com link para a lista filtrada; some com 0; o admin não vê.
  - seção "O que você compra" (Alimentos, Bebidas, Suprimentos) e "O que você tem e o que você prepara" (Acervo,
    Preparos, Fichas): cada cartão com a contagem e as pendências (sem preço; fichas estimadas; atualizados); cartão vazio
    com "Copiar da biblioteca →"; o cartão da Biblioteca da Regra 3 no fim.
  - cada cartão leva à rota dele.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** PASS; typecheck; eslint.
- [ ] **Step 5:** Commit `feat(itens): tela início do cadastro de itens (fora do menu)`.

### Task 7: Conferir e mostrar

- [ ] **Step 1:** `npm run typecheck`; eslint nos arquivos do ramo; `npm test` completo (timeouts de outras áreas: de novo
  com `--testTimeout=60000`).
- [ ] **Step 2:** Harness: `?parte=biblioteca`, `?parte=atualizacao` e `?parte=inicio` em `src/__harness_itens.tsx`, com
  dados de mentira de um buffet (cópias com versão antiga, um preço próprio). Commit `test(itens): harness da biblioteca`.
- [ ] **Step 3 (controlador):** teste da migração no banco real numa transação desfeita, simulando um usuário de buffet
  (`set local role authenticated` + `request.jwt.claims` de um usuário de teste): copiar uma ficha com preparo dentro de
  preparo, copiar de novo (0 novos), a Regra 3 mudar um item e a ficha, trazer, manter, custo próprio preservado, admin
  recusado, buffet tentando escrever na biblioteca recusado; ROLLBACK. Fotos das telas, envio dos arquivos ao usuário,
  conferência depois de aplicado e o PR, só com o ok dele.

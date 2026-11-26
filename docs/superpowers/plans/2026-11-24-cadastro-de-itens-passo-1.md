# Cadastro de itens — Passo 1 (itens comprados) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Criar o cadastro de **itens comprados** (Alimentos, Bebidas, Suprimentos) com fornecedores, passar a base da
Regra 3 (`prod_produto`/`prod_preco`) para ele e trazer os Suprimentos do Meu Buffet. Tudo fica **fora do menu**.

**Architecture:** Tabelas novas `cad_item` e `cad_item_fornecedor` (só acrescentar; `prod_*` não muda). Código novo em
`src/itens/` (`dominio/`, `dados/`, `telas/`), seguindo o desenho de `src/lib/produtos*.ts` e `src/hooks/use-produtos.ts`.
As contas de unidade vêm de `src/encomendas/dominio/insumos.ts`. Uma página com o tipo como parâmetro serve
`/itens/alimentos`, `/itens/bebidas` e `/itens/suprimentos`.

**Tech Stack:** React 18 + TypeScript + Vite + Tailwind + shadcn (`src/components/ui`), TanStack Query, Supabase
(Postgres + RLS), Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-23-cadastro-de-itens-design.md`. Seções que valem aqui: 3, 5.1, 5.3, 5.5, 5.6
e 7. A prévia é `.superpowers/brainstorm/407-1795439837/content/biblioteca-v2.html`, parte 2 ("Uma lista").

## Global Constraints

- Código, comentários, interface e mensagens de commit em **português**. Commit termina com
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- `CLAUDE.md`: InfoDica no lugar de parágrafo explicativo; `FiltroDropdown`, nunca `<select>`; rótulo de filtro sem
  prefixo; título só no cabeçalho (`src/lib/page-title.ts`), sem `<h1>` no corpo; página `max-w-7xl px-4 md:px-8` sem
  `mx-auto`; no celular, filtros dois por linha.
- **Banco: só acrescentar.** Nada de apagar, renomear ou mudar o tipo de `prod_*`, `prec_*`, `dim_*` ou
  `fornecedor_insumo`.
- Toda migração tem o bloco `do $pre$` de pré-requisitos, `set local lock_timeout = '5s'` e um arquivo
  `ROLLBACK-<mesmo nome>.sql`. As migrações são **aplicadas à mão pelo usuário**. O agente não aplica nada no banco.
- **Nada de push e nada de publicar sem o ok do usuário.** O `master` vai direto para a Vercel.
- Os testes nunca leem nem gravam dados reais. Chaves nunca no chat. Senha nunca digitada pelo agente.
- Só os tokens de `src/index.css` (sem cor solta), cantos `rounded-md`/`rounded-lg`, ícones `lucide-react`. As telas são
  claras.
- Textos novos de tela levam o comentário `// TEXTO NOVO` e vão para a aprovação do usuário junto com a prévia.
- FC: o `fator_correcao` migrado é FC real. "Sem FC" só existe em item novo sem valor. Suprimento não tem FC.
- Unidades: `g`, `kg`, `ml`, `L`, `und`, as de `UNIDADES` em `src/encomendas/dominio/insumos.ts`.
- Antes de cada commit: `npm run typecheck`, `npx eslint <arquivos tocados>` e o teste focado. O
  `npm test` completo roda uma vez, no fim (Task 9).

## Review Focus

- Item sem preço, ou com quantidade na embalagem 0 ou vazia → aparece "sem preço", nunca `NaN`, `Infinity` ou R$ 0,00
  (Task 1).
- Busca sem acento e sem diferença de maiúscula: "limao" acha "Limão siciliano", e "hf002" acha pelo código (Task 1).
- Número digitado com vírgula ("1,35", "R$ 14,50") → grava 1.35 e 14.5. Valor zero ou negativo é recusado com mensagem
  (Task 6).
- A migração da base rodada duas vezes não duplica nada. Produto sem preço vira "sem preço". `un` vira `und` com a
  quantidade igual à embalagem (Task 3).
- Buffet com papel de leitura (membro sem `canEdit`) não vê "+ Novo", "Editar" nem "Ligar fornecedor". Um item da
  biblioteca (`empresa_id` nulo) nunca aparece editável para o buffet (Tasks 5 e 7).

---

### Task 0: Área de trabalho

**Files:**
- Create: worktree `C:\dev\regramais-cadastro`, ramo `cadastro-itens-passo-1`, a partir de `origin/master`.
- Move: `docs/superpowers/specs/2026-11-23-cadastro-de-itens-design.md` e este plano, que hoje estão sem commit em
  `C:\dev\sistema-regra3`, para o worktree.

- [ ] **Step 1:** `git -C C:/dev/sistema-regra3 fetch origin` e
  `git -C C:/dev/sistema-regra3 worktree add C:/dev/regramais-cadastro -b cadastro-itens-passo-1 origin/master`. **Não
  mexer** no ramo `encomendas-parte-3` nem nos arquivos dele.
- [ ] **Step 2:** Copiar `.env` de `C:\dev\sistema-regra3` para o worktree e rodar `npm ci`. Esperado: termina sem erro.
- [ ] **Step 3:** Copiar o desenho e este plano para os mesmos caminhos no worktree e apagar as cópias sem commit de
  `C:\dev\sistema-regra3` (só esses dois arquivos). Copiar também
  `C:\dev\sistema-regra3\.superpowers\brainstorm\407-1795439837\content\biblioteca-v2.html` para
  `docs/superpowers/specs/2026-11-23-cadastro-de-itens-previa.html`.
- [ ] **Step 4:** Commit: `docs(itens): desenho, prévia e plano do passo 1 do cadastro de itens`.

---

### Task 1: O domínio dos itens comprados

**Files:**
- Create: `src/itens/dominio/itens.ts`
- Test: `src/test/itens-dominio.test.ts`

**Interfaces:**
- Consumes: `UNIDADES`, `type Unidade`, `converter` de `@/encomendas/dominio/insumos`.
- Produces:
  ```ts
  export type TipoDeItem = 'alimento' | 'bebida' | 'suprimento';
  export interface ItemComprado {
    id: string; empresa_id: string | null; tipo: TipoDeItem;
    codigo: string | null; nome: string; categoria: string; subcategoria: string | null;
    unidade: Unidade; fc: number | null;               // null = sem FC (suprimento sempre null)
    tipo_embalagem: string | null;
    preco_embalagem: number | null;                     // null = sem preço
    quantidade_embalagem: number;                       // > 0, na unidade do item
    preco_base_fonte: string | null; preco_base_data: string | null; // preenchidos = preço de base
    marca: string | null; codigo_barras: string | null; observacoes: string | null; ativo: boolean;
    versao: number; origem_id: string | null; origem_versao: number | null;
    criado_em: string; atualizado_em: string;
  }
  export const CATEGORIAS_BEBIDA: readonly ['Bebidas sem álcool', 'Bebidas com álcool'];
  export const CATEGORIAS_ALIMENTO: readonly string[]; // as de CATEGORIAS_PRODUTO de src/lib/produtos.ts menos as de bebida
  export const SUBCATEGORIAS_SUPRIMENTO: readonly ['Descartáveis', 'Escritório', 'Higiene', 'Limpeza'];
  export function categoriasDoTipo(tipo: TipoDeItem): readonly string[];
  export function tipoPelaCategoria(categoria: string): 'alimento' | 'bebida';
  export function precoPorUnidade(i: Pick<ItemComprado,'preco_embalagem'|'quantidade_embalagem'>): number | null;
  export type SituacaoDoPreco = 'sem' | 'base' | 'proprio';
  export function situacaoDoPreco(i: Pick<ItemComprado,'preco_embalagem'|'quantidade_embalagem'|'preco_base_fonte'>): SituacaoDoPreco;
  export function rotuloDoPreco(i: ItemComprado): { principal: string; detalhe: string | null }; // "R$ 14,50/kg", "saco de 20 kg" | "preço de base"
  export function chaveDeBusca(texto: string): string; // sem acento, minúscula, um espaço
  export interface FiltroDeItens { busca: string; categorias: string[]; precos: SituacaoDoPreco[] }
  export function filtrarItens(itens: readonly ItemComprado[], f: FiltroDeItens): ItemComprado[];
  export function agruparPorCategoria(itens: readonly ItemComprado[]): { categoria: string; itens: ItemComprado[] }[];
  export type DadosDoItem = Omit<ItemComprado,'id'|'versao'|'origem_id'|'origem_versao'|'criado_em'|'atualizado_em'> & { id?: string };
  export function validarItem(d: Partial<DadosDoItem>): string[]; // lista de mensagens; vazia = ok
  export function lerNumero(texto: string): number | null;          // "1,35" → 1.35; "R$ 14,50" → 14.5; "" → null
  ```

- [ ] **Step 1: Escrever os testes que falham**, em `src/test/itens-dominio.test.ts`:
  - `precoPorUnidade({ preco_embalagem: 138, quantidade_embalagem: 20 })` → `6.9`. Com `preco_embalagem: null` → `null`.
    Com `quantidade_embalagem: 0` → `null`.
  - `situacaoDoPreco`: `null` → `'sem'`; com preço e `preco_base_fonte: 'Regra 3 (estimativa)'` → `'base'`; com preço e
    fonte `null` → `'proprio'`.
  - `rotuloDoPreco` de kg 14,5/1 com base → `{ principal: 'R$ 14,50/kg', detalhe: 'preço de base' }`. De kg 138/20
    próprio, `tipo_embalagem: 'saco'` → `{ principal: 'R$ 6,90/kg', detalhe: 'saco de 20 kg' }`. Sem preço →
    `{ principal: 'sem preço', detalhe: null }`.
  - `tipoPelaCategoria('Bebidas com álcool')` → `'bebida'`; `tipoPelaCategoria('Hortifrúti')` → `'alimento'`;
    `categoriasDoTipo('suprimento')` é igual a `SUBCATEGORIAS_SUPRIMENTO`; `CATEGORIAS_ALIMENTO` não tem nenhuma das
    `CATEGORIAS_BEBIDA`.
  - `filtrarItens` com `busca: 'limao'` acha "Limão siciliano"; com `busca: 'hf002'` acha o de `codigo: 'HF002'`; com
    `precos: ['sem']` traz só os sem preço; com listas vazias traz tudo.
  - `agruparPorCategoria` devolve os grupos em ordem alfabética (pt-BR) e os itens por nome dentro de cada um.
    Categoria vazia vira o grupo `'Sem categoria'`.
  - `validarItem`: nome vazio → contém `'Informe o nome.'`; `quantidade_embalagem: 0` → contém
    `'A quantidade na embalagem precisa ser maior que zero.'`; `preco_embalagem: -1` → contém
    `'O preço precisa ser maior que zero.'`; `tipo: 'suprimento', fc: 1.2` → contém
    `'Suprimento não tem fator de correção.'`; `fc: 0` → contém `'O fator de correção precisa ser maior que zero.'`.
    Todas com `// TEXTO NOVO`.
  - `lerNumero('1,35')` → 1.35; `lerNumero('R$ 1.234,50')` → 1234.5; `lerNumero('')` → null; `lerNumero('abc')` → null.
- [ ] **Step 2:** `npx vitest run src/test/itens-dominio.test.ts`. Esperado: FAIL (módulo não existe).
- [ ] **Step 3:** Implementar `src/itens/dominio/itens.ts` com as assinaturas acima. O dinheiro é formatado com `brl` de
  `src/lib/financeiro.ts`. `chaveDeBusca` usa `normalize('NFD')` e tira os diacríticos.
- [ ] **Step 4:** Rodar o teste. Esperado: PASS.
- [ ] **Step 5:** Commit: `feat(itens): domínio dos itens comprados (preço, categorias, busca, validação)`.

---

### Task 2: As tabelas novas

**Files:**
- Create: `supabase/migrations/20261124120000_cadastro_itens.sql`,
  `supabase/migrations/ROLLBACK-20261124120000_cadastro_itens.sql`
- Test: `src/test/itens-migracao.test.ts`

**Interfaces:**
- Produces: tabela `public.cad_item`, com as colunas de `ItemComprado` (Task 1) e mais `legado_produto_id uuid unique
  references public.prod_produto(id) on delete set null`. Tabela `public.cad_item_fornecedor`, com `id`, `empresa_id`
  (not null), `item_id` (→ `cad_item`, cascade), `fornecedor_id` (→ `dim_fornecedor`, cascade), `preco numeric null`,
  `unidade text null`, `preferencial boolean not null default false` e `atualizado_em`.

- [ ] **Step 1: Escrever o teste de contrato que falha**, no estilo de `describe('a migração')` em
  `src/test/produtos.test.ts` (lê o SQL com `readFileSync`). O SQL precisa conter:
  - `create table if not exists public.cad_item` e `public.cad_item_fornecedor`;
  - os checks `tipo in ('alimento', 'bebida', 'suprimento')`,
    `unidade in ('g', 'kg', 'ml', 'L', 'und')`, `quantidade_embalagem > 0`,
    `preco_embalagem is null or preco_embalagem > 0`, `fc is null or fc > 0`,
    `tipo <> 'suprimento' or fc is null`;
  - um índice único parcial `on public.cad_item_fornecedor (item_id) where preferencial`;
  - `unique (item_id, fornecedor_id)`;
  - um trigger que sobe `versao` quando `empresa_id is null` e algum campo copiável muda (todos, menos `ativo`,
    `observacoes` e `atualizado_em`);
  - as políticas `cad_leitura`, `cad_escrita` e `cad_admin` em `cad_item`, com o mesmo texto de recorte de
    `prod_produto`: `empresa_id is null and calendario.tem_funcionalidade('produtos')`, `private.empresa_produtos()`,
    `private.pode_editar_crm()`, `private.e_admin()`;
  - em `cad_item_fornecedor`, leitura e escrita só por `empresa_id = private.empresa_produtos()`, mais o `with check`
    com `exists` no item e no fornecedor da mesma empresa;
  - **nenhuma** linha com `alter table public.prod_`, `drop table` ou `drop column`.

  O ROLLBACK precisa conter `drop table if exists public.cad_item_fornecedor` antes de `public.cad_item`, e o aviso
  `APAGA DADO`.
- [ ] **Step 2:** `npx vitest run src/test/itens-migracao.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Escrever a migração e o ROLLBACK. O `do $pre$` confere `private.empresa_produtos()`,
  `private.pode_editar_crm()`, `private.e_admin()`, `public.crm_touch()` e `public.prod_produto`. Usar o trigger
  `crm_touch` para `atualizado_em`. Fechar com o bloco "Conferência (rodar à mão)" (contagens, `pg_policies`).
- [ ] **Step 4:** Rodar o teste. Esperado: PASS.
- [ ] **Step 5:** Commit: `feat(itens): tabelas cad_item e cad_item_fornecedor`.

---

### Task 3: A base da Regra 3 no cadastro novo

**Files:**
- Create: `supabase/migrations/20261124121000_cadastro_itens_base_regra3.sql`,
  `supabase/migrations/ROLLBACK-20261124121000_cadastro_itens_base_regra3.sql`
- Test: o mesmo `src/test/itens-migracao.test.ts`, num `describe('a base da Regra 3')` novo

**Interfaces:**
- Consumes: as tabelas da Task 2.

Regras da cópia (seção 5.5 do desenho):

| `prod_produto` / `prod_preco` | `cad_item` |
|---|---|
| `empresa_id is null` (só a base) | `empresa_id` null |
| categoria "Bebidas sem/com álcool" | `tipo = 'bebida'`; o resto, `'alimento'` |
| `medida` g / ml / un | `unidade` kg / L / und |
| `embalagem` | `quantidade_embalagem` = embalagem / 1000 (kg e L) ou = embalagem (und) |
| `fator_correcao` | `fc` (valor real) |
| último `prod_preco` da base (maior `data`, depois `criado_em`) | `preco_embalagem` = preco × (embalagem do produto ÷ embalagem do preço); sem preço → null |
| `prod_preco.origem` `estimativa` / `importacao` | `preco_base_fonte` `'Regra 3 (estimativa)'` / `'Regra 3 (planilha)'`; `preco_base_data` = `prod_preco.data` |
| `marca`, `codigo_barras`, `observacoes`, `ativo`, `nome`, `categoria` | iguais |
| `id` | `legado_produto_id` |

- [ ] **Step 1: Escrever o teste de contrato que falha.** O SQL precisa conter:
  - `insert into public.cad_item`;
  - `on conflict (legado_produto_id) do nothing` ou `where not exists`, para só acrescentar;
  - `p.empresa_id is null`;
  - os textos `'Regra 3 (estimativa)'` e `'Regra 3 (planilha)'`;
  - nenhum `update public.cad_item` e nenhum `delete`.

  O ROLLBACK apaga só `where legado_produto_id is not null and empresa_id is null`.
- [ ] **Step 2:** Rodar o teste. Esperado: FAIL.
- [ ] **Step 3:** Escrever a migração (um `insert … select` com `distinct on` para o último preço). Fechar com as
  conferências à mão:
  - `select count(*) from cad_item where legado_produto_id is not null` é igual a
    `select count(*) from prod_produto where empresa_id is null` (256 em 23/11);
  - contagem por tipo;
  - itens com `preco_embalagem is null`;
  - 5 itens lado a lado com o `prod_produto`/`prod_preco` de origem.
- [ ] **Step 4:** Rodar o teste. Esperado: PASS.
- [ ] **Step 5:** Commit: `feat(itens): carga da base da Regra 3 no cadastro novo (só acrescenta)`.

---

### Task 4: A leitura e a gravação

**Files:**
- Create: `src/itens/dados/store.ts`, `src/itens/dados/consultas.ts`
- Test: `src/test/itens-dados.test.ts`

**Interfaces:**
- Consumes: `db`, `supabase` de `@/integrations/supabase/client`; `useProdutosEscopo`, `type ProdutosEscopo` de
  `@/hooks/use-produtos` (o escopo é o mesmo: o admin cuida da biblioteca, `empresaId` null; o buffet, dos próprios).
- Produces (`store.ts`):
  ```ts
  export function itemDoBanco(linha: Record<string, unknown>): ItemComprado; // numeric → number, null preservado
  export async function listarItens(tipo: TipoDeItem, empresaId: string | null): Promise<ItemComprado[]>; // empresaId null = biblioteca (is null); senão eq; ordem por nome; em páginas de 1000
  export async function salvarItem(d: DadosDoItem): Promise<ItemComprado>;
  export async function excluirItem(id: string): Promise<void>;
  export interface LigacaoComFornecedor { id: string; item_id: string; fornecedor_id: string; preco: number | null; unidade: string | null; preferencial: boolean; atualizado_em: string }
  export async function listarLigacoes(empresaId: string): Promise<LigacaoComFornecedor[]>;
  export async function ligarFornecedor(l: Omit<LigacaoComFornecedor,'id'|'atualizado_em'> & { empresa_id: string; id?: string }): Promise<void>;
  export async function desligarFornecedor(id: string): Promise<void>;
  export async function tornarPreferencial(itemId: string, ligacaoId: string): Promise<void>; // tira a marca das outras do item e põe nesta
  ```
- Produces (`consultas.ts`):
  ```ts
  export const chavesDosItens = { itens: (tipo: TipoDeItem, dono: string) => ['itens', tipo, dono] as const, ligacoes: (dono: string) => ['itens', 'ligacoes', dono] as const };
  export function useItens(escopo: ProdutosEscopo, tipo: TipoDeItem): UseQueryResult<ItemComprado[]>;
  export function useLigacoes(escopo: ProdutosEscopo): UseQueryResult<LigacaoComFornecedor[]>; // desligado para o admin
  export function useSalvarItem(escopo: ProdutosEscopo, tipo: TipoDeItem): UseMutationResult<ItemComprado, Error, DadosDoItem>; // invalida chavesDosItens.itens
  ```
- [ ] **Step 1: Escrever o teste que falha:** `itemDoBanco` converte `'14.50'` em `14.5` e mantém `fc: null` e
  `preco_embalagem: null`. Com o `db` simulado (`vi.mock('@/integrations/supabase/client')`, como em
  `src/test/produtos-pagina.test.tsx`), `listarItens('bebida', null)` chama `.eq('tipo', 'bebida')` e
  `.is('empresa_id', null)`, e `listarItens('bebida', 'emp1')` chama `.eq('empresa_id', 'emp1')`.
- [ ] **Step 2:** Rodar o teste. Esperado: FAIL.
- [ ] **Step 3:** Implementar. O cast `as any` fica contido em `store.ts`, como em `src/lib/produtos-store.ts`. A
  `tornarPreferencial` faz dois `update` em sequência: desmarca as outras e marca a escolhida. O índice único da Task 2
  garante uma só.
- [ ] **Step 4:** Rodar o teste. Esperado: PASS.
- [ ] **Step 5:** Commit: `feat(itens): leitura e gravação dos itens e fornecedores`.

---

### Task 5: A lista (Alimentos, Bebidas, Suprimentos)

**Files:**
- Create: `src/itens/telas/lista-de-itens.tsx`, `src/pages/itens/ItensCompradosPage.tsx`
- Modify: `src/App.tsx` (rotas lazy `/itens/alimentos`, `/itens/bebidas` e `/itens/suprimentos`, com
  `<ProtectedRoute feature="produtos">`, **sem** item no `NAV` da `Sidebar`); `src/lib/page-title.ts` (títulos
  "Alimentos", "Bebidas" e "Suprimentos")
- Test: `src/test/itens-lista-tela.test.tsx`

**Interfaces:**
- Consumes: Task 1 (`filtrarItens`, `agruparPorCategoria`, `rotuloDoPreco`, `categoriasDoTipo`, `situacaoDoPreco`);
  Task 4 (`useItens`, `useLigacoes`); `useFornecedores` de `@/hooks/use-crm` (nome do fornecedor preferido).
- Produces: `export default function ItensCompradosPage({ tipo }: { tipo: TipoDeItem })`;
  `export function ListaDeItens(props: { tipo: TipoDeItem; itens: ItemComprado[]; nomeDoPreferido: (itemId: string) => string | null; selecionado: string | null; onSelecionar: (id: string) => void })`.

Layout (prévia, parte 2):
- Cabeçalho, via `useSetHeaderActions`: "Copiar da biblioteca" fica **fora** neste passo. Entra só "+ Novo alimento" /
  "+ Nova bebida" / "+ Novo suprimento", visível só com `podeEditar`.
- Barra (`BarraFixa`): `CampoBusca` com o placeholder "Buscar por nome ou código", `FiltroDropdown multi` de Categoria
  ("Todas as categorias") e `FiltroDropdown multi` de Preço ("Todos os preços" / "Sem preço" / "Preço de base" /
  "Preço próprio"). Ao lado, uma etiqueta clicável "N sem preço", que liga o filtro.
- Corpo em duas colunas no `lg` (lista + painel de 320px). A lista fica num `Card` com grupos (cabeçalho do grupo em
  `bg-secondary`, maiúsculas, com a contagem) e uma linha por item: nome com o código embaixo, unidade, "FC 1,35" (vazio
  em suprimento), preço com o detalhe e o fornecedor preferido ou "—". "sem preço" vai em `text-warning`. A linha
  selecionada leva `bg-primary/10` e a borda esquerda em `primary`.
- Vazio: "Nenhum item cadastrado." / "Nenhum item encontrado." (`// TEXTO NOVO`).

- [ ] **Step 1: Escrever o teste de tela que falha** (simular `@/itens/dados/store` e `@/lib/crm-store`, e o escopo
  como em `produtos-pagina.test.tsx`; `vi.setConfig({ testTimeout: 20_000 })`):
  - em `/itens/alimentos`, o grupo "HORTIFRÚTI" (ou o texto "Hortifrúti" no cabeçalho do grupo) aparece antes de
    "Laticínios", e "Cebola" antes de "Limão siciliano";
  - o preço de base mostra "preço de base"; o sem preço mostra "sem preço";
  - digitar "limao" na busca deixa só "Limão siciliano";
  - clicar na etiqueta "1 sem preço" deixa só o item sem preço;
  - com `isMember: true, canEdit: false`, o botão "Novo alimento" não aparece;
  - `ItensCompradosPage tipo="suprimento"` não mostra a coluna de FC.
- [ ] **Step 2:** Rodar o teste. Esperado: FAIL.
- [ ] **Step 3:** Implementar a lista e a página. Ligar as rotas e os títulos.
- [ ] **Step 4:** Rodar o teste. Esperado: PASS.
- [ ] **Step 5:** Commit: `feat(itens): listas de alimentos, bebidas e suprimentos (fora do menu)`.

---

### Task 6: O painel do item e o formulário

**Files:**
- Create: `src/itens/telas/painel-do-item.tsx`, `src/itens/telas/formulario-do-item.tsx`
- Modify: `src/itens/telas/lista-de-itens.tsx` (abre o painel)
- Test: `src/test/itens-formulario-tela.test.tsx`

**Interfaces:**
- Consumes: Task 1 (`validarItem`, `lerNumero`, `categoriasDoTipo`, `UNIDADES`), Task 4 (`useSalvarItem`, `excluirItem`).
- Produces: `export function PainelDoItem(props: { item: ItemComprado; podeEditar: boolean; onEditar: () => void; onFechar: () => void; children?: ReactNode })`
  (o `children` recebe os fornecedores na Task 7); `export function FormularioDoItem(props: { tipo: TipoDeItem; item: ItemComprado | null; aberto: boolean; onFechar: () => void })`.

- **Painel:** etiqueta da categoria, nome, código, os campos em duas colunas (Unidade, Fator de correção, Embalagem,
  Preço por unidade) e "Editar". No celular, abre como `Sheet` de baixo. Item da biblioteca visto pelo buffet: sem
  "Editar", com a etiqueta "da Regra 3" (`// TEXTO NOVO`).
- **Formulário:** `Dialog` com `TituloComDica` e os campos `Campo` de `@/components/crm/Campos`:
  - Nome*, Código, Categoria* (`FiltroDropdown` com as categorias do tipo mais "Outra…", que abre um campo de texto),
    Subcategoria, Unidade* (`FiltroDropdown` com `UNIDADES`), Fator de correção (fora em suprimento), Tipo de
    embalagem, Quantidade na embalagem*, Preço da embalagem (vazio = sem preço), Marca, Código de barras, Observações e
    Ativo (`Switch`).
  - Digitar o preço **apaga** `preco_base_fonte` e `preco_base_data`: o preço passa a ser do buffet.
  - Gravar mostra as mensagens de `validarItem` no próprio campo.
  - Excluir passa pelo `ConfirmDialog`.

- [ ] **Step 1: Escrever o teste que falha:**
  - abrir "Novo alimento", preencher Nome "Cebola", Unidade "kg", Quantidade "20", Preço "138,00" e gravar → `salvarItem`
    recebe `{ nome: 'Cebola', tipo: 'alimento', unidade: 'kg', quantidade_embalagem: 20, preco_embalagem: 138, preco_base_fonte: null }`;
  - gravar com a quantidade "0" mostra "A quantidade na embalagem precisa ser maior que zero." e não chama
    `salvarItem`;
  - editar um item com preço de base e trocar o preço → `salvarItem` recebe `preco_base_fonte: null` e
    `preco_base_data: null`;
  - no formulário de suprimento, o campo "Fator de correção" não existe;
  - clicar numa linha da lista abre o painel com o nome do item.
- [ ] **Step 2:** Rodar o teste. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar o teste. Esperado: PASS.
- [ ] **Step 5:** Commit: `feat(itens): painel do item e formulário de cadastro`.

---

### Task 7: Fornecedores no item

**Files:**
- Create: `src/itens/telas/fornecedores-do-item.tsx`
- Modify: `src/itens/telas/painel-do-item.tsx` (encaixa a seção), `src/itens/telas/lista-de-itens.tsx` (coluna do
  preferido)
- Test: `src/test/itens-fornecedores-tela.test.tsx`

**Interfaces:**
- Consumes: Task 4 (`useLigacoes`, `ligarFornecedor`, `desligarFornecedor`, `tornarPreferencial`); `useFornecedores()`
  de `@/hooks/use-crm`.
- Produces: `export function FornecedoresDoItem(props: { item: ItemComprado; podeEditar: boolean })`.

- A seção "Fornecedores" lista cada ligação: nome do fornecedor, preço (se houver) e uma estrela para o preferido.
  "+ Ligar fornecedor" abre uma linha com `FiltroDropdown` dos fornecedores ainda não ligados e o preço opcional.
  "Tirar" remove a ligação. Sem nenhuma ligação: "Nenhum ainda" (`// TEXTO NOVO`).
- O admin, olhando a biblioteca, não vê a seção: fornecedor é do buffet.

- [ ] **Step 1: Escrever o teste que falha:**
  - ligar "Ceasa — Box 12" chama `ligarFornecedor` com `{ item_id, fornecedor_id, empresa_id: 'emp1', preferencial: true }`
    (a primeira ligação já nasce preferida);
  - a segunda ligação nasce `preferencial: false`;
  - clicar na estrela da segunda chama `tornarPreferencial(itemId, ligacaoId)`;
  - sem `podeEditar`, não aparece "+ Ligar fornecedor";
  - na lista, a coluna mostra o nome do fornecedor preferido.
- [ ] **Step 2:** Rodar o teste. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar o teste. Esperado: PASS.
- [ ] **Step 5:** Commit: `feat(itens): fornecedores ligados a cada item`.

---

### Task 8: Os Suprimentos do Meu Buffet

**Files:**
- Create: `supabase/cargas/suprimentos-meubuffet.json`, `scripts/gerar-carga-suprimentos.mjs`,
  `supabase/migrations/20261124122000_cadastro_suprimentos_meubuffet.sql` (gerado),
  `supabase/migrations/ROLLBACK-20261124122000_cadastro_suprimentos_meubuffet.sql`
- Test: `src/test/itens-carga-suprimentos.test.ts`

**Interfaces:**
- Formato de cada linha do JSON:
  `{ "nome": string, "subcategoria": "Descartáveis"|"Escritório"|"Higiene"|"Limpeza", "unidade": "g"|"kg"|"ml"|"L"|"und", "preco_embalagem": number|null, "quantidade_embalagem": number, "observacoes": string|null }`.
  O topo do arquivo tem `{ "fonte": "Meu Buffet", "extraido_em": "AAAA-MM-DD", "itens": [...] }`.

- [ ] **Step 1: Tirar os dados.**
  - **Primeiro:** pedir ao usuário uma exportação pelo próprio Meu Buffet, se existir.
  - **Se não houver:** com o usuário já dentro de `meubuffet.regra3.com.br` no navegador do app, abrir "Nossos
    modelos" → "Suprimentos – Meu Buffet" e, para cada item da lista, abrir "Visualização de Produto" e anotar nome,
    subcategoria, "Preço cheio por embalagem de compra", "Unidade de medida", "Quantidade da embalagem" e "Notas". Não
    clicar em "Criar cópia" nem em "+".
  - Onde a quantidade da embalagem aparecer como "0", gravar o que a tela mostrar e marcar o item numa lista
    "conferir" para o usuário. Quantidade 0 não passa no banco.
  - **Não digitar senha.** Se a sessão cair, parar e pedir para o usuário entrar de novo.
- [ ] **Step 2: Mostrar o JSON ao usuário** (quantos itens, a lista "conferir") e esperar o ok antes de seguir. O
  usuário corrige ou remove os itens marcados.
- [ ] **Step 3: Escrever o teste que falha:**
  - o JSON lê, todo item tem uma subcategoria das 4 e `quantidade_embalagem > 0`, e não há nome repetido (pela
    `chaveDeBusca`);
  - a migração gerada tem o mesmo número de linhas em `values` que o JSON, e contém `'Meu Buffet'` e `where not exists`
    (só acrescenta pelo nome entre os suprimentos da biblioteca).
- [ ] **Step 4:** Escrever `scripts/gerar-carga-suprimentos.mjs` (lê o JSON e escreve a migração com o cabeçalho
  padrão):
  - `tipo = 'suprimento'`, `categoria` = subcategoria, `subcategoria` null, `fc` null;
  - `preco_base_fonte = 'Meu Buffet'`, `preco_base_data` = `extraido_em`;
  - aspas simples escapadas.

  Rodar `node scripts/gerar-carga-suprimentos.mjs`. Escrever o ROLLBACK, que apaga só `where empresa_id is null and
  tipo = 'suprimento' and preco_base_fonte = 'Meu Buffet'`.
- [ ] **Step 5:** Rodar o teste. Esperado: PASS.
- [ ] **Step 6:** Commit: `feat(itens): suprimentos do Meu Buffet na biblioteca da Regra 3`.

---

### Task 9: Conferir e mostrar

**Files:**
- Create: `src/__harness_itens.tsx` (no mesmo jeito de `src/__harness_escala.tsx`: a tela com dados de mentira, para a
  foto. Não entra em rota do app).

- [ ] **Step 1:** `npm run typecheck` e `npm run lint`. Esperado: sem erro.
- [ ] **Step 2:** `npm test` (completo, ~8 min, em segundo plano). Esperado: tudo verde. Os conhecidos instáveis sob
  carga são `conversas-rodada2`, `evento-ordem-tela`, `operacoes-eventos-ordem` e `disponibilidade-editor`: se falhar,
  rodar sozinho e relatar.
- [ ] **Step 3:** Tirar as fotos das telas pelo harness: lista de Alimentos com o painel aberto, formulário novo,
  Suprimentos e a tela no celular (375px). Comparar com a parte 2 de `docs/superpowers/specs/2026-11-23-cadastro-de-itens-previa.html`.
- [ ] **Step 4:** Commit: `test(itens): harness de prévia das listas`.
- [ ] **Step 5: Entregar ao usuário, sem push:**
  - as fotos;
  - os textos `// TEXTO NOVO`;
  - a ordem das migrações para ele aplicar à mão (`20261124120000`, `20261124121000`, `20261124122000`) com as
    conferências de cada uma;
  - o pedido de ok para juntar no `master` e publicar.

  As rotas ficam fora do menu, então publicar não muda nada para os buffets.

# Cadastro de itens — Passo 2 (Fichas técnicas e Preparos) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Criar o cadastro de **fichas técnicas** (pratos) e **preparos** (receita que entra em outras), com o custo por
convidado calculado, e passar para ele as 342 receitas da base da Regra 3 (`prod_receita` + `prod_receita_item`). Tudo
**fora do menu** e sem ligar à Precificação nem aos Cardápios.

**Architecture:** Tabelas novas `cad_ficha` (com `tipo` `prato` | `preparo`) e `cad_ficha_componente` (cada linha aponta
para um item comprado de `cad_item` **ou** para um preparo de `cad_ficha`), só acrescentando. Uma função
`cad_salvar_ficha` grava a ficha e os componentes de uma vez. Código novo em `src/itens/` ao lado do passo 1
(`dominio/fichas.ts`, `dados/fichas-*.ts`, `telas/ficha-*.tsx`). A conta do custo segue a do Festa Salva
(`src/encomendas/dominio/fichas.ts`): a quantidade da ficha é a **líquida**, o custo é quantidade × preço × FC do item, e um
preparo custa o total dele ÷ o rendimento.

**Tech Stack:** React 18 + TypeScript + Vite + Tailwind + shadcn, TanStack Query, Supabase (Postgres + RLS), Vitest +
Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-23-cadastro-de-itens-design.md` — seções 3, 5.1 (Fichas e Preparos), 5.5 (a
parte das receitas), 5.6 (a ficha) e **9 (mudança de 26/11: nada de Precificação)**. Prévia aprovada:
`docs/superpowers/specs/2026-11-23-cadastro-de-itens-previa.html`, parte 3 ("Uma ficha técnica"). O passo 1 está na
`master` (PR regratech/sistema-regra3#1) e as tabelas dele já estão no banco.

## Global Constraints

- Código, comentários, interface e mensagens de commit em **português**. Commit termina com
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- `CLAUDE.md`: InfoDica no lugar de parágrafo explicativo; `FiltroDropdown`, nunca `<select>`; rótulo de filtro sem
  prefixo; título só no cabeçalho (`src/lib/page-title.ts`), sem `<h1>` no corpo; página `max-w-7xl px-4 md:px-8` sem
  `mx-auto`; no celular, filtros dois por linha (ou a exceção da `ProdutosPage`: uma linha só, filtros compactos).
- **Banco: só acrescentar.** Nada de apagar, renomear ou mudar `prod_*`, `prec_*`, `dim_*`, `cad_item`,
  `cad_item_fornecedor`. Toda migração tem `do $pre$`, `set local lock_timeout = '5s'` e o arquivo `ROLLBACK-<nome>.sql`.
  As migrações são **aplicadas à mão pelo usuário**; o agente não aplica nada.
- **Nada de push e nada de publicar sem o ok do usuário.**
- Não ligar as fichas à Precificação (`src/lib/precificacao*`, `prec_*`) nem aos Cardápios. Não mexer no worktree
  `C:\dev\regramais-cadastro` (é da outra conversa, dos Cardápios). Trabalhar em `C:\dev\regramais-fichas`, ramo
  `cadastro-itens-passo-2`.
- Testes nunca leem nem gravam dados reais. Antes de cada commit: `npm run typecheck`, `npx eslint <arquivos tocados>` e o
  teste focado; `npm test` completo uma vez no fim (Task 8). Se um teste de outra área estourar o tempo de 5 s com a
  máquina carregada, rodar o arquivo de novo com `--testTimeout=60000` e relatar.
- Só os tokens de `src/index.css`, `rounded-md/lg`, ícones `lucide-react`, telas claras. Textos novos de tela com
  `// TEXTO NOVO`.
- Unidades: `g`, `kg`, `ml`, `L`, `und` (`UNIDADES`, `converter`, `mesmaGrandeza`, `grandezaDe` de
  `src/encomendas/dominio/insumos.ts`).
- Linha da biblioteca (`empresa_id` nulo) **nunca** editável pelo buffet: esconder na tela **e** testar na página
  (pendência do passo 1 que vale aqui).

## Review Focus

- Ficha com componente sem preço, item que não existe mais, ou unidade de outra grandeza (g numa linha de item em L) →
  o custo da linha fica "sem preço" ou com o erro dela, o total diz "+ N sem preço", e nunca aparece `NaN`, `Infinity` ou
  R$ 0,00 como se fosse certo (Task 1).
- Preparo que usa ele mesmo, direto ou por outro preparo (A → B → A) → erro na linha, sem travar a tela nem estourar a
  pilha (Task 1).
- A migração da base rodada duas vezes não duplica ficha nem componente; os 342 ids continuam os mesmos de
  `prod_receita`; o custo calculado de cada ficha migrada bate com o da conta antiga (Task 3).
- Excluir um item comprado que está em alguma ficha → a tela diz em quantas fichas ele está e não apaga; excluir um
  preparo usado em outra ficha → idem (Tasks 2, 5 e 7).
- Número com vírgula ou ponto nos campos da ficha ("0,180", "0.180", "1,5") → grava 0.18 e 1.5 (usa `lerNumero` do
  passo 1) (Task 7).

---

### Task 1: O domínio das fichas

**Files:**
- Create: `src/itens/dominio/fichas.ts`
- Test: `src/test/itens-fichas-dominio.test.ts`

**Interfaces:**
- Consumes: `ItemComprado`, `precoPorUnidade`, `chaveDeBusca` de `@/itens/dominio/itens`; `UNIDADES`, `type Unidade`,
  `converter`, `mesmaGrandeza` de `@/encomendas/dominio/insumos`.
- Produces:
  ```ts
  export type TipoDeFicha = 'prato' | 'preparo';
  export interface ComponenteDaFicha {
    id: string; ficha_id: string; ordem: number;
    item_id: string | null; preparo_id: string | null;   // exatamente um dos dois
    quantidade: number;                                  // LÍQUIDA, na `unidade`
    unidade: Unidade;
  }
  export interface FichaTecnica {
    id: string; empresa_id: string | null; tipo: TipoDeFicha;
    nome: string; categoria: string; descricao: string | null;
    rendimento_quantidade: number; rendimento_unidade: Unidade;   // > 0
    porcao_quantidade: number | null;                             // na unidade do rendimento; só prato usa
    fator_correcao: number;                                       // do prato (padrão 1); as receitas antigas trazem o delas
    passos: string[];                                             // modo de preparo, na ordem
    observacoes: string | null; estimada: boolean; ativo: boolean;
    custo_informado: number | null;                               // custo que veio da planilha antiga (só referência)
    versao: number; origem_id: string | null; origem_versao: number | null;
    criado_em: string; atualizado_em: string;
  }
  export interface LinhaCalculada { componente: ComponenteDaFicha; nome: string; custo: number | null; erro: string | null; ehPreparo: boolean }
  export interface FichaCalculada {
    linhas: LinhaCalculada[];
    total: number | null;            // soma das linhas com custo; null se nenhuma tem
    semPreco: number;                // linhas sem custo (sem preço ou com erro)
    custoPorUnidade: number | null;  // total ÷ rendimento, em R$ por 1 rendimento_unidade
    custoPorConvidado: number | null;// custoPorUnidade × porcao × fator_correcao (só prato com porção)
    serve: number | null;            // rendimento ÷ porção, arredondado para baixo
  }
  export interface CadastroDasFichas { itens: ReadonlyMap<string, ItemComprado>; fichas: ReadonlyMap<string, FichaTecnica>; componentes: ReadonlyMap<string, readonly ComponenteDaFicha[]> } // componentes por ficha_id
  export function calcularFicha(fichaId: string, cadastro: CadastroDasFichas): FichaCalculada;
  export function custoPorUnidadeDoPreparo(preparoId: string, cadastro: CadastroDasFichas, emCurso?: ReadonlySet<string>): number | null;
  export function usosDoItem(itemId: string, componentes: Iterable<ComponenteDaFicha>): number;     // fichas distintas
  export function usosDoPreparo(preparoId: string, componentes: Iterable<ComponenteDaFicha>): number;
  export const CATEGORIAS_DE_PREPARO: readonly string[]; // ['Molhos', 'Massas e bases', 'Caldos e fundos', 'Recheios', 'Coberturas', 'Outros'] // TEXTO NOVO
  export function categoriasDaFicha(tipo: TipoDeFicha): readonly string[]; // prato → CATEGORIAS_RECEITA de src/lib/produtos.ts
  export interface FiltroDeFichas { busca: string; categorias: string[]; situacao: ('estimada' | 'conferida' | 'sem-preco')[] }
  export function filtrarFichas(fichas: readonly FichaTecnica[], f: FiltroDeFichas, calculo: (id: string) => FichaCalculada): FichaTecnica[];
  export function agruparFichas(fichas: readonly FichaTecnica[]): { categoria: string; fichas: FichaTecnica[] }[];
  export type DadosDaFicha = Omit<FichaTecnica, 'id'|'versao'|'origem_id'|'origem_versao'|'criado_em'|'atualizado_em'|'custo_informado'> & { id?: string };
  export type DadosDoComponente = Pick<ComponenteDaFicha, 'item_id'|'preparo_id'|'quantidade'|'unidade'>;
  export function validarFicha(d: Partial<DadosDaFicha>, componentes: readonly DadosDoComponente[], cadastro: CadastroDasFichas): string[];
  ```

Regras (iguais às do Festa Salva):
- Linha de item: custo = `precoPorUnidade(item)` × `converter(quantidade, unidade, item.unidade)` × `(item.fc ?? 1)`.
  Item sem preço → `custo: null, erro: null` (conta em `semPreco`). Unidade de outra grandeza →
  `erro: '<nome>: a unidade <u> não combina com a do cadastro (<u2>).'`. Item que não está no cadastro →
  `erro: 'Item não encontrado no cadastro.'`.
- Linha de preparo: custo = `custoPorUnidadeDoPreparo` × `converter(quantidade, unidade, preparo.rendimento_unidade)`.
  Preparo em curso (ciclo) → `erro: '<nome>: este preparo usa ele mesmo.'`. Preparo sem custo → `custo: null`.
- `custoPorUnidadeDoPreparo` = total do preparo ÷ `rendimento_quantidade`; `null` se o total é `null` **ou** se alguma
  linha do preparo ficou sem preço ou com erro (preparo parcial não passa custo errado adiante).
- Todas as mensagens com `// TEXTO NOVO`.

- [ ] **Step 1: Escrever os testes que falham** (`src/test/itens-fichas-dominio.test.ts`):
  - risoto: arroz 1,2 kg a R$ 28,90/kg (FC 1) + creme 0,4 L a R$ 32,00/L + limão 0,3 kg a R$ 14,50/kg com FC 1,35, rendimento
    5 kg, porção 0,18 kg → linhas 34,68 / 12,80 / 5,87 (2 casas), total 53,35, `custoPorUnidade` 10,67 por kg,
    `custoPorConvidado` 1,92, `serve` 27;
  - a mesma ficha com a quantidade do arroz em **g** (1200 g) dá o mesmo custo (conversão);
  - manteiga sem preço → `semPreco: 1`, total sem ela, a linha com `custo: null` e `erro: null`;
  - linha "0,5 L" de um item em kg → erro de unidade, `semPreco` conta a linha;
  - preparo "Caldo" (rende 4 L, total R$ 18,40) usado com 2 L num prato → linha 9,20 e `ehPreparo: true`;
  - ciclo A usa B, B usa A → as duas linhas com o erro de ciclo, sem exceção;
  - preparo com uma linha sem preço → `custoPorUnidadeDoPreparo` é `null` e a linha do prato que o usa fica sem preço;
  - prato sem porção → `custoPorConvidado` e `serve` `null`;
  - `fator_correcao` 1,1 no prato multiplica o custo por convidado;
  - `usosDoItem` conta fichas distintas (duas linhas na mesma ficha contam 1);
  - `validarFicha`: sem nome → `'Informe o nome.'`; sem componente → `'Inclua pelo menos um item ou preparo.'`;
    rendimento 0 → `'O rendimento precisa ser maior que zero.'`; prato com porção 0 → `'A porção precisa ser maior que
    zero.'`; quantidade 0 numa linha → `'Cada linha precisa de uma quantidade maior que zero.'`; um preparo como
    componente de si mesmo → `'Um preparo não pode entrar nele mesmo.'`.
- [ ] **Step 2:** `npx vitest run src/test/itens-fichas-dominio.test.ts`. Esperado: FAIL (módulo não existe).
- [ ] **Step 3:** Implementar `src/itens/dominio/fichas.ts`. Os arredondamentos ficam só na tela; as contas usam o número
  inteiro (os testes comparam com `toBeCloseTo(x, 2)`).
- [ ] **Step 4:** Rodar o teste. Esperado: PASS.
- [ ] **Step 5:** Commit: `feat(itens): domínio das fichas técnicas e preparos (custo por convidado)`.

---

### Task 2: As tabelas das fichas e a gravação de uma vez

**Files:**
- Create: `supabase/migrations/20261126120000_cadastro_fichas.sql`,
  `supabase/migrations/ROLLBACK-20261126120000_cadastro_fichas.sql`
- Test: `src/test/itens-fichas-migracao.test.ts`

**Interfaces:**
- Produces: `public.cad_ficha` com as colunas de `FichaTecnica` (Task 1), `passos text[] not null default '{}'`, mais
  `legado_receita_id uuid unique references public.prod_receita(id) on delete set null` e o check
  `cad_ficha_legado_so_na_biblioteca (legado_receita_id is null or empresa_id is null)`.
  `public.cad_ficha_componente` com `id`, `ficha_id` (→ `cad_ficha`, cascade), `ordem int not null default 0`,
  `item_id` (→ `cad_item`, **restrict**), `preparo_id` (→ `cad_ficha`, **restrict**), `quantidade numeric not null`,
  `unidade text not null`. Função `public.cad_salvar_ficha(p_ficha jsonb, p_componentes jsonb) returns uuid`.

- [ ] **Step 1: Escrever o teste de contrato que falha** (no estilo de `src/test/itens-migracao.test.ts`, lendo o SQL). O
  SQL precisa conter:
  - `create table if not exists public.cad_ficha` e `public.cad_ficha_componente`;
  - os checks `tipo in ('prato', 'preparo')`, `rendimento_quantidade > 0`,
    `rendimento_unidade in ('g', 'kg', 'ml', 'L', 'und')`, `porcao_quantidade is null or porcao_quantidade > 0`,
    `fator_correcao > 0`, `btrim(nome) <> ''`, `btrim(categoria) <> ''`;
  - no componente: `quantidade > 0`, `unidade in (...)`, `(item_id is null) <> (preparo_id is null)` (exatamente um) e
    `preparo_id is null or preparo_id <> ficha_id`;
  - um trigger em `cad_ficha_componente` que recusa `preparo_id` que não seja de uma ficha `tipo = 'preparo'` (mensagem
    `'O componente precisa ser um preparo.'`);
  - o mesmo gatilho de versão do `cad_item` para `cad_ficha` (sobe `versao` em linha da biblioteca quando muda campo
    copiável: todos menos `ativo`, `observacoes`, `atualizado_em`, `criado_em`, `versao`, `id`, `origem_id`,
    `origem_versao`, `legado_receita_id`), e a mudança nos componentes de uma ficha da biblioteca também sobe a versão
    da ficha (trigger `after insert or update or delete` em `cad_ficha_componente`);
  - RLS: `cad_leitura`, `cad_escrita`, `cad_admin` em `cad_ficha` com o mesmo recorte de `cad_item`; em
    `cad_ficha_componente`, leitura e escrita pelo recorte da ficha (`exists (select 1 from public.cad_ficha f where
    f.id = ficha_id ...)`), e o `with check` exige que `item_id` seja um `cad_item` e `preparo_id` uma `cad_ficha` da
    **mesma empresa** da ficha (biblioteca com biblioteca, buffet com buffet);
  - `cad_salvar_ficha` em `language plpgsql security invoker`, `set search_path to 'public'`: insere ou atualiza a ficha
    (sem mudar `empresa_id` na edição), apaga e regrava os componentes na ordem recebida, e recusa lista vazia com
    `'Inclua pelo menos um item ou preparo.'`; `grant execute ... to authenticated`, `revoke ... from public, anon`;
  - nenhuma linha com `alter table public.prod_`, `alter table public.cad_item`, `drop table` (fora do ROLLBACK) ou
    `drop column`.

  O ROLLBACK apaga a função, `cad_ficha_componente` antes de `cad_ficha`, as funções de gatilho, e tem `APAGA DADO`.
- [ ] **Step 2:** `npx vitest run src/test/itens-fichas-migracao.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Escrever a migração (modelo: `supabase/migrations/20261124120000_cadastro_itens.sql` e
  `prod_salvar_receita` em `20261013210000_receita_ficha_tecnica.sql`) e o ROLLBACK, com o bloco de conferência à mão.
- [ ] **Step 4:** Rodar o teste. Esperado: PASS.
- [ ] **Step 5:** Commit: `feat(itens): tabelas cad_ficha e cad_ficha_componente e a gravação da ficha`.

---

### Task 3: As 342 receitas da base no cadastro novo

**Files:**
- Create: `supabase/migrations/20261126121000_cadastro_fichas_base_regra3.sql`,
  `supabase/migrations/ROLLBACK-20261126121000_cadastro_fichas_base_regra3.sql`
- Test: `src/test/itens-fichas-migracao.test.ts`, num `describe('as receitas da base')` novo

Regras da cópia (seções 5.5 e 9 do desenho). Dados reais em 26/11: 342 receitas, todas da base, 311 em g, 17 em ml, 14 em
un; 3 sem porção; 261 estimadas; 3 com FC ≠ 1; 1.757 linhas; todas com linha.

| `prod_receita` / `prod_receita_item` | `cad_ficha` / `cad_ficha_componente` |
|---|---|
| `id` | **o mesmo `id`** e `legado_receita_id` = `id` |
| `empresa_id is null` | `empresa_id` null; `tipo = 'prato'` |
| `nome`, `categoria`, `observacoes`, `ativo` | iguais; `descricao` null; `passos` `'{}'` |
| `medida` g / ml / un + `rendimento` | `rendimento_unidade` g / ml / und, `rendimento_quantidade` = `rendimento` |
| `porcao` | `porcao_quantidade` (mesma unidade) |
| `fator_correcao` | `fator_correcao` |
| `ficha_estimada` | `estimada` |
| `custo_medio` | `custo_informado` |
| linha: `produto_id` | `item_id` = o `cad_item` com `legado_produto_id = produto_id` |
| linha: `quantidade`, `ordem` | iguais; `unidade` = a `medida` do produto (g / ml / un → `und`) |

- [ ] **Step 1: Escrever o teste de contrato que falha:** o SQL tem `insert into public.cad_ficha` com
  `on conflict (id) do nothing`, `r.empresa_id is null`, `insert into public.cad_ficha_componente` só para fichas
  inseridas agora ou sem componente (`where not exists (select 1 from public.cad_ficha_componente c where c.ficha_id = ...)`),
  o `join public.cad_item ... legado_produto_id`, nenhum `update`/`delete` de `cad_*` e nenhuma mudança em `prod_*`; o
  `do $pre$` exige `public.cad_ficha` e `public.cad_item`. O ROLLBACK apaga só `cad_ficha` com
  `legado_receita_id is not null and empresa_id is null` (os componentes vão em cascata) e tem `APAGA DADO`.
- [ ] **Step 2:** Rodar o teste. Esperado: FAIL.
- [ ] **Step 3:** Escrever a migração. As conferências à mão, comentadas, no fim:
  - `select count(*) from public.cad_ficha where legado_receita_id is not null` → 342;
  - `select count(*) from public.cad_ficha_componente c join public.cad_ficha f on f.id = c.ficha_id where f.legado_receita_id is not null` → 1757;
  - componentes sem item (`item_id is null and preparo_id is null`) → 0;
  - **o custo antigo e o novo de cada ficha**, lado a lado, com as diferenças acima de R$ 0,01 em destaque: o antigo é
    `sum(i.quantidade × p.fator_correcao × preço_base)` com o último `prod_preco` da base; o novo é
    `sum(c.quantidade convertida × ci.preco_embalagem ÷ ci.quantidade_embalagem × ci.fc)` → esperado 0 diferenças.
- [ ] **Step 4:** Rodar o teste. Esperado: PASS.
- [ ] **Step 5:** Commit: `feat(itens): carga das receitas da base nas fichas técnicas (mesmos ids)`.

---

### Task 4: A leitura e a gravação das fichas

**Files:**
- Create: `src/itens/dados/fichas-store.ts`, `src/itens/dados/fichas-consultas.ts`
- Test: `src/test/itens-fichas-dados.test.ts`

**Interfaces:**
- Consumes: Task 1 (tipos), Task 2 (tabelas e `cad_salvar_ficha`); `useProdutosEscopo`/`ProdutosEscopo`; `listarItens` e
  `useItens` do passo 1 (`src/itens/dados/store.ts`, `consultas.ts`).
- Produces (`fichas-store.ts`):
  ```ts
  export function fichaDoBanco(linha: Record<string, unknown>): FichaTecnica;          // numeric → number, null preservado, passos ?? []
  export function componenteDoBanco(linha: Record<string, unknown>): ComponenteDaFicha;
  export async function listarFichas(empresaId: string | null): Promise<FichaTecnica[]>;           // pratos e preparos do dono; páginas de 1000; ordem nome, id
  export async function listarComponentes(empresaId: string | null): Promise<ComponenteDaFicha[]>; // de todas as fichas do dono; páginas de 1000; ordem ficha_id, ordem, id
  export async function salvarFicha(d: DadosDaFicha, componentes: DadosDoComponente[]): Promise<string>; // rpc cad_salvar_ficha; nunca manda versao/origem/legado/custo_informado
  export async function excluirFicha(id: string): Promise<void>;
  ```
- Produces (`fichas-consultas.ts`):
  ```ts
  export const chavesDasFichas = { fichas: (dono: string) => ['fichas', dono] as const, componentes: (dono: string) => ['fichas', 'componentes', dono] as const };
  export function useCadastroDasFichas(escopo: ProdutosEscopo): { cadastro: CadastroDasFichas | null; fichas: FichaTecnica[]; carregando: boolean; erro: unknown };
  // junta fichas + componentes + os itens dos três tipos do mesmo dono (useItens alimento/bebida/suprimento)
  export function useSalvarFicha(escopo: ProdutosEscopo): UseMutationResult<string, Error, { dados: DadosDaFicha; componentes: DadosDoComponente[] }>; // invalida fichas e componentes
  export function useExcluirFicha(escopo: ProdutosEscopo): UseMutationResult<void, Error, string>;
  ```
  `dono` = `escopo.empresaId ?? 'regra3'`, como no passo 1.

- [ ] **Step 1: Escrever o teste que falha:** `fichaDoBanco` converte `'5000'` em 5000, mantém `porcao_quantidade: null`
  e transforma `passos: null` em `[]`; com o `db` simulado, `listarFichas(null)` usa `.is('empresa_id', null)` e
  `listarFichas('emp1')` usa `.eq('empresa_id', 'emp1')`; `salvarFicha` chama `rpc('cad_salvar_ficha', { p_ficha, p_componentes })`
  sem `versao`, `origem_id`, `origem_versao`, `legado_receita_id`, `custo_informado`, e sem `id` quando é nova;
  `listarComponentes` pagina até a página vir com menos de 1000.
- [ ] **Step 2:** Rodar o teste. Esperado: FAIL.
- [ ] **Step 3:** Implementar no padrão de `src/itens/dados/store.ts` (cast contido no store). `listarComponentes` filtra
  pelo dono pela ficha (`select('*, cad_ficha!inner(empresa_id)')` com o mesmo `.is`/`.eq` em `cad_ficha.empresa_id`).
- [ ] **Step 4:** Rodar o teste. Esperado: PASS.
- [ ] **Step 5:** Commit: `feat(itens): leitura e gravação das fichas técnicas`.

---

### Task 5: As listas de Fichas técnicas e Preparos

**Files:**
- Create: `src/itens/telas/lista-de-fichas.tsx`, `src/pages/itens/FichasPage.tsx`
- Modify: `src/App.tsx` (rotas lazy `/itens/fichas` e `/itens/preparos`, com `key` por rota e
  `<ProtectedRoute feature="produtos">`, **sem** item no `NAV`); `src/lib/page-title.ts` ("Fichas técnicas",
  "Preparos"); `src/itens/telas/painel-do-item.tsx` e `src/pages/itens/ItensCompradosPage.tsx` ("Usado em N fichas" no
  painel do item e a mensagem ao excluir item em uso)
- Test: `src/test/itens-fichas-lista-tela.test.tsx`

**Interfaces:**
- Consumes: Task 1 (`calcularFicha`, `agruparFichas`, `filtrarFichas`, `usosDoItem`, `categoriasDaFicha`), Task 4
  (`useCadastroDasFichas`).
- Produces: `export default function FichasPage({ tipo }: { tipo: TipoDeFicha })`.

Layout (mesmo jeito da lista do passo 1):
- Cabeçalho (`useSetHeaderActions`): "+ Nova ficha" / "+ Novo preparo", só com `podeEditar`.
- Barra: busca "Buscar ficha" (`// TEXTO NOVO`), `FiltroDropdown multi` Categoria ("Todas as categorias") e Situação
  ("Todas as situações" / "Estimada" / "Conferida" / "Sem preço"), etiqueta "N sem preço".
- Lista agrupada por categoria; cada linha: nome (e "estimada" em etiqueta discreta quando `estimada`), rendimento
  ("rende 5 kg"), porção ("180 g por convidado", só prato), e à direita o **custo por convidado** (prato) ou o **custo
  por kg / L / und** (preparo), "sem preço" em `text-warning` quando não dá. Clicar abre `/itens/fichas/:id`.
- Painel do item comprado (passo 1): linha "Usado em N fichas" (`usosDoItem`), só quando N > 0. Excluir um item em uso:
  `excluirItem` falha com a FK (`23503`) → toast "Este item está em N fichas. Tire ele das fichas antes de excluir."
  (`// TEXTO NOVO`), sem mensagem crua do banco.

- [ ] **Step 1: Escrever o teste de tela que falha** (simular `@/itens/dados/fichas-store` e `@/itens/dados/store`):
  - os grupos aparecem em ordem e o risoto mostra "R$ 1,92" por convidado e "rende 5 kg";
  - a ficha com componente sem preço mostra "sem preço" e entra na etiqueta "1 sem preço";
  - busca "risoto" deixa só ele; Situação "Estimada" deixa só as estimadas;
  - em `/itens/preparos` só aparecem `tipo = 'preparo'`, com o custo por unidade ("R$ 4,60/L");
  - membro sem `canEdit` não vê "Nova ficha";
  - **página:** uma ficha da biblioteca (`empresa_id` null) vista pelo buffet abre sem botão de editar (pendência do
    passo 1);
  - painel do item com 2 fichas usando → "Usado em 2 fichas"; excluir esse item com o store rejeitando `{ code: '23503' }`
    → o toast com a mensagem acima.
- [ ] **Step 2:** Rodar o teste. Esperado: FAIL.
- [ ] **Step 3:** Implementar a lista, a página, as rotas, os títulos e as mudanças no painel do item.
- [ ] **Step 4:** Rodar o teste e os do passo 1 (`npx vitest run src/test/itens-`). Esperado: PASS.
- [ ] **Step 5:** Commit: `feat(itens): listas de fichas técnicas e preparos (fora do menu)`.

---

### Task 6: A ficha técnica aberta

**Files:**
- Create: `src/itens/telas/ficha-tecnica.tsx`, `src/pages/itens/FichaPage.tsx`
- Modify: `src/App.tsx` (rota `/itens/fichas/:id`), `src/lib/page-title.ts` ("Ficha técnica")
- Test: `src/test/itens-ficha-tela.test.tsx`

**Interfaces:**
- Consumes: Task 1 (`calcularFicha`), Task 4 (`useCadastroDasFichas`, `useExcluirFicha`).
- Produces: `export default function FichaPage()`; `export function FichaTecnicaAberta(props: { ficha: FichaTecnica; calculo: FichaCalculada; podeEditar: boolean; onEditar: () => void; onDuplicar: () => void })`.

Layout (prévia, parte 3):
- Cabeçalho: o **nome da ficha** como título da página (via `page-title` com o nome carregado, ou o mecanismo que o
  `PedidoPage` das Encomendas usa), a etiqueta da categoria, e os botões "Duplicar" e "Editar ficha" (só com
  `podeEditar`). Ficha da biblioteca vista pelo buffet: etiqueta "da Regra 3", sem os dois botões.
- À esquerda, bloco "O que vai na receita": tabela Item / Quantidade / Custo; preparo com a etiqueta "preparo"
  (petróleo) e o nome como link para a ficha dele; "sem preço" em `text-warning`; erro da linha em `text-destructive`
  pequeno embaixo do nome. Rodapé: "Custo da receita" e "+ N sem preço" quando houver.
- Embaixo, "Modo de preparo" com os passos numerados (some quando não tem passo).
- À direita, "Rendimento e custo": Rende, Porção por convidado, Serve ≈ N convidados, Custo por kg/L/und e o destaque
  "Custo por convidado" (prato). Preparo: só Rende e Custo por unidade. Ficha estimada: aviso discreto "Ficha estimada,
  ainda não conferida" (`// TEXTO NOVO`). Com `custo_informado` e diferença maior que 1 %: linha discreta "Na planilha
  antiga: R$ X" (`// TEXTO NOVO`).
- Ficha que não existe ou de outro buffet: "Ficha não encontrada." com link para a lista.

- [ ] **Step 1: Escrever o teste que falha:** o risoto mostra as 3 linhas com R$ 34,68 / 12,80 / 5,87, "Custo da receita
  R$ 53,35", "Serve ≈ 27 convidados" e o destaque "R$ 1,92"; um preparo na lista aparece com a etiqueta "preparo" e o
  link para `/itens/fichas/<id>`; a linha sem preço mostra "sem preço" e o rodapé "+ 1 sem preço"; ficha estimada mostra
  o aviso; preparo não mostra "Custo por convidado"; o buffet olhando ficha da biblioteca não vê "Editar ficha"; id
  desconhecido → "Ficha não encontrada.".
- [ ] **Step 2:** Rodar o teste. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar o teste. Esperado: PASS.
- [ ] **Step 5:** Commit: `feat(itens): a ficha técnica aberta, com rendimento e custo por convidado`.

---

### Task 7: Criar, editar, duplicar e excluir ficha

**Files:**
- Create: `src/itens/telas/formulario-da-ficha.tsx`
- Modify: `src/pages/itens/FichasPage.tsx` ("+ Nova…"), `src/pages/itens/FichaPage.tsx` ("Editar ficha", "Duplicar",
  excluir)
- Test: `src/test/itens-ficha-formulario-tela.test.tsx`

**Interfaces:**
- Consumes: Task 1 (`validarFicha`, `calcularFicha`, `categoriasDaFicha`, `usosDoPreparo`), Task 4 (`useSalvarFicha`,
  `useExcluirFicha`, `useCadastroDasFichas`), `lerNumero` e `UNIDADES`.
- Produces: `export function FormularioDaFicha(props: { tipo: TipoDeFicha; ficha: FichaTecnica | null; componentes: readonly ComponenteDaFicha[]; aberto: boolean; onFechar: (salvaId?: string) => void })`.

- `Dialog` largo (`max-w-3xl`) com `TituloComDica`: Nome*, Categoria* (`FiltroDropdown` + "Outra…"), Descrição; a lista
  de linhas: escolher item ou preparo (`FiltroDropdown` com busca, agrupado "Itens" / "Preparos", sem suprimentos e sem
  a própria ficha), Quantidade*, Unidade* (padrão: a do item ou do preparo), e o custo da linha ao vivo; "+ Incluir
  linha"; mover para cima/baixo; tirar. Rendimento* (quantidade + unidade), Porção por convidado (só prato, na unidade
  do rendimento), Fator de correção do prato (só prato, padrão 1), Modo de preparo (um passo por linha, "+ Passo"),
  Observações, "Ficha conferida" (`Switch` que grava `estimada = !valor`), Ativa.
- Embaixo do formulário, o resumo ao vivo: custo da receita, custo por unidade e custo por convidado (`calcularFicha`
  com a ficha em edição).
- Gravar valida com `validarFicha` (mensagens no campo ou no rodapé) e chama `useSalvarFicha`; ao criar, abre a ficha
  criada. "Duplicar" abre o formulário com tudo copiado e o nome "<nome> (cópia)" (`// TEXTO NOVO`), como ficha nova do
  dono atual (biblioteca → buffet não entra neste passo: para o buffet, duplicar só aparece nas fichas dele).
- Excluir (`ConfirmDialog`): preparo usado em N fichas → o botão de excluir fica desligado com "Este preparo está em N
  fichas." (`// TEXTO NOVO`); senão apaga e volta para a lista.
- Biblioteca (admin): grava com `empresa_id` null.

- [ ] **Step 1: Escrever o teste que falha:**
  - nova ficha: nome "Risoto de limão", categoria "Risotos", linha arroz "1,2" kg, rendimento "5" kg, porção "0,18",
    passo "Refogue a cebola." → `salvarFicha` recebe `{ nome, categoria, tipo: 'prato', rendimento_quantidade: 5,
    rendimento_unidade: 'kg', porcao_quantidade: 0.18, passos: ['Refogue a cebola.'], estimada: true }` e
    `[{ item_id, preparo_id: null, quantidade: 1.2, unidade: 'kg' }]`;
  - "0.180" na porção grava 0.18;
  - gravar sem linha mostra "Inclua pelo menos um item ou preparo." e não chama o store;
  - a lista de escolha não tem suprimento nem a própria ficha; um preparo escolhido vira `preparo_id`;
  - o resumo ao vivo mostra o custo por convidado enquanto se digita;
  - "Duplicar" abre com "(cópia)" no nome e grava sem `id`;
  - preparo em uso: o botão de excluir fica desligado com a mensagem.
- [ ] **Step 2:** Rodar o teste. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar o teste e todos os `src/test/itens-*`. Esperado: PASS.
- [ ] **Step 5:** Commit: `feat(itens): criar, editar, duplicar e excluir ficha técnica`.

---

### Task 8: Conferir e mostrar

**Files:**
- Modify: `src/__harness_itens.tsx` (novas partes `?parte=fichas`, `?parte=ficha`, `?parte=ficha-formulario`,
  `?parte=preparos`, com dados de mentira do risoto, do caldo e de uma ficha estimada).

- [ ] **Step 1:** `npm run typecheck` e `npx eslint` nos arquivos do ramo. Esperado: limpo.
- [ ] **Step 2:** `npm test` completo (em segundo plano). Esperado: tudo verde. Os conhecidos instáveis sob carga, se
  falharem, rodam de novo sozinhos com `--testTimeout=60000`.
- [ ] **Step 3:** Ampliar o harness e conferir que abre (`npm run dev --prefix C:/dev/regramais-fichas -- --port 5192
  --strictPort`, servido **a partir da pasta do worktree**, senão o Tailwind gera o CSS errado).
- [ ] **Step 4:** Commit: `test(itens): harness das fichas técnicas`.
- [ ] **Step 5 (controlador):** fotos das telas, os textos `// TEXTO NOVO`, a ordem das migrações para o usuário aplicar
  (`20261126120000`, `20261126121000`) com as conferências, e o pedido de ok para o PR. Sem push antes do ok.

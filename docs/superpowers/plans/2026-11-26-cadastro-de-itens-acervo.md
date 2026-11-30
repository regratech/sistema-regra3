# Cadastro de itens — Acervo de materiais Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Criar o cadastro do **Acervo de materiais** (pratos, taças, bandejas, equipamentos, tecidos…), com o preço de
locação calculado e **foto opcional**, e colocar na biblioteca da Regra 3 os 121 materiais do "Nossos modelos" do Meu
Buffet. Tudo **fora do menu**.

**Architecture:** Tabela nova `cad_acervo` (só acrescenta), RLS e versão da biblioteca iguais às do `cad_item`, e um
bucket privado `acervo-fotos` no Storage com pastas por dono (`<empresa_id>/…` para o buffet, `regra3/…` para a
biblioteca), no mesmo desenho do bucket `propostas`. Código em `src/itens/` ao lado dos passos 1 e 2
(`dominio/acervo.ts`, `dados/acervo-*.ts`, `telas/*-acervo.tsx`), seguindo as telas de Alimentos/Bebidas/Suprimentos.

**Tech Stack:** React 18 + TypeScript + Vite + Tailwind + shadcn, TanStack Query, Supabase (Postgres + RLS + Storage),
Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-23-cadastro-de-itens-design.md` — seções 3, 5.1 (Acervo), 5.6 e 7 (conteúdo do
Meu Buffet). **Decidido com o usuário (26/11/2026):** a foto entra neste passo e é opcional (material sem foto fica sem;
coloca depois). Os dados lidos do Meu Buffet estão em `supabase/cargas/acervo-meubuffet.json` (121 materiais, fator de
locação 12% em todos, 7 sem preço, medidas copiadas como estão, sem cor/material/diâmetro/quantidade).

## Global Constraints

- Código, comentários, interface e mensagens de commit em **português**. Commit termina com
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- `CLAUDE.md`: InfoDica no lugar de parágrafo explicativo; `FiltroDropdown`, nunca `<select>`; rótulo de filtro sem
  prefixo; título só no cabeçalho (`src/lib/page-title.ts`), sem `<h1>` no corpo; página `max-w-7xl px-4 md:px-8` sem
  `mx-auto`.
- **Banco: só acrescentar.** Nada de mudar `prod_*`, `prec_*`, `dim_*`, `cad_item*`, `cad_ficha*`, `cardapio_*`. Toda
  migração tem `do $pre$`, `set local lock_timeout = '5s'`, o arquivo `ROLLBACK-<nome>.sql`, e o cabeçalho diz para
  aplicar o arquivo inteiro numa transação só. **Números de migração** a partir de `20261127120000` (o
  `20261126120000` já está usado duas vezes). Aplicadas **à mão pelo usuário**; o agente não aplica nada.
- **Nada de push e nada de publicar sem o ok do usuário.**
- Trabalhar em `C:\dev\regramais-acervo`, ramo `cadastro-itens-acervo`. Não mexer em `C:\dev\regramais-cadastro`
  (Cardápios, outra conversa) nem em `C:\dev\regramais-fichas`.
- Testes nunca leem nem gravam dados reais. `npm run typecheck`, `npx eslint <arquivos>` e o teste focado antes de cada
  commit; `npm test` completo no fim. Teste de outra área que estoure 5 s com a máquina carregada: rodar o arquivo de
  novo com `--testTimeout=60000` e relatar.
- Só tokens de `src/index.css`, `rounded-md/lg`, ícones `lucide-react`, telas claras. Textos novos com `// TEXTO NOVO`.
- Linha da biblioteca (`empresa_id` nulo) nunca editável pelo buffet (o buffet só carrega o dele; esconder na tela
  também).
- Preço de compra digitado pelo admin numa linha da biblioteca é "preço de base" da Regra 3 (como no passo 1): não há
  campo de origem no Acervo, então isso só vale para a carga (a carga marca `preco_base_fonte = 'Meu Buffet'`).

## Review Focus

- Material sem preço → "sem preço" na lista e no painel, e o preço de locação também "sem preço" (nunca R$ 0,00)
  (Task 1).
- Fator de locação com vírgula ("12,5") e preço "R$ 1.490,90" → 12.5 e 1490.9; fator 0 ou negativo é recusado (Task 1).
- Foto maior que 5 MB ou de tipo que não é imagem (jpg, png, webp) → mensagem clara e nada é enviado (Task 5).
- Trocar ou tirar a foto de um material apaga a foto antiga do Storage; apagar o material também apaga a foto
  (Tasks 4 e 5).
- A carga dos 121 rodada duas vezes não duplica (pelo nome **e** a subcategoria, porque "Bandeja redonda de inox"
  aparece em duas) (Task 3).

---

### Task 1: O domínio do Acervo

**Files:**
- Create: `src/itens/dominio/acervo.ts`
- Test: `src/test/itens-acervo-dominio.test.ts`

**Interfaces:**
- Consumes: `chaveDeBusca`, `lerNumero` de `@/itens/dominio/itens`; `brl` de `src/lib/financeiro.ts`.
- Produces:
  ```ts
  export const SUBCATEGORIAS_ACERVO: readonly ['Bandejas e Salvinhas', 'Buffet e Ilha - Itens Quentes', 'Buffet e Ilha - Itens Frios', 'Copos e Taças', 'Equipamentos', 'Material Bebidas', 'Miniaturas e Finger Food', 'Pratos e xícaras', 'Talheres', 'Tecidos e Sousplat', 'Utensílios de Cozinha'];
  export const FATOR_DE_LOCACAO_PADRAO = 15; // % — o do formulário do Meu Buffet
  export interface ItemDeAcervo {
    id: string; empresa_id: string | null;
    nome: string; subcategoria: string;              // categoria livre também é aceita ("Outra…")
    preco_compra: number | null;                    // null = sem preço
    fator_locacao_pct: number;                      // > 0
    cor: string | null; material: string | null; medidas: string | null;
    diametro_cm: number | null; volume_l: number | null;
    quantidade: number | null;                      // quantas unidades o buffet tem (informativo)
    foto_caminho: string | null;                    // caminho no bucket acervo-fotos; null = sem foto
    preco_base_fonte: string | null; preco_base_data: string | null;
    observacoes: string | null; ativo: boolean;
    versao: number; origem_id: string | null; origem_versao: number | null;
    criado_em: string; atualizado_em: string;
  }
  export function precoDeLocacao(i: Pick<ItemDeAcervo, 'preco_compra' | 'fator_locacao_pct'>): number | null; // compra × fator / 100, 2 casas; null sem preço
  export interface FiltroDoAcervo { busca: string; subcategorias: string[]; semPreco: boolean; semFoto: boolean }
  export function filtrarAcervo(itens: readonly ItemDeAcervo[], f: FiltroDoAcervo): ItemDeAcervo[];
  export function agruparAcervo(itens: readonly ItemDeAcervo[]): { subcategoria: string; itens: ItemDeAcervo[] }[]; // ordem das SUBCATEGORIAS_ACERVO, depois as livres em ordem alfabética
  export type DadosDoAcervo = Omit<ItemDeAcervo, 'id'|'versao'|'origem_id'|'origem_versao'|'criado_em'|'atualizado_em'> & { id?: string };
  export function validarAcervo(d: Partial<DadosDoAcervo>): string[];
  ```
- [ ] **Step 1: Testes que falham:**
  - `precoDeLocacao({ preco_compra: 659.9, fator_locacao_pct: 12 })` → 79.19; sem preço → null; fator 15 em R$ 25,00 → 3.75;
  - `agruparAcervo` põe "Bandejas e Salvinhas" antes de "Talheres" e uma subcategoria livre "Decoração" no fim;
  - `filtrarAcervo` com busca "taca" acha "Taça martini"; `semPreco` deixa só os sem preço; `semFoto` só os sem foto;
  - `validarAcervo`: sem nome → `'Informe o nome.'`; sem subcategoria → `'Escolha a subcategoria.'`; fator 0 →
    `'O fator de locação precisa ser maior que zero.'`; preço -1 → `'O preço precisa ser maior que zero.'`;
    quantidade -1 → `'A quantidade não pode ser negativa.'` (todas `// TEXTO NOVO`).
- [ ] **Step 2:** `npx vitest run src/test/itens-acervo-dominio.test.ts` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar → PASS.
- [ ] **Step 5:** Commit: `feat(itens): domínio do acervo de materiais (preço de locação)`.

---

### Task 2: A tabela do Acervo e o espaço das fotos

**Files:**
- Create: `supabase/migrations/20261127120000_cadastro_acervo.sql`, `supabase/migrations/ROLLBACK-20261127120000_cadastro_acervo.sql`
- Test: `src/test/itens-acervo-migracao.test.ts`

- [ ] **Step 1: Teste de contrato que falha** (no estilo de `src/test/itens-migracao.test.ts`). O SQL tem:
  - `create table if not exists public.cad_acervo` com as colunas de `ItemDeAcervo` e os checks
    `btrim(nome) <> ''`, `btrim(subcategoria) <> ''`, `preco_compra is null or preco_compra > 0`,
    `fator_locacao_pct > 0`, `diametro_cm is null or diametro_cm > 0`, `volume_l is null or volume_l > 0`,
    `quantidade is null or quantidade >= 0`;
  - o gatilho de versão da biblioteca (como `private.cad_item_versao`: sobe `versao` em linha com `empresa_id` nulo quando
    muda campo copiável — todos menos `ativo`, `observacoes`, `atualizado_em`, `criado_em`, `versao`, `id`, `origem_id`,
    `origem_versao`) e `crm_touch`; um gatilho que recusa mudar `empresa_id` (`'O material não muda de dono.'`);
  - RLS `cad_leitura` / `cad_escrita` / `cad_admin` com o mesmo texto de `cad_item`;
  - o bucket `acervo-fotos` (privado, 5 MB, `image/jpeg`, `image/png`, `image/webp`) e as políticas em `storage.objects`
    no desenho de `propostas` (`20261016130000_proposta_do_cliente.sql`): o buffet lê e escreve só na pasta
    `private.empresa_produtos()::text` (escrita com `pode_editar_crm()`); a pasta `regra3` (biblioteca) é lida por quem
    tem `calendario.tem_funcionalidade('produtos')` e escrita só por `private.e_admin()`; o admin lê tudo;
  - `notify pgrst, 'reload schema';`; nenhuma mudança em tabelas existentes.
  O ROLLBACK tira as políticas do Storage, o bucket (só se vazio, com aviso), a tabela e as funções, com `APAGA DADO`.
- [ ] **Step 2:** Rodar → FAIL. **Step 3:** Escrever os dois arquivos. **Step 4:** PASS.
- [ ] **Step 5:** Commit: `feat(itens): tabela cad_acervo e o espaço das fotos do acervo`.

---

### Task 3: Os 121 materiais do Meu Buffet na biblioteca

**Files:**
- Create: `scripts/gerar-carga-acervo.mjs`, `supabase/migrations/20261127121000_cadastro_acervo_meubuffet.sql` (gerado),
  `supabase/migrations/ROLLBACK-20261127121000_cadastro_acervo_meubuffet.sql` (gerado)
- Commit também: `supabase/cargas/acervo-meubuffet.json` (já existe, sem commit; não mudar os dados)
- Test: `src/test/itens-carga-acervo.test.ts`

No modelo de `scripts/gerar-carga-suprimentos.mjs` e do teste dele (gerado igual byte a byte; determinístico; aspas
escapadas):
- cada item vira `cad_acervo` com `empresa_id` nulo, `subcategoria`, `preco_compra` (null quando o JSON traz null),
  `fator_locacao_pct` 12, `medidas`, `volume_l`, `preco_base_fonte = 'Meu Buffet'` e `preco_base_data = extraido_em` só
  quando há preço; `foto_caminho`, cor, material, diâmetro e quantidade nulos;
- só acrescenta: `where not exists` por `lower(btrim(nome))` **e** `subcategoria` entre os materiais da biblioteca;
- o ROLLBACK apaga da biblioteca os materiais com esses pares nome + subcategoria (gerado do JSON), com `APAGA DADO`;
- conferências comentadas: 121 linhas, 7 sem preço, 0 com fator ≠ 12.
- [ ] Steps: teste RED → gerador → `node scripts/gerar-carga-acervo.mjs` → GREEN → commit
  `feat(itens): os 121 materiais do Meu Buffet na biblioteca`.

---

### Task 4: Leitura, gravação e fotos

**Files:**
- Create: `src/itens/dados/acervo-store.ts`, `src/itens/dados/acervo-consultas.ts`
- Test: `src/test/itens-acervo-dados.test.ts`

**Interfaces** (no padrão de `src/itens/dados/store.ts` e `consultas.ts`):
```ts
export function acervoDoBanco(linha: Record<string, unknown>): ItemDeAcervo;
export async function listarAcervo(empresaId: string | null): Promise<ItemDeAcervo[]>;      // páginas de 1000; ordem nome, id
export async function salvarAcervo(d: DadosDoAcervo): Promise<ItemDeAcervo>;              // nunca manda versao/origem/criado/atualizado
export async function excluirAcervo(item: Pick<ItemDeAcervo, 'id' | 'foto_caminho'>): Promise<void>; // .select('id') e erro se nada; depois remove a foto
export const BUCKET_ACERVO = 'acervo-fotos';
export function pastaDoDono(empresaId: string | null): string;                            // null → 'regra3'
export async function enviarFoto(empresaId: string | null, arquivo: File): Promise<string>; // devolve o caminho '<pasta>/<uuid>.<ext>'
export async function removerFoto(caminho: string): Promise<void>;
export async function urlsDasFotos(caminhos: string[]): Promise<Map<string, string>>;     // createSignedUrls, 2 h
export const chavesDoAcervo = { itens: (dono: string) => ['acervo', dono] as const, fotos: (dono: string) => ['acervo', 'fotos', dono] as const };
export function useAcervo(escopo: ProdutosEscopo): UseQueryResult<ItemDeAcervo[]>;
export function useFotosDoAcervo(escopo: ProdutosEscopo, itens: ItemDeAcervo[]): Map<string, string>; // url por caminho; staleTime 1 h
export function useSalvarAcervo(escopo: ProdutosEscopo): UseMutationResult<ItemDeAcervo, Error, DadosDoAcervo>;
export function useExcluirAcervo(escopo: ProdutosEscopo): UseMutationResult<void, Error, ItemDeAcervo>;
```
- [ ] Testes (RED → GREEN): números convertidos e null preservado; `listarAcervo(null)` usa `.is('empresa_id', null)`;
  `salvarAcervo` sem campos do banco; `pastaDoDono(null)` → `'regra3'`; `enviarFoto` sobe em `<pasta>/<uuid>.<ext>` com o
  `contentType` do arquivo; `excluirAcervo` remove a foto depois de apagar a linha (e não remove se a linha não sumiu).
- [ ] Commit: `feat(itens): leitura, gravação e fotos do acervo`.

---

### Task 5: A tela do Acervo (lista, painel e formulário com foto)

**Files:**
- Create: `src/pages/itens/AcervoPage.tsx`, `src/itens/telas/lista-do-acervo.tsx`, `src/itens/telas/painel-do-acervo.tsx`,
  `src/itens/telas/formulario-do-acervo.tsx`
- Modify: `src/App.tsx` (rota lazy `/itens/acervo`, `key`, `<ProtectedRoute feature="produtos">`, **sem** item no
  `NAV`), `src/lib/page-title.ts` ("Acervo de materiais")
- Test: `src/test/itens-acervo-tela.test.tsx`

Mesmo jeito das listas do passo 1 (prévia, parte 2):
- Cabeçalho: "+ Novo material" (com `podeEditar`). Barra: busca "Buscar material", `FiltroDropdown multi` de
  Subcategoria ("Todas as subcategorias"), etiquetas clicáveis "N sem preço" e "N sem foto".
- Lista agrupada por subcategoria; linha: miniatura da foto (40×40, `rounded-md`, ou um ícone neutro quando não tem),
  nome, medidas embaixo, **preço de compra**, **preço para locação** ("R$ 79,19 · 12%") e **quantidade** ("—" quando
  vazia). "sem preço" em `text-warning`.
- Painel ao lado (Sheet no celular): foto grande (ou "Sem foto"), subcategoria, preço de compra, fator, preço para
  locação, cor, material, medidas, diâmetro, volume, quantidade, observações, "Editar"; da biblioteca visto pelo buffet:
  "da Regra 3", sem "Editar".
- Formulário (`Dialog`, `TituloComDica`): Foto (área "Escolher foto" / "Trocar" / "Tirar", prévia, aceita jpg/png/webp
  até 5 MB — fora disso: "A foto precisa ser JPG, PNG ou WEBP de até 5 MB." `// TEXTO NOVO`), Nome*, Subcategoria*
  (`FiltroDropdown` + "Outra…"), Preço de compra, Fator de locação (%) com padrão 15 e o **preço para locação ao vivo**,
  Cor, Material, Medidas, Diâmetro (cm), Volume (L), Quantidade, Observações, Ativo; Excluir via `ConfirmDialog`.
- Gravar: sobe a foto nova primeiro (se houver), grava a linha com o caminho e, se trocou ou tirou, remove a antiga
  depois de gravar. Erro ao subir a foto: toast e não grava. Número com vírgula via `lerNumero`. Texto vazio → null.
- [ ] Testes (RED → GREEN): grupos em ordem; "R$ 79,19 · 12%" no fogão; "sem preço" sem R$ 0,00; busca; etiquetas "sem
  preço"/"sem foto"; membro sem `canEdit` sem "Novo material"; criar com foto chama `enviarFoto` e grava o caminho; foto de
  6 MB ou `.gif` mostra a mensagem e não envia; trocar a foto remove a antiga depois de gravar; tirar a foto grava null e
  remove; o preço de locação muda ao vivo com o fator; da biblioteca visto pelo buffet sem "Editar" (na página).
- [ ] `npx vitest run src/test/itens-`, typecheck, eslint. Commit: `feat(itens): tela do acervo com foto (fora do menu)`.

---

### Task 6: Conferir e mostrar

- [ ] **Step 1:** `npm run typecheck`; eslint nos arquivos do ramo; `npm test` completo (timeouts de outras áreas: de novo
  com `--testTimeout=60000`).
- [ ] **Step 2:** Harness: nova parte `?parte=acervo` (e `?parte=acervo-formulario`) em `src/__harness_itens.tsx` com
  dados de mentira de 6 materiais (2 com foto de exemplo em `data:` URL pequena, 1 sem preço), servida **da pasta do
  worktree** (`npm run dev --prefix C:/dev/regramais-acervo -- --port 5194 --strictPort`). Commit
  `test(itens): harness do acervo`.
- [ ] **Step 3 (controlador):** teste das duas migrações no banco real numa transação desfeita, fotos das telas, envio dos
  arquivos ao usuário para aplicar, conferência depois de aplicado (121 materiais, bucket e políticas) e o PR, só com o
  ok dele.

# Abas do menu (ligar e desligar) — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o admin da Regra 3 liga e desliga abas do menu numa tela de Configurações; desligada, a aba some do menu de
todos. As telas novas do cadastro de itens entram no menu desligadas.

**Architecture:** uma tabela `public.menu_aba` (só o que o admin mudou), a lista de abas num arquivo próprio
(`src/lib/menu.ts`) com o padrão de cada aba, um hook que junta os dois, o `Sidebar` filtrando por ele e a tela
`/admin/menu` dentro da `AdminPage`.

**Tech Stack:** React 18 + TS + TanStack Query + Supabase (Postgres + RLS) + Vitest/Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-01-abas-do-menu-design.md`

## Global Constraints

- Português; `// TEXTO NOVO` em texto novo; commit termina com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- `CLAUDE.md`: InfoDica no lugar de parágrafo explicativo; título só no cabeçalho (`src/lib/page-title.ts`), sem `<h1>`;
  só tokens de `src/index.css`; ícones `lucide-react`.
- **Banco: só acrescenta.** Migração com `do $pre$`, `set local lock_timeout = '5s'`, `ROLLBACK-<nome>.sql`, cabeçalho
  "Aplicar o arquivo inteiro numa transação só". Número `20261201120000`. Aplicada **à mão pelo usuário**.
- Desligar uma aba **não** muda acesso: `podeVerItem` (grupo de acesso) continua valendo; a aba desligada só sai do menu.
- Não desligáveis: os itens de Configurações (admin e buffet) e `/admin/menu`.
- Abas novas desligadas de padrão: `/itens`, `/itens/alimentos`, `/itens/bebidas`, `/itens/suprimentos`, `/itens/acervo`,
  `/itens/preparos`, `/itens/fichas`. Produtos, Receitas e Precificação ligadas de padrão.
- Erro ao ler a tabela → valem os padrões do código.
- Nada de push sem o ok do usuário. Ramo `abas-do-menu` em `C:\dev\regramais-acervo`.

## Review Focus

- Admin desliga "Produtos" → some do menu dele e de um buffet; `/produtos/lista` continua abrindo para quem tem acesso.
- Admin desliga todas as abas de um grupo → o grupo some; liga uma → o grupo volta.
- A tabela sem linhas (estado de hoje) → o menu fica exatamente como hoje, mais nada (as abas novas desligadas).
- Falha de rede ao ler `menu_aba` → nenhuma aba ligada de padrão some.
- Um buffet (não admin) não consegue gravar em `menu_aba` (RLS).

---

### Task 1: A tabela das abas

**Files:**
- Create: `supabase/migrations/20261201120000_menu_abas.sql`, `supabase/migrations/ROLLBACK-20261201120000_menu_abas.sql`
- Test: `src/test/menu-abas-migracao.test.ts` (contrato no texto do SQL, estilo `src/test/itens-acervo-migracao.test.ts`)

- [ ] **Step 1: Teste que falha.** O SQL tem: `create table if not exists public.menu_aba` com `href text primary key`
  (`check (href like '/%')`), `ligada boolean not null`, `atualizado_em timestamptz not null default now()`,
  `atualizado_por uuid default auth.uid()`; RLS ligada; política de leitura `to authenticated using (true)`; políticas de
  insert/update/delete `to authenticated` com `private.e_admin()`; `grant select, insert, update, delete … to
  authenticated`, `revoke all … from anon`; gatilho `crm_touch` (ou equivalente) para `atualizado_em`; `$pre$` confere
  `private.e_admin()`; `notify pgrst`. ROLLBACK derruba a tabela (`APAGA DADO`: as escolhas do admin).
- [ ] **Step 2:** FAIL. **Step 3:** Escrever. **Step 4:** PASS. **Step 5:** Commit `feat(menu): tabela das abas do menu`.

### Task 2: A lista de abas e as consultas

**Files:**
- Create: `src/lib/menu.ts`, `src/hooks/use-abas-do-menu.ts`
- Modify: `src/components/Sidebar.tsx` (passa a importar a lista)
- Test: `src/test/menu-abas.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type ItemDoMenu = { label: string; href: string; icon: Icone; feature?: FuncionalidadeKey; soAdmin?: boolean; exato?: boolean; ligadaDePadrao?: boolean; desligavel?: boolean };
  export type GrupoDoMenu = { label: string; icon: Icone; filhos: ItemDoMenu[] };
  export const MENU: (ItemDoMenu | GrupoDoMenu)[];          // o NAV de hoje + as 7 abas novas no grupo "Produtos e preços"
  export const ITENS_DE_CONFIGURACOES_DO_ADMIN: ItemDoMenu[]; // Usuários, Grupos, Clientes, E-mails, Encomendas, Abas do menu (desligavel: false)
  export interface EstadoDaAba { href: string; ligada: boolean; atualizado_em: string }
  export function abaLigada(item: ItemDoMenu, estados: ReadonlyMap<string, EstadoDaAba>): boolean; // desligavel false → sempre true; linha → ligada; sem linha → ligadaDePadrao ?? true
  export function useAbasDoMenu(): { estados: Map<string, EstadoDaAba>; carregando: boolean };   // query ['menu', 'abas']; erro → Map vazio (padrões)
  export function useLigarAba(): UseMutationResult<void, Error, { href: string; ligada: boolean }>; // upsert em menu_aba; invalida ['menu', 'abas']
  ```
- [ ] **Step 1: Testes que falham:** `abaLigada` (padrão true; `ligadaDePadrao: false` → false; linha vence o padrão;
  `desligavel: false` ignora a linha); `MENU` tem no grupo "Produtos e preços", nesta ordem: Produtos, Receitas,
  Precificação, Início `/itens` (exato), Alimentos, Bebidas, Suprimentos, Acervo de materiais, Preparos, Fichas técnicas;
  as 7 novas com `ligadaDePadrao: false`; nenhuma entrada fora desse grupo mudou em relação ao NAV de hoje (comparar
  label/href/feature); `useLigarAba` faz upsert `{ href, ligada }` com `onConflict: 'href'`.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar (mover o `NAV` do `Sidebar.tsx` para `src/lib/menu.ts` sem mudar o que já
  existe). **Step 4:** PASS + typecheck + eslint + os testes de menu que já existem (`src/test/encomendas-menu.test.tsx`
  etc.). **Step 5:** Commit `feat(menu): lista de abas com o padrão de cada uma`.

### Task 3: O menu filtrado e a tela "Abas do menu"

**Files:**
- Modify: `src/components/Sidebar.tsx`, `src/pages/AdminPage.tsx` (aba `menu`), `src/App.tsx` (se a rota `/admin/:aba`
  já cobre, nada), `src/lib/page-title.ts` ("Abas do menu")
- Create: `src/components/admin/AbasDoMenu.tsx`
- Test: `src/test/menu-abas-tela.test.tsx`

- [ ] **Step 1: Testes que falham:**
  - Sidebar: com `menu_aba` vazia, aparecem Produtos/Receitas/Precificação e não aparecem as 7 novas; com a linha
    `{ href: '/produtos/lista', ligada: false }` some "Produtos" (para admin e para um buffet com `produtos`); com
    `{ href: '/itens/alimentos', ligada: true }` aparece "Alimentos"; todas as abas de um grupo desligadas → o grupo some;
    erro na consulta → padrões; os itens de Configurações nunca somem.
  - Tela `/admin/menu` (só admin): grupos e abas como no menu, interruptor em cada aba desligável (os de Configurações
    sem interruptor, com "sempre ligada"), "desligada desde dd/mm/aaaa"; ligar/desligar chama `useLigarAba` e o menu
    atualiza; um não admin abrindo `/admin/menu` cai no comportamento de hoje da AdminPage para não admin.
  - "Abas do menu" aparece no grupo Configurações do admin.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** `npx vitest run src/test/menu- src/test/encomendas-menu.test.tsx`
  + typecheck + eslint. **Step 5:** Commit `feat(menu): ligar e desligar abas em Configurações`.

### Task 4: Conferir e mostrar (controlador)

- [ ] `npm test` completo; teste da migração no banco real numa transação desfeita (admin grava; buffet recusado; leitura
  por qualquer autenticado); prévia da tela; envio do arquivo ao usuário; conferência depois de aplicado; PR só com o ok dele.

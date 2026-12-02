# Cadastro de itens numa aba só — desenho curto e plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Decidido com o usuário (01/12/2026):** as 7 telas novas não são 7 subabas do menu: são partes de **uma aba só**,
solta no menu (sem grupo), chamada **"Cadastro de itens"**. As partes viram abas no topo das telas do cadastro.
Aprovado ("pode fazer").

> **Mudança em 02/12/2026 (pedido do usuário):** "como já temos os cards não é preciso ter as abas, o que podemos ter é uma
> setinha para sair da página do card; melhore o layout desses cards também". A faixa de abas não existe mais: a navegação são
> os cartões da Início, e a setinha na barra de cada tela volta para eles. O resto deste plano (a aba única no menu) vale.

**Goal:** no menu, uma aba "Cadastro de itens" (`/itens`) no lugar das 7 subabas; nas telas do cadastro, uma faixa de
abas Início · Alimentos · Bebidas · Suprimentos · Acervo · Preparos · Fichas.

**Tech Stack:** React 18 + TS + react-router + Tailwind + Vitest/Testing Library. Sem banco.

## Global Constraints

- Português; `// TEXTO NOVO`; commit termina com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- `CLAUDE.md`: só tokens de `src/index.css`, ícones `lucide-react`, sem `<h1>`, título no cabeçalho, nada de `<select>`.
- O grupo "Produtos e preços" fica com Produtos, Receitas e Precificação (como hoje; some quando os três estão
  desligados). Nenhuma outra entrada do menu muda.
- A aba nova usa `href: '/itens'` (a linha da Início que o admin já ligou continua valendo), `feature: 'produtos'`,
  `ligadaDePadrao: false`, **sem** `exato` (acesa em qualquer `/itens/...`, inclusive ficha aberta e Biblioteca).
- Fica no menu logo depois do grupo "Produtos e preços".
- Nada de push sem o ok do usuário. Ramo `cadastro-de-itens-aba-unica` em `C:\dev\regramais-acervo`.

## Review Focus

- Em `/itens/fichas/123` e `/itens/biblioteca` a aba "Cadastro de itens" fica acesa no menu; na faixa, Fichas fica marcada
  na ficha aberta e nenhuma na Biblioteca (ou Início — escolha e teste).
- No celular a faixa rola para o lado e não quebra a barra fixa das listas.
- A tela "Abas do menu" mostra "Cadastro de itens" como aba solta (seção "Sem grupo") e não mostra mais as 7.
- Com a tabela de abas vazia (padrão), "Cadastro de itens" não aparece; com a linha `/itens` ligada, aparece.

### Task 1: A aba única e a faixa de abas

**Files:**
- Modify: `src/lib/menu.ts` (tira as 7 do grupo; entrada solta "Cadastro de itens"), `src/pages/itens/InicioDosItensPage.tsx`,
  `ItensCompradosPage.tsx`, `FichasPage.tsx`, `FichaPage.tsx`, `AcervoPage.tsx`, os testes `src/test/menu-*` e `src/test/itens-*`
  que conferem o menu.
- Create: `src/itens/telas/abas-do-cadastro.tsx` (`export function AbasDoCadastro(): JSX.Element` — lê a rota atual e marca a
  aba; links com `aria-current="page"` na atual; `role="navigation"` com `aria-label="Partes do cadastro"` — TEXTO NOVO)
- Test: `src/test/itens-abas-do-cadastro.test.tsx`

- [ ] **Step 1: Testes que falham:** `MENU` tem a entrada solta `{ label: 'Cadastro de itens', href: '/itens' }` logo depois do
  grupo "Produtos e preços", e o grupo não tem mais nenhuma `/itens…`; Sidebar com a linha `/itens` ligada mostra
  "Cadastro de itens" acesa em `/itens/acervo` e em `/itens/fichas/abc`; a faixa mostra as 7 partes com os endereços
  certos e marca a atual em cada tela (Início em `/itens`, Alimentos em `/itens/alimentos`, Fichas em `/itens/fichas/abc`);
  a faixa aparece nas 5 páginas; a tela Abas do menu lista "Cadastro de itens" em "Sem grupo".
- [ ] **Step 2:** FAIL. **Step 3:** Implementar (a faixa fica no topo do conteúdo, acima da barra de busca/filtros; visual de
  abas leve: texto `text-muted-foreground`, a atual com `text-foreground` e sublinhado `border-primary`; `overflow-x-auto` no
  celular). **Step 4:** `npx vitest run src/test/menu- src/test/itens-`, typecheck, eslint. **Step 5:** Commit
  `feat(itens): cadastro de itens numa aba só, com as partes no topo da tela`.

### Task 2 (controlador): conferir, foto da prévia, PR só com o ok do usuário.

# Sistema Regra 3 — convenções

App React + TypeScript + Vite + Tailwind, dados no Supabase. Código, comentários e
interface em **português**.

## Padrões de UI (valem para tela nova também)

**Texto explicativo vira um "i", não um parágrafo.** O que a seção faz, para que
serve o campo, o que o diálogo faz: nada disso fica solto embaixo do título
comendo a altura da tela. Use `src/components/InfoDica.tsx`:

```tsx
<h2 className="flex items-center gap-2 …">
  Minha equipe
  <InfoDica rotulo="Sobre a equipe">Cadastre os membros da sua equipe…</InfoDica>
</h2>
```

Em diálogo, `TituloComDica` (mesmo arquivo) troca o par
`DialogTitle` + `DialogDescription` — o texto continua ligado ao diálogo para
leitor de tela, só não ocupa espaço. No CRM, o prop `dica` do `<Campo>` já
renderiza assim.

Não se aplica a pergunta de confirmação (`ConfirmDialog`, `InputDialog`), estado
vazio, erro, placeholder, nem a texto que mostra dado.

**Filtro é `FiltroDropdown`, nunca `<select>` nativo.**
`src/components/FiltroDropdown.tsx` — o `<select>` abre a lista do sistema
operacional (fonte grande, faixa azul), que destoa do resto. Ele cobre escolha
única e múltipla (`multi`), a primeira opção é sempre o "todos" que limpa o
filtro (lista vazia = mostra tudo) e listas longas rolam por dentro.

**Rótulo de filtro sem prefixo:** "Todos os potenciais" / "Alto", não
"Potencial: Alto". O que o filtro faz vai no `title`.

**Título da tela mora no cabeçalho.** `src/lib/page-title.ts` mapeia rota →
título e alimenta as duas barras fixas: `TopBar` (desktop) e a barra da marca
dentro de `Sidebar` (celular). Nenhuma tela repete um `<h1>` no corpo.

**Celular: filtros dois por linha** (usuário + busca, mês + categoria, …), nunca
um por linha. No desktop a mesma linha estica até a borda, alinhada com os cards.

**Tela encostada na esquerda, nunca centralizada.** O invólucro da página é
`max-w-7xl px-4 md:px-8`, sem `mx-auto`: o conteúdo começa colado no menu e
para em `max-w-7xl` (pedido do dono, 29/09/2026). Tela que precisa da largura
toda (hoje só o quadro do funil) chama `useSetTelaLarga(true)`
(`src/contexts/HeaderActionsContext.tsx`), que também solta o limite do
`TopBar` para o botão do cabeçalho acompanhar. Estado de carregando também fica
na coluna: `max-w-7xl` no mesmo `div` do spinner.

## Onde o código roda

A cópia de trabalho é `C:\dev\sistema-regra3` (o dev server sobe daqui, porta
8081). A pasta do OneDrive é outro repositório git, mais antigo.

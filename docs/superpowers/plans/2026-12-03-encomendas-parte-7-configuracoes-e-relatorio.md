# Encomendas no Regra+ — Parte 7: Configurações da loja e Relatório — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** as seis páginas das Configurações da loja (Informações da loja, Retirada, Frete, Cupons de desconto, Acessos da
equipe, Identidade visual) e o Relatório passam a existir na aba Encomendas do Regra+, pela ponte.

**Architecture:** igual às partes 2–6: domínio copiado, `chamarRepositorio`/`chamarEncomendas`, chaves `'encomendas'`,
telas refeitas com os componentes do Regra+. Cada cartão das Configurações continua com o próprio formulário e o próprio
Salvar; a página os junta nas abas e mantém todos montados. O papel `leitura` vê os mesmos cartões com os campos travados,
por um mecanismo só.

**Tech Stack:** Regra+: React, react-router, @tanstack/react-query, shadcn, Vitest. Encomendas: Hono, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-17-encomendas-no-regramais-design.md` (§5.2, item 7). Planos anteriores, mesmo
padrão: `2026-11-26-encomendas-parte-5-receitas-insumos.md`, `2026-12-02-encomendas-parte-6-modelos-e-caixa.md`.

**Fonte do comportamento (`C:\Users\regra\Downloads\encomendas\sistema\src\adm\`):** `configuracoes.tsx`,
`cartao-da-vitrine.tsx`, `vitrine-aberta.tsx`, `avaliacoes.tsx` (só `SecaoAvaliacoesNaLoja`), `contatos-da-loja.tsx`,
`contato-do-buffet.tsx`, `horario-de-retirada.tsx`, `frete.tsx`, `cupons.tsx`, `usuarios.tsx`, `entregadores.tsx`,
`identidade-visual.tsx`, `produtos-na-loja.tsx`, `secao-de-configuracao.tsx`, `relatorio.tsx`; e
`../cliente/campos-do-endereco.tsx`, `../dados/cep.ts`, `../componentes/logo.tsx` (só o que a tela usa),
`../lib/{comprimir-imagem,preparar-logo,ler-arquivo}.ts`. Os testes de mesmo nome em `adm/*.test.tsx`.

**Fora desta parte:** a página de Notificações (nenhum botão leva a ela desde 03/11, a pedido da dona; o aviso de cada
pedido já está no Pedido, parte 2); criar contas de ADM
(vêm da equipe do Regra+); a Administração geral (parte 8); as cores do Regra+ não mudam com a identidade da loja.

## Global Constraints

- **Mesmo comportamento e mesmos textos de hoje**, copiados literalmente. Texto que não existe hoje leva `// TEXTO NOVO`.
- Nome no menu e título da página das configurações: **"Configurações da loja"** (`// TEXTO NOVO`: "Configurações" já é o
  nome da tela do próprio Regra+). "Relatório" fica igual. Nada mais muda de nome.
- **Visual do Regra+** (`CLAUDE.md`): título só no cabeçalho, sem `<h1>`, `max-w-7xl px-4 md:px-8` sem `mx-auto`,
  `FiltroDropdown` no lugar de `<select>`. `bg-accent`, `text-primary` e `text-success` são o MESMO laranja: nunca um sobre
  o outro; texto pequeno em `text-foreground`, a cor só no ícone. Sem rolagem lateral a 390 px; listas em grade de uma
  coluna levam `grid-cols-1`. Janelas com rodapé cobrindo o conteúdo.
- **Papel `leitura`** (ou papel ainda carregando): vê tudo, não muda nada: campos travados, sem Salvar, Novo, Editar,
  Excluir, Ligar/Desligar, enviar arquivo. Abrir e copiar o endereço da vitrine e trocar de aba continuam funcionando. O
  servidor recusa de qualquer jeito.
- Salvar um cartão relê a configuração guardada e grava só a parte dele (`useSalvarConfiguracao`): nunca apaga o que outro
  cartão, outra pessoa ou o sistema antigo gravou.
- Chaves de consulta começando por `'encomendas'`; cada gravação invalida o mesmo conjunto da origem.
- Testes sem rede (o CEP também é de mentira) e sem dados reais; servidores de mentira com a forma real do repositório.
  Senhas só de mentira, nunca em log, em chave de consulta ou em mensagem.
- Regra+: typecheck, lint e testes verdes. Encomendas: `npm test`, `npm run build:api`, `npm run build` verdes.
- Publicação só com o ok da dona, Encomendas primeiro.

## Review Focus

1. Dois cartões salvos em seguida, ou um salvo enquanto outro está sendo digitado: nada se perde nos dois — tarefas 2 e 8.
2. Mudar o nome da loja muda o link da vitrine: depois de salvar, as fotos, "Sua vitrine" e as outras telas do Regra+ usam
   o endereço novo, sem sair e entrar — tarefas 1 e 4.
3. Editar uma conta da cozinha com a senha em branco mantém a senha; desativar tira o acesso na hora; e-mail já usado é
   recusado com o texto do servidor e a janela fica aberta — tarefas 1 e 6.
4. Trocar só as cores não apaga o logo nem o banner; o arquivo recusado (tipo, tamanho) mostra o motivo e nada é gravado —
   tarefa 7.
5. Pedido cancelado, pedido a combinar e item por peso no Relatório: os mesmos números do sistema antigo — tarefa 3.

---

### Task 1: Encomendas — a leitura das configurações e a conferência da ponte

**Files:** Modify `server/politica.ts`, `server/politica-matriz.test.ts`; Test `server/regramais-configuracoes.test.ts`
(mexer em `server/app.ts` só se um teste da ponte mostrar um defeito)

**Interfaces — Produces:** `leitura` recebe o mesmo que o ADM em `frete.obter`, `cupons.listar`, `contatoDoBuffet.obter`,
`usuarios.listar` (conferir que a lista do ADM não leva senha nem hash; se levar, parar e reportar); os métodos que já
respondem (`configuracao.obter`, `identidade.obter`, `pedidos.listar`, `entregadores.listar`, `veiculos.listar`) entram no
teste. Nenhuma gravação nova. `GET /api/buffet/link` e `POST /api/buffet/nome` pela ponte: só o ADM.

- [ ] Testes que falham: leitura lê os quatro iguais ao ADM; leitura recebe 403 em `configuracao.salvar`, `frete.salvar`,
  `cupons.salvar` (e nos outros que gravam cupom), `contatoDoBuffet.salvar`, `usuarios.salvar`, `entregadores.salvar`,
  `identidade.salvar`, `identidade.salvarConjunto`, `identidade.removerConjunto`, `GET /api/buffet/link`,
  `POST /api/buffet/nome`.
- [ ] Testes da ponte com o ADM, na loja do vínculo e nunca em outra: mudar o nome muda o link, a próxima
  `GET /api/regramais/entrada` devolve o endereço novo e a resposta não depende de cookie; criar e editar uma conta da
  cozinha (senha em branco mantém; desativada não entra; e-mail de outra conta é recusado com o texto de hoje); salvar logo
  e banner com `envio:<id>`.
- [ ] Implementar; `npm test`, builds; commit `feat(regramais): o membro de leitura vê as configurações da loja`.

### Task 2: Regra+ — domínio, dados e peças das Configurações

**Files:**
- Create em `src/encomendas/dominio/` (cópia literal, só os imports mudam, com os testes): `relatorio`, `vitrine-publica`,
  `vitrine-aberta`, `identidade-visual`, `banner-da-vitrine` e o que eles importarem e faltar. `enderecoDoLogo` e
  `enderecoDaMidiaDoBanner` passam por `enderecoDaMidia` (`dados/midias.ts`)
- Create `src/encomendas/dados/consultas-das-configuracoes.ts`
- Create `src/encomendas/telas/configuracoes/`: `secao.tsx` (`SecaoDeConfiguracao`, `GrupoDaSecao`, `CorpoDaSecao`,
  `RodapeDaSecao`), `campo.tsx` (`Campo`, se o Regra+ das Encomendas ainda não tiver um igual), `campos-do-endereco.tsx`
- Modify `telas/produtos/usar-salvar-configuracao.ts` (o tipo `Configuracao` ganha `contatoPublico`, `modoDaVitrine`,
  `vitrineAberta`) e `telas/pedido/dados.ts` (`useConfiguracao` devolve `Configuracao`)
- Test `src/test/encomendas-configuracoes-pecas.test.tsx`

**Interfaces — Produces:**
- `useFrete()`, `useCupons()`, `useContatoDoBuffet()`, `useUsuarios()`, `useIdentidadeVisual()`, `linkDoNome(nome):
  Promise<{ muda: boolean; endereco?: string; erro?: string }>`, `salvarNomeDaLoja(nome): Promise<void>`, com as chaves
  `['encomendas', 'frete' | 'cupons' | 'contato-do-buffet' | 'usuarios' | 'identidade']` em `chavesDasEncomendas`.
- `SecaoDeConfiguracao({ titulo, icone, livre?, children })`: para quem não grava (`usePapelNasEncomendas() !== 'adm'`) o
  conteúdo fica num `<fieldset disabled>` (sem moldura) e `RodapeDaSecao` não aparece; `livre` deixa o conteúdo solto
  (Sua vitrine). `usePodeGravar(): boolean` para o que precisa sumir.
- `CamposDoEndereco` com a assinatura da origem; a busca do CEP reusa `src/lib/cep.ts` do Regra+ se der o mesmo resultado
  da origem (completa só os campos da regra de hoje), senão copia `dados/cep.ts`.

- [ ] Testes que falham: duas gravações seguidas de partes diferentes guardam as duas (Review Focus 1); os campos que esta
  tela não conhece voltam na gravação; a leitura vê o campo travado e sem rodapé; `livre` continua clicável; o CEP completa
  e não escreve por cima do digitado, e avisa "CEP não encontrado."; os testes de domínio.
- [ ] Implementar; typecheck, lint; commit `feat(encomendas): peças e dados das configurações da loja no Regra+`.

### Task 3: Regra+ — Relatório

**Files:** Create `src/pages/encomendas/RelatorioPage.tsx` (default), `src/encomendas/telas/relatorio/relatorio.tsx`;
Test `src/test/encomendas-relatorio-tela.test.tsx` (os casos de Relatório de `producao-comanda-relatorio.test.tsx` e de
`venda-por-peso-telas.test.tsx`)

**Interfaces — Consumes:** `dominio/relatorio` (tarefa 2), `rotuloDasQuantidades` e o estilo de tabela de
`telas/producao`, a consulta da lista de pedidos da parte 2.

- [ ] Testes que falham: os trazidos, mais Review Focus 5 e a leitura vendo o mesmo.
- [ ] Implementar; typecheck, lint; commit `feat(encomendas): o relatório no Regra+`.

### Task 4: Regra+ — Informações da loja

**Files:** Create em `src/encomendas/telas/configuracoes/`: `sua-vitrine.tsx`, `vitrine-aberta.tsx`,
`avaliacoes-na-loja.tsx`, `nome-da-loja.tsx`, `pagamento.tsx`, `rodape-da-loja.tsx`, `contato-do-responsavel.tsx` e
`informacoes-da-loja.tsx` (junta os sete na ordem de hoje); Test `src/test/encomendas-configuracoes-informacoes.test.tsx`
(os casos de `configuracoes`, `cartao-da-vitrine`, `vitrine-aberta`, `contatos-da-loja`, `avaliacoes`, `vitrine-viva-adm`)

**Interfaces — Consumes:** tarefa 2. **Produces:** `InformacoesDaLoja()`.

- "Sua vitrine" usa o `loja.endereco` da entrada. O nome da loja Regra 3 não muda (o cartão não aparece nela, como hoje).
- Depois de mudar o nome: reler a entrada e tudo o que tem endereço de mídia (um ajudante em `dados/`, junto do
  `esquecerALojaLigada`), sem recarregar a página e sem perder o que está digitado nos outros cartões.

- [ ] Testes que falham: os trazidos, mais Review Focus 2 (o endereço novo aparece em "Sua vitrine" e numa foto) e a leitura.
- [ ] Implementar; typecheck, lint; commit `feat(encomendas): informações da loja no Regra+`.

### Task 5: Regra+ — Retirada, Frete e Cupons

**Files:** Create em `src/encomendas/telas/configuracoes/`: `retirada.tsx` (endereço e horário), `frete.tsx`,
`cupons.tsx`; Test `src/test/encomendas-configuracoes-retirada-frete-cupons.test.tsx` (os casos de `configuracoes`,
`cupons` e do frete)

**Interfaces — Consumes:** tarefa 2. **Produces:** `Retirada()`, `SecaoFrete()`, `SecaoCuponsDeDesconto()`. "Editar em
Retirada" leva a `?aba=retirada`.

- [ ] Testes que falham: os trazidos, mais a leitura em cada um (cupom sem criar, ligar nem excluir).
- [ ] Implementar; typecheck, lint; commit `feat(encomendas): retirada, frete e cupons no Regra+`.

### Task 6: Regra+ — Acessos da equipe

**Files:** Create `src/pages/encomendas/AcessosDaEquipePage.tsx` (default) e, em `src/encomendas/telas/acessos/`,
`resumo-dos-acessos.tsx` (o cartão da página de Configurações), `acessos-da-equipe.tsx`, `novo-acesso.tsx`,
`formulario-da-conta.tsx`, `formulario-do-entregador.tsx`, `cadastro-dos-entregadores.tsx`;
Test `src/test/encomendas-acessos-tela.test.tsx` (os casos de `usuarios-e-atribuicao` e `veiculos`/entregadores que são
desta tela)

**Interfaces — Consumes:** tarefa 2; `useEntregadores`, `useVeiculos` (`telas/pedido/dados`). **Produces:**
`SecaoAcessosDaEquipe()`, `AcessosDaEquipePage` para `/encomendas/configuracoes/acessos` (`#entregadores` continua).

- [ ] Testes que falham: os trazidos, mais Review Focus 3; a leitura vê as contas e os entregadores sem Novo, Editar,
  Desativar; nenhum campo de senha vem preenchido.
- [ ] Implementar; typecheck, lint; commit `feat(encomendas): acessos da equipe no Regra+`.

### Task 7: Regra+ — Identidade visual e Produtos na loja

**Files:** Create em `src/encomendas/telas/configuracoes/`: `identidade-visual.tsx`, `campo-do-logo.tsx`,
`campo-do-banner.tsx`, `conjuntos-de-cores.tsx`, `previa-da-identidade.tsx`, `produtos-na-loja.tsx`, e em
`src/encomendas/lib/` `preparar-logo.ts` e o que faltar de `comprimir-imagem`; Test
`src/test/encomendas-identidade-tela.test.tsx` (os casos de `identidade-visual`, `conjuntos-proprios`, `banner-reduzido`,
`todas-na-vitrine` que são desta tela)

**Interfaces — Consumes:** tarefa 2. **Produces:** `IdentidadeVisualDaLoja()` (os dois cartões).

- A prévia mostra as cores **da loja**, e só dentro da caixa dela: `cssDoConjunto` escreve variáveis que o Regra+ não usa
  (`--destaque`, …), então a prévia usa classes próprias ligadas a essas variáveis, com os fundos e textos de
  `CORES_FIXAS`. As cores do Regra+ em volta não mudam.

- [ ] Testes que falham: os trazidos, mais Review Focus 4, a prévia pintada com a cor escolhida, e a leitura.
- [ ] Implementar; typecheck, lint; commit `feat(encomendas): a identidade visual da loja no Regra+`.

### Task 8: Regra+ — a página, as rotas, o menu e os links

**Files:** Create `src/pages/encomendas/ConfiguracoesDaLojaPage.tsx` (default; as seis abas, `?aba=` com os nomes antigos,
todas montadas); Modify `src/App.tsx` (`/encomendas/relatorio`, `/encomendas/configuracoes`,
`/encomendas/configuracoes/acessos`), `src/lib/menu.ts` (no fim do grupo: "Relatório" com `BarChart3`, "Configurações da
loja" com `Settings`), `src/lib/page-title.ts`, e os links para `menu.festasalva.com.br/adm/configuracoes*` em
`telas/entregas/quadro-de-entregas.tsx` e `telas/pedido/atribuir-entrega.tsx`; Test `src/test/encomendas-menu.test.tsx`,
`src/test/menu-abas.test.ts`, `src/test/encomendas-configuracoes-pagina.test.tsx`

- [ ] Testes que falham: `?aba=frete` e os nomes antigos abrem a aba certa; trocar de aba não perde o digitado; salvar uma
  aba não apaga o digitado de outra (Review Focus 1); o menu, os títulos e as três rotas; nenhum link para
  `/adm/configuracoes` sobra em `src/encomendas`; a página é carregada sob demanda.
- [ ] Implementar; `npm test` inteiro, typecheck, lint; commit `feat(encomendas): configurações da loja e relatório no menu do Regra+`.

### Task 9: Prévia e revisão

- [ ] Prévia com o servidor de verdade das Encomendas e dados de mentira: cada aba, o Relatório, Acessos e as janelas;
  computador e celular; leitura.
- [ ] Revisão final dos dois ramos e uma rodada de correções; lista dos `// TEXTO NOVO`.
- [ ] Mostrar à dona; publicar só com o ok dela.

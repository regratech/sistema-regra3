# Cardápios no Regra+ — Parte 1 (a base, fora do menu) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trazer para o Regra+ o núcleo do gerador de cardápios (com os testes dele passando iguais), o servidor dele rodando
dentro do navegador sobre o Supabase, as tabelas, o bucket e o carregador dos dados do gerador. Nenhuma tela e nada no menu.

**Architecture:**
- `src/core/` do gerador vira `src/cardapios/nucleo/`, por cópia literal: só mudam os `import`.
- O servidor Hono do gerador (`server/app.ts`) roda no próprio navegador. A camada `api` do gerador (`src/lib/api.ts`)
  chama `app.request()` em vez de `fetch`. Assim, as regras do servidor (validação, cálculo gravado, versão, lixeira,
  mensagens) vêm do mesmo código.
- Os repositórios de arquivo do gerador ganham uma versão Supabase: documentos JSON em `cardapio_documento` e
  `cardapio_config`, e fotos num bucket privado.

**Tech Stack:** React 18 + TS + Vite, Vitest (jsdom no Regra+), zod 3 (já instalado), **hono 4** (dependência nova),
Supabase (Postgres + RLS + Storage).

**Spec:** `docs/superpowers/specs/2026-11-26-cardapios-no-regramais-design.md` (seções 3, 5.1, 5.2, 5.3 e 5.5, item 1).
Fonte do comportamento, só para leitura: `C:\Users\regra\Downloads\gerador-cardapios` (commit `50dcc97`).

## Global Constraints

- **O gerador nunca é alterado.** Tudo que vem dele é copiado. Do gerador só se lê e se rodam os testes dele.
- **Cópia literal:** em `src/cardapios/nucleo/`, `src/cardapios/servidor/` e `src/cardapios/dados/api.ts`, só mudam
  `import`, caminhos de arquivo e o que está listado como "única mudança" em cada tarefa. Toda outra diferença tem que
  constar no relatório da tarefa com o motivo.
- **Banco: só acrescentar.** Nada de mudar `prec_*`, `prod_*`, `cad_*` ou qualquer tabela existente. A migração tem
  `do $pre$`, `set local lock_timeout = '5s'` e um `ROLLBACK-*`. Ela é aplicada à mão pelo usuário, e o agente não
  aplica nada no banco.
- **Nenhuma rota, item de menu ou tela nova nesta parte.**
- Dono dos dados: `empresa_id` nulo = **Regra 3**, gravado pelo admin. Com um uuid, é aquele buffet. O admin pode ler e
  gravar o de qualquer buffet (o seletor "ver como buffet", decidido com o usuário).
- Código e commits em português. Cada commit termina com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Os testes nunca leem nem gravam dados reais do Supabase. Ler a pasta `dados/` do gerador é permitido só em teste e só
  para leitura.
- Antes de cada commit: `npm run typecheck`, `npx eslint <arquivos tocados>` e o teste focado. A suíte completa roda na
  Task 7.

## Review Focus

- Dois navegadores gravando o mesmo cardápio: o segundo recebe 409 com "Este cardápio foi mudado em outra aba ou janela.
  Recarregue a página para continuar." e não grava por cima (Task 4).
- Um buffet pedindo o cardápio, a configuração ou a foto de outro buffet: nada volta. Isso vale pela RLS e pelo filtro
  do repositório (Tasks 3 e 4).
- Um documento do gerador que não passa no esquema (um JSON antigo ou mexido à mão) não derruba a carga nem a lista.
  Ele vai para `problemas`, como no gerador (Tasks 4 e 6).
- Restaurar da lixeira um cardápio cujo id já está na lista: dá `jaExiste` e a mensagem do gerador, sem duplicar
  (Task 4).
- Foto que não é PNG, JPG ou WEBP, ou com mais de 5 MB: recusada com a mesma mensagem do gerador (Tasks 2 e 4).

---

### Task 1: O núcleo e o catálogo

**Files:**
- Create: `src/cardapios/nucleo/**`, cópia de `src/core/**` do gerador (código e `*.test.ts`).
- Create: `src/cardapios/catalogo/*.json`, cópia de `dados/catalogo/*.json`.
- Create: `src/cardapios/testes/`, cópia dos testes de núcleo de `testes/`:
  - `apoio.ts`, `catalogo-gravado.ts`, `catalogo-mini.ts`, `comandos-apoio.ts`;
  - `comandos-catalogo-real.test.ts`, `dourado-almoco.test.ts`, `dourado-coffee.test.ts`,
    `dourado-linha-a-linha.test.ts`, `guia-no-cardapio.test.ts`, `nucleo-puro.test.ts`, `prototipo-v2.test.ts`.
  - **Não** vêm: `editor-apoio.tsx`, `telas-apoio.tsx` e `preparar-telas.ts` (são de tela).
- Create: `src/cardapios/modelos/comum/paletas.ts`, cópia de `src/templates/comum/paletas.ts` (o servidor usa
  `PALETAS`). Se esse arquivo importar outros de `templates/`, copie só o necessário e liste no relatório.
- Create: `src/cardapios/LEIA-ME.md`: de onde veio cada pasta (gerador, commit `50dcc97`) e a regra "só muda import".

- [ ] **Step 1: Medir a linha de base no gerador.** Em `C:\Users\regra\Downloads\gerador-cardapios`, rode
  `npx vitest run src/core testes/comandos-catalogo-real.test.ts testes/dourado-almoco.test.ts testes/dourado-coffee.test.ts testes/dourado-linha-a-linha.test.ts testes/guia-no-cardapio.test.ts testes/nucleo-puro.test.ts testes/prototipo-v2.test.ts`.
  Anote o número de arquivos e de testes. Esse é o alvo. Não mude nada no gerador.
- [ ] **Step 2: Copiar.**
  - Os `import` de `@/core/…` viram `@/cardapios/nucleo/…`.
  - Os de `../testes/…` e `@/testes/…` viram `@/cardapios/testes/…`.
  - Os caminhos de arquivo que os testes leem (`dados/catalogo`, `path.join(...)`) passam a apontar para
    `src/cardapios/catalogo`.
- [ ] **Step 3: Rodar.** `npx vitest run src/cardapios`. Esperado: o mesmo número de arquivos e de testes do Step 1,
  todos passando. Se algum teste precisar de `// @vitest-environment node` (o Regra+ usa jsdom), acrescente só essa
  linha e liste no relatório.
- [ ] **Step 4: Conferir que a cópia é literal.** Compare cada arquivo copiado com o original, ignorando as linhas de
  `import` e os caminhos trocados. Por exemplo: `git diff --no-index` com `sed` tirando os imports, ou um script de
  scratch, fora do repositório. Esperado: nenhuma outra diferença. Cole o resumo no relatório.
- [ ] **Step 5:** `npm run typecheck` e `npx eslint src/cardapios`. Se o eslint do Regra+ reclamar de código copiado,
  **não reescreva**: acrescente `src/cardapios/nucleo/**`, `src/cardapios/testes/**` e `src/cardapios/servidor/**` ao
  `ignores` do `eslint.config.js`, com um comentário, e liste no relatório.
- [ ] **Step 6: Commit.** `feat(cardapios): núcleo e catálogo do gerador de cardápios (cópia literal, testes iguais)`

---

### Task 2: O servidor do gerador rodando no navegador

**Files:**
- Modify: `package.json`, com a dependência `hono` na mesma faixa do gerador (`^4.13.8`). Rode `npm install hono@^4.13.8`.
- Create: `src/cardapios/servidor/app.ts`, cópia de `server/app.ts`.
- Create: `src/cardapios/servidor/repositorios-arquivo.ts`, cópia de `server/repositorios.ts`, mais `arquivos.ts`
  (o `ArquivoInvalido` e o `lerJson`/`gravarJson`). **Só para os testes**: usa `node:fs`, e nenhum código de tela
  importa este arquivo.
- Create: `src/cardapios/servidor/app.test.ts` e `repositorios-arquivo.test.ts`, cópias de `server/app.test.ts` e
  `server/repositorios.test.ts`.
- Create: `src/cardapios/dados/api.ts`, cópia de `src/lib/api.ts`.

**Única mudança em `app.ts`:** tirar o `app.use('*', …)` que confere `ENDERECOS_LOCAIS`, a origem e `X-Versao-Do-App`,
junto com as constantes que só ele usa. No navegador não existe "outro site" nem "outro computador". Os testes de
`app.test.ts` que cobrem exatamente esse bloco são removidos, e o relatório lista os nomes deles.

**Única mudança em `api.ts`:**
- `pedir()` chama `servidorAtual().request(caminho, opcoes)` em vez de `fetch(caminho, opcoes)`.
- `ligarServidor(app: { request: Hono['request'] }): void` e `servidorAtual()` guardam o app em uso.
- `ErroApi`, as mensagens e o resto ficam iguais. A mensagem de sem conexão ("Sem conexão com o servidor local…") vira
  `'Não foi possível falar com o servidor.'`, com `// TEXTO NOVO`.
- `urlDaImagem(arquivo)` passa a ler de um mapa em memória: `urlsDasImagens.get(arquivo) ?? ''`.
  `prepararImagens(arquivos: string[]): Promise<void>` preenche esse mapa pela função ligada com
  `ligarUrls(resolver: (arquivos: string[]) => Promise<Map<string, string>>)`. Na Task 4 o resolver é o Supabase.

**Interfaces:**
- Produces: `criarApp(dependencias: DependenciasApi)` com a mesma assinatura do gerador; `api` com os mesmos métodos do
  gerador; `ligarServidor`, `ligarUrls`, `prepararImagens` e `urlDaImagem`; e os tipos `CardapioRepo`, `ImagemRepo` e
  os repositórios de config (`obter()`/`gravar()`) de `repositorios-arquivo.ts`.

- [ ] **Step 1: Linha de base:** no gerador, `npx vitest run server`. Anote os números.
- [ ] **Step 2:** Copiar os arquivos e ajustar os imports (`../src/core/…` → `@/cardapios/nucleo/…`;
  `../src/templates/comum/paletas` → `@/cardapios/modelos/comum/paletas`).
- [ ] **Step 3: Escrever o teste novo, que falha**, em `src/cardapios/dados/api.test.ts`:
  - com `ligarServidor(criarApp({ …repositórios em pasta temporária… }))`, `api.criarCardapio({ nome: 'Almoço', convidados: 100 })`
    devolve um cardápio com `nome: 'Almoço'`, e `api.cardapios()` o lista;
  - sem servidor ligado, `api.cardapios()` rejeita com `ErroApi` e status 0;
  - `urlDaImagem('x.png')` devolve `''` antes de `prepararImagens(['x.png'])`, e a url do resolver depois.
- [ ] **Step 4:** Fazer as únicas mudanças descritas acima.
- [ ] **Step 5:** `npx vitest run src/cardapios/servidor src/cardapios/dados`. Esperado: os números do Step 1, menos os
  testes removidos do middleware, mais os novos, todos passando.
- [ ] **Step 6: Commit.** `feat(cardapios): o servidor do gerador rodando no navegador (hono) e a api igual à dele`

---

### Task 3: As tabelas e o bucket

**Files:**
- Create: `supabase/migrations/20261126120000_cardapios_base.sql` e
  `supabase/migrations/ROLLBACK-20261126120000_cardapios_base.sql`
- Test: `src/test/cardapios-migracao.test.ts`, um contrato no estilo de `src/test/itens-migracao.test.ts`

**O que a migração cria:**
- `public.cardapio_documento`:
  - `chave uuid primary key default gen_random_uuid()`, que é a chave na lixeira;
  - `empresa_id uuid null references public.empresa(id) on delete restrict`;
  - `cardapio_id text not null`, o `id` do documento;
  - `doc jsonb not null`;
  - `publicado boolean not null default false`, que só vale para um pronto da Regra 3 (decidido com o usuário: só os
    escolhidos aparecem);
  - `na_lixeira_em timestamptz null`, `criado_em` e `atualizado_em` (com `crm_touch`).
  - Índice único: `(coalesce(empresa_id, '00000000-0000-0000-0000-000000000000'::uuid), cardapio_id) where na_lixeira_em is null`.
  - Check: `doc ->> 'id' = cardapio_id`.
- `public.cardapio_config`:
  - `empresa_id uuid null references public.empresa(id) on delete restrict`;
  - `chave text not null check (chave in ('formatos','itens','pastas','buffet','servicos','adicionais','paletas'))`;
  - `doc jsonb not null` e `atualizado_em`.
  - Índice único: `(coalesce(empresa_id, '00000000-0000-0000-0000-000000000000'::uuid), chave)`.
- `public.cardapio_foto`: `arquivo text primary key check (arquivo ~ '^[\w-]+(\.[\w-]+)*$')` (o mesmo `ARQUIVO` do
  gerador), `empresa_id uuid null references public.empresa(id) on delete restrict` e `criado_em`.
- Bucket `cardapios` **privado** (`public = false`), com 5 MB e `image/png`, `image/jpeg`, `image/webp`. O caminho do
  objeto é o próprio `arquivo`, sem pasta.
- **RLS** (no desenho de `prod_produto` em `20261013150000_produtos_e_precos.sql`):
  - **Leitura:**
    - `empresa_id = private.empresa_produtos()`;
    - ou `private.e_admin()`;
    - e só em `cardapio_documento`: `empresa_id is null and publicado and doc ->> 'uso' = 'base' and calendario.tem_funcionalidade('produtos')`.
  - **Escrita:** `empresa_id = private.empresa_produtos() and private.pode_editar_crm()`, ou `private.e_admin()`.
  - **Storage:** leitura, gravação e remoção em `storage.objects` do bucket `cardapios` quando existe linha em
    `cardapio_foto` com `arquivo = name` que o usuário possa ver pela regra acima. A foto de um pronto publicado da
    Regra 3 é lida por quem tem `produtos`. A inserção de um objeto novo exige a linha em `cardapio_foto` do próprio
    dono, gravada antes.
- `anon` sem acesso. O `do $pre$` confere `private.empresa_produtos()`, `private.pode_editar_crm()`,
  `private.e_admin()`, `public.crm_touch()` e `calendario.tem_funcionalidade(text)`.
- O ROLLBACK derruba as 3 tabelas, as políticas do storage e o bucket (só se estiver vazio; senão, avisa), com
  `APAGA DADO`.

- [ ] **Step 1: Escrever o teste de contrato que falha:**
  - cada `create table` e coluna acima;
  - os dois índices únicos parciais;
  - o check do `ARQUIVO` igual ao regex do gerador;
  - `public = false` no bucket;
  - as 3 regras de leitura (incluindo `publicado` e `'base'`);
  - `revoke` de `anon`;
  - nenhum `alter table public.prec_`, `public.prod_` ou `public.cad_`, nenhum `drop table` na migração.
- [ ] **Step 2:** Rodar e ver falhar.
- [ ] **Step 3:** Escrever a migração e o ROLLBACK, com "Conferência (rodar à mão)" no fim.
- [ ] **Step 4:** Rodar e ver passar.
- [ ] **Step 5: Commit.** `feat(cardapios): tabelas dos documentos, configurações e fotos, com RLS e bucket privado`

---

### Task 4: Os repositórios no Supabase

**Files:**
- Create: `src/cardapios/dados/repositorios-supabase.ts`
- Test: `src/test/cardapios-repositorios.test.ts`, com o cliente Supabase simulado: um falso em memória que guarda as
  linhas e entende os filtros usados. Ele fica no arquivo de teste.

**Interfaces:**
- Consumes: os tipos `CardapioRepo`, `ImagemRepo` e os repositórios de config da Task 2; os esquemas e os valores
  vazios ou iniciais do núcleo (`BIBLIOTECA_VAZIA`, `BIBLIOTECA_DE_ITENS_VAZIA`, `PERFIL_DO_BUFFET_VAZIO`,
  `BIBLIOTECA_DE_SERVICOS_VAZIA`, `BIBLIOTECA_DE_ADICIONAIS_INICIAL`, `BIBLIOTECA_DE_PALETAS_VAZIA`,
  `BIBLIOTECA_DE_PASTAS_VAZIA`); `db` e `supabase` de `@/integrations/supabase/client`.
- Produces:
  ```ts
  export function repositoriosNoSupabase(dono: string | null): Omit<DependenciasApi, 'catalogo' | 'agora' | 'novoId'>;
  export async function resolverUrlsDasFotos(arquivos: string[]): Promise<Map<string, string>>; // URL assinada, 2 h
  ```

**Comportamento, igual ao dos repositórios de arquivo do gerador:**
- `listar()` traz os documentos do dono que estão fora da lixeira. Um documento que não passa em `cardapioSchema` vai
  para `problemas`, com o mesmo texto do gerador, e não para a lista.
- `gravar()` faz upsert por `(dono, cardapio_id)` fora da lixeira.
- `arquivar(id)` marca `na_lixeira_em`.
- `restaurar(chave)` devolve `jaExiste` se o mesmo `cardapio_id` estiver na lista, e `naoExiste` se não houver a chave.
- `apagarDeVez(chave)` apaga a linha.
- **Config:** a linha `(dono, chave)`. Sem linha, devolve o valor vazio ou inicial do núcleo. Assim, um buffet novo
  começa os adicionais em `BIBLIOTECA_DE_ADICIONAIS_INICIAL`, os das planilhas.
- **Imagens:** `salvar(bytes, extensao)` grava primeiro a linha em `cardapio_foto`, com `arquivo = <uuid>.<extensao>` e
  `empresa_id = dono`, e depois o objeto.
- **Filtro do dono:** `dono` nulo usa `.is('empresa_id', null)`, e com valor usa `.eq('empresa_id', dono)`, sempre.
  Isso vale mesmo para o admin, que enxerga tudo pela RLS.

- [ ] **Step 1: Escrever os testes que falham:**
  - `listar` com um documento quebrado: ele aparece em `problemas`, e os bons na lista;
  - `restaurar` com id repetido dá `'jaExiste'`;
  - `buffet` sem linha devolve `PERFIL_DO_BUFFET_VAZIO`;
  - `adicionais` sem linha devolve `BIBLIOTECA_DE_ADICIONAIS_INICIAL`;
  - `repositoriosNoSupabase('emp1')` nunca faz pedido sem `eq('empresa_id','emp1')`, e `repositoriosNoSupabase(null)`
    sempre usa `is('empresa_id', null)`;
  - `criarApp({ catalogo: CATALOGO_MINI, ...repositoriosNoSupabase('emp1') })`: dois `PUT /api/cardapios/:id` com a
    mesma `X-Versao-Base`, e o segundo recebe 409 com a mensagem do gerador;
  - `POST /api/uploads` com um `.gif` recebe 400 "Envie uma imagem PNG, JPG ou WEBP".
- [ ] **Step 2:** Ver falhar.
- [ ] **Step 3:** Implementar. O `as any` fica contido neste arquivo, como em `src/lib/produtos-store.ts`.
- [ ] **Step 4:** Ver passar.
- [ ] **Step 5: Commit.** `feat(cardapios): repositórios do gerador no Supabase (documentos, configurações e fotos)`

---

### Task 5: Ligar o servidor ao escopo do usuário

**Files:**
- Create: `src/cardapios/dados/servidor-do-escopo.tsx`
- Test: `src/test/cardapios-escopo.test.tsx`

**Interfaces:**
- Consumes: `usePrecificacaoEscopo()` de `@/hooks/use-precificacao-escopo` (o admin escolhe um buffet e passa a vê-lo;
  sem escolher, `empresaId` é nulo, ou seja, a Regra 3); `criarApp` (Task 2); `repositoriosNoSupabase` e
  `resolverUrlsDasFotos` (Task 4); `ligarServidor` e `ligarUrls` (Task 2).
- Produces: `export function ServidorDosCardapios({ children }: { children: ReactNode })`. Ele monta, a cada troca de
  dono, `criarApp({ catalogo, ...repositoriosNoSupabase(dono) })`, liga o servidor e as URLs, e limpa o cache do React
  Query que começa com `['cardapios']`. Enquanto o escopo não está `pronto`, mostra o spinner padrão.
  `export async function carregarCatalogoDoCodigo(): Promise<Catalogo>` importa os JSON de `src/cardapios/catalogo/`
  (import dinâmico, para não pesar no app) e valida com `validarCatalogo`, como o `carregarCatalogo` do gerador.

- [ ] **Step 1: Escrever os testes que falham:**
  - buffet `emp1`: depois de montar, `api.cardapios()` pede com `eq('empresa_id','emp1')`;
  - admin sem buffet escolhido: usa `is('empresa_id', null)`;
  - admin que escolhe `emp2`: o servidor é trocado, e o próximo `api.cardapios()` usa `emp2`;
  - `carregarCatalogoDoCodigo()` devolve um catálogo que passa em `validarCatalogo`.
- [ ] **Step 2:** Ver falhar. **Step 3:** Implementar. **Step 4:** Ver passar.
- [ ] **Step 5: Commit.** `feat(cardapios): servidor dos cardápios ligado ao escopo (buffet, Regra 3 ou admin vendo como buffet)`

---

### Task 6: O carregador dos dados do gerador (sem gravar no banco)

**Files:**
- Create: `scripts/gerar-carga-cardapios.mjs`. Ele lê uma pasta `dados/` do gerador e escreve, numa pasta de saída
  passada como argumento:
  - `carga.sql`, com os `insert`s em `cardapio_documento`, `cardapio_config` e `cardapio_foto`, todos com
    `empresa_id` nulo (decidido com o usuário: "como da Regra 3");
  - `fotos/`, com uma cópia de `dados/uploads/*`, para o usuário enviar ao bucket.
- Test: `src/test/cardapios-carga.test.ts` e o fixture `src/test/fixtures/gerador-dados/`: uma mini pasta `dados/`
  com 2 cardápios (um pronto e uma proposta), 1 cardápio em `.arquivados/`, `buffet.json`, `pastas.json` e 1 foto PNG
  pequena.

**Regras:**
- Cada `dados/cardapios/*.json` vira uma linha com `cardapio_id = doc.id`.
- Cada `.arquivados/<chave>.json` vira uma linha com `na_lixeira_em` igual à data do arquivo (ou `now()` se não houver)
  e `chave` gerada.
- `formatos`, `itens`, `pastas`, `buffet`, `servicos`, `adicionais` e `paletas`.json viram linhas de `cardapio_config`.
- `adicionais.antes-das-ilhas-*.json` e os `*.log` **não** entram.
- Cada `uploads/*` vira uma linha em `cardapio_foto` e uma cópia em `fotos/`.
- O JSON vai entre `$cardapio$…$cardapio$`, com o conteúdo idêntico ao do arquivo.
- Reexecutável: `on conflict do nothing` nos índices únicos.
- `publicado` sempre `false`. O admin escolhe depois quais prontos mostrar.
- O cabeçalho do `carga.sql` traz o aviso "rodar só no dia da troca (parte 4), depois de parar de usar o gerador" e a
  conferência (contagens por tabela).

- [ ] **Step 1: Escrever os testes que falham:**
  - no fixture, o `carga.sql` tem 3 linhas de `cardapio_documento` (1 na lixeira), 2 de `cardapio_config` e 1 de
    `cardapio_foto`, e a foto foi copiada;
  - todo `doc` gerado passa no esquema do núcleo correspondente (`cardapioSchema`, `perfilDoBuffetSchema`…), lido de
    volta do SQL;
  - rodar duas vezes dá saída idêntica, byte a byte;
  - um `*.log` e o `adicionais.antes-das-ilhas-*.json` não aparecem;
  - **se** existir `C:\Users\regra\Downloads\gerador-cardapios\dados`: gerar numa pasta temporária, só lendo, e conferir
    que todos os documentos passam nos esquemas (4 cardápios, 3 na lixeira, as 7 configurações e 5 fotos). O teste é
    pulado (`it.skipIf`) quando a pasta não existe.
- [ ] **Step 2:** Ver falhar. **Step 3:** Implementar. **Step 4:** Ver passar.
- [ ] **Step 5: Commit.** `feat(cardapios): carregador dos dados do gerador (gera o SQL e as fotos; nada é gravado)`

---

### Task 7: Conferir

- [ ] **Step 1:** `npm run typecheck`. `npm run lint` não pode ganhar erro novo em arquivo desta parte.
- [ ] **Step 2:** `npm test` completo, em segundo plano.
  - Os instáveis conhecidos são: `conversas-rodada2`, `evento-ordem-tela`, `operacoes-eventos-ordem`,
    `disponibilidade-editor`, `agenda-hoje`, `cliente-telefone-tela`, `compromisso-form`, `importar-clientes`,
    `modelos-ordem-telas` e `encomendas-menu`.
  - Se falharem, rode sozinhos e relate.
- [ ] **Step 3:** `npm run build` e conferir que `src/cardapios/servidor/repositorios-arquivo.ts` (com `node:fs`) **não**
  entrou no pacote. Por exemplo, procure `node:fs` em `dist/assets/*.js`: esperado, nenhum resultado vindo de
  `cardapios`.
- [ ] **Step 4: Entregar ao usuário, sem push:**
  - os números dos testes (gerador × Regra+);
  - a migração `20261126120000_cardapios_base.sql`, para ele aplicar à mão;
  - o aviso de que o `carga.sql` só roda no dia da troca.

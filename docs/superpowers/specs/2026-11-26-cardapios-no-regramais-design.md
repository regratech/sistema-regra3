# Cardápios (o gerador) dentro do Regra Mais — desenho

Data: 26/11/2026. Faz parte do grande reajuste do Regra Mais (Regra+). O que o usuário decidiu aparece como **decidido
com o usuário**. O resto é proposta nossa, marcada como **nossa escolha**.

## 1. O que é e por quê

Hoje existem duas coisas para montar cardápio e proposta:

- **O gerador de cardápios** (`C:\Users\regra\Downloads\gerador-cardapios`, GitHub `regratech/gerador-cardapios`, último
  commit `50dcc97` de 27/10/2026). É um app à parte, com servidor próprio (Hono), que guarda tudo em arquivos JSON
  (`dados/`). Tem cerca de 22,5 mil linhas de código e 71 arquivos de teste. O desenho dele (`docs/superpowers/specs/
  2026-09-16-gerador-cardapios-design.md`) já dizia que ele seria integrado ao Regra+ depois.
- **A Precificação do Regra+** (`/produtos/precificacao`, tabelas `prec_*`, `src/proposta/`, `src/components/proposta/`),
  que trouxe em outubro uma parte do gerador (modelos 01, 02, 03 e Carta, adicionais, proposta para o cliente,
  cardápios prontos).

**Decidido com o usuário:**
- O **gerador entra no Regra+ oficial e substitui a Precificação.** O que veio para a Precificação em outubro "está
  errado e vai deixar de existir". A versão antiga fica guardada na cópia `regramais-original`.
- O **fluxo é exatamente igual ao de hoje no gerador.**
- **Caminho A:** vêm **os valores que estão no gerador** (o catálogo das planilhas, o Guia Mil Ideias e as regras de
  custo), do jeito que estão. Se o cálculo passa a ser por item, a partir das fichas técnicas do cadastro novo, é uma
  decisão para depois.
- **Os dados já gravados no gerador vêm junto, como da Regra 3.**
- Depois deste passo, entram os modelos que ficaram de fora (04 a 07; as imagens de referência estão em
  `C:\Users\regra\Downloads\img cardapios`). Isso é um desenho à parte.

## 2. Metas, não-metas, anti-metas

**Metas**
- O gerador inteiro dentro do Regra+, com o mesmo fluxo:
  - **Meus cardápios**: cardápios prontos e propostas por cliente, pastas, lixeira e duplicar.
  - **Os 6 passos do cardápio**: Modelo → Serviços → Formato → Itens → Planilha → Finalizar.
  - **A proposta para o cliente**: a cópia de um cardápio pronto, com os dados do cliente, e o resumo para o cliente
    em PDF.
  - **A impressão em PDF**.
  - **Os adicionais**, com a planilha editável.
  - **Os formatos próprios, os serviços próprios, as paletas e as fotos enviadas**.
  - **O banco de itens do gerador**, com a ficha por item, e o "Meu buffet" do gerador (textos padrão, logos, contato).
  - **Os modelos 01, 02, 03, Carta e Bar.**
- Os mesmos números do gerador: o mesmo cardápio dá a mesma planilha e o mesmo preço nos dois.
- Cada buffet com os seus cardápios e propostas. A Regra 3 com os dela.
- A Precificação sai do menu, e "Cardápios" entra no lugar dela.

**Não-metas (ficam para depois)**
- Os modelos 04, 05, 06 e 07.
- O passo Itens ler das fichas técnicas do cadastro novo (cálculo por item).
- Ligar a proposta ao lead ou ao cliente do CRM (no gerador, os dados do cliente são digitados).
- Editar o catálogo da Regra 3 pela tela. No gerador ele vem das planilhas por um script de importação
  (`npm run importar`), e continua assim.
- Mexer no gerador original: ele fica como está, só para leitura.

**Anti-metas (seria fracasso mesmo funcionando)**
- Um cardápio dar um número diferente do gerador, com os mesmos dados.
- O fluxo mudar: um passo a mais ou a menos, um campo que some, uma regra de escolha diferente.
- Um buffet ver os cardápios, as propostas ou as fotos de outro.
- Perder qualquer cardápio, proposta, adicional, foto ou texto que está hoje no gerador.
- Quebrar outra tela do Regra+ (Comercial, Encomendas, Financeiro, o cadastro novo).
- Apagar ou mudar `prec_*`, `prod_*` ou qualquer tabela existente.

## 3. Restrições

- As do reajuste: as convenções do `CLAUDE.md` e de `docs/GRUPOS-DE-ACESSO.md`, e banco **só acrescentando**.
  - Migrações no padrão do repositório (`do $pre$`, `lock_timeout`, `ROLLBACK-*`), aplicadas à mão pelo usuário.
  - Publicação no `master` só com o ok do usuário.
  - Prévia visual antes de cada tela nova.
  - Testes sem dados reais.
- O visual segue o padrão do Regra+ (tokens de `src/index.css`, claro, menu lateral de hoje), como foi feito com as
  Encomendas. **O fluxo, os campos e os textos são os do gerador.** Texto que não existe no gerador leva
  `// TEXTO NOVO`.
- O código do gerador é a **fonte do comportamento**: ele é lido e copiado, nunca alterado.

## 4. Caminhos considerados

1. **A — Trazer o gerador como ele é, com o banco de itens dele.** O passo Itens continua lendo do catálogo do gerador.
   Depois, se for decidido, troca para as fichas técnicas.
2. **B — Fichas técnicas primeiro, cardápio depois.** Os pratos viram fichas da biblioteca, e o gerador entra lendo
   delas.
3. **C — Os dois juntos.** O banco de itens do gerador nasce como as fichas técnicas.

**Decidido com o usuário: A.** "Traga os valores que estão no gerador de cardápio e depois resolvemos se vai partir do
cálculo por item."

## 5. O desenho

### 5.1 Onde mora o código (nossa escolha)

É o mesmo desenho das Encomendas (`src/encomendas/`):

- `src/cardapios/nucleo/`: **cópia literal** de `src/core/` do gerador. São as regras puras: cálculo, comandos, fluxo,
  proposta, textos, validação, formatos, catálogo e adicionais. Só mudam os `import`. Os testes do `core` vêm junto e
  têm que passar iguais.
- `src/cardapios/modelos/`: os modelos de proposta do gerador (`src/templates/`: comum, 01, 02, 03, carta e bar),
  copiados.
- `src/cardapios/dados/`: no lugar do servidor do gerador (`server/app.ts`) e do cliente dele. As mesmas operações
  (listar, criar, copiar, abrir, salvar e apagar cardápio; lixeira; formatos; itens; pastas; buffet; serviços;
  adicionais; paletas; fotos) passam a gravar no Supabase do Regra+.
- `src/cardapios/telas/`: as telas do gerador (`src/features/*`), refeitas com os componentes e as cores do Regra+, com o
  mesmo comportamento.
- O catálogo da Regra 3 (`dados/catalogo/*.json`, gerado pelo importador das planilhas e do Guia) vem **como arquivo de
  dados dentro do código**, como no gerador. Quem muda é o importador, não a tela.

### 5.2 Onde os dados ficam (nossa escolha)

O gerador guarda **documentos**: cada cardápio é um JSON inteiro, e formatos, itens, pastas, buffet, serviços,
adicionais e paletas são um documento cada. Para não mudar regra nenhuma, o Regra+ guarda do mesmo jeito: **um
documento JSON por registro**, validado pelos mesmos esquemas (zod) do gerador.

- `cardapio_documento`: `id`, `empresa_id` (nulo = da Regra 3), `doc` (jsonb, o cardápio do gerador), datas e "na
  lixeira".
- `cardapio_config`: `empresa_id` (nulo = Regra 3) + `chave` (`formatos` | `itens` | `pastas` | `buffet` | `servicos` |
  `adicionais` | `paletas`) + `doc` (jsonb).
- As fotos e logos vão para um **bucket do Storage** por buffet. O mesmo arquivo continua sendo achado pelo nome que o
  documento guarda.
- RLS no desenho do cadastro novo:
  - o buffet lê e grava só o que é dele;
  - o admin cuida do que é da Regra 3;
  - a chave de acesso é a de Produtos (`produtos`), que hoje abre a Precificação.

### 5.3 O que é da Regra 3 e o que é do buffet

- **Da Regra 3, igual para todos:** o catálogo das planilhas, o Guia Mil Ideias, as regras de custo, os modelos e os
  serviços e formatos de base que o gerador já traz.
- **De cada buffet:** cardápios, propostas, itens próprios, formatos e serviços próprios, pastas, paletas, adicionais,
  fotos e o "Meu buffet".
- **Os dados de hoje do gerador** (decidido com o usuário: entram como da Regra 3) vão com `empresa_id` nulo. São 4
  cardápios ("Bar (teste)", "Modelo 01", "Modelo 01 — novo cliente", "Cardápio Modelo - 02 — Cliente teste"), os
  adicionais, o `buffet.json` (nome "Regra 3", Instagram, telefone, 2 logos), os itens da equipe, as pastas, as
  paletas, os formatos, os serviços e as 5 fotos.
- **Nossa escolha:**
  - Os itens próprios, os formatos próprios ("Bar de teste"), os serviços próprios ("Bar", "Mesa de Frios"), as paletas e
    os adicionais da Regra 3 são **dela**, como os de qualquer buffet. O buffet não vê.
  - O buffet novo começa os adicionais **pelos padrões das planilhas**, como faz o gerador, e não pela lista editada da
    Regra 3.
- **Os 3 cardápios que estão na lixeira do gerador vêm junto**, na lixeira (nossa escolha: nada se perde).
- **O que o buffet vê da Regra 3:**
  - **Decidido com o usuário (26/11):** só aparecem os **cardápios prontos da Regra 3 que o admin escolher**. Cada pronto
    da Regra 3 ganha um botão "Mostrar para os buffets", com um campo `publicado` no documento ou na tabela (o nome é do
    construtor). Os de teste, como "Bar (teste)", ficam só com o admin. Nenhum começa publicado.
  - Nossa escolha: o buffet vê os publicados numa seção "Da Regra 3" de Meus cardápios. Ali ele só olha, faz uma
    proposta ou faz uma cópia para os seus. Editar, só a cópia.
  - Nossa escolha: as **propostas da Regra 3** (cópias com dados de cliente) ficam só com o admin.
- **O seletor do admin (decidido com o usuário, 26/11):** o admin continua podendo **ver e mexer em Cardápios como um
  buffet**, como pediu na Precificação em 14/10 (`src/hooks/use-precificacao-escopo.tsx`, `BuffetPicker`).
  - O seletor vem para Cardápios.
  - Com um buffet escolhido, o admin vê e grava os cardápios, as configurações e as fotos daquele buffet. A RLS deixa
    o admin fazer isso, como em `prod_*`.
  - Sem buffet escolhido, o admin está na Regra 3 e vê só o que é dela.

### 5.4 Menu e endereços (nossa escolha)

- No grupo "Itens e preços", **Precificação sai e entra "Cardápios"**.
- Endereços: `/cardapios` (Meus cardápios), `/cardapios/:id` (os 6 passos), `/cardapios/propostas/:id` (a proposta do
  cliente), `/cardapios/:id/imprimir` e `/cardapios/propostas/:id/resumo` (fora da moldura, para o PDF),
  `/cardapios/banco-de-itens` e `/cardapios/meu-buffet`.
- Os endereços antigos `/produtos/precificacao…` levam para `/cardapios`.
- As tabelas `prec_*` ficam paradas, sem apagar. Hoje existe 1 orçamento de buffet e os cardápios prontos de outubro,
  que não são trazidos (decidido com o usuário: aquela parte "vai deixar de existir").
- O quadro "Orçamentos" da página da operação (`src/components/operacoes/OrcamentosDaOperacao.tsx`) cria e abre
  orçamentos da Precificação. Na troca, ele passa a ter só um atalho "Abrir Cardápios" (nossa escolha). Não cria mais
  orçamento, porque ligar a proposta ao CRM ficou para depois. Os orçamentos antigos não aparecem mais ali.
- O "Banco de itens" e o "Meu buffet" do gerador ficam **dentro de Cardápios** (abas ou atalhos da tela Meus
  cardápios), e não no menu. Assim não se confundem com o cadastro novo (Alimentos, Bebidas…) enquanto as duas bases
  existirem.

### 5.5 Ordem de entrega (nossa escolha)

Cada parte é publicada com o ok do usuário, depois da prévia:

1. O núcleo copiado com os testes dele passando, as tabelas e o bucket, e a camada de dados. Tudo fora do menu. O
   carregador dos dados do gerador é escrito aqui e testado com uma cópia dos arquivos, sem gravar no banco de verdade.
2. Meus cardápios e os 6 passos (até a Planilha), com o banco de itens e o "Meu buffet".
3. Finalizar: os modelos 01, 02, 03, Carta e Bar, as paletas, as fotos e a impressão em PDF. Também a proposta para o
   cliente, o resumo em PDF e os adicionais.
4. A troca:
   - "Cardápios" entra no menu, a Precificação sai e os endereços antigos são desviados.
   - **Os dados do gerador são carregados só aqui, no dia da troca** (nossa escolha). O gerador continua em uso até
     lá: ele foi mexido em 19/11 e o servidor dele estava ligado em 26/11. No dia, o gerador para de ser usado, os
     arquivos de `dados/` são lidos uma vez, e os ids continuam os mesmos.
   - Antes de publicar, uma conferência lado a lado com o gerador, com os mesmos cardápios e os mesmos números.

## 6. Deixado ao construtor

- Nomes exatos de tabelas, colunas, bucket e componentes.
- Como adaptar as chamadas do cliente do gerador para o Supabase (as mesmas assinaturas, se der).
- Como o importador do catálogo é trazido (copiado para `scripts/` ou só o resultado em JSON).
- Como guardar e servir as fotos (URL assinada ou pública por buffet).
- A forma exata das telas no celular.

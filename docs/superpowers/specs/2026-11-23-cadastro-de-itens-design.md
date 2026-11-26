# Cadastro de itens como biblioteca — desenho

Data: 23/11/2026. É o primeiro bloco do grande reajuste do Regra Mais (Regra+). O que foi combinado com o usuário
aparece como **decidido com o usuário**. O resto é proposta nossa, marcada como **nossa escolha**.

Prévia visual aprovada: `.superpowers/brainstorm/407-1795439837/content/biblioteca-v2.html`. Vale como referência de
layout, cores e textos-guia. Os números e nomes que aparecem nela são exemplos.

## 1. O que é e por quê

O Regra+ vai ser refeito aos poucos, por blocos, **direto na principal** (`master`, publicada pela Vercel). A versão
anterior ficou guardada no branch e na tag `regramais-original` / `regramais-original-2026-11-23`, e roda em
`C:\dev\regramais-original` (porta 8090). **Ela usa o mesmo banco** que a versão no ar.

Este bloco troca o cadastro de **Produtos** e **Receitas** (`/produtos/lista`, `/produtos/receitas`, tabelas `prod_*`)
por um cadastro novo, montado como uma **biblioteca de itens**:

- organizado como "Nossos modelos" do Meu Buffet (`meubuffet.regra3.com.br`): uma porta de entrada com cartões por tipo,
  e cada item pode ser copiado da biblioteca;
- bonito e completo como os Insumos e Receitas do Festa Salva (Encomendas). Os campos e as contas vêm de lá: a cópia
  literal do domínio está em `src/encomendas/dominio/` (`insumos.ts`, `fichas.ts`, `produtos.ts`, `estoque.ts`) e a
  fonte original em `C:\Users\regra\Downloads\encomendas\sistema\src\adm\` (`insumos.tsx`, `receitas.tsx`,
  `receita.tsx`, `preparos.tsx`, `nossos-modelos.tsx`);
- com os **Fornecedores** que o Regra+ já tem (`/cadastros/fornecedores`, tabela `dim_fornecedor`).

O cadastro novo passa a alimentar a **Precificação**. Hoje ela usa as Receitas.

Fatos levantados no banco do Regra+ (`gfda…`) em 23/11/2026:
- **Nenhum buffet** tem produto, preço ou receita próprios. Tudo é a base da Regra 3 (`empresa_id` nulo): 256 produtos,
  256 preços (176 `estimativa` e 80 `importacao`, todos de SP e sem cidade), 342 receitas e 1.757 linhas de ficha.
- Existe 1 orçamento de buffet. Os orçamentos (`prec_orcamento_item`) guardam uma **cópia** do prato e um `receita_id`
  que vira nulo se a receita for apagada.
- `dim_insumo` e `fornecedor_insumo` existem e estão **vazias**.
- As categorias de produto da base são todas de comida e bebida (Secos, Hortifrúti, Padaria e confeitaria, Laticínios,
  Massas, Congelados, Bebidas sem álcool, Bebidas com álcool, Embutidos, Bovinos, Peixes e frutos do mar, Aves,
  Outros, Especiais).

## 2. Metas, não-metas, anti-metas

**Metas**
- Seis tipos de cadastro, cada um com a sua lista: **Alimentos, Bebidas, Suprimentos, Acervo de materiais, Preparos e
  Fichas técnicas**.
- Cada buffet tem o **próprio cadastro** e copia da **Biblioteca da Regra 3** o que quiser.
- Quando a Regra 3 atualiza um item que o buffet copiou, o buffet **é avisado e escolhe** se traz a mudança ou mantém o
  dele.
- Insumos ligados aos fornecedores do Regra+, com preço e fornecedor preferido.
- A Precificação passa a ler as fichas novas: custo por convidado.
- A base da Regra 3 de hoje vai inteira para a biblioteca nova.

**Não-metas (ficam para outros blocos)**
- Estoque: saldo, contagem, alerta de mínimo, "Não uso", movimentações e validade de preparos. A **quantidade** do Acervo
  e o estoque mostrado nos Suprimentos do Meu Buffet ficam só como campo informativo, sem movimentação.
- Lista de compras e produção.
- Importar planilha.
- Juntar com os insumos e receitas das Encomendas/Festa Salva. **Decidido com o usuário:** o Festa Salva não é mexido.
  Copiamos de lá o jeito e o código, nunca tiramos dados de lá.
- Profissionais e Transportes (o que falta do Meu Buffet). Ficam para os blocos de equipe e logística.
- O custo do Acervo entrar na ficha ou na Precificação.
- O preço do buffet voltar para a Regra 3 como pesquisa regional.
- Modo escuro. O app hoje é só claro (`color-scheme: light`), mas as telas novas usam só os tokens de `src/index.css`,
  para um modo escuro futuro funcionar sem retrabalho.

**Anti-metas (seria fracasso mesmo funcionando)**
- Qualquer orçamento, cardápio pronto ou proposta já existente mudar de valor, perder prato ou perder selo.
- A cópia original (`regramais-original`) parar de abrir por causa de uma mudança no banco.
- Qualquer mudança no Festa Salva/Encomendas: telas, banco ou servidor.
- O buffet ver ou editar o cadastro de outro buffet, ou editar a biblioteca da Regra 3.
- Tela escura ou pesada. **Decidido com o usuário:** simples, intuitiva, elegante, nas cores do Regra+, mais clara do
  que escura.

## 3. Restrições

- Convenções do `CLAUDE.md` do Regra+: InfoDica, FiltroDropdown no lugar de select, título só no cabeçalho (`TopBar`,
  via `src/lib/page-title.ts`), página `max-w-7xl px-4 md:px-8` sem `mx-auto`, sem `<h1>` no corpo. Telas novas seguem
  `docs/GRUPOS-DE-ACESSO.md`.
- **Banco: só acrescentar durante o reajuste.** A cópia original usa as mesmas tabelas. Nada de apagar, renomear ou
  mudar o tipo de `prod_*`, `prec_*`, `dim_*` ou `fornecedor_insumo`. As tabelas antigas ficam paradas, sem receber
  escrita depois da troca. Apagá-las é um passo futuro, com aviso.
- Migrações no padrão do repositório (bloco `do $pre$`, `lock_timeout`, arquivo `ROLLBACK-*`), **aplicadas à mão pelo
  usuário**. Publicação a cada push no `master` e **só com o ok dele**.
- Prévia visual (foto da tela) antes de publicar cada tela nova. Textos novos de tela vão para a aprovação dele.
- Testes nunca leem nem gravam dados reais. Chaves nunca no chat.
- Tem trabalho não salvo no ramo `encomendas-parte-3` em `C:\dev\sistema-regra3`. O bloco começa num ramo/worktree
  próprio a partir de `origin/master` e não mexe nesse trabalho.

## 4. Caminhos considerados

1. **Cadastro novo no Regra+ agora; Encomendas entram depois (em janeiro ou num bloco próprio).** Um cadastro com a
   estrutura do Festa Salva, que substitui Produtos/Receitas e alimenta a Precificação.
2. **Cadastro novo já usado pelas Encomendas.** Um só desde o começo, mas obriga a mexer nos dados e no servidor das
   Encomendas em plena época de Natal.
3. **Usar o cadastro do Festa Salva como está, com o Regra+ lendo de lá.** Rápido, mas deixa dois bancos para sempre e
   põe a Precificação dependendo do servidor das Encomendas.

**Decidido com o usuário: caminho 1.** O cadastro fica no Regra+, e o Festa Salva continua como está.

Sobre como a base chega ao buffet, também foram consideradas duas formas:
- **cópia por buffet**, como no Festa Salva e no Meu Buffet;
- **base única só de leitura**, como é hoje no Regra+.

**Decidido com o usuário: cópia por buffet**, com aviso de atualização e escolha do buffet. A alternativa seria uma
cópia solta, sem ligação com a biblioteca.

## 5. O desenho

### 5.1 Os tipos e os campos

**Alimentos, Bebidas e Suprimentos são o mesmo cadastro por dentro** (nossa escolha): um "item comprado" com um `tipo`
(`alimento` | `bebida` | `suprimento`). Assim, a ficha técnica usa alimentos e bebidas do mesmo jeito. Cada tipo tem a
sua lista e a sua entrada no menu.

Campos do item comprado, a partir do `Insumo` do Festa Salva:
- código (opcional, pode repetir), nome, categoria, subcategoria;
- unidade: `g`, `kg`, `ml`, `L`, `und`, com as conversões de `UNIDADES`/aliases do Festa Salva;
- fator de correção (FC). **Ausente é "sem FC"**, e as contas que precisam dele ficam sem resultado: nunca se presume 1.
  Os Suprimentos não têm FC;
- tipo de embalagem (informativo), preço por embalagem e quantidade na embalagem, que dão o preço por unidade;
- "sem preço";
- **preço de base** com origem (fonte e data): é o preço que veio da biblioteca. Ele some assim que o buffet digita ou
  confirma o preço dele. Na lista, o preço de base aparece marcado como o "est." de hoje;
- marca e código de barras, que vêm do `prod_produto` atual (nossa escolha: não perder o que a base já tem);
- observações e ativo.

Categorias (nossa escolha):
- **Alimentos e Bebidas:** as categorias atuais da base. Alimentos são todas menos as de bebida; Bebidas são "Bebidas sem
  álcool" e "Bebidas com álcool".
- **Suprimentos:** Descartáveis, Escritório, Higiene, Limpeza, iguais às do Meu Buffet.
- O buffet pode criar categorias próprias, como no Festa Salva (`categorias.ts`).

**Acervo de materiais** é um cadastro próprio, com os campos do Meu Buffet:
- foto, nome, subcategoria. As subcategorias são: Bandejas e Salvinhas; Buffet e Ilha – Itens Quentes; Buffet e Ilha –
  Itens Frios; Copos e Taças; Equipamentos; Material Bebidas; Miniaturas e Finger Food; Pratos e xícaras; Talheres;
  Tecidos e Sousplat; Utensílios de Cozinha;
- preço de compra, fator de locação (%, padrão 15) e **preço para locação** (calculado: preço de compra × fator);
- cor, material, medidas, diâmetro, volume (L), quantidade que o buffet tem e observações.

**Fichas técnicas e Preparos** usam o mesmo cadastro de ficha com um `tipo` (`prato` | `preparo`) (nossa escolha). Um
preparo é uma ficha que pode entrar como componente de outras fichas. Campos, a partir da `Receita` nova do Festa Salva
e do `prod_receita` do Regra+:
- nome, categoria, descrição;
- componentes: item comprado ou preparo, com quantidade e unidade;
- rendimento (quantidade e unidade);
- **porção por convidado**: o Festa Salva não tem, mas a Precificação precisa;
- passo a passo (lista ordenada), observações;
- **ficha estimada/conferida** (já existe no Regra+), ativo.

O custo vem das contas do Festa Salva (`calcularFicha` em `fichas.ts`): custo de cada componente, total, custo por
unidade de rendimento, erros e itens sem preço ou sem FC. Um preparo usado num prato leva o custo dele junto, e um ciclo
(A usa B, que usa A) é erro, não trava a tela. O custo por convidado é o custo por unidade de rendimento × porção.

### 5.2 Biblioteca da Regra 3, cópia e atualizações

- **A biblioteca** são os registros com `empresa_id` nulo, como na base de hoje. Só o admin do Regra+ edita, usando as
  **mesmas telas** no escopo do admin (o padrão `ComEscopoDoAdmin`/`use-precificacao-escopo` que já existe). O buffet
  só lê a biblioteca.
- **Copiar:** o buffet copia da biblioteca um item, vários de uma vez ou uma ficha inteira. Copiar uma ficha traz junto
  os itens e preparos que ela usa. Se o buffet já tem a cópia de um deles (pela origem), reaproveita a dele e não
  duplica. A cópia guarda de onde veio (`origem`) e qual **versão** da biblioteca copiou.
- **Versão:** cada mudança do admin num registro da biblioteca sobe a versão dele.
- **Aviso:** um item ou ficha copiado fica "atualizado na Regra 3" quando a versão da biblioteca é maior que a versão
  que o buffet tem. O aviso aparece:
  - na porta de entrada ("A Regra 3 atualizou N itens que você copiou");
  - como filtro e etiqueta na lista;
  - no painel do item, com o **antes → depois** dos campos que mudaram (comparando os valores do buffet com os atuais da
    biblioteca).
- **Trazer a mudança** copia os campos que mudaram e atualiza a versão. **Manter o meu** só atualiza a versão, e o aviso
  some até a próxima mudança.
- Campos que a atualização pode trazer (nossa escolha): todos os campos copiados, **menos** preço digitado pelo buffet,
  fornecedores ligados e observações. Um preço de base novo só substitui outro preço de base. Na ficha, a atualização
  traz os componentes e o passo a passo como um bloco.
- Na biblioteca, cada item mostra se o buffet já tem cópia ("Já está no seu cadastro").

### 5.3 Fornecedores

- Ligação nova entre item comprado e fornecedor (`dim_fornecedor`): preço, unidade, **preferencial** (um só por item) e
  data da atualização. É a mesma ideia de `fornecedor_insumo`, que fica parada.
- A lista de itens mostra o fornecedor preferido. O painel do item mostra todos os fornecedores e tem "+ Ligar
  fornecedor".
- A tela de Fornecedores continua em Cadastros, sem mudança de campos.

### 5.4 Precificação e o que hoje depende das Receitas

Hoje usam receitas:
- `prec_orcamento_item.receita_id`, com cópia do prato;
- `prec_cardapio_pronto.itens` (jsonb com receita, nome, categoria, medida, porção, FC);
- `src/proposta/montar.ts` e `VisualDaProposta.tsx`, que guardam **selos por `receita_id`**;
- `CardapiosProntosDialog`, `EscolherPratos`, `Blocos`, `OrcamentoPage` e `src/lib/precificacao*.ts`, que leem via
  `use-produtos`/`produtos-store`.

Decisões:
- A Precificação passa a escolher pratos entre as **fichas do tipo prato** do buffet **e as da biblioteca da Regra 3**,
  como hoje, quando o buffet usa a base direto (nossa escolha). Sem isso, a Precificação ficaria vazia para todo buffet
  que ainda não copiou nada. Quando o buffet tem a cópia de uma ficha da biblioteca, aparece só a cópia dele. As fichas
  da biblioteca vêm marcadas "da Regra 3" e usam os preços da biblioteca. Copiar não é obrigatório para precificar. A cópia gravada no orçamento
  continua a mesma: nome, categoria, medida, porção, FC e custo por unidade.
- A **medida** que a Precificação espera (`g`, `ml`, `un`) sai da unidade do rendimento da ficha: kg→g, L→ml, und→un. O
  FC no nível do prato fica 1 para as fichas novas, porque o FC já entra nos componentes. As receitas antigas copiadas
  mantêm o FC delas.
- **Os ids não podem quebrar o que existe.** As fichas da biblioteca migradas de `prod_receita` mantêm **o mesmo id**
  (nossa escolha). Assim, os `receita_id` de orçamentos, cardápios prontos e selos continuam apontando para o prato
  certo. Para o vínculo do orçamento novo, a regra é **acrescentar** uma coluna que aponta para a ficha nova, sem mudar a
  FK antiga.
- Cardápios prontos e orçamentos que apontam para uma receita da base continuam abrindo. Ao recalcular "pelo preço de
  hoje", o buffet que tem a cópia daquela ficha usa a cópia dele; quem não tem usa a da biblioteca.

### 5.5 Migração da base de hoje

- `prod_produto` + `prod_preco` viram itens comprados da biblioteca:
  - o tipo sai da categoria (bebida ou alimento);
  - a unidade sai de `medida` + `embalagem`;
  - o FC vem de `fator_correcao`;
  - o preço vira **preço de base** com origem (`estimativa` ou `importacao` e a data do `prod_preco`);
  - marca e código de barras vêm junto;
  - a `porcao` do produto (quando existe) não fica no item: ela pertence à ficha.
- `prod_receita` + `prod_receita_item` viram fichas da biblioteca do tipo prato, **com o mesmo id**:
  - componentes = os produtos da ficha (já migrados);
  - rendimento a partir de `embalagem`/`medida`;
  - porção = `porcao`;
  - FC da receita guardado;
  - `ficha_estimada` mantido;
  - `custo_medio`, quando existe e a ficha não tem componentes, vira o custo informado da ficha.
- A migração roda de novo sem duplicar nada (pela origem). Uma nova rodada **só acrescenta o que falta**, nunca
  sobrescreve um registro que já está na biblioteca nova (nossa escolha).
- **Uma casa só para editar a base** (nossa escolha): a partir do passo 1, a Regra 3 edita a base só nas telas novas. No
  passo 3, a migração roda de novo para pegar o que entrou pelas telas antigas nesse meio-tempo. Depois do passo 3, as
  tabelas `prod_produto`, `prod_preco`, `prod_receita` e `prod_receita_item` passam a **recusar escrita no banco**
  (trigger ou política, com arquivo de ROLLBACK). Isso também vale para a cópia `regramais-original`: ela continua
  abrindo e mostrando tudo, mas sem salvar mudanças nessas telas. As tabelas não mudam de forma, nada é apagado.
- **FC:** o `fator_correcao` guardado (sempre preenchido, padrão 1) entra como FC real. "Sem FC" só existe para itens
  novos sem o valor. A conta copiada do Festa Salva é ajustada para isso, e o aviso "sem FC" nunca aparece por engano.
- **Conferência dos custos** (nossa escolha): os orçamentos guardam o custo deles e não mudam. Os cardápios prontos
  recalculam "pelo preço de hoje", então o custo pode mudar na troca, porque a regra de preço passa a ser o preço de base
  da biblioteca, não a média de `prod_preco` dos últimos 180 dias. Isso não trava a troca. No passo 3, sai um relatório
  com o custo por porção de cada uma das 342 receitas, antes e depois, com as diferenças acima de 1% em destaque, para o
  usuário conferir antes de publicar.
- Acervo e Suprimentos começam com a biblioteca **vazia** (veja a seção 7).

### 5.6 Telas e menu (prévia aprovada)

O grupo do menu passa a se chamar **"Itens e preços"**, com:
- Início
- Alimentos, Bebidas, Suprimentos, Acervo de materiais e Preparos (com a marca "novo" por um tempo)
- Fichas técnicas
- Precificação

Saem do menu Produtos e Receitas. Os endereços antigos (`/produtos/lista`, `/produtos/receitas`) levam para as telas
novas. Fornecedores fica em Cadastros. A chave de acesso continua `produtos`.

- **Início** ("Itens do buffet"):
  - aviso de atualizações no topo;
  - cartões em duas seções: "O que você compra" (Alimentos, Bebidas, Suprimentos) e "O que você tem e o que você
    prepara" (Acervo, Preparos, Fichas). Cada cartão tem contagem e pendências (sem preço, estimadas) e, quando está
    vazio, o atalho "Copiar da biblioteca →";
  - cartão da **Biblioteca da Regra 3** no fim e botão no cabeçalho.
- **Listas:**
  - busca por nome ou código, FiltroDropdown de Categoria e Preço, e etiquetas clicáveis "N atualizados na Regra 3" e
    "N sem preço";
  - itens **agrupados por categoria**, com o título do grupo e a contagem (como no Festa Salva);
  - um clique abre o **painel do item ao lado** (em tela pequena, abre por cima), com os campos, o bloco "A Regra 3
    atualizou este item", os fornecedores e "Usado em N fichas".
- **Cabeçalho da lista:** "Copiar da biblioteca" e "+ Novo …".
- **Acervo:** as colunas são preço de compra, preço para locação e quantidade.
- **Ficha técnica:**
  - à esquerda, "O que vai na receita" (item, quantidade, custo; preparos com etiqueta; "sem preço" em terracota) e o
    modo de preparo;
  - à direita, "Rendimento e custo" (rende, porção por convidado, serve ≈ N convidados, custo por kg/L/un e, em
    destaque, o **custo por convidado**).
  - No cabeçalho: Duplicar e Editar ficha.
- **Biblioteca da Regra 3:** as mesmas listas com "Copiar" por item, seleção de vários e "Já está no seu cadastro".

**Visual (decidido com o usuário):**
- cores do Regra+: fundo gelo, cartões brancos, âmbar só no que está ativo, nos botões principais e nos avisos;
  terracota para "sem preço"; petróleo para a etiqueta "preparo";
- cantos de 8px, Archivo nos títulos e Inter no texto, ícones lucide de traço;
- o menu lateral como é hoje (rail cinza escuro). Nada escuro no conteúdo.

## 6. Ordem de entrega (nossa escolha)

Cada passo é publicado com o ok do usuário, depois da prévia:
1. Tabelas novas, migração da base para a biblioteca, e as listas de Alimentos, Bebidas e Suprimentos (com cadastro e
   fornecedores), ainda **fora do menu**.
2. Fichas técnicas e Preparos (com o custo).
3. Precificação lendo as fichas novas, a troca do menu e os redirecionamentos. A partir daqui, as telas antigas saem do
   menu.
4. Acervo de materiais.
5. Biblioteca da Regra 3 para o buffet: copiar, avisos de atualização, trazer ou manter. A tela Início com os cartões
   pode entrar no passo 3, já com as contagens.

## 7. Conteúdo do Meu Buffet na biblioteca

**Decidido com o usuário (23/11/2026):** o conteúdo de "Nossos modelos" do Meu Buffet (`meubuffet.regra3.com.br`,
"Área Meu Buffet") entra na biblioteca da Regra 3.
- **Entram Suprimentos e Acervo.** Fichas técnicas e insumos (Alimentos/Bebidas) do Meu Buffet **não entram**, porque o
  usuário pediu para ignorar essa parte. A base de alimentos e receitas da biblioteca é a do Regra+.
- Os Suprimentos entram com o preço como **preço de base**, com a origem "Meu Buffet" e a data da extração. O Acervo
  entra com o preço de compra e o fator de locação que tiver lá.
- O mesmo nome entra uma vez só, e a carga pode rodar de novo sem duplicar.
- **Como tirar os dados:** o Meu Buffet é um app Flutter (a tela é desenhada, sem texto para ler) e não temos o código
  nem o banco dele. O construtor primeiro tenta uma exportação pelo próprio Meu Buffet, ou o acesso ao banco dele dado
  pelo usuário. Se não der, lê item por item pela tela, no navegador onde o usuário já entrou, e guarda tudo num arquivo
  de carga revisável (CSV/JSON no repositório) antes de gravar. **Não se digita senha** em nome do usuário.
- Isso entra no passo 4 (Acervo) e no passo 1 (Suprimentos). O arquivo de carga passa pela conferência do usuário antes
  de ir para o banco.

## 8. Deixado ao construtor

Nomes de tabelas, colunas e rotas. Como guardar a versão e a origem. Como reaproveitar o domínio copiado do Festa Salva
(importar de `src/encomendas/dominio/` ou trazer uma cópia para um lugar próprio do cadastro). Paginação e desempenho da
lista. Os detalhes de RLS, seguindo o padrão de `prod_*` (`private.empresa_produtos()`, `pode_editar_crm()`, admin pela
base). O formato do painel no celular. A conversão exata de `medida`/`embalagem` antigos para unidade e rendimento,
conferindo os dados reais.

## 9. Mudança de 26/11/2026: os Cardápios no lugar da Precificação

**Decidido com o usuário (26/11/2026), no desenho dos Cardápios**
(`docs/superpowers/specs/2026-11-26-cardapios-no-regramais-design.md`, feito em outra conversa): o gerador de cardápios
entra no Regra+ e **substitui a Precificação**. O passo "Itens" dos Cardápios continua lendo o banco de itens do próprio
gerador; ligar o cardápio às fichas técnicas (o cálculo por item) fica para decidir depois.

O que muda neste desenho:
- **5.4 deixa de valer agora.** As fichas técnicas não alimentam a Precificação (que sai) nem os Cardápios (por
  enquanto). Elas são um **cadastro próprio**, com o custo por convidado calculado e mostrado na ficha.
- **Os ids continuam:** as fichas da biblioteca migradas de `prod_receita` mantêm o mesmo id, para os `receita_id` já
  gravados (orçamentos, cardápios prontos, selos da proposta) seguirem apontando para o prato certo, e para uma ligação
  futura com os Cardápios.
- **Passo 2** (Fichas técnicas e Preparos) segue como cadastro, fora do menu, sem tocar em `prec_*`.
- **Passo 3** muda: a troca do menu (sair Produtos/Receitas, entrar o grupo "Itens e preços") passa a acontecer junto
  com a entrada dos Cardápios. Tornar `prod_*` só leitura e o relatório de custos "antes e depois" da troca ficam para
  esse momento.

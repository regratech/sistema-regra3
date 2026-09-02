# Módulo Financeiro

> Custos fixos, faturamento por parcela e o painel de saúde da empresa.
> No ar desde 25/08/2026. Menu: **Financeiro** → Painel · Custos Fixos · Faturamento.

O módulo traz para dentro do sistema a planilha do método
**"Ferramenta de reajuste de preço"** (abas *Custo fixo* e *Faturamento*, com o
bloco **MFL — Meta de Faturamento Lucrativo** à direita), alimentada pelos dados
que o buffet já cadastra em Operações e no CRM.

---

## 1. As três telas

| Tela | Rota | Responde |
|---|---|---|
| **Painel** | `/financeiro/painel` | Como foi o ano? Quanto custa manter isto? Este mês se paga? Quanto preciso vender? E se…? O que pode me derrubar? |
| **Custos Fixos** | `/financeiro/custos` | Quanto a empresa gasta todo mês independentemente de ter evento |
| **Faturamento** | `/financeiro/faturamento` | O que foi vendido (competência) e o que entrou no caixa (parcelas) |

Uma funcionalidade só (`financeiro`) libera as três — como `crm` libera as
quatro telas do CRM. Custo fixo sem faturamento não calcula nada, e vice-versa.

---

## 2. Custos fixos

### Catálogo em duas camadas

- **Categorias** (`fin_categoria_custo`): os quatro grupos da planilha —
  Administrativos, Recursos Humanos, Contratação de terceiros, Desenvolvimento
  interno.
- **Sub-custos** (`fin_item_custo`): as sugestões do dropdown. Vêm da planilha
  (marcados `sistema = true`, exibidos como "método") e crescem com o que o
  buffet digitar — escolher `Usar "Seguro do galpão"` cria o item e ele vira
  sugestão nas próximas vezes.
- **Custos lançados** (`fin_custo_fixo`): o valor propriamente dito.

O botão **Gerenciar custos** edita o catálogo (renomear, desativar, excluir,
criar). Desativar é o caminho normal: o item some do dropdown sem apagar o que
já foi lançado com aquele nome.

### Periodicidade

O usuário informa o valor de **uma cobrança** e de quanto em quanto tempo ela
chega (mensal, bimestral, trimestral, quadrimestral, semestral, anual). O banco
deriva as duas colunas que o resto do sistema usa, como **colunas geradas**:

```
valor_mensal = valor / meses_da_periodicidade
valor_anual  = valor * (12 / meses_da_periodicidade)
```

IPTU de R$ 1.200 por ano pesa R$ 100 por mês — e é assim que ele entra no ponto
de equilíbrio. Serem geradas no banco evita a conta ser repetida (e divergir)
em cada tela.

### Parcelado — a compra que acaba

A sétima opção não é uma frequência, é o oposto dela: **uma compra dividida em
N vezes, com fim**. Uma especialização em 7× de R$ 110,39, um forno em 10×, o
financiamento da van. Lançar isso como "mensal" mente duas vezes — infla o ponto
de equilíbrio para sempre e esconde quanto a compra custou.

| Campo | O que guarda |
|---|---|
| `valor` | o valor de **uma parcela** |
| `parcelas` | quantas são (1 a 120) |
| `primeira_parcela` | vencimento da 1ª — é o que define quando termina |

- **Peso no mês** = a própria parcela (R$ 110,39).
- **Sai no ano** = parcela × nº de parcelas, com teto de 12 — um 24× não pode
  contar dois anos de desembolso como se fossem um.
- **Total da compra** (R$ 772,73) é mostrado à parte: é o número que o gestor
  negociou, não o que sai no ano.

**A janela é aplicada na tela, não no banco.** Uma expressão `GENERATED` precisa
ser imutável e não enxerga "hoje", então quem corta é `contaNoMes()` em
`src/lib/financeiro.ts`: o parcelamento só entra na despesa fixa entre a primeira
e a última parcela. Antes disso aparece como *"começa mar/2027"*; depois, como
*"quitado"* — esmaecido, com peso `—` e o total preservado como histórico.

"Parcelado" é a **primeira** opção do dropdown de propósito: no fim da lista ela
ficava abaixo da dobra, e quem lançava um curso em 7× acabava marcando "Mensal".

### Três leituras da mesma lista

O botão do canto da barra troca entre:

- **Do mês** — a folha do mês (a visão padrão). Responde *"o que este mês tem e
  quanto veio em cada conta"*. Detalhada logo abaixo.
- **Por categoria** — a lista agrupada. Responde *"quanto minha estrutura custa"*.
- **Mês a mês** — a linha do tempo. Responde *"em que meses isso sai, e quando
  alivia"*.

A segunda só faz sentido porque existe parcelamento: sem ele, todos os meses são
iguais. Cada linha é um mês e traz três números — **recorrente** (constante),
**parcelas** (o que vence naquele mês) e **total**, mais a variação em relação ao
mês anterior. É a variação que avisa, sem obrigar a comparar dois números, que em
`mar/2027` a conta cai R$ 890 porque o forno foi quitado.

Clicar num mês abre o detalhe: os parcelamentos que vencem ali, com o número da
parcela (`4/10`). Os recorrentes entram **somados** — são os mesmos em todos os
meses, e repetir vinte e seis linhas idênticas em cada mês afogaria justamente o
que muda; um atalho leva para a lista por categoria, onde eles se detalham.

O horizonte vai da primeira parcela até a última em aberto, com **no mínimo 12
meses à frente** (`horizonteDeMeses`). No topo, o compromisso já assumido:
*"Parcelamentos em aberto: R$ 6.892,34 em 13 parcelas · última em fev/2027"*.

⚠️ A linha do tempo **ignora a busca e o filtro de categoria** de propósito: ela
responde quanto sai em cada mês, e esse número não pode depender do que está
filtrado na outra visão.

O valor e a frequência se editam **na própria linha** da lista: sair do campo
(ou Enter) grava. Quem está passando as contas do mês para o sistema não abre
vinte popups.

### A folha do mês — a terceira leitura

As duas visões acima falam da **estrutura**. Esta fala do **mês**: quais contas
ele tem, quanto veio em cada uma, e o que ainda falta. É a visão padrão da aba,
porque é o gesto mais frequente — dia 5, com as faturas na mão.

"Fixo" é o compromisso, não o valor: a luz de um buffet varia com o número de
eventos do mês, e água, gás e tarifa de cartão idem. Antes, o sistema guardava
**um** valor por conta — e o ponto de equilíbrio de dezembro era calculado com a
conta de luz de março.

- **Puxar de jan/2026** cria a folha do mês em uma tacada. A conta marcada
  **"varia"** (água, luz, gás, combustível, tarifa de cartão) nasce **em
  branco**, esperando a fatura; a **"estável"** (aluguel, contador, internet)
  nasce **com o valor do mês passado**. É o clique único: sem a marcação, o
  gestor escolheria entre apagar vinte valores ou digitar vinte e seis. Puxar de
  novo é seguro: nenhuma linha existente é sobrescrita, então clicar duas vezes
  só completa o que faltava.
- Duas alternativas ficam ao lado: **começar em branco** e **trazer tudo com os
  valores do mês anterior** (inclusive as que variam).
- Em cada linha, o fantasma **"↰ jan: R$ 412,80"** repete o valor do mês passado
  de UMA conta, sem mexer nas outras.
- **✕** tira a conta daquele mês (`incluido = false`) — o cadastro e os outros
  meses ficam intactos, o valor digitado fica guardado, e o aviso oferece
  desfazer. **+ Acrescentar** devolve, ou traz uma conta nova.
  Tirar vale **só para aquele mês** ("este mês não teve manutenção") e NÃO é
  carregado para o mês seguinte: em março a conta é puxada normalmente. Conta
  que acabou de vez se **desativa no cadastro** — aí ela sai de todos os meses
  de uma vez, e com uma decisão explícita. Carregar a remoção para a frente
  faria a conta sumir em silêncio, mês após mês, sem ninguém ter decidido isso.
- O selo **varia/estável** se troca clicando nele, na própria linha.

#### O contrato (é dele que sai todo o resto)

| Situação | Quanto vale no mês |
|---|---|
| Nenhuma linha no mês | mês nunca lançado → **valor de referência** (o comportamento anterior à folha) |
| Linha com valor | o valor digitado — a verdade daquele mês |
| Linha com valor `null` | está na folha, a fatura não chegou → **cai na referência, NUNCA em zero** |
| Linha com `incluido = false` | o gestor tirou esta conta deste mês → **0** |
| Sem linha, mês lançado | conta cadastrada depois → cai na referência (some da tela, não do total) |

A terceira linha é a mais importante. Se o mês pela metade somasse zero, o ponto
de equilíbrio despencaria e o painel diria "não precisa faturar nada" todo dia 5
— o oposto exato da verdade. O contrapeso é o selo **"faltam 3 contas"**, na
folha e no painel.

A quinta linha é o motivo de o rodapé avisar *"N contas do cadastro estão fora
desta folha"*: elas continuam pesando, e sem o aviso o total do painel não
bateria com a soma do que está à vista.

#### O que NÃO entra na folha (mas fecha a conta dela)

Só o **mensal** se digita. As outras frequências continuam **amortizadas**
(IPTU de R$ 1.200 = R$ 100/mês), que é como a planilha do método calcula —
lançar os R$ 1.200 no mês da guia faria o painel pedir R$ 2.400 a mais de
faturamento naquele mês por causa de uma conta anual. E o **parcelado** segue
derivado de `parcelas` + `primeira_parcela`: uma segunda fonte de verdade sobre
em que meses a parcela cai seria a maneira mais rápida de quebrar o que funciona.

As duas aparecem como linhas **congeladas** no fim da própria categoria: com um
cadeado no lugar do campo, e um selo dizendo a frequência (`anual`) ou a parcela
da vez (`2 de 7`). Ficam ali, e não num bloco solto no rodapé, para a soma das
faixas fechar exatamente com o "No mês" do topo — separadas, faltavam sempre
alguns milhares entre o que estava à vista e o painel.

#### O erro que esta tela existe para evitar (e o que ela cria)

Passam a existir dois campos de dinheiro parecidos: o da folha (fevereiro) e o
do cadastro (a referência de todo mês). Reajustar o segundo achando que corrige
o primeiro reescreve o ponto de partida de todos os meses. Por isso a folha é a
visão padrão, a lista por categoria abre avisando que ali é a **referência**, e
o `title` do campo diz "Valor de referência".

---

## 3. Faturamento

### Documento e dinheiro são coisas separadas

- **`fin_receita`** é o documento: o que foi vendido, para qual cliente, de qual
  evento, em que data de competência.
- **`fin_parcela`** é o dinheiro: quanto, quando vence, quando entrou, por qual
  forma.

**O valor total não é um campo — é a soma das parcelas.** Buffet vende
parcelado, e um total digitado à parte vira mentira no primeiro reparcelamento.
Quem lança à vista usa o gerador ("R$ 12.000 em 1x") e segue.

A situação de cada parcela é **derivada**, nunca gravada:

```
recebido_em preenchido        → recebido
vencimento < hoje, sem baixa  → atrasado
resto                         → a receber (previsto)
```

Um status gravado ficaria mentindo até alguém abrir a tela.

### Duas leituras do mesmo dado

O botão do canto da barra troca entre:

- **Faturamentos** — por evento (competência). Responde *"quanto vendi"*.
- **Recebimentos** — por parcela, na ordem do vencimento (caixa). Responde
  *"o que entra esta semana e o que está atrasado"*.

O filtro de período acompanha: em Faturamentos ele olha a **data do evento**;
em Recebimentos, o **vencimento**. É a mesma pergunta feita de dois pontos da
linha do tempo — por isso as duas usam literalmente a mesma função (`noPeriodo`).

### Entrada automática: "Eventos a faturar"

O evento nasce no funil do CRM e, quando o negócio fecha, vai para a **Operação
e para o Financeiro ao mesmo tempo**: enquanto a equipe executa o checklist, o
financeiro cobra — o sinal e as primeiras parcelas entram muito antes de a festa
acontecer. No próprio funil, salvar a operação nascida do negócio fechado abre
em seguida o lançamento do faturamento, já preenchido.

Ainda assim a operação **não vira faturamento sozinha**. Quando o dinheiro
entra, em quantas vezes e por qual valor, só o buffet sabe — então o evento
entra numa bandeja e some dela no instante em que alguém o fatura. **Todo evento
sem faturamento aparece nela**, inclusive os que ainda vão acontecer (esperar o
evento "concluir" era atrasar a cobrança em meses). Os já realizados vêm
primeiro — evento que passou sem faturamento é cobrança atrasada — e depois os
futuros, do mais próximo para o mais distante.

Escolher um evento abre o lançamento já preenchido com cliente, data e o valor
fechado. **Nada do que se faz ali volta para a operação**: `valor_operacao` é
uma fotografia, e a tela mostra a diferença ("+R$ 500 vs. operação") quando o
faturado difere do vendido. É o que permite dar um desconto de última hora sem
apagar o que foi negociado.

Uma operação vira **um** faturamento (índice único em `operacao_id`) — é o que
mantém a bandeja honesta.

### A volta do vínculo

Dentro da operação (`/operacoes/:id`) aparece uma faixa com o estado do dinheiro
daquele evento: faturado, recebido, parcelas em atraso e o alerta do método
quando falta menos de 30 dias e menos da metade foi paga. Para quem não tem o
Financeiro liberado, a faixa simplesmente não existe.

---

## 4. O painel (MFL)

Os parâmetros ficam em **Parâmetros** e vêm com os padrões do treinamento:
margem de contribuição 50%, 22 dias produtivos, 8 horas por dia, alíquota 6%.
O ticket médio é opcional — vazio, o painel usa o real do período.

Correspondência célula a célula com a planilha (aba *Custo fixo*):

| Planilha | Painel | Conta |
|---|---|---|
| `F9` Média de faturamento anual (líquida) | Faturamento líquido | bruto − imposto |
| `G9` Despesas fixas – Anual | Despesa fixa anual | Σ `valor_anual` |
| `H9` Margem de despesa fixa % | Margem de despesa fixa | 100 × anual ÷ líquido |
| `F13` Despesas fixas – Mensal | Despesa fixa mensal | `despesaFixaDoMes` do mês escolhido |
| `G13` Dias produtivos (22) | Por dia produtivo | mensal ÷ dias |
| `H13` Horas Produtivas (8) | Por hora produtiva | ÷ horas |
| `G17` Ponto de Equilíbrio | Ponto de equilíbrio | mensal ÷ margem de contribuição |
| `F20` Valor médio de eventos | Ticket médio | informado, ou bruto ÷ nº de faturamentos |
| `G20` Meta mínima de eventos | Eventos p/ equilíbrio | equilíbrio ÷ ticket |
| `H20` Média de MC p/ evento | MC por evento | ticket × margem |
| `G23` Resultado a ser alcançado | Resultado a alcançar | meta de lucro + despesa fixa |
| `H23` Meta de venda (líquido) | Meta de venda (líquida) | ÷ margem de contribuição |
| `G26` Meta de venda (Bruto) | Meta de venda (bruta) | ÷ (1 − alíquota) |
| `H26` Meta mensal de venda | Eventos no mês | bruta ÷ ticket |

**Mensal por competência, anual por contrato.** O `F13` segue a **folha do mês**
escolhido no seletor do topo: é a conta de luz de dezembro que tem de entrar no
ponto de equilíbrio de dezembro. Enquanto o mês não foi lançado — ou enquanto uma
conta espera a fatura — ele cai no valor de referência, que é exatamente o que
este painel mostrava antes da folha existir. O `G9` (anual) continua saindo do
**cadastro**: ele é o contrato do ano, e é dele que saem a margem de despesa fixa
e os alertas de 40%/55%. O cartão da despesa fixa mensal diz de onde veio o
número (*"estimado pelo cadastro"*, *"6 contas ainda sem valor"* ou *"folha
completa"*) — ver [A folha do mês](#a-folha-do-mês--a-terceira-leitura).

**Uma diferença de propósito:** a planilha soma só três dos quatro grupos em
"Despesas fixas – Mensal" (`F13 = C26+C42+C52`, sem *Desenvolvimento interno*).
Aqui entram **todos** os grupos ativos — deixar curso e treinamento de fora do
ponto de equilíbrio subestima o quanto o mês precisa faturar.

Além da planilha, o painel traz:

- **Mês a mês** — barra clara = faturado (data do evento), barra cheia dentro
  dela = recebido (caixa), com a linha tracejada do ponto de equilíbrio. Um mês
  abaixo da linha se enxerga sem ler número.
- **Termômetro do mês** — o quanto do ponto de equilíbrio já foi coberto e
  quantos eventos faltam.
- **Simulação** — "quero lucrar X" (quanto faturar, quantos eventos) e o
  caminho inverso, "consigo fazer N eventos de Y" (quanto sobra). Não grava nada.
- **Riscos e alertas** — inadimplência, evento chegando com menos de 50% pago,
  estrutura acima de 40% da receita líquida, concentração em um cliente, falta
  de ticket médio, margem de contribuição otimista demais.

As contas vivem em funções puras (`src/lib/financeiro.ts`) e são o único ponto
do módulo com teste automatizado: `src/test/financeiro.test.ts`.

---

## 5. Modelo de dados

Tudo no schema `public` (o CRM/ERP), isolado por `empresa_id` — o dinheiro é da
**empresa**, não de um login: dono e equipe olham o mesmo caixa.

```
fin_categoria_custo ──< fin_item_custo ──< fin_custo_fixo ──< fin_custo_mes
fin_receita ──< fin_parcela
fin_config (1 por empresa)
```

| Tabela | O que guarda |
|---|---|
| `fin_categoria_custo` | Grupos de custo. `sistema` marca os do método |
| `fin_item_custo` | Catálogo de sub-custos (sugestões do dropdown) |
| `fin_custo_fixo` | O cadastro: valor de **referência**, periodicidade, `varia`, + `valor_mensal`/`valor_anual` gerados |
| `fin_custo_mes` | A **folha do mês**: o que veio de fato em cada conta, em cada mês |
| `fin_receita` | O documento (venda). `operacao_id` único quando preenchido |
| `fin_parcela` | O dinheiro: `vencimento` (previsto) e `recebido_em` (caixa) |
| `fin_config` | Parâmetros do painel (bloco MFL) |

### Acesso

Mesmo desenho do CRM, com outra porta:

- `private.empresa_financeiro()` devolve a empresa **só** para quem tem a
  funcionalidade `financeiro` no grupo de acesso. Sem ela, leitura e escrita do
  módulo inteiro caem juntas — esconder o item do menu não protegeria nada,
  porque a API continua respondendo.
- Escrita exige também perfil de edição (`private.pode_editar_crm()`, que
  responde "este perfil escreve no ERP?").
- O admin do Regra 3 lê e corrige o financeiro de qualquer buffet
  (`private.e_admin()`), como já faz no CRM.

### As duas pontes

O sistema tem dois modelos de isolamento e o Financeiro fica no meio:

1. **`public.minha_empresa_financeiro()`** — provisiona a empresa do usuário
   logado no primeiro acesso e semeia o catálogo do método. Irmã de
   `minha_empresa()` (CRM); as duas chamam o mesmo miolo,
   `public.provisionar_empresa()`, e cada uma põe o seu porteiro de
   funcionalidade.
2. **`public.fin_preparar_buffet(empresa_id)`** — o mesmo, para o ADMIN, que
   escolhe um buffet no seletor e cai direto na empresa do aluno.

⚠️ Para resolver a empresa do buffet escolhido pelo admin, o módulo usa
`getEmpresaDoBuffet()` e **não** `empresaDoDono()` (operacoes-store): aquela tem
um fallback para `minha_empresa()` quando o buffet não é achado, o que aqui
significaria o admin lançar um custo no financeiro dele achando que está no do
aluno. Buffet sem empresa devolve `null` e a tela diz isso.

### Guardas de isolamento

`fin_receita.operacao_id` aponta para `calendario.operacoes`, que isola por
`user_id`. A chave estrangeira garante que a operação **existe**, não que ela
seja deste buffet — sem checagem bastaria mandar um uuid alheio. Três triggers
`security definer` fecham isso:

- `fin_receita_confere_vinculos` — cliente e operação são do buffet da receita
- `fin_parcela_confere_receita` — a parcela é da mesma empresa da receita
- `fin_custo_confere_catalogo` — categoria e item são da mesma empresa

---

## 6. Onde mexer

| Assunto | Arquivo |
|---|---|
| Contas do método, listas, formatação | `src/lib/financeiro.ts` |
| Acesso ao banco | `src/lib/financeiro-store.ts` |
| Escopo (empresa, dono, admin) e consultas | `src/hooks/use-financeiro.ts` |
| Telas | `src/pages/financeiro/*.tsx` |
| Diálogos e cartões | `src/components/financeiro/*.tsx` |
| Campo de dinheiro (reutilizável) | `src/components/CampoDinheiro.tsx` |
| Banco | `supabase/migrations/20260825120000_financeiro.sql` e `…130000_…` |
| Testes das contas | `src/test/financeiro.test.ts` |

## 7. O que ainda não tem

O Módulo 7 do documento-mestre é maior do que isto. Fora do escopo desta
entrega, na ordem em que fazem falta:

- **Contas a pagar** e o fluxo de caixa projetado (hoje só há a entrada)
- **Régua de cobrança** automática e link de pagamento (Pix/boleto)
- **DRE gerencial** com plano de contas e **centro de custo por evento**
- **Conciliação bancária** (OFX/open finance) e emissão de NFS-e
- **Comissões** de vendedores e parceiros
- Custo **variável** por evento — hoje a margem de contribuição é um parâmetro
  informado, não calculada da ficha técnica (Módulo 3)

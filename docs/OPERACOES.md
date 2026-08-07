# Operações (menu "Gerenciar Eventos")

O ciclo do evento **fechado**: o buffet cadastra a operação e recebe o
checklist que a Regra 3 padronizou para aquele tipo de evento. É o espelho de
Ações de Vendas — lá o calendário de campanhas, aqui a execução dos eventos.

## As três telas

| Tela | Rota | Quem vê |
|---|---|---|
| Operações | `/operacoes` | funcionalidade `operacoes` |
| Próximas Ações | `/operacoes-acoes` | funcionalidade `operacoes_acoes` |
| Editar ações de eventos | `/editar-acoes-eventos` | só admin |

## Como funciona

1. Em **Editar ações de eventos**, o admin mantém os TIPOS (Social,
   Corporativo, Encomenda — e os que criar) e, para cada tipo, os BLOCOS e as
   AÇÕES padrão, com prazo em dias ANTES da data do evento. Tipos desativados
   somem do dropdown do usuário, sem perder o histórico.

   O bloco é o agrupamento de quem executa ou da etapa — "Comercial",
   "Pré-produção", "Dia do evento" — e dentro dele ficam as ações daquela
   frente. É a mesma ideia dos blocos de etapa do Calendário, e a tela usa o
   mesmo formato: um card por bloco, tabela com "o que fazer" e "dias p/
   entrega", tudo editável na própria linha.
2. Em **Operações → Nova operação**, o usuário informa data, nome, tipo,
   cliente, título do negócio, convidados, valor da proposta, local,
   responsável e observações. Ao salvar, o checklist do tipo é instanciado com
   as datas calculadadas. Por isso o tipo não muda depois de criado.
   No checklist da operação o buffet trabalha na mesma estrutura: cada bloco é
   um card com sua tabela (o que fazer, responsável, dias p/ entrega, data,
   status), e ele pode criar blocos e ações próprios. Mexer em "dias p/
   entrega" recalcula a data de entrega a partir da data do evento.

3. **Próximas Ações** enfileira as ações de todas as operações pelo prazo, com
   filtros por status/responsável e edição inline.

## Dados (schema `calendario`, tabelas `operacao_*`)

- `operacao_tipos` — catálogo de tipos (admin).
- `operacoes` — a operação em si (`user_id` = dono do buffet).
- `operacao_acoes` — o checklist instanciado.
- `operacao_templates` — o padrão de cada tipo (admin).
- `operacao_clientes` — nomes de cliente já usados, por buffet, para o
  autocomplete do formulário. **Não é o CRM**: o módulo não lê nem escreve nada
  no schema `public` de propósito — a integração com o CRM fica para depois.

O RLS espelha `events`/`actions`: dono tudo; membro lê; `admin_equipe` edita
tudo; `editor` atualiza só as ações em que é o responsável (casado por nome,
como nas campanhas); admin do sistema tudo.

## Escopo por buffet

Cada buffet vê só as operações dele — o RLS já isola. O **admin** enxerga
todos, então escolhe um no seletor de usuário, igual em Ver Campanhas e
Próximas Ações; a escolha é a mesma das outras telas (`r3.adminSelectedUser`),
para não ter que reescolher a cada aba. Sem escolher, a tela pede a seleção em
vez de misturar buffets.

O buffet em foco define de quem são as operações listadas, de quem é a equipe
oferecida no "responsável", quais nomes de cliente aparecem no autocomplete e,
principalmente, **em qual buffet a operação nova é criada** — por isso a tela
passa esse dado ao formulário em vez de o diálogo ler o seletor por conta
própria (ele monta junto com a página e ficaria com o valor anterior).

## O que o buffet pode mexer no checklist

O padrão é o método da Regra 3 — o buffet trabalha nele, não o reescreve:

| | Buffet | Admin |
|---|---|---|
| Texto/prazo de ação **padrão** | não (salvo se o admin marcar "Usuário pode editar?") | sim |
| Renomear/excluir **bloco padrão** | não | sim, em Editar ações de eventos |
| **Ocultar** ação ou bloco inteiro | **sim** | sim |
| Criar bloco novo | **sim** | sim |
| Acrescentar ação (em bloco novo **ou** padrão) | **sim** | sim |
| Editar/excluir o que ele mesmo criou | **sim** | sim |

Ocultar é o caminho para o que não se aplica àquele evento: a ação sai da fila
de Próximas Ações e do cálculo de andamento, mas continua registrada. Por isso
`operacao_acoes.hidden`, e por isso o padrão nasce com `editable = false`.

## Mudar o padrão depois

Alterações nos templates valem para operações **novas**. As já criadas não são
tocadas — o checklist em andamento pertence ao buffet (mesma regra dos pacotes
de Ações de Vendas).

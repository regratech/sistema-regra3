# Integração com o Guru

Provisionamento automático de acesso a partir da venda: o cliente compra o
produto no Digital Manager Guru e entra no Regra Mais com exatamente as telas
que aquele produto libera — sem ninguém da Regra 3 tocar em nada.

> **Status em 03/09/2026 — banco e funções escritos, nada ligado.**
>
> | Peça | Onde | Estado |
> |---|---|---|
> | Tabelas, funções e RLS | 4 migrations `20260903*` | ✅ aplicadas em produção |
> | `guru-webhook` | `supabase/functions/guru-webhook` | escrita, **não publicada** |
> | `guru-processador` | `supabase/functions/guru-processador` | escrita, **não publicada** |
> | Aba Guru no `/admin` (de-para produto → grupo) | — | falta |
> | Configuração no painel do Guru | — | falta, e é o que trava tudo |
>
> Nada provisiona enquanto o de-para estiver vazio: produto sem grupo definido
> bloqueia por decisão de projeto. Os [pré-requisitos](#pré-requisitos-que-travam-o-desenho)
> continuam sendo o caminho crítico.

## Como está montado

```
   Checkout do Guru — venda aprovada
        │ POST (segredo em header ou no path) + api_token no corpo
        ▼
   Edge Function `guru-webhook`         ── confere o segredo em tempo constante
        │ poda o payload, hash do CPF   ── responde 200 SEMPRE que o segredo confere
        ▼
   calendario.guru_eventos  (a fila — payload cru guardado antes de interpretar)
        │ empurrão imediato + pg_cron a cada minuto
        ▼
   Edge Function `guru-processador`  ──consulta──▶  API v2 do Guru
        │ service_role                                (a VERDADE da venda)
        ├──▶ guru_produtos    produto → grupo de acesso (o admin edita em /admin)
        ├──▶ guru_direitos    um direito por produto comprado
        └──▶ guru_aplicar_grupo(user_id) ──▶ calendario.user_access_groups
                                                      │
                           ┌──────────────────────────┼──────────────────────┐
                           ▼                          ▼                      ▼
                   acesso liberado             pendência              acesso revogado
               (conta criada ou migrada,   (produto não mapeado,   (reembolso, chargeback
                grupo aplicado, e-mail)     identidade ambígua)     → grupo "Nenhum")
```

Três peças, cada uma com um papel só:

- **`guru-webhook`** só valida, poda e grava. Não decide nada, não manda e-mail,
  não conhece o token de API. É pequena de propósito: se a taxa de falha do
  endpoint subir, **o Guru desativa o webhook sozinho** e todas as vendas param
  de provisionar em silêncio — é o incidente mais caro possível.
- **A fila** (`guru_eventos`) guarda o payload cru antes de qualquer
  interpretação. A documentação do Guru se contradiz em vários pontos e ninguém
  viu ainda um POST real da conta da Regra 3: o primeiro parser errado tem que
  custar um clique de reprocessamento, não uma venda perdida.
- **`guru-processador`** é o cérebro: confere na API, resolve produto → grupo,
  cria ou migra a conta, calcula o acesso, manda o e-mail. Roda com
  `service_role` e nunca é chamada de fora.

## Decisões registradas

Nove decisões sustentam o desenho — vale conhecer antes de mexer.

1. **Fila no banco, não provisionar na recepção** (03/09/2026). Separar recepção
   de processamento é o que garante que nenhum bug nosso derrube a taxa de
   sucesso do webhook. Custa uma tabela e paga em não perder venda.

2. **Sem n8n** (03/09/2026). O único ganho do n8n aqui seria não abrir uma função
   pública. Em troca colocaria o faturamento numa VPS que não tem dono,
   monitoramento nem backup registrados neste repositório, e que já é ponto único
   de falha em dois caminhos ([AGENTE-WHATSAPP.md](AGENTE-WHATSAPP.md)). Mesma
   decisão do assistente in-app: o cérebro fica versionado no git.

3. **A verdade é a API, não o corpo do POST** (03/09/2026). O `api_token` que
   chega no corpo **não é segredo do webhook** — é o token da conta, vai igual
   para todos os destinos configurados e aparece em texto no painel. Antes de
   provisionar **e antes de revogar**, o processador consulta
   `GET /transactions/{id}` e sobrescreve status, e-mail e produto. Assim um POST
   forjado fica inofensivo nos dois sentidos: não cria acesso de graça e não
   derruba o acesso de quem pagou.

4. **Direitos, não grupo direto** (03/09/2026). Hoje um usuário tem UM grupo
   (`user_access_groups`, ver [GRUPOS-DE-ACESSO.md](GRUPOS-DE-ACESSO.md)). Sem
   uma camada intermediária, quem comprou o produto grande e depois compra um
   pequeno **perde** o acesso maior no minuto em que paga. Cada compra vira um
   direito; o grupo efetivo é o de maior prioridade entre os direitos ativos
   **e o vínculo manual que o admin já tinha dado**. Compra nunca rebaixa
   ninguém, e reembolso volta para a base manual, não para zero.

5. **Convite por link, não senha derivada do telefone** (03/09/2026). O telefone
   do buffet é publicado de propósito (site, Instagram, Google Meu Negócio) e os
   clientes são alunos da mesma turma — concorrentes entre si. Senha previsível
   ali abre funil, propostas, custos e faturamento do vizinho. Pior: com troca
   obrigatória no primeiro acesso, **quem chegar primeiro define a senha**. O
   convite tem menos cliques para o cliente e já está pronto
   (`supabase/emails/convite-boas-vindas.html`). O modo senha-do-telefone existe
   como opção **por produto** (`guru_produtos.senha_inicial`), nunca global, e é
   **ignorado** se o grupo do produto tiver `crm` ou `financeiro`.

6. **Produto não mapeado bloqueia** (03/09/2026). Venda de produto sem grupo
   definido não cria conta: cadastra o produto sozinho com grupo vazio, abre
   pendência, alerta o admin e manda ao cliente um "recebemos sua compra, seu
   acesso está sendo preparado". Mesma disciplina da tela de criar usuário, que
   já recusa cadastro sem grupo — cadastrar alguém sem decidir o que essa pessoa
   enxerga é dar a chave sem saber de qual porta.

7. **Identidade em `auth.users`, nunca em `profiles`** (03/09/2026). A policy
   `profiles_own` deixa o cliente escrever no próprio perfil, e a coluna de
   e-mail não tem índice único — usá-la como chave de identidade permitiria
   sequestrar a compra de um concorrente. A resolução passa por uma função
   `SECURITY DEFINER` que lê `auth.users`.

8. **Uma chamada só para criar conta e link** (03/09/2026). No modo convite é
   `auth.admin.generateLink({ type: 'invite' })`, que **cria a conta e devolve o
   link sem enviar e-mail** — o envio sai pelo provedor transacional com o
   template da marca. **Nunca** chamar `createUser` antes: o convite recusaria um
   e-mail já registrado. No modo senha (se algum dia for ligado), é `createUser`
   com a senha e um e-mail sem link, como a `criar-membro` já faz.

9. **O acesso ao Regra Mais é separado do login do Guru** (03/09/2026). Não há
   SSO: o Guru não entrega senha no webhook, e não deveria. Quem compra fica com
   **duas credenciais** — a da área de aluno no Guru e a do Regra Mais. O e-mail
   de boas-vindas precisa dizer isso na primeira linha, senão vira o chamado de
   suporte número um: *"tentei entrar com a senha do Guru e não funciona"*. É mais
   um argumento a favor do convite por link: um clique, nada para lembrar.

## Mudança no modelo de acesso (decidida em 03/09/2026)

> **Banco pronto** — `20260903180000_grupos_multiplos.sql` aplicada em produção
> em 03/09/2026. `user_access_groups` já aceita vários grupos por pessoa, com
> `data_fim`, `origem` e histórico em `user_access_log`. Falta o front: a tela do
> admin, o recado na tela de login e a data em Meus Dados. Enquanto o front não
> sai, cada pessoa continua com um grupo só e nada mudou para ninguém.

O desenho acima nasceu com "um usuário, um grupo" — o que o banco impõe hoje
(`user_access_groups` tem PK em `user_id`). O dono do produto decidiu outra
coisa, e ela é melhor: **produto = grupo de acesso, e os grupos SOMAM**.

1. **Vários grupos por usuário, com união de funcionalidades.** Se um produto
   libera calendário e outro libera operação, quem comprou os dois vê os dois.
   Isso aposenta a coluna `access_groups.prioridade` e a tabela
   `guru_base_manual`, que só existiam para decidir quem ganhava a vaga única —
   na união ninguém disputa e nada rebaixa ninguém.

2. **Data fim por vínculo, e quem manda é a OFERTA.** `guru_ofertas.duracao_dias`
   vale primeiro; `guru_produtos.duracao_dias` é a rede quando a oferta não tem
   prazo próprio ou a venda vem sem oferta; vazio nos dois = vitalício. Assim
   "Turma Light 6 meses" e "Turma Completa 12 meses" convivem no mesmo produto.
   ⚠ Confirmar num POST real se `product.offer.id` vem sempre preenchido — a doc
   do Guru mostra o campo no exemplo e **não** na tabela de campos.

3. **Mudar o prazo vale para quem já comprou.** E isso é simples porque o Guru
   **nunca** nos diz a duração do acesso: ele manda status de venda, não
   configuração de produto (não existe evento de catálogo). A duração é dado
   NOSSO, digitado na tela. Ao salvar a oferta, o sistema recalcula a data fim
   de todos os vínculos dela — data da compra + a nova duração, na hora, sem
   cron. **Trava obrigatória:** a tela mostra o efeito antes de salvar ("37
   clientes: 31 ganham 180 dias, 6 perdem 90 — e 2 perdem o acesso hoje"),
   porque digitar 1 no lugar de 12 corta a base no mesmo segundo.

4. **Histórico do aluno é requisito.** O vínculo vivo continua um por par
   (usuário, grupo) — é o que a permissão consulta a cada tela e tem que ser
   rápido. Ao lado dele, um registro que só cresce guarda cada evento (ganhou,
   venceu, renovou, revogado por quem). Com `guru_direitos`, isso vira a linha
   do tempo do aluno.

5. **Aviso de vencimento dentro do sistema, 7 dias antes**, e em Meus Dados a
   data até quando o acesso vale — uma por produto quando houver mais de um,
   senão o número vira mentira para quem tem dois.

6. **Vencido não entra.** A mensagem aparece na TELA DE LOGIN, quando ele digita
   a senha: o que venceu, quando, e como renovar. Ele não chega a entrar no
   sistema e a sessão não se estabelece. Enquanto o acesso vale, a data mora em
   Meus Dados (item 5); depois que vence, o recado mora no login.

7. **Sem vínculo vigente = sem acesso.** Sai o fallback que hoje joga quem não
   tem vínculo no grupo `is_default`. Custo medido: zero usuários (os 145 sem
   vínculo são membros de equipe, que herdam do dono, e não há nenhum dono sem
   vínculo). Ganho: marcar um grupo rico como padrão deixa de liberar 145 contas
   em silêncio. `is_default` continua existindo, mas só como sugestão de
   formulário. **Isso inverte o comentário da migration
   20260903120000_guru.sql** ("NUNCA apaga o vínculo"): apagar o vínculo passa a
   ser a forma normal de revogar.

Ordem de execução, porque a migração mexe no núcleo da permissão: o banco
primeiro (com as funções novas corretas ANTES da troca da chave primária, para
que uma falha no meio pare no estado inofensivo), verificação em produção, e só
então o front. A migration sozinha não muda o acesso de ninguém — com um grupo
por pessoa, a união de um conjunto é o próprio conjunto.

## O que o Guru entrega

POST com corpo JSON poucos segundos após a aprovação. Não existem eventos
nomeados: cria-se um webhook de um **tipo** (`transaction`, `subscription`) e
marca-se **quais status disparam** o envio.

| Campo | Uso |
|---|---|
| `id` | ID da transação — chave de estado e origem do direito |
| `status` | Decide liberar (`approved`, `completed`) ou revogar (`refunded`, `chargeback`, `canceled`) |
| `api_token` | Account Token — validação de origem. **Não há assinatura HMAC** |
| `contact.name` / `contact.email` | Nome e chave de login (normalizar: minúsculas, sem espaço) |
| `contact.doc` | CPF/CNPJ — guardar **só como hash com pepper**, chave secundária de identidade |
| `contact.phone_*` | Telefone em dois campos. **Opcional e de semântica ambígua** (o "indicativo" traz `55` no exemplo da doc) |
| `product.internal_id` | **A chave do de-para.** Estável mesmo se a Regra 3 trocar de gateway |
| `product.marketplace_id` | Só exibição — **nunca usar como chave** |
| `product.offer.*` | Segundo nível do de-para, quando um produto tiver versões com acesso diferente |
| `items[]` | **Percorrer sempre**: order bump é produto próprio e libera acesso próprio |
| `dates.*` | Carimbos do Guru — é o que ordena os eventos |
| `extras.accepted_*_url` | Prova de aceite de termos e privacidade (LGPD, art. 6º, X) |
| `infrastructure.*`, endereço, cartão | **Descartar na primeira linha** — não entram no banco, log nem backup |

O endpoint precisa responder **200**. Alguns códigos de erro suprimem a
reentrega — responder 422 por engano perde a venda em silêncio.

## Modelo de dados

Tudo no schema `calendario`, com uma policy `ALL` só para admin em cada tabela e
nenhuma leitura aberta — o mapa comercial não vaza para o cliente.

| Tabela | Papel |
|---|---|
| `guru_eventos` | A fila. Chave de idempotência **de negócio** (tipo + objeto + status + ciclo), payload podado, origem do dado (`corpo`\|`api`), tentativas, erro, resolução |
| `guru_objeto` | Estado por objeto do Guru — a "lápide" que barra evento atrasado. Atualização monotônica |
| `guru_produtos` | O de-para que o admin edita: produto → grupo, prioridade, ativo, modo de senha |
| `guru_ofertas` | Segundo nível, quando um produto diferencia acesso por oferta |
| `guru_direitos` | Um por (usuário, produto, transação). Status, início, fim, até quando auditar |
| `guru_pendencias` | Só os casos ambíguos, com ação sugerida |
| `guru_envio_email` | Registro de envio com id do provedor. Índice único garante **um convite automático por pessoa** |
| `guru_conta` | Trava anti-corrida por comprador |
| `guru_config` | Linha única: tetos do disjuntor, modo seguro, conferir na API |

Funções: `guru_aplicar_grupo(user_id)` (maior prioridade entre os direitos ativos
e a base manual; sem nenhum, vai para "Nenhum" — **nunca apaga**) e
`guru_user_por_email(email)` (`SECURITY DEFINER`, lê `auth.users`).

Precisa de `pg_cron` e `pg_net`, **nenhuma das duas instalada hoje**.

### Correções obrigatórias no que já existe

Entram na mesma migration, na fase 1 — não são opcionais:

- **`is_default` sai de "Todos" e vai para "Nenhum".** `calendario.meu_grupo_id()`
  cai no grupo padrão quando não acha vínculo, e o padrão hoje tem as 10
  funcionalidades (`20260807150000_operacoes.sql:216` e
  `20260825120000_financeiro.sql:531` acrescentaram Operações e Financeiro a ele).
  Numa fila, a conta nasce num passo e o grupo é aplicado em outro: sem essa
  virada existe uma janela em que a conta nova enxerga CRM e Financeiro.
- **`access_groups` ganha coluna de prioridade** — é o que ordena os direitos.
- **`profiles`: revogar `UPDATE (email, user_id)` do cliente + índice único no
  e-mail em minúsculas.**
- **Precondições no topo da migration** (`do $$ ... raise exception`): aborta se
  houver dono sem vínculo, e-mail duplicado ou perfil sem e-mail. Medido em
  03/09/2026: 169 contas, 151 membros, 24 vínculos, e zero nos três casos — mas
  "seguro hoje" não é "seguro no dia do deploy".

## Base histórica (importada em 08/09/2026)

Antes de a integração ligar, o histórico do Guru foi trazido para dentro do
sistema — matéria-prima do painel de análise de clientes e produtos. **Nenhuma
conta foi criada e nenhum e-mail foi enviado**: são tabelas de dado, sem ligação
com autenticação. Promover um comprador a usuário é outra ação, explícita.

| Tabela | Papel |
|---|---|
| `guru_compradores` | Uma linha por pessoa: nome, e-mail, telefone, hash do documento, resumo de compras e **`cadastro_guru`** (a data de inscrição) |
| `guru_vendas` | Uma linha por transação: produto, oferta, status, valor, método, datas |
| `guru_importacao` | Onde a importação parou (cursor, janela, totais) para poder continuar |

Números da carga: 3.421 vendas, 1.976 compradores, 2.330 pagas, R$ 3.927.012 de
faturamento, período 10/23 → 09/26.

O Guru é um **grupo próprio no menu lateral**, como CRM e Financeiro, com as
cinco telas dentro: Produtos, Clientes, Vendas, Eventos e Pendências
(`/admin/guru/produtos` e companhia; `/admin/guru` cai na primeira). Era tudo
aba dentro de `/admin` — aba é navegação escondida, o mesmo motivo que tirou as
telas do CRM de dentro da página. Grupo próprio, e não um terceiro nível dentro
de Configurações, porque o rail é estreito e não comporta submenu de submenu.

O título do cabeçalho diz "Produtos do Guru", "Clientes do Guru" etc.: Clientes,
Vendas e Produtos existem em mais de um módulo, e o nome sozinho não diria de
qual lista se trata.

### Configurações → Clientes (`/admin/clientes`)

Outra lista, outra pergunta. A do Guru é **uma linha por pessoa**, com o resumo
e a ficha que abre embaixo. Esta é **uma linha por oferta aprovada**: o mesmo
cliente aparece quantas vezes comprou, com inscrição, nome, e-mail, telefone,
produto, oferta e se já tem conta no Regra+ (coluna **Regra+**, sim ou não).
É a visão de "quem tem direito a quê", que é o que o convite em massa vai usar.

Só o que foi PAGO — tentativa recusada não dá direito a nada. Sai da RPC
`calendario.guru_clientes_ofertas`, paginada e ordenada no banco como o resto
(são 2.330 linhas aprovadas e a API REST corta em 1000 sem avisar).

**A data de inscrição não sai das vendas.** `criado_em` é a hora em que a linha
entrou aqui e `primeira_compra` é a primeira venda — 239 clientes se cadastraram
no Guru **antes** de comprar (lead que converteu depois), e a diferença é o que
torna a coluna útil. A data verdadeira vem do endpoint de contatos:
`guru-importar` com `{ "modo": "contatos" }`, rodado uma vez em 08/09/2026 —
2.273 contatos lidos, 1.976 casados com compradores, **todos com data**. Não tem
botão na tela: a coluna é para ler, e repovoar é manutenção, não operação do dia
a dia. `{ "sonda": true }` só olha a primeira página e devolve os nomes dos
campos, para quando o Guru mudar a grafia.

### Provisiona sem avisar: a fila de e-mail (08/09/2026)

Decisão do dono, textual: *"o resto tem que estar tudo funcionando, só não
quero disparar e-mail porque ali temos clientes reais"*.

O problema era que provisionar e avisar eram a MESMA chamada:
`inviteUserByEmail` cria a conta **e** manda o link, sem opção de calar. Por
isso a conta agora nasce por **`createUser`** (`email_confirm: true`, sem senha,
`precisa_definir_senha` no metadata), e o convite vai para a **fila**:
`guru_envio_email` com `enviado_em` nulo. O índice único
`uniq_guru_convite_por_usuario` continua garantindo um convite por pessoa.

Consequências que valem saber:

- Venda aprovada de oferta mapeada **libera o acesso na hora**, como sempre.
- A conta existe **sem senha**. Ninguém entra nela até o link sair — exceto pelo
  "esqueci minha senha", que parte do próprio dono do e-mail e é legítimo.
- Quem está devendo boas-vindas:
  `select * from calendario.guru_envio_email where enviado_em is null`. O modo
  `testar` do processador devolve a contagem em `emails_esperando_disparo`.
- O disparo em lote **ainda não existe** — é o próximo passo, e só roda com o ok
  do dono. Quem mandar precisa usar link de recuperação (`resetPasswordForEmail`
  / `generateLink`), não convite: a conta já existe e o convite recusaria.
- `modo_seguro` voltou a **false**: com o processador incapaz de enviar e-mail,
  travar tudo em pendência só deixaria cliente pagante sem acesso.

### O webhook alimenta a base de análise (08/09/2026)

`guru-processador` grava em `guru_compradores` e `guru_vendas` a cada evento —
antes ele só mexia em acesso, então cliente novo não aparecia na lista e não
havia onde escrever a data de inscrição. Três detalhes que são o desenho, não
acidente:

- **Depois da lápide, antes da decisão de acesso.** Depois de
  `guru_avancar_objeto`, senão um "aprovado" atrasado (que chega depois do
  reembolso) marcaria a venda como paga no painel enquanto o acesso, correto,
  já estava revogado. E antes das decisões de acesso, porque reembolso e
  produto sem grupo também são vendas e precisam aparecer na lista.
- **Falhar aqui não trava quem pagou.** Vai para o log e a varredura do
  `guru-importar` repõe a linha. Contabilidade não pode barrar provisionamento.
- **A inscrição sai da própria transação quando ela traz a data**; só se não
  trouxer é que há uma segunda chamada, a `GET /contacts/{id}`. E o upsert
  nunca manda `cadastro_guru: null` — mandar apagaria o que a importação já
  preencheu.

Quando a conta é criada (ou encontrada), `user_id` é gravado no comprador: é o
que faz a coluna **Conta** dizer a verdade daqui para frente.

`guru_resumir_compradores` passou a aceitar `p_comprador_id`. Sem o parâmetro
varre tudo (é o que a importação faz); com ele, recalcula um só — a versão sem
parâmetro reescreveria 2.000 linhas a cada venda que entra.

Gotcha registrado: a mesma pessoa tem dois contatos no Guru em ~30 casos
(recadastro). O casamento por e-mail achava os dois e o `update ... from`
escolhia qualquer um — 31 clientes ficaram com inscrição DEPOIS da própria
primeira compra. `guru_gravar_cadastro` agora agrega pelo **mínimo**.

### As RPCs do painel são de admin por dentro

`guru_listar_vendas`, `guru_opcoes_vendas`, `guru_resumo_produtos`,
`guru_numeros` e `guru_resumir_compradores` são `SECURITY DEFINER` — passam por
cima do RLS das tabelas. Enquanto estavam apenas concedidas a `authenticated`,
qualquer usuário logado do sistema lia a base inteira de clientes e vendas
chamando a RPC direto pelo PostgREST. Todas conferem
`calendario.has_role(auth.uid(), 'admin')` **dentro da função** e devolvem vazio
para quem não é admin (padrão de `calendario.suporte_tickets_admin`). Qualquer
RPC nova sobre `guru_*` nasce com essa linha.

## Ciclo de vida

| Evento | Decisão | Automático? |
|---|---|---|
| Venda aprovada, cliente novo | Cria conta, grava direito, aplica grupo, convida | sim |
| Boleto/Pix pendente | Registra e **não libera nada, não manda e-mail** | sim |
| Parcelado no cartão | Igual a venda aprovada — parcelamento **não é** recorrência | sim |
| Cliente já existe | **Migração**: não convida de novo, grava direito e recalcula | sim |
| Segunda compra / order bump | Acrescenta direito; grupo = maior prioridade entre os ativos | sim |
| Produto não mapeado | Bloqueia, abre pendência, avisa o cliente | mapeamento humano |
| Reembolso | Revoga aquele direito e recalcula; sem nenhum, vai para "Nenhum". **A conta nunca é apagada** | sim |
| Reembolso apenas solicitado | **Não revoga** — marca "em risco" e audita todo dia | revisão humana |
| Chargeback | Revoga na hora; recompra do mesmo documento não provisiona sozinha | revisão na recompra |
| Assinatura renovada | Estende o direito. Nunca encurta | sim |
| Renovação falhou | Carência de alguns dias; o corte é por rotina que lê o **estado atual**, não pelo evento | sim |
| Assinatura cancelada | Fim de ciclo mantém até a data; cancelamento imediato revoga | sim |
| E-mail novo, mesmo CPF | **Nunca** cria segunda conta nem reaponta login | revisão humana |
| Comprador é membro de equipe de outro buffet | Para: o grupo dele vem do dono, gravar ali não teria efeito. Duas ações — promover a dono próprio, ou vincular ao dono da equipe | revisão humana |
| Compra feita com outro e-mail | Ação "trocar o e-mail de acesso desta compra" — invalida o convite anterior e reemite | revisão humana |
| Status irrelevantes (abandono, recusa) | Grava e ignora — **respondendo 200** | sim |
| Guru desativou nosso webhook | Alerta imediato, por canal independente da VPS | sim |
| Admin trocou o grupo de um produto | Recalcula em massa os direitos ativos, com prévia ("N mudam: X sobem, Y descem") | confirmação do admin |

## Segredos

| Nome | Onde | Para quê |
|---|---|---|
| `GURU_ACCOUNT_TOKEN` | `guru-webhook` | Confere o `api_token` do corpo |
| `GURU_ACCOUNT_TOKEN_ANTERIOR` | `guru-webhook` | Permite rotação sem janela de falha |
| `GURU_URL_SLUG` ou header próprio | `guru-webhook` | Segredo do endpoint — qual dos dois depende do painel (ver pré-requisitos) |
| `GURU_USER_TOKEN` | **só** `guru-processador` | Conferência na API, backfill, catálogo. **Nunca na função pública** |
| `GURU_DOC_PEPPER` | ambas | Hash do CPF |
| `GURU_PROCESSADOR_SECRET` | ambas | Autentica o empurrão da fila |
| `RESEND_API_KEY` (ou equivalente) | `guru-processador` | E-mail de boas-vindas e alertas |
| `APP_URL` | `guru-processador` | Destino do link. Fixar o domínio real **antes** de ligar |

## Pré-requisitos que travam o desenho

Três respostas do painel do Guru sustentam pilares inteiros. Sem elas, não começa.

1. **Os status de `refunded` / `chargeback` / `canceled` estão marcados no
   webhook?** Se não estiverem, o acesso **nunca é revogado** e não há sintoma
   nenhum do nosso lado — a fila não fica parada, os eventos continuam chegando,
   a taxa de falha continua zero.
2. **O formulário aceita header customizado?** Se aceitar, usamos o padrão que a
   `agente-whatsapp` já usa (chave anônima no `Authorization` + segredo em header
   próprio) e **não abrimos função pública nenhuma**. Se não aceitar, é
   `verify_jwt = false` — e como o `supabase/config.toml` deste projeto tem só o
   `project_id`, hoje isso seria marcado no painel e ficaria fora do git.
3. **Existe token de API gerado, e quem tem permissão para gerar?** É um token
   *pessoal*: morre se a pessoa sair da empresa. Sem ele não há conferência da
   venda — e a conferência é a defesa principal (decisão 3). Erro de autorização
   da API tem que ser tratado como **permanente**, com alerta imediato, e existir
   uma degradação escrita (`guru_config.conferir_na_api`) — senão um token
   vencido para o provisionamento de todo mundo, em silêncio.

Depois: lista dos produtos ativos com o `internal_id` de cada um; quantos
webhooks o plano permite; se há assinatura recorrente; prazo de garantia por
produto; se o checkout tem campo personalizado de e-mail de acesso; e **um JSON
real** de venda aprovada e de reembolso, copiado da aba de atividades — é a única
forma de fechar as contradições da documentação antes de escrever o parser.

Não há sandbox: o teste ponta a ponta é compra real de valor mínimo, reembolsada
em seguida.

## Problemas comuns

**"Cliente pagou e não recebeu acesso."** Em `/admin` → aba Guru → Eventos,
buscar pelo e-mail dele. O que a linha mostra:

| Situação | O que fazer |
|---|---|
| Não aparece nada | O webhook não chegou. Conferir na aba de atividades do Guru se o POST saiu e com qual resposta |
| Situação "pendente" há minutos | O processador não rodou. Botão **Reprocessar** |
| Erro "produto não mapeado" | Aba Produtos → escolher o grupo → o botão de liberar mostra antes quantas vendas sobem e quantas já foram reembolsadas |
| Erro de identidade | Aba Pendências: o caso está lá, com as ações de um clique |
| Tudo verde, mas o cliente não achou o e-mail | Botão **Reenviar boas-vindas**. Se houver devolução, ela aparece na própria linha |

**"O cliente diz que a senha do Guru não funciona."** Não é a mesma conta
(decisão 9). Ele precisa do link do e-mail de boas-vindas para definir a senha do
Regra Mais.

**"As vendas pararam de chegar."** Conferir se o Guru desativou o webhook — ele
faz isso sozinho quando a taxa de falha do endpoint passa do limiar. Reativar
exige um administrador do Guru.

## O que fica para depois

**Fase 2 — nada se perde em silêncio.** `pg_cron` e `pg_net`; reconciliação nos
**dois** sentidos (não só "quem pagou e não tem acesso", também "quem tem acesso
e não pagou"); auditoria diária dos direitos ativos contra a API — chargeback
pode chegar três meses depois; alertas; sub-aba Pendências; ofertas e order bump;
disjuntor de volume; backfill dos alunos que já compraram; devolução de e-mail
abrindo pendência.

**Fase 3 — recorrência e polimento.** Assinaturas completas, **só se a Regra 3
vender recorrência pelo Guru**; rotina de catálogo (produto novo aparece na tela
antes da primeira venda); modo senha-do-telefone por produto, se for a decisão do
dono; expurgo do payload cru preservando dado de negócio e prova de aceite.

**Fora de escopo por enquanto:** SSO com o Guru (ver decisão 9) e vínculo
automático do telefone com o agente de WhatsApp — vínculo de identidade a partir
de dado de checkout precisa de confirmação humana, senão alguém acaba recebendo o
digest do buffet errado.

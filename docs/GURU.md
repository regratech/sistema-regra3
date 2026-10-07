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

> **Atualização de 16/09/2026: a aba Plataformas sai e o produto deixa de mandar.**
> Decisão do dono: fica só o que está em Configurações e o sistema não depende
> de ligar ou não o produto. O acesso de uma compra paga é o **grupo da oferta**
> (Configurações, Grupos de acesso, Ofertas) até o **vencimento da oferta** (fim
> do dia em Brasília; sem vencimento, sem prazo). Grupo, prazo em dias, "ligado"
> e "exige oferta mapeada" do produto não contam mais em lugar nenhum, nem os
> dias da oferta (migração `20260916120000_acesso_so_pela_oferta.sql`). Venda
> sem oferta não libera. Produto fora do catálogo não bloqueia: a linha em
> `guru_produtos` nasce sozinha quando a chave estrangeira pede. Produto nunca
> é apagado (o CASCADE levaria as ofertas junto). Acabou o prazo, acabou o
> acesso: o login barra e a sessão que estava aberta é encerrada
> (`20260916121000_status_de_acesso_vencido.sql`). Onde este documento fala em
> Plataformas, em produto ligado, em de-para de produto ou em grupo do produto,
> vale esta atualização. A venda parada por oferta sem grupo ou vencida volta
> sozinha para a fila quando a oferta ganha grupo ou muda de vencimento (ver
> [A venda parada volta para a fila](#a-venda-parada-volta-para-a-fila-16092026)).

> **Atualização de 06/10/2026: a validade da oferta é em dias, contada da compra.**
> Pedido do dono: "se a oferta X tem validade de 30 dias, e um usuário compra em
> um dia 1/10 ele terá acesso até dia 30/10, enquanto quem comprou no dia 2/10
> terá acesso até dia 31/10". A oferta tem **validade em dias**
> (`guru_ofertas.duracao_dias`, de 1 a 36500; vazia = sem prazo) e cada compra
> tem o seu fim: o dia da compra em Brasília é o primeiro dia e o acesso vale até
> o fim do último (23:59:59.999 de -03:00). A data da compra é
> `coalesce(confirmada_em, criada_em, importado_em)` da venda. A **data fixa**
> (`data_vencimento`) saiu da regra e da tela; as 2 ofertas que tinham data
> ficaram sem prazo até o dono digitar os dias. Os dias do produto continuam
> fora. A conta mora numa função só no banco (`guru_fim_da_compra`) e na mesma
> conta do `guru-processador` (`fimDaCompra`). Mudar os dias recalcula o fim
> de quem já comprou, cada um pela sua compra. Várias compras da mesma pessoa:
> o grupo vale até o fim mais distante (como já era). Migração
> `20261006230000_ofertas_validade_em_dias.sql`. Onde este documento fala em
> vencimento da oferta, vale esta atualização.
>
> A prévia da tela de Ofertas (`guru_oferta_salvar` com `p_simular`) passou a
> comparar o **vínculo de hoje** (`user_access_groups`) com o que a
> sincronização vai deixar: junta os direitos de todas as ofertas da conta com o
> mesmo grupo, não mexe em linha manual nem em membro de equipe. A conta que
> está sem o grupo apesar da compra (vínculo tirado à mão) entra em
> `contas_voltam_sem_vinculo` e a tela pede confirmação antes de devolver. O
> vermelho de "prazo acabado" conta só quem esta mudança corta
> (`compradores_prazo_acabado` menos `compradores_prazo_acabado_antes`).

## Como está montado

```
   Checkout do Guru — venda aprovada
        │ POST (segredo em header ou no path) + api_token no corpo
        ▼
   Edge Function `guru-webhook`         ── confere o segredo em tempo constante
        │ poda o payload, hash do CPF   ── responde 200 SEMPRE que o segredo confere
        ▼
   calendario.guru_eventos  (a fila — payload cru guardado antes de interpretar)
        │ empurrão do webhook (e da tela de Ofertas ao salvar): não há cron
        ▼
   Edge Function `guru-processador`  ──consulta──▶  API v2 do Guru
        │ service_role                                (a VERDADE da venda)
        ├──▶ guru_ofertas     oferta → grupo e vencimento (Configurações, Grupos de acesso)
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

  ⚠ **Não existe rotina periódica varrendo a fila.** O empurrão que a própria
  função de recepção dispara depois de gravar é o ÚNICO gatilho automático.
  Conferido em 14/09/2026: `pg_cron` está disponível mas **não instalada**
  (`installed_version` nula), não há workflow de CI e as funções publicadas batem
  com as pastas do repositório. Consequência prática: evento que cair em erro
  transitório recebe `proxima_em` com backoff, mas **não volta sozinho**, fica
  parado até outra venda empurrar a fila ou alguém chamar o processador à mão. O
  mesmo vale para `guru_destravar` (que existe e ninguém agenda). A venda que
  volta para a fila quando uma oferta ganha grupo ou muda de vencimento
  (16/09/2026) é a exceção: a tela de Ofertas (a tabela e o diálogo do grupo)
  chama o processador logo depois de salvar. Tudo isso vale para as duas
  plataformas, Guru e Kirvano.
- **`guru-processador`** é o cérebro: confere na API, resolve oferta → grupo,
  cria ou migra a conta, calcula o acesso e põe o e-mail na fila (não envia).
  Roda com `service_role` e a porta tem duas chaves: o segredo
  `GURU_PROCESSADOR_SECRET` no cabeçalho `x-guru-secret` (o webhook; é a única
  chave dos modos `testar`, `catalogo` e `destravar`) e o JWT de um admin, só
  no modo `processar` (a tela de Ofertas). O gateway exige JWT válido nas duas
  (a função não está em `supabase/config.toml`, então fica com `verify_jwt`
  ligado). O webhook manda a service key.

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
   **ignorado** se o grupo do produto tiver `crm`, `financeiro` ou `conversas`
   (as conversas de WhatsApp dos clientes, desde 30/09/2026).

6. **Produto não mapeado bloqueia** (03/09/2026). Venda de produto sem grupo
   definido não cria conta: cadastra o produto sozinho com grupo vazio, abre
   pendência, alerta o admin e manda ao cliente um "recebemos sua compra, seu
   acesso está sendo preparado". Mesma disciplina da tela de criar usuário, que
   já recusa cadastro sem grupo — cadastrar alguém sem decidir o que essa pessoa
   enxerga é dar a chave sem saber de qual porta.
   Desde 16/09/2026 a trava é da OFERTA: venda de oferta sem grupo não cria
   conta e abre pendência. O produto continua sendo cadastrado sozinho, mas só
   como catálogo (id e nome), sem papel nenhum no acesso.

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

> **Vencimento por oferta (15/09/2026, migração `20260915210000_ofertas_vencimento.sql`).**
> Pedido do dono: em Configurações, Grupos de acesso, subaba Ofertas, cada oferta
> tem **data de vencimento** digitada (o Guru e a Kirvano não têm
> data de oferta: a API do Guru só dá `created_at`/`updated_at` da oferta, e a
> Kirvano nem tem API de ofertas). O vencimento **corta o acesso de todo mundo que
> comprou a oferta**, não importa quando comprou, e vale até o fim do dia em
> Brasília. A data inicial chegou a entrar e saiu no mesmo dia; a lista ordena
> pela primeira venda paga (lançadas por último). O fim de uma venda é só o
> vencimento da oferta; sem vencimento, sem prazo. Até 16/09/2026 a precedência
> seguia com `duracao_dias` da oferta e depois do produto; a decisão do dono de
> 16/09/2026 tirou os dois (migração `20260916120000`).
> Desde 16/09/2026 a tabela grava na hora, sem botão Salvar: escolher a data ou o
> grupo pede a prévia (`guru_oferta_salvar` simulando) e, se ninguém com acesso
> hoje perde ou encurta e a data não está no passado, grava, recalcula o fim dos
> direitos da oferta e ressincroniza as contas, com Desfazer no aviso. Nos outros
> casos a prévia abre uma confirmação antes. Oferta já vencida não cria
> conta: o processador abre a pendência `oferta_vencida`. O vínculo que veio de
> compra passou a encurtar e a ficar gravado vencido; o manual só é ampliado por
> compra feita depois da última mudança dele.

2. **Data fim por vínculo, e quem manda é a OFERTA.** Desde 06/10/2026 é a
   validade da oferta em dias (`guru_ofertas.duracao_dias`), contada da compra
   de cada pessoa; a data fixa (`data_vencimento`) e os dias do produto não
   contam. Sem dias não há prazo. Venda sem oferta não libera, porque não tem
   onde ter grupo. Assim ofertas com prazos diferentes convivem no mesmo
   produto, cada uma com a sua validade.
   ⚠ Confirmar num POST real se `product.offer.id` vem sempre preenchido — a doc
   do Guru mostra o campo no exemplo e **não** na tabela de campos.

3. **Mudar o prazo vale para quem já comprou.** E isso é simples porque o Guru
   **nunca** nos diz a duração do acesso: ele manda status de venda, não
   configuração de produto (não existe evento de catálogo). A duração é dado
   NOSSO, digitado na tela. Ao salvar a oferta, o sistema recalcula a data fim
   de todos os vínculos dela, na hora e sem cron: desde 06/10/2026 a data fim de
   cada compra é a validade nova contada da data dessa compra. **Trava obrigatória:** a tela mostra o efeito antes de salvar ("37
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
| `guru_produtos` | Catálogo de produtos (id e nome). Desde 16/09/2026 grupo, prazo, "ligado" e "exige oferta" daqui não contam para acesso e nenhuma tela os edita; a linha nasce sozinha quando a oferta ou o direito pede e nunca é apagada |
| `guru_ofertas` | O que dá acesso: grupo e vencimento de cada oferta, editados em Configurações, Grupos de acesso, Ofertas |
| `guru_direitos` | Um por (usuário, produto, transação). Status, início, fim, até quando auditar |
| `guru_pendencias` | Só os casos ambíguos, com ação sugerida |
| `guru_envio_email` | Registro de envio com id do provedor. Índice único garante **um convite automático por pessoa** |
| `guru_conta` | Trava anti-corrida por comprador |
| `guru_config` | Linha única: tetos do disjuntor, modo seguro, conferir na API |

Funções: `guru_aplicar_grupo(user_id)` (maior prioridade entre os direitos ativos
e a base manual; sem nenhum, vai para "Nenhum" — **nunca apaga**) e
`guru_user_por_email(email)` (`SECURITY DEFINER`, lê `auth.users`).

Estado das extensões em 14/09/2026: `pg_net` está **instalada** (0.20.4) e
`pg_cron` **não está**. É por isso que a fila só anda quando o processador é
chamado (empurrão do webhook, tela de Ofertas ao salvar ou à mão) e não a cada
minuto.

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

> **Desde 16/09/2026 essas telas saíram do sistema** (decisão do dono: fica só o
> que está em Configurações). O endereço `/admin/guru` leva para Configurações,
> Clientes. Os dois parágrafos abaixo ficam como histórico. As pendências abertas
> pelo processador continuam em `guru_pendencias`, agora sem tela própria.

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
  **Superado em 17/09/2026:** ver [O convite sai sozinho](#o-convite-sai-sozinho-17092026).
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

## Kirvano, a segunda plataforma de venda

Desde 14/09/2026 a venda pode vir de duas plataformas. A compra do Kirvano entra
pelo MESMO caminho do Guru: mesma fila, mesmo processador, mesma conta e mesmos
direitos. Não há tabela nova, não há processador novo e não há fila de e-mail
própria. As tabelas continuam se chamando `guru_*` servindo as duas plataformas:
renomear seria migration grande (policies, funções, front e documentos) e o nome
passa a significar "o caminho da venda", não a plataforma.

```
   Checkout do Kirvano, compra aprovada
        │ POST com o segredo no fim da URL
        ▼
   Edge Function `kirvano-webhook`    ── confere o segredo em tempo constante
        │ normaliza para o formato    ── responde 200 sempre que o segredo confere
        │ do Guru
        ▼
   calendario.guru_eventos   (a MESMA fila, com a coluna `origem` = 'kirvano')
        │ empurrão imediato (e da tela de Ofertas ao salvar): não há cron
        ▼
   Edge Function `guru-processador`   ── pula a conferência na API do Guru
        │                                quando `origem` = 'kirvano'
        └──▶ daqui para frente é idêntico ao Guru
```

A ideia central, e é ela que faz a integração inteira ser pequena: o webhook
NORMALIZA o payload do Kirvano para o formato do Guru antes de gravar na fila.
Como o resto do caminho (`produtosDoEvento`, `registrarNaBase`,
`garantirProduto`, `resolverAcesso`, `guru_avancar_objeto`,
`guru_sincronizar_grupos`) lê o formato do Guru, ele continua funcionando sem uma
linha de mudança.

As decisões que não dependem de rede moram em `src/lib/kirvano.ts`, com teste em
`src/test/kirvano.test.ts`. O trecho entre as marcas `ESPELHO-KIRVANO` está
repetido dentro da Edge Function, porque o Deno não enxerga `src/`, e um teste
compara os dois textos para que ninguém mude um lado sem colar no outro.

### O que é captado, e o que não é

O dono pediu três campos, e três campos bastam para liberar acesso. Os demais
itens da tabela são identificadores, sem os quais a venda não tem chave nem data.

| Campo do Kirvano | Vira |
|---|---|
| `customer.name` | Nome do comprador |
| `customer.email` | E-mail, que é a chave de login (minúsculas, sem espaço) |
| `products[].name` | Nome do produto |
| `products[].id` | O de-para com o grupo de acesso, em `guru_produtos` |
| `sale_id` | Chave de idempotência, lápide e `origem_id` do direito |
| `checkout_id` | Só auditoria, para achar a venda no painel do Kirvano |
| `event` | Traduzido para o vocabulário de `calendario.guru_status` |
| `created_at` | Data da compra, e ela nunca fica nula |

**Nunca entram**, nem no banco nem no log: `customer.document` (o CPF),
`customer.phone_number`, o bloco `utm` inteiro, `payment`, `offer_id`,
`offer_name` e os preços. O Guru guarda o CPF como hash com pepper; aqui é mais
simples e mais seguro, o documento simplesmente não entra, e por isso o Kirvano
não precisa de `GURU_DOC_PEPPER`.

Consequência na tela Configurações, Clientes: a linha do Kirvano fica com
Inscrição, Telefone e Oferta em branco, e isso é esperado. Como todos os ramos de
ordenação da RPC usam `nulls last`, ordenar por Inscrição joga essas linhas para
o fim nas duas direções. A data da compra fica sempre preenchida justamente para
que a linha não suma da primeira página.

### As chaves levam prefixo

`guru_vendas.transacao_id` e a chave de `guru_objeto` são globais, sem espaço de
nome por plataforma: um id do Kirvano por acaso igual a um do Guru sobrescreveria
uma venda real no upsert, sem erro nenhum.

| Chave | Valor |
|---|---|
| `guru_vendas.transacao_id` | `kirvano:<sale_id>` |
| `guru_compradores.comprador_id` | O contato do Guru com o mesmo e-mail, se existir; senão `email:<e-mail>` |
| `guru_eventos.evento_chave` | `kirvano:<sale_id>:<status>:0` |
| `guru_objeto` | tipo `kirvano`, objeto `kirvano:<sale_id>` |
| `guru_produtos.produto_id` | `kirvano:<id do produto>` |
| `guru_direitos.origem` | `kirvano`, com `origem_id` `kirvano:<sale_id>` |

O status entra na chave do evento de propósito: o Kirvano manda o MESMO `sale_id`
no SALE_APPROVED e no SALE_REFUNDED, e sem o status o reembolso seria tratado
como duplicata e descartado com 200.

O comprador **não** leva prefixo, também de propósito: assim duas compras da
mesma pessoa caem numa linha só.

### Mesma pessoa nas duas plataformas: junta pelo e-mail

Decisão do dono em 14/09/2026. Antes, quem comprou no Guru e no Kirvano aparecia
como duas pessoas com o mesmo e-mail: a linha do Guru tem como chave o id de
contato (UUID) e a do Kirvano, que não tem id de contato, `email:<e-mail>`.
Migração `20260914130000_compradores_unidos_por_email.sql`.

- **Só a linha `email:` é fundida em outra.** Contato do Guru nunca é apagado nem
  perde venda: o `guru-importar` faz upsert pelo id de contato e recriaria a
  linha na rodada seguinte. Os e-mails repetidos entre contatos do próprio Guru
  (146 em 14/09/2026) ficam como estão.
- **Linha canônica**: o contato do Guru com aquele e-mail; havendo mais de um, o
  de `criado_em` mais antigo, com desempate por `comprador_id`. Sem contato do
  Guru, a própria `email:<e-mail>`. É o que `guru_comprador_por_email` devolve.
- **Venda sem id de contato** (Kirvano, ou Guru sem conferência): o processador e
  o importador perguntam `guru_comprador_por_email` antes de gravar. Se a pessoa
  já é contato do Guru, a venda entra nessa linha e o cadastro dela **não é
  sobrescrito**: só se preenche o que estiver vazio. O Kirvano não manda
  telefone, e o upsert de antes apagaria o telefone que o Guru gravou.
- **Venda do Guru com id de contato**: depois de gravar, o processador chama
  `guru_unir_compradores_por_email(e-mail)` para absorver uma linha `email:`
  antiga (quem comprou no Kirvano antes de virar contato do Guru). Ele chama a
  mesma função quando uma venda sem id de contato caiu num contato do Guru, para
  não deixar para trás uma linha `email:` que tenha sobrado de uma consulta que
  falhou. O importador chama a mesma função sem e-mail uma vez no fim de cada
  rodada que gravou compradores.
- **A fusão** move as vendas para a canônica (antes do delete, porque a chave
  estrangeira é `ON DELETE CASCADE`), preenche na canônica só o que está vazio
  (nome, telefone, `doc_hash`, `user_id`; `cadastro_guru` fica com o mais
  antigo), apaga a linha `email:` e recalcula o resumo. `user_id` diferente nos
  dois lados é conflito: fica o da canônica e o caso volta em
  `conflitos_detalhe`. Chamar de novo não faz nada.
- **Nada disso trava a liberação.** Falha nessas chamadas vai para o log e o
  cliente é liberado do mesmo jeito; a próxima fusão junta o que ficou separado.
- As duas funções são só do servidor (`service_role`).
- **Concorrência.** A fusão trava a canônica com `for no key update` (não barra
  quem grava venda nela) e a linha `email:` com `for update`. Duas fusões do
  mesmo e-mail ficam em fila. Se uma venda nova for gravada na chave `email:`
  no mesmo instante em que a fusão apaga essa linha, a gravação da venda falha
  pela chave estrangeira em vez de ficar órfã; isso só acontece se a pessoa
  virar contato do Guru entre a consulta e a gravação.

`user_access_groups.origem` continua gravando `guru` para as duas plataformas.
Ali a coluna significa "veio de uma compra": a PK é (user_id, group_id), então
quem tiver um direito de cada plataforma para o mesmo grupo não teria resposta
única. A plataforma de verdade fica onde ela é sempre inequívoca, em
`guru_vendas.origem` e em `guru_direitos.origem`.

### Não há importação de histórico do Kirvano

Decisão do dono em 14/09/2026: "vamos trabalhar com infos de agora em diante".
A base do Kirvano começa na primeira venda que chegar pelo webhook. As vendas
anteriores a isso não entram. Diferente do Guru, que teve a base histórica
trazida pela API, o Kirvano não tem API para venda antiga: a única forma seria
subir a planilha exportada do painel. Essa importação por planilha chegou a ser
escrita e foi retirada antes de ir ao ar. Nenhuma função dela existe no banco e
nenhuma venda antiga foi gravada. Quem comprou no Kirvano antes do webhook só
aparece nas listas se voltar a comprar.

### A tradução de status acontece na borda

O catálogo `calendario.guru_status` **não é tocado**. Motivo:
`guru_avancar_objeto` busca o status com `where s.status = v_status`, sem filtro
de origem, então `approved` existindo duas vezes faria o `select ... into` pegar
uma linha arbitrária e não levantar erro nenhum, usando o rank errado em
silêncio.

⚠ **PIX_EXPIRED e BANK_SLIP_EXPIRED viram `failed`, nunca `expired`.** No
catálogo `expired` é assinatura vencida e a ação dele é REVOGAR: um Pix que
venceu sem ninguém pagar passaria a cortar o acesso de quem já tinha.

Evento que o sistema não conhece não é traduzido: o processador abre pendência
`status_desconhecido` e manda para revisão. Ninguém é liberado e ninguém é
revogado por engano.

Nesta primeira etapa o painel do Kirvano marca **só SALE_APPROVED**. Reembolso e
chargeback ficam para uma segunda etapa: a tradução já está escrita e o catálogo
já manda revogar, mas enquanto os eventos não estiverem marcados no painel, um
reembolso no Kirvano não tira o acesso de ninguém.

### O risco que o Kirvano não cobre

No Guru, o que torna um POST forjado inofensivo não é o segredo, é a conferência
da venda em `GET /transactions/{id}` antes de liberar e antes de revogar (decisão
3). O Kirvano **não tem API de conferência documentada**, então para ele a única
defesa é o segredo no fim da URL. Quem descobrir esse segredo consegue criar
conta e direito mandando um POST. Três coisas seguram o estrago: o segredo é
longo e aleatório, nada é liberado enquanto a oferta não tiver grupo (desde
16/09/2026 o produto ligado não é mais freio) e nenhum e-mail sai. É um
degrau abaixo do Guru e foi aceito com essa ressalva.

### Passo a passo no painel do Kirvano

O lado do sistema é preparado antes: a Edge Function publicada com
`verify_jwt = false` e o segredo `KIRVANO_URL_SLUG` cadastrado. O dono recebe a
URL pronta para colar e não precisa mexer no Supabase.

1. Entre em **Integrações**, depois **Webhooks**. Em algumas versões do painel o
   menu se chama Extensões.
2. Clique em **Criar webhook**.
3. Em **Nome**, escreva Sistema Regra 3. Serve só para organização.
4. Em **URL do webhook**, cole a URL inteira, com o segredo no fim e sem
   acrescentar barra:
   `https://<projeto>.supabase.co/functions/v1/kirvano-webhook/<KIRVANO_URL_SLUG>`
5. Em **Token**, cole o mesmo segredo. Se a plataforma não deixar salvar com esse
   valor, pode deixar em branco: quem autentica de verdade é a URL.
6. Em **Produto**, escolha os produtos da escola que devem liberar acesso.
7. Em **Evento**, marque apenas **Compra aprovada** (SALE_APPROVED).
8. Salve e abra **Ver logs**, que é onde a plataforma mostra os eventos enviados.
9. Depois da primeira venda, confira Configurações, Clientes, onde a compra
   aparece com a coluna Origem dizendo Kirvano.
10. A oferta nasce **sem grupo** de propósito e a venda fica esperando. Em
    Configurações, Grupos de acesso, Ofertas, escolha o grupo de acesso (e o
    vencimento, se a oferta tiver prazo). Quem já comprou é liberado pelo
    aviãozinho em Configurações, Clientes. A partir daí toda venda daquela
    oferta libera sozinha. Não há chave de "ligar o produto" (saiu em
    16/09/2026).

Uma dúvida que só a primeira venda real responde: em qual cabeçalho HTTP o Token
viaja. A documentação não diz e não há assinatura HMAC documentada, então a
função varre os cabeçalhos comparando valores e registra no log apenas o NOME do
que casou, nunca o valor. Por isso essa camada é opcional: exigir um campo que
ninguém viu faria toda venda ser recusada com 401, em silêncio, com o cliente
pagando e não recebendo.

### O convite sai sozinho (17/09/2026)

Decisão do dono: "a partir de agora, quem tem grupo de acesso e comprar, quero
que receba o e-mail", sem mandar nada sozinho para quem já existe. O
processador continua sem mandar nada: ele deixa a linha em `guru_envio_email` e
a Edge Function **`email-fila`** manda (migração
`20260917130000_convite_da_compra`):

- só as compras feitas depois do corte `email_config.convites_desde` (nulo =
  desligado): compra anterior, renovação de assinatura e venda que já tinha
  evento antes do corte ficam paradas na tabela, sem e-mail
  (`email_compra_nova`);

- o agendador chama o modo `compras` de 5 em 5 minutos (e a rodada de hora em
  hora também manda os convites antes dos lotes);
- a linha só é pega 2 minutos depois da compra (o grupo é dado depois do
  convite ser anotado); conta ainda sem acesso é adiada de 15 em 15 minutos e
  barrada 24 horas depois da compra; acesso vencido barra na hora;
- o modelo sai pelo estado da conta na hora: sem senha, convite com link de
  recuperação (`tipo=convite`); com senha, aviso de acesso ampliado com o botão
  de entrar;
- não passa pela trava do envio em massa (`email_config.massa_liberada`), que
  continua valendo só para o envio para grupo;
- a cota é a do Resend, podendo usar a reserva dos e-mails de senha com uma
  sobra mínima (10 por dia, 100 no mês);
- quem já recebeu um e-mail de acesso depois da compra (aviãozinho, envio para
  grupo) não recebe o automático; membro de equipe também não;
- a auditoria (Configurações, E-mails, Enviados) grava com a origem
  "Automático do Guru ou da Kirvano" e `evento_id` `compra:<id da linha>`.

A seção abaixo descreve como era até 16/09/2026.

### Nenhum e-mail sai, para nenhuma das duas origens (até 16/09/2026)

Não foi preciso interruptor novo, e essa é a melhor parte do desenho: o Kirvano
entra no mesmo processador e herda a mesma garantia descrita em
[Provisiona sem avisar](#provisiona-sem-avisar-a-fila-de-e-mail-08092026). A
processadora apenas enfileira em `guru_envio_email` com `enviado_em` nulo, não
existe consumidor dessa fila, a única porta para o provedor é a `enviar-email`
(um e-mail por clique, com admin logado) e o botão que a chama está travado por
`ENVIO_LIBERADO = false`.

⚠ Dois caminhos que **ainda mandam e-mail de verdade** e não têm relação com
compra: o botão Novo usuário do painel (`criar-usuario`, que usa
`inviteUserByEmail`) e o "esqueci minha senha" da tela de login. Criar uma conta
à mão para testar o fluxo do Kirvano dispararia um e-mail real.

## A venda parada volta para a fila (16/09/2026)

Venda paga de oferta sem grupo não cria conta: o processador abre a pendência
`produto_nao_mapeado` e deixa o evento em `revisao`, que não volta sozinho.
Venda de oferta vencida faz o mesmo com a pendência `oferta_vencida`. No pedido
misto (o principal libera e o order bump não) o evento também fica em `revisao`
com a pendência aberta; o processador antigo o deixava `concluido`. Quem
devolvia esses eventos à fila era o botão de reprocessar da aba Plataformas, que
saiu.

Desde a migração `20260916120000_acesso_so_pela_oferta.sql` isso é automático:

- `guru_oferta_salvar` e `guru_ofertas_do_grupo_definir` chamam
  `guru_reenfileirar_por_oferta(p_ofertas text[])`, uma função interna sem
  grant para ninguém, com a lista das ofertas que mudaram e podem liberar:
  - o salvar passa a própria oferta, só gravando de verdade, com grupo ou
    vencimento diferente, com grupo e sem vencimento ou com vencimento no
    futuro. Tirar o grupo ou pôr vencimento no passado não devolve nada;
  - o diálogo do grupo passa as ofertas que entraram no grupo (vindas de outro,
    de nenhum, ou novas), só as que não venceram. A que só sai do grupo ou já
    estava nele não entra na lista.
- Ela devolve para `pendente` (com `proxima_em` agora e sem erro) o evento em
  `revisao` ou `concluido` (o pedido misto gravado pelo processador antigo) que
  tenha pendência aberta desses dois tipos e seja de uma das ofertas da lista.
  Também marca essas pendências como resolvidas, com quem resolveu e quando. O
  salvar da oferta devolve a quantidade na chave `reenfileiradas`; o diálogo do
  grupo continua devolvendo só o total de ofertas.
- Filtra pela oferta (revisão de 16/09/2026): sem o filtro, dar grupo a uma
  oferta devolvia todas as vendas paradas; cada gravação repetia a conferência
  na API do Guru e o vaivém das pendências. O evento é da oferta quando ela está
  na coluna `oferta_id`, em `product.offer.id` ou em `offer` de algum item de
  `items[]` do payload (texto; objeto com `id` também é aceito). A oferta do
  Kirvano é comparada com o prefixo `kirvano:`, como está gravada. O pedido
  misto volta inteiro e o processador reabre a pendência do que continuar sem
  grupo ou vencido. A pendência de um evento em outra situação (sendo
  processado, já na fila, ignorado) fica aberta.
- A lápide (`guru_objeto`) desses eventos recua um microssegundo. Sem isso
  `guru_avancar_objeto` veria o mesmo status com a mesma data, trataria como
  entrega atrasada e o evento terminaria `ignorado`, sem liberar ninguém (o
  reprocessar da aba antiga tinha esse defeito). Só recua quando o estado
  gravado é o do próprio evento e não há reembolso; a passada do processador
  grava a data de volta.

O que continua valendo:

- Não há cron: a fila só anda quando o processador é chamado. Por isso a tela
  de Ofertas (a tabela e o diálogo do grupo, por `processarVendasParadas`)
  chama o processador logo depois de salvar, com o JWT do admin. O processador
  aceita esse JWT só no modo `processar`; os outros modos continuam só com o
  segredo. Se essa chamada falhar, a venda devolvida espera a próxima venda ou
  uma chamada à mão.
- Reprocessar um evento regrava o `inicio` do direito com a hora da nova
  passada. O aviso de acesso ampliado entra na fila uma vez por evento (o
  processador confere se o evento já pôs e-mail na fila). A fila não envia nada
  sozinha. A conta que o próprio processador criou numa passada anterior
  sem o convite na fila recebe o convite no lugar do aviso de ampliado.
- A migração não devolve nada ao ser aplicada. As 6 vendas paradas de
  16/09/2026 voltam depois que o guru-processador novo for publicado, cada uma
  quando a oferta dela ganhar grupo, ou rodando
  `select calendario.guru_reenfileirar_por_oferta(array['<id da oferta>']);` no
  SQL do Supabase e chamando o processador em seguida.
- Se uma oferta mudar entre a migração e o processador novo, o processador
  antigo reabre a pendência (ele ainda exige produto ligado) e nada se perde.
- Ordem de publicação: migração, processador, telas. Com a ordem trocada
  (processador novo antes da migração), a sincronização antiga não dá o grupo e
  a venda fica em erro transitório, sem concluir, até o processador ser chamado
  de novo depois da migração. A tela nova depende do processador novo: o antigo
  só aceita o segredo e recusa o JWT do admin.

## Ciclo de vida

| Evento | Decisão | Automático? |
|---|---|---|
| Venda aprovada, cliente novo | Cria conta, grava direito, aplica grupo, convida | sim |
| Boleto/Pix pendente | Registra e **não libera nada, não manda e-mail** | sim |
| Parcelado no cartão | Igual a venda aprovada — parcelamento **não é** recorrência | sim |
| Cliente já existe | **Migração**: não convida de novo, grava direito e recalcula | sim |
| Segunda compra / order bump | Acrescenta direito; grupo = maior prioridade entre os ativos | sim |
| Oferta sem grupo (antes, "produto não mapeado") | Bloqueia e abre pendência; quando a oferta ganha grupo, a venda volta para a fila | grupo escolhido pelo admin em Configurações, Grupos de acesso, Ofertas; depois é automático |
| Compra fora da validade da oferta | Não cria conta nem dá acesso (pendência `oferta_vencida`); quem já tinha perde no fim do último dia da validade, contada da compra dele | sim |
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
| Admin trocou o grupo ou a validade de uma oferta | Recalcula os direitos dela (cada um pela sua compra) e ressincroniza as contas; a prévia pede confirmação quando alguém perde ou encurta o acesso; se a oferta ficou com grupo, a venda parada dela volta para a fila e o processador decide venda a venda | confirmação do admin |

## Segredos

| Nome | Onde | Para quê |
|---|---|---|
| `GURU_ACCOUNT_TOKEN` | `guru-webhook` | Confere o `api_token` do corpo |
| `GURU_ACCOUNT_TOKEN_ANTERIOR` | `guru-webhook` | Permite rotação sem janela de falha |
| `GURU_URL_SLUG` ou header próprio | `guru-webhook` | Segredo do endpoint — qual dos dois depende do painel (ver pré-requisitos) |
| `GURU_USER_TOKEN` | **só** `guru-processador` | Conferência na API, backfill, catálogo. **Nunca na função pública** |
| `GURU_DOC_PEPPER` | ambas | Hash do CPF |
| `GURU_PROCESSADOR_SECRET` | ambas | Autentica o empurrão da fila e é a única chave dos modos `testar`, `catalogo` e `destravar`. A tela entra só no modo `processar`, com o JWT do admin |
| `RESEND_API_KEY` (ou equivalente) | `guru-processador` | E-mail de boas-vindas e alertas |
| `APP_URL` | `guru-processador` | Destino do link. Fixar o domínio real **antes** de ligar |
| `KIRVANO_URL_SLUG` | `kirvano-webhook` | **Obrigatório.** O segredo no fim da URL colada no painel do Kirvano. Sem ele a função devolve 503 e não grava nada |
| `KIRVANO_TOKEN` | `kirvano-webhook` | Opcional. O mesmo valor colado no campo Token do painel. Em branco, quem autentica é a URL |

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

## Ofertas antes da venda (05/10/2026)

Pedido do dono: a oferta nova do Guru e do Kirvano aparece em Configurações,
Grupos de acesso, Ofertas ANTES da primeira venda, para ele escolher o grupo e o
vencimento antes de abrir as vendas. Até aqui a aba saía só de `guru_vendas`.
Peças: migração `20261005200000_ofertas_antes_da_venda.sql` (e o ROLLBACK ao
lado), Edge Function `guru-ofertas`, agendador em
`supabase/agendador/guru-ofertas.sql` e, na tela, `BotaoAtualizarOfertas` e
`OfertaKirvanoDialog`.

**Como funciona**

- O catálogo (`guru_ofertas_do_catalogo`) junta as vendas com as linhas de
  `guru_ofertas` que ainda não venderam. A sem venda aparece se está ativa e, se
  veio da busca no Guru, foi CRIADA lá nos últimos 60 dias. Com grupo ou
  vencimento ela aparece sempre (o diálogo do grupo depende disso).
- A data de ALTERAÇÃO do Guru não decide nada (migrações 20261006170000 e
  20261006180000, decisão do dono de 06/10/2026): a API devolve o `updated_at`
  da oferta como o instante da consulta. Com ela contando, as 71 ofertas ativas
  sem venda viravam "Nova" e cada rodada regravava 300 linhas. Ela só é gravada
  quando a oferta entra, como informação.
- Guru: a `guru-ofertas` lê `GET /products` e `/products/{id}/offers` (cerca de
  141 chamadas por rodada, no máximo 240 por minuto, respeitando o 429) e grava
  pela RPC `guru_ofertas_sincronizar`. Ela só mexe em nome, ativa, datas da
  plataforma, valor e link do checkout: nunca em grupo, vencimento, dias,
  prioridade nem no produto de oferta existente. Linha sem grupo não dá acesso a
  ninguém.
- A oferta que sumiu da listagem só é desativada com leitura completa, só no
  produto que veio com pelo menos uma oferta e só se alguma oferta lida casou com
  venda. Uma leitura completa em que nenhuma oferta casa com venda não grava nada.
- Kirvano não tem API de ofertas. Em "Adicionar oferta do Kirvano" o dono cola o
  link `pay.kirvano.com/<uuid>`; a função lê o produto, o preço e os order bumps
  (o JSON do checkout, com a página pública como plano B) e a tela grava pela RPC
  `guru_oferta_kirvano_adicionar`. Sem leitura, o dono escolhe um produto do
  Kirvano que o sistema já conhece; sem produto nada é gravado. Só a oferta que
  entrou pelo link e nunca vendeu pode ser removida.
- "Tem venda" (`guru_ofertas_com_venda`) olha `guru_vendas`, os eventos (inclusive
  `items[].offer`, que é como o order bump do Kirvano chega), `guru_direitos` e as
  pendências abertas. Por isso o bump `kirvano:50db6f54` aparece como "vendida
  como order bump" e não como sem vendas.
- Selo "Nova": sem venda, ativa e criada nos últimos 30 dias, em dia de
  Brasília. É a mesma conta de `guru_oferta_nova`, que decide as "ofertas
  novas" do aviso do botão Atualizar ofertas: o aviso só nomeia o que a tela marca
  e põe no topo.

**Agendador.** `cron.schedule('guru-ofertas', '9-59/10 * * * *', ...)`, um POST
com o cabeçalho `x-ofertas-secret`. A função precisa estar publicada com
`verify_jwt = false`: o MCP `deploy_edge_function` não lê o `config.toml` e liga o
`verify_jwt` se ninguém mandar desligar. O botão da tela manda o JWT do admin.
Uma busca por vez (trava de 3 minutos em `guru_ofertas_sincronizacao`); a última
falha aparece no triângulo ao lado do botão. O roteiro completo da publicação,
com o ensaio que não grava nada, está no cabeçalho do arquivo do agendador.

**Segredos.** No Vault: `guru_ofertas_url` (o endereço da função) e
`guru_ofertas_secret` (aleatório, nasce dentro do bloco B e ninguém precisa ver).
A função confere o cabeçalho pela RPC `guru_ofertas_segredo_confere`, que só o
`service_role` executa. Nenhum segredo de ambiente novo: ela usa os que já
existem (`GURU_API_TOKEN`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`).

**Como desligar.**

| Quero | Faço |
|---|---|
| Parar a busca automática | `select cron.unschedule('guru-ofertas');` (bloco E). O botão Atualizar ofertas continua |
| Tirar os segredos | `delete from vault.secrets where name in ('guru_ofertas_url', 'guru_ofertas_secret');`, só depois de parar o agendador |
| Desfazer tudo | bloco E, depois o `ROLLBACK-20261005200000_ofertas_antes_da_venda.sql`, depois voltar o site. O ROLLBACK apaga só as linhas da busca ou do link sem grupo, sem vencimento e sem venda; as configuradas ficam e o catálogo antigo as mostra no fim, com 0 vendas |

**Quando a rodada do agendador falha** (resposta em `net._http_response`):
401 sem o campo `erro` é o gateway (função publicada com `verify_jwt` ligado);
401 com `{"erro":"Não autorizado."}` é o segredo diferente do Vault; 503 é o
segredo que falta no Vault; `guru_recusou` é o token do Guru; "não casaram com
nenhuma venda" quer dizer que os ids da API não batem com os das vendas, e nada
foi gravado.

## Problemas comuns

**"Cliente pagou e não recebeu acesso."** Desde 16/09/2026 a aba Plataformas
não existe mais. Em Configurações, Clientes, buscar pelo e-mail dele: a compra
aparece ali e a prévia do aviãozinho diz o motivo.

| Situação | O que fazer |
|---|---|
| Não aparece nada | O webhook não chegou. Conferir na aba de atividades do Guru (ou em Ver logs, no Kirvano) se o POST saiu e com qual resposta |
| A oferta está sem grupo | Configurações, Grupos de acesso, Ofertas: escolher o grupo. A venda parada volta sozinha para a fila e a própria tela chama o processador, que cria a conta. Se a tela avisar que não foi possível processar agora, a venda anda na próxima venda ou com o processador chamado à mão |
| A validade acabou | É a regra: acabou o prazo, acabou o acesso. Para dar mais tempo, aumentar a validade da oferta (vale para todos que compraram, cada um contado da sua compra; a venda parada volta para a fila) ou dar acesso manual à pessoa |
| Evento parado, com erro ou com pendência de identidade | Não há mais tela para isso: ver `guru_eventos` e `guru_pendencias` no banco. O de oferta sem grupo ou vencida volta sozinho quando a oferta muda |
| Tudo certo, mas o cliente não achou o e-mail | Reenviar pelo aviãozinho em Configurações, Clientes. Se o endereço devolveu, a prévia do aviãozinho mostra o endereço bloqueado |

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
vender recorrência pelo Guru**; modo senha-do-telefone por produto, se for a decisão do
dono; expurgo do payload cru preservando dado de negócio e prova de aceite.

**Fora de escopo por enquanto:** SSO com o Guru (ver decisão 9) e vínculo
automático do telefone com o agente de WhatsApp — vínculo de identidade a partir
de dado de checkout precisa de confirmação humana, senão alguém acaba recebendo o
digest do buffet errado.

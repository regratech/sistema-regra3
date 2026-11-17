# Encomendas dentro do Regra+ — desenho

Data: 17/11/2026. Pedido da dona da Regra 3 nesta data. Aprovações dela estão marcadas como **decisão da dona**; o
resto é proposta nossa, marcada como **nossa escolha**.

## 1. O que é e por quê

Hoje existem dois sistemas separados:

- **Regra+** (`C:\dev\sistema-regra3`, GitHub `regratech/sistema-regra3`, ramo `master`, no ar em
  `regramais.regra3.com.br`, Supabase `gfda…`): o sistema de gestão dos buffets clientes da Regra 3.
- **Encomendas** (`C:\Users\regra\Downloads\encomendas\sistema`, GitHub `regratech/encomendas-natal`, ramo `main`, no ar
  em `menu.festasalva.com.br`, Supabase `rsop…`): as encomendas de Natal — vitrine pública para os compradores de cada
  loja (`/<endereço-da-loja>`), área do ADM da loja (`/adm`), telas da cozinha e do entregador, e a Administração geral
  da dona da plataforma (`/adm/geral`: Lojas, Avisos, Modelos).

**Decisão da dona:** as Encomendas passam a fazer parte do Regra+, numa **aba nova** do menu. Quem usa o Regra+ entra
nas Encomendas pelo Regra+, **com o mesmo endereço e a mesma senha**. No fim, vira **um sistema só, com um banco só**
(telas e dados no Regra+), com **as cores do Regra+**. Feito **passo a passo, para nada ser perdido**.

Fatos que ela confirmou:
- **Todas** as lojas que usam as Encomendas são clientes do Regra+.
- Produtos e receitas das Encomendas ficam **separados** dos do Regra+ (Produtos/Receitas/Precificação do Regra+ não
  mudam; os das Encomendas só aparecem na aba Encomendas).
- A vitrine continua **pública, no mesmo endereço** `menu.festasalva.com.br/<loja>`; o comprador não é usuário do Regra+
  e não enxerga o sistema.
- **A vitrine e os compradores só mudam depois do Natal (janeiro de 2027).** Agora é a época de maior venda.

## 2. Metas, não-metas, anti-metas

Metas
- Etapa 1 (agora): a área de administrar das Encomendas funcionando dentro do Regra+, com login do Regra+ e visual do
  Regra+; a Administração geral dentro do `/admin` do Regra+.
- Etapa 2 (janeiro): dados, arquivos, vitrine e compradores no Regra+; o sistema antigo desligado.

Não-metas
- Juntar produtos/receitas/insumos das Encomendas com os do Regra+.
- Mudar regras de negócio das Encomendas (preço, ficha, compras, estoque, frete, cupons, avaliações, avisos): as telas
  mudam de casa e de cor, o comportamento fica o mesmo.
- Mexer nas telas da cozinha e do entregador na Etapa 1 (continuam no sistema antigo, com a entrada de hoje).

Anti-metas (seria fracasso mesmo funcionando)
- Perder ou duplicar qualquer pedido, cliente, foto ou número de pedido.
- Qualquer parada ou mudança na vitrine antes de janeiro.
- O comprador enxergar o Regra+, aparecer na lista de clientes do Regra+ ou ganhar uma "empresa" no Regra+.
- Ter, por algum tempo, dois lugares onde o mesmo dado é gravado (duas verdades).

## 3. Restrições

- Regra+: convenções do `CLAUDE.md` (InfoDica, FiltroDropdown, título só no cabeçalho, página `max-w-7xl px-4 md:px-8`
  sem `mx-auto`, sem `<h1>` no corpo); aba nova segue `docs/GRUPOS-DE-ACESSO.md` (chave em `src/lib/permissoes.ts`,
  rota com `feature=`, item no `NAV` da `Sidebar`, título em `src/lib/page-title.ts`).
- Regra+: migrações aplicadas **à mão pela dona** (padrão do repositório: bloco `do $pre$`, `lock_timeout`, arquivo de
  `ROLLBACK-*`). Publicação no Vercel a cada push no `master`, **só com o ok dela**.
- Encomendas: o servidor (Hono) é a única porta para os dados (RLS sem políticas, só `service_role`). Migrações também
  aplicadas por ela. Publicação a cada push no `main`, só com o ok dela.
- Nunca colar chaves no chat; chaves só no Vercel e em `.env` fora do git. Testes nunca leem nem gravam dados reais.
- Textos novos que aparecem na tela vão para a aprovação dela antes de publicar; nada de inventar textos ou preços.
- Ela quer **prévia visual** (fotos da tela) antes de cada tela nova.
- Toda mudança que vale para uma loja vale para todas (perguntar se surgir dúvida).

## 4. Caminhos considerados

1. **Encaixar o sistema atual dentro do Regra+** (moldura dentro da aba; login do Regra+ abre a sessão das Encomendas).
   Rápido e sem risco, mas por dentro fica a cara das Encomendas e continua havendo dois sistemas.
2. **Reescrever as telas no Regra+ usando o banco atual das Encomendas** para sempre. Cara do Regra+, mas dois bancos
   para sempre.
3. **Mudar tudo, telas e dados, para o Regra+.** Um sistema e um banco só. Mais longo e mais arriscado.

**Decisão da dona: caminho 3, em etapas**, com as cores do Regra+, e a vitrine depois do Natal.
**Nossa escolha** para cumprir o "nada perdido": a Etapa 1 é, na prática, o caminho 2 como degrau — as telas já nascem
no Regra+, mas leem e gravam no lugar onde os dados estão hoje (o servidor das Encomendas), porque a vitrine continua
gravando pedidos lá até janeiro. A mudança dos dados acontece de uma vez só, na Etapa 2, junto com a vitrine. Assim
nunca há duas verdades.

## 5. Etapa 1 (agora): administrar dentro do Regra+

### 5.1 Entrar pelo Regra+ (ponte de login)

- **Nossa escolha:** o Regra+ manda, em cada chamada às Encomendas, o token de acesso do Supabase do Regra+ (o do usuário
  logado). O servidor das Encomendas confere esse token no projeto do Regra+ (`gfda…`) e descobre quem é.
- Uma tabela nova no banco das Encomendas, **`vinculos_do_regramais`**, liga a conta do Regra+ à loja:
  `regramais_dono_id` (o `owner_id` do buffet no Regra+) → `buffet_id` das Encomendas. Membro da equipe do Regra+ entra
  pela loja do dono dele (`calendario.meu_dono_id()`).
- Quem cria o vínculo: a dona, numa tela nova no `/admin` do Regra+ (escolhe o buffet do Regra+ e a loja das
  Encomendas). As lojas de hoje são ligadas uma a uma por ela.
- **Nossa escolha:** um para um — cada buffet do Regra+ tem no máximo uma loja, e cada loja no máximo um buffet (chaves
  únicas nos dois lados; a aba não tem seletor de loja). A loja Regra 3 (`…0001`, a de testes) fica ligada à conta da
  dona no Regra+.
- **Nossa escolha:** a dona da plataforma é reconhecida por uma **lista própria de contas do Regra+**
  (`administradores_da_plataforma_no_regramais`, com o id do usuário no projeto `gfda…`), preenchida à mão no painel do
  Supabase, como a lista de hoje. Ser admin do Regra+ **não basta** (pode haver outras pessoas da equipe Regra 3 como
  admin). A tabela `administradores_da_plataforma` de hoje continua valendo para o login antigo.
- Bloqueios (**decisão da dona**): buffet bloqueado no Regra+ (situação `bloqueado: 'buffet'`), membro bloqueado
  (`'membro'`) ou grupo de acesso sem a chave `encomendas` → **só a aba Encomendas fica bloqueada**; a vitrine da loja
  continua vendendo normalmente. O servidor das Encomendas confere isso a cada chamada vinda do Regra+ (lendo
  `meu_acesso()` do Regra+ com o token do próprio usuário, ou equivalente), não só o vínculo.
- Papel dentro das Encomendas (**decisão da dona**):
  - dono do buffet, membro **editor** ou **admin da equipe** → ADM da loja (mexe em tudo);
  - membro de **leitura** → só olha (papel novo "leitura" no `server/politica.ts`: só métodos de ler);
  - **admin do Regra+** (`calendario.has_role('admin')`) que também está em `administradores_da_plataforma` → dona da
    plataforma (Administração geral).
- Mudança no servidor das Encomendas (backend, autorizada pela aprovação deste desenho): verificar o token do Regra+,
  CORS só para `regramais.regra3.com.br` (e o endereço de teste), a tabela de vínculo e o papel de leitura. O login de
  hoje (cookie) continua funcionando para a vitrine, a cozinha e o entregador.
- Quem vê a aba: **decisão da dona** — pelo **grupo de acesso** do Regra+ (chave nova `encomendas` em
  `src/lib/permissoes.ts`); ela marca nos grupos. Buffet com a aba liberada mas sem vínculo vê um aviso
  (texto para ela aprovar) em vez das telas.

### 5.2 As telas na aba Encomendas

- Rotas do Regra+ debaixo de `/encomendas/*` (nossa escolha; não colide com `/produtos/*` nem com o tipo de operação
  "Encomenda" que já existe em `calendario.operacao_tipos`). Grupo novo "Encomendas" no `NAV`.
- Código novo em `src/encomendas/` no Regra+:
  - `dominio/`: cópia de `src/dominio/*` das Encomendas (TypeScript puro, ~11 mil linhas), sem mudança de regra;
  - `dados/`: o cliente das chamadas (`/api/repositorio`, `/api/midia/*`, etc.) trazido de `src/dados/remotos.ts`, com o
    token do Regra+ no lugar do cookie;
  - `telas/`: as telas do ADM refeitas com os componentes e as cores do Regra+ (shadcn de `src/components/ui`, tokens
    de `src/index.css`, fontes Archivo/Inter), seguindo o `CLAUDE.md` do Regra+.
- O que entra, em ordem de publicação (cada grupo é publicado com o ok dela, depois da prévia):
  1. Vínculo + aba vazia + tela do `/admin` para ligar buffet ↔ loja.
  2. **Pedidos** (lista, detalhe, comanda, entregas, avaliações).
  3. **Produção, Compras** (lista de compras) e a visão da cozinha que hoje fica no ADM.
  4. **Produtos e Embalagens**.
  5. **Receitas, Insumos** (com a contagem de estoque e o "Não uso") e **Preparos**.
  6. **Nossos modelos** (copiar da biblioteca) e **Caixa de entrada / Avisos** da loja.
  7. **Configurações** da loja (informações, avaliações ligadas/desligadas, PIX, frete, cupons, identidade da vitrine,
     acessos, notificações) e **Relatório**.
  8. **Administração geral** no `/admin` do Regra+: abas novas **Lojas**, **Avisos** e **Modelos** (a biblioteca
     "Modelos festa salva"), visíveis só para o admin do Regra+.
  9. O endereço antigo `menu.festasalva.com.br/adm` passa a levar para `regramais.regra3.com.br/encomendas`, quando
     tudo acima estiver conferido por ela. **Antes deste passo (decisão da dona):** levantamos, loja por loja, quem é
     ADM nas Encomendas e não está na equipe daquele buffet no Regra+; ela adiciona essas pessoas à equipe como
     **editor** (não há limite de pessoas na equipe). Só depois o endereço antigo é desviado.
- **Nossa escolha:** o `/adm` antigo fica **igual, sem esconder nada**, até o passo 9; as telas já trazidas existem nos
  dois lugares, gravando no mesmo servidor (não há duas verdades). Pedidos de mudança nessas telas são feitos só no
  Regra+; o antigo recebe só correções de erro.
- **Nossa escolha:** a tela de "acessos" no Regra+ cria só as contas da **cozinha** e do **entregador** (que continuam
  no sistema antigo até janeiro); os ADMs passam a vir da equipe do Regra+.
- **Nossa escolha:** prévias e testes do Regra+ usam um servidor local das Encomendas com dados de mentira (o modo
  `previa` que já existe), nunca dados reais.
- Os testes de cada tela vêm junto (mesma cobertura dos testes de hoje das Encomendas, no estilo do Regra+:
  `src/test/encomendas-*.test.tsx`).

## 6. Etapa 2 (janeiro de 2027): dados, arquivos e vitrine

Só o esboço; terá **desenho próprio** em janeiro, aprovado por ela antes.

- Banco: um schema novo **`encomendas`** no Supabase do Regra+, com as mesmas tabelas de hoje (mesma forma: `buffet_id`,
  `id`, `ordem`, `dados json`), para os cálculos e as regras irem sem reescrever. A cópia leva pedidos, contas,
  produtos, receitas, insumos, embalagens, configurações, avisos, cupons, avaliações, a biblioteca e o contador do
  número do pedido (com o piso de 5400).
- Arquivos: as fotos, logos, comprovantes e anexos vão do bucket `arquivos` para um bucket do Regra+.
- Conferência: contagem e comparação registro a registro entre os dois bancos antes de virar.
- Compradores: um tipo separado de pessoa no Regra+, que não vira buffet (ajustar `calendario.handle_new_user`, as listas
  do admin, `meu_acesso`, `ProtectedRoute`); entrada com Google só para eles; as senhas atuais dos compradores levadas
  junto, se possível, ou um link para criar senha nova.
- Vitrine: `menu.festasalva.com.br` passa a apontar para o Regra+, com os mesmos endereços de loja, o
  `/acompanhar/:id` e os links já enviados aos compradores funcionando.
- Cozinha e entregador entram no Regra+.
- Durante a virada: pausar o apagamento automático diário (cron) das lojas em exclusão; janela curta com a vitrine
  fechada, avisada antes.
- Por último: o sistema antigo fica só para consulta por um tempo e depois é desligado.

## 7. O que fica para quem constrói

- Como o Regra+ chega ao servidor das Encomendas na Etapa 1 (chamada direta com CORS ou um repasse pelo próprio Vercel
  do Regra+), desde que o token do Regra+ nunca fique guardado fora da memória do navegador e o cookie de hoje continue
  valendo para a vitrine.
- Como verificar o token do Regra+ no servidor (chave pública do projeto ou `auth.getUser` no projeto do Regra+).
- A divisão fina das telas em componentes do Regra+ e o nome exato de cada rota debaixo de `/encomendas`.
- O formato da tela de vínculo no `/admin` (dentro do padrão das abas do `/admin`).

## 8. Riscos conhecidos

- O servidor das Encomendas passa a aceitar dois jeitos de entrar; um erro na ponte pode abrir uma loja para a conta
  errada. Mitigação: o vínculo só é criado pela dona; testes de servidor para "conta sem vínculo", "vínculo de outra
  loja", "token vencido" e "membro de leitura tentando gravar".
- Duas bases de código ao mesmo tempo até janeiro: cada pedido de mudança nas telas já trazidas é feito só no Regra+; o
  sistema antigo recebe só correções.
- A Etapa 2 depende de copiar contas do Supabase Auth entre projetos; ver no desenho de janeiro.

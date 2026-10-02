# Grupos de acesso

O administrador decide **o que cada tipo de cliente enxerga** no sistema. Ele
cria grupos ("Organização 2026" e quantas variações quiser), marca as
funcionalidades de cada grupo e coloca cada buffet num deles.

## Os três níveis de permissão (não confundir)

| Nível | Onde mora | Responde a |
|---|---|---|
| Admin × usuário | `calendario.user_roles` | é da Regra 3 ou é cliente? |
| **Grupo de acesso** | `calendario.access_groups` | **quais telas o cliente enxerga** |
| Papel na equipe | `calendario.members.permissions.role` | o que a pessoa faz nas telas que enxerga |

O grupo é do **dono** (buffet). Os membros da equipe herdam o grupo do dono e,
dentro do que ele libera, o papel (leitura / editor / admin da equipe) continua
mandando. Quem nunca foi classificado cai no grupo marcado como padrão — hoje
"Todos", e é por isso que a mudança não alterou nada para quem já usava.

## Como está montado

```
Tela /admin → aba "Grupos de acesso"       calendario.access_groups
   cria grupos e marca funcionalidades  ──▶   (features text[])
                                                    ▲
Tela /admin → aba "Usuários"                        │
   escolhe o grupo de cada buffet ──▶ calendario.user_access_groups

App:  useAcesso()  ──rpc──▶  calendario.meu_acesso()   → esconde menu e barra rota
RLS:  policies do CRM ──▶ calendario.tem_funcionalidade('crm') → barra o dado
```

Duas decisões importantes:

1. **O vínculo não fica em `profiles`.** A policy `profiles_own` deixa o usuário
   escrever no próprio perfil — um campo de permissão ali seria auto-promoção na
   mão do cliente. Por isso existe `user_access_groups`, com escrita só para
   admin. (Testado: o usuário comum recebe *"new row violates row-level security
   policy"* ao tentar criar grupo ou trocar o próprio.)
2. **Esconder o menu não é proteção.** A API do Supabase continua respondendo a
   quem chamar direto. Para o CRM — o módulo com dado separável — o bloqueio é
   de banco: `private.current_empresa_id()` e `public.minha_empresa()` devolvem
   NULL sem a funcionalidade `crm`, e todas as policies do módulo se apoiam
   nessas funções. Campanhas e ações são gate de navegação apenas: são o dado do
   próprio buffet, que ele já pode ler de qualquer forma.

## Funcionalidades disponíveis

O catálogo vive em [`src/lib/permissoes.ts`](../src/lib/permissoes.ts), porque
cada chave corresponde a uma tela existente. O banco guarda só as chaves
escolhidas em cada grupo.

| Chave | Tela |
|---|---|
| `eventos` | Calendário (`/eventos`), dentro de "Ações de Vendas" |
| `proximas_acoes` | Próximas Ações (`/proximas-acoes`) |
| `operacoes` | Operações (`/operacoes`), dentro de "Gerenciar Eventos" |
| `operacoes_acoes` | Próximas Ações das operações (`/operacoes-acoes`) |
| `crm` | Comercial e cadastros: o grupo Comercial (`/comercial/funil`) e o grupo Cadastros (`/cadastros/clientes`, fornecedores, parceiros, equipe). **Também bloqueado no RLS.** Os endereços antigos `/crm/...` seguem para os novos |
| `solucoes` | Soluções Regra 3 (`/nossas-solucoes`) |
| `meus_dados` | Meus Dados (`/meus-dados`) |
| `equipe` | Minha Equipe (`/configuracoes`) |
| `assistente` | Botão do assistente de suporte |

**Para acrescentar uma funcionalidade nova:** inclua a chave em
`FUNCIONALIDADES` (com a rota), marque a rota com
`<ProtectedRoute feature="...">` em `src/App.tsx` e, se houver item de menu,
declare a `feature` no `NAV` da `Sidebar`. A tela do admin monta os checkboxes
sozinha a partir do catálogo. Se a funcionalidade tiver dado próprio que precise
ficar inacessível pela API, adicione `calendario.tem_funcionalidade('chave')` nas
policies dela.

## Criar um cliente novo

**Configurações → Usuários → "Novo usuário"**: nome do buffet, e-mail e grupo de
acesso. O grupo é obrigatório — a tela não deixa salvar sem escolher, e a Edge
Function `criar-usuario` recusa a requisição sem ele. É de propósito: cadastrar
alguém sem decidir o que essa pessoa enxerga é como dar a chave sem saber de
qual porta.

Não existe campo de senha. A conta é criada por convite
(`auth.admin.inviteUserByEmail`), e a pessoa recebe um **e-mail de boas-vindas**
com um link que abre `/redefinir-senha` — a mesma tela da recuperação, com o
texto ajustado para primeiro acesso (o link do convite traz `type=invite`, e é
isso que a página lê). Ela escolhe a senha e entra.

Quem quiser reenviar: o ícone de envelope na linha do usuário manda um e-mail de
recuperação, que serve igual para quem ainda não definiu senha.

Configuração necessária no Supabase (uma vez):

- **Authentication → Email Templates → "Invite user"**: colar
  [`supabase/emails/convite-boas-vindas.html`](../supabase/emails/convite-boas-vindas.html).
  Sem isso sai o texto padrão em inglês do Supabase ("You've been invited").
- **Authentication → URL Configuration → Redirect URLs**: precisa conter
  `https://regramais.regra3.com.br/**` (a mesma da recuperação de senha).
  A função nunca manda um cliente para `localhost`: só aceita `redirect_to`
  em `https://`, senão usa `APP_URL` (segredo da função, default
  `https://regramais.regra3.com.br`) + `/redefinir-senha`.
- A logo dos e-mails é carregada de `https://regramais.regra3.com.br/logo-regra3.png`
  — o arquivo é `public/logo-regra3.png` e só existe nessa URL **depois do
  deploy**. Antes disso o e-mail chega sem a imagem (mostra o texto alternativo).
- **SMTP próprio ligado** (ver [EMAIL-ACTIVECAMPAIGN.md](./EMAIL-ACTIVECAMPAIGN.md)).
  Sem SMTP, o Supabase usa o remetente interno, que só entrega para e-mails da
  equipe do projeto e tem limite de poucas mensagens por hora — o convite
  simplesmente não chega no cliente.

O contato também é sincronizado no ActiveCampaign com a tag **`novo-buffet`** —
diferente da `novo-usuario` usada em "Criar acesso" de membro, para o AC não
mandar um segundo e-mail de boas-vindas por cima do convite. Se o AC estiver fora
do ar, a conta é criada do mesmo jeito.

## Grupos de sistema

`Todos` e `Nenhum` têm `is_system = true`: não podem ser editados nem apagados —
servem de extremos. `Nenhum` deixa a conta entrar e cair em `/sem-acesso`, com o
recado para falar com a Regra 3. Apagar um grupo comum não derruba ninguém: o
`on delete cascade` remove os vínculos e aqueles buffets voltam ao grupo padrão.

## Detalhe de operação

O acesso é cacheado por 5 minutos no navegador (React Query, chave `acesso`).
Quem estiver com a tela aberta na hora em que o admin trocar o grupo continua
vendo o menu antigo até recarregar a página ou o cache expirar — mas os dados do
CRM já ficam bloqueados na hora, porque o RLS não usa esse cache.

# E-mails do sistema + ActiveCampaign

Dois tipos de e-mail, dois caminhos diferentes — e isso é de propósito:

| Tipo | Exemplo | Por onde sai | Por quê |
|---|---|---|---|
| **Transacional** | recuperação de senha, **convite de cliente novo** | SMTP ligado ao **Supabase Auth** | O link é credencial de uso único. Tem que sair na hora, direto, sem passar por ferramenta de marketing. |
| **Relacionamento** | boas-vindas de membro de equipe | **Automação do ActiveCampaign** | Layout e texto ficam com o marketing, sem depender de deploy. O contato já entra na base. |

> O **convite de cliente novo** (Configurações → Usuários → "Novo usuário") é
> transacional porque o e-mail carrega o link de criar senha. Ele usa o template
> **"Invite user"** — o HTML está em `supabase/emails/convite-boas-vindas.html`.
> Esse fluxo grava a tag `novo-buffet` no AC (e **não** a `novo-usuario`), para o
> cliente não receber dois e-mails de boas-vindas. Detalhes em
> [GRUPOS-DE-ACESSO.md](./GRUPOS-DE-ACESSO.md).

> ⚠️ **Nunca** mande o link de redefinição de senha para dentro do ActiveCampaign
> (nem em campo personalizado do contato). Ele ficaria gravado na ficha, visível
> para qualquer pessoa com acesso ao AC, e reenviável. Por isso a função
> `activecampaign-contato` só sincroniza nome, e-mail e tags.

---

## Parte 1 — Descobrir qual é o plano de vocês (30 segundos)

O ActiveCampaign de marketing (campanhas, automações, contatos) **não entrega
e-mail transacional**. Quem entrega é o add-on **Transactional Email**, que roda
em cima do **Postmark** (empresa do mesmo grupo desde 2022).

Como conferir: entre no ActiveCampaign → **Settings** (engrenagem, canto inferior
esquerdo) → procure **"Transactional Email"** na lista.

- **Aparece e dá para gerar credenciais/token** → vocês têm. Siga o **Caminho A**.
- **Não aparece** (ou aparece só como oferta para contratar) → o plano é só de
  marketing. Siga o **Caminho B**.

Não muda nada na parte de boas-vindas: a Parte 3 vale para os dois casos.

---

## Parte 2 — E-mail de recuperação de senha

### Caminho A — vocês têm o Transactional Email

1. No AC, em **Transactional Email**, gere o **Server API Token** (é o token do
   Postmark que fica por trás).
2. Verifique o **domínio remetente** (o AC/Postmark mostra os registros **SPF** e
   **DKIM** para adicionar no DNS do domínio de vocês). Sem isso, o e-mail cai em
   spam ou é recusado.
3. No **Supabase** → projeto `regra3` (`gfdabsaqhsupikvpcbge`) →
   **Authentication → Emails → SMTP Settings** → ligue **Enable Custom SMTP**:

   | Campo | Valor |
   |---|---|
   | Host | `smtp.postmarkapp.com` |
   | Port | `587` |
   | Username | o Server API Token |
   | Password | o **mesmo** Server API Token |
   | Sender email | `nao-responda@seudominio.com.br` (do domínio verificado) |
   | Sender name | `Regra 3` |

   > Use exatamente as credenciais que aparecerem na tela do AC/Postmark — se
   > elas divergirem do quadro acima, vale o que está lá.

### Caminho B — plano só de marketing ← **é o nosso caso**

Em 06/08/2026 a conta do ActiveCampaign (`regra325245`) **não** tinha a seção
*Transactional Email* em Configurações, ou seja: o plano é de marketing e não
entrega e-mail de autenticação. Por isso o transacional foi para o **Resend**.

**Domínio remetente: `mail.regra3.com.br`** (região `sa-east-1`, São Paulo).

Subdomínio, e não o `regra3.com.br` puro, de propósito: assim o SPF do domínio
principal não é tocado — o e-mail da escola (Google Workspace ou o que estiver
lá) não corre risco — e uma eventual queda de reputação de envio automático não
contamina o domínio da marca.

Registros no DNS de `regra3.com.br`:

| Tipo | Nome | Valor | Prioridade |
|---|---|---|---|
| TXT | `resend._domainkey.mail` | a chave DKIM que o Resend mostra | — |
| MX | `send.mail` | `feedback-smtp.sa-east-1.amazonses.com` | 10 |
| TXT | `send.mail` | `v=spf1 include:amazonses.com ~all` | — |

No Cloudflare, nuvem **cinza** (DNS only). Depois: **API Keys → Create API Key**
com permissão *Sending access*, e no Supabase (mesmo lugar do Caminho A):

| Campo | Valor |
|---|---|
| Host | `smtp.resend.com` |
| Port | `465` |
| Username | `resend` |
| Password | a API Key (`re_…`) |
| Sender email | `nao-responda@mail.regra3.com.br` |
| Sender name | `Regra 3` |

O ActiveCampaign continua cuidando do boas-vindas e do relacionamento (Parte 3).

### Vale para os dois caminhos

**Authentication → URL Configuration:**

- **Site URL**: a URL de produção do app.
- **Redirect URLs**: adicione
  - `https://SEU-DOMINIO/redefinir-senha`
  - `http://localhost:8080/redefinir-senha` (para testar local)

Sem isso o Supabase recusa o `redirectTo` e o link do e-mail não abre a tela certa.

**Authentication → Rate Limits**: o padrão do SMTP próprio costuma ser suficiente,
mas confira o limite de e-mails/hora antes de um lote grande de convites.

### Template em português

**Authentication → Email Templates → "Reset Password"**. Assunto:

```
Redefinir sua senha — Sistema Regra 3
```

Corpo (mantenha o `{{ .ConfirmationURL }}` — é ele que vira o link):

```html
<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;font-size:15px;color:#1f2937;line-height:1.6;max-width:520px;margin:0 auto;padding:24px">
  <h1 style="font-size:20px;margin:0 0 16px">Redefinir sua senha</h1>
  <p style="margin:0 0 16px">
    Recebemos um pedido para redefinir a senha da sua conta no <strong>Sistema Regra 3</strong>.
  </p>
  <p style="margin:0 0 24px">
    <a href="{{ .ConfirmationURL }}"
       style="display:inline-block;background:#111827;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600">
      Criar uma nova senha
    </a>
  </p>
  <p style="margin:0 0 16px;color:#6b7280;font-size:13px">
    O link vale por 1 hora e só pode ser usado uma vez.
    Se não foi você que pediu, é só ignorar este e-mail — sua senha continua a mesma.
  </p>
  <p style="margin:0;color:#9ca3af;font-size:12px">
    Se o botão não funcionar, copie e cole no navegador:<br>
    <span style="word-break:break-all">{{ .ConfirmationURL }}</span>
  </p>
</div>
```

---

## Parte 3 — E-mail de boas-vindas pelo ActiveCampaign

### Como funciona

Quando um acesso é criado (`Minha equipe` → **Criar acesso**), a função
`criar-membro` chama a `activecampaign-contato`, que:

1. cria ou atualiza o contato no AC (nome, sobrenome, e-mail);
2. aplica a tag **`novo-usuario`** (cria a tag sozinha se ainda não existir);
3. inscreve na lista, se `AC_LIST_ID` estiver configurado.

A **tag é o gatilho**: quem manda o e-mail é a automação do AC. Assim o marketing
edita o texto e o layout sem passar por deploy.

Duas garantias no código:

- Se o AC estiver fora do ar ou nem configurado, **o acesso é criado do mesmo
  jeito** — a falha vai para o log, não para o usuário.
- E-mails `@teste.local` (as contas fictícias) **nunca** vão para o AC.

### Passo 1 — pegar a chave da API

No AC: **Settings → Developer**. Copie:

- **URL** — algo como `https://suaconta.api-us1.com`
- **Key** — a API Key

### Passo 2 — guardar como segredo no Supabase

**Nunca** coloque essa chave no código nem no `.env` do front — ela dá acesso
total à base de contatos. Ela mora nos segredos das Edge Functions:

Supabase → **Project Settings → Edge Functions → Secrets** → **Add new secret**:

| Nome | Valor | Obrigatório |
|---|---|---|
| `AC_API_URL` | `https://regra325245.api-us1.com` — atenção: **api-us1.com**, não `activehosted.com` | sim |
| `AC_API_KEY` | a API Key | sim |
| `AC_LIST_ID` | id da lista (número que aparece na URL da lista) | não |
| `AC_TAG_BOAS_VINDAS` | outra tag, se não quiser `novo-usuario` | não |

Pelo CLI, se preferir:

```bash
supabase secrets set AC_API_URL=https://suaconta.api-us1.com AC_API_KEY=cole-a-chave-aqui
```

### Passo 3 — montar a automação no AC

**Automations → Create an automation → Start from scratch**

1. **Trigger**: `Tag is added` → tag `novo-usuario` → *Runs: Once*.
2. **Action**: `Send an email` → escreva o e-mail de boas-vindas.
3. Publique (**Active**). Sem publicar, a tag é aplicada e nada acontece.

Sugestão de conteúdo do e-mail: o que o sistema resolve, o link para entrar
(`https://SEU-DOMINIO/login`), e o aviso de que a senha inicial foi definida por
quem criou o acesso e pode ser trocada em **Meus dados**.

---

## Parte 4 — Testar

1. **Recuperação de senha**: na tela de login, digite um e-mail **real** (não
   `@teste.local`), clique em **Esqueci minha senha**, e confira a caixa de
   entrada. O link tem que abrir `/redefinir-senha`.
2. **Boas-vindas**: cadastre um membro com um e-mail real seu → **Criar acesso**.
   Em seguida:
   - no AC, o contato tem que aparecer com a tag `novo-usuario`;
   - a automação dispara e o e-mail chega.
3. Se o contato não aparecer, veja o log:
   Supabase → **Edge Functions → criar-membro → Logs**. A resposta traz
   `aviso_boas_vindas` com o motivo quando a sincronização falha.

### Respostas da função `activecampaign-contato`

| Resposta | O que significa |
|---|---|
| `{ ok: true, contato_id, tags }` | Sincronizou. |
| `{ ok: true, pulado: "nao_configurado" }` | Faltam `AC_API_URL`/`AC_API_KEY`. |
| `{ ok: true, pulado: "email_de_teste" }` | E-mail `@teste.local`, ignorado de propósito. |
| `403 Sem permissão` | Quem chamou não é admin nem o próprio sistema. |
| `502 ActiveCampaign: …` | O AC recusou (chave errada, URL errada, limite). |

---

## Pendente / próximos passos

- **Donos de buffet criados à mão** (direto no painel do Supabase) não passam pelo
  `criar-membro`, então não caem no AC sozinhos. A função aceita chamada avulsa
  (`{ email, nome, tags }`) — dá para ligar um botão "Sincronizar com o AC" no
  painel do admin quando quiserem.
- Outros eventos (novo lead no CRM, evento fechado) podem reusar a mesma função,
  só mudando a tag.

# E-mail de recuperação de senha — configuração (SMTP no Supabase)

O botão **"Enviar e-mail de recuperação"** (no painel Admin e na Minha equipe) dispara,
via Supabase, um e-mail com um link que leva à página **`/redefinir-senha`** do app,
onde a pessoa define uma nova senha.

Para os e-mails **realmente chegarem**, o Supabase precisa de um servidor de e-mail
(SMTP) próprio. O e-mail nativo do Supabase é só para testes (limite baixíssimo e não
entrega para endereços quaisquer). As contas de teste `@teste.local` são fictícias e
**nunca** vão receber e-mail — servem só para ver a tela.

---

## Passo a passo (uma vez só)

### 1. Escolha um provedor de e-mail transacional e pegue as credenciais SMTP
Opções (qualquer uma serve — o Supabase só precisa de host/porta/usuário/senha):

- **Resend** (mais simples): crie a conta em resend.com → verifique seu domínio de
  envio (ele mostra os registros DNS: SPF/DKIM para você adicionar no seu domínio) →
  em **SMTP** copie: host `smtp.resend.com`, porta `465` (ou `587`), usuário `resend`,
  senha = sua **API Key**.
- **ActiveCampaign** (vocês têm): o envio *transacional* do ActiveCampaign é feito pelo
  **Postmark** (empresa do mesmo grupo). Ative o **Transactional Email / Postmark** na
  conta e use as credenciais SMTP do Postmark: host `smtp.postmarkapp.com`, porta `587`,
  usuário e senha = o **Server API Token** do Postmark. ⚠️ Se o plano do ActiveCampaign
  de vocês for só de marketing (sem o transacional/Postmark), ele **não** serve para os
  e-mails de autenticação — nesse caso o Resend é o caminho mais rápido.

> Em todos os casos: o **domínio do remetente precisa estar verificado** no provedor
> (SPF/DKIM), senão os e-mails caem em spam ou são recusados.

### 2. Ligar o SMTP no Supabase
No **Dashboard do Supabase** → projeto **regra3** (`gfdabsaqhsupikvpcbge`):

1. **Authentication → Emails → SMTP Settings** (ou "Project Settings → Auth → SMTP").
2. Ative **Enable Custom SMTP** e preencha:
   - **Host** e **Port** do provedor (ex.: `smtp.resend.com` / `465`).
   - **Username** e **Password** (a API key / token).
   - **Sender email**: um e-mail do seu domínio verificado (ex.: `nao-responda@seudominio.com.br`).
   - **Sender name**: ex.: `Regra 3`.
3. **Salvar**.

### 3. Liberar a URL de redirecionamento
Ainda em **Authentication → URL Configuration**:

- **Site URL**: a URL de produção do app (ex.: `https://app.seudominio.com.br`).
- **Redirect URLs**: adicione as URLs da página de redefinição:
  - `https://app.seudominio.com.br/redefinir-senha`
  - `http://localhost:8080/redefinir-senha` (para testar local)

> Sem isso, o Supabase recusa o `redirectTo` e o link do e-mail não funciona.

### 4. (Opcional) Personalizar o e-mail
**Authentication → Email Templates → "Reset Password"**: dá para editar o texto/assunto
em português e a marca. Mantenha o link como `{{ .ConfirmationURL }}` no template.

### 5. (Se necessário) Aumentar o limite de envio
**Authentication → Rate Limits** → ajuste o limite de e-mails por hora conforme o volume.

---

## Como funciona depois de configurado
1. Admin (ou dono) clica em **Enviar e-mail de recuperação** para um usuário/membro.
2. O Supabase envia, pelo seu SMTP, um e-mail com um link.
3. A pessoa clica no link → cai em **`/redefinir-senha`** → define a nova senha.
4. O app salva a nova senha (o Supabase guarda só o hash — ninguém vê a senha).

## Teste rápido depois de ligar o SMTP
Use uma conta com **e-mail real** (não `@teste.local`): cadastre um membro com um e-mail
seu, crie o acesso, clique em "Enviar e-mail de recuperação" e confira a caixa de entrada.

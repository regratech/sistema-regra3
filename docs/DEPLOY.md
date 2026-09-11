# Deploy — Sistema Regra 3 (GitHub + Vercel + regramais.regra3.com.br)

Guia completo, do zero ao ar. Marque cada passo conforme concluir.

---

## Parte 0 — Autenticar o GitHub nesta máquina

> **A conta do Claude Code não tem relação com o GitHub.** O acesso ao GitHub é
> feito pelo **git desta máquina**, com a credencial que você escolher. Ou seja:
> pode usar a sua conta pessoal do GitHub normalmente, sem "vincular" nada ao
> Claude. Você faz o login uma vez; depois os comandos `git push` funcionam.

### Opção A — GitHub CLI (recomendada, mais simples no Windows)

```bash
winget install --id GitHub.cli
```

Feche e reabra o terminal, depois:

```bash
gh auth login
```

Responda: **GitHub.com** → **HTTPS** → **Y** (autenticar o git) → **Login with a
web browser** → copie o código e conclua no navegador **com a sua conta do GitHub**.

Conferir:

```bash
gh auth status
```

### Opção B — Token pessoal (sem instalar nada)

1. No GitHub: **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**
2. Permissão mínima: **Repository access: só o repositório novo** + **Contents: Read and write**
3. No primeiro `git push`, o Windows abre uma janela pedindo credenciais:
   - **Username:** seu usuário do GitHub
   - **Password:** cole o **token** (não é a senha da conta)
4. O Windows salva no Gerenciador de Credenciais; não pede de novo.

### Opção C — Chave SSH

```bash
ssh-keygen -t ed25519 -C "seu-email@exemplo.com"
```

Copie o conteúdo de `~/.ssh/id_ed25519.pub` para **GitHub → Settings → SSH and GPG keys → New SSH key**. Depois use a URL `git@github.com:USUARIO/REPO.git`.

---

## Parte 1 — Criar o repositório e subir o código

O repositório **deve ser privado** (é um sistema comercial com dados de clientes).

Com o GitHub CLI:

```bash
gh repo create sistema-regra3 --private --source=. --remote=origin --push
```

Sem o CLI: crie o repositório vazio pelo site e depois:

```bash
git remote add origin https://github.com/SEU_USUARIO/sistema-regra3.git
git push -u origin master
```

Conferências rápidas:

```bash
git status
```

- `.env` e `.mcp.json` **não** podem aparecer (já estão no `.gitignore`).
- Se quiser usar `main` em vez de `master`: `git branch -M main` antes do push.

---

## Parte 2 — Publicar na Vercel

1. Acesse **vercel.com** → entre com a **mesma conta do GitHub**.
2. **Add New → Project → Import** o repositório `sistema-regra3`.
3. A Vercel detecta **Vite** sozinha (o `vercel.json` do projeto já fixa build e
   as rotas do React Router).
4. Em **Environment Variables**, cadastre as **3** variáveis (copie os valores do
   seu `.env` local). Marque os 3 ambientes (Production/Preview/Development):

   | Nome | Onde achar |
   |---|---|
   | `VITE_SUPABASE_PROJECT_ID` | seu `.env` local |
   | `VITE_SUPABASE_URL` | seu `.env` local |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | seu `.env` local (chave **anon**, pública) |

   > Sem elas o app quebra no ar com "Supabase não configurado".

5. **Deploy**. Ao terminar, teste a URL provisória `*.vercel.app`.

---

## Parte 3 — Domínio regramais.regra3.com.br

1. Na Vercel: **Project → Settings → Domains → Add** → `regramais.regra3.com.br`.
2. A Vercel mostra o registro DNS. No painel onde o domínio **regra3.com.br**
   está hospedado (Registro.br, Cloudflare, HostGator…), crie:

   | Tipo | Nome | Valor |
   |---|---|---|
   | CNAME | `rmais` | `cname.vercel-dns.com` |

   > Se o seu DNS não aceitar CNAME nesse nível, use o registro **A** que a
   > Vercel indicar na tela.
   > No Cloudflare, deixe o ícone de nuvem **cinza** (DNS only).

3. Aguarde a propagação (minutos, às vezes horas). A Vercel emite o certificado
   HTTPS sozinha quando o DNS aponta certo.

---

## Parte 4 — Ajustar o Supabase para o domínio novo

**Passo obrigatório** — sem ele, a recuperação de senha manda o usuário para o
endereço errado.

No painel do Supabase → **Authentication → URL Configuration**:

- **Site URL:** `https://regramais.regra3.com.br`
- **Redirect URLs:** adicione `https://regramais.regra3.com.br/**`
  (mantenha `http://localhost:8080/**` para continuar desenvolvendo)

Ainda no Supabase, dois ajustes recomendados:

- **Authentication → Sign In / Passwords:** ligar **"Prevent use of leaked passwords"**.
- **SMTP próprio** (Authentication → Emails): o e-mail nativo do Supabase tem
  limite baixíssimo (~3-4/hora) e vai falhar em produção.
  Passo a passo em [`EMAIL-RECUPERACAO-SENHA.md`](./EMAIL-RECUPERACAO-SENHA.md).

---

## Parte 5 — Conferência final (faça no domínio novo)

- [ ] Abre em `https://regramais.regra3.com.br` com cadeado (HTTPS)
- [ ] **Não** aparecem os botões "👑 Admin / 🧑‍🍳 Comum" no login (só existem em dev)
- [ ] Login com um usuário real funciona
- [ ] Recarregar direto numa rota interna (ex.: `/proximas-acoes`) não dá 404
- [ ] Calendário, Próximas Ações e Soluções carregam
- [ ] "Esqueci minha senha" chega e o link abre no domínio novo
- [ ] Login de um membro: vê o calendário do buffet, com o papel correto
- [ ] Painel do admin (`/admin`) e `/gerenciar-eventos` abrem só para admin

---

## Rotina do dia a dia (depois do primeiro deploy)

A Vercel publica sozinha a cada push na branch principal:

```bash
git add -A
git commit -m "descricao da mudanca"
git push
```

Mudanças de **banco** (migrations) **não** sobem pela Vercel — continuam sendo
aplicadas no Supabase (as migrations ficam versionadas em `supabase/migrations/`).

---

## Problemas comuns

| Sintoma | Causa provável |
|---|---|
| Tela branca + erro "Supabase não configurado" | Variáveis `VITE_*` não cadastradas na Vercel (recadastre e **redeploy**) |
| 404 ao recarregar uma rota interna | `vercel.json` não subiu (as rewrites do SPA estão nele) |
| Link de recuperação aponta para localhost | **Site URL** do Supabase não foi atualizada |
| Domínio "Invalid Configuration" na Vercel | CNAME errado, ou proxy laranja ligado no Cloudflare |
| E-mails de recuperação não chegam | Falta SMTP próprio no Supabase |

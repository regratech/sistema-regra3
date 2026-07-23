# Segurança — Sistema Regra 3

> Análise de segurança da autenticação e do banco (atualizada em jul/2026).
> Itens ✅ já estão implementados no código/schema; itens ⚙️ são configurações
> a fazer no painel do Supabase; itens 🔜 valem quando o sistema for publicado.

## O que já está protegido no código

- ✅ **RLS multi-tenant em todas as 38 tabelas** (`supabase/schema.sql`): cada empresa
  só enxerga os próprios dados. Mesmo que alguém obtenha a chave anon (que é pública
  por natureza), sem login válido não lê nenhuma linha — e logado, só lê as da sua empresa.
- ✅ **Proteção contra XSS**: todas as mensagens dinâmicas das telas usam `textContent`
  (nunca `innerHTML`), então conteúdo malicioso não vira código na página.
- ✅ **Anti-enumeração de e-mails**: o "Esqueci minha senha" responde a mesma mensagem
  genérica exista ou não a conta — atacante não descobre quais e-mails são clientes.
- ✅ **Nenhum segredo no frontend**: só a chave anon (pública por design). A chave
  `service_role` e o PAT nunca podem aparecer em `app/` — regra permanente.
- ✅ **Erros traduzidos e genéricos**: mensagens de erro não vazam detalhes internos
  do banco ou da infraestrutura.
- ✅ **Senha mínima de 8 caracteres** validada na tela de redefinição.
- ✅ **Auditoria no modelo**: alterações críticas rastreáveis (quem/quando) por design
  do schema.
- ✅ **Provisionamento fechado de usuários** (`supabase/provisionamento.sql`): gatilho
  `on_auth_user_created` liga cada login à sua empresa/perfil a partir do metadata.
  Login sem empresa é barrado (bloqueia acesso não autorizado, inclusive via Google).
- ✅ **Funções `SECURITY DEFINER` fora da API** (`supabase/hardening.sql`): a função
  central do RLS foi movida para o schema `private` (não exposto pelo PostgREST) e as
  funções de gatilho tiveram o `EXECUTE` revogado. Advisors → Security: zero alertas.

## Configurações a fazer no painel do Supabase (15 minutos) ⚙️

1. **DESATIVAR auto-cadastro** *(o mais importante)* — Authentication → Sign In / Up →
   desmarque **"Allow new users to sign up"**. Sem isso, qualquer pessoa com a chave anon
   consegue criar conta via API, mesmo sem botão de cadastro na tela. Como as contas são
   criadas pelo administrador, o cadastro aberto deve ficar OFF.
2. **Senha mínima** — Authentication → Sign In / Up → Password: mínimo 8+ caracteres
   (idealmente com exigência de letras e números).
3. **Proteção contra senhas vazadas** — Authentication → ative a checagem contra
   HaveIBeenPwned (bloqueia senhas que já apareceram em vazamentos).
4. **CAPTCHA** — Authentication → Attack Protection → ative Cloudflare Turnstile ou
   hCaptcha. Bloqueia robôs tentando adivinhar senhas (credential stuffing).
5. **Rate limits** — Authentication → Rate Limits: os padrões do Supabase já limitam
   tentativas de login e envio de e-mails; revise e aperte se necessário.
6. **URLs de redirecionamento** — Authentication → URL Configuration → adicione APENAS
   as URLs reais do sistema (localhost para testes + domínio de produção). Isso impede
   que um atacante redirecione o link de recuperação para um site falso.
7. **MFA para administradores** (recomendado) — Authentication → habilite verificação
   em duas etapas ao menos para as contas com perfil "dono".

## Quando publicar o sistema 🔜

- **HTTPS obrigatório** (qualquer hospedagem moderna — Vercel, Netlify, Cloudflare
  Pages — já entrega). Nunca servir login por HTTP.
- **Cabeçalhos de segurança** na hospedagem: `X-Frame-Options: DENY` (anti-clickjacking),
  `Content-Security-Policy` restritiva, `Referrer-Policy: no-referrer`.
- **Backups**: confirmar backups automáticos diários do banco no plano do Supabase.
- **Git**: se o projeto virar repositório, `config.js` (chave anon — pública, mas
  evitar versionar) e principalmente o `.mcp.json` (contém o **PAT**, acesso total à
  conta Supabase) e a chave `service_role` NUNCA sobem — adicionar ao `.gitignore`.
- **LGPD**: o banco guarda dados pessoais (clientes, colaboradores). Prever: política
  de privacidade, exclusão sob solicitação e acesso restrito por perfil (já suportado
  pelo modelo de permissões).

## Ameaças consideradas × defesa

| Ataque | Defesa |
|---|---|
| Roubo de dados de outra empresa (tenant) | RLS por `empresa_id` em todas as tabelas |
| Adivinhação de senha (força bruta) | Rate limit + CAPTCHA + senha mínima |
| Cadastro não autorizado | Sign-up desativado (item 1 acima) |
| Descobrir e-mails de clientes | Resposta genérica no "esqueci minha senha" |
| XSS (injeção de script na tela) | `textContent` em todo conteúdo dinâmico |
| SQL Injection | Sem SQL montado no frontend; acesso só via SDK + RLS |
| Link de recuperação sequestrado | Allowlist de Redirect URLs + link expira em 1h |
| Vazamento de chave | Só a anon (pública) no frontend; segredos fora do código |

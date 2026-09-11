-- Os modelos de e-mail que o admin edita na tela, em HTML.
--
-- O HTML PADRÃO não mora aqui: ele é o arquivo em `supabase/emails/*.html`, que
-- o front carrega junto do bundle (`?raw`). Esta tabela guarda só o que foi
-- EDITADO — `html` vazio quer dizer "vale o padrão do arquivo". Assim o modelo
-- de fábrica continua versionado no git, dá para comparar e dá para restaurar,
-- e o banco não vira um segundo lugar onde a mesma verdade mora.
--
-- Variáveis no formato do Supabase Auth (`{{ .ConfirmationURL }}`) de
-- propósito: o mesmo HTML editado aqui pode ser colado no painel do Supabase
-- para os e-mails que QUEM MANDA é o Auth. Nosso disparador, quando existir,
-- faz a mesma substituição.
create table if not exists calendario.email_modelos (
  chave          text primary key,
  nome           text not null,
  descricao      text not null default '',
  assunto        text not null default '',
  html           text not null default '',
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid references auth.users(id) on delete set null
);

alter table calendario.email_modelos enable row level security;

drop policy if exists email_modelos_admin on calendario.email_modelos;
create policy email_modelos_admin on calendario.email_modelos
  for all
  using (calendario.has_role(auth.uid(), 'admin'))
  with check (calendario.has_role(auth.uid(), 'admin'));

-- `service_role` junto: quem ENVIA o e-mail é uma Edge Function, e sem o grant
-- o SELECT dela falha por permissão — devolvendo "modelo não existe" em vez de
-- "sem permissão", que foi o diagnóstico errado que isso já custou.
grant select, insert, update on calendario.email_modelos to authenticated, service_role;

insert into calendario.email_modelos (chave, nome, descricao, assunto) values
  ('convite', 'Boas-vindas (novo cliente)',
   'Sai quando a compra cria a conta. O link leva a pessoa a escolher a senha.',
   'Bem-vindo(a) ao Sistema Regra 3 — crie sua senha'),
  ('ampliado', 'Acesso ampliado',
   'Sai quando quem JÁ tinha conta compra outra coisa e ganha acesso novo. Não manda link de senha.',
   'Seu acesso no Sistema Regra 3 aumentou'),
  ('recuperar', 'Recuperar senha',
   'O "esqueci minha senha". Hoje quem manda é o Supabase Auth — editar aqui não muda o que sai; é preciso colar no painel.',
   'Redefinir sua senha — Sistema Regra 3')
on conflict (chave) do nothing;

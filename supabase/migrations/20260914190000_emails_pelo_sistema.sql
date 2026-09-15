-- Todos os e-mails do sistema saem dos modelos de Configurações, E-mails, e
-- cada envio fica registrado para auditoria.
--
-- DECISÃO DO DONO (14/09/2026)
--   1. Todo e-mail sai dos modelos de `calendario.email_modelos`, inclusive os
--      que o Supabase Auth mandava pelo painel (convite de usuário, "Esqueci
--      minha senha", reenvio pelo envelope, troca de e-mail). O caminho é o
--      gancho de envio do Auth (Send Email Hook), que chama a Edge Function
--      `email-auth-hook`. O dono liga o gancho no painel depois.
--   2. Provedor: Resend, trocável num ponto só (supabase/functions/_shared/email.ts).
--   3. Subaba "Enviados" em Configurações, E-mails, com data e hora,
--      destinatário, modelo, assunto, origem, quem disparou, situação, id do
--      provedor e o corpo como saiu. O link de acesso e os códigos de uso único
--      NÃO são guardados: no corpo salvo eles viram "[link de acesso removido]"
--      e "[código removido]".
--
-- O QUE ESTE ARQUIVO CRIA
--   1. calendario.email_envios                  a auditoria (quem grava é o servidor)
--   2. calendario.email_listar_envios(...)      tela (admin): a lista, sem o corpo
--   3. calendario.email_ver_envio(id)           tela (admin): uma linha, com o corpo
--   4. os modelos 'troca_email' e 'link_de_acesso' em calendario.email_modelos
--   5. a descrição do modelo 'recuperar', que dizia que editar não mudava nada
--   6. a descrição do modelo 'convite', que não contava o Novo usuário
--
-- ORDEM: depois de 20260911200000_regras_de_escrita_textos,
-- 20260914170000_emails_linha_de_suporte e 20260914180000_aviaozinho_acesso_por_compras
-- (em qualquer ordem entre elas). Nenhuma delas cria nem lê o que este arquivo
-- cria. As duas únicas pontes: (a) a seção 4 insere linhas com `html` vazio, e
-- as três anteriores só mexem nas chaves convite, recuperar e ampliado, com
-- `html <> ''`; (b) a seção 5 troca a descrição do 'recuperar' só se ela for
-- uma das duas versões de fábrica (a original com travessão e a da
-- 20260911200000), então a troca vale com ou sem aquela ter rodado antes. A
-- descrição do 'convite' (seção 6) nenhuma delas toca.
--
-- NADA AQUI MANDA E-MAIL, CRIA CONTA OU MEXE NO AUTH.

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. A AUDITORIA
-- ═══════════════════════════════════════════════════════════════════════════
-- Uma linha por e-mail que o sistema tentou mandar (ou decidiu não mandar):
--   . o gancho do Auth grava uma linha por destinatário (a troca de e-mail
--     segura manda dois);
--   . o aviãozinho (enviar-email) grava uma linha por clique, além da linha em
--     `guru_envio_email` que pinta a bolinha verde da lista de clientes.
--
-- SEM CHAVE ESTRANGEIRA PARA auth.users, de propósito, em `user_id` e em
-- `disparado_por`:
--   . o gancho do convite roda DENTRO da transação do Auth, antes de a conta
--     existir para outras conexões. Uma FK para a conta nova falharia ou
--     ficaria esperando a transação do Auth até estourar os 5 s do gancho, e o
--     convite cairia;
--   . apagar uma conta não pode apagar nem anular a história do que foi mandado
--     para ela ou por ela. Por isso também guardamos `para` e `para_nome`.
--
-- `html` é o corpo COMO SAIU, já com os marcadores no lugar do link e dos
-- códigos. Nunca o link: é credencial de uso único, e esta tabela é lida pela
-- tela. TAMANHO: os modelos têm de 4 a 5 kB; o Resend grátis limita a 3.000
-- e-mails por mês, então o pior caso é perto de 15 MB por mês (180 MB por ano).
-- Aceitável; se um dia pesar, a limpeza é apagar `html` de linhas antigas e
-- manter o resto.
--
-- `evento_id` é o `metadata.uuid` do pedido do Auth, igual nas retentativas do
-- gancho: com a restrição única (evento_id, para) a retentativa atualiza a
-- mesma linha em vez de duplicar. Fora do gancho ele é nulo, e nulos não
-- colidem entre si.
--
-- `situacao`:
--   enviado   o provedor aceitou (tem `provedor_id`);
--   falhou    não saiu, `erro` diz por quê;
--   ignorado  o Auth pediu um aviso que o sistema não tem modelo (aviso de
--             senha trocada, por exemplo). Nada saiu e o Auth recebeu "ok".
--
-- `origem` (a lista também mora em src/lib/email-envio.ts, ORIGENS_DE_EMAIL):
--   aviaozinho        aviãozinho da lista de clientes
--   convite_usuario   Novo usuário em Configurações, Usuários (criar-usuario)
--   esqueci_senha     "Esqueci minha senha" da tela de entrada
--   reenvio_envelope  envelope da lista de usuários ou da equipe
--   meus_dados        link de redefinição pedido em Meus dados
--   troca_email       confirmação de troca de e-mail
--   automatico        reservado ao consumidor futuro da fila guru_envio_email
--   painel_supabase   pedido feito no painel do Supabase (sem endereço de volta)
--   outro             o resto (inclusive o app de precificação, que divide o Auth)
-- A origem que chega pelo gancho é DECLARADA no endereço de volta: é rótulo,
-- não prova. Quem disparou só é confiável quando vem de uma Edge Function que
-- conferiu o login (aviãozinho, criar-usuario).
--
-- `link_tipo`: convite, recuperacao, login (entrada; no "ampliado" é só o
-- endereço da tela de login), confirmacao (cadastro), troca_email, codigo (só
-- código, sem link) e nenhum.
create table if not exists calendario.email_envios (
  id            uuid primary key default gen_random_uuid(),
  criado_em     timestamptz not null default now(),
  para          text not null,
  para_nome     text,
  user_id       uuid,
  modelo        text,
  assunto       text,
  origem        text not null,
  tipo_auth     text,
  disparado_por uuid,
  situacao      text not null,
  erro          text,
  provedor      text,
  provedor_id   text,
  link_tipo     text not null default 'nenhum',
  html          text,
  evento_id     text,
  constraint email_envios_origem_valida check (origem in (
    'aviaozinho', 'convite_usuario', 'esqueci_senha', 'reenvio_envelope', 'meus_dados',
    'troca_email', 'automatico', 'painel_supabase', 'outro')),
  constraint email_envios_situacao_valida check (situacao in ('enviado', 'falhou', 'ignorado')),
  constraint email_envios_link_tipo_valido check (link_tipo in (
    'convite', 'recuperacao', 'login', 'confirmacao', 'troca_email', 'codigo', 'nenhum')),
  -- Rede de segurança do banco para a regra do dono (link de acesso não se
  -- guarda). Quem grava já troca o link pelo marcador (montarCorpos e mascarar,
  -- em _shared/email.ts); se um dia isso falhar, a linha é recusada aqui e o
  -- e-mail sai do mesmo jeito, porque registrarEnvio nunca derruba o envio.
  -- Perder uma linha da auditoria é melhor que deixar na tela uma credencial
  -- que entra na conta de alguém. O padrão pega token=, token_hash=,
  -- access_token= e refresh_token= seguidos de valor longo (o hash do Auth tem
  -- 56 caracteres, com ou sem o prefixo pkce_), também codificado para URL
  -- (%3D). O link do "ampliado" (tela de login) e o do pedido só de código (o
  -- site) não têm nada disso. O código de 6 dígitos não tem forma reconhecível e
  -- fica só com o marcador.
  constraint email_envios_sem_credencial check (
    coalesce(html, '') !~* 'token(_hash)?(=|%3d)[a-z0-9_.-]{20,}'
    and coalesce(assunto, '') !~* 'token(_hash)?(=|%3d)[a-z0-9_.-]{20,}'),
  constraint email_envios_evento_para_unico unique (evento_id, para)
);

comment on table calendario.email_envios is
  'Auditoria dos e-mails do sistema (subaba Enviados). Grava só o servidor. O link de acesso e os códigos nunca são guardados.';
comment on column calendario.email_envios.html is
  'Corpo como saiu, com o link e os códigos trocados por marcadores visíveis.';

-- A lista ordena por data; os filtros de origem e situação vêm quase sempre
-- junto do período. A busca por destinatário usa `like '%texto%'`, que não usa
-- índice nenhum. O índice por `para` serve à ligação feita pelo criar-usuario
-- (marcarQuemDisparou compara `para = ...` junto de origem e data). É na coluna,
-- e não em lower(para), porque essa comparação é na coluna e um índice em
-- lower(para) não seria usado por ela; `para` já chega em minúsculas
-- (registrarEnvio).
create index if not exists email_envios_criado_em_idx
  on calendario.email_envios (criado_em desc, id desc);
create index if not exists email_envios_origem_idx
  on calendario.email_envios (origem, criado_em desc);
create index if not exists email_envios_situacao_idx
  on calendario.email_envios (situacao, criado_em desc);
create index if not exists email_envios_para_idx
  on calendario.email_envios (para, criado_em desc);

alter table calendario.email_envios enable row level security;

-- Só admin lê, e só lê. Nenhuma política de INSERT, UPDATE ou DELETE: quem
-- grava é o service_role das Edge Functions, que passa por cima do RLS.
-- O `(select ...)` faz a checagem rodar uma vez por consulta, e não uma vez por
-- linha (recomendação do Supabase para RLS com auth.uid()).
drop policy if exists email_envios_admin_le on calendario.email_envios;
create policy email_envios_admin_le on calendario.email_envios
  for select
  to authenticated
  using ((select calendario.has_role((select auth.uid()), 'admin'::calendario.app_role)));

revoke all on calendario.email_envios from public, anon, authenticated;
grant select on calendario.email_envios to authenticated;
-- Sem DELETE para ninguém além do dono do banco: auditoria não se apaga pela API.
grant select, insert, update on calendario.email_envios to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. A LISTA (tela, admin)
-- ═══════════════════════════════════════════════════════════════════════════
-- Devolve { total, linhas } com as linhas SEM o corpo (o corpo pesa e só abre
-- uma linha por vez, em `email_ver_envio`).
--
-- Filtros, todos opcionais (nulo ou vazio = sem filtro):
--   p_de, p_ate   criado_em >= p_de e criado_em até o FIM do milissegundo de
--                 p_ate. A tela manda o fim do dia como 23:59:59.999 (o Date do
--                 navegador só tem milissegundo), e `criado_em` tem microssegundo:
--                 com `<= p_ate`, o que saísse às 23:59:59.9995 sumia dos dois
--                 dias (visto em ensaio). Por isso a comparação é `<` o
--                 milissegundo seguinte.
--   p_origem      um valor de `origem`
--   p_situacao    'enviado', 'falhou' ou 'ignorado'
--   p_busca       pedaço do endereço ou do nome de quem recebeu, sem diferença
--                 de maiúscula (os caracteres % e _ contam como texto)
--   p_limite      1 a 200, padrão 50
--   p_offset      a partir de 0
-- Ordem: mais novo primeiro.
--
-- `disparado_por_nome` vem do perfil de quem clicou (nome, senão e-mail) e
-- `modelo_nome` do modelo, para a tela não precisar de outra consulta.
create or replace function calendario.email_listar_envios(
  p_de       timestamptz default null,
  p_ate      timestamptz default null,
  p_origem   text        default null,
  p_situacao text        default null,
  p_busca    text        default null,
  p_limite   integer     default 50,
  p_offset   integer     default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_limite   integer := least(greatest(coalesce(p_limite, 50), 1), 200);
  v_offset   integer := greatest(coalesce(p_offset, 0), 0);
  v_origem   text    := nullif(btrim(coalesce(p_origem, '')), '');
  v_situacao text    := nullif(btrim(coalesce(p_situacao, '')), '');
  v_busca    text    := nullif(btrim(coalesce(p_busca, '')), '');
  v_padrao   text;
  v_total    bigint;
  v_linhas   jsonb;
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas administradores podem ver os e-mails enviados'
      using errcode = '42501';
  end if;

  if v_busca is not null then
    v_padrao := '%' || replace(replace(replace(lower(v_busca), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with filtrados as (
    select e.id, e.criado_em, e.para, e.para_nome, e.user_id, e.modelo, e.assunto,
           e.origem, e.tipo_auth, e.disparado_por, e.situacao, e.erro, e.provedor,
           e.provedor_id, e.link_tipo, (e.html is not null and e.html <> '') as tem_html
      from calendario.email_envios e
     where (p_de is null or e.criado_em >= p_de)
       and (p_ate is null or e.criado_em < date_trunc('milliseconds', p_ate) + interval '1 millisecond')
       and (v_origem is null or e.origem = v_origem)
       and (v_situacao is null or e.situacao = v_situacao)
       and (v_padrao is null
            or lower(e.para) like v_padrao escape '\'
            or lower(coalesce(e.para_nome, '')) like v_padrao escape '\')
  ),
  pagina as (
    select f.*
      from filtrados f
     order by f.criado_em desc, f.id desc
     limit v_limite offset v_offset
  )
  select (select count(*) from filtrados),
         coalesce((
           select jsonb_agg(
                    to_jsonb(p) || jsonb_build_object(
                      'modelo_nome', m.nome,
                      'disparado_por_nome', coalesce(nullif(btrim(pr.name), ''), pr.email)
                    )
                    order by p.criado_em desc, p.id desc)
             from pagina p
             left join calendario.email_modelos m on m.chave = p.modelo
             left join lateral (
               select x.name, x.email
                 from calendario.profiles x
                where x.user_id = p.disparado_por
                limit 1
             ) pr on true
         ), '[]'::jsonb)
    into v_total, v_linhas;

  return jsonb_build_object('total', v_total, 'linhas', v_linhas);
end;
$$;

revoke all on function calendario.email_listar_envios(timestamptz, timestamptz, text, text, text, integer, integer)
  from public, anon, service_role;
grant execute on function calendario.email_listar_envios(timestamptz, timestamptz, text, text, text, integer, integer)
  to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. UMA LINHA, COM O CORPO (tela, admin)
-- ═══════════════════════════════════════════════════════════════════════════
-- Os mesmos campos da lista, mais `html`. Devolve null se o id não existe.
create or replace function calendario.email_ver_envio(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_linha jsonb;
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas administradores podem ver os e-mails enviados'
      using errcode = '42501';
  end if;

  select to_jsonb(e) - 'evento_id' || jsonb_build_object(
           'tem_html', (e.html is not null and e.html <> ''),
           'modelo_nome', m.nome,
           'disparado_por_nome', coalesce(nullif(btrim(pr.name), ''), pr.email)
         )
    into v_linha
    from calendario.email_envios e
    left join calendario.email_modelos m on m.chave = e.modelo
    left join lateral (
      select x.name, x.email
        from calendario.profiles x
       where x.user_id = e.disparado_por
       limit 1
    ) pr on true
   where e.id = p_id;

  return v_linha;
end;
$$;

revoke all on function calendario.email_ver_envio(uuid) from public, anon, service_role;
grant execute on function calendario.email_ver_envio(uuid) to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. OS MODELOS NOVOS
-- ═══════════════════════════════════════════════════════════════════════════
-- `html` vazio, como as três primeiras linhas nasceram em 20260908230000: vazio
-- quer dizer "vale o de fábrica". O de fábrica é o arquivo
-- supabase/emails/troca-de-email.html e link-de-acesso.html; a tela lê o
-- arquivo (src/lib/emails.ts) e as Edge Functions leem a cópia gerada
-- (supabase/functions/_shared/modelos-de-fabrica.ts). O assunto é o da linha
-- "Assunto:" de cada arquivo.
insert into calendario.email_modelos (chave, nome, descricao, assunto) values
  ('troca_email', 'Troca de e-mail',
   'Sai quando a pessoa pede para trocar o e-mail da conta. O link confirma o endereço novo.',
   'Confirme a troca de e-mail no Sistema Regra 3'),
  ('link_de_acesso', 'Link de acesso (outros casos)',
   'Sai nos pedidos do Supabase Auth que o sistema não usa no dia a dia: link de entrada, confirmação de cadastro e código de verificação.',
   'Seu acesso ao Sistema Regra 3')
on conflict (chave) do nothing;

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. A DESCRIÇÃO DO 'recuperar'
-- ═══════════════════════════════════════════════════════════════════════════
-- Dizia que editar o modelo não mudava o que sai. Com o gancho ligado, muda.
-- Só troca se ainda for uma das versões de fábrica: a original (com travessão)
-- e a da 20260911200000. Descrição escrita pelo admin fica. O travessão da
-- versão original entra como chr(8212) para este arquivo não ter o caractere.
update calendario.email_modelos
   set descricao = 'O "esqueci minha senha", o envelope de reenvio e o link pedido em Meus dados. Sai por aqui quando o gancho de envio do Supabase Auth está ligado.'
 where chave = 'recuperar'
   and descricao in (
     'O "esqueci minha senha". Hoje quem manda é o Supabase Auth ' || chr(8212) || ' editar aqui não muda o que sai; é preciso colar no painel.',
     'O "esqueci minha senha". Hoje quem manda é o Supabase Auth: editar aqui não muda o que sai; é preciso colar no painel.'
   );

-- ═══════════════════════════════════════════════════════════════════════════
-- 6. A DESCRIÇÃO DO 'convite'
-- ═══════════════════════════════════════════════════════════════════════════
-- Dizia "Sai quando a compra cria a conta", e a compra não manda e-mail (o
-- guru-processador não envia nada). Com o gancho, o convite passa a ser também
-- o e-mail do Novo usuário em Configurações, Usuários, e o da recuperação de
-- quem nunca criou a senha (modeloDoTipo em _shared/email.ts), além do
-- aviãozinho. Quem edita o convite precisa saber que mexe nesses e-mails. Mesma
-- trava da seção 5: só troca a versão de fábrica.
update calendario.email_modelos
   set descricao = 'Sai para quem ainda não tem senha: conta criada em Novo usuário, aviãozinho da lista de clientes e pedido de nova senha de quem nunca criou uma. O link leva a pessoa a criar a senha.'
 where chave = 'convite'
   and descricao = 'Sai quando a compra cria a conta. O link leva a pessoa a escolher a senha.';

-- ═══════════════════════════════════════════════════════════════════════════
-- 7. OS ASSUNTOS DO 'convite' E DO 'recuperar'
-- ═══════════════════════════════════════════════════════════════════════════
-- Em 14/09/2026 os dois foram salvos pela tela com " - " no lugar do travessão.
-- Com o gancho ligado o assunto salvo passa a sair de verdade, e o dono
-- escolheu (15/09/2026) voltar ao de fábrica: "Bem-vindo(a) ao Sistema Regra 3:
-- crie sua senha". O do recuperar volta ao de fábrica pelo mesmo critério. Só
-- troca as versões conhecidas (com hífen ou com travessão, que entra como
-- chr(8212)); um assunto escrito de outro jeito pelo admin fica.
update calendario.email_modelos
   set assunto = 'Bem-vindo(a) ao Sistema Regra 3: crie sua senha'
 where chave = 'convite'
   and assunto in (
     'Bem-vindo(a) ao Sistema Regra 3 - crie sua senha',
     'Bem-vindo(a) ao Sistema Regra 3 ' || chr(8212) || ' crie sua senha'
   );

update calendario.email_modelos
   set assunto = 'Redefinir sua senha · Sistema Regra 3'
 where chave = 'recuperar'
   and assunto in (
     'Redefinir sua senha - Sistema Regra 3',
     'Redefinir sua senha ' || chr(8212) || ' Sistema Regra 3'
   );

-- CONFERÊNCIA DEPOIS DE APLICAR (rodar à mão, nada aqui executa)
-- select chave, nome, assunto, length(html) from calendario.email_modelos order by chave;
--   5 linhas; troca_email e link_de_acesso com length 0
-- select relrowsecurity from pg_class where oid = 'calendario.email_envios'::regclass;  -- true
-- select p.oid::regprocedure, p.prosecdef, p.proacl from pg_proc p
--  where p.proname in ('email_listar_envios', 'email_ver_envio');
--   prosecdef true; execute só para authenticated (e o dono)
-- select chave, descricao from calendario.email_modelos where chave in ('convite', 'recuperar');
--   as duas com o texto novo, se ainda eram as de fábrica

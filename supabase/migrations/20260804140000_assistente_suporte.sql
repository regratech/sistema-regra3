-- ════════════════════════════════════════════════════════════════════════════
-- Assistente virtual de suporte (item 21)
-- ════════════════════════════════════════════════════════════════════════════
-- Quatro tabelas, todas no schema `calendario`. A escolha do schema é
-- deliberada: `calendario` é onde vive o USUÁRIO do sistema, enquanto `public`
-- guarda o negócio do buffet (clientes, leads, financeiro). Uma conversa de
-- suporte é do usuário, não do buffet — por isso o isolamento aqui é por
-- `user_id`, e não por `empresa_id`.
--
--   kb_artigo            base de conhecimento que alimenta o prompt do assistente
--   assistente_conversa  uma thread de chat
--   assistente_mensagem  cada turno da thread (+ consumo de tokens)
--   suporte_ticket       escalonamento para atendimento humano
--
-- Nenhuma delas guarda dado de negócio: perguntas sobre clientes/leads são
-- respondidas por consulta ao vivo na Edge Function, com o JWT do próprio
-- usuário. Assim o RLS que já existe faz o isolamento, sem código nosso no meio.

-- ── Base de conhecimento ────────────────────────────────────────────────────
-- `escopo` separa "como usar o sistema" de "método Regra 3". São dois assuntos
-- com donos diferentes (produto x conteúdo) e permitem montar prompts distintos
-- se um dia a base crescer demais para caber inteira.
create table if not exists calendario.kb_artigo (
  id         uuid primary key default gen_random_uuid(),
  titulo     text not null,
  conteudo   text not null,
  escopo     text not null default 'sistema' check (escopo in ('sistema', 'metodo')),
  tags       text[] not null default '{}',
  ativo      boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_kb_artigo_ativo
  on calendario.kb_artigo (escopo, sort_order) where ativo;

-- ── Conversas ───────────────────────────────────────────────────────────────
create table if not exists calendario.assistente_conversa (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null,
  titulo     text not null default 'Nova conversa',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_assistente_conversa_user
  on calendario.assistente_conversa (user_id, updated_at desc);

create table if not exists calendario.assistente_mensagem (
  id              uuid primary key default gen_random_uuid(),
  conversa_id     uuid not null references calendario.assistente_conversa(id) on delete cascade,
  user_id         uuid not null,          -- desnormalizado: o rate limit conta por aqui
  papel           text not null check (papel in ('user', 'assistant')),
  conteudo        text not null,
  ferramentas     jsonb,                  -- quais ferramentas o modelo chamou neste turno
  tokens_entrada  integer not null default 0,
  tokens_saida    integer not null default 0,
  modelo          text,
  created_at      timestamptz not null default now()
);

create index if not exists idx_assistente_msg_conversa
  on calendario.assistente_mensagem (conversa_id, created_at);

-- Índice do rate limit: conta mensagens do usuário nas últimas 24h.
create index if not exists idx_assistente_msg_user_data
  on calendario.assistente_mensagem (user_id, created_at desc);

-- ── Chamados de suporte ─────────────────────────────────────────────────────
-- `conversa_id` é opcional: o usuário pode abrir chamado direto, sem ter
-- conversado com o assistente antes.
create table if not exists calendario.suporte_ticket (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null,
  conversa_id     uuid references calendario.assistente_conversa(id) on delete set null,
  assunto         text not null,
  mensagem        text not null,
  status          text not null default 'aberto' check (status in ('aberto', 'em_andamento', 'resolvido')),
  resposta        text,
  respondido_por  uuid,
  respondido_em   timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists idx_suporte_ticket_status
  on calendario.suporte_ticket (status, created_at desc);
create index if not exists idx_suporte_ticket_user
  on calendario.suporte_ticket (user_id, created_at desc);

-- ── Triggers de updated_at ──────────────────────────────────────────────────
drop trigger if exists trg_kb_artigo_updated on calendario.kb_artigo;
create trigger trg_kb_artigo_updated before update on calendario.kb_artigo
  for each row execute function calendario.set_updated_at();

drop trigger if exists trg_assistente_conversa_updated on calendario.assistente_conversa;
create trigger trg_assistente_conversa_updated before update on calendario.assistente_conversa
  for each row execute function calendario.set_updated_at();

drop trigger if exists trg_suporte_ticket_updated on calendario.suporte_ticket;
create trigger trg_suporte_ticket_updated before update on calendario.suporte_ticket
  for each row execute function calendario.set_updated_at();

-- ── RLS ─────────────────────────────────────────────────────────────────────
-- Os predicados vão envoltos em ( select ... ) para o planner avaliar uma vez
-- por query (InitPlan) em vez de uma vez por linha — mesmo padrão adotado em
-- 20260730110000_rls_initplan_otimizacao.sql.
alter table calendario.kb_artigo           enable row level security;
alter table calendario.assistente_conversa enable row level security;
alter table calendario.assistente_mensagem enable row level security;
alter table calendario.suporte_ticket      enable row level security;

grant select, insert, update, delete
  on calendario.kb_artigo, calendario.assistente_conversa,
     calendario.assistente_mensagem, calendario.suporte_ticket
  to authenticated, service_role;

-- Base de conhecimento: todos leem o que está ativo; só admin escreve.
-- (Mesma regra de calendario.solutions.)
drop policy if exists kb_select on calendario.kb_artigo;
create policy kb_select on calendario.kb_artigo for select to authenticated
  using (ativo or (select calendario.has_role(auth.uid(), 'admin')));

drop policy if exists kb_admin_all on calendario.kb_artigo;
create policy kb_admin_all on calendario.kb_artigo for all to authenticated
  using ((select calendario.has_role(auth.uid(), 'admin')))
  with check ((select calendario.has_role(auth.uid(), 'admin')));

-- Conversas: estritamente do dono. O admin NÃO lê conversa de usuário —
-- conteúdo de chat costuma trazer dado de negócio, e o suporte só precisa ver
-- o que o usuário deliberadamente anexou a um chamado.
drop policy if exists conversa_own on calendario.assistente_conversa;
create policy conversa_own on calendario.assistente_conversa for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists mensagem_own on calendario.assistente_mensagem;
create policy mensagem_own on calendario.assistente_mensagem for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Chamados: o usuário cria e acompanha os seus; o admin vê e responde todos.
drop policy if exists ticket_own_select on calendario.suporte_ticket;
create policy ticket_own_select on calendario.suporte_ticket for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists ticket_own_insert on calendario.suporte_ticket;
create policy ticket_own_insert on calendario.suporte_ticket for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists ticket_admin_all on calendario.suporte_ticket;
create policy ticket_admin_all on calendario.suporte_ticket for all to authenticated
  using ((select calendario.has_role(auth.uid(), 'admin')))
  with check ((select calendario.has_role(auth.uid(), 'admin')));

-- ── Chamados na visão do admin ──────────────────────────────────────────────
-- A listagem precisa do nome/e-mail de quem abriu, mas `calendario.profiles`
-- tem RLS própria e o admin não necessariamente casa com ela linha a linha.
-- SECURITY DEFINER resolve o join num lugar só, com a checagem de papel
-- explícita no corpo — em vez de espalhar exceção pelas políticas.
create or replace function calendario.suporte_tickets_admin()
returns table (
  id             uuid,
  user_id        uuid,
  conversa_id    uuid,
  assunto        text,
  mensagem       text,
  status         text,
  resposta       text,
  respondido_em  timestamptz,
  created_at     timestamptz,
  autor_nome     text,
  autor_email    text
)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, t.user_id, t.conversa_id, t.assunto, t.mensagem, t.status,
         t.resposta, t.respondido_em, t.created_at,
         p.name, p.email
  from calendario.suporte_ticket t
  left join calendario.profiles p on p.user_id = t.user_id
  where calendario.has_role(auth.uid(), 'admin')
  order by
    case t.status when 'aberto' then 0 when 'em_andamento' then 1 else 2 end,
    t.created_at desc;
$$;

-- O Postgres concede EXECUTE a PUBLIC por padrão, o que deixaria a função
-- alcançável pelo `anon` via /rest/v1/rpc. O `where has_role(...)` do corpo já
-- devolveria zero linhas (auth.uid() é nulo sem sessão), mas aqui trafega
-- conteúdo de chamado: fechar o acesso é mais barato do que depender de uma
-- cláusula que alguém pode reescrever depois.
revoke execute on function calendario.suporte_tickets_admin() from public, anon;
grant execute on function calendario.suporte_tickets_admin() to authenticated;

-- ════════════════════════════════════════════════════════════════════════════
-- Seed da base de conhecimento
-- ════════════════════════════════════════════════════════════════════════════
-- Conteúdo inicial de "como usar o sistema". É o que o assistente tem para
-- responder no dia 1 — dali em diante a edição é pelo /admin.
--
-- `on conflict do nothing` via título: rodar a migration de novo não duplica,
-- e não sobrescreve texto que o time já tenha ajustado pela tela.
create unique index if not exists uq_kb_artigo_titulo on calendario.kb_artigo (titulo);

insert into calendario.kb_artigo (titulo, escopo, sort_order, tags, conteudo) values

('Como faço login no sistema', 'sistema', 10, array['login','senha','acesso'],
'O acesso é pelo e-mail cadastrado e senha, na tela inicial. Se o usuário esqueceu a senha, ele clica em "Esqueci minha senha" na tela de login e recebe um e-mail com o link de redefinição. O link vale por tempo limitado e só pode ser usado uma vez — se expirar, basta pedir outro. Membros de equipe usam o mesmo login; quem cria o acesso deles é o dono do buffet, em Configurações.'),

('Como criar uma campanha (evento)', 'sistema', 20, array['campanha','evento','criar'],
'Em "Ver Campanhas" existe o botão de nova campanha. É preciso informar nome, data, categoria e subcategoria. A categoria define quais ações-modelo o sistema sugere depois. Ao salvar, a campanha aparece no calendário e já pode receber ações. Também dá para partir de uma campanha sugerida pelo sistema: elas vêm prontas com uma lista de ações do método, e podem ser ajustadas depois de adicionadas.'),

('O que são as ações de uma campanha', 'sistema', 30, array['acoes','tarefas','prazo'],
'Cada campanha tem uma lista de ações — as tarefas que precisam acontecer para ela sair do papel. Uma ação tem o que fazer, quantos dias antes da entrega precisa estar pronta, a data de entrega calculada a partir disso, um responsável e um status. Ao marcar a ação como concluída, o progresso da campanha sobe. A ordem das ações pode ser ajustada arrastando.'),

('Onde vejo o que está atrasado', 'sistema', 40, array['proximas acoes','atraso','prazo'],
'A tela "Próximas Ações" reúne, de todas as campanhas, o que está por vir e o que já passou do prazo, ordenado por data de entrega. É a tela do dia a dia: quem quer saber "o que eu preciso fazer agora" olha ali, não no calendário.'),

('Como funciona o funil do CRM', 'sistema', 50, array['crm','funil','leads','negocios'],
'Em CRM > Funil ficam os negócios em andamento, organizados em colunas por etapa. Arrastar o cartão de uma coluna para outra muda a etapa do negócio, e cada mudança fica registrada no histórico — dá para saber quanto tempo o negócio ficou em cada etapa. Ao marcar um negócio como perdido, o sistema pede o motivo.'),

('Como cadastrar clientes', 'sistema', 60, array['crm','cliente','cadastro'],
'Em CRM > Clientes ficam os contatos do buffet. Um cliente tem dados de contato, endereço, tags, restrições alimentares e consentimento de LGPD. Cada cliente pode ter vários contatos vinculados (por exemplo, a noiva e a mãe da noiva) e documentos anexados. O botão de WhatsApp na listagem abre a conversa com o número cadastrado.'),

('Fornecedores e parceiros', 'sistema', 70, array['crm','fornecedor','parceiro'],
'Em CRM > Fornecedores ficam quem fornece para o buffet, com dados fiscais, bancários e avaliação. Em CRM > Parceiros ficam as relações de mão dupla — quem indica e recebe indicação. O mesmo cadastro pode ser fornecedor e parceiro ao mesmo tempo; os dois menus mostram o mesmo cadastro sob recortes diferentes.'),

('Como adicionar alguém à minha equipe', 'sistema', 80, array['equipe','membro','permissao'],
'O dono do buffet cria os acessos da equipe em Configurações. Ao cadastrar um membro, é definida a senha inicial e o papel dele. Existem três papéis: leitura (só visualiza), editor (edita as ações em que é o responsável) e admin de equipe (edita tudo do buffet). Todos enxergam o mesmo calendário do dono — a equipe trabalha junto, não em calendários separados. Também dá para resetar a senha ou revogar o acesso de um membro pela mesma tela.'),

('O que é a tela Soluções Regra 3', 'sistema', 90, array['solucoes','conteudo','material'],
'É a área de conteúdo curado pela Regra 3: materiais, vídeos e links úteis sobre o método. O conteúdo é publicado pela equipe da Regra 3 e fica disponível para todos os usuários. Não é editável pelo buffet.'),

('Como altero meus dados e minha senha', 'sistema', 100, array['perfil','senha','dados'],
'Em "Meus Dados" o usuário altera nome, e-mail, foto e senha. Trocar o e-mail muda também o login. Se o usuário estiver sem acesso à conta, o caminho é o "Esqueci minha senha" da tela de login, ou pedir para a Regra 3 enviar um e-mail de recuperação.'),

('Como falo com o suporte da Regra 3', 'sistema', 110, array['suporte','ajuda','chamado'],
'Pelo próprio assistente: se ele não souber responder, é só pedir para abrir um chamado. O chamado vai para a equipe da Regra 3 com o histórico da conversa anexado, e a resposta volta pelo mesmo lugar. O usuário acompanha os chamados abertos pelo painel do assistente.')

on conflict (titulo) do nothing;

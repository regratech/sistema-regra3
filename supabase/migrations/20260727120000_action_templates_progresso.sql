-- ============================================================================
-- CALENDÁRIO — Pacotes de ações (modelos) + progresso por evento
--   * calendario.action_templates: ações-modelo por categoria+subcategoria do
--     evento; admin edita, todos leem. Ao criar um evento, o app copia o pacote
--     correspondente para calendario.actions.
--   * calendario.event_progress: view (security_invoker) com done/total por
--     evento para exibir o andamento (%), respeitando o RLS do usuário.
-- ============================================================================

create table if not exists calendario.action_templates (
  id                uuid primary key default gen_random_uuid(),
  event_category    text not null,
  event_subcategory text not null,
  category_key      text not null,
  what_to_do        text not null,
  days_to_delivery  integer,
  sort_order        integer not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists idx_action_templates_cat
  on calendario.action_templates(event_category, event_subcategory);

alter table calendario.action_templates enable row level security;

create policy tpl_select on calendario.action_templates
  for select to authenticated using (true);
create policy tpl_admin_ins on calendario.action_templates
  for insert to authenticated with check (calendario.has_role(auth.uid(),'admin'));
create policy tpl_admin_upd on calendario.action_templates
  for update to authenticated using (calendario.has_role(auth.uid(),'admin'));
create policy tpl_admin_del on calendario.action_templates
  for delete to authenticated using (calendario.has_role(auth.uid(),'admin'));

drop trigger if exists trg_action_templates_updated on calendario.action_templates;
create trigger trg_action_templates_updated
  before update on calendario.action_templates
  for each row execute function calendario.set_updated_at();

grant select, insert, update, delete on calendario.action_templates to authenticated, service_role;

-- Seed: pacote atual do método (comemorativas / Principais) — 36 ações
insert into calendario.action_templates (event_category, event_subcategory, category_key, what_to_do, days_to_delivery, sort_order) values
('comemorativas','Principais','Criação de cardápio exclusivo','Definir o diferencial do cardápio',40,0),
('comemorativas','Principais','Criação de cardápio exclusivo','Buscar referências',40,1),
('comemorativas','Principais','Criação de cardápio exclusivo','Definir itens',39,2),
('comemorativas','Principais','Criação de cardápio exclusivo','Precificar cardápio e definir valor de venda',38,3),
('comemorativas','Principais','Criação de cardápio exclusivo','Cardápio Pronto',37,4),
('comemorativas','Principais','Criação da ativação de venda','Definir os canais de comunicação',38,5),
('comemorativas','Principais','Criação da ativação de venda','Criação de textos',38,6),
('comemorativas','Principais','Criação da ativação de venda','Escolha de fotos',37,7),
('comemorativas','Principais','Criação da ativação de venda','Criação de artes',37,8),
('comemorativas','Principais','Criação da ativação de venda','Campanha pronta',30,9),
('comemorativas','Principais','Produção de fotos','Escolher louças e pratos',36,10),
('comemorativas','Principais','Produção de fotos','Escolher itens que serão fotografados',36,11),
('comemorativas','Principais','Produção de fotos','Alinhamento com a cozinha',37,12),
('comemorativas','Principais','Produção de fotos','Contratar fotógrafo (Se necessário)',40,13),
('comemorativas','Principais','Produção de fotos','Sessão de Fotos',34,14),
('comemorativas','Principais','Produção de fotos','Fotos prontas',32,15),
('comemorativas','Principais','Posts','Chamada para a ativação',30,16),
('comemorativas','Principais','Posts','Cardápio',28,17),
('comemorativas','Principais','Posts','Detalhes do cardápio',27,18),
('comemorativas','Principais','Posts','Último dia para realizar o pedido',10,19),
('comemorativas','Principais','Posts','Encerrando pedidos!',8,20),
('comemorativas','Principais','Posts','Homenagem ao dia!',1,21),
('comemorativas','Principais','Sugestão de stories','Bastidores do preparo 1',38,22),
('comemorativas','Principais','Sugestão de stories','Bastidores do preparo 2',34,23),
('comemorativas','Principais','Sugestão de stories','Bastidores do preparo 3',20,24),
('comemorativas','Principais','Sugestão de stories','Bastidores do preparo 4',12,25),
('comemorativas','Principais','Sugestão de stories','Bastidores do preparo 5',8,26),
('comemorativas','Principais','Sugestão de stories','Bastidores do preparo 6',1,27),
('comemorativas','Principais','E-mail MKT','Chamada para a ativação',30,28),
('comemorativas','Principais','E-mail MKT','Cardápio',28,29),
('comemorativas','Principais','E-mail MKT','Detalhes do cardápio',27,30),
('comemorativas','Principais','E-mail MKT','Último dia para realizar o pedido',10,31),
('comemorativas','Principais','E-mail MKT','Pedidos Encerrados!',8,32),
('comemorativas','Principais','E-mail MKT','Homenagem ao dia!',1,33),
('comemorativas','Principais','Sugestão de serviços','Exposição em feira',0,34),
('comemorativas','Principais','Sugestão de serviços','Abertura da Loja no final de semana',0,35);

create or replace view calendario.event_progress
with (security_invoker = true) as
select e.id as event_id,
       count(a.id) filter (where not a.hidden) as total,
       count(a.id) filter (where not a.hidden and a.status = 'Concluído') as done
from calendario.events e
left join calendario.actions a on a.event_id = e.id
group by e.id;

grant select on calendario.event_progress to authenticated, service_role;

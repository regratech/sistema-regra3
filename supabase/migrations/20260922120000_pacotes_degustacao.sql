-- Pacotes de Degustação: o checklist do método (planilha
-- Checklist_Degustacoes_Regra3.xlsx) vira as Ações padrão de dois pacotes.
--
--   Degustação individual  (a subcategoria "Degustação" renomeada)
--   Degustação coletiva    (subcategoria nova)
--
-- Cada item da planilha é uma ação, cada etapa é um bloco. As 8 perguntas da
-- aba "Alinhamento da equipe" entram como a etapa "Alinhamento pré-degustação
-- (10 minutos)", logo antes do atendimento. As abas "Leitura comercial" e "Pós
-- degustação" são registros por cliente, não checklist: ficam fora.
--
-- As colunas "Responsável" e "Quando" da planilha viram as colunas do pacote
-- "Função" e "Quando", e cada ação JÁ NASCE com o valor da planilha. Para isso:
--   1. action_templates.campos_extras guarda o valor padrão de cada coluna
--      ({coluna_id: valor}, o mesmo formato de actions.campos_extras);
--   2. um gatilho BEFORE INSERT em calendario.actions copia esse padrão para a
--      ação criada a partir do pacote. Gatilho, e não código na tela, porque
--      são quatro caminhos que criam ação a partir do pacote (formulário de
--      evento, publicar do catálogo, seed do calendário e propagate_new_event)
--      e esquecer um deixaria eventos nascendo vazios.
-- O buffet troca o valor dentro do evento como qualquer coluna (campos_extras
-- é campo da execução: vale até em ação travada). O admin troca o padrão na
-- aba Ações padrão, e o novo padrão vale para os próximos eventos.
--
-- "Observações" da planilha já existe em toda ação (a nota). "Resultado /
-- próximo passo" vira coluna de texto do pacote, sem padrão e sem ser exigida
-- no formulário de nova ação (acao_colunas.obrigatoria, coluna nova).
--
-- PRAZO (days_to_delivery = dias ANTES da data da degustação; negativo = dias
-- DEPOIS). Tabela escolhida pelo dono em 22/09/2026:
--   Com antecedência 30 | Na confirmação 7 | Antes da degustação 2
--   Antes do evento 2 | 1 dia antes 1 | Antes da chegada, Antes da abertura,
--   Na chegada, Início, Durante, Durante/final e Final 0 | Até 24h -1
--   Até 5 dias -5 | Após o evento -7
--
-- As ações nascem TRAVADAS (editable e hideable false), a pedido do dono.
--
-- Nenhum evento usa relacionamento/Degustação (conferido em 22/09/2026: 0
-- eventos, 0 campanhas do catálogo, 0 colunas de pacote). Nada a propagar.
set local lock_timeout = '5s';

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. CÓPIA DE SEGURANÇA (schema arquivo_20260911, o mesmo das outras cargas)
-- ═══════════════════════════════════════════════════════════════════════════
create schema if not exists arquivo_20260911;
create table if not exists arquivo_20260911.calendario__action_templates__antes_degustacao as
  select * from calendario.action_templates where event_category = 'relacionamento';
create table if not exists arquivo_20260911.calendario__event_subcategories__antes_degustacao as
  select * from calendario.event_subcategories where category_key = 'relacionamento';

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. VALOR PADRÃO DAS COLUNAS NO PACOTE
-- ═══════════════════════════════════════════════════════════════════════════
alter table calendario.action_templates
  add column if not exists campos_extras jsonb not null default '{}'::jsonb;

comment on column calendario.action_templates.campos_extras is
  'Valor padrão das colunas personalizadas ({coluna_id: valor}). O gatilho actions_valores_do_pacote copia para a ação criada a partir do pacote.';

-- Casa a ação nova com o modelo pelo pacote do evento (categoria e
-- subcategoria) mais etapa e texto: é assim que a trava (propagate_trava_acao)
-- já reconhece a ação do método. O que vier preenchido na própria ação ganha
-- do padrão (o formulário de nova ação, por exemplo, manda os campos que o
-- buffet escolheu).
--
-- security definer: o gatilho roda também dentro de propagate_new_event e do
-- insert de quem não é admin; ler o evento e o pacote não pode depender do
-- RLS de quem inseriu. Só lê, e só a linha do evento da própria ação.
create or replace function calendario.acao_valores_do_pacote()
returns trigger
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  _padrao jsonb;
begin
  select t.campos_extras into _padrao
    from calendario.events e
    join calendario.action_templates t
      on t.event_category = e.event_category
     and t.event_subcategory = e.event_subcategory
   where e.id = new.event_id
     and t.category_key = new.category_key
     and t.what_to_do = new.what_to_do
     and t.campos_extras <> '{}'::jsonb
   order by t.sort_order
   limit 1;

  if _padrao is not null then
    new.campos_extras := _padrao || coalesce(new.campos_extras, '{}'::jsonb);
  end if;
  return new;
end;
$$;

create or replace trigger actions_valores_do_pacote
  before insert on calendario.actions
  for each row execute function calendario.acao_valores_do_pacote();

-- Função de gatilho não é RPC: sem isto ela aparece em /rest/v1/rpc e no
-- advisor (lints 0028 e 0029), como aconteceu com acao_trava_do_admin. O
-- gatilho continua disparando: EXECUTE só é exigido para criar o trigger.
revoke execute on function calendario.acao_valores_do_pacote() from public, anon, authenticated;

-- "Resultado / próximo passo" não pode ser exigido no formulário de nova ação:
-- ninguém sabe o resultado de uma ação que ainda não aconteceu. As outras
-- colunas seguem obrigatórias, como sempre foram.
alter table calendario.acao_colunas
  add column if not exists obrigatoria boolean not null default true;

comment on column calendario.acao_colunas.obrigatoria is
  'Exigida no formulário de nova ação? Falso para colunas preenchidas depois, como o resultado.';

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. SUBCATEGORIAS: "Degustação" vira "Degustação individual" e nasce a coletiva
-- ═══════════════════════════════════════════════════════════════════════════
-- Mesmo roteiro da RPC renomear_subcategoria (que exige sessão de admin e por
-- isso não roda aqui): pacote, catálogo, eventos e por último o nome. A
-- comparação normaliza o acento (NFC) porque a FK das colunas compara byte a
-- byte.
do $$
declare
  _orfaos int;
begin
  -- Nome novo já usado por conteúdo solto (subcategoria excluída pela tela só
  -- apaga a linha da lista): renomear para cá fundiria os dois pacotes. Mesma
  -- recusa da RPC.
  select count(*) into _orfaos from (
    select 1 from calendario.action_templates
     where event_category = 'relacionamento' and event_subcategory in ('Degustação individual', 'Degustação coletiva')
    union all
    select 1 from calendario.suggested_events
     where event_category = 'relacionamento' and event_subcategory in ('Degustação individual', 'Degustação coletiva')
    union all
    select 1 from calendario.events
     where event_category = 'relacionamento' and event_subcategory in ('Degustação individual', 'Degustação coletiva')
  ) x
  where not exists (
    select 1 from calendario.event_subcategories
     where category_key = 'relacionamento' and name = 'Degustação individual');
  if _orfaos > 0 then
    raise exception 'Já existe conteúdo solto com o nome "Degustação individual" ou "Degustação coletiva" (% registros). Confira antes de aplicar.', _orfaos;
  end if;

  if not exists (
       select 1 from calendario.event_subcategories
        where category_key = 'relacionamento'
          and (normalize(name, NFC) = normalize('Degustação', NFC) or name = 'Degustação individual'))
  then
    raise exception 'A subcategoria "Degustação" não existe mais em relacionamento. Confira antes de aplicar.';
  end if;

  if exists (
       select 1 from calendario.event_subcategories
        where category_key = 'relacionamento' and normalize(name, NFC) = normalize('Degustação', NFC))
     and not exists (
       select 1 from calendario.event_subcategories
        where category_key = 'relacionamento' and name = 'Degustação individual')
  then
    update calendario.action_templates
       set event_subcategory = 'Degustação individual'
     where event_category = 'relacionamento' and normalize(event_subcategory, NFC) = normalize('Degustação', NFC);
    update calendario.suggested_events
       set event_subcategory = 'Degustação individual'
     where event_category = 'relacionamento' and normalize(event_subcategory, NFC) = normalize('Degustação', NFC);
    update calendario.events
       set event_subcategory = 'Degustação individual', updated_at = now()
     where event_category = 'relacionamento' and normalize(event_subcategory, NFC) = normalize('Degustação', NFC);
    update calendario.event_subcategories
       set name = 'Degustação individual'
     where category_key = 'relacionamento' and normalize(name, NFC) = normalize('Degustação', NFC);
  end if;
end;
$$;

-- A coletiva entra logo depois da individual: as que vêm depois descem uma casa.
update calendario.event_subcategories s
   set sort_order = s.sort_order + 1
  from calendario.event_subcategories ind
 where ind.category_key = 'relacionamento' and ind.name = 'Degustação individual'
   and s.category_key = 'relacionamento' and s.sort_order > ind.sort_order
   and not exists (
     select 1 from calendario.event_subcategories
      where category_key = 'relacionamento' and name = 'Degustação coletiva');

insert into calendario.event_subcategories (category_key, name, sort_order)
select 'relacionamento', 'Degustação coletiva', ind.sort_order + 1
  from calendario.event_subcategories ind
 where ind.category_key = 'relacionamento' and ind.name = 'Degustação individual'
on conflict (category_key, name) do nothing;

-- A ação provisória que estava no pacote sai.
delete from calendario.action_templates
 where event_category = 'relacionamento' and event_subcategory = 'Degustação individual'
   and category_key = 'Ações com cardápio já existente' and what_to_do = 'Ação degustação';

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. COLUNAS DOS DOIS PACOTES (id fixo: o padrão de cada ação aponta para ele)
-- ═══════════════════════════════════════════════════════════════════════════
-- Ordem na tabela: O que fazer (20), Função (22), Quando (24), Entrega (30)...
-- Resultado fica no fim (80), depois de Responsável (60).
insert into calendario.acao_colunas
  (id, label, tipo, opcoes, escopo, etapas, todas_etapas, sort_order, obrigatoria, pacote_categoria, pacote_subcategoria)
values
  ('ae40b484-7aac-4de5-9650-8adbc4d7c5c9', 'Função', 'dropdown',
   array['Comercial', 'Vendedor', 'Chef', 'Operação', 'Gestão', 'Recepção',
         'Vendedor + chef', 'Vendedor + chef/dono', 'Chef + vendedor'],
   'campanha', '{}', true, 22, true, 'relacionamento', 'Degustação individual'),
  ('8bfaadf9-941f-4544-8c0c-6626e2e9a860', 'Quando', 'dropdown',
   array['Antes da degustação', 'Antes da chegada', 'Na chegada', 'Durante', 'Final', 'Até 24h'],
   'campanha', '{}', true, 24, true, 'relacionamento', 'Degustação individual'),
  ('9f14c834-e620-425c-85c3-fd10e643c1f8', 'Resultado / próximo passo', 'texto', '{}',
   'campanha', '{}', true, 80, false, 'relacionamento', 'Degustação individual'),
  ('4f8264f6-d482-420f-b5ec-6b44c572b970', 'Função', 'dropdown',
   array['Comercial', 'Vendedor', 'Chef', 'Operação', 'Gestão', 'Recepção',
         'Gestão + operação', 'Chef + operação', 'Comercial/marketing', 'Comercial/recepção', 'Comercial/gestão'],
   'campanha', '{}', true, 22, true, 'relacionamento', 'Degustação coletiva'),
  ('74dedd57-6d14-4874-9442-1fb317ea88eb', 'Quando', 'dropdown',
   array['Com antecedência', 'Na confirmação', 'Antes do evento', '1 dia antes', 'Antes da abertura',
         'Na chegada', 'Início', 'Durante', 'Durante/final', 'Final', 'Até 24h', 'Até 5 dias', 'Após o evento'],
   'campanha', '{}', true, 24, true, 'relacionamento', 'Degustação coletiva'),
  ('f2485795-f60f-4ed7-a7eb-9b29f1de8948', 'Resultado / próximo passo', 'texto', '{}',
   'campanha', '{}', true, 80, false, 'relacionamento', 'Degustação coletiva')
on conflict (id) do nothing;

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. AS AÇÕES (ordem = sort_order; etapas contínuas, na ordem da planilha)
-- ═══════════════════════════════════════════════════════════════════════════
with modelo(sub, ordem, etapa, texto, dias, funcao, quando) as (values
  -- ── Degustação individual ──
  ('Degustação individual',  1, 'Preparação comercial', 'Briefing do cliente preenchido: nomes, tipo de evento, data, convidados e demais informações disponíveis', 2, 'Comercial', 'Antes da degustação'),
  ('Degustação individual',  2, 'Preparação comercial', 'Histórico da negociação revisado: proposta, dúvidas, objeções e estágio da decisão', 2, 'Vendedor', 'Antes da degustação'),
  ('Degustação individual',  3, 'Preparação comercial', 'Principais desejos e prioridades do cliente identificados', 2, 'Vendedor', 'Antes da degustação'),
  ('Degustação individual',  4, 'Preparação comercial', 'Participantes da decisão identificados e presença confirmada', 2, 'Vendedor', 'Antes da degustação'),
  ('Degustação individual',  5, 'Alinhamento da equipe', 'Definir quem conduz o atendimento e quem apoia', 2, 'Vendedor', 'Antes da degustação'),
  ('Degustação individual',  6, 'Alinhamento da equipe', 'Chef e/ou dono recebem o briefing e sabem o perfil do cliente', 2, 'Vendedor + chef/dono', 'Antes da degustação'),
  ('Degustação individual',  7, 'Alinhamento da equipe', 'Definir quais pratos, diferenciais e argumentos merecem destaque', 2, 'Vendedor + chef', 'Antes da degustação'),
  ('Degustação individual',  8, 'Alinhamento da equipe', 'Alinhar informações comerciais: preços, condições, prazos e próximos passos', 2, 'Comercial', 'Antes da degustação'),
  ('Degustação individual',  9, 'Preparação da experiência', 'Mesa, ambiente e materiais preparados para atendimento exclusivo', 0, 'Operação', 'Antes da chegada'),
  ('Degustação individual', 10, 'Preparação da experiência', 'Cardápio e materiais visuais de apoio disponíveis', 0, 'Comercial', 'Antes da chegada'),
  ('Degustação individual', 11, 'Preparação da experiência', 'Sequência e apresentação dos pratos definidas', 0, 'Chef', 'Antes da chegada'),
  ('Degustação individual', 12, 'Alinhamento pré-degustação (10 minutos)', 'Quem são os clientes de hoje?', 0, 'Vendedor', 'Antes da chegada'),
  ('Degustação individual', 13, 'Alinhamento pré-degustação (10 minutos)', 'Quem está mais próximo da decisão?', 0, 'Vendedor', 'Antes da chegada'),
  ('Degustação individual', 14, 'Alinhamento pré-degustação (10 minutos)', 'Qual é a principal oportunidade comercial?', 0, 'Vendedor', 'Antes da chegada'),
  ('Degustação individual', 15, 'Alinhamento pré-degustação (10 minutos)', 'Quais dúvidas ou objeções já apareceram?', 0, 'Vendedor', 'Antes da chegada'),
  ('Degustação individual', 16, 'Alinhamento pré-degustação (10 minutos)', 'Quem será responsável por cada atendimento?', 0, 'Vendedor', 'Antes da chegada'),
  ('Degustação individual', 17, 'Alinhamento pré-degustação (10 minutos)', 'Qual produto, serviço ou diferencial precisa ganhar destaque?', 0, 'Vendedor', 'Antes da chegada'),
  ('Degustação individual', 18, 'Alinhamento pré-degustação (10 minutos)', 'Quais informações comerciais precisam estar alinhadas entre todos?', 0, 'Vendedor', 'Antes da chegada'),
  ('Degustação individual', 19, 'Alinhamento pré-degustação (10 minutos)', 'Qual próximo passo queremos conquistar ao final da degustação?', 0, 'Vendedor', 'Antes da chegada'),
  ('Degustação individual', 20, 'Atendimento', 'Receber o cliente de forma personalizada e retomar o contexto do evento', 0, 'Vendedor', 'Na chegada'),
  ('Degustação individual', 21, 'Atendimento', 'Apresentar os pratos conectando cada escolha às necessidades do cliente', 0, 'Chef + vendedor', 'Durante'),
  ('Degustação individual', 22, 'Atendimento', 'Observar reações, preferências, dúvidas e sinais de compra', 0, 'Vendedor', 'Durante'),
  ('Degustação individual', 23, 'Atendimento', 'Responder objeções e dúvidas sem transferir informações desencontradas', 0, 'Vendedor + chef/dono', 'Durante'),
  ('Degustação individual', 24, 'Atendimento', 'Confirmar se a proposta apresentada faz sentido para o cliente', 0, 'Vendedor', 'Final'),
  ('Degustação individual', 25, 'Conversão', 'Perguntar sobre a percepção do cliente e identificar o nível de interesse', 0, 'Vendedor', 'Final'),
  ('Degustação individual', 26, 'Conversão', 'Definir claramente o próximo passo da negociação', 0, 'Vendedor', 'Final'),
  ('Degustação individual', 27, 'Conversão', 'Registrar pendências que impedem o fechamento', 0, 'Vendedor', 'Final'),
  ('Degustação individual', 28, 'Pós-degustação', 'Enviar agradecimento e reforçar os principais pontos conversados', -1, 'Comercial', 'Até 24h'),
  ('Degustação individual', 29, 'Pós-degustação', 'Atualizar CRM e classificar o lead conforme o estágio da decisão', -1, 'Comercial', 'Até 24h'),
  ('Degustação individual', 30, 'Pós-degustação', 'Agendar follow up com data e objetivo definidos', -1, 'Vendedor', 'Até 24h'),
  -- ── Degustação coletiva ──
  ('Degustação coletiva',  1, 'Planejamento', 'Definir data, horário, capacidade e quantidade de clientes/mesas', 30, 'Gestão', 'Com antecedência'),
  ('Degustação coletiva',  2, 'Planejamento', 'Definir formato do evento, cronograma e tempo previsto por etapa', 30, 'Gestão + operação', 'Com antecedência'),
  ('Degustação coletiva',  3, 'Planejamento', 'Definir parceiros envolvidos e responsabilidades de cada um, quando houver', 30, 'Gestão', 'Com antecedência'),
  ('Degustação coletiva',  4, 'Planejamento', 'Preparar divulgação e convite para leads ativos e canais do buffet', 30, 'Comercial/marketing', 'Com antecedência'),
  ('Degustação coletiva',  5, 'Inscrição e confirmação', 'Registrar nome, telefone, tipo de evento, data desejada e horário de preferência', 7, 'Comercial', 'Na confirmação'),
  ('Degustação coletiva',  6, 'Inscrição e confirmação', 'Organizar lista de convidados por horários e mesas', 2, 'Comercial', 'Antes do evento'),
  ('Degustação coletiva',  7, 'Inscrição e confirmação', 'Enviar confirmação e lembrete com horário, endereço e estacionamento', 1, 'Comercial', '1 dia antes'),
  ('Degustação coletiva',  8, 'Preparação comercial', 'Revisar os briefings e identificar clientes em estágio avançado de decisão', 2, 'Comercial', 'Antes do evento'),
  ('Degustação coletiva',  9, 'Preparação comercial', 'Definir responsável comercial por cada cliente ou mesa, quando possível', 2, 'Comercial', 'Antes do evento'),
  ('Degustação coletiva', 10, 'Preparação comercial', 'Separar materiais visuais, cardápios, QR codes e contatos', 2, 'Comercial', 'Antes do evento'),
  ('Degustação coletiva', 11, 'Preparação operacional', 'Revisar montagem das mesas, recepção, circulação e identificação dos convidados', 0, 'Operação', 'Antes da abertura'),
  ('Degustação coletiva', 12, 'Preparação operacional', 'Revisar sequência de serviço, porções e apresentação dos pratos', 0, 'Chef + operação', 'Antes da abertura'),
  ('Degustação coletiva', 13, 'Preparação operacional', 'Alinhar equipe sobre horários, funções e padrão de atendimento', 0, 'Gestão', 'Antes da abertura'),
  ('Degustação coletiva', 14, 'Alinhamento comercial', 'Reforçar que a degustação também é uma oportunidade de venda', 0, 'Gestão', 'Antes da abertura'),
  ('Degustação coletiva', 15, 'Alinhamento comercial', 'Definir como serão identificados os clientes quentes, mornos e frios', 0, 'Comercial', 'Antes da abertura'),
  ('Degustação coletiva', 16, 'Alinhamento comercial', 'Definir abordagem e próximo passo esperado para cada perfil', 0, 'Comercial', 'Antes da abertura'),
  ('Degustação coletiva', 17, 'Alinhamento pré-degustação (10 minutos)', 'Quem são os clientes de hoje?', 0, 'Gestão', 'Antes da abertura'),
  ('Degustação coletiva', 18, 'Alinhamento pré-degustação (10 minutos)', 'Quem está mais próximo da decisão?', 0, 'Gestão', 'Antes da abertura'),
  ('Degustação coletiva', 19, 'Alinhamento pré-degustação (10 minutos)', 'Qual é a principal oportunidade comercial?', 0, 'Gestão', 'Antes da abertura'),
  ('Degustação coletiva', 20, 'Alinhamento pré-degustação (10 minutos)', 'Quais dúvidas ou objeções já apareceram?', 0, 'Gestão', 'Antes da abertura'),
  ('Degustação coletiva', 21, 'Alinhamento pré-degustação (10 minutos)', 'Quem será responsável por cada atendimento?', 0, 'Gestão', 'Antes da abertura'),
  ('Degustação coletiva', 22, 'Alinhamento pré-degustação (10 minutos)', 'Qual produto, serviço ou diferencial precisa ganhar destaque?', 0, 'Gestão', 'Antes da abertura'),
  ('Degustação coletiva', 23, 'Alinhamento pré-degustação (10 minutos)', 'Quais informações comerciais precisam estar alinhadas entre todos?', 0, 'Gestão', 'Antes da abertura'),
  ('Degustação coletiva', 24, 'Alinhamento pré-degustação (10 minutos)', 'Qual próximo passo queremos conquistar ao final da degustação?', 0, 'Gestão', 'Antes da abertura'),
  ('Degustação coletiva', 25, 'Recepção', 'Recepcionar e conferir os convidados pela lista', 0, 'Recepção', 'Na chegada'),
  ('Degustação coletiva', 26, 'Recepção', 'Encaminhar cada cliente para a mesa/horário correto', 0, 'Recepção', 'Na chegada'),
  ('Degustação coletiva', 27, 'Atendimento', 'Apresentar o buffet de forma breve e objetiva', 0, 'Comercial/recepção', 'Início'),
  ('Degustação coletiva', 28, 'Atendimento', 'Executar o serviço conforme cronograma definido', 0, 'Operação', 'Durante'),
  ('Degustação coletiva', 29, 'Atendimento', 'Circular entre as mesas e criar contato individual com os clientes', 0, 'Comercial/gestão', 'Durante'),
  ('Degustação coletiva', 30, 'Atendimento', 'Observar reações, dúvidas e sinais de intenção de compra', 0, 'Comercial', 'Durante'),
  ('Degustação coletiva', 31, 'Atendimento', 'Registrar ou sinalizar clientes em momento de decisão', 0, 'Comercial', 'Durante'),
  ('Degustação coletiva', 32, 'Conversão', 'Convidar clientes interessados para conversa individual ou próximo passo comercial', 0, 'Vendedor', 'Durante/final'),
  ('Degustação coletiva', 33, 'Conversão', 'Registrar dúvidas e objeções que ficaram sem resolução', 0, 'Vendedor', 'Final'),
  ('Degustação coletiva', 34, 'Pós-evento', 'Enviar agradecimento aos participantes', -1, 'Comercial', 'Até 24h'),
  ('Degustação coletiva', 35, 'Pós-evento', 'Atualizar CRM e classificar os leads', -1, 'Comercial', 'Até 24h'),
  ('Degustação coletiva', 36, 'Pós-evento', 'Leads quentes recebem contato direto do responsável comercial', -1, 'Vendedor', 'Até 24h'),
  ('Degustação coletiva', 37, 'Pós-evento', 'Leads mornos entram em nova cadência de follow up', -5, 'Comercial', 'Até 5 dias'),
  ('Degustação coletiva', 38, 'Pós-evento', 'Registrar aprendizados e pontos de melhoria para a próxima edição', -7, 'Gestão', 'Após o evento')
),
coluna(sub, funcao_id, quando_id) as (values
  ('Degustação individual', 'ae40b484-7aac-4de5-9650-8adbc4d7c5c9', '8bfaadf9-941f-4544-8c0c-6626e2e9a860'),
  ('Degustação coletiva',   '4f8264f6-d482-420f-b5ec-6b44c572b970', '74dedd57-6d14-4874-9442-1fb317ea88eb')
)
insert into calendario.action_templates
  (event_category, event_subcategory, category_key, what_to_do, days_to_delivery,
   sort_order, editable, hideable, campos_extras)
select 'relacionamento', m.sub, m.etapa, m.texto, m.dias,
       m.ordem, false, false, jsonb_build_object(c.funcao_id, m.funcao, c.quando_id, m.quando)
  from modelo m
  join coluna c on c.sub = m.sub
 where not exists (
   select 1 from calendario.action_templates t
    where t.event_category = 'relacionamento' and t.event_subcategory = m.sub
      and t.category_key = m.etapa and t.what_to_do = m.texto);

-- Conferência (rodar à mão):
-- select event_subcategory, count(*) from calendario.action_templates
--  where event_category = 'relacionamento' group by 1;            -- 30 e 38
-- select name, sort_order from calendario.event_subcategories
--  where category_key = 'relacionamento' order by sort_order;     -- Workshop, individual, coletiva, Eventos do setor, Prospecção
-- Voltar atrás: apagar os templates e as 6 colunas pelos ids acima, dropar o
-- gatilho e a função, e restaurar das duas tabelas __antes_degustacao.

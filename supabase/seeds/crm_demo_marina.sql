-- ════════════════════════════════════════════════════════════════════════════
-- CRM — Dados de demonstração do buffet da Marina Barbosa
-- ════════════════════════════════════════════════════════════════════════════
-- Conta: marinabarbosa.ntnbx@teste.local (dona de buffet, com equipe própria).
--
-- Conjunto DIFERENTE do crm_demo.sql de propósito: assim a visão "Todos os
-- buffets" do admin mostra buffets distintos, e não a mesma lista repetida.
-- Persona: buffet de Campinas, forte em festa infantil e formatura.
--
-- Rodar: cole no SQL Editor do Supabase. É idempotente (não duplica).
-- Limpar: mesmo bloco do fim de crm_demo.sql, trocando o e-mail.
--
-- A empresa é criada sozinha no primeiro acesso ao CRM (public.minha_empresa()),
-- então este arquivo pressupõe que a conta já entrou no sistema pelo menos uma vez.

-- ── Clientes ────────────────────────────────────────────────────────────────
with alvo as (
  select e.id as empresa_id from public.empresa e
  join calendario.profiles p on p.user_id = e.dono_user_id
  where p.email = 'marinabarbosa.ntnbx@teste.local'
),
d(nome, tipo_pessoa, razao_social, documento, telefone, email, origem, status, tags,
  cidade, uf, bairro, nasc, restricoes, preferencias, obs, c_contato, c_imagem, dias) as (values
  ('Renata Sacchi',              'pf', null, '39822114500', '11974410001','renata.sacchi@email.com', 'instagram',          'ativo',      array['infantil'],                'Campinas','SP','Cambuí',        '1992-02-17'::date, 'Aniversariante intolerante à lactose — bolo e docinhos sem leite.', 'Adora mesa de algodão-doce.', 'Já fez 2 festas com a gente.', true,  true,  330),
  ('Grupo Educacional Novo Tempo','pj','Novo Tempo Educação e Cultura Ltda','15987456000188','1932220002','eventos@novotempo.edu.br','indicacao_cliente','ativo',array['formatura'],      'Campinas','SP','Centro',        null, null, 'Formatura do 9º ano e do 3º colegial, sempre em dezembro.', 'Fecha os dois eventos juntos.', true, true, 540),
  ('Thiago Menezes',             'pf', null, '47155208899', '11974410003','thiago.menezes@email.com','indicacao_parceiro', 'negociacao', array['casamento'],               'Valinhos','SP','Jardim Pinheiros','1988-06-09'::date, null, 'Quer churrasco premium no lugar do buffet tradicional.', 'Indicado pela Bianca Assessoria.', true, false, 33),
  ('Larissa Fontana',            'pf', null, null,          '11974410004','lari.fontana@email.com',  'instagram',          'lead',       array['debutante'],               'Campinas','SP','Taquaral',      '1980-10-23'::date, null, null, 'Filha faz 15 anos em maio.', true,  false, 12),
  ('Padaria Trigo de Ouro',      'pj', 'Trigo de Ouro Panificadora Ltda','25874136000122','1932220005','contato@trigodeouro.com.br','passou_na_porta','lead',array['corporativo'],       'Campinas','SP','Vila Industrial',null, null, 'Confraternização dos funcionários, 60 pessoas.', null, false, false, 7),
  ('Vanessa e Rodrigo Teixeira', 'pf', null, '52369874100', '11974410006','vane.teixeira@email.com', 'google',             'ativo',      array['casamento'],               'Vinhedo','SP','Centro',         '1995-01-14'::date, 'Mãe do noivo diabética — sobremesas sem açúcar em mesa separada.', 'Gostaram muito do bolo de nozes na degustação.', 'Casamento no Recanto Azul.', true, true, 190),
  ('Clínica Bem Viver',          'pj', 'Bem Viver Serviços Médicos Ltda','36985214000177','1932220007','adm@bemviver.com.br',      'site',              'negociacao', array['corporativo'],   'Campinas','SP','Cambuí',        null, null, 'Coquetel de 10 anos da clínica.', null, true, false, 19),
  ('Otávio Bandeira',            'pf', null, null,          '11974410008','otavio.b@email.com',      'feira',              'perdido',    array['aniversario'],             'Indaiatuba','SP','Centro',      '1975-08-30'::date, null, null, 'Achou o valor alto, adiou a festa.', false, false, 95),
  ('Sabrina Rocha',              'pf', null, '61478523699', '11974410009','sabrina.rocha@email.com', 'whatsapp',           'lead',       array['infantil'],                'Campinas','SP','Barão Geraldo','1993-04-05'::date, 'Alergia a corante artificial — nada de confeito colorido.', 'Tema jardim encantado.', null, true, false, 3),
  ('Instituto Raízes',           'pj', 'Instituto Raízes de Apoio Social','48521479000133','1932220010','projetos@raizes.org.br',   'ex_cliente',        'ex_cliente', array['corporativo'],   'Campinas','SP','Ponte Preta',   null, null, 'Jantar beneficente anual. Não fizeram em 2025.', 'Retomar contato em setembro.', true, false, 700)
)
insert into public.dim_cliente (
  empresa_id, nome, tipo_pessoa, razao_social, documento, telefone, email, origem, status, tags,
  cidade, uf, bairro, data_nascimento, restricoes_obs, preferencias, observacoes,
  consentimento_contato, consentimento_contato_em, consentimento_imagem, consentimento_imagem_em,
  ativo, criado_em, atualizado_em
)
select a.empresa_id, d.nome, d.tipo_pessoa, d.razao_social, d.documento, d.telefone, d.email,
       d.origem, d.status, d.tags, d.cidade, d.uf, d.bairro, d.nasc,
       d.restricoes, d.preferencias, d.obs,
       d.c_contato, case when d.c_contato then now() - (d.dias || ' days')::interval end,
       d.c_imagem,  case when d.c_imagem  then now() - (d.dias || ' days')::interval end,
       true, now() - (d.dias || ' days')::interval, now() - (d.dias || ' days')::interval
from alvo a cross join d
where not exists (select 1 from public.dim_cliente c where c.empresa_id = a.empresa_id and c.nome = d.nome);

-- Restrições como lista (o texto acima fica na observação).
with mapa(nome, itens) as (values
  ('Renata Sacchi',              array['Lactose']),
  ('Vanessa e Rodrigo Teixeira', array['Diabetes / sem açúcar']),
  ('Sabrina Rocha',              array['Corante artificial'])
)
update public.dim_cliente c
   set restricoes = m.itens
  from mapa m
 where c.nome = m.nome and c.restricoes = '{}';

-- ── Fornecedores e parceiros ────────────────────────────────────────────────
with alvo as (
  select e.id as empresa_id from public.empresa e
  join calendario.profiles p on p.user_id = e.dono_user_id
  where p.email = 'marinabarbosa.ntnbx@teste.local'
),
d(nome, tipo, categoria, indica, razao, cnpj, telefone, contato_nome, contato_tel, contato_mail,
  prazo_pag, forma_pag, pix, pedido_min, frete, prazo_ent, dias_ent, horario, cidade, uf,
  av_pont, av_qual, av_preco, obs) as (values
  ('Quitanda da Serra','insumo','Hortifrúti',false,'Quitanda da Serra Comércio de Alimentos Ltda','19334455000166','1932330001','Seu Nilton','19974420001','pedidos@quitandadaserra.com.br',7,'Pix','19334455000166',200,30,1,array['Seg','Qua','Sex'],'5h30 às 9h','Campinas','SP',5.0,4.5,4.0,'Entrega cedo, dá para usar no evento do mesmo dia.'),
  ('Casa de Carnes Paulista','insumo','Carnes e proteínas',false,'Paulista Comércio de Carnes Ltda','19445566000177','1932330002','Wagner','19974420002','wagner@carnespaulista.com.br',21,'Boleto',null,600,0,2,array['Ter','Sex'],'8h às 11h','Campinas','SP',4.5,5.0,3.5,'Corta no ponto que a cozinha pede.'),
  ('Adega & Cia','insumo','Bebidas',false,'Adega e Cia Distribuidora Ltda','19556677000188','1932330003','Patrícia','19974420003','patricia@adegaecia.com.br',14,'Boleto',null,400,50,2,array['Qui'],'14h às 18h','Valinhos','SP',4.0,4.5,4.5,null),
  ('Empório Nova Era','insumo','Mercearia / secos',false,'Nova Era Empório Ltda','19667788000199','1932330004','Dona Célia','19974420004',null,0,'Pix','19667788000199',120,0,1,array['Seg','Qui'],'8h às 12h','Campinas','SP',4.5,4.0,4.5,null),
  ('Embalar Descartáveis','insumo','Descartáveis',false,'Embalar Comércio de Embalagens ME','19778899000100','1932330005','Fábio','19974420005','fabio@embalar.com.br',14,'Boleto',null,180,25,4,array['Qua'],'9h às 17h','Hortolândia','SP',3.5,4.0,5.0,'Barato, mas às vezes atrasa um dia.'),
  ('Gelo Polar','insumo','Congelados',false,null,'19889900000111','1932330006','Marcos','19974420006',null,0,'Pix','19889900000111',null,0,0,array['Sex','Sáb'],'Sob agendamento','Campinas','SP',5.0,4.5,4.0,'Gelo e sorvete. Entrega no dia do evento.'),
  ('Aluga Tudo Eventos','servico','Locação de mobiliário',false,'Aluga Tudo Locações e Eventos Ltda','19990011000122','1932330007','Rosana','19974420007','rosana@alugatudo.com.br',7,'Pix',null,null,150,3,array['Sex','Sáb'],'Retirada até 15h','Campinas','SP',4.0,4.5,4.0,'Mesas, cadeiras e tendas.'),
  ('Van Fria Express','servico','Transporte',false,'Fria Express Transportes ME','19001122000133','1932330008','Juliano','19974420008',null,0,'Pix','19001122000133',null,0,0,array['Sex','Sáb','Dom'],'Sob agendamento','Campinas','SP',4.5,5.0,4.0,'Van refrigerada própria para catering.'),
  ('Bianca Assessoria','parceiro','Assessoria de eventos',true,'Bianca Assessoria de Eventos ME','19112233000144','1932330009','Bianca Prado','19975530009','bianca@biancaassessoria.com.br',null,null,null,null,null,null,array[]::text[],null,'Campinas','SP',5.0,5.0,null,'Principal fonte de casamentos.'),
  ('Chácara Recanto Azul','parceiro','Espaço / Salão',true,'Recanto Azul Eventos Ltda','19223344000155','1932330010','Sr. Aparecido','19975530010','contato@recantoazul.com.br',null,null,null,null,null,null,array[]::text[],null,'Vinhedo','SP',4.5,4.5,null,'Indica o buffet para quem aluga a chácara.'),
  ('Balão Mágico Recreação','terceiro_evento','Recreação',true,'Balão Mágico Recreação Infantil ME','19334455000199','1932330011','Tati','19975530011','tati@balaomagico.com.br',0,'Pix','19975530011',null,0,0,array[]::text[],null,'Campinas','SP',5.0,5.0,4.5,'Fecha junto com quase toda festa infantil. Já indicou clientes.')
)
insert into public.dim_fornecedor (
  empresa_id, nome, tipo, categoria, indica_clientes, razao_social, cnpj, telefone,
  contato_nome, contato_telefone, contato_email, prazo_pagamento_dias, forma_pagamento, pix_chave,
  pedido_minimo, valor_frete, prazo_entrega_dias, dias_entrega, horario_entrega, cidade, uf,
  avaliacao_pontualidade, avaliacao_qualidade, avaliacao_preco, observacoes, ativo, criado_em, atualizado_em
)
select a.empresa_id, d.nome, d.tipo, d.categoria, d.indica, d.razao, d.cnpj, d.telefone,
       d.contato_nome, d.contato_tel, d.contato_mail, d.prazo_pag, d.forma_pag, d.pix,
       d.pedido_min, d.frete, d.prazo_ent, d.dias_ent, d.horario, d.cidade, d.uf,
       d.av_pont, d.av_qual, d.av_preco, d.obs, true, now() - interval '150 days', now() - interval '20 days'
from alvo a cross join d
where not exists (select 1 from public.dim_fornecedor f where f.empresa_id = a.empresa_id and f.nome = d.nome);

-- ── Documentos (um vencido e um vencendo em 12 dias) ────────────────────────
with alvo as (
  select e.id as empresa_id from public.empresa e
  join calendario.profiles p on p.user_id = e.dono_user_id
  where p.email = 'marinabarbosa.ntnbx@teste.local'
),
d(fornecedor, tipo, numero, dias) as (values
  ('Casa de Carnes Paulista','alvara_sanitario','AS-CPS/2026-338', 310),
  ('Quitanda da Serra',      'alvara_sanitario','AS-CPS/2026-141',  12),
  ('Gelo Polar',             'licenca',         'LIC-CPS-2211',   -20),
  ('Aluga Tudo Eventos',     'contrato',        'CT-AT-2026-07',  120)
)
insert into public.fornecedor_documento (empresa_id, fornecedor_id, tipo, numero, validade)
select a.empresa_id, f.id, d.tipo, d.numero, (current_date + d.dias)
from alvo a
join d on true
join public.dim_fornecedor f on f.nome = d.fornecedor and f.empresa_id = a.empresa_id
where not exists (select 1 from public.fornecedor_documento fd where fd.fornecedor_id = f.id and fd.numero = d.numero);

-- ── Contatos ────────────────────────────────────────────────────────────────
with alvo as (
  select e.id as empresa_id from public.empresa e
  join calendario.profiles p on p.user_id = e.dono_user_id
  where p.email = 'marinabarbosa.ntnbx@teste.local'
),
c(cliente, nome, papel, telefone, email, principal) as (values
  ('Vanessa e Rodrigo Teixeira','Vanessa Teixeira','Noiva','11974410006','vane.teixeira@email.com',true),
  ('Vanessa e Rodrigo Teixeira','Rodrigo Teixeira','Noivo','11974410016',null,false),
  ('Vanessa e Rodrigo Teixeira','Bianca Prado','Cerimonialista','19975530009','bianca@biancaassessoria.com.br',false),
  ('Grupo Educacional Novo Tempo','Cleide Amorim','RH / Compras','1932220002','cleide@novotempo.edu.br',true),
  ('Grupo Educacional Novo Tempo','Depto. Financeiro','Financeiro','1932220012','financeiro@novotempo.edu.br',false),
  ('Renata Sacchi','Renata Sacchi','Mãe','11974410001','renata.sacchi@email.com',true),
  ('Renata Sacchi','Manuela Sacchi','Aniversariante',null,null,false),
  ('Clínica Bem Viver','Dr. Alexandre Reis','RH / Compras','1932220007','alexandre@bemviver.com.br',true),
  ('Thiago Menezes','Thiago Menezes','Noivo','11974410003',null,true)
)
insert into public.cliente_contato (empresa_id, cliente_id, nome, papel, telefone, email, principal)
select a.empresa_id, cl.id, c.nome, c.papel, c.telefone, c.email, c.principal
from alvo a
join c on true
join public.dim_cliente cl on cl.nome = c.cliente and cl.empresa_id = a.empresa_id
where not exists (select 1 from public.cliente_contato cc where cc.cliente_id = cl.id and cc.nome = c.nome);

-- ── Funil ───────────────────────────────────────────────────────────────────
with alvo as (
  select e.id as empresa_id, e.dono_user_id from public.empresa e
  join calendario.profiles p on p.user_id = e.dono_user_id
  where p.email = 'marinabarbosa.ntnbx@teste.local'
),
d(cliente, tipo_evento, etapa, titulo, dias_evento, pax, valor, local, ordem, dias_parado, dias_criado, motivo) as (values
  ('Sabrina Rocha',               'Aniversário infantil','novo',       'Jardim Encantado da Alice',      55,  55,  9800.00, 'Salão do buffet',           1,  3,  3,  null),
  ('Padaria Trigo de Ouro',       'Confraternização',    'novo',       'Confra Trigo de Ouro',           68,  60, 12500.00, 'Na própria padaria',        2,  7,  7,  null),
  ('Larissa Fontana',             'Debutante (15 anos)', 'qualificado','15 anos da Duda',               170, 120, 34000.00, 'Chácara Recanto Azul',      1,  5, 12,  null),
  ('Clínica Bem Viver',           'Corporativo',         'qualificado','10 anos da Clínica Bem Viver',   52,  80, 21500.00, 'Salão de festas do prédio', 2,  4, 19,  null),
  ('Thiago Menezes',              'Casamento',           'visita',     'Casamento Thiago & Aline',      190, 140, 58000.00, 'Chácara Recanto Azul',      1,  8, 33,  null),
  ('Grupo Educacional Novo Tempo','Formatura',           'proposta',   'Formatura Novo Tempo 2026',     128, 260, 82000.00, 'Quadra da escola',          1, 13, 48,  null),
  ('Renata Sacchi',               'Aniversário infantil','proposta',   'Festa da Manu — 6 anos',         44,  70, 13400.00, 'Salão do buffet',           2,  2,  9,  null),
  ('Instituto Raízes',            'Corporativo',         'negociacao', 'Jantar Beneficente Raízes',      86, 180, 47000.00, 'Salão nobre do instituto',  1,  6, 25,  null),
  ('Vanessa e Rodrigo Teixeira',  'Casamento',           'fechado',    'Casamento Vanessa & Rodrigo',    71, 150, 64500.00, 'Chácara Recanto Azul',      1, 25, 190, null),
  ('Otávio Bandeira',             'Aniversário adulto',  'perdido',    '50 anos do Otávio',              40,  90, 24000.00, 'A definir',                 1, 40,  95, 'Preço')
)
insert into public.fato_lead (
  empresa_id, cliente_id, tipo_evento_id, etapa_funil, titulo, data_desejada, pax_estimado,
  valor_estimado, local_evento, ordem, motivo_perda, responsavel_usuario_id,
  etapa_alterada_em, criado_em, atualizado_em
)
select a.empresa_id, cl.id, te.id, d.etapa, d.titulo,
       (current_date + d.dias_evento), d.pax, d.valor, d.local, d.ordem, d.motivo,
       (select u.id from public.usuario u where u.empresa_id = a.empresa_id and u.auth_user_id = a.dono_user_id),
       now() - (d.dias_parado || ' days')::interval,
       now() - (d.dias_criado || ' days')::interval,
       now() - (d.dias_parado || ' days')::interval
from alvo a
join d on true
join public.dim_cliente cl on cl.nome = d.cliente and cl.empresa_id = a.empresa_id
left join public.dim_tipo_evento te on te.empresa_id = a.empresa_id and te.nome = d.tipo_evento
where not exists (select 1 from public.fato_lead l where l.empresa_id = a.empresa_id and l.titulo = d.titulo);

-- ── Linha do tempo ──────────────────────────────────────────────────────────
with alvo as (
  select e.id as empresa_id, e.dono_user_id from public.empresa e
  join calendario.profiles p on p.user_id = e.dono_user_id
  where p.email = 'marinabarbosa.ntnbx@teste.local'
),
d(cliente, tipo, descricao, dias_atras, proxima, prox_dias) as (values
  ('Vanessa e Rodrigo Teixeira','whatsapp',  'Acharam o buffet no Google. Casamento para 150 pessoas em outubro.', 190, null, null),
  ('Vanessa e Rodrigo Teixeira','visita',    'Visita na Chácara Recanto Azul junto com a Bianca.',                 178, null, null),
  ('Vanessa e Rodrigo Teixeira','degustacao','Degustação com os pais dos dois. Elogiaram o bolo de nozes.',        160, null, null),
  ('Vanessa e Rodrigo Teixeira','nota',      'Contrato assinado, sinal pago. Mesa de sobremesa sem açúcar acertada.', 150, 'Fechar cardápio final com a noiva', 21),
  ('Grupo Educacional Novo Tempo','email',   'Cleide pediu orçamento das duas formaturas de dezembro.',             48, null, null),
  ('Grupo Educacional Novo Tempo','reuniao', 'Reunião com a comissão. Querem finger food e estação de crepe.',      30, null, null),
  ('Grupo Educacional Novo Tempo','proposta','Proposta enviada com os dois eventos no mesmo pacote.',               13, 'Cobrar retorno da Cleide — 13 dias sem resposta', -3),
  ('Thiago Menezes','ligacao',               'Indicado pela Bianca. Quer churrasco premium no lugar do buffet.',    33, null, null),
  ('Thiago Menezes','visita',                'Visitou a chácara. Gostou, vai alinhar com a noiva.',                  8, 'Ligar para saber a decisão', 2),
  ('Renata Sacchi','whatsapp',               'Já é cliente. Quer repetir a festa da filha, agora 6 anos.',           9, null, null),
  ('Renata Sacchi','proposta',               'Proposta enviada com desconto de cliente recorrente.',                 2, 'Confirmar se aprovou', 4),
  ('Clínica Bem Viver','email',              'Pediram orçamento do coquetel de 10 anos.',                           19, null, null),
  ('Clínica Bem Viver','ligacao',            'Alinhamento: 80 pessoas, finger food e espumante.',                    4, 'Montar proposta', 1),
  ('Instituto Raízes','ligacao',             'Retomada do jantar beneficente. Orçamento apertado este ano.',        25, null, null),
  ('Instituto Raízes','proposta',            'Proposta enviada em duas versões, uma mais enxuta.',                   6, 'Retomar negociação', 3),
  ('Otávio Bandeira','visita',               'Visita ao salão. Achou o valor acima do que esperava.',                95, null, null),
  ('Otávio Bandeira','nota',                 'Adiou a festa por causa do preço. Retomar no ano que vem.',           92, null, null),
  ('Sabrina Rocha','whatsapp',               'Primeiro contato. Tema jardim encantado, sem corante artificial.',      3, 'Enviar pré-orçamento', 2)
)
insert into public.crm_interacao (empresa_id, cliente_id, tipo, descricao, ocorrida_em, proxima_acao, proxima_acao_em, usuario_id)
select a.empresa_id, cl.id, d.tipo, d.descricao,
       now() - (d.dias_atras || ' days')::interval,
       d.proxima,
       case when d.prox_dias is not null then (current_date + d.prox_dias) end,
       (select u.id from public.usuario u where u.empresa_id = a.empresa_id and u.auth_user_id = a.dono_user_id)
from alvo a
join d on true
join public.dim_cliente cl on cl.nome = d.cliente and cl.empresa_id = a.empresa_id
where not exists (select 1 from public.crm_interacao i where i.cliente_id = cl.id and i.descricao = d.descricao);

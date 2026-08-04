-- ════════════════════════════════════════════════════════════════════════════
-- CRM — Dados de demonstração para as contas de teste
-- ════════════════════════════════════════════════════════════════════════════
-- Popula o CRM das duas contas de teste que têm botão na tela de login
-- (admin@regra3.local e comum@regra3.local) com um buffet fictício plausível:
-- 12 clientes, 14 fornecedores/parceiros, contatos, documentos com validade,
-- linha do tempo e 12 negócios espalhados pelo funil.
--
-- A conta comum2@regra3.local fica DE PROPÓSITO sem dados, para dar para ver
-- as telas de estado vazio.
--
-- Rodar: cole no SQL Editor do Supabase. É idempotente (não duplica).
-- Limpar: veja o bloco no fim do arquivo.

-- ── 1. Empresa das contas de teste ──────────────────────────────────────────
insert into public.empresa (nome, dono_user_id)
select coalesce(nullif(p.name, ''), p.email), p.user_id
from calendario.profiles p
where p.email in ('admin@regra3.local', 'comum@regra3.local')
  and not exists (select 1 from public.empresa e where e.dono_user_id = p.user_id);

insert into public.usuario (empresa_id, auth_user_id, nome, perfil)
select e.id, p.user_id, coalesce(nullif(p.name, ''), p.email), 'dono'
from calendario.profiles p
join public.empresa e on e.dono_user_id = p.user_id
where p.email in ('admin@regra3.local', 'comum@regra3.local')
on conflict (auth_user_id) where auth_user_id is not null
do update set empresa_id = excluded.empresa_id, perfil = 'dono';

select public.seed_empresa(e.id)
from public.empresa e
join calendario.profiles p on p.user_id = e.dono_user_id
where p.email in ('admin@regra3.local', 'comum@regra3.local');

-- ── 2. Clientes ─────────────────────────────────────────────────────────────
with alvo as (
  select e.id as empresa_id from public.empresa e
  join calendario.profiles p on p.user_id = e.dono_user_id
  where p.email in ('admin@regra3.local', 'comum@regra3.local')
),
dados(nome, tipo_pessoa, razao_social, documento, telefone, email, origem, status, tags,
      cidade, uf, bairro, data_nascimento, restricoes, preferencias, obs, cons_contato, cons_imagem, dias_atras) as (values
  ('Ana Paula Ribeiro',       'pf', null, '31245678901', '11987650001', 'anapaula@email.com',  'instagram',          'ativo',      array['casamento'],              'São Paulo','SP','Pinheiros',      '1994-03-12'::date, 'Noiva alérgica a frutos do mar. Mesa de frios sem camarão.', 'Gosta de estação de massas. Espumante brut no brinde.', 'Casamento fechado em 2026. Indicou 2 amigas.', true,  true,  240),
  ('Marcos e Juliana Prado',  'pf', null, '40987612345', '11987650002', 'juprado@email.com',   'indicacao_parceiro', 'negociacao', array['casamento'],              'São Paulo','SP','Vila Mariana',   '1991-07-25'::date, null, 'Querem bar de drinks autoral.', 'Veio pela Marina Cerimonial.', true,  false, 42),
  ('Beatriz Nunes',           'pf', null, null,          '11987650003', 'bia.nunes@email.com', 'google',             'lead',       array['infantil'],               'São Paulo','SP','Moema',          '1989-11-02'::date, 'Aniversariante celíaca — bolo e salgados sem glúten.', null, 'Pediu orçamento pelo site.', true,  false, 9),
  ('Colégio Santa Clara',     'pj', 'Sociedade Educacional Santa Clara Ltda', '12345678000199', '1133330004', 'eventos@santaclara.edu.br', 'indicacao_cliente', 'ativo', array['formatura','corporativo'], 'São Paulo','SP','Perdizes', null, null, 'Formatura anual em dezembro. Cardápio finger food.', 'Cliente recorrente há 3 anos.', true, true, 620),
  ('Construtora Vega Ltda',   'pj', 'Vega Engenharia e Construções Ltda',     '98765432000155', '1133330005', 'rh@vegaeng.com.br',        'site',              'ativo', array['corporativo'],            'Guarulhos','SP','Centro',   null, null, 'Confraternização de fim de ano, 200 pessoas.', 'Pagamento sempre via boleto 30 dias.', true, false, 400),
  ('Fernanda Lima',           'pf', null, '28765431234', '11987650006', 'fe.lima@email.com',   'instagram',          'lead',       array['infantil'],               'São Paulo','SP','Tatuapé',        '1990-05-18'::date, 'Filho com alergia a amendoim e castanhas.', 'Tema safári.', null, true, false, 4),
  ('Ricardo Alves',           'pf', null, '55544433322', '11987650007', 'ricardo.a@email.com', 'ex_cliente',         'ex_cliente', array['aniversario'],            'São Paulo','SP','Santana',        '1978-01-30'::date, null, null, 'Fez os 40 anos em 2024. Retomar para os 50.', false, false, 800),
  ('Tech Solutions ME',       'pj', 'Tech Solutions Serviços Digitais ME',    '45678912000133', '1133330008', 'contato@techsol.com.br',   'whatsapp',          'negociacao', array['corporativo'],        'São Paulo','SP','Itaim Bibi', null, null, 'Coquetel de lançamento de produto.', null, true, false, 15),
  ('Camila Torres',           'pf', null, null,          '11987650009', 'camilat@email.com',   'feira',              'perdido',    array['casamento'],              'Santo André','SP','Centro',      '1996-09-08'::date, null, null, 'Fechou com concorrente por preço.', false, false, 120),
  ('Helena e Bruno Martins',  'pf', null, '66677788899', '11987650010', 'helena.m@email.com',  'indicacao_cliente',  'ativo',      array['casamento'],              'São Paulo','SP','Brooklin',       '1993-04-21'::date, 'Convidado vegano (mesa separada, 8 pessoas).', 'Adoraram o brownie da degustação.', 'Indicados pela Ana Paula.', true, true, 300),
  ('Associação Comercial ABC','pj', 'Associação Comercial e Industrial do ABC','77788899000122','1133330011', 'secretaria@acabc.org.br',  'passou_na_porta',   'lead',   array['corporativo'],            'São Bernardo','SP','Centro',   null, null, 'Jantar de posse da diretoria.', null, false, false, 6),
  ('Patrícia Gomes',          'pf', null, '11122233344', '11987650012', 'paty.gomes@email.com','instagram',          'negociacao', array['debutante'],              'São Paulo','SP','Jardins',        '1985-12-05'::date, null, 'Filha quer buffet de doces gourmet.', '15 anos da filha em março.', true, true, 22)
)
insert into public.dim_cliente (
  empresa_id, nome, tipo_pessoa, razao_social, documento, telefone, email, origem, status, tags,
  cidade, uf, bairro, data_nascimento, restricoes_obs, preferencias, observacoes,
  consentimento_contato, consentimento_contato_em, consentimento_imagem, consentimento_imagem_em,
  ativo, criado_em, atualizado_em
)
select a.empresa_id, d.nome, d.tipo_pessoa, d.razao_social, d.documento, d.telefone, d.email,
       d.origem, d.status, d.tags, d.cidade, d.uf, d.bairro, d.data_nascimento,
       d.restricoes, d.preferencias, d.obs,
       d.cons_contato, case when d.cons_contato then now() - (d.dias_atras || ' days')::interval end,
       d.cons_imagem,  case when d.cons_imagem  then now() - (d.dias_atras || ' days')::interval end,
       true, now() - (d.dias_atras || ' days')::interval, now() - (d.dias_atras || ' days')::interval
from alvo a cross join dados d
where not exists (select 1 from public.dim_cliente c where c.empresa_id = a.empresa_id and c.nome = d.nome);

-- Restrições como lista (o texto acima fica na observação).
with mapa(nome, itens) as (values
  ('Ana Paula Ribeiro',      array['Frutos do mar']),
  ('Beatriz Nunes',          array['Glúten']),
  ('Fernanda Lima',          array['Amendoim', 'Castanhas']),
  ('Helena e Bruno Martins', array['Vegano'])
)
update public.dim_cliente c
   set restricoes = m.itens
  from mapa m
 where c.nome = m.nome and c.restricoes = '{}';

-- ── 3. Fornecedores e parceiros ─────────────────────────────────────────────
with alvo as (
  select e.id as empresa_id from public.empresa e
  join calendario.profiles p on p.user_id = e.dono_user_id
  where p.email in ('admin@regra3.local', 'comum@regra3.local')
),
d(nome, tipo, categoria, indica, razao, cnpj, telefone, contato_nome, contato_tel, contato_mail,
  prazo_pag, forma_pag, pix, pedido_min, frete, prazo_ent, dias_ent, horario, cidade, uf,
  av_pont, av_qual, av_preco, obs) as (values
  ('Hortifrúti Bom Preço','insumo','Hortifrúti',false,'Bom Preço Comércio de Hortifrutigranjeiros Ltda','11222333000144','1140040001','Seu Jorge','11991110001','vendas@bompreco.com.br',14,'Boleto','11222333000144',300,45,1,array['Ter','Qui','Sáb'],'6h às 10h','São Paulo','SP',4.5,4.0,4.5,'Melhor preço de folhas. Confere sempre a caixa de tomate.'),
  ('Frigorífico Boi Nobre','insumo','Carnes e proteínas',false,'Boi Nobre Distribuidora de Carnes Ltda','22333444000155','1140040002','Anderson','11991110002','pedidos@boinobre.com.br',28,'Boleto',null,800,0,2,array['Seg','Qui'],'8h às 12h','Osasco','SP',5.0,5.0,3.5,'Caro, mas nunca falhou em data de evento.'),
  ('Distribuidora Bebidas Sul','insumo','Bebidas',false,'Sul Distribuidora de Bebidas Ltda','33444555000166','1140040003','Cláudia','11991110003','claudia@bebidassul.com.br',21,'Boleto',null,500,60,3,array['Qua'],'13h às 17h','São Paulo','SP',4.0,4.5,4.0,null),
  ('Mercearia Central','insumo','Mercearia / secos',false,null,'44555666000177','1140040004','Dona Rita','11991110004',null,0,'Pix','44555666000177',150,0,1,array['Seg','Qua','Sex'],'7h às 11h','São Paulo','SP',4.5,4.0,4.5,'Compra de emergência resolve no mesmo dia.'),
  ('Descartáveis Brasil','insumo','Descartáveis',false,'Brasil Embalagens e Descartáveis Ltda','55666777000188','1140040005','Paulo','11991110005','paulo@descartaveisbr.com.br',14,'Boleto',null,250,35,5,array['Ter'],'9h às 16h','Guarulhos','SP',3.5,4.0,5.0,null),
  ('Laticínios Vale Verde','insumo','Laticínios',false,'Vale Verde Laticínios Ltda','66777888000199','1140040006','Simone','11991110006','simone@valeverde.com.br',21,'Boleto',null,400,40,2,array['Ter','Sex'],'6h às 9h','Bragança Paulista','SP',4.5,5.0,3.5,null),
  ('Locadora Festa Fácil','servico','Locação de equipamento',false,'Festa Fácil Locações Ltda','77888999000100','1140040007','Renato','11991110007','renato@festafacil.com.br',7,'Pix','77888999000100',null,120,3,array['Sex','Sáb'],'Retirada até 14h','São Paulo','SP',4.0,4.0,4.0,'Rechauds e mesas. Cobra multa por atraso na devolução.'),
  ('Lavanderia Cristal','servico','Lavanderia',false,'Cristal Lavanderia Industrial Ltda','88999000000111','1140040008','Marli','11991110008',null,14,'Pix',null,null,0,3,array['Seg','Qui'],'8h às 17h','São Paulo','SP',5.0,4.5,4.0,'Toalhas e uniformes. Retira e entrega.'),
  ('Transporte Rápido ME','servico','Transporte',false,'Rápido Transportes e Logística ME','99000111000122','1140040009','Sidnei','11991110009',null,0,'Pix','99000111000122',null,0,0,array['Sex','Sáb','Dom'],'Sob agendamento','São Paulo','SP',4.0,4.5,4.5,'Van refrigerada. Avisar com 48h.'),
  ('DJ Marco Som','terceiro_evento','DJ / Som',true,null,null,'11991110010','Marco','11991110010','marco@marcosom.com.br',0,'Pix','11991110010',null,0,0,array[]::text[],null,'São Paulo','SP',5.0,5.0,4.0,'Já indicou 3 clientes para o buffet.'),
  ('Marina Cerimonial','parceiro','Cerimonialista',true,'Marina Cerimonial e Assessoria ME','10111222000133','1140040011','Marina Duarte','11992220011','marina@marinacerimonial.com.br',null,null,null,null,null,null,array[]::text[],null,'São Paulo','SP',5.0,5.0,null,'Maior fonte de leads de casamento.'),
  ('Espaço Villa Toscana','parceiro','Espaço / Salão',true,'Villa Toscana Eventos Ltda','20222333000144','1140040012','Cláudio','11992220012','contato@villatoscana.com.br',null,null,null,null,null,null,array[]::text[],null,'Cotia','SP',4.5,5.0,null,'Indica o buffet para quem aluga o espaço.'),
  ('Studio Foto Luz','parceiro','Fotógrafo',true,null,null,'11992220013','Letícia','11992220013','leticia@fotoluz.com.br',null,null,null,null,null,null,array[]::text[],null,'São Paulo','SP',4.5,4.5,null,null),
  ('Decorações Encanto','parceiro','Decorador',true,'Encanto Decorações e Flores Ltda','30333444000155','1140040014','Sandra','11992220014','sandra@encantodeco.com.br',null,null,null,null,null,null,array[]::text[],null,'São Paulo','SP',4.0,5.0,null,'Parceria de indicação mútua.')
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
       d.av_pont, d.av_qual, d.av_preco, d.obs, true, now() - interval '200 days', now() - interval '30 days'
from alvo a cross join d
where not exists (select 1 from public.dim_fornecedor f where f.empresa_id = a.empresa_id and f.nome = d.nome);

-- ── 4. Documentos (um vencido de propósito, para aparecer em vermelho) ──────
with d(fornecedor, tipo, numero, dias) as (values
  ('Hortifrúti Bom Preço',     'alvara_sanitario', 'AS-2026/4471',  220),
  ('Frigorífico Boi Nobre',    'alvara_sanitario', 'AS-2025/1188',  -65),
  ('Laticínios Vale Verde',    'licenca',          'LIC-99320',      38),
  ('Distribuidora Bebidas Sul','alvara_sanitario', 'AS-2026/7702',  410),
  ('Lavanderia Cristal',       'contrato',         'CT-2026-014',   150)
)
insert into public.fornecedor_documento (empresa_id, fornecedor_id, tipo, numero, validade)
select f.empresa_id, f.id, d.tipo, d.numero, (current_date + d.dias)
from d join public.dim_fornecedor f on f.nome = d.fornecedor
where not exists (select 1 from public.fornecedor_documento fd where fd.fornecedor_id = f.id and fd.numero = d.numero);

-- ── 5. Contatos do cliente ──────────────────────────────────────────────────
with c(cliente, nome, papel, telefone, email, principal) as (values
  ('Ana Paula Ribeiro',      'Ana Paula Ribeiro',  'Noiva',          '11987650001','anapaula@email.com', true),
  ('Ana Paula Ribeiro',      'Diego Fontes',       'Noivo',          '11987650021', null,                false),
  ('Ana Paula Ribeiro',      'Sônia Ribeiro',      'Mãe',            '11987650022', null,                false),
  ('Ana Paula Ribeiro',      'Marina Duarte',      'Cerimonialista', '11992220011','marina@marinacerimonial.com.br', false),
  ('Colégio Santa Clara',    'Renata Machado',     'RH / Compras',   '1133330004','renata@santaclara.edu.br', true),
  ('Colégio Santa Clara',    'Setor Financeiro',   'Financeiro',     '1133330014','financeiro@santaclara.edu.br', false),
  ('Construtora Vega Ltda',  'Marcelo Vieira',     'RH / Compras',   '1133330005','marcelo@vegaeng.com.br', true),
  ('Helena e Bruno Martins', 'Helena Martins',     'Noiva',          '11987650010', null,                true),
  ('Helena e Bruno Martins', 'Bruno Martins',      'Noivo',          '11987650030', null,                false),
  ('Patrícia Gomes',         'Patrícia Gomes',     'Mãe',            '11987650012', null,                true),
  ('Patrícia Gomes',         'Isabela Gomes',      'Aniversariante',  null,         null,                false)
)
insert into public.cliente_contato (empresa_id, cliente_id, nome, papel, telefone, email, principal)
select cl.empresa_id, cl.id, c.nome, c.papel, c.telefone, c.email, c.principal
from c join public.dim_cliente cl on cl.nome = c.cliente
where not exists (select 1 from public.cliente_contato cc where cc.cliente_id = cl.id and cc.nome = c.nome);

-- ── 6. Funil ────────────────────────────────────────────────────────────────
with d(cliente, tipo_evento, etapa, titulo, dias_evento, pax, valor, local, ordem, dias_parado, dias_criado, motivo) as (values
  ('Beatriz Nunes',            'Aniversário infantil','novo',       'Aniversário da Manu (5 anos)',   48,  60,  8500.00,  'Salão do buffet',            1,  2,  2,  null),
  ('Associação Comercial ABC', 'Corporativo',         'novo',       'Jantar de Posse ACABC',          75, 120, 22000.00, 'Sede da Associação',         2,  5,  5,  null),
  ('Fernanda Lima',            'Aniversário infantil','novo',       'Festa Safári do Theo',           62,  70, 11200.00, 'Salão do buffet',            3,  1,  1,  null),
  ('Tech Solutions ME',        'Corporativo',         'qualificado','Coquetel de Lançamento Tech',    40,  90, 18900.00, 'Escritório do cliente',      1,  6, 15,  null),
  ('Marcos e Juliana Prado',   'Casamento',           'qualificado','Casamento Marcos & Juliana',    210, 180, 62000.00, 'Espaço Villa Toscana',       2, 11, 42,  null),
  ('Patrícia Gomes',           'Debutante (15 anos)', 'visita',     '15 anos da Isabela',            120, 130, 39500.00, 'Salão do buffet',            1,  4, 22,  null),
  ('Colégio Santa Clara',      'Formatura',           'proposta',   'Formatura 3º ano Santa Clara',  135, 220, 74000.00, 'Quadra do colégio',          1,  9, 55,  null),
  ('Construtora Vega Ltda',    'Confraternização',    'proposta',   'Confraternização Vega 2026',    140, 200, 55000.00, 'Clube de Campo Guarulhos',   2,  3, 28,  null),
  ('Ricardo Alves',            'Aniversário adulto',  'negociacao', '50 anos do Ricardo',             95, 100, 27500.00, 'Chácara em Mairiporã',       1, 14, 60,  null),
  ('Ana Paula Ribeiro',        'Casamento',           'fechado',    'Casamento Ana & Diego',          58, 210, 86000.00, 'Espaço Villa Toscana',       1, 30, 240, null),
  ('Helena e Bruno Martins',   'Casamento',           'fechado',    'Casamento Helena & Bruno',       88, 160, 71000.00, 'Espaço Villa Toscana',       2, 20, 300, null),
  ('Camila Torres',            'Casamento',           'perdido',    'Casamento Camila & Rafael',     100, 150, 58000.00, 'A definir',                  1, 45, 120, 'Fechou com concorrente')
)
insert into public.fato_lead (
  empresa_id, cliente_id, tipo_evento_id, etapa_funil, titulo, data_desejada, pax_estimado,
  valor_estimado, local_evento, ordem, motivo_perda, etapa_alterada_em, criado_em, atualizado_em
)
select cl.empresa_id, cl.id, te.id, d.etapa, d.titulo,
       (current_date + d.dias_evento), d.pax, d.valor, d.local, d.ordem, d.motivo,
       now() - (d.dias_parado || ' days')::interval,
       now() - (d.dias_criado || ' days')::interval,
       now() - (d.dias_parado || ' days')::interval
from d
join public.dim_cliente cl on cl.nome = d.cliente
left join public.dim_tipo_evento te on te.empresa_id = cl.empresa_id and te.nome = d.tipo_evento
where not exists (select 1 from public.fato_lead l where l.empresa_id = cl.empresa_id and l.titulo = d.titulo);

-- ── 7. Linha do tempo ───────────────────────────────────────────────────────
with d(cliente, tipo, descricao, dias_atras, proxima, prox_dias) as (values
  ('Ana Paula Ribeiro','whatsapp',  'Primeiro contato pelo Instagram. Casamento em novembro, 200 convidados.', 240, null, null),
  ('Ana Paula Ribeiro','visita',    'Visita ao espaço com a noiva e a mãe. Gostaram do salão principal.',      232, null, null),
  ('Ana Paula Ribeiro','degustacao','Degustação para 4 pessoas. Aprovaram o menu 2, pediram troca do risoto.', 220, null, null),
  ('Ana Paula Ribeiro','proposta',  'Proposta v3 enviada com estação de massas inclusa.',                      215, null, null),
  ('Ana Paula Ribeiro','nota',      'Contrato assinado. Sinal de 30% pago.',                                   210, 'Confirmar cardápio final 30 dias antes', 28),
  ('Marcos e Juliana Prado','ligacao','Indicados pela Marina. Querem casamento para 180 pessoas.',              42, null, null),
  ('Marcos e Juliana Prado','visita','Visitaram o Villa Toscana junto com a cerimonialista.',                   30, null, null),
  ('Marcos e Juliana Prado','whatsapp','Pediram incluir bar de drinks autoral no orçamento.',                   11, 'Enviar proposta revisada com o bar', -2),
  ('Colégio Santa Clara','email',   'Renata pediu orçamento da formatura do 3º ano, 220 formandos.',            55, null, null),
  ('Colégio Santa Clara','reuniao', 'Reunião com a comissão de formatura. Definido finger food.',               20, null, null),
  ('Colégio Santa Clara','proposta','Proposta enviada com 3 opções de pacote.',                                  9, 'Ligar para a Renata — proposta vence em 5 dias', 5),
  ('Tech Solutions ME','whatsapp',  'Contato pelo WhatsApp. Coquetel de lançamento para 90 pessoas.',           15, null, null),
  ('Tech Solutions ME','ligacao',   'Alinhamento de data e formato. Preferem finger food e open bar.',           6, 'Enviar proposta', 1),
  ('Ricardo Alves','ligacao',       'Retomada: fez os 40 anos com a gente em 2024, agora quer os 50.',          60, null, null),
  ('Ricardo Alves','proposta',      'Proposta enviada, achou o valor alto. Negociando o couvert.',              14, 'Retomar negociação — 14 dias sem resposta', -4),
  ('Camila Torres','visita',        'Visita ao espaço, gostou mas achou caro.',                                125, null, null),
  ('Camila Torres','nota',          'Fechou com concorrente. Diferença de R$ 6 mil no total.',                 120, null, null),
  ('Patrícia Gomes','whatsapp',     'Quer 15 anos da filha em março, com buffet de doces gourmet.',             22, null, null),
  ('Patrícia Gomes','visita',       'Visita marcada e realizada. Isabela adorou a decoração do salão.',          4, 'Agendar degustação com a família', 6)
)
insert into public.crm_interacao (empresa_id, cliente_id, tipo, descricao, ocorrida_em, proxima_acao, proxima_acao_em, usuario_id)
select cl.empresa_id, cl.id, d.tipo, d.descricao,
       now() - (d.dias_atras || ' days')::interval,
       d.proxima,
       case when d.prox_dias is not null then (current_date + d.prox_dias) end,
       (select u.id from public.usuario u
         join public.empresa e on e.id = u.empresa_id
        where u.empresa_id = cl.empresa_id and u.auth_user_id = e.dono_user_id limit 1)
from d
join public.dim_cliente cl on cl.nome = d.cliente
where not exists (select 1 from public.crm_interacao i where i.cliente_id = cl.id and i.descricao = d.descricao);


-- ════════════════════════════════════════════════════════════════════════════
-- LIMPAR os dados de demonstração (descomente e rode)
-- ════════════════════════════════════════════════════════════════════════════
-- A ordem importa: fato_lead referencia dim_cliente com ON DELETE RESTRICT,
-- então os negócios do funil saem antes dos clientes.
--
-- create temp view alvo as
--   select e.id from public.empresa e
--   join calendario.profiles p on p.user_id = e.dono_user_id
--   where p.email in ('admin@regra3.local', 'comum@regra3.local');
--
-- delete from public.crm_interacao        where empresa_id in (select id from alvo);
-- delete from public.fato_lead            where empresa_id in (select id from alvo);
-- delete from public.cliente_contato      where empresa_id in (select id from alvo);
-- delete from public.fornecedor_documento where empresa_id in (select id from alvo);
-- delete from public.dim_cliente          where empresa_id in (select id from alvo);
-- delete from public.dim_fornecedor       where empresa_id in (select id from alvo);

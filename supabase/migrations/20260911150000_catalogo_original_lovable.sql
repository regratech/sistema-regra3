-- Catálogo de campanhas: volta ao ORIGINAL do Lovable, com datas atualizadas.
-- Fonte: src/lib/store.ts do app Lovable (commit 1133f34), os mesmos 8 eventos
-- que a migração dele de fevereiro lista pelo nome, e o modelo de 36 ações.
--
-- Cópia do catálogo que sai, para poder voltar atrás.
create table if not exists arquivo_20260911.calendario__suggested_events_antes_lovable as
  select * from calendario.suggested_events;
create table if not exists arquivo_20260911.calendario__suggested_event_actions_antes_lovable as
  select * from calendario.suggested_event_actions;

-- Sai tudo: eram testes (duplicatas "(Cópia)", "Agosto" sem ação, "Black
-- Friday 2027" com data de 2026, e as linhas "teste de criação de cardapio" e
-- "Etapa teste" em quatro campanhas). As ações caem junto pela FK em cascata.
delete from calendario.suggested_events;

-- A linha de teste também estava no pacote-reserva por categoria, que é o que
-- alimenta campanha nova criada sem ações próprias.
delete from calendario.action_templates
where category_key = 'Criação de cardápio exclusivo'
  and what_to_do ilike 'teste de cria%cardapio';

-- DATAS: próxima ocorrência cuja PREPARAÇÃO ainda não começou. A ação mais
-- adiantada do modelo vence 40 dias antes do evento; se esse dia já passou, a
-- campanha não dá mais para ser feita como foi desenhada e vai para o ano
-- seguinte. Por isso Dia do Cliente (15/09/2026, preparação desde 06/08) foi
-- para 2027, e Black Friday e Natal ficam em 2026. As regras (Páscoa móvel,
-- 2º domingo de maio/agosto, dia seguinte à 4ª quinta de novembro) foram
-- conferidas contra as 7 datas de 2026 do original.
--
-- DIA DO FICO estava no original, mas com 10/05, a data do Dia das Mães; tem
-- cara de campanha duplicada e renomeada. Entra OCULTO (não é copiado para
-- cliente) e com a data verdadeira, 9 de janeiro. Um clique em "Editar ações de
-- vendas" publica ou apaga.
with ev(name, event_date, visible, loja) as (values
  ('Páscoa',                                                    date '2027-03-28', true,  'da Páscoa'),
  ('Dia do Fico',                                               date '2027-01-09', false, 'do Dia do Fico'),
  ('Dia das Mães',                                              date '2027-05-09', true,  'do Dia das Mães'),
  ('Festa Junina',                                              date '2027-06-13', true,  'da Festa Junina'),
  ('Dia dos Pais',                                              date '2027-08-08', true,  'do Dia dos Pais'),
  ('Dia do Cliente / Semana do Consumidor / Mês do Consumidor', date '2027-09-15', true,  'do Dia do Cliente'),
  ('Black Friday',                                              date '2026-11-27', true,  'da Black Friday'),
  ('Natal',                                                     date '2026-12-24', true,  'do Natal')
),
ins as (
  insert into calendario.suggested_events (name, event_date, sales_potential, event_category, event_subcategory, visible)
  select name, event_date, 'Alto', 'comemorativas', 'Principais', visible from ev
  returning id, name
),
-- O modelo de 36 ações do original, na mesma ordem. Única mudança de texto: no
-- original TODA campanha dizia "Abertura da Loja no final de semana da Páscoa",
-- inclusive o Natal. Aqui cada uma cita a própria data.
modelo(ordem, category_key, dias, what_to_do) as (values
  ( 1, 'Criação de cardápio exclusivo', 40, 'Definir o diferencial do cardápio'),
  ( 2, 'Criação de cardápio exclusivo', 40, 'Buscar referências'),
  ( 3, 'Criação de cardápio exclusivo', 39, 'Definir itens'),
  ( 4, 'Criação de cardápio exclusivo', 38, 'Precificar cardápio e definir valor de venda'),
  ( 5, 'Criação de cardápio exclusivo', 37, 'Cardápio Pronto'),
  ( 6, 'Criação da ativação de venda',  38, 'Definir os canais de comunicação'),
  ( 7, 'Criação da ativação de venda',  38, 'Criação de textos'),
  ( 8, 'Criação da ativação de venda',  37, 'Escolha de fotos'),
  ( 9, 'Criação da ativação de venda',  37, 'Criação de artes'),
  (10, 'Criação da ativação de venda',  30, 'Campanha pronta'),
  (11, 'Produção de fotos',             36, 'Escolher louças e pratos'),
  (12, 'Produção de fotos',             36, 'Escolher itens que serão fotografados'),
  (13, 'Produção de fotos',             37, 'Alinhamento com a cozinha'),
  (14, 'Produção de fotos',             40, 'Contratar fotógrafo (Se necessário)'),
  (15, 'Produção de fotos',             34, 'Sessão de Fotos'),
  (16, 'Produção de fotos',             32, 'Fotos prontas'),
  (17, 'Posts',                         30, 'Chamada para a ativação'),
  (18, 'Posts',                         28, 'Cardápio'),
  (19, 'Posts',                         27, 'Detalhes do cardápio'),
  (20, 'Posts',                         10, 'Último dia para realizar o pedido'),
  (21, 'Posts',                          8, 'Encerrando pedidos!'),
  (22, 'Posts',                          1, 'Homenagem ao dia!'),
  (23, 'Sugestão de stories',           38, 'Bastidores do preparo 1'),
  (24, 'Sugestão de stories',           34, 'Bastidores do preparo 2'),
  (25, 'Sugestão de stories',           20, 'Bastidores do preparo 3'),
  (26, 'Sugestão de stories',           12, 'Bastidores do preparo 4'),
  (27, 'Sugestão de stories',            8, 'Bastidores do preparo 5'),
  (28, 'Sugestão de stories',            1, 'Bastidores do preparo 6'),
  (29, 'E-mail MKT',                    30, 'Chamada para a ativação'),
  (30, 'E-mail MKT',                    28, 'Cardápio'),
  (31, 'E-mail MKT',                    27, 'Detalhes do cardápio'),
  (32, 'E-mail MKT',                    10, 'Último dia para realizar o pedido'),
  (33, 'E-mail MKT',                     8, 'Pedidos Encerrados!'),
  (34, 'E-mail MKT',                     1, 'Homenagem ao dia!'),
  (35, 'Sugestão de serviços',           0, 'Exposição em feira'),
  (36, 'Sugestão de serviços',           0, 'Abertura da Loja no final de semana {loja}')
)
insert into calendario.suggested_event_actions (suggested_event_id, category_key, what_to_do, days_to_delivery, sort_order)
select ins.id, m.category_key, replace(m.what_to_do, '{loja}', ev.loja), m.dias, m.ordem
from ins
join ev on ev.name = ins.name
cross join modelo m;

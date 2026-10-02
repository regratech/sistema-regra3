-- Exemplos de histórico nos negócios de demonstração (pedido do dono,
-- 29/09/2026: "deixa históricos de testes nos negócios de teste que temos").
--
-- Roda DEPOIS de 20260929120000_historico_do_negocio.sql. Só mexe nos dois
-- buffets de demonstração (Casa de Arte e o da Marina Barbosa) e só ACRESCENTA
-- linhas em public.lead_evento: a história de cada negócio contada pela equipe
-- de demonstração dele, presa aos momentos da trilha de etapas que ele já tem
-- (primeiro contato, proposta, degustação, negociação, fechamento ou perda).
--
-- Toda linha daqui leva dados.semente_demo = true. Para tirar os exemplos:
--   delete from public.lead_evento where dados ? 'semente_demo';
-- (como postgres: a tela não apaga nada dessa tabela).
--
-- Rodar de novo não duplica: negócio que já tem exemplo fica de fora.
--
-- Os horários seguem o expediente (8h às 20h de Brasília): o que cairia fora
-- dele vai para as 9h do dia seguinte. A IA só aparece no negócio que chegou
-- fora do expediente sem resposta de verdade da equipe: a equipe responde na
-- manhã seguinte.

-- Leva um instante para dentro do expediente, sem nunca voltar no tempo.
create function pg_temp.no_expediente(t timestamptz) returns timestamptz
language sql immutable as $fn$
  select case
    when t is null then null
    when extract(hour from t at time zone 'America/Sao_Paulo') between 8 and 19 then t
    else (date_trunc('day', t at time zone 'America/Sao_Paulo')
          + case when extract(hour from t at time zone 'America/Sao_Paulo') >= 20 then interval '1 day' else interval '0' end
          + interval '9 hours') at time zone 'America/Sao_Paulo'
  end;
$fn$;

-- O começo de um bloco de acontecimentos que dura `duracao`: dentro do
-- expediente e com folga para o bloco inteiro terminar antes das 20h. Sem
-- folga, o bloco vai para as 9h do dia seguinte.
create function pg_temp.bloco(t timestamptz, duracao interval) returns timestamptz
language sql immutable as $fn$
  select case
    when t is null then null
    when extract(hour from (pg_temp.no_expediente(t) + duracao) at time zone 'America/Sao_Paulo') between 8 and 19
      and ((pg_temp.no_expediente(t) + duracao) at time zone 'America/Sao_Paulo')::date
        = (pg_temp.no_expediente(t) at time zone 'America/Sao_Paulo')::date
      then pg_temp.no_expediente(t)
    else (date_trunc('day', pg_temp.no_expediente(t) at time zone 'America/Sao_Paulo') + interval '1 day 9 hours')
      at time zone 'America/Sao_Paulo'
  end;
$fn$;

with
buffets(empresa_id) as (values
  ('bfcce230-e4ed-4ff3-a6b0-20c5ed3499a0'::uuid),   -- Casa de Arte
  ('c3c5d3a0-fdc9-44c8-a742-fedcd93640d5'::uuid)    -- Buffet da Marina Barbosa
),
-- Quem conta a história em cada buffet. Sem alguém do perfil, fica o dono.
equipe as (
  select b.empresa_id,
    (select u from public.usuario u where u.empresa_id = b.empresa_id and u.perfil = 'comercial' order by u.criado_em limit 1) as comercial,
    (select u from public.usuario u where u.empresa_id = b.empresa_id and u.perfil = 'gerente' order by u.criado_em limit 1) as gerente,
    (select u from public.usuario u where u.empresa_id = b.empresa_id and u.perfil = 'financeiro' order by u.criado_em limit 1) as financeiro,
    (select u from public.usuario u where u.empresa_id = b.empresa_id and u.perfil = 'cozinha' order by u.criado_em limit 1) as cozinha,
    (select u from public.usuario u where u.empresa_id = b.empresa_id and u.perfil = 'dono' order by u.criado_em limit 1) as dono
  from buffets b
),
pessoas as (
  select e.empresa_id,
    coalesce(e.comercial, e.dono) as comercial,
    coalesce(e.gerente, e.dono) as gerente,
    coalesce(e.financeiro, e.dono) as financeiro,
    coalesce(e.cozinha, e.dono) as cozinha
  from equipe e
),
-- Cada negócio com os momentos da trilha dele.
negocio as (
  select l.id, l.empresa_id, l.etapa_funil, l.valor_estimado as valor, l.pax_estimado as pax, l.data_desejada,
    private.historico_motivo_perda(l.motivo_perda, l.motivo_perda_outro) as motivo, l.motivo_perda,
    c.nome as cliente, t.nome as tipo_nome,
    row_number() over (order by l.criado_em, l.id) as n,
    coalesce((select min(x.ocorrida_em) from public.fato_lead_etapa x where x.lead_id = l.id and x.etapa_de is null), l.criado_em) as t0,
    (select min(x.ocorrida_em) from public.fato_lead_etapa x where x.lead_id = l.id and x.etapa_para = 'proposta') as t_proposta,
    (select min(x.ocorrida_em) from public.fato_lead_etapa x where x.lead_id = l.id and x.etapa_para = 'visita') as t_visita,
    (select min(x.ocorrida_em) from public.fato_lead_etapa x where x.lead_id = l.id and x.etapa_para = 'negociacao') as t_negociacao,
    (select min(x.ocorrida_em) from public.fato_lead_etapa x where x.lead_id = l.id and x.etapa_para = 'fechado') as t_fechado,
    (select max(x.ocorrida_em) from public.fato_lead_etapa x where x.lead_id = l.id and x.etapa_para = 'perdido') as t_perdido,
    -- A degustação só "aconteceu" quando o negócio saiu dela para a frente
    -- depois de ficar lá um tempo: clique de teste que vai e volta não conta.
    coalesce((
      select bool_or(x.ocorrida_em > y.ocorrida_em + interval '1 hour')
      from public.fato_lead_etapa x
      join public.fato_lead_etapa y on y.lead_id = x.lead_id and y.etapa_para = 'visita' and y.ocorrida_em < x.ocorrida_em
      where x.lead_id = l.id and x.etapa_de = 'visita' and x.etapa_para in ('proposta', 'negociacao', 'fechado', 'perdido')
    ), false) as visita_feita,
    -- Contato de verdade no primeiro dia. Anotação não conta: ela guarda o
    -- recado do cliente, não é a conversa com ele.
    exists (
      select 1 from public.crm_interacao i
      where i.lead_id = l.id
        and i.tipo <> 'nota'
        and i.ocorrida_em < coalesce((select min(x.ocorrida_em) from public.fato_lead_etapa x where x.lead_id = l.id and x.etapa_de is null), l.criado_em) + interval '1 day'
    ) as tem_primeiro_contato
  from public.fato_lead l
  join buffets b on b.empresa_id = l.empresa_id
  join public.dim_cliente c on c.id = l.cliente_id
  left join public.dim_tipo_evento t on t.id = l.tipo_evento_id
  where not exists (select 1 from public.lead_evento e where e.lead_id = l.id and e.dados ? 'semente_demo')
),
-- O valor da primeira proposta: quem chegou à negociação teve um ajuste depois
-- (mais itens), então a primeira saiu 8% abaixo, arredondada em centenas.
base as (
  select n.*,
    case when n.valor is null then null
         when n.t_negociacao is not null then round(n.valor * 0.92 / 100) * 100
         else n.valor end as valor_1,
    -- "pediu orçamento para 150 convidados em 20/03/2026 (Corporativo)"
    'pediu orçamento'
      || case when n.pax is null then '' else ' para ' || n.pax || ' convidados' end
      || case when n.data_desejada is null then '' else ' em ' || to_char(n.data_desejada, 'DD/MM/YYYY') end
      || case when n.tipo_nome is null or lower(n.tipo_nome) = 'outro' then '' else ' (' || n.tipo_nome || ')' end
      as pedido,
    not (extract(hour from n.t0 at time zone 'America/Sao_Paulo') between 8 and 19) as fora_do_expediente
  from negocio n
),
linhas(lead_id, empresa_id, tipo, subtipo, texto, dados, origem, ocorrida_em, autor) as (
  -- 1. O cliente escreveu fora do expediente: a IA responde na hora. Se alguém
  -- da equipe já respondeu de verdade, a IA não entra.
  select b.id, b.empresa_id, 'contato', 'whatsapp',
    'Respondi a mensagem fora do horário, anotei a data e o número de convidados e avisei que a equipe retorna pela manhã.',
    '{}'::jsonb, 'ia', b.t0 + interval '2 minutes', null::public.usuario
  from base b where b.fora_do_expediente and not b.tem_primeiro_contato

  union all
  -- 2. O primeiro contato da equipe.
  select b.id, b.empresa_id, 'contato', 'whatsapp',
    format('Primeiro contato pelo WhatsApp. %s %s. Pedi o local e o horário para montar a proposta.', b.cliente, b.pedido),
    '{}'::jsonb, 'equipe',
    case when b.fora_do_expediente then pg_temp.no_expediente(b.t0) else pg_temp.bloco(b.t0 + interval '25 minutes', interval '0') end,
    p.comercial
  from base b join pessoas p using (empresa_id)
  -- Onde a equipe já registrou o primeiro contato de verdade, não se inventa outro.
  where not b.tem_primeiro_contato

  union all
  -- 3. Quem ainda não andou: esperando o cliente.
  select b.id, b.empresa_id, 'nota', null,
    'Aguardando o cliente confirmar o local e o horário para fechar o orçamento.',
    '{}'::jsonb, 'equipe', pg_temp.no_expediente(b.t0 + interval '2 days'), p.comercial
  from base b join pessoas p using (empresa_id)
  where b.t_proposta is null and b.etapa_funil in ('novo', 'qualificado', 'visita')

  union all
  -- 4. O valor definido e a primeira proposta, logo depois de chegar em Cardápio e orçamento.
  select b.id, b.empresa_id, 'campo', 'valor_estimado', null,
    jsonb_build_object('de', null, 'para', b.valor_1), 'equipe', pg_temp.bloco(b.t_proposta, interval '1 hour 5 minutes') + interval '1 hour', p.comercial
  from base b join pessoas p using (empresa_id)
  where b.t_proposta is not null and b.valor_1 is not null

  union all
  select b.id, b.empresa_id, 'proposta', 'email',
    'Cardápio completo com duas opções de entrada, a tabela de bebidas e as condições de pagamento.',
    jsonb_build_object('valor', b.valor_1), 'equipe', pg_temp.bloco(b.t_proposta, interval '1 hour 5 minutes') + interval '1 hour 5 minutes', p.comercial
  from base b join pessoas p using (empresa_id)
  where b.t_proposta is not null

  union all
  -- 5. Depois da degustação: o que o cliente achou, e a cozinha anota a troca.
  select b.id, b.empresa_id, 'nota', null,
    'Degustação feita. Gostaram muito do risoto de cogumelos e pediram para trocar a sobremesa por pudim de leite.',
    '{}'::jsonb, 'equipe', pg_temp.bloco(b.t_visita + interval '20 hours', interval '1 hour'), p.comercial
  from base b join pessoas p using (empresa_id)
  where b.visita_feita

  union all
  select b.id, b.empresa_id, 'nota', null,
    'Anotei a troca da sobremesa e a restrição a frutos do mar de um dos convidados.',
    '{}'::jsonb, 'equipe', pg_temp.bloco(b.t_visita + interval '20 hours', interval '1 hour') + interval '1 hour', p.cozinha
  from base b join pessoas p using (empresa_id)
  where b.visita_feita and b.n % 2 = 0

  union all
  -- 6. Na negociação: o pagamento por telefone e o valor ajustado com a proposta 2.
  select b.id, b.empresa_id, 'contato', 'ligacao',
    'Liguei para alinhar o pagamento: sinal de 30% na assinatura e o restante em 4 parcelas. Cliente pediu para incluir a mesa de doces.',
    '{}'::jsonb, 'equipe', pg_temp.bloco(b.t_negociacao, interval '4 hours 10 minutes') + interval '3 hours', p.gerente
  from base b join pessoas p using (empresa_id)
  where b.t_negociacao is not null

  union all
  select b.id, b.empresa_id, 'campo', 'valor_estimado', null,
    jsonb_build_object('de', b.valor_1, 'para', b.valor), 'equipe', pg_temp.bloco(b.t_negociacao, interval '4 hours 10 minutes') + interval '4 hours', p.gerente
  from base b join pessoas p using (empresa_id)
  where b.t_negociacao is not null and b.valor is not null and b.valor_1 is distinct from b.valor

  union all
  select b.id, b.empresa_id, 'proposta', 'whatsapp',
    'Versão 2 da proposta, com a mesa de doces e o bolo cenográfico.',
    jsonb_build_object('valor', b.valor), 'equipe', pg_temp.bloco(b.t_negociacao, interval '4 hours 10 minutes') + interval '4 hours 10 minutes', p.gerente
  from base b join pessoas p using (empresa_id)
  where b.t_negociacao is not null

  union all
  -- 7. Fechado: o financeiro confirma.
  select b.id, b.empresa_id, 'nota', null,
    'Contrato assinado e sinal recebido. Evento lançado no financeiro.',
    '{}'::jsonb, 'equipe', pg_temp.bloco(b.t_fechado, interval '2 hours') + interval '2 hours', p.financeiro
  from base b join pessoas p using (empresa_id)
  where b.t_fechado is not null

  union all
  -- 8. Perdido: sem resposta vira anotação; o resto, o aviso do cliente.
  select b.id, b.empresa_id,
    case when b.motivo_perda = 'Sem retorno' then 'nota' else 'contato' end,
    case when b.motivo_perda = 'Sem retorno' then null else 'whatsapp' end,
    case when b.motivo_perda = 'Sem retorno'
      then 'Três tentativas sem resposta (WhatsApp, ligação e e-mail). Encerrei o negócio.'
      else format('O cliente avisou que não vai seguir com a gente. Motivo: %s.', lower(coalesce(b.motivo, 'não informado')))
    end,
    '{}'::jsonb, 'equipe', pg_temp.no_expediente(b.t_perdido - interval '1 hour'), p.comercial
  from base b join pessoas p using (empresa_id)
  where b.t_perdido is not null
)
insert into public.lead_evento
  (empresa_id, lead_id, tipo, subtipo, texto, dados, origem, ocorrida_em, criado_em,
   autor_usuario_id, autor_nome, autor_cargo, transacao, fonte, fonte_id)
select l.empresa_id, l.lead_id, l.tipo, l.subtipo, l.texto,
  l.dados || '{"semente_demo": true}'::jsonb,
  l.origem,
  -- Nada no futuro: o que cairia depois de agora fica 10 minutos atrás.
  least(l.ocorrida_em, now() - interval '10 minutes'),
  least(l.ocorrida_em, now() - interval '10 minutes'),
  (l.autor).id, (l.autor).nome,
  case when l.autor is null then null else private.rotulo_do_perfil((l.autor).perfil) end,
  null, null, null
from linhas l;

drop function pg_temp.bloco(timestamptz, interval);
drop function pg_temp.no_expediente(timestamptz);

notify pgrst, 'reload schema';

-- Produção a mais no orçamento (22/10/2026). Pedido da dona, depois de
-- comparar a Precificação com o curso "Preço ideal": em buffet se produz 10% a
-- mais que os convidados (1,1 por convidado) e o custo da comida tem de contar
-- isso.
--
-- prec_orcamento.producao_pct: quanto se produz além dos convidados. Os
-- orçamentos já salvos ficam com 0 (o preço deles não muda sozinho); o
-- orçamento novo nasce com 10. prec_padrao_orcamento.producao_pct: o padrão do
-- buffet (nulo = 10).
--
-- prec_salvar_orcamento: a gravação de um orçamento novo sem o campo (a tela
-- antiga) grava 0, como era antes; a atualização passa a gravar o campo.
set local lock_timeout = '5s';

alter table public.prec_orcamento add column if not exists producao_pct numeric not null default 0;
alter table public.prec_orcamento alter column producao_pct set default 10;
alter table public.prec_orcamento drop constraint if exists prec_orcamento_producao;
alter table public.prec_orcamento add constraint prec_orcamento_producao check (producao_pct >= 0 and producao_pct <= 100);

comment on column public.prec_orcamento.producao_pct is
  'Quanto se produz além dos convidados, em %. Multiplica a quantidade de cada prato. Os orçamentos de antes de 22/10/2026 ficaram com 0.';

alter table public.prec_padrao_orcamento add column if not exists producao_pct numeric;
alter table public.prec_padrao_orcamento drop constraint if exists prec_padrao_orcamento_producao;
alter table public.prec_padrao_orcamento add constraint prec_padrao_orcamento_producao
  check (producao_pct is null or (producao_pct >= 0 and producao_pct <= 100));

create or replace function public.prec_salvar_orcamento(p_orcamento jsonb, p_itens jsonb, p_equipe jsonb)
 returns uuid
 language plpgsql
 set search_path to 'public'
as $function$
declare
  v_id uuid := nullif(p_orcamento ->> 'id', '')::uuid;
  v_campos jsonb := p_orcamento - 'id' - 'criado_por' - 'criado_em' - 'atualizado_em';
  v_empresa uuid;
begin
  if jsonb_typeof(coalesce(p_itens, '[]'::jsonb)) <> 'array' or jsonb_typeof(coalesce(p_equipe, '[]'::jsonb)) <> 'array' then
    raise exception 'Pratos e equipe precisam vir em lista' using errcode = 'invalid_parameter_value';
  end if;

  if v_id is null then
    insert into public.prec_orcamento
    select (jsonb_populate_record(null::public.prec_orcamento,
             -- Sem a produção a mais (tela antiga), grava 0, como era antes.
             jsonb_build_object('producao_pct', 0) || v_campos
               || jsonb_build_object('id', gen_random_uuid(), 'criado_por', auth.uid(),
                                     'criado_em', now(), 'atualizado_em', now()))).*
    returning id into v_id;
  else
    update public.prec_orcamento o
       set (empresa_id, lead_id, cliente_id, tipo, nome, versao, convidados, data_evento, verba_bebida, verba_gelo,
            verba_descartaveis, alimentacao_equipe, cmv_alvo_pct, equipe_alvo_pct, loucas_pct, extra_pct,
            degustacao, margem_pct, comissao_pct, outros_pct, imposto_pct, despesas_fixas_pct,
            investimento_pct, custo_total, preco_total, observacoes, producao_pct)
         = (select r.empresa_id, r.lead_id, r.cliente_id, r.tipo, r.nome, r.versao, r.convidados, r.data_evento,
                   r.verba_bebida, r.verba_gelo, r.verba_descartaveis, r.alimentacao_equipe, r.cmv_alvo_pct,
                   r.equipe_alvo_pct, r.loucas_pct, r.extra_pct, r.degustacao, r.margem_pct, r.comissao_pct,
                   r.outros_pct, r.imposto_pct, r.despesas_fixas_pct, r.investimento_pct, r.custo_total,
                   r.preco_total, r.observacoes, coalesce(r.producao_pct, o.producao_pct)
              from jsonb_populate_record(o, v_campos) r)
     where o.id = v_id;
    if not found then
      raise exception 'Orçamento não encontrado' using errcode = 'no_data_found';
    end if;
  end if;

  select empresa_id into v_empresa from public.prec_orcamento where id = v_id;

  delete from public.prec_orcamento_item where orcamento_id = v_id;
  insert into public.prec_orcamento_item (orcamento_id, receita_id, nome, categoria, medida, porcao, fator_correcao, custo_unidade, ordem)
  select v_id, nullif(i ->> 'receita_id', '')::uuid, i ->> 'nome', i ->> 'categoria', i ->> 'medida',
         (i ->> 'porcao')::numeric, coalesce((i ->> 'fator_correcao')::numeric, 1),
         (i ->> 'custo_unidade')::numeric, (ord - 1)::integer
    from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) with ordinality as t(i, ord);

  delete from public.prec_orcamento_equipe where orcamento_id = v_id;
  insert into public.prec_orcamento_equipe (orcamento_id, funcao, proporcao, quantidade, diarias, valor_diaria, ordem, pessoas)
  select v_id, e ->> 'funcao', (e ->> 'proporcao')::numeric, (e ->> 'quantidade')::integer,
         coalesce((e ->> 'diarias')::numeric, 1), coalesce((e ->> 'valor_diaria')::numeric, 0), (ord - 1)::integer,
         -- Só quem é do buffet do orçamento (orçamento sem buffet, o da Regra 3, não vincula ninguém).
         coalesce((
           select array_agg(q.id order by q.pos)
             from (
               select distinct on (ce.id) ce.id, x.pos
                 from jsonb_array_elements_text(
                        case when jsonb_typeof(e -> 'pessoas') = 'array' then e -> 'pessoas' else '[]'::jsonb end
                      ) with ordinality as x(pid, pos)
                 join public.crm_equipe ce
                   on ce.id::text = x.pid and v_empresa is not null and ce.empresa_id = v_empresa
                order by ce.id, x.pos
             ) q
         ), '{}')
    from jsonb_array_elements(coalesce(p_equipe, '[]'::jsonb)) with ordinality as t(e, ord);

  return v_id;
end;
$function$;

notify pgrst, 'reload schema';

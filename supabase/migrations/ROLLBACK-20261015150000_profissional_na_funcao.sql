-- Desfaz 20261015150000_profissional_na_funcao.sql. APAGA quem estava
-- vinculado a cada função dos orçamentos (as funções e diárias ficam) e volta
-- a prec_salvar_orcamento de antes, que não grava pessoas.
set local lock_timeout = '5s';

create or replace function public.prec_salvar_orcamento(p_orcamento jsonb, p_itens jsonb, p_equipe jsonb)
 returns uuid
 language plpgsql
 set search_path to 'public'
as $function$
declare
  v_id uuid := nullif(p_orcamento ->> 'id', '')::uuid;
  v_campos jsonb := p_orcamento - 'id' - 'criado_por' - 'criado_em' - 'atualizado_em';
begin
  if jsonb_typeof(coalesce(p_itens, '[]'::jsonb)) <> 'array' or jsonb_typeof(coalesce(p_equipe, '[]'::jsonb)) <> 'array' then
    raise exception 'Pratos e equipe precisam vir em lista' using errcode = 'invalid_parameter_value';
  end if;

  if v_id is null then
    insert into public.prec_orcamento
    select (jsonb_populate_record(null::public.prec_orcamento,
             v_campos || jsonb_build_object('id', gen_random_uuid(), 'criado_por', auth.uid(),
                                            'criado_em', now(), 'atualizado_em', now()))).*
    returning id into v_id;
  else
    update public.prec_orcamento o
       set (empresa_id, lead_id, cliente_id, tipo, nome, versao, convidados, data_evento, verba_bebida, verba_gelo,
            verba_descartaveis, alimentacao_equipe, cmv_alvo_pct, equipe_alvo_pct, loucas_pct, extra_pct,
            degustacao, margem_pct, comissao_pct, outros_pct, imposto_pct, despesas_fixas_pct,
            investimento_pct, custo_total, preco_total, observacoes)
         = (select r.empresa_id, r.lead_id, r.cliente_id, r.tipo, r.nome, r.versao, r.convidados, r.data_evento,
                   r.verba_bebida, r.verba_gelo, r.verba_descartaveis, r.alimentacao_equipe, r.cmv_alvo_pct,
                   r.equipe_alvo_pct, r.loucas_pct, r.extra_pct, r.degustacao, r.margem_pct, r.comissao_pct,
                   r.outros_pct, r.imposto_pct, r.despesas_fixas_pct, r.investimento_pct, r.custo_total,
                   r.preco_total, r.observacoes
              from jsonb_populate_record(o, v_campos) r)
     where o.id = v_id;
    if not found then
      raise exception 'Orçamento não encontrado' using errcode = 'no_data_found';
    end if;
  end if;

  delete from public.prec_orcamento_item where orcamento_id = v_id;
  insert into public.prec_orcamento_item (orcamento_id, receita_id, nome, categoria, medida, porcao, fator_correcao, custo_unidade, ordem)
  select v_id, nullif(i ->> 'receita_id', '')::uuid, i ->> 'nome', i ->> 'categoria', i ->> 'medida',
         (i ->> 'porcao')::numeric, coalesce((i ->> 'fator_correcao')::numeric, 1),
         (i ->> 'custo_unidade')::numeric, (ord - 1)::integer
    from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) with ordinality as t(i, ord);

  delete from public.prec_orcamento_equipe where orcamento_id = v_id;
  insert into public.prec_orcamento_equipe (orcamento_id, funcao, proporcao, quantidade, diarias, valor_diaria, ordem)
  select v_id, e ->> 'funcao', (e ->> 'proporcao')::numeric, (e ->> 'quantidade')::integer,
         coalesce((e ->> 'diarias')::numeric, 1), coalesce((e ->> 'valor_diaria')::numeric, 0), (ord - 1)::integer
    from jsonb_array_elements(coalesce(p_equipe, '[]'::jsonb)) with ordinality as t(e, ord);

  return v_id;
end;
$function$;

revoke execute on function public.prec_salvar_orcamento(jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.prec_salvar_orcamento(jsonb, jsonb, jsonb) to authenticated;

alter table public.prec_orcamento_equipe drop column if exists pessoas;

notify pgrst, 'reload schema';

-- ════════════════════════════════════════════════════════════════════════════
-- Custo fixo PARCELADO — a compra que se paga em N vezes e acaba
-- ════════════════════════════════════════════════════════════════════════════
-- Até aqui todo custo era perpétuo: mensal, semestral, anual… sempre voltando.
-- Mas boa parte do que um buffet lança em "Desenvolvimento interno" e
-- "Administrativos" é compra parcelada — uma especialização em 7× de R$ 110,39,
-- um forno em 10×, o financiamento da van. São despesa fixa enquanto duram, e
-- deixam de ser no mês seguinte à última parcela.
--
-- Guardar isso como "mensal" mente duas vezes: infla o ponto de equilíbrio para
-- sempre e esconde quanto a compra custou no total.
--
-- Modelo:
--   periodicidade = 'parcelado'
--   valor         = o valor DE UMA PARCELA (mesma regra das outras: "o valor de
--                   uma cobrança")
--   parcelas      = quantas são
--   primeira_parcela = quando vence a primeira (é o que define o fim)
--
-- O peso MENSAL é a própria parcela. O ANUAL é o quanto sai no ano — parcela ×
-- nº de parcelas, limitado a 12, senão um 24× contaria dois anos como se fosse
-- um. Quem tem de saber que a janela acabou é a tela: as colunas geradas não
-- enxergam "hoje" (uma expressão gerada precisa ser imutável), então o corte
-- por vigência é feito na aplicação — ver `contaNoMes()` em src/lib/financeiro.ts.

alter table public.fin_custo_fixo
  add column if not exists parcelas         integer,
  add column if not exists primeira_parcela date;

comment on column public.fin_custo_fixo.parcelas is
  'Só para periodicidade = parcelado: em quantas vezes a compra foi dividida.';
comment on column public.fin_custo_fixo.primeira_parcela is
  'Só para periodicidade = parcelado: vencimento da 1ª parcela. Define quando o custo termina.';

-- ── Periodicidade ganha o novo valor ──────────────────────────────────────
alter table public.fin_custo_fixo drop constraint if exists fin_custo_periodicidade_check;
alter table public.fin_custo_fixo add  constraint fin_custo_periodicidade_check
  check (periodicidade in (
    'mensal', 'bimestral', 'trimestral', 'quadrimestral', 'semestral', 'anual', 'parcelado'
  ));

-- Parcelado sem nº de parcelas seria um custo sem fim disfarçado.
alter table public.fin_custo_fixo drop constraint if exists fin_custo_parcelado_check;
alter table public.fin_custo_fixo add  constraint fin_custo_parcelado_check
  check (
    (periodicidade <> 'parcelado' and parcelas is null)
    or (periodicidade = 'parcelado' and parcelas >= 1 and parcelas <= 120)
  );

-- ── Colunas geradas: refeitas para entender o parcelado ───────────────────
-- Uma expressão GENERATED não se altera no lugar; derrubar e recriar recalcula
-- as linhas existentes (que continuam com o mesmo resultado, porque nenhuma é
-- parcelada ainda).
alter table public.fin_custo_fixo drop column if exists valor_mensal;
alter table public.fin_custo_fixo drop column if exists valor_anual;

alter table public.fin_custo_fixo
  add column valor_mensal numeric(14,2) generated always as (
    case when periodicidade = 'parcelado' then round(valor, 2)
         else round(valor / (case periodicidade
           when 'mensal' then 1 when 'bimestral' then 2 when 'trimestral' then 3
           when 'quadrimestral' then 4 when 'semestral' then 6 else 12 end)::numeric, 2)
    end
  ) stored;

alter table public.fin_custo_fixo
  add column valor_anual numeric(14,2) generated always as (
    case when periodicidade = 'parcelado'
           then round(valor * least(coalesce(parcelas, 1), 12)::numeric, 2)
         else round(valor * (case periodicidade
           when 'mensal' then 12 when 'bimestral' then 6 when 'trimestral' then 4
           when 'quadrimestral' then 3 when 'semestral' then 2 else 1 end)::numeric, 2)
    end
  ) stored;

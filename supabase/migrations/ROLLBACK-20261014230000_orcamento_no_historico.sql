-- Desfaz 20261014230000_orcamento_no_historico.sql.
--
-- ATENÇÃO: o histórico só cresce. Se já houver registro do tipo 'orcamento'
-- em lead_evento, as travas antigas não voltam (o check recusaria a linha que
-- existe). Confira antes: select count(*) from public.lead_evento where tipo = 'orcamento';
-- Com zero, rode este arquivo; com registros, decida com o dono antes.
set local lock_timeout = '5s';

do $pre$
begin
  if exists (select 1 from public.lead_evento where tipo = 'orcamento') then
    raise exception 'Há orçamentos no histórico: o rollback apagaria a regra que os aceita. Decida antes.';
  end if;
end
$pre$;

alter table public.lead_evento drop constraint if exists lead_evento_tipo_check;
alter table public.lead_evento add constraint lead_evento_tipo_check
  check (tipo in ('etapa', 'campo', 'nota', 'contato', 'proposta', 'documento', 'compromisso', 'interacao'));

alter table public.lead_evento drop constraint if exists lead_evento_subtipo_check;
alter table public.lead_evento add constraint lead_evento_subtipo_check check (case tipo
    when 'etapa'       then subtipo is null
    when 'nota'        then subtipo is null
    when 'campo'       then coalesce(subtipo in ('valor_estimado', 'data_desejada', 'pax_estimado', 'responsavel_usuario_id',
                                                 'titulo', 'tipo_evento', 'local_evento', 'observacoes'), false)
    when 'contato'     then coalesce(subtipo in ('ligacao', 'whatsapp', 'email', 'reuniao', 'visita'), false)
    when 'proposta'    then coalesce(subtipo in ('whatsapp', 'email', 'presencial', 'outro'), false)
    when 'documento'   then coalesce(subtipo in ('contrato', 'comprovante', 'foto', 'outro'), false)
    when 'compromisso' then coalesce(subtipo in ('marcado', 'pedido', 'confirmado', 'remarcado', 'realizado',
                                                 'nao_compareceu', 'cancelado'), false)
    when 'interacao'   then subtipo is not null
    else false
  end);

alter table public.lead_evento drop constraint if exists lead_evento_anexos_check;
alter table public.lead_evento add constraint lead_evento_anexos_check check (case
    when not dados ? 'anexos'                                   then tipo <> 'documento'
    when tipo not in ('nota', 'contato', 'proposta', 'documento') then false
    when jsonb_typeof(dados -> 'anexos') <> 'array'             then false
    else jsonb_array_length(dados -> 'anexos') between 1 and 5
  end);

-- A função lead_evento_da_tela volta pela de 20260929130000_historico_anexos.sql:
-- rode a seção dela daquele arquivo. A de hoje aceita 'orcamento' a mais e,
-- sem o tipo nas travas acima, nenhum orçamento entra; deixá-la não quebra nada.

-- A prec_salvar_orcamento de hoje grava tipo e cliente_id: recrie a de
-- 20261014220000_precificacao.sql (seção 5) ANTES de tirar as colunas.
alter table public.prec_orcamento drop constraint if exists prec_orcamento_vinculo;
alter table public.prec_orcamento drop constraint if exists prec_orcamento_tipo;
alter table public.prec_orcamento drop column if exists cliente_id;
alter table public.prec_orcamento drop column if exists tipo;

notify pgrst, 'reload schema';

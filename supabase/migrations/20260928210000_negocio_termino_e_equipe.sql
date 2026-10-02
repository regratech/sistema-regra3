-- O horário de término entra na trava de "Novo lead" e a equipe do evento
-- ganha dias e diária.
--
-- Pedido do dono em 28/09/2026, no diálogo do negócio:
--
-- 1. O HORÁRIO DE TÉRMINO passa a ser obrigatório para sair de "Novo lead".
--    Na tela ele sai de duas formas (início mais a duração em horas dá o
--    término; início e término dão a duração), mas o que se grava é só o
--    término, em lead_ficha.hora_fim: a duração é conta da tela, não coluna.
--    O banco não compara início com término de propósito: festa que começa às
--    20h e acaba às 2h termina "antes" de começar no relógio.
-- 2. "TEMA OU REFERÊNCIA" deixa de ser obrigatório. Continua na ficha, como
--    campo livre.
--
--    A lista de lead_coleta_faltando é a mesma de coletaFaltando (src/lib/crm.ts),
--    na mesma ordem: a tela avisa antes com os mesmos nomes que o banco recusa.
--    Quem já saiu de "Novo lead" segue livre (o gatilho só cobra na saída de
--    novo ou perdido). Medido em 28/09/2026: dos 13 negócios em Novo lead ou
--    Perdido, nenhum tem início sem término; os 4 que já podiam sair continuam
--    podendo.
--
-- 3. A EQUIPE DO EVENTO (lead_equipe) ganha quantos dias cada pessoa trabalha
--    e a diária DESTE evento. A diária do cadastro (crm_equipe.diaria) é o
--    preço de sempre; o evento grande, o feriado e a montagem na véspera têm o
--    deles. Diária nula quer dizer "a do cadastro", então a escala que ninguém
--    mexeu acompanha o cadastro. O subtotal (diária vezes dias), o total e o
--    custo por convidado são conta da tela. Hoje a tabela está vazia (0
--    linhas): as colunas nascem sem nada a converter.
set local lock_timeout = '5s';

-- ═══════════════════════════════════════════════════════════════════════════
-- 1 e 2. O QUE SEGURA O CARTÃO EM "NOVO LEAD"
-- ═══════════════════════════════════════════════════════════════════════════
-- Mesma assinatura, mesmo retorno e o mesmo cabeçalho: o gatilho
-- lead_exige_coleta chama esta função e não muda. Sai 'tema ou referência',
-- entra 'horário de término' logo depois do início.
create or replace function public.lead_coleta_faltando(
  _lead_id        uuid,
  _tipo_evento_id uuid,
  _data_desejada  date,
  _pax_estimado   integer,
  _local_evento   text
)
returns text[]
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
declare
  _f public.lead_ficha%rowtype;
  _faltando text[] := '{}';
begin
  select * into _f from public.lead_ficha where lead_id = _lead_id;

  if _tipo_evento_id is null                      then _faltando := _faltando || 'tipo de evento'::text; end if;
  if _data_desejada is null                       then _faltando := _faltando || 'data desejada'::text; end if;
  if _pax_estimado is null or _pax_estimado <= 0  then _faltando := _faltando || 'convidados'::text; end if;
  if coalesce(btrim(_local_evento), '') = ''      then _faltando := _faltando || 'local'::text; end if;
  if coalesce(btrim(_f.cidade), '') = ''          then _faltando := _faltando || 'cidade'::text; end if;
  if _f.hora_inicio is null                       then _faltando := _faltando || 'horário de início'::text; end if;
  if _f.hora_fim is null                          then _faltando := _faltando || 'horário de término'::text; end if;
  if coalesce(array_length(_f.tipo_servico, 1), 0) = 0 then _faltando := _faltando || 'tipo de serviço'::text; end if;

  return _faltando;
end;
$fn$;

-- O create or replace guarda os grants de antes; o revoke fica aqui para a
-- função de apoio nunca virar RPC, nem se alguém recriar do zero.
revoke execute on function public.lead_coleta_faltando(uuid, uuid, date, integer, text)
  from public, anon, authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. DIAS E DIÁRIA DE CADA PESSOA NO EVENTO
-- ═══════════════════════════════════════════════════════════════════════════
alter table public.lead_equipe
  add column if not exists dias   integer not null default 1,
  add column if not exists diaria numeric(10,2);

-- Até 60 dias: é uma escala de evento (montagem, dia, desmontagem), não um
-- contrato. Zero dia é tirar a pessoa da escala, e isso é apagar a linha.
alter table public.lead_equipe drop constraint if exists lead_equipe_dias_check;
alter table public.lead_equipe add constraint lead_equipe_dias_check
  check (dias between 1 and 60);

-- Nula passa (é "a do cadastro"); negativa, não.
alter table public.lead_equipe drop constraint if exists lead_equipe_diaria_check;
alter table public.lead_equipe add constraint lead_equipe_diaria_check
  check (diaria >= 0);

comment on column public.lead_equipe.dias is
  'Quantos dias a pessoa trabalha neste evento (1 a 60). O custo dela é a diária vezes os dias.';
comment on column public.lead_equipe.diaria is
  'Diária desta pessoa NESTE evento. Nula: vale a diária do cadastro (crm_equipe.diaria).';

-- Quem edita o CRM já grava a escala: o grant de 23/09 é da tabela inteira
-- (as colunas novas entram nele) e as políticas crm_escrita e
-- crm_admin_escrita são "for all", então valem para o update de dias e
-- diária do mesmo jeito que para o insert. O grant fica repetido aqui para
-- quem lê esta migração sozinha; ele não muda nada no banco de hoje.
grant select, insert, update, delete on public.lead_equipe to authenticated;

-- Conferência (rodar à mão):
-- select public.lead_coleta_faltando(id, tipo_evento_id, data_desejada,
--        pax_estimado, local_evento) from public.fato_lead where etapa_funil = 'novo';
--   -- ninguém com 'tema ou referência'; quem não tem término, com 'horário de término'
-- select column_name, data_type, column_default from information_schema.columns
--  where table_schema = 'public' and table_name = 'lead_equipe';   -- dias e diaria

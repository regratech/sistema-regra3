-- Etapas do funil na ordem nova, numa tabela só.
--
-- Até aqui a lista das 7 etapas vivia em três cópias: o check de fato_lead, a
-- constante ETAPAS_FUNIL de src/lib/crm.ts e a do agente de WhatsApp. A ordem
-- também mudou (proposta de 25/09/2026, "preço antes da degustação"):
--
--   Novo lead → Cardápio e orçamento → Qualificado → Degustação ou visita
--   → Negociação → Fechado · Perdido
--
-- Os ids continuam os mesmos (novo, proposta, qualificado, visita, negociacao,
-- fechado, perdido), então nenhum negócio muda de etapa e as passagens já
-- gravadas em fato_lead_etapa seguem válidas. Muda o rótulo e o sentido:
-- "proposta" vira "Cardápio e orçamento" (a versão 1 do preço) e sobe para a
-- 2ª posição; "qualificado" passa a ser "escolheu o cardápio e aceitou o valor".
--
-- A tabela é global (sem empresa_id): as etapas são as mesmas para todos os
-- buffets, porque é o método da Regra 3 e é o que a IA segue. O que cada
-- buffet ajusta (limites, cadência) vai para a configuração por buffet.
--
-- `fase` é o que as regras leem, para nenhuma regra depender do id:
--   entrada = novo · venda = proposta, qualificado, visita, negociacao
--   ganho = fechado · perda = perdido
-- `teto_ia` diz até onde o agente pode ir em cada etapa (lido pelo n8n pela
-- Edge Function, nunca direto no banco). Os limites em horas são o padrão de
-- tempo parado; corporativo e encomenda começam com a metade do social.
set local lock_timeout = '5s';

create table if not exists public.dim_etapa_funil (
  id                    text primary key,
  rotulo                text not null,
  -- Unique adiável: uma migração futura consegue trocar duas etapas de lugar
  -- num update só, sem esbarrar na ordem que a outra linha ainda segura.
  ordem                 smallint not null
                        constraint dim_etapa_funil_ordem_key unique deferrable initially deferred,
  cor                   text not null,
  fase                  text not null check (fase in ('entrada', 'venda', 'ganho', 'perda')),
  opcional              boolean not null default false,
  teto_ia               text not null check (teto_ia in ('conduz', 'logistica', 'calada', 'chama', 'reabre')),
  atencao_social_h      integer check (atencao_social_h > 0),
  critico_social_h      integer check (critico_social_h > 0),
  atencao_corporativo_h integer check (atencao_corporativo_h > 0),
  critico_corporativo_h integer check (critico_corporativo_h > 0),
  atencao_encomenda_h   integer check (atencao_encomenda_h > 0),
  critico_encomenda_h   integer check (critico_encomenda_h > 0),
  check (critico_social_h >= atencao_social_h),
  check (critico_corporativo_h >= atencao_corporativo_h),
  check (critico_encomenda_h >= atencao_encomenda_h)
);

comment on table public.dim_etapa_funil is
  'Etapas do funil comercial, iguais para todos os buffets. Fonte de rótulo, ordem, cor, fase, teto da IA e limites padrão de tempo parado (em horas).';

insert into public.dim_etapa_funil
  (id, rotulo, ordem, cor, fase, opcional, teto_ia,
   atencao_social_h, critico_social_h, atencao_corporativo_h, critico_corporativo_h,
   atencao_encomenda_h, critico_encomenda_h)
values
  ('novo',        'Novo lead',            1, 'bg-muted-foreground/45', 'entrada', false, 'conduz',     24,  72, 12,  36, 12,  36),
  ('proposta',    'Cardápio e orçamento', 2, 'bg-petrol/50',     'venda',   false, 'conduz',     48, 168, 24,  84, 24,  84),
  ('qualificado', 'Qualificado',          3, 'bg-petrol',        'venda',   false, 'conduz',     48, 120, 24,  60, 24,  60),
  ('visita',      'Degustação ou visita', 4, 'bg-terracota/60',  'venda',   true,  'logistica',  24,  48, 12,  24, 12,  24),
  ('negociacao',  'Negociação',           5, 'bg-terracota',     'venda',   false, 'calada',     72, 240, 36, 120, 36, 120),
  ('fechado',     'Fechado',              6, 'bg-success',       'ganho',   false, 'chama',      24,  72, 12,  36, 12,  36),
  ('perdido',     'Perdido',              7, 'bg-destructive',   'perda',   false, 'reabre',   null, null, null, null, null, null)
on conflict (id) do update set
  rotulo = excluded.rotulo, ordem = excluded.ordem, cor = excluded.cor, fase = excluded.fase,
  opcional = excluded.opcional, teto_ia = excluded.teto_ia,
  atencao_social_h = excluded.atencao_social_h, critico_social_h = excluded.critico_social_h,
  atencao_corporativo_h = excluded.atencao_corporativo_h, critico_corporativo_h = excluded.critico_corporativo_h,
  atencao_encomenda_h = excluded.atencao_encomenda_h, critico_encomenda_h = excluded.critico_encomenda_h;

-- Só leitura para quem está logado (mesmo padrão de dim_tempo). Quem muda a
-- lista é migração, nunca a tela.
alter table public.dim_etapa_funil enable row level security;
revoke all on public.dim_etapa_funil from anon, authenticated;
grant select on public.dim_etapa_funil to authenticated;

drop policy if exists leitura_global on public.dim_etapa_funil;
create policy leitura_global on public.dim_etapa_funil for select to authenticated using (true);

-- ── A etapa do negócio passa a apontar para a tabela ──────────────────────
alter table public.fato_lead drop constraint if exists fato_lead_etapa_funil_check;
alter table public.fato_lead drop constraint if exists fato_lead_etapa_funil_fkey;
alter table public.fato_lead
  add constraint fato_lead_etapa_funil_fkey
  foreign key (etapa_funil) references public.dim_etapa_funil (id);

alter table public.fato_lead_etapa drop constraint if exists fato_lead_etapa_etapa_de_fkey;
alter table public.fato_lead_etapa
  add constraint fato_lead_etapa_etapa_de_fkey
  foreign key (etapa_de) references public.dim_etapa_funil (id);

alter table public.fato_lead_etapa drop constraint if exists fato_lead_etapa_etapa_para_fkey;
alter table public.fato_lead_etapa
  add constraint fato_lead_etapa_etapa_para_fkey
  foreign key (etapa_para) references public.dim_etapa_funil (id);

-- ── A trava da ficha lê a fase, não o id ───────────────────────────────────
-- Mesma regra de 23/09/2026 (migração 20260923140000), escrita pela fase:
--   INSERT: nasce em entrada ou perda, nada a cobrar; nasce em ganho, é venda
--           já feita pelo caminho de Operações; nasce em venda, cobra.
--   UPDATE: quem estava em entrada ou perda e vai para venda ou ganho é
--           cobrado; quem já anda no meio do funil segue livre.
create or replace function public.lead_exige_coleta()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  _faltando  text[];
  _cobra     boolean;
  _fase_nova text;
  _fase_velha text;
  _rotulo    text;
begin
  select fase into _fase_nova from public.dim_etapa_funil where id = new.etapa_funil;

  if tg_op = 'INSERT' then
    _cobra := _fase_nova = 'venda';
  else
    select fase into _fase_velha from public.dim_etapa_funil where id = old.etapa_funil;
    _cobra := _fase_velha in ('entrada', 'perda') and _fase_nova in ('venda', 'ganho');
  end if;

  if not coalesce(_cobra, false) then
    return new;
  end if;

  _faltando := public.lead_coleta_faltando(
    new.id, new.tipo_evento_id, new.data_desejada, new.pax_estimado, new.local_evento);

  if coalesce(array_length(_faltando, 1), 0) > 0 then
    -- A mensagem diz de onde o negócio está saindo: Novo lead, ou Perdido
    -- quando o time tenta reabrir. No INSERT não há etapa de onde sair.
    if tg_op = 'UPDATE' then
      select rotulo into _rotulo from public.dim_etapa_funil where id = old.etapa_funil;
    else
      select rotulo into _rotulo from public.dim_etapa_funil where fase = 'entrada' order by ordem limit 1;
    end if;
    raise exception 'Antes de tirar o negócio de %, preencha na ficha: %',
      coalesce(_rotulo, 'Novo lead'), array_to_string(_faltando, ', ')
      using errcode = 'check_violation';
  end if;
  return new;
end;
$fn$;

revoke execute on function public.lead_exige_coleta() from public, anon, authenticated;

drop trigger if exists trg_lead_exige_coleta on public.fato_lead;
create trigger trg_lead_exige_coleta
  before insert or update of etapa_funil on public.fato_lead
  for each row execute function public.lead_exige_coleta();

-- Conferência (rodar à mão):
-- select id, rotulo, ordem, fase, teto_ia from public.dim_etapa_funil order by ordem;
-- update com etapa inexistente tem de falhar pela chave estrangeira;
-- novo → proposta sem a ficha tem de falhar; novo → perdido tem de passar;
-- insert em fechado passa; insert em qualificado sem a ficha falha.

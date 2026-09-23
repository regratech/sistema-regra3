-- Ficha do negócio: o que o time coleta no primeiro contato, antes de tirar o
-- cartão de "Novo lead".
--
-- Fonte: as duas planilhas do método, unidas.
--   "Formulário de primeiro contato / Briefing" manda na coleta (evento,
--   briefing, público, verba, gastronomia, estrutura e restrições do local,
--   mobiliário, staff, outros fornecedores, tipo de serviço, bebidas, e como a
--   proposta será enviada).
--   "Ordem de Serviço" entra com o que só existe nela: salão, serviço e
--   decoração, mais os dados internos (coordenação e os custos do evento).
--
-- Uma linha por negócio (lead_id é a chave), e não colunas novas em fato_lead:
-- são quase 40 campos que o funil não lê a cada abertura do quadro
-- (listarLeads faz select *). A ficha é carregada só quando alguém abre o
-- negócio; o quadro lê à parte apenas os campos da trava.
--
-- TRAVA (decisão do dono em 23/09/2026): o cartão não sai de "Novo lead" sem
-- oito campos. Eles valem para QUALQUER caminho, porque a regra está no banco:
-- arrastar no quadro, trocar a etapa dentro do diálogo e qualquer atualização
-- futura passam pelo mesmo gatilho. Ir para "Perdido" continua livre (perder
-- um lead sem ficha é o que mais acontece) e voltar para "Novo lead" também.
set local lock_timeout = '5s';

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. A FICHA
-- ═══════════════════════════════════════════════════════════════════════════
create table if not exists public.lead_ficha (
  lead_id      uuid primary key references public.fato_lead(id) on delete cascade,
  empresa_id   uuid not null references public.empresa(id) on delete cascade,

  -- ── Dados do evento (o que falta em fato_lead) ──
  hora_inicio  time,
  hora_fim     time,
  cidade       text,
  endereco     text,
  -- Empresa de quem está pedindo (evento corporativo). Fica no negócio, e não
  -- na ficha do cliente: a mesma pessoa pede o casamento dela e a
  -- confraternização da empresa onde trabalha.
  empresa_solicitante text,

  -- ── Briefing do primeiro contato ──
  briefing     text,   -- o que será o evento: motivo, programação, duração
  publico      text,   -- média de idade, crianças, idosos
  tema         text,   -- referência, decoração, restrição de cores e materiais
  verba        text,   -- até quanto pretende investir (texto: quase sempre é faixa)
  gastronomia  text,   -- preferência de cardápio, o que não pode faltar
  restricoes       text[] not null default '{}',
  restricoes_obs   text,
  tipo_servico     text[] not null default '{}',
  tipo_servico_obs text,
  bebidas          text[] not null default '{}',
  bebidas_obs      text,
  outros_servicos  text,  -- camarim, sala de produção, área vip

  -- ── Local e estrutura ──
  estrutura_local     text,  -- cozinha, hidráulica, equipamentos, armazenamento
  restricoes_local    text,  -- horário de entrada e saída, circulação, fritura
  mobiliarios         text,  -- do cliente ou na cotação, quantidade e medidas
  alimentacao_staff   text,  -- outros fornecedores no evento, quantos colaboradores
  outros_fornecedores text,  -- outro serviço de A&B, se divide a cozinha

  -- ── Salão, serviço e decoração (ordem de serviço) ──
  lugares_sentados       integer,
  qtd_mesas              integer,
  pontos_buffet          integer,
  pontos_buffet_tamanho  text,
  apoios_bebida          integer,
  apoios_bebida_tamanho  text,
  mesa_posta             boolean,
  mesa_posta_config      text,
  estilo_decoracao       text,
  estilo_material        text,
  salao_obs              text,

  -- ── Envio da proposta ──
  proposta_prazo   date,
  proposta_canal   text,
  proposta_horario time,

  -- ── Dados internos ──
  -- "Atendimento" é o responsável do negócio (fato_lead.responsavel_usuario_id);
  -- aqui entra só o telefone dele para esta ficha, e a coordenação, que é uma
  -- segunda pessoa.
  atendimento_telefone   text,
  coordenacao_usuario_id uuid references public.usuario(id) on delete set null,
  coordenacao_telefone   text,
  cmv               numeric,
  custo_staff       numeric,
  custo_louca_frete numeric,
  custo_outro       numeric,
  custo_outro_desc  text,

  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

comment on table public.lead_ficha is
  'Ficha de primeiro contato e briefing de um negócio do funil. Uma linha por negócio.';

create index if not exists idx_lead_ficha_empresa on public.lead_ficha (empresa_id);

create or replace function public.lead_ficha_touch()
returns trigger
language plpgsql
as $fn$
begin
  new.atualizado_em := now();
  return new;
end;
$fn$;

drop trigger if exists trg_lead_ficha_touch on public.lead_ficha;
create trigger trg_lead_ficha_touch before update on public.lead_ficha
  for each row execute function public.lead_ficha_touch();

-- ── RLS: as mesmas quatro políticas de fato_lead ──
alter table public.lead_ficha enable row level security;
grant select, insert, update, delete on public.lead_ficha to authenticated;

drop policy if exists crm_leitura on public.lead_ficha;
create policy crm_leitura on public.lead_ficha for select to authenticated
  using (empresa_id = private.current_empresa_id());

drop policy if exists crm_escrita on public.lead_ficha;
create policy crm_escrita on public.lead_ficha for all to authenticated
  using (empresa_id = private.current_empresa_id() and private.pode_editar_crm())
  with check (empresa_id = private.current_empresa_id() and private.pode_editar_crm());

drop policy if exists crm_admin_leitura on public.lead_ficha;
create policy crm_admin_leitura on public.lead_ficha for select to authenticated
  using (private.e_admin());

drop policy if exists crm_admin_escrita on public.lead_ficha;
create policy crm_admin_escrita on public.lead_ficha for all to authenticated
  using (private.e_admin()) with check (private.e_admin());

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. A TRAVA DE "NOVO LEAD"
-- ═══════════════════════════════════════════════════════════════════════════
-- Devolve, em português, o que ainda falta. A tela mostra a mesma lista antes
-- de deixar arrastar; esta função é a palavra final, para nenhum caminho
-- escapar (diálogo, quadro, importação, agente de WhatsApp).
--
-- Os quatro primeiros campos são do próprio negócio e chegam por parâmetro: no
-- gatilho BEFORE UPDATE a linha da tabela ainda é a ANTIGA, e quem preenche a
-- data e muda a etapa no mesmo salvar seria barrado por um dado que ele acabou
-- de informar.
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
  if coalesce(btrim(_f.tema), '') = ''            then _faltando := _faltando || 'tema ou referência'::text; end if;
  if coalesce(array_length(_f.tipo_servico, 1), 0) = 0 then _faltando := _faltando || 'tipo de serviço'::text; end if;

  return _faltando;
end;
$fn$;

revoke execute on function public.lead_coleta_faltando(uuid, uuid, date, integer, text) from public, anon;

create or replace function public.lead_exige_coleta()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  _faltando text[];
begin
  -- Só na SAÍDA de "Novo lead". Perder o negócio nunca depende de ficha, e
  -- voltar o cartão para "Novo lead" é justamente o que se faz quando falta
  -- informação.
  if old.etapa_funil is distinct from 'novo' or new.etapa_funil in ('novo', 'perdido') then
    return new;
  end if;

  _faltando := public.lead_coleta_faltando(
    new.id, new.tipo_evento_id, new.data_desejada, new.pax_estimado, new.local_evento);

  if coalesce(array_length(_faltando, 1), 0) > 0 then
    raise exception 'Antes de tirar o negócio de Novo lead, preencha na ficha: %',
      array_to_string(_faltando, ', ')
      using errcode = 'check_violation';
  end if;
  return new;
end;
$fn$;

revoke execute on function public.lead_exige_coleta() from public, anon, authenticated;

drop trigger if exists trg_lead_exige_coleta on public.fato_lead;
create trigger trg_lead_exige_coleta
  before update of etapa_funil on public.fato_lead
  for each row execute function public.lead_exige_coleta();

-- Conferência (rodar à mão):
-- select count(*) from public.lead_ficha;                                -- 0 no começo
-- select public.lead_coleta_faltando(id, tipo_evento_id, data_desejada,
--        pax_estimado, local_evento) from public.fato_lead where etapa_funil = 'novo';
-- Voltar atrás: drop trigger trg_lead_exige_coleta on public.fato_lead, e as
-- funções lead_exige_coleta e lead_coleta_faltando. A tabela lead_ficha pode
-- ficar: sem o gatilho ela é só um formulário a mais.

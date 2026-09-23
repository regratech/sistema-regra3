-- Reforço da ficha do negócio, depois da revisão da própria entrega.
--
-- Três buracos, todos do mesmo tipo: a trava valia menos do que parecia.
--
-- 1. NEGÓCIO QUE NASCE FORA DE "NOVO LEAD" nunca era cobrado. O gatilho só
--    existia em UPDATE, e ele só cobra na SAÍDA de "novo": criar o negócio já
--    em "Qualificado" (pelo próprio diálogo, com o seletor de etapa) pulava a
--    coleta para sempre. Agora o INSERT também passa pela regra.
--    Exceção deliberada: negócio que nasce FECHADO. É o caminho de Operações
--    (criarOperacao registra no funil um evento já vendido, às vezes de um
--    cliente que chegou pronto) e de quem lança venda antiga. Exigir briefing
--    ali travaria o cadastro de uma venda que já aconteceu.
--
-- 2. PASSAR POR "PERDIDO" ZERAVA A EXIGÊNCIA: novo → perdido → qualificado
--    passava, porque na segunda troca a etapa antiga já não era "novo". Agora
--    a regra olha os dois lados: sair de "novo" OU de "perdido" para uma etapa
--    de venda exige a coleta. Quem já está no meio do funil continua livre.
--
-- 3. A FICHA PODIA APONTAR PARA O NEGÓCIO DE OUTRO BUFFET. O empresa_id da
--    ficha vinha da tela; o RLS conferia a empresa de quem escreve, não a do
--    negócio. Agora o banco carimba o empresa_id do próprio negócio.
--
-- Mais: `lead_coleta_faltando` tinha revoke só de public e anon, e no Supabase
-- quem chama RPC é o papel `authenticated`. Sem o revoke dele, a função de
-- apoio ficava exposta em /rest/v1/rpc.
set local lock_timeout = '5s';

revoke execute on function public.lead_coleta_faltando(uuid, uuid, date, integer, text)
  from public, anon, authenticated;

-- ── 3. A ficha é do negócio, não de quem digitou ───────────────────────────
create or replace function public.lead_ficha_carimba_empresa()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  _empresa uuid;
begin
  select empresa_id into _empresa from public.fato_lead where id = new.lead_id;
  if _empresa is null then
    raise exception 'Negócio % não existe', new.lead_id using errcode = 'foreign_key_violation';
  end if;
  new.empresa_id := _empresa;
  return new;
end;
$fn$;

revoke execute on function public.lead_ficha_carimba_empresa() from public, anon, authenticated;

drop trigger if exists trg_lead_ficha_empresa on public.lead_ficha;
create trigger trg_lead_ficha_empresa
  before insert or update on public.lead_ficha
  for each row execute function public.lead_ficha_carimba_empresa();

-- Conserta o que por acaso já estivesse torto (hoje: nenhuma linha).
update public.lead_ficha f
   set empresa_id = l.empresa_id
  from public.fato_lead l
 where l.id = f.lead_id and f.empresa_id is distinct from l.empresa_id;

-- ── 1 e 2. A trava vale também no INSERT e na volta do "perdido" ───────────
create or replace function public.lead_exige_coleta()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  _faltando text[];
  _cobra boolean;
begin
  if tg_op = 'INSERT' then
    -- Nasce em "novo" ou "perdido": nada a cobrar ainda. Nasce "fechado":
    -- é venda já feita, entrando pelo caminho de Operações.
    _cobra := new.etapa_funil not in ('novo', 'perdido', 'fechado');
  else
    -- Só quem estava parado antes do funil (novo ou perdido) é cobrado ao
    -- entrar numa etapa de venda. Quem já anda no meio segue livre.
    _cobra := old.etapa_funil in ('novo', 'perdido')
          and new.etapa_funil not in ('novo', 'perdido');
  end if;

  if not _cobra then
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
  before insert or update of etapa_funil on public.fato_lead
  for each row execute function public.lead_exige_coleta();

-- Conferência (rodar à mão):
-- insert em fato_lead com etapa 'qualificado' e sem ficha tem de falhar;
-- com etapa 'fechado', tem de passar.
-- update novo → perdido → qualificado tem de falhar na segunda troca.

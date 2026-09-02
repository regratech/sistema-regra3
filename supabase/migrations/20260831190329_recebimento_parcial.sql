-- Histórico de recebimentos: uma parcela pode entrar em pedaços.
--
-- Até aqui a parcela tinha UMA data de baixa (`recebido_em`) e uma forma, e a
-- conta era binária: entrou tudo ou não entrou nada. A realidade do buffet não
-- é assim — o cliente manda R$ 2.000 no pix no dia 5, mais R$ 1.500 no dia 18
-- e o resto no dia da festa. Com uma data só, quem dava a baixa tinha que
-- escolher entre mentir ("recebi tudo") ou não registrar nada até fechar.
--
-- Agora cada entrada vira uma LINHA. A parcela continua guardando o combinado
-- em `valor`; o que entrou é a soma do histórico, e o que falta é a diferença.
--
-- `recebido_em` e `forma` na parcela continuam existindo e passam a ser
-- DERIVADOS (o gatilho abaixo mantém): valem a data em que a parcela fechou,
-- ou null enquanto falta dinheiro. Assim tudo que já lia esses campos —
-- painel, indicadores, filtros — continua respondendo a mesma coisa que
-- respondia antes, sem saber que o histórico existe.

create table if not exists public.fin_recebimento (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresa(id) on delete cascade,
  parcela_id  uuid not null references public.fin_parcela(id) on delete cascade,
  data        date not null,
  valor       numeric(14,2) not null default 0,
  forma       text,
  observacoes text,
  criado_em   timestamptz not null default now(),
  constraint fin_recebimento_forma_check check (forma is null or forma in (
    'pix', 'dinheiro', 'cartao_credito', 'cartao_debito',
    'boleto', 'transferencia', 'cheque', 'outro'
  ))
);

create index if not exists idx_fin_recebimento_parcela on public.fin_recebimento (parcela_id, data);
create index if not exists idx_fin_recebimento_data    on public.fin_recebimento (empresa_id, data);

alter table public.fin_recebimento enable row level security;

-- As mesmas três políticas do resto do financeiro: o admin enxerga tudo, o
-- buffet lê o que é seu e só escreve quem pode editar o CRM.
drop policy if exists fin_admin   on public.fin_recebimento;
drop policy if exists fin_leitura on public.fin_recebimento;
drop policy if exists fin_escrita on public.fin_recebimento;

create policy fin_admin on public.fin_recebimento
  for all using (private.e_admin()) with check (private.e_admin());

create policy fin_leitura on public.fin_recebimento
  for select using (empresa_id = private.empresa_financeiro());

create policy fin_escrita on public.fin_recebimento
  for all
  using (empresa_id = private.empresa_financeiro() and private.pode_editar_crm())
  with check (empresa_id = private.empresa_financeiro() and private.pode_editar_crm());

-- A mesma guarda das outras tabelas filhas: a linha tem que ser da empresa
-- dona da parcela. Sem isto, quem chama a API poderia pendurar um recebimento
-- na parcela de outro buffet mandando o `empresa_id` da própria empresa.
create or replace function public.fin_recebimento_confere_parcela()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not exists (
    select 1 from public.fin_parcela p
    where p.id = new.parcela_id and p.empresa_id = new.empresa_id
  ) then
    raise exception 'Recebimento não pertence à parcela informada'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.fin_recebimento_confere_parcela() from public, anon, authenticated;

drop trigger if exists trg_fin_recebimento_parcela on public.fin_recebimento;
create trigger trg_fin_recebimento_parcela
  before insert or update of parcela_id, empresa_id on public.fin_recebimento
  for each row execute function public.fin_recebimento_confere_parcela();

-- ════════════════════════════════════════════════════════════════════════════
-- `recebido_em` vira consequência do histórico
-- ════════════════════════════════════════════════════════════════════════════
-- Fica no BANCO, e não no app, porque é o único jeito de o campo derivado não
-- depender de quem escreveu: qualquer caminho que insira, edite ou apague um
-- recebimento deixa a parcela coerente ao final.
--
-- O centavo de folga (`+ 0.005`) existe porque o combinado às vezes fecha em
-- 3.333,33 × 3 = 9.999,99: sem a folga a parcela nunca quitaria por um centavo
-- que ninguém deve.
create or replace function public.fin_parcela_recalcula()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  alvo   uuid := coalesce(new.parcela_id, old.parcela_id);
  soma   numeric(14,2);
  devido numeric(14,2);
  fecha  date;
  ultima text;
begin
  select coalesce(sum(valor), 0) into soma
    from public.fin_recebimento where parcela_id = alvo;

  select valor into devido from public.fin_parcela where id = alvo;
  if devido is null then return coalesce(new, old); end if;

  if soma + 0.005 >= devido and soma > 0 then
    select r.data, r.forma into fecha, ultima
      from public.fin_recebimento r
     where r.parcela_id = alvo
     order by r.data desc, r.criado_em desc
     limit 1;
  else
    fecha := null;
    ultima := null;
  end if;

  update public.fin_parcela
     set recebido_em = fecha, forma = ultima
   where id = alvo
     and (recebido_em is distinct from fecha or forma is distinct from ultima);

  return coalesce(new, old);
end;
$$;
revoke execute on function public.fin_parcela_recalcula() from public, anon, authenticated;

drop trigger if exists trg_fin_recebimento_recalcula on public.fin_recebimento;
create trigger trg_fin_recebimento_recalcula
  after insert or update or delete on public.fin_recebimento
  for each row execute function public.fin_parcela_recalcula();

-- ════════════════════════════════════════════════════════════════════════════
-- As baixas que já existem viram a primeira linha do histórico
-- ════════════════════════════════════════════════════════════════════════════
-- Sem isto uma parcela quitada apareceria com "falta tudo" no popup, e a
-- primeira entrada nova no histórico cobraria de novo o que já entrou.
insert into public.fin_recebimento (empresa_id, parcela_id, data, valor, forma)
select p.empresa_id, p.id, p.recebido_em, p.valor, p.forma
  from public.fin_parcela p
 where p.recebido_em is not null
   and not exists (select 1 from public.fin_recebimento r where r.parcela_id = p.id);

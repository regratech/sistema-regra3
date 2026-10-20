-- Código único do cliente, do negócio e do orçamento (14/10/2026). Pedido da
-- dona: "tanto no CRM quanto em negócio tem que ter código único ... pra
-- facilitar a busca" e "cada orçamento tem que ter um código único".
--
-- Um número em sequência POR BUFFET em cada tabela (a tela mostra "#12" numa
-- etiqueta, como no print de referência da dona). Quem dá o número é o banco, no INSERT, e ele nunca muda:
-- o gatilho ignora o que vier da tela e devolve o de antes num UPDATE. Os que
-- já existem ganham o número pela ordem em que foram criados.
--
-- Concorrência: dois cadastros ao mesmo tempo no mesmo buffet esperam um pelo
-- outro (trava por tabela e buffet), e o índice único segura o resto.
set local lock_timeout = '5s';

-- ── 1. O número ──
create or replace function private.codigo_sequencial()
returns trigger
language plpgsql
security definer
set search_path to ''
as $fn$
begin
  if tg_op = 'UPDATE' then
    new.codigo := old.codigo;
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(
    'codigo:' || tg_table_name || ':' || coalesce(new.empresa_id::text, 'regra3'), 0));
  -- security definer: a conta enxerga todas as linhas do buffet, não só as
  -- que a RLS de quem grava deixaria ver.
  execute format('select coalesce(max(codigo), 0) + 1 from %I.%I where empresa_id is not distinct from $1',
                 tg_table_schema, tg_table_name)
     into new.codigo
    using new.empresa_id;
  return new;
end;
$fn$;

revoke execute on function private.codigo_sequencial() from public, anon, authenticated;

-- ── 2. As colunas, os que já existem e as travas ──
-- A numeração dos que já existem não dispara os gatilhos das tabelas (o
-- "atualizado em" do negócio e do cliente não pode mudar por causa disso, e o
-- histórico não registra nada).
alter table public.dim_cliente add column if not exists codigo integer;
alter table public.fato_lead add column if not exists codigo integer;
alter table public.prec_orcamento add column if not exists codigo integer;

alter table public.dim_cliente disable trigger user;
update public.dim_cliente c set codigo = n.ordem
  from (select id, row_number() over (partition by empresa_id order by criado_em, id) as ordem from public.dim_cliente) n
 where n.id = c.id and c.codigo is null;
alter table public.dim_cliente enable trigger user;

alter table public.fato_lead disable trigger user;
update public.fato_lead l set codigo = n.ordem
  from (select id, row_number() over (partition by empresa_id order by criado_em, id) as ordem from public.fato_lead) n
 where n.id = l.id and l.codigo is null;
alter table public.fato_lead enable trigger user;

update public.prec_orcamento o set codigo = n.ordem
  from (select id, row_number() over (partition by empresa_id order by criado_em, id) as ordem from public.prec_orcamento) n
 where n.id = o.id and o.codigo is null;

alter table public.dim_cliente alter column codigo set not null;
alter table public.fato_lead alter column codigo set not null;
alter table public.prec_orcamento alter column codigo set not null;

create unique index if not exists ux_dim_cliente_codigo on public.dim_cliente (empresa_id, codigo);
create unique index if not exists ux_fato_lead_codigo on public.fato_lead (empresa_id, codigo);
-- O orçamento do admin da Regra 3 tem empresa nula: entra num grupo só.
create unique index if not exists ux_prec_orcamento_codigo
  on public.prec_orcamento ((coalesce(empresa_id, '00000000-0000-0000-0000-000000000000'::uuid)), codigo);

-- Os gatilhos rodam antes dos outros BEFORE da tabela (ordem alfabética:
-- "aa_" vem primeiro), para o número já estar lá quando eles olharem a linha.
drop trigger if exists aa_codigo on public.dim_cliente;
create trigger aa_codigo before insert or update on public.dim_cliente
  for each row execute function private.codigo_sequencial();
drop trigger if exists aa_codigo on public.fato_lead;
create trigger aa_codigo before insert or update on public.fato_lead
  for each row execute function private.codigo_sequencial();
drop trigger if exists aa_codigo on public.prec_orcamento;
create trigger aa_codigo before insert or update on public.prec_orcamento
  for each row execute function private.codigo_sequencial();

comment on column public.dim_cliente.codigo is 'Número do cliente no buffet (a tela mostra #12, numa etiqueta). Dado pelo banco, nunca muda.';
comment on column public.fato_lead.codigo is 'Número do negócio no buffet (a tela mostra #12, numa etiqueta). Dado pelo banco, nunca muda.';
comment on column public.prec_orcamento.codigo is 'Número do orçamento no buffet (a tela mostra #12, numa etiqueta). Dado pelo banco, nunca muda.';

notify pgrst, 'reload schema';

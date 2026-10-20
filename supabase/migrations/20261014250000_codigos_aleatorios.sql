-- Códigos aleatórios de 5 dígitos (14/10/2026). Pedido da dona, logo depois
-- da 20261014240000: "quero que qualquer tipo de código tenha 5 dígitos" e
-- "nada de começar com 0, tem que ser aleatório".
--
-- O código do cliente, do negócio e do orçamento passa a ser um número
-- sorteado entre 10000 e 99999, sem repetir no mesmo buffet e na mesma tabela
-- (90 mil por buffet em cada uma). Continua sendo o banco que dá o número, no
-- INSERT, e ele continua nunca mudando.
--
-- Os que já existem (numerados em sequência na 20261014240000, que ninguém
-- usava ainda: as telas não estavam no site) ganham um número sorteado. A
-- troca não dispara os gatilhos das tabelas: o "atualizado em" e o histórico
-- não mudam.
set local lock_timeout = '5s';

-- ── 1. O sorteio ──
create or replace function private.novo_codigo(p_tabela text, p_empresa uuid)
returns integer
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  v_codigo integer;
  v_usado boolean;
  v_tentativas integer := 0;
begin
  if p_tabela not in ('dim_cliente', 'fato_lead', 'prec_orcamento') then
    raise exception 'Tabela sem código: %', p_tabela;
  end if;
  loop
    v_codigo := 10000 + floor(random() * 90000)::integer;
    execute format('select exists (select 1 from public.%I where empresa_id is not distinct from $1 and codigo = $2)', p_tabela)
       into v_usado
      using p_empresa, v_codigo;
    exit when not v_usado;
    v_tentativas := v_tentativas + 1;
    if v_tentativas > 500 then
      raise exception 'Não foi possível sortear um código livre' using errcode = 'check_violation';
    end if;
  end loop;
  return v_codigo;
end;
$fn$;

revoke execute on function private.novo_codigo(text, uuid) from public, anon, authenticated;

create or replace function private.codigo_aleatorio()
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
  -- Dois cadastros ao mesmo tempo no mesmo buffet esperam um pelo outro: o
  -- segundo já enxerga o número do primeiro.
  perform pg_advisory_xact_lock(hashtextextended(
    'codigo:' || tg_table_name || ':' || coalesce(new.empresa_id::text, 'regra3'), 0));
  new.codigo := private.novo_codigo(tg_table_name, new.empresa_id);
  return new;
end;
$fn$;

revoke execute on function private.codigo_aleatorio() from public, anon, authenticated;

-- ── 2. Os que já existem ganham o número sorteado ──
do $renumerar$
declare
  v_tabela text;
  v_linha record;
begin
  foreach v_tabela in array array['dim_cliente', 'fato_lead', 'prec_orcamento'] loop
    execute format('alter table public.%I disable trigger user', v_tabela);
    execute format('alter table public.%I alter column codigo drop not null', v_tabela);
    execute format('update public.%I set codigo = null', v_tabela);
    for v_linha in execute format('select id, empresa_id from public.%I order by criado_em, id', v_tabela) loop
      execute format('update public.%I set codigo = $1 where id = $2', v_tabela)
        using private.novo_codigo(v_tabela, v_linha.empresa_id), v_linha.id;
    end loop;
    execute format('alter table public.%I alter column codigo set not null', v_tabela);
    execute format('alter table public.%I enable trigger user', v_tabela);
  end loop;
end
$renumerar$;

alter table public.dim_cliente drop constraint if exists dim_cliente_codigo_5_digitos;
alter table public.dim_cliente add constraint dim_cliente_codigo_5_digitos check (codigo between 10000 and 99999);
alter table public.fato_lead drop constraint if exists fato_lead_codigo_5_digitos;
alter table public.fato_lead add constraint fato_lead_codigo_5_digitos check (codigo between 10000 and 99999);
alter table public.prec_orcamento drop constraint if exists prec_orcamento_codigo_5_digitos;
alter table public.prec_orcamento add constraint prec_orcamento_codigo_5_digitos check (codigo between 10000 and 99999);

-- ── 3. Os gatilhos passam a sortear ──
drop trigger if exists aa_codigo on public.dim_cliente;
create trigger aa_codigo before insert or update on public.dim_cliente
  for each row execute function private.codigo_aleatorio();
drop trigger if exists aa_codigo on public.fato_lead;
create trigger aa_codigo before insert or update on public.fato_lead
  for each row execute function private.codigo_aleatorio();
drop trigger if exists aa_codigo on public.prec_orcamento;
create trigger aa_codigo before insert or update on public.prec_orcamento
  for each row execute function private.codigo_aleatorio();

drop function if exists private.codigo_sequencial();

comment on column public.dim_cliente.codigo is 'Código do cliente no buffet: 5 dígitos sorteados (10000 a 99999), a tela mostra #48213. Dado pelo banco, nunca muda.';
comment on column public.fato_lead.codigo is 'Código do negócio no buffet: 5 dígitos sorteados (10000 a 99999), a tela mostra #48213. Dado pelo banco, nunca muda.';
comment on column public.prec_orcamento.codigo is 'Código do orçamento no buffet: 5 dígitos sorteados (10000 a 99999), a tela mostra #48213. Dado pelo banco, nunca muda.';

notify pgrst, 'reload schema';

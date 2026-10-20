-- Desfaz 20261014250000_codigos_aleatorios.sql: os gatilhos voltam a numerar
-- em sequência. Os códigos sorteados que já existem FICAM (trocar de novo o
-- código de quem já tem confundiria quem anotou); só os registros novos
-- voltam a seguir a sequência, a partir do maior número do buffet.
set local lock_timeout = '5s';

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
  execute format('select coalesce(max(codigo), 0) + 1 from %I.%I where empresa_id is not distinct from $1',
                 tg_table_schema, tg_table_name)
     into new.codigo
    using new.empresa_id;
  return new;
end;
$fn$;
revoke execute on function private.codigo_sequencial() from public, anon, authenticated;

alter table public.dim_cliente drop constraint if exists dim_cliente_codigo_5_digitos;
alter table public.fato_lead drop constraint if exists fato_lead_codigo_5_digitos;
alter table public.prec_orcamento drop constraint if exists prec_orcamento_codigo_5_digitos;

drop trigger if exists aa_codigo on public.dim_cliente;
create trigger aa_codigo before insert or update on public.dim_cliente for each row execute function private.codigo_sequencial();
drop trigger if exists aa_codigo on public.fato_lead;
create trigger aa_codigo before insert or update on public.fato_lead for each row execute function private.codigo_sequencial();
drop trigger if exists aa_codigo on public.prec_orcamento;
create trigger aa_codigo before insert or update on public.prec_orcamento for each row execute function private.codigo_sequencial();

drop function if exists private.codigo_aleatorio();
drop function if exists private.novo_codigo(text, uuid);

notify pgrst, 'reload schema';

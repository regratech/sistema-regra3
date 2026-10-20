-- Código das operações (15/10/2026). Pedido da dona: "coloca código nas
-- operações também", no mesmo formato do cliente, do negócio e do orçamento
-- (20261014250000): 5 dígitos sorteados entre 10000 e 99999, dado pelo banco
-- no cadastro e que nunca muda.
--
-- A operação mora no schema calendario e é do DONO do buffet (user_id), não da
-- empresa: o número não se repete entre as operações do mesmo dono. As que já
-- existem ganham o número sem disparar os gatilhos da tabela.
set local lock_timeout = '5s';

create or replace function private.novo_codigo_operacao(p_dono uuid)
returns integer
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  v_codigo integer;
  v_tentativas integer := 0;
begin
  loop
    v_codigo := 10000 + floor(random() * 90000)::integer;
    exit when not exists (
      select 1 from calendario.operacoes o where o.user_id is not distinct from p_dono and o.codigo = v_codigo);
    v_tentativas := v_tentativas + 1;
    if v_tentativas > 500 then
      raise exception 'Não foi possível sortear um código livre' using errcode = 'check_violation';
    end if;
  end loop;
  return v_codigo;
end;
$fn$;

revoke execute on function private.novo_codigo_operacao(uuid) from public, anon, authenticated;

create or replace function private.codigo_aleatorio_operacao()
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
  perform pg_advisory_xact_lock(hashtextextended('codigo:operacoes:' || coalesce(new.user_id::text, ''), 0));
  new.codigo := private.novo_codigo_operacao(new.user_id);
  return new;
end;
$fn$;

revoke execute on function private.codigo_aleatorio_operacao() from public, anon, authenticated;

alter table calendario.operacoes add column if not exists codigo integer;

alter table calendario.operacoes disable trigger user;
do $numerar$
declare
  v_linha record;
begin
  for v_linha in select id, user_id from calendario.operacoes where codigo is null order by created_at, id loop
    update calendario.operacoes set codigo = private.novo_codigo_operacao(v_linha.user_id) where id = v_linha.id;
  end loop;
end
$numerar$;
alter table calendario.operacoes enable trigger user;

alter table calendario.operacoes alter column codigo set not null;
alter table calendario.operacoes drop constraint if exists operacoes_codigo_5_digitos;
alter table calendario.operacoes add constraint operacoes_codigo_5_digitos check (codigo between 10000 and 99999);
create unique index if not exists ux_operacoes_codigo on calendario.operacoes (user_id, codigo);

drop trigger if exists aa_codigo on calendario.operacoes;
create trigger aa_codigo before insert or update on calendario.operacoes
  for each row execute function private.codigo_aleatorio_operacao();

comment on column calendario.operacoes.codigo is 'Código da operação do buffet: 5 dígitos sorteados (10000 a 99999), a tela mostra #48213. Dado pelo banco, nunca muda.';

notify pgrst, 'reload schema';

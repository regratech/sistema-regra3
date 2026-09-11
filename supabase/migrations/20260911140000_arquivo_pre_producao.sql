-- REDE DE SEGURANÇA antes da limpeza de produção (11/09/2026).
--
-- Apagar usuário e dado de negócio é irreversível, e o grosso do dado de
-- usuário (events, actions, profiles, members, user_roles, operacoes...) NÃO
-- tem FK para auth.users: nada disso cai em cascata, tudo é apagado à mão. Um
-- engano de coluna (profiles.id no lugar de profiles.user_id, que existem os
-- dois) levaria junto o que deveria ficar. (Existem 13 FKs para auth.users em
-- tabelas menores — ver o comentário da migração seguinte.)
--
-- Então, antes: cópia COMPLETA de tudo que tem linha, dentro do próprio banco.
-- Sai barato (o banco inteiro tem ~15 mil linhas) e permite voltar atrás com um
-- INSERT ... SELECT. Depois de o sistema limpo ser validado, derrubar com
-- `drop schema arquivo_20260911 cascade`.
create schema if not exists arquivo_20260911;
comment on schema arquivo_20260911 is
  'Cópia de segurança de 11/09/2026, antes da limpeza para produção. Pode ser derrubada depois que o sistema limpo for validado.';

do $$
declare r record; n bigint; destino text;
begin
  for r in
    select table_schema as sch, table_name as tab
    from information_schema.tables
    where table_schema in ('calendario','public') and table_type='BASE TABLE'
    order by 1,2
  loop
    execute format('select count(*) from %I.%I', r.sch, r.tab) into n;
    if n > 0 then
      destino := r.sch || '__' || r.tab;
      execute format('create table if not exists arquivo_20260911.%I as select * from %I.%I',
                     destino, r.sch, r.tab);
    end if;
  end loop;
end $$;

-- auth.users não entra no laço (outro schema, gerido pelo Supabase). Guardamos
-- o essencial para reconstruir uma conta: quem era, quando entrou, e o id que o
-- resto do banco referencia.
create table if not exists arquivo_20260911.auth__users as
select id, email, created_at, last_sign_in_at, raw_user_meta_data, encrypted_password
from auth.users;

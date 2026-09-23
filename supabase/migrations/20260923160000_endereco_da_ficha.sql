-- Endereço do evento com CEP na frente (pedido do dono em 23/09/2026:
-- "onde tem endereço ou local, coloca CEP na frente e sistema para identificar
-- de forma automática").
--
-- A ficha do negócio tinha só `cidade` e `endereco` em texto. Agora o endereço
-- do evento é ESTRUTURADO, igual ao do cadastro de cliente: o CEP preenche
-- logradouro, bairro, cidade e UF sozinho, e o time digita só o número. Além
-- de ser mais rápido, é o que permite depois um relatório por cidade ou bairro
-- (texto solto não se agrupa).
--
-- `endereco` vira `logradouro` para falar a mesma língua de dim_cliente e
-- dim_fornecedor. A tabela nasceu hoje e está vazia, então o renomear não mexe
-- em dado de ninguém.
set local lock_timeout = '5s';

do $$
begin
  if exists (
        select 1 from information_schema.columns
         where table_schema = 'public' and table_name = 'lead_ficha' and column_name = 'endereco')
     and not exists (
        select 1 from information_schema.columns
         where table_schema = 'public' and table_name = 'lead_ficha' and column_name = 'logradouro')
  then
    alter table public.lead_ficha rename column endereco to logradouro;
  end if;
end;
$$;

alter table public.lead_ficha
  add column if not exists cep         text,
  add column if not exists numero      text,
  add column if not exists complemento text,
  add column if not exists bairro      text,
  add column if not exists uf          text;

comment on column public.lead_ficha.cep is
  'CEP do local do evento. É ele que preenche logradouro, bairro, cidade e UF na tela.';

-- Conferência (rodar à mão):
-- select column_name from information_schema.columns
--  where table_schema = 'public' and table_name = 'lead_ficha'
--    and column_name in ('cep','logradouro','numero','complemento','bairro','cidade','uf')
--  order by column_name;  -- as sete

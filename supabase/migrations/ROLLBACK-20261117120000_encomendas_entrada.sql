-- Desfaz 20261117120000_encomendas_entrada.sql: sai a função da entrada nas
-- Encomendas e a chave 'encomendas' da lista das funcionalidades que abrem tela.
--
-- Antes de rodar, tire o servidor das Encomendas do ar (ou a ponte com o
-- Regra+): sem a função, a entrada devolve resposta quebrada.
set local lock_timeout = '5s';

drop function if exists calendario.minha_entrada_nas_encomendas();

-- Quem tinha a funcionalidade no grupo deixa de ter: a chave não corresponde
-- mais a tela nenhuma.
update calendario.access_groups
   set features = array_remove(features, 'encomendas')
 where 'encomendas' = any (features);

-- A lista de telas volta a ser a de 20261013150000_produtos_e_precos.sql.
create or replace function calendario.funcionalidades_com_tela()
returns text[]
language sql
immutable
set search_path to 'calendario', 'public'
as $$
  select array['eventos', 'proximas_acoes', 'operacoes', 'operacoes_acoes', 'crm',
               'financeiro', 'solucoes', 'meus_dados', 'equipe', 'conversas',
               'produtos']::text[];
$$;

revoke all on function calendario.funcionalidades_com_tela() from public, anon, authenticated, service_role;

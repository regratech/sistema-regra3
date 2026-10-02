-- Desfaz 20260928180000_cliente_telefone_unico_e_exclusao.sql.
--
-- O telefone volta a ser opcional e único só pelo texto (a unique antiga
-- dim_cliente_empresa_id_telefone_key). O DELETE direto na tabela volta para
-- authenticated; anon continua sem ele. TRUNCATE não volta para ninguém: ele
-- passa por cima do RLS e apagaria os clientes de todos os buffets. O
-- telefone com DDI dobrado que a migração corrigiu fica corrigido.
--
-- ATENÇÃO: a tela nova chama crm_cliente_com_telefone, crm_cliente_exclusao e
-- crm_cliente_excluir. Rodar isto sem voltar a tela junto quebra o cadastro e
-- a exclusão do cliente.
set local lock_timeout = '5s';

grant delete on public.dim_cliente to authenticated;

drop function if exists public.crm_cliente_excluir(uuid);
drop function if exists public.crm_cliente_exclusao(uuid);
drop function if exists private.crm_cliente_bloqueios(uuid);
drop function if exists private.crm_pode_excluir_cliente(uuid);
drop function if exists public.crm_cliente_com_telefone(uuid, text, uuid);

-- O índice e o check dependem da chave: saem antes dela.
drop index if exists public.uq_dim_cliente_telefone;
alter table public.dim_cliente drop constraint if exists dim_cliente_telefone_obrigatorio;

-- A unique de antes. Não falha: com a chave única, texto repetido no mesmo
-- buffet não existe.
alter table public.dim_cliente drop constraint if exists dim_cliente_empresa_id_telefone_key;
alter table public.dim_cliente add constraint dim_cliente_empresa_id_telefone_key unique (empresa_id, telefone);

drop function if exists public.telefone_chave(text);

-- LIMPEZA PARA PRODUÇÃO — 11/09/2026.
--
-- Autorizada pelo dono do produto: apagar todos os logins menos quatro
-- (regra3aulas@gmail.com, marinabarbosa.ntnbx@teste.local, comum@regra3.local,
-- admin@regra3.local) E zerar o dado de demonstração que mora dentro deles —
-- porque era ali, e não nas contas-satélite, que estava quase todo o dado de
-- vitrine (a "Casa de Arte" sozinha tinha 60 clientes e 72 parcelas).
--
-- O QUE FICA, de propósito: os quatro logins, as empresas deles, os catálogos
-- do método (tipos de evento, categorias, modelos de ação, colunas, grupos de
-- acesso, modelos de e-mail, artigos de ajuda), os cargos (Comercial, Cozinha,
-- Financeiro, Marketing, Operações) e a base do Guru — 3.424 vendas e 1.979
-- compradores, que são o histórico comercial da escola e não dado de teste.
-- (Confirmado: as tabelas do Guru têm user_id nulo, nenhum delete por usuário
-- as alcançaria de qualquer forma.)
--
-- CÓPIA DE SEGURANÇA: schema arquivo_20260911, criado na migração anterior.
--
-- ORDEM: o grosso do dado de usuário (events, actions, profiles, members,
-- user_roles, operacoes...) não tem FK para auth.users — apagar o login não
-- limpa nada disso, tudo sai à mão. A ordem abaixo foi validada num ensaio que
-- rodou estes mesmos DELETEs e deu rollback: das folhas para a raiz,
-- respeitando os RESTRICT de dim_cliente e de empresa.
--
-- CORREÇÃO posterior: FKs para auth.users EXISTEM, só não aparecem em
-- information_schema (que esconde constraints de tabela que o papel não é dono,
-- e auth.users é do supabase_auth_admin). Em pg_constraint são 13:
--   ON DELETE CASCADE (5): cargos.owner_id, guru_base_manual.user_id,
--     guru_conta.user_id, guru_direitos.user_id, guru_envio_email.user_id
--   ON DELETE SET NULL (8): usuario.auth_user_id, whatsapp_vinculo.user_id,
--     email_modelos.atualizado_por, guru_compradores.user_id,
--     guru_eventos.user_id e .resolvido_por, guru_objeto.user_id,
--     guru_pendencias.resolvido_por
-- Nesta limpeza nenhuma delas causou perda: o que era de usuário a apagar já
-- tinha saído à mão antes do DELETE em auth.users, e as colunas SET NULL
-- estavam todas vazias (conferido contra arquivo_20260911).
--
-- ARMADILHA DE GATILHO: apagar de user_access_groups dispara
-- trg_registrar_acesso, que ESCREVE uma linha 'removido' no user_access_log.
-- Aqui isso gerou 20 linhas órfãs, limpas na migração 20260911143000.
do $$
declare
  manter uuid[]; sai uuid[]; emp_fica uuid[]; emp_sai uuid[];
begin
  select array_agg(id) into manter from auth.users
    where email in ('regra3aulas@gmail.com','marinabarbosa.ntnbx@teste.local',
                    'comum@regra3.local','admin@regra3.local');
  select array_agg(id) into sai from auth.users where not (id = any(manter));
  select array_agg(id) into emp_fica from public.empresa
    where nome in ('Admin Regra 3','Casa de Arte','Marina Barbosa','Teste Convite Regra 3');
  select array_agg(id) into emp_sai from public.empresa
    where nome not in ('Admin Regra 3','Casa de Arte','Marina Barbosa','Teste Convite Regra 3');

  -- Trava: se a lista de manter não vier com os quatro, alguma coisa mudou e é
  -- melhor não apagar nada.
  if coalesce(array_length(manter,1),0) <> 4 then
    raise exception 'Esperava 4 logins a manter, encontrei %. Abortado.', coalesce(array_length(manter,1),0);
  end if;

  -- ── FASE A: zerar o dado de demonstração das contas que ficam ──
  delete from public.orcamento_item      where empresa_id = any(emp_fica);
  delete from public.fato_orcamento      where empresa_id = any(emp_fica);
  delete from public.contrato_parcela    where empresa_id = any(emp_fica);
  delete from public.fato_contrato       where empresa_id = any(emp_fica);
  delete from public.fato_lead_etapa     where empresa_id = any(emp_fica);
  delete from public.crm_interacao       where empresa_id = any(emp_fica);
  delete from public.crm_documento       where empresa_id = any(emp_fica);
  delete from public.cliente_contato     where empresa_id = any(emp_fica);
  delete from public.fato_nps            where empresa_id = any(emp_fica);
  delete from public.fato_indicacao      where empresa_id = any(emp_fica);
  delete from public.fato_atendimento_ia where empresa_id = any(emp_fica);
  delete from public.fato_lead           where empresa_id = any(emp_fica);
  delete from public.fin_recebimento     where empresa_id = any(emp_fica);
  delete from public.fin_parcela         where empresa_id = any(emp_fica);
  delete from public.fin_receita         where empresa_id = any(emp_fica);
  delete from public.fin_item_custo      where empresa_id = any(emp_fica);
  delete from public.fin_custo_mes       where empresa_id = any(emp_fica);
  delete from public.fin_custo_fixo      where empresa_id = any(emp_fica);
  delete from public.fornecedor_insumo   where empresa_id = any(emp_fica);
  delete from public.dim_fornecedor      where empresa_id = any(emp_fica);
  delete from public.dim_cliente         where empresa_id = any(emp_fica);
  -- Operações e campanhas levam as ações junto (FK em cascata).
  delete from calendario.operacoes       where user_id = any(manter);
  delete from calendario.events          where user_id = any(manter);
  delete from calendario.actions         where user_id = any(manter);

  -- ── FASE B: apagar os 165 logins e tudo que é deles ──
  delete from calendario.actions            where user_id = any(sai);
  delete from calendario.events             where user_id = any(sai);
  delete from calendario.operacoes          where user_id = any(sai);
  delete from calendario.members            where owner_id = any(sai) or member_user_id = any(sai);
  delete from calendario.cargos             where owner_id = any(sai);
  delete from calendario.user_access_log    where user_id = any(sai);
  delete from calendario.user_access_groups where user_id = any(sai);
  delete from calendario.user_roles         where user_id = any(sai);
  delete from calendario.profiles           where user_id = any(sai);
  delete from public.usuario                where auth_user_id = any(sai) or empresa_id = any(emp_sai);
  delete from public.empresa                where id = any(emp_sai);
  delete from auth.users                    where id = any(sai);

  -- ── FASE C: as equipes de teste que sobraram nas contas mantidas ──
  -- Membros sem login (Patricia Nunes, Igor Teixeira, Aline Souza…) e os
  -- registros de CRM correspondentes. Os CARGOS ficam: são configuração do
  -- método, não gente de teste.
  delete from public.usuario     where empresa_id = any(emp_fica) and auth_user_id is null;
  delete from calendario.members where owner_id = any(emp_fica) or owner_id = any(manter);
end $$;

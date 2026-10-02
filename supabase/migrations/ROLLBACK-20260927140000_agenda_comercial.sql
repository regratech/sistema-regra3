-- Desfaz 20260927140000_agenda_comercial.sql. Apaga os compromissos e as
-- remarcações; as próximas ações antigas continuam intactas em crm_interacao.
-- Cuidado: o negócio que a agenda moveu (Qualificado para Degustação ou
-- visita) fica onde está, com a passagem registrada em fato_lead_etapa.
set local lock_timeout = '5s';

drop function if exists public.crm_eventos_operacao(date, date, uuid);
drop view if exists public.crm_proximo_compromisso;
drop function if exists public.crm_dar_baixa(uuid, text, text, text, jsonb);
drop table if exists public.crm_compromisso_remarcacao;
drop table if exists public.crm_compromisso;
drop function if exists public.crm_compromisso_move_negocio();
drop function if exists public.crm_compromisso_registra_remarcacao();
drop function if exists public.crm_compromisso_conflito();
drop function if exists public.crm_compromisso_prepara();
drop trigger if exists trg_crm_interacao_vira_compromisso on public.crm_interacao;
drop function if exists public.crm_interacao_vira_compromisso();
drop function if exists public.crm_responsavel_com_login(uuid, uuid);

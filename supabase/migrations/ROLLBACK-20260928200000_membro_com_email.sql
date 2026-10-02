-- Desfaz 20260928200000_membro_com_email.sql: o e-mail do membro volta a ser opcional.
set local lock_timeout = '5s';

drop index if exists calendario.uq_members_email_por_dono;
drop trigger if exists trg_membro_exige_email on calendario.members;
drop function if exists calendario.membro_exige_email();

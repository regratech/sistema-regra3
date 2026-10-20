-- Desfaz 20261016130000_proposta_do_cliente.sql. APAGA o visual de todas as
-- propostas, o banco de adicionais e o perfil do buffet nas propostas (os
-- orçamentos ficam). As fotos do bucket "propostas" precisam ser apagadas pelo
-- painel do Storage antes de tirar o bucket (o Supabase não apaga bucket cheio).
set local lock_timeout = '5s';

drop policy if exists propostas_leitura on storage.objects;
drop policy if exists propostas_insert on storage.objects;
drop policy if exists propostas_update on storage.objects;
drop policy if exists propostas_delete on storage.objects;
delete from storage.buckets where id = 'propostas' and not exists (select 1 from storage.objects where bucket_id = 'propostas');

drop table if exists public.prec_proposta;
drop table if exists public.prec_adicional;
drop table if exists public.prec_perfil_buffet;

notify pgrst, 'reload schema';

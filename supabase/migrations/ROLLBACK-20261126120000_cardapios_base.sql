-- Desfaz 20261126120000_cardapios_base.sql. APAGA DADO: todos os cardápios, as
-- configurações e o registro das fotos de todos os buffets e da Regra 3.
-- O bucket "cardapios" só sai se estiver vazio; senão ele fica (o Supabase não
-- apaga bucket cheio) e as fotos precisam ser apagadas antes pelo painel do
-- Storage, e então este arquivo roda de novo.
set local lock_timeout = '5s';

drop policy if exists cardapios_leitura on storage.objects;
drop policy if exists cardapios_insert on storage.objects;
drop policy if exists cardapios_update on storage.objects;
drop policy if exists cardapios_delete on storage.objects;

do $aviso$
begin
  if exists (select 1 from storage.objects where bucket_id = 'cardapios') then
    raise warning 'O bucket cardapios tem fotos: apague-as pelo painel do Storage e rode este ROLLBACK de novo para tirar o bucket.';
  end if;
end
$aviso$;
do $bucket$
begin
  delete from storage.buckets where id = 'cardapios' and not exists (select 1 from storage.objects where bucket_id = 'cardapios');
exception when others then
  raise warning 'Não deu para apagar o bucket cardapios (%): remova o bucket pelo painel do Storage.', sqlerrm;
end
$bucket$;

drop table if exists public.cardapio_foto;
drop table if exists public.cardapio_config;
drop table if exists public.cardapio_documento;

drop function if exists private.cardapio_foto_sem_orfao();
drop function if exists private.cardapio_foto_le(text);
drop function if exists private.cardapio_foto_grava(text);

notify pgrst, 'reload schema';

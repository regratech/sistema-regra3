-- Desfaz 20261127120000_cadastro_acervo.sql: saem as políticas das fotos no
-- Storage, o bucket acervo-fotos (só se estiver vazio), a tabela nova
-- (cad_acervo) e as funções dos gatilhos. Nenhuma outra tabela é tocada.
--
-- Aplicar o arquivo inteiro numa transação só (no SQL Editor, de uma vez).
--
-- Antes de rodar, volte o site para a versão sem o acervo de materiais. Com o
-- banco desfeito e o site novo no ar, a tela abre com erro no lugar da lista.
-- Se a carga do Meu Buffet (20261127121000_cadastro_acervo_meubuffet) já foi
-- aplicada, ela some junto: os materiais dela moram nesta tabela.
--
-- APAGA DADO: todo material do acervo (da biblioteca e dos buffets). Se já
-- houver cadastro de verdade, exporte antes:
-- select * from public.cad_acervo;
--
-- As fotos NÃO são apagadas por aqui: apague-as pelo painel do Storage antes
-- (o Supabase não apaga bucket cheio). Com fotos dentro, o bucket fica e o
-- aviso abaixo diz isso; depois de esvaziar, rode este arquivo de novo.
--
-- Neste projeto o Supabase também não deixa apagar bucket por SQL (testado em
-- 30/11/2026): o resto é desfeito, o bucket vazio fica e um aviso pede para
-- removê-lo pelo painel do Storage.
set local lock_timeout = '5s';

drop policy if exists acervo_fotos_leitura on storage.objects;
drop policy if exists acervo_fotos_insert on storage.objects;
drop policy if exists acervo_fotos_update on storage.objects;
drop policy if exists acervo_fotos_delete on storage.objects;

do $aviso$
begin
  if exists (select 1 from storage.objects where bucket_id = 'acervo-fotos') then
    raise notice 'O bucket acervo-fotos ainda tem fotos e não foi apagado. Apague as fotos pelo painel do Storage e rode este arquivo de novo.';
  end if;
end
$aviso$;
do $bucket$
begin
  delete from storage.buckets where id = 'acervo-fotos' and not exists (select 1 from storage.objects where bucket_id = 'acervo-fotos');
exception when others then
  raise warning 'Não deu para apagar o bucket acervo-fotos (%): remova o bucket pelo painel do Storage.', sqlerrm;
end
$bucket$;

-- Os gatilhos saem com a tabela.
drop table if exists public.cad_acervo;

drop function if exists private.cad_acervo_versao();
drop function if exists private.cad_acervo_dono_confere();

notify pgrst, 'reload schema';

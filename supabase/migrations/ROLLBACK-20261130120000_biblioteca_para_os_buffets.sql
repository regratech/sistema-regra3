-- Desfaz 20261130120000_biblioteca_para_os_buffets.sql: saem as 4 funções da
-- biblioteca (copiar, trazer a mudança, manter o meu, gravar a foto copiada) e
-- os 3 índices únicos por buffet e origem.
--
-- Aplicar o arquivo inteiro numa transação só (no SQL Editor, de uma vez): ou entra tudo ou nada.
--
-- Nenhum dado sai: o que os buffets já copiaram continua no cadastro deles
-- (com origem_id e origem_versao), só deixa de haver o jeito de copiar e de
-- trazer pela tela. Antes de rodar, volte o site para a versão sem a
-- biblioteca: com as funções fora e o site novo no ar, "Copiar" e "Trazer a
-- mudança" dão erro.
set local lock_timeout = '5s';

drop function if exists public.cad_copiar_da_biblioteca(uuid[], uuid[], uuid[]);
drop function if exists public.cad_trazer_mudanca(text, uuid, boolean);
drop function if exists public.cad_manter_o_meu(text, uuid[]);
drop function if exists public.cad_usar_foto_copiada(uuid, text);

drop index if exists public.uq_cad_item_buffet_origem;
drop index if exists public.uq_cad_ficha_buffet_origem;
drop index if exists public.uq_cad_acervo_buffet_origem;

notify pgrst, 'reload schema';

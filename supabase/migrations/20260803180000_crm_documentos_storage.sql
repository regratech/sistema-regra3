-- ════════════════════════════════════════════════════════════════════════════
-- CRM — Arquivo dos documentos de fornecedor
-- ════════════════════════════════════════════════════════════════════════════
-- Alvará sanitário, licença e contrato são papéis privados do buffet: bucket
-- FECHADO (ao contrário do de avatares, que é público) e leitura só por URL
-- assinada, com validade curta.
--
-- Caminho do arquivo: "<empresa_id>/<fornecedor_id>/<uuid>.<ext>". A primeira
-- pasta é o que o RLS usa para isolar um buffet do outro.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'crm-documentos', 'crm-documentos', false,
  10485760,  -- 10 MB
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic']
)
on conflict (id) do update
  set file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Lê quem é da empresa dona da pasta; o admin do Regra 3 lê todas (mesma regra
-- de leitura que ele já tem nas tabelas do CRM).
drop policy if exists crm_doc_leitura on storage.objects;
create policy crm_doc_leitura on storage.objects for select to authenticated
  using (
    bucket_id = 'crm-documentos'
    and (
      (storage.foldername(name))[1] = private.current_empresa_id()::text
      or private.e_admin()
    )
  );

-- Escreve só quem é da empresa E tem perfil de edição.
drop policy if exists crm_doc_insert on storage.objects;
create policy crm_doc_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'crm-documentos'
    and (storage.foldername(name))[1] = private.current_empresa_id()::text
    and private.pode_editar_crm()
  );

drop policy if exists crm_doc_update on storage.objects;
create policy crm_doc_update on storage.objects for update to authenticated
  using (
    bucket_id = 'crm-documentos'
    and (storage.foldername(name))[1] = private.current_empresa_id()::text
    and private.pode_editar_crm()
  );

drop policy if exists crm_doc_delete on storage.objects;
create policy crm_doc_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'crm-documentos'
    and (storage.foldername(name))[1] = private.current_empresa_id()::text
    and private.pode_editar_crm()
  );

-- `arquivo_url` guarda o CAMINHO dentro do bucket (não uma URL pública — o
-- bucket é fechado). Nome e tamanho ficam guardados para exibir sem precisar
-- consultar o storage a cada listagem.
comment on column public.fornecedor_documento.arquivo_url is
  'Caminho do arquivo dentro do bucket crm-documentos (bucket privado).';

alter table public.fornecedor_documento
  add column if not exists arquivo_nome    text,
  add column if not exists arquivo_tamanho integer;

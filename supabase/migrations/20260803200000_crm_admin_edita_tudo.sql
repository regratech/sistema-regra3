-- ════════════════════════════════════════════════════════════════════════════
-- CRM — Admin passa a EDITAR o CRM de qualquer buffet
-- ════════════════════════════════════════════════════════════════════════════
-- Antes o admin só lia entre buffets (crm_admin_leitura). Agora escreve
-- também: é o que permite dar suporte ao aluno mexendo no cadastro dele.
--
-- Fica como policy SEPARADA em vez de afrouxar a `crm_escrita`: as duas são
-- permissivas e se somam, e assim a regra do dono continua legível sozinha —
-- "quem é da empresa e tem perfil de edição" — sem virar um `or` gigante.

do $do$
declare t text;
begin
  foreach t in array array[
    'dim_cliente', 'dim_fornecedor', 'fato_lead', 'dim_tipo_evento',
    'cliente_contato', 'crm_interacao', 'fornecedor_documento', 'fornecedor_insumo'
  ] loop
    execute format('drop policy if exists crm_admin_escrita on public.%I', t);
    execute format(
      'create policy crm_admin_escrita on public.%I for all to authenticated
         using (private.e_admin()) with check (private.e_admin())', t);
  end loop;
end;
$do$;

-- Arquivos dos documentos: mesma liberação no storage, senão o admin edita a
-- ficha do fornecedor mas não consegue anexar nem trocar o alvará.
drop policy if exists crm_doc_insert on storage.objects;
create policy crm_doc_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'crm-documentos'
    and (
      ((storage.foldername(name))[1] = private.current_empresa_id()::text
       and private.pode_editar_crm())
      or private.e_admin()
    )
  );

drop policy if exists crm_doc_update on storage.objects;
create policy crm_doc_update on storage.objects for update to authenticated
  using (
    bucket_id = 'crm-documentos'
    and (
      ((storage.foldername(name))[1] = private.current_empresa_id()::text
       and private.pode_editar_crm())
      or private.e_admin()
    )
  );

drop policy if exists crm_doc_delete on storage.objects;
create policy crm_doc_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'crm-documentos'
    and (
      ((storage.foldername(name))[1] = private.current_empresa_id()::text
       and private.pode_editar_crm())
      or private.e_admin()
    )
  );

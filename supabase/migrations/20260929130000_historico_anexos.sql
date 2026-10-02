-- Documentos e anexos no histórico do negócio.
--
-- Pedido do dono (29/09/2026), olhando a aba Histórico: "opção de subir algum
-- documento ou algo assim". O histórico ganha o tipo 'documento' (contrato,
-- comprovante, foto ou outro, sempre com o arquivo) e a anotação, o contato e
-- a proposta passam a levar arquivos junto, se a equipe quiser.
--
-- O ARQUIVO mora no bucket privado crm-documentos, que já existe (até 10 MB;
-- PDF, JPG, PNG, WEBP ou HEIC), no caminho <empresa>/negocio/<negócio>/<uuid>.<ext>.
-- O evento guarda em dados.anexos a lista de 1 a 5 arquivos, cada um
-- {caminho, nome, tamanho, mime}. A tela sobe o arquivo primeiro e grava o
-- evento depois; o banco confere que o arquivo subiu mesmo, que é deste
-- negócio e que não está em outro registro: um arquivo, um registro.
--
-- O HISTÓRICO SÓ CRESCE E O ARQUIVO DELE TAMBÉM NÃO SOME: o arquivo que está
-- num evento não se troca nem se apaga pelo storage, nem pelo admin. O que
-- subiu e ficou sem registro (a gravação falhou no meio) continua podendo ser
-- apagado, e é assim que a tela limpa o que sobrou.
set local lock_timeout = '5s';

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. AS TRAVAS DA TABELA
-- ═══════════════════════════════════════════════════════════════════════════
-- Trocadas pelo nome, com o tipo novo. O texto obrigatório
-- (lead_evento_texto_obrigatorio) já vale só para nota e contato: no
-- documento o texto é opcional sem mexer nela.
alter table public.lead_evento drop constraint if exists lead_evento_tipo_check;
alter table public.lead_evento add constraint lead_evento_tipo_check
  check (tipo in ('etapa', 'campo', 'nota', 'contato', 'proposta', 'documento', 'compromisso', 'interacao'));

alter table public.lead_evento drop constraint if exists lead_evento_subtipo_check;
alter table public.lead_evento add constraint lead_evento_subtipo_check check (case tipo
    when 'etapa'       then subtipo is null
    when 'nota'        then subtipo is null
    when 'campo'       then coalesce(subtipo in ('valor_estimado', 'data_desejada', 'pax_estimado', 'responsavel_usuario_id',
                                                 'titulo', 'tipo_evento', 'local_evento', 'observacoes'), false)
    when 'contato'     then coalesce(subtipo in ('ligacao', 'whatsapp', 'email', 'reuniao', 'visita'), false)
    when 'proposta'    then coalesce(subtipo in ('whatsapp', 'email', 'presencial', 'outro'), false)
    when 'documento'   then coalesce(subtipo in ('contrato', 'comprovante', 'foto', 'outro'), false)
    when 'compromisso' then coalesce(subtipo in ('marcado', 'pedido', 'confirmado', 'remarcado', 'realizado',
                                                 'nao_compareceu', 'cancelado'), false)
    when 'interacao'   then subtipo is not null
    else false
  end);

-- Os anexos só existem nos quatro tipos da tela, numa lista de 1 a 5, e o
-- documento nunca fica sem eles. Quem confere cada arquivo é o gatilho da
-- tela; esta trava segura o formato mesmo no que grava como postgres.
alter table public.lead_evento drop constraint if exists lead_evento_anexos_check;
alter table public.lead_evento add constraint lead_evento_anexos_check check (case
    when not dados ? 'anexos'                                   then tipo <> 'documento'
    when tipo not in ('nota', 'contato', 'proposta', 'documento') then false
    when jsonb_typeof(dados -> 'anexos') <> 'array'             then false
    else jsonb_array_length(dados -> 'anexos') between 1 and 5
  end);

comment on table public.lead_evento is
  'Histórico do negócio (aba Histórico): cada acontecimento com data, hora, autor e cargo. Só cresce: a tela registra anotação, contato, proposta e documento; o resto vem dos gatilhos.';
comment on column public.lead_evento.dados is
  'O detalhe de cada tipo: etapa {de, para, motivo_perda}; campo {de, para}; nota e contato {anexos?}; proposta {valor, anexos?}; documento {anexos}; compromisso {compromisso_id, tipo, meio, inicio, fim, status, degustacao_id, classificacao, de_inicio}; interacao {interacao_id, apagada_em, apagada_por_nome}. anexos: de 1 a 5 {caminho, nome, tamanho, mime} no bucket crm-documentos.';

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. O ÍNDICE DOS ANEXOS
-- ═══════════════════════════════════════════════════════════════════════════
-- "Este caminho está em algum evento?" é perguntado a cada registro com
-- anexo e a cada trocar ou apagar no crm-documentos (seção 4): com o índice,
-- ninguém varre a tabela inteira.
create index if not exists idx_lead_evento_anexos on public.lead_evento
  using gin ((dados -> 'anexos') jsonb_path_ops);

-- A pergunta mora numa função que roda como o dono da tabela, sem o RLS de
-- quem pergunta. Com o RLS, o @> (que não é leakproof) só entra depois da
-- regra do buffet, que chama private.current_empresa_id() linha por linha, e o
-- índice fica de fora: na revisão de 29/09/2026, com 5.383 eventos, cada
-- pergunta do dono levou 4,8 s (o limite da tela é 8 s), e apagar qualquer
-- arquivo do bucket, até o do fornecedor, levou 5 s. Pela função, o índice
-- responde. E a resposta vale para o histórico inteiro, não só para o que
-- quem pergunta enxerga. Devolve só sim ou não.
create or replace function private.anexo_no_historico(p_caminho text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $fn$
  select exists (
    select 1 from public.lead_evento e
     where e.dados -> 'anexos' @> jsonb_build_array(jsonb_build_object('caminho', p_caminho))
  );
$fn$;

-- A tela precisa (o gatilho do registro roda como quem grava e as políticas
-- do storage rodam como quem mexe no arquivo).
revoke execute on function private.anexo_no_historico(text) from public, anon;
grant execute on function private.anexo_no_historico(text) to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. O REGISTRO PELA TELA
-- ═══════════════════════════════════════════════════════════════════════════
-- A mesma função de 20260929120000, com o documento e os anexos. Continua
-- rodando como quem grava (security invoker): o negócio e o arquivo no storage
-- são lidos com o RLS de quem grava, os outros eventos pela pergunta da seção
-- 2, e o banco segue carimbando autor, cargo, origem e transação.
create or replace function public.lead_evento_da_tela()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  _empresa  uuid;
  _valor    jsonb;
  _anexos   jsonb;
  _anexo    jsonb;
  _limpos   jsonb := '[]'::jsonb;
  _caminhos text[] := '{}';
  _pasta    text;
  _caminho  text;
  _nome     text;
  _tamanho  numeric;
  _mime     text;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if new.tipo is null or new.tipo not in ('nota', 'contato', 'proposta', 'documento') then
    raise exception 'Pela tela só se registra anotação, contato, proposta enviada ou documento'
      using errcode = 'check_violation';
  end if;

  new.subtipo := nullif(btrim(new.subtipo), '');
  if new.tipo = 'nota' and new.subtipo is not null then
    raise exception 'Anotação não tem canal' using errcode = 'check_violation';
  end if;
  if new.tipo = 'contato' and coalesce(new.subtipo not in ('ligacao', 'whatsapp', 'email', 'reuniao', 'visita'), true) then
    raise exception 'Escolha o canal do contato: ligação, WhatsApp, e-mail, reunião ou visita'
      using errcode = 'check_violation';
  end if;
  if new.tipo = 'proposta' and coalesce(new.subtipo not in ('whatsapp', 'email', 'presencial', 'outro'), true) then
    raise exception 'Escolha como a proposta foi enviada: WhatsApp, e-mail, em mãos ou outro'
      using errcode = 'check_violation';
  end if;
  if new.tipo = 'documento' and coalesce(new.subtipo not in ('contrato', 'comprovante', 'foto', 'outro'), true) then
    raise exception 'Escolha o tipo do documento: contrato, comprovante, foto ou outro'
      using errcode = 'check_violation';
  end if;

  -- O texto é obrigatório na anotação e no contato; no documento e na
  -- proposta, opcional.
  new.texto := nullif(btrim(new.texto), '');
  if new.tipo in ('nota', 'contato') and new.texto is null then
    raise exception 'Escreva o que aconteceu antes de registrar' using errcode = 'check_violation';
  end if;
  if char_length(new.texto) > 4000 then
    raise exception 'O texto passa de 4000 caracteres' using errcode = 'check_violation';
  end if;

  -- Os dados da tela são o valor da proposta e os anexos: qualquer outra
  -- chave sai. Os anexos são conferidos mais abaixo, com o negócio já lido.
  _anexos := case when jsonb_typeof(new.dados) = 'object' then new.dados -> 'anexos' end;
  if new.tipo = 'proposta' then
    _valor := case when jsonb_typeof(new.dados) = 'object' then new.dados -> 'valor' end;
    if _valor is null or jsonb_typeof(_valor) = 'null' then
      new.dados := jsonb_build_object('valor', null);
    elsif jsonb_typeof(_valor) <> 'number' then
      raise exception 'O valor da proposta é um número a partir de zero' using errcode = 'check_violation';
    elsif (_valor #>> '{}')::numeric < 0 then
      raise exception 'O valor da proposta é um número a partir de zero' using errcode = 'check_violation';
    else
      new.dados := jsonb_build_object('valor', _valor);
    end if;
  else
    new.dados := '{}'::jsonb;
  end if;

  select l.empresa_id into _empresa from public.fato_lead l where l.id = new.lead_id;
  if _empresa is null then
    raise exception 'Negócio não encontrado' using errcode = 'no_data_found';
  end if;
  new.empresa_id := _empresa;

  -- Os anexos. Lista vazia é o mesmo que nenhum anexo (na nota, no contato
  -- e na proposta a chave some); o documento sem arquivo não entra. Cada
  -- arquivo sai só com as quatro chaves, o nome aparado e o tamanho inteiro.
  if _anexos is null or jsonb_typeof(_anexos) = 'null' or _anexos = '[]'::jsonb then
    if new.tipo = 'documento' then
      raise exception 'Anexe o arquivo do documento' using errcode = 'check_violation';
    end if;
  else
    if jsonb_typeof(_anexos) <> 'array' then
      raise exception 'Os anexos vão numa lista de arquivos' using errcode = 'check_violation';
    end if;
    if jsonb_array_length(_anexos) > 5 then
      raise exception 'Cada registro leva até 5 arquivos' using errcode = 'check_violation';
    end if;

    -- A pasta deste negócio no buffet deste negócio.
    _pasta := _empresa::text || '/negocio/' || new.lead_id::text || '/';

    for _anexo in select x from jsonb_array_elements(_anexos) as t (x) loop
      if jsonb_typeof(_anexo) <> 'object' or jsonb_typeof(_anexo -> 'caminho') is distinct from 'string' then
        raise exception 'Cada anexo leva o caminho, o nome, o tamanho e o tipo do arquivo'
          using errcode = 'check_violation';
      end if;

      _caminho := _anexo ->> 'caminho';
      if split_part(_caminho, '/', 1) <> _empresa::text then
        raise exception 'O arquivo é de outro buffet' using errcode = 'check_violation';
      end if;
      if left(_caminho, char_length(_pasta)) <> _pasta then
        raise exception 'O arquivo não é deste negócio' using errcode = 'check_violation';
      end if;
      if substr(_caminho, char_length(_pasta) + 1)
         !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]{1,5}$' then
        raise exception 'O arquivo precisa ser guardado como <uuid>.<extensão> na pasta do negócio'
          using errcode = 'check_violation';
      end if;
      if _caminho = any (_caminhos) then
        raise exception 'O mesmo arquivo entrou duas vezes no registro' using errcode = 'check_violation';
      end if;
      _caminhos := _caminhos || _caminho;

      _nome := case when jsonb_typeof(_anexo -> 'nome') = 'string' then btrim(_anexo ->> 'nome') end;
      if coalesce(char_length(_nome), 0) not between 1 and 200 then
        raise exception 'O nome do arquivo vai de 1 a 200 caracteres' using errcode = 'check_violation';
      end if;

      _tamanho := case when jsonb_typeof(_anexo -> 'tamanho') = 'number' then (_anexo ->> 'tamanho')::numeric end;
      if _tamanho is null or _tamanho <> trunc(_tamanho) or _tamanho < 1 then
        raise exception 'O tamanho do arquivo é um número inteiro de bytes' using errcode = 'check_violation';
      end if;
      if _tamanho > 10485760 then
        raise exception 'Cada arquivo pode ter até 10 MB' using errcode = 'check_violation';
      end if;

      _mime := case when jsonb_typeof(_anexo -> 'mime') = 'string' then _anexo ->> 'mime' end;
      if _mime is null or _mime not in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic') then
        raise exception 'Só PDF ou foto (JPG, PNG, WEBP ou HEIC)' using errcode = 'check_violation';
      end if;

      -- A tela sobe antes e grava depois: o arquivo precisa estar lá.
      if not exists (select 1 from storage.objects o
                      where o.bucket_id = 'crm-documentos' and o.name = _caminho) then
        raise exception 'O arquivo "%" não chegou ao armazenamento: anexe de novo', _nome
          using errcode = 'check_violation';
      end if;

      -- Um arquivo, um registro. A trava por caminho faz dois registros ao
      -- mesmo tempo com o mesmo arquivo esperarem um pelo outro: o segundo
      -- já enxerga o primeiro e é recusado.
      perform pg_advisory_xact_lock(hashtextextended('lead_evento.anexo:' || _caminho, 0));
      if private.anexo_no_historico(_caminho) then
        raise exception 'O arquivo "%" já está em outro registro do histórico', _nome
          using errcode = 'check_violation';
      end if;

      _limpos := _limpos || jsonb_build_array(jsonb_build_object(
        'caminho', _caminho, 'nome', _nome, 'tamanho', _tamanho::integer, 'mime', _mime));
    end loop;

    new.dados := new.dados || jsonb_build_object('anexos', _limpos);
  end if;

  new.origem := 'equipe';
  select a.usuario_id, a.nome, a.cargo
    into new.autor_usuario_id, new.autor_nome, new.autor_cargo
    from private.autor_agora(_empresa) a;
  new.transacao := txid_current();
  new.fonte := null;
  new.fonte_id := null;
  new.criado_em := now();

  -- "Outra data e hora" vale para o que aconteceu há pouco (o contato de
  -- ontem registrado hoje), não para reescrever o mês passado nem o futuro.
  new.ocorrida_em := coalesce(new.ocorrida_em, now());
  if new.ocorrida_em < now() - interval '90 days' or new.ocorrida_em > now() + interval '5 minutes' then
    raise exception 'O registro vale para até 90 dias atrás e não pode ficar no futuro'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$fn$;

-- O create or replace mantém os grants, mas fica escrito como na primeira vez.
revoke execute on function public.lead_evento_da_tela() from public, anon, authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. O ARQUIVO DO HISTÓRICO NÃO SOME
-- ═══════════════════════════════════════════════════════════════════════════
-- Trocar e apagar no crm-documentos seguem a regra de hoje (quem é do buffet
-- dono da pasta e edita o CRM, ou o admin) e ganham uma condição: o arquivo
-- não pode estar em nenhum evento (a pergunta da seção 2, que usa o índice).
-- Só o que está em <empresa>/negocio/ entra num evento (o gatilho da tela
-- confere o caminho), então o documento do fornecedor e o da ficha do
-- cliente continuam como sempre. A leitura (crm_doc_leitura) e o envio
-- (crm_doc_insert) não mudam; subir por cima (upsert) de um arquivo do
-- histórico passa pela regra de trocar e é recusado.
drop policy if exists crm_doc_update on storage.objects;
create policy crm_doc_update on storage.objects for update to authenticated
  using (
    bucket_id = 'crm-documentos'
    and (
      ((storage.foldername(name))[1] = private.current_empresa_id()::text
       and private.pode_editar_crm())
      or private.e_admin()
    )
    and not private.anexo_no_historico(name)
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
    and not private.anexo_no_historico(name)
  );

notify pgrst, 'reload schema';

-- Conferência (rodar à mão):
-- select conname, pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.lead_evento'::regclass and contype = 'c';
-- select policyname, cmd, qual from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'crm_doc_%';
-- select tipo, subtipo, dados -> 'anexos' from public.lead_evento where dados ? 'anexos' order by criado_em desc;
--
-- Para desfazer (só enquanto não houver documento nem anexo no histórico):
-- recriar crm_doc_update e crm_doc_delete como em 20260803200000_crm_admin_edita_tudo.sql;
-- rodar de novo o create or replace de public.lead_evento_da_tela() de
-- 20260929120000_historico_do_negocio.sql; só então
-- drop function private.anexo_no_historico(text);
-- drop index public.idx_lead_evento_anexos; drop constraint lead_evento_anexos_check;
-- e recriar lead_evento_tipo_check e lead_evento_subtipo_check sem 'documento'.
-- Os arquivos que já subiram ficam no bucket, na pasta <empresa>/negocio/.

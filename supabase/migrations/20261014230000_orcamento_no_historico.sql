-- O orçamento ligado a um negócio ou a um cliente e registrado no histórico
-- (14/10/2026). Pedido da dona:
--   * toda simulação fica ligada a um cliente ou a um negócio;
--   * ela é uma simulação ou uma proposta, e as duas entram no histórico do
--     negócio (ou do cliente) com o resultado anexado;
--   * só entra quando a pessoa aperta Salvar: mexer nos números não enche o
--     histórico.
--
-- O que muda:
--   1. prec_orcamento ganha tipo (simulacao ou proposta) e cliente_id, e o
--      orçamento do buffet não grava sem negócio nem cliente. O do admin da
--      Regra 3 (empresa nula) continua livre: ele não tem clientes.
--   2. lead_evento ganha o tipo 'orcamento' (subtipo simulacao ou proposta),
--      com dados {orcamento_id, versao, valor, por_convidado, convidados,
--      anexos}. A função que confere o que a tela grava passa a aceitá-lo; o
--      resto dela é o mesmo de 20260929130000 (lido do banco em 14/10/2026).
--   3. O cliente sem negócio usa o que já existe: a interação (crm_interacao,
--      tipo proposta) e o documento do cliente (crm_documento, tipo proposta)
--      com o PDF. Nada muda no banco para isso.
set local lock_timeout = '5s';

do $pre$
begin
  if to_regclass('public.prec_orcamento') is null then
    raise exception 'Aplique antes: 20261014220000_precificacao';
  end if;
  if to_regprocedure('public.lead_evento_da_tela()') is null or to_regprocedure('private.autor_agora(uuid)') is null then
    raise exception 'Aplique antes: 20260929120000_historico_do_negocio e 20260929130000_historico_anexos';
  end if;
end
$pre$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. O ORÇAMENTO: TIPO E CLIENTE
-- ═══════════════════════════════════════════════════════════════════════════
alter table public.prec_orcamento add column if not exists tipo text not null default 'simulacao';
alter table public.prec_orcamento add column if not exists cliente_id uuid references public.dim_cliente(id) on delete set null;

alter table public.prec_orcamento drop constraint if exists prec_orcamento_tipo;
alter table public.prec_orcamento add constraint prec_orcamento_tipo check (tipo in ('simulacao', 'proposta'));

-- O orçamento do buffet é sempre de alguém. Apagar o negócio e o cliente
-- (on delete set null) deixaria o orçamento solto: o "not valid" não confere
-- o que já existe, só o que grava daqui para a frente.
alter table public.prec_orcamento drop constraint if exists prec_orcamento_vinculo;
alter table public.prec_orcamento add constraint prec_orcamento_vinculo
  check (empresa_id is null or lead_id is not null or cliente_id is not null) not valid;

create index if not exists idx_prec_orcamento_cliente on public.prec_orcamento (cliente_id) where cliente_id is not null;

-- O negócio e o cliente ligados têm de ser do mesmo buffet.
drop policy if exists prec_escrita on public.prec_orcamento;
create policy prec_escrita on public.prec_orcamento for all to authenticated
  using (empresa_id = private.empresa_produtos() and private.pode_editar_crm())
  with check (
    empresa_id = private.empresa_produtos() and private.pode_editar_crm()
    and (lead_id is null or exists (
      select 1 from public.fato_lead l where l.id = lead_id and l.empresa_id = prec_orcamento.empresa_id))
    and (cliente_id is null or exists (
      select 1 from public.dim_cliente c where c.id = cliente_id and c.empresa_id = prec_orcamento.empresa_id))
  );

-- A gravação passa a levar tipo e cliente.
create or replace function public.prec_salvar_orcamento(p_orcamento jsonb, p_itens jsonb, p_equipe jsonb)
returns uuid
language plpgsql
security invoker
set search_path to 'public'
as $fn$
declare
  v_id uuid := nullif(p_orcamento ->> 'id', '')::uuid;
  v_campos jsonb := p_orcamento - 'id' - 'criado_por' - 'criado_em' - 'atualizado_em';
begin
  if jsonb_typeof(coalesce(p_itens, '[]'::jsonb)) <> 'array' or jsonb_typeof(coalesce(p_equipe, '[]'::jsonb)) <> 'array' then
    raise exception 'Pratos e equipe precisam vir em lista' using errcode = 'invalid_parameter_value';
  end if;

  if v_id is null then
    insert into public.prec_orcamento
    select (jsonb_populate_record(null::public.prec_orcamento,
             v_campos || jsonb_build_object('id', gen_random_uuid(), 'criado_por', auth.uid(),
                                            'criado_em', now(), 'atualizado_em', now()))).*
    returning id into v_id;
  else
    update public.prec_orcamento o
       set (empresa_id, lead_id, cliente_id, tipo, nome, versao, convidados, data_evento, verba_bebida, verba_gelo,
            verba_descartaveis, alimentacao_equipe, cmv_alvo_pct, equipe_alvo_pct, loucas_pct, extra_pct,
            degustacao, margem_pct, comissao_pct, outros_pct, imposto_pct, despesas_fixas_pct,
            investimento_pct, custo_total, preco_total, observacoes)
         = (select r.empresa_id, r.lead_id, r.cliente_id, r.tipo, r.nome, r.versao, r.convidados, r.data_evento,
                   r.verba_bebida, r.verba_gelo, r.verba_descartaveis, r.alimentacao_equipe, r.cmv_alvo_pct,
                   r.equipe_alvo_pct, r.loucas_pct, r.extra_pct, r.degustacao, r.margem_pct, r.comissao_pct,
                   r.outros_pct, r.imposto_pct, r.despesas_fixas_pct, r.investimento_pct, r.custo_total,
                   r.preco_total, r.observacoes
              from jsonb_populate_record(o, v_campos) r)
     where o.id = v_id;
    if not found then
      raise exception 'Orçamento não encontrado' using errcode = 'no_data_found';
    end if;
  end if;

  delete from public.prec_orcamento_item where orcamento_id = v_id;
  insert into public.prec_orcamento_item (orcamento_id, receita_id, nome, categoria, medida, porcao, fator_correcao, custo_unidade, ordem)
  select v_id, nullif(i ->> 'receita_id', '')::uuid, i ->> 'nome', i ->> 'categoria', i ->> 'medida',
         (i ->> 'porcao')::numeric, coalesce((i ->> 'fator_correcao')::numeric, 1),
         (i ->> 'custo_unidade')::numeric, (ord - 1)::integer
    from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) with ordinality as t(i, ord);

  delete from public.prec_orcamento_equipe where orcamento_id = v_id;
  insert into public.prec_orcamento_equipe (orcamento_id, funcao, proporcao, quantidade, diarias, valor_diaria, ordem)
  select v_id, e ->> 'funcao', (e ->> 'proporcao')::numeric, (e ->> 'quantidade')::integer,
         coalesce((e ->> 'diarias')::numeric, 1), coalesce((e ->> 'valor_diaria')::numeric, 0), (ord - 1)::integer
    from jsonb_array_elements(coalesce(p_equipe, '[]'::jsonb)) with ordinality as t(e, ord);

  return v_id;
end;
$fn$;

revoke execute on function public.prec_salvar_orcamento(jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.prec_salvar_orcamento(jsonb, jsonb, jsonb) to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. O HISTÓRICO DO NEGÓCIO: O TIPO 'orcamento'
-- ═══════════════════════════════════════════════════════════════════════════
alter table public.lead_evento drop constraint if exists lead_evento_tipo_check;
alter table public.lead_evento add constraint lead_evento_tipo_check
  check (tipo in ('etapa', 'campo', 'nota', 'contato', 'proposta', 'documento', 'orcamento', 'compromisso', 'interacao'));

alter table public.lead_evento drop constraint if exists lead_evento_subtipo_check;
alter table public.lead_evento add constraint lead_evento_subtipo_check check (case tipo
    when 'etapa'       then subtipo is null
    when 'nota'        then subtipo is null
    when 'campo'       then coalesce(subtipo in ('valor_estimado', 'data_desejada', 'pax_estimado', 'responsavel_usuario_id',
                                                 'titulo', 'tipo_evento', 'local_evento', 'observacoes'), false)
    when 'contato'     then coalesce(subtipo in ('ligacao', 'whatsapp', 'email', 'reuniao', 'visita'), false)
    when 'proposta'    then coalesce(subtipo in ('whatsapp', 'email', 'presencial', 'outro'), false)
    when 'documento'   then coalesce(subtipo in ('contrato', 'comprovante', 'foto', 'outro'), false)
    when 'orcamento'   then coalesce(subtipo in ('simulacao', 'proposta'), false)
    when 'compromisso' then coalesce(subtipo in ('marcado', 'pedido', 'confirmado', 'remarcado', 'realizado',
                                                 'nao_compareceu', 'cancelado'), false)
    when 'interacao'   then subtipo is not null
    else false
  end);

alter table public.lead_evento drop constraint if exists lead_evento_anexos_check;
alter table public.lead_evento add constraint lead_evento_anexos_check check (case
    when not dados ? 'anexos'                                                then tipo <> 'documento'
    when tipo not in ('nota', 'contato', 'proposta', 'documento', 'orcamento') then false
    when jsonb_typeof(dados -> 'anexos') <> 'array'                          then false
    else jsonb_array_length(dados -> 'anexos') between 1 and 5
  end);

comment on column public.lead_evento.dados is
  'O detalhe de cada tipo: etapa {de, para, motivo_perda}; campo {de, para}; nota e contato {anexos?}; proposta {valor, anexos?}; documento {anexos}; orcamento {orcamento_id, versao, valor, por_convidado, convidados, anexos?}; compromisso {compromisso_id, tipo, meio, inicio, fim, status, degustacao_id, classificacao, de_inicio}; interacao {interacao_id, apagada_em, apagada_por_nome}. anexos: de 1 a 5 {caminho, nome, tamanho, mime} no bucket crm-documentos.';

-- A mesma função de 20260929130000 (como está no banco em 14/10/2026), com o
-- orçamento. Os dados do orçamento são conferidos um a um: o orçamento tem de
-- existir, ser deste negócio e ser visto por quem grava (RLS de prec_*).
create or replace function public.lead_evento_da_tela()
returns trigger
language plpgsql
set search_path to ''
as $function$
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
  _orc      record;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if new.tipo is null or new.tipo not in ('nota', 'contato', 'proposta', 'documento', 'orcamento') then
    raise exception 'Pela tela só se registra anotação, contato, proposta enviada, documento ou orçamento'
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
  if new.tipo = 'orcamento' and coalesce(new.subtipo not in ('simulacao', 'proposta'), true) then
    raise exception 'O orçamento é uma simulação ou uma proposta' using errcode = 'check_violation';
  end if;

  -- O texto é obrigatório na anotação e no contato; no documento, na
  -- proposta e no orçamento, opcional.
  new.texto := nullif(btrim(new.texto), '');
  if new.tipo in ('nota', 'contato') and new.texto is null then
    raise exception 'Escreva o que aconteceu antes de registrar' using errcode = 'check_violation';
  end if;
  if char_length(new.texto) > 4000 then
    raise exception 'O texto passa de 4000 caracteres' using errcode = 'check_violation';
  end if;

  -- Os dados da tela: o valor da proposta, os números do orçamento e os
  -- anexos. Qualquer outra chave sai.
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
  elsif new.tipo = 'orcamento' then
    -- Os números vêm do orçamento gravado, não da tela: o histórico guarda
    -- o que estava no banco na hora do Salvar.
    select o.id, o.versao, o.preco_total, o.convidados, o.lead_id
      into _orc
      from public.prec_orcamento o
     where jsonb_typeof(new.dados) = 'object'
       and o.id = nullif(new.dados ->> 'orcamento_id', '')::uuid;
    if _orc.id is null then
      raise exception 'Orçamento não encontrado' using errcode = 'no_data_found';
    end if;
    if _orc.lead_id is distinct from new.lead_id then
      raise exception 'O orçamento não é deste negócio' using errcode = 'check_violation';
    end if;
    new.dados := jsonb_build_object(
      'orcamento_id', _orc.id,
      'versao', _orc.versao,
      'valor', _orc.preco_total,
      'convidados', _orc.convidados,
      'por_convidado', case when _orc.convidados > 0 and _orc.preco_total is not null
                            then round(_orc.preco_total / _orc.convidados, 2) end);
  else
    new.dados := '{}'::jsonb;
  end if;

  select l.empresa_id into _empresa from public.fato_lead l where l.id = new.lead_id;
  if _empresa is null then
    raise exception 'Negócio não encontrado' using errcode = 'no_data_found';
  end if;
  new.empresa_id := _empresa;

  -- Os anexos. Lista vazia é o mesmo que nenhum anexo; o documento sem
  -- arquivo não entra. Cada arquivo sai só com as quatro chaves, o nome
  -- aparado e o tamanho inteiro.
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

      if not exists (select 1 from storage.objects o
                      where o.bucket_id = 'crm-documentos' and o.name = _caminho) then
        raise exception 'O arquivo "%" não chegou ao armazenamento: anexe de novo', _nome
          using errcode = 'check_violation';
      end if;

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

  new.ocorrida_em := coalesce(new.ocorrida_em, now());
  if new.ocorrida_em < now() - interval '90 days' or new.ocorrida_em > now() + interval '5 minutes' then
    raise exception 'O registro vale para até 90 dias atrás e não pode ficar no futuro'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$function$;

notify pgrst, 'reload schema';

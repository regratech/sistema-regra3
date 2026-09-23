// Acesso ao banco do módulo CRM (schema `public`, modelo fato/dimensão).
// O RLS já isola por empresa, então nenhuma consulta precisa filtrar empresa_id
// — só a escrita precisa informá-lo.
import { db, supabase } from '@/integrations/supabase/client';
import { v4 } from './uuid';
import type {
  Cliente, ClienteContato, Fornecedor,
  Interacao, Lead, TipoEvento, TipoFornecedor, EtapaFunil, UsuarioCrm, Buffet,
  DocumentoCrm, DonoDocumento, EtapaDoLead, LeadFicha, FichaDaColeta, PessoaEquipe,
} from './crm';

/** Cria (na primeira vez) e devolve a empresa do usuário logado. */
export async function getMinhaEmpresa(): Promise<string | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).rpc('minha_empresa');
  if (error) throw error;
  return (data as string | null) ?? null;
}

// ── Clientes ──────────────────────────────────────────────────────────────

/**
 * Buffets visíveis: o admin recebe todos (para o seletor do CRM), o usuário
 * comum recebe só o próprio.
 */
export async function listarBuffets(): Promise<Buffet[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).rpc('crm_buffets');
  if (error) throw error;
  return (data ?? []) as Buffet[];
}

// `empresaFiltro` null = sem filtro. Para o usuário comum dá no mesmo (o RLS já
// isola); para o admin é o que troca de buffet ou mostra todos de uma vez.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const porEmpresa = (q: any, empresaFiltro?: string | null) =>
  empresaFiltro ? q.eq('empresa_id', empresaFiltro) : q;

export async function listarClientes(empresaFiltro?: string | null): Promise<Cliente[]> {
  const { data, error } = await porEmpresa(
    db().from('dim_cliente').select('*'), empresaFiltro
  ).order('nome');
  if (error) throw error;
  return (data ?? []) as Cliente[];
}

export async function getCliente(id: string): Promise<Cliente | null> {
  const { data, error } = await db().from('dim_cliente').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return (data as Cliente) ?? null;
}

export async function salvarCliente(
  payload: Partial<Cliente> & { empresa_id: string }
): Promise<Cliente> {
  const q = db().from('dim_cliente');
  const { data, error } = payload.id
    ? await q.update(payload).eq('id', payload.id).select().single()
    : await q.insert(payload).select().single();
  if (error) throw error;
  return data as Cliente;
}

export async function excluirCliente(id: string): Promise<void> {
  const { error } = await db().from('dim_cliente').delete().eq('id', id);
  if (error) throw error;
}

/** Grava de uma vez as linhas conferidas de uma importação. */
export async function importarClientes(
  empresaId: string,
  linhas: Record<string, unknown>[]
): Promise<void> {
  if (linhas.length === 0) return;
  const { error } = await db()
    .from('dim_cliente')
    .insert(linhas.map((l) => ({ ...l, empresa_id: empresaId })));
  if (error) throw error;
}

export async function importarFornecedores(
  empresaId: string,
  linhas: Record<string, unknown>[]
): Promise<void> {
  if (linhas.length === 0) return;
  const { error } = await db()
    .from('dim_fornecedor')
    .insert(linhas.map((l) => ({ ...l, empresa_id: empresaId })));
  if (error) throw error;
}

/** Avisa (sem bloquear) quando já existe alguém com o mesmo telefone ou documento. */
export async function buscarDuplicado(
  empresaId: string,
  telefone: string | null,
  documento: string | null,
  ignorarId?: string
): Promise<Cliente | null> {
  const alvos: string[] = [];
  // Telefone casa pelo FINAL do número, não pela string inteira: o cadastro
  // antigo está gravado como número nacional ("11987650001") e o novo em E.164
  // ("+5511987650001"). Comparar tudo faria o mesmo telefone parecer dois.
  const fim = (telefone ?? '').replace(/\D/g, '').slice(-8);
  if (fim.length === 8) alvos.push(`telefone.like.%${fim}`);
  if (documento) alvos.push(`documento.eq.${documento}`);
  if (!alvos.length) return null;

  let q = db().from('dim_cliente').select('*').or(alvos.join(',')).limit(1);
  if (ignorarId) q = q.neq('id', ignorarId);
  const { data, error } = await q;
  if (error) throw error;
  return ((data ?? [])[0] as Cliente) ?? null;
}

// ── Contatos do cliente ───────────────────────────────────────────────────

export async function listarContatos(clienteId: string): Promise<ClienteContato[]> {
  const { data, error } = await db()
    .from('cliente_contato')
    .select('*')
    .eq('cliente_id', clienteId)
    .order('principal', { ascending: false })
    .order('nome');
  if (error) throw error;
  return (data ?? []) as ClienteContato[];
}

export async function salvarContato(
  payload: Partial<ClienteContato> & { empresa_id: string; cliente_id: string; nome: string }
): Promise<void> {
  const q = db().from('cliente_contato');
  const { error } = payload.id
    ? await q.update(payload).eq('id', payload.id)
    : await q.insert(payload);
  if (error) throw error;
}

export async function excluirContato(id: string): Promise<void> {
  const { error } = await db().from('cliente_contato').delete().eq('id', id);
  if (error) throw error;
}

// ── Linha do tempo ────────────────────────────────────────────────────────

export async function listarInteracoes(alvo: {
  clienteId?: string; fornecedorId?: string; leadId?: string;
}): Promise<Interacao[]> {
  let q = db().from('crm_interacao').select('*').order('ocorrida_em', { ascending: false });
  if (alvo.clienteId) q = q.eq('cliente_id', alvo.clienteId);
  if (alvo.fornecedorId) q = q.eq('fornecedor_id', alvo.fornecedorId);
  if (alvo.leadId) q = q.eq('lead_id', alvo.leadId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as Interacao[];
}

export async function criarInteracao(
  payload: Partial<Interacao> & { empresa_id: string; descricao: string }
): Promise<void> {
  const { error } = await db().from('crm_interacao').insert(payload);
  if (error) throw error;
}

export async function excluirInteracao(id: string): Promise<void> {
  const { error } = await db().from('crm_interacao').delete().eq('id', id);
  if (error) throw error;
}

// ── Fornecedores e parceiros ──────────────────────────────────────────────

export async function listarFornecedores(
  tipos?: TipoFornecedor[],
  empresaFiltro?: string | null
): Promise<Fornecedor[]> {
  let q = porEmpresa(db().from('dim_fornecedor').select('*'), empresaFiltro).order('nome');
  if (tipos?.length) q = q.in('tipo', tipos);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as Fornecedor[];
}

export async function salvarFornecedor(
  payload: Partial<Fornecedor> & { empresa_id: string }
): Promise<Fornecedor> {
  const q = db().from('dim_fornecedor');
  const { data, error } = payload.id
    ? await q.update(payload).eq('id', payload.id).select().single()
    : await q.insert(payload).select().single();
  if (error) throw error;
  return data as Fornecedor;
}

export async function excluirFornecedor(id: string): Promise<void> {
  const { error } = await db().from('dim_fornecedor').delete().eq('id', id);
  if (error) throw error;
}

/** Converte o dono em filtro/coluna: cliente e fornecedor usam a mesma tabela. */
const colunaDoDono = (dono: DonoDocumento) =>
  'clienteId' in dono
    ? { coluna: 'cliente_id', id: dono.clienteId }
    : { coluna: 'fornecedor_id', id: dono.fornecedorId };

export async function listarDocumentos(dono: DonoDocumento): Promise<DocumentoCrm[]> {
  const { coluna, id } = colunaDoDono(dono);
  const { data, error } = await db()
    .from('crm_documento')
    .select('*')
    .eq(coluna, id)
    .order('validade', { ascending: true, nullsFirst: false });
  if (error) throw error;
  return (data ?? []) as DocumentoCrm[];
}

export async function salvarDocumento(
  payload: Partial<DocumentoCrm> & { empresa_id: string }
): Promise<void> {
  const q = db().from('crm_documento');
  const { error } = payload.id
    ? await q.update(payload).eq('id', payload.id)
    : await q.insert(payload);
  if (error) throw error;
}

/** Apaga o registro e, se houver, o arquivo no storage. */
export async function excluirDocumento(doc: Pick<DocumentoCrm, 'id' | 'arquivo_url'>): Promise<void> {
  const { error } = await db().from('crm_documento').delete().eq('id', doc.id);
  if (error) throw error;
  if (doc.arquivo_url) {
    // Falha aqui não desfaz a exclusão do registro: o arquivo órfão é um
    // problema bem menor do que deixar o documento na lista.
    await supabase.storage.from(BUCKET_DOCS).remove([doc.arquivo_url]);
  }
}

// ── Arquivo do documento (bucket privado) ─────────────────────────────────

const BUCKET_DOCS = 'crm-documentos';

/** Sobe o arquivo e devolve o que gravar na linha do documento. */
export async function enviarArquivoDocumento(
  empresaId: string,
  dono: DonoDocumento,
  file: File
): Promise<{ arquivo_url: string; arquivo_nome: string; arquivo_tamanho: number }> {
  const ext = file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : 'bin';
  // A primeira pasta é a empresa: é dela que o RLS do storage se serve.
  const caminho = `${empresaId}/${colunaDoDono(dono).id}/${v4()}.${ext}`;

  const { error } = await supabase.storage
    .from(BUCKET_DOCS)
    .upload(caminho, file, { contentType: file.type, upsert: false });
  if (error) throw error;

  return { arquivo_url: caminho, arquivo_nome: file.name, arquivo_tamanho: file.size };
}

/** URL temporária para abrir o arquivo — o bucket é fechado. */
export async function urlDoDocumento(caminho: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from(BUCKET_DOCS)
    .createSignedUrl(caminho, 60 * 5);
  if (error) throw error;
  return data.signedUrl;
}

// ── Funil ─────────────────────────────────────────────────────────────────

export async function listarLeads(empresaFiltro?: string | null): Promise<Lead[]> {
  const { data, error } = await porEmpresa(
    db()
      .from('fato_lead')
      .select('*, cliente:dim_cliente(id,nome,telefone,origem), tipo_evento:dim_tipo_evento(id,nome)'),
    empresaFiltro
  )
    .order('ordem')
    .order('criado_em', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Lead[];
}

/** Devolve o id do negócio — é ele que a ficha do primeiro contato usa. */
export async function salvarLead(
  payload: Partial<Lead> & { empresa_id: string; cliente_id: string }
): Promise<string> {
  const { cliente: _c, tipo_evento: _t, ...limpo } = payload;
  const q = db().from('fato_lead');
  const { data, error } = limpo.id
    ? await q.update(limpo).eq('id', limpo.id).select('id').single()
    : await q.insert(limpo).select('id').single();
  if (error) throw error;
  return (data as { id: string }).id;
}

/** Move o cartão de coluna. O gatilho do banco cuida do "dias parado na etapa". */
export async function moverLead(
  id: string,
  etapa: EtapaFunil,
  motivoPerda?: string | null
): Promise<void> {
  const patch: Record<string, unknown> = { etapa_funil: etapa };
  patch.motivo_perda = etapa === 'perdido' ? (motivoPerda ?? null) : null;
  const { error } = await db().from('fato_lead').update(patch).eq('id', id);
  if (error) throw error;
}

// ── Equipe de evento (com ou sem login) ───────────────────────────────────

export async function listarEquipe(empresaFiltro?: string | null): Promise<PessoaEquipe[]> {
  const { data, error } = await porEmpresa(
    db().from('crm_equipe').select('*'), empresaFiltro,
  ).order('nome');
  if (error) throw error;
  return (data ?? []) as PessoaEquipe[];
}

export async function salvarPessoaEquipe(
  payload: Partial<PessoaEquipe> & { empresa_id: string; nome: string },
): Promise<void> {
  const q = db().from('crm_equipe');
  const { error } = payload.id
    ? await q.update(payload).eq('id', payload.id)
    : await q.insert(payload);
  if (error) throw error;
}

export async function excluirPessoaEquipe(id: string): Promise<void> {
  const { error } = await db().from('crm_equipe').delete().eq('id', id);
  if (error) throw error;
}

// ── Ficha do negócio (primeiro contato e briefing) ────────────────────────

/** A ficha de um negócio. Devolve nulo enquanto ninguém preencheu nada. */
export async function getFicha(leadId: string): Promise<LeadFicha | null> {
  const { data, error } = await db()
    .from('lead_ficha')
    .select('*')
    .eq('lead_id', leadId)
    .maybeSingle();
  if (error) throw error;
  return (data ?? null) as LeadFicha | null;
}

/**
 * Grava a ficha inteira (uma linha por negócio, então é upsert por lead_id).
 *
 * Tem que ser gravada ANTES do próprio negócio quando a etapa muda no mesmo
 * salvar: a trava do banco lê a ficha que está lá, e não a que está na tela.
 */
export async function salvarFicha(
  payload: Partial<LeadFicha> & { lead_id: string; empresa_id: string },
): Promise<void> {
  const { error } = await db()
    .from('lead_ficha')
    .upsert(payload, { onConflict: 'lead_id' });
  if (error) throw error;
}

/**
 * Só os campos da trava, de todos os negócios do quadro: é o que permite o
 * cartão avisar "faltam 3" e o arrasto barrar antes de ir ao banco.
 */
export async function listarFichasDaColeta(empresaFiltro?: string | null): Promise<FichaDaColeta[]> {
  const { data, error } = await porEmpresa(
    db().from('lead_ficha').select('lead_id, cidade, hora_inicio, tema, tipo_servico'),
    empresaFiltro,
  );
  if (error) throw error;
  return (data ?? []) as FichaDaColeta[];
}

/** Negócios de um cliente, do mais recente para o mais antigo. */
export async function listarLeadsDoCliente(clienteId: string): Promise<Lead[]> {
  const { data, error } = await db()
    .from('fato_lead')
    .select('*, tipo_evento:dim_tipo_evento(id,nome)')
    .eq('cliente_id', clienteId)
    .order('criado_em', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Lead[];
}

/** Trilha de etapas de um negócio, na ordem em que aconteceram. */
export async function listarEtapasDoLead(leadId: string): Promise<EtapaDoLead[]> {
  const { data, error } = await db()
    .from('fato_lead_etapa')
    .select('*, usuario:usuario(nome)')
    .eq('lead_id', leadId)
    .order('ocorrida_em');
  if (error) throw error;
  return (data ?? []) as EtapaDoLead[];
}

export async function excluirLead(id: string): Promise<void> {
  const { error } = await db().from('fato_lead').delete().eq('id', id);
  if (error) throw error;
}

// ── Apoio ─────────────────────────────────────────────────────────────────

/**
 * Tipos de evento do buffet. O filtro por empresa não é enfeite: cada buffet
 * tem o seu catálogo com os mesmos 8 nomes, então sem ele o admin via
 * "Casamento" três vezes no dropdown, uma por buffet.
 */
export async function listarTiposEvento(empresaFiltro?: string | null): Promise<TipoEvento[]> {
  const { data, error } = await porEmpresa(
    db().from('dim_tipo_evento').select('id, nome'), empresaFiltro
  ).order('nome');
  if (error) throw error;
  return (data ?? []) as TipoEvento[];
}

/**
 * Pessoas do buffet: o dono mais toda a equipe (calendario.members, espelhada
 * aqui pelo gatilho `membro_espelha_no_crm`). É a lista de quem pode ser
 * responsável por um cliente ou por um negócio.
 *
 * O filtro por empresa importa para o ADMIN: sem ele, o dropdown misturaria a
 * equipe de todos os buffets.
 */
export async function listarUsuarios(empresaFiltro?: string | null): Promise<UsuarioCrm[]> {
  // Só quem tem LOGIN (auth_user_id): esta lista alimenta os seletores de
  // responsável (negócio, cliente) — atribuir a alguém que não abre o sistema
  // criava trabalho que ninguém via. Mesma regra de getEquipeDoBuffet.
  const { data, error } = await porEmpresa(
    db().from('usuario').select('id, nome, perfil'), empresaFiltro
  ).not('auth_user_id', 'is', null).order('nome');
  if (error) throw error;
  return (data ?? []) as UsuarioCrm[];
}

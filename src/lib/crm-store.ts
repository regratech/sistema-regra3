// Acesso ao banco do módulo CRM (schema `public`, modelo fato/dimensão).
// O RLS já isola por empresa, então nenhuma consulta precisa filtrar empresa_id
// — só a escrita precisa informá-lo.
import { db, supabase } from '@/integrations/supabase/client';
import { v4 } from './uuid';
import { chaveDoTelefone } from './telefone';
import type { ExclusaoDoCliente } from './cliente-exclusao';
import { nomeDoEvento, EXTENSAO_DO_MIME, mimeDoAnexo, nomeDoAnexo } from './crm';
import type { AnexoDoHistorico } from './crm';
import type {
  Cliente, ClienteContato, Fornecedor,
  Interacao, Lead, TipoEvento, TipoFornecedor, EtapaFunil, UsuarioCrm, PessoaDoBuffet, Buffet,
  DocumentoCrm, DonoDocumento, EtapaDoLead, LeadFicha, FichaDaColeta, PessoaEquipe,
  EventoDoNegocio, TipoEventoNegocio,
} from './crm';
import type {
  Classificacao, Compromisso, Degustacao, DegustacaoGravavel, EventoDaOperacao, ProximaAcao, ProximoCompromisso,
  StatusCompromisso,
} from './agenda';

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

/** O cliente que já usa um telefone (o que a tela mostra para abrir ou usar). */
export interface ClienteDoTelefone {
  id: string;
  nome: string;
  ativo: boolean;
}

/**
 * O WhatsApp já é de outro cliente do buffet. Carrega quem é, quando a tela
 * conseguiu descobrir, para oferecer abrir o cadastro dele.
 */
export class TelefoneJaCadastrado extends Error {
  constructor(readonly cliente: ClienteDoTelefone | null) {
    super(cliente
      ? `O número já está no cadastro de ${cliente.nome}.`
      : 'O número já está no cadastro de outro cliente deste buffet.');
    this.name = 'TelefoneJaCadastrado';
  }
}

type ErroDoBanco = { code?: string; message?: string; details?: string } | null | undefined;

/** A recusa do banco é do índice único do telefone (uq_dim_cliente_telefone)? */
const ehTelefoneRepetido = (e: ErroDoBanco) =>
  e?.code === '23505' && `${e.message ?? ''} ${e.details ?? ''}`.includes('uq_dim_cliente_telefone');

/** A recusa é da regra do telefone obrigatório (dim_cliente_telefone_obrigatorio)? */
const ehTelefoneFaltando = (e: ErroDoBanco) =>
  e?.code === '23514' && `${e.message ?? ''} ${e.details ?? ''}`.includes('dim_cliente_telefone_obrigatorio');

const MSG_TELEFONE_FALTANDO = 'Informe o WhatsApp do cliente. Sem ele o cadastro não é salvo.';

/**
 * O cliente do buffet que já tem este telefone, pela mesma chave do banco
 * (public.telefone_chave). `ignorarId`: o próprio cliente, na edição.
 * O RLS vale aqui (a função é security invoker).
 */
export async function clienteComTelefone(
  empresaId: string,
  telefone: string | null | undefined,
  ignorarId?: string | null,
): Promise<ClienteDoTelefone | null> {
  if (!chaveDoTelefone(telefone)) return null;
  const { data, error } = await db().rpc('crm_cliente_com_telefone', {
    _empresa: empresaId,
    _telefone: telefone,
    _ignorar: ignorarId ?? null,
  });
  if (error) throw error;
  return ((data ?? []) as ClienteDoTelefone[])[0] ?? null;
}

export async function salvarCliente(
  payload: Partial<Cliente> & { empresa_id: string }
): Promise<Cliente> {
  const q = db().from('dim_cliente');
  const { data, error } = payload.id
    ? await q.update(payload).eq('id', payload.id).select().single()
    : await q.insert(payload).select().single();
  if (error) {
    // As duas regras do telefone moram no banco. A mensagem crua dele ("duplicate
    // key value violates...") não diz nada a quem está cadastrando.
    if (ehTelefoneRepetido(error)) {
      const dono = payload.telefone
        ? await clienteComTelefone(payload.empresa_id, payload.telefone, payload.id).catch(() => null)
        : null;
      throw new TelefoneJaCadastrado(dono);
    }
    if (ehTelefoneFaltando(error)) throw new Error(MSG_TELEFONE_FALTANDO);
    throw error;
  }
  return data as Cliente;
}

/**
 * O que a exclusão do cliente levaria e o que a impede, antes de perguntar.
 * Quem não enxerga o cliente recebe erro de permissão do banco.
 */
export async function oQueSaiComOCliente(id: string): Promise<ExclusaoDoCliente> {
  const { data, error } = await db().rpc('crm_cliente_exclusao', { _id: id });
  if (error) throw error;
  return data as ExclusaoDoCliente;
}

/**
 * Exclui o cliente pelo banco (public.crm_cliente_excluir), que confere a
 * permissão e o que está no caminho de novo, na mesma transação. Contatos,
 * documentos, histórico e compromissos saem junto; os arquivos dos documentos
 * saem do storage depois.
 */
export async function excluirCliente(id: string): Promise<void> {
  const { data, error } = await db().rpc('crm_cliente_excluir', { _id: id });
  // A recusa já vem numa frase só, pronta para a tela ("Aline tem 2 negócios...").
  if (error) throw new Error(error.message || 'Não foi possível excluir o cliente.');
  const arquivos = ((data as { documentos?: (string | null)[] } | null)?.documentos ?? [])
    .filter((a): a is string => !!a);
  if (arquivos.length === 0) return;
  // Mesmo raciocínio do excluirDocumento: arquivo que sobra no storage é um
  // problema bem menor do que desfazer a exclusão, então a falha aqui é engolida.
  try {
    await supabase.storage.from(BUCKET_DOCS).remove(arquivos);
  } catch { /* o cliente já saiu; o arquivo órfão não volta a aparecer */ }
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
  if (error) {
    // A conferência já pulou o que repete; chegar aqui é alguém ter cadastrado o
    // mesmo número entre a conferência e o clique em Importar.
    if (ehTelefoneRepetido(error)) {
      throw new Error('Um dos números acabou de ser cadastrado por outra pessoa. Suba o arquivo de novo para conferir.');
    }
    if (ehTelefoneFaltando(error)) throw new Error('Toda linha precisa de um WhatsApp válido.');
    throw error;
  }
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

/**
 * Avisa (sem bloquear) quando outro cliente do buffet tem o mesmo CPF/CNPJ.
 * O telefone não passa mais por aqui: ele é chave única e bloqueia (ver
 * clienteComTelefone). O documento continua só aviso, porque às vezes é mesmo
 * um cadastro novo (o CNPJ da empresa que contrata dois eventos com contatos
 * diferentes, por exemplo).
 */
export async function buscarDocumentoDuplicado(
  empresaId: string,
  documento: string | null,
  ignorarId?: string
): Promise<Cliente | null> {
  if (!documento) return null;
  // A empresa vai no filtro: para o admin o RLS devolve todos os buffets, e o
  // aviso não pode apontar o cliente de outra conta.
  let q = db().from('dim_cliente').select('*')
    .eq('empresa_id', empresaId).eq('documento', documento).limit(1);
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
): Promise<PessoaEquipe> {
  // Devolve a pessoa gravada: o cadastro rápido da equipe do evento (aba Interno do negócio) já
  // inclui no evento quem acabou de nascer, e precisa do id dela.
  const q = db().from('crm_equipe');
  const { data, error } = payload.id
    ? await q.update(payload).eq('id', payload.id).select().single()
    : await q.insert(payload).select().single();
  if (error) throw error;
  return data as PessoaEquipe;
}

export async function excluirPessoaEquipe(id: string): Promise<void> {
  const { error } = await db().from('crm_equipe').delete().eq('id', id);
  if (error) throw error;
}

// ── Escala: quem trabalha em cada evento ──────────────────────────────────

/**
 * Uma pessoa na escala: quantos dias trabalha e a diária DESTE evento.
 *
 * `diaria` nula quer dizer "a do cadastro" (crm_equipe.diaria). Guardar o
 * número copiado congelaria o valor: o buffet reajusta a diária no cadastro e
 * o evento continuaria com a antiga sem ninguém perceber.
 */
export interface PessoaDaEscala {
  pessoa_id: string;
  dias: number;
  diaria: number | null;
}

// O banco aceita de 1 a 60 dias e diária a partir de zero, com centavos. A
// tela já respeita isso; conferir de novo aqui evita que um valor torto vire
// erro de constraint no meio do salvar do negócio.
const diasValidos = (d: number) => Math.min(60, Math.max(1, Math.round(Number(d) || 1)));
const diariaValida = (v: number | null | undefined) =>
  v == null || !Number.isFinite(Number(v)) || Number(v) < 0 ? null : Math.round(Number(v) * 100) / 100;

/** Quem está escalado neste negócio, com os dias e a diária do evento. */
export async function listarEquipeDoLead(leadId: string): Promise<PessoaDaEscala[]> {
  const { data, error } = await db()
    .from('lead_equipe')
    // '*' e não a lista das colunas: dias e diária chegam com a migração
    // 20260928210000, e até ela ser aplicada a escala continua lendo.
    .select('*')
    .eq('lead_id', leadId);
  if (error) throw error;
  // O numeric pode chegar como texto, conforme a versão do PostgREST.
  return (data ?? []).map((l) => {
    const linha = l as { pessoa_id: string; dias: number | null; diaria: number | string | null };
    return {
      pessoa_id: linha.pessoa_id,
      dias: linha.dias ?? 1,
      diaria: linha.diaria == null ? null : Number(linha.diaria),
    };
  });
}

/**
 * Deixa a escala igual à lista que veio da tela: entra quem falta, sai quem
 * sobra e quem fica tem os dias e a diária atualizados.
 *
 * Grava a DIFERENÇA em vez de apagar tudo e reinserir: apagar primeiro deixa o
 * evento sem ninguém por um instante, e se a inserção falhar (queda de rede no
 * meio) a escala some de vez. Pelo mesmo motivo quem sai é o último passo.
 */
export async function salvarEquipeDoLead(
  { leadId, empresaId, pessoas }: {
    leadId: string;
    empresaId: string;
    pessoas: Array<{ pessoaId: string; dias: number; diaria: number | null }>;
  },
): Promise<void> {
  const agora = await listarEquipeDoLead(leadId);
  const noBanco = new Map(agora.map((l) => [l.pessoa_id, l]));

  // A mesma pessoa repetida na lista entra uma vez só (vale a última).
  const querem = new Map<string, { dias: number; diaria: number | null }>();
  for (const p of pessoas) querem.set(p.pessoaId, { dias: diasValidos(p.dias), diaria: diariaValida(p.diaria) });

  const entrar = [...querem.entries()].filter(([id]) => !noBanco.has(id));
  const mudar = [...querem.entries()].filter(([id, q]) => {
    const atual = noBanco.get(id);
    return !!atual && (atual.dias !== q.dias || diariaValida(atual.diaria) !== q.diaria);
  });
  const sair = agora.map((l) => l.pessoa_id).filter((id) => !querem.has(id));

  if (entrar.length) {
    const { error } = await db().from('lead_equipe').insert(
      // Dias e diária só vão quando não são o padrão (1 dia, a diária do
      // cadastro): assim a escala grava também no banco de antes da migração
      // 20260928210000, que ainda não tem as duas colunas.
      entrar.map(([pessoa_id, q]) => ({
        lead_id: leadId, empresa_id: empresaId, pessoa_id,
        ...(q.dias !== 1 ? { dias: q.dias } : {}),
        ...(q.diaria !== null ? { diaria: q.diaria } : {}),
      })),
    );
    if (error) throw error;
  }
  if (mudar.length) {
    const resultados = await Promise.all(mudar.map(([pessoa_id, q]) => db()
      .from('lead_equipe')
      .update({ dias: q.dias, diaria: q.diaria })
      .eq('lead_id', leadId)
      .eq('pessoa_id', pessoa_id)));
    const falha = resultados.find((r) => r.error);
    if (falha) throw falha.error;
  }
  if (sair.length) {
    const { error } = await db()
      .from('lead_equipe').delete().eq('lead_id', leadId).in('pessoa_id', sair);
    if (error) throw error;
  }
}

/** Uma pessoa escalada em OUTRO negócio do buffet no mesmo dia do evento. */
export interface EscaladoNoDia {
  pessoa_id: string;
  lead_id: string;
  /** O título do outro negócio com o cliente entre parênteses (nomeDoEvento). */
  evento: string;
}

/**
 * Quem já está escalado em outro negócio do buffet com a mesma data do evento.
 * Negócio perdido não conta (o evento não acontece), e o próprio negócio fica
 * de fora. É o que avisa "também em outro evento neste dia" na equipe do evento (aba Interno).
 */
export async function listarEscaladosNoDia(
  empresaId: string, data: string, leadIdAtual: string | null,
): Promise<EscaladoNoDia[]> {
  let q = db()
    .from('lead_equipe')
    .select('pessoa_id, lead_id, fato_lead!inner(titulo, data_desejada, etapa_funil, dim_cliente(nome))')
    .eq('empresa_id', empresaId)
    .eq('fato_lead.data_desejada', data)
    .neq('fato_lead.etapa_funil', 'perdido');
  if (leadIdAtual) q = q.neq('lead_id', leadIdAtual);
  const { data: linhas, error } = await q;
  if (error) throw error;
  return ((linhas ?? []) as unknown as Array<{
    pessoa_id: string; lead_id: string;
    fato_lead: { titulo: string | null; dim_cliente: { nome: string } | null } | null;
  }>).map((l) => ({
    pessoa_id: l.pessoa_id,
    lead_id: l.lead_id,
    evento: nomeDoEvento(l.fato_lead?.titulo, l.fato_lead?.dim_cliente?.nome),
  }));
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
    db().from('lead_ficha').select('lead_id, cidade, hora_inicio, hora_fim, tipo_servico'),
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

/**
 * De onde cada negócio perdido saiu: a etapa em que ele estava no último
 * registro de perda (public.fato_lead_etapa, que o gatilho registrar_etapa_lead
 * grava a cada troca). É para lá que ele volta ao ser reaberto, um passo só
 * (etapasVizinhas). Negócio que nasceu perdido não tem etapa de origem e fica
 * de fora: reabre em Novo lead.
 */
export async function listarVoltasDaPerda(empresaFiltro?: string | null): Promise<Map<string, EtapaFunil>> {
  const { data, error } = await porEmpresa(
    db().from('fato_lead_etapa').select('lead_id, etapa_de, ocorrida_em').eq('etapa_para', 'perdido'),
    empresaFiltro,
  ).order('ocorrida_em', { ascending: false });
  if (error) throw error;
  const voltas = new Map<string, EtapaFunil>();
  for (const r of (data ?? []) as { lead_id: string; etapa_de: EtapaFunil | null }[]) {
    // A primeira de cada negócio é a perda mais recente.
    if (!voltas.has(r.lead_id) && r.etapa_de && r.etapa_de !== 'perdido') voltas.set(r.lead_id, r.etapa_de);
  }
  return voltas;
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

// ── Histórico do negócio ──────────────────────────────────────────────────

/**
 * O dossiê do negócio (public.lead_evento), do mais recente. O teto de 500 é
 * folga: um negócio que anda bem tem algumas dezenas de linhas.
 */
export async function listarHistoricoDoLead(leadId: string): Promise<EventoDoNegocio[]> {
  const { data, error } = await db()
    .from('lead_evento')
    .select('*')
    .eq('lead_id', leadId)
    .order('ocorrida_em', { ascending: false })
    .order('criado_em', { ascending: false })
    .limit(500);
  if (error) throw error;
  return (data ?? []) as EventoDoNegocio[];
}

/**
 * Grava uma nota, um contato, uma proposta ou um documento no histórico. Autor, cargo,
 * origem e empresa quem põe é o gatilho do banco: o que vier daqui nesses
 * campos é trocado, então a tela nem manda.
 */
export async function registrarNoHistorico(payload: {
  empresa_id: string;
  lead_id: string;
  tipo: Extract<TipoEventoNegocio, 'nota' | 'contato' | 'proposta' | 'documento' | 'orcamento'>;
  subtipo: string | null;
  texto: string | null;
  dados: Record<string, unknown>;
  /** Sem ele vale a hora da gravação. */
  ocorrida_em?: string;
}): Promise<EventoDoNegocio> {
  const { data, error } = await db().from('lead_evento').insert(payload).select('*').single();
  if (error) throw error;
  return data as EventoDoNegocio;
}

// O documento e os anexos do histórico (pedido do dono, 29/09/2026). A tela
// sobe os arquivos primeiro e só então grava o evento com dados.anexos: o
// gatilho do banco confere que cada arquivo existe e é deste negócio. Se o
// registro falhar, o que subiu é apagado (apagarAnexoOrfao); depois que o
// arquivo entra num evento, a política do storage não deixa apagar.

/**
 * Sobe um arquivo do histórico e devolve o que vai em dados.anexos. O caminho
 * é o que o banco exige: <empresa>/negocio/<negócio>/<uuid>.<ext>, com a
 * extensão tirada do tipo do arquivo.
 */
export async function enviarAnexoDoHistorico(
  empresaId: string,
  leadId: string,
  file: File
): Promise<AnexoDoHistorico> {
  const mime = mimeDoAnexo(file);
  if (!mime) throw new Error('Só dá para anexar PDF ou foto (JPG, PNG, WEBP ou HEIC)');
  // A primeira pasta é a empresa: é dela que o RLS do storage se serve.
  const caminho = `${empresaId}/negocio/${leadId}/${v4()}.${EXTENSAO_DO_MIME[mime]}`;

  const { error } = await supabase.storage
    .from(BUCKET_DOCS)
    .upload(caminho, file, { contentType: mime, upsert: false });
  if (error) throw error;

  return { caminho, nome: nomeDoAnexo(file.name, mime), tamanho: file.size, mime };
}

/**
 * Apaga o arquivo que subiu mas não virou registro. O erro fica só no
 * console: quem chama já está mostrando o erro que importa, o do registro.
 */
export async function apagarAnexoOrfao(caminho: string): Promise<void> {
  try {
    const { error } = await supabase.storage.from(BUCKET_DOCS).remove([caminho]);
    if (error) throw error;
  } catch (e) {
    console.error('Não foi possível apagar o arquivo que sobrou do registro', caminho, e);
  }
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
/**
 * A ficha de public.usuario continua depois que a pessoa sai de Minha equipe
 * quando algo aponta para ela (um negócio, um cliente, o histórico): fica
 * INATIVA (`ativo = false`, migração 20260929150000) só para os registros
 * antigos mostrarem o nome. Quem está inativo não é oferecido para escolher.
 *
 * A leitura é `select('*')` de propósito: antes da migração a coluna não
 * existe e pedir por ela quebraria a tela. Sem a coluna, todo mundo é ativo.
 */
type LinhaDeUsuario = UsuarioCrm & { auth_user_id: string | null; ativo?: boolean | null };
const estaAtivo = (u: { ativo?: boolean | null }) => u.ativo !== false;

/**
 * Todas as pessoas do buffet para o Responsável: quem tem login e quem está em
 * Minha equipe sem acesso ainda (pedido do dono, 28/09/2026). A tela marca as
 * sem login com "(sem acesso)", como a agenda.
 *
 * Quem saiu da equipe vem junto, com `ativo: false`, para o negócio ou o
 * cliente que já era dele continuar mostrando o nome. A lista de ESCOLHA sai
 * sempre de opcoesDeResponsavel (src/lib/pessoas-para-escolher.ts), que não
 * oferece quem está inativo.
 */
export async function listarPessoasDoBuffet(
  empresaFiltro?: string | null,
): Promise<Array<PessoaDoBuffet & { ativo: boolean }>> {
  const { data, error } = await porEmpresa(
    db().from('usuario').select('*'), empresaFiltro,
  ).order('nome');
  if (error) throw error;
  return ((data ?? []) as LinhaDeUsuario[])
    .map((u) => ({ id: u.id, nome: u.nome, perfil: u.perfil, tem_login: !!u.auth_user_id, ativo: estaAtivo(u) }));
}

export async function listarUsuarios(empresaFiltro?: string | null): Promise<UsuarioCrm[]> {
  // Só quem tem LOGIN (auth_user_id): esta lista alimenta os seletores de
  // responsável (negócio, cliente) — atribuir a alguém que não abre o sistema
  // criava trabalho que ninguém via. Mesma regra de getEquipeDoBuffet. E só
  // quem está ativo: a ficha de quem saiu pode ficar com o login por um
  // instante (ou de vez, se apagar o login falhar).
  const { data, error } = await porEmpresa(
    db().from('usuario').select('*'), empresaFiltro
  ).not('auth_user_id', 'is', null).order('nome');
  if (error) throw error;
  return ((data ?? []) as LinhaDeUsuario[])
    .filter(estaAtivo)
    .map((u) => ({ id: u.id, nome: u.nome, perfil: u.perfil }));
}

// ── Agenda comercial ──────────────────────────────────────────────────────
// Os compromissos vêm com o nome do cliente, do fornecedor e o título e a etapa
// do negócio: é o que a agenda mostra em cada linha. O responsável se resolve
// na tela pela lista de usuários (há quatro chaves para usuario na tabela).

const COLUNAS_COMPROMISSO =
  '*, cliente:dim_cliente(nome), fornecedor:dim_fornecedor(nome), lead:fato_lead(titulo, etapa_funil)';

/** Compromissos que começam entre `de` e `ate` (instantes ISO), do mais cedo. */
export async function listarCompromissos(filtro: {
  empresaFiltro?: string | null; de?: string | null; ate?: string | null;
}): Promise<Compromisso[]> {
  let q = porEmpresa(db().from('crm_compromisso').select(COLUNAS_COMPROMISSO), filtro.empresaFiltro);
  if (filtro.de) q = q.gte('inicio', filtro.de);
  if (filtro.ate) q = q.lte('inicio', filtro.ate);
  const { data, error } = await q.order('inicio');
  if (error) throw error;
  return (data ?? []) as Compromisso[];
}

/** Pendentes de qualquer data (atrasados, de hoje e pedidos), para a tela Hoje. */
export async function listarCompromissosPendentes(empresaFiltro?: string | null): Promise<Compromisso[]> {
  const { data, error } = await porEmpresa(
    db().from('crm_compromisso').select(COLUNAS_COMPROMISSO), empresaFiltro,
  ).in('status', ['solicitado', 'confirmado']).order('inicio');
  if (error) throw error;
  return (data ?? []) as Compromisso[];
}

export async function listarCompromissosDoLead(leadId: string): Promise<Compromisso[]> {
  const { data, error } = await db().from('crm_compromisso').select(COLUNAS_COMPROMISSO)
    .eq('lead_id', leadId).order('inicio', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Compromisso[];
}

/** Grava o compromisso (novo ou alterado). A mensagem do banco sobe como está. */
export async function salvarCompromisso(
  payload: Partial<Compromisso> & { empresa_id: string },
): Promise<Compromisso> {
  // Os campos que vêm da leitura (junções) não são colunas.
  const { cliente, fornecedor, lead, ...colunas } = payload;
  const q = db().from('crm_compromisso');
  const { data, error } = colunas.id
    ? await q.update(colunas).eq('id', colunas.id).select(COLUNAS_COMPROMISSO).single()
    : await q.insert(colunas).select(COLUNAS_COMPROMISSO).single();
  if (error) throw error;
  return data as Compromisso;
}

/** Confirmar, cancelar ou reabrir um pedido. Confirmar degustação move o negócio (no banco). */
export async function mudarStatusCompromisso(id: string, status: StatusCompromisso): Promise<void> {
  const { error } = await db().from('crm_compromisso').update({ status }).eq('id', id);
  if (error) throw error;
}

/** Remarcar: muda só o horário; o banco guarda o anterior em crm_compromisso_remarcacao. */
export async function remarcarCompromisso(id: string, inicio: string, fim: string): Promise<void> {
  const { error } = await db().from('crm_compromisso').update({ inicio, fim }).eq('id', id);
  if (error) throw error;
}

export async function excluirCompromisso(id: string): Promise<void> {
  const { error } = await db().from('crm_compromisso').delete().eq('id', id);
  if (error) throw error;
}

/**
 * Baixa numa transação só (public.crm_dar_baixa): grava o resultado e cria o
 * próximo passo ligado a este. Devolve o id do próximo, quando houver.
 */
export async function darBaixa(
  id: string,
  status: 'realizado' | 'nao_compareceu',
  resultado?: string | null,
  classificacao?: Classificacao | null,
  proxima?: ProximaAcao | null,
): Promise<string | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (db() as any).rpc('crm_dar_baixa', {
    _id: id,
    _status: status,
    _resultado: resultado ?? null,
    _classificacao: classificacao ?? null,
    _proxima: proxima ?? null,
  });
  if (error) throw error;
  return (data as string | null) ?? null;
}

// ── Degustação (public.crm_degustacao) ───────────────────────────────────
// A coletiva nasce aqui (criarDegustacao) e o banco abre a operação dela. Os
// clientes entram com o compromisso deles (salvarCompromisso com
// degustacao_id). Remarcar e cancelar são da degustação inteira: o banco leva
// os clientes e a operação junto (gatilhos em 20260928120000).

/** Degustações que começam entre `de` e `ate` (instantes ISO), com as vagas. */
export async function listarDegustacoes(filtro: {
  empresaFiltro?: string | null; de?: string | null; ate?: string | null; soAtivas?: boolean;
}): Promise<Degustacao[]> {
  let q = porEmpresa(db().from('crm_degustacao_com_vagas').select('*'), filtro.empresaFiltro);
  if (filtro.de) q = q.gte('inicio', filtro.de);
  if (filtro.ate) q = q.lte('inicio', filtro.ate);
  if (filtro.soAtivas) q = q.eq('status', 'ativa');
  const { data, error } = await q.order('inicio');
  if (error) throw error;
  return (data ?? []) as Degustacao[];
}

export async function obterDegustacao(id: string): Promise<Degustacao | null> {
  const { data, error } = await db().from('crm_degustacao_com_vagas').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return (data as Degustacao | null) ?? null;
}

/** Os clientes da degustação (todos os status), do mais antigo na lista. */
export async function listarClientesDaDegustacao(id: string): Promise<Compromisso[]> {
  const { data, error } = await db().from('crm_compromisso').select(COLUNAS_COMPROMISSO)
    .eq('degustacao_id', id).order('criado_em');
  if (error) throw error;
  return (data ?? []) as Compromisso[];
}

/** Cria a degustação (a coletiva, quase sempre). O banco abre a operação dela. */
export async function criarDegustacao(payload: DegustacaoGravavel): Promise<Degustacao> {
  const { data, error } = await db().from('crm_degustacao').insert(payload).select('id').single();
  if (error) throw error;
  const criada = await obterDegustacao((data as { id: string }).id);
  if (!criada) throw new Error('A degustação foi criada, mas não deu para ler de volta');
  return criada;
}

/**
 * Muda a degustação: horário (remarcar: os clientes e a operação vão junto),
 * vagas, local, responsável, observações. A mensagem do banco sobe como está
 * (horário ocupado, menos vagas do que clientes).
 */
export async function mudarDegustacao(
  id: string,
  patch: Partial<Pick<Degustacao, 'inicio' | 'fim' | 'meio' | 'local' | 'responsavel_usuario_id'
    | 'participantes_usuario_ids' | 'vagas' | 'observacoes'>>,
): Promise<void> {
  const { error } = await db().from('crm_degustacao').update(patch).eq('id', id);
  if (error) throw error;
}

/** Cancela a degustação: os clientes são cancelados, os negócios voltam e a operação sai. */
export async function cancelarDegustacao(id: string): Promise<void> {
  const { error } = await db().from('crm_degustacao').update({ status: 'cancelada' }).eq('id', id);
  if (error) throw error;
}

/** Abre de novo a operação de uma degustação que ficou sem (excluída em Operações). */
export async function abrirOperacaoDaDegustacao(id: string): Promise<string | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (db() as any).rpc('crm_degustacao_abrir_operacao', { _degustacao: id });
  if (error) throw error;
  return (data as string | null) ?? null;
}

/** O próximo compromisso de cada negócio, para o cartão do funil. */
export async function listarProximosCompromissos(empresaFiltro?: string | null): Promise<ProximoCompromisso[]> {
  const { data, error } = await porEmpresa(
    db().from('crm_proximo_compromisso').select('*'), empresaFiltro,
  );
  if (error) throw error;
  return (data ?? []) as ProximoCompromisso[];
}

/** Eventos da Operação no período (AAAA-MM-DD), para a Semana mostrar em cinza. */
export async function listarEventosOperacao(
  de: string, ate: string, empresa: string | null,
): Promise<EventoDaOperacao[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (db() as any).rpc('crm_eventos_operacao', { _de: de, _ate: ate, _empresa: empresa });
  if (error) throw error;
  return (data ?? []) as EventoDaOperacao[];
}

/**
 * Nomes de TODA a equipe (com e sem login), só para exibir. A agenda pode ter
 * como responsável alguém sem login (as próximas ações antigas), e o admin em
 * "Todos os buffets" precisa dos nomes de todos. Para escolher responsável
 * continua valendo listarUsuarios, que só traz quem entra no sistema.
 *
 * Quem saiu da equipe (inativo) CONTINUA aqui, com `ativo: false`: é por esta
 * lista que os registros antigos mostram o nome dele.
 */
export async function listarNomesUsuarios(
  empresaFiltro?: string | null,
): Promise<{ id: string; nome: string; tem_login: boolean; ativo: boolean }[]> {
  const { data, error } = await porEmpresa(
    db().from('usuario').select('*'), empresaFiltro,
  ).order('nome');
  if (error) throw error;
  return ((data ?? []) as LinhaDeUsuario[])
    .map((u) => ({ id: u.id, nome: u.nome, tem_login: !!u.auth_user_id, ativo: estaAtivo(u) }));
}

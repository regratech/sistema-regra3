// A proposta para o cliente no banco (16/10/2026): o visual de cada orçamento
// (prec_proposta), o banco de adicionais (prec_adicional), o perfil do buffet
// nas propostas (prec_perfil_buffet) e as fotos (bucket privado "propostas",
// uma pasta por buffet). Ver supabase/migrations/20261016130000_proposta_do_cliente.sql.
import { db, supabase } from '@/integrations/supabase/client';

// As tabelas novas ainda não estão nos tipos gerados do Supabase (como em precificacao-store).
/* eslint-disable @typescript-eslint/no-explicit-any */
const t = (nome: string) => db().from(nome) as any;
const BUCKET = 'propostas';

/** Um título do cardápio na proposta (o serviço do orçamento: Almoço/Jantar, Sobremesas…). */
export interface MomentoDaProposta {
  id: string;
  titulo: string;
  horario: string;
  chamada: string;
  descricao: string;
  observacao: string;
  fotos: string[];
  legendas: string[];
  paginaPropria: boolean;
}

/**
 * O que o orçamento não tem e a proposta mostra. Os campos de cima são os
 * prontos para mostrar (os modelos e a impressão leem estes). Desde
 * 16/10/2026 (a aba Evento no orçamento) vêm também os campos do evento como
 * o negócio tem, para reabrir a aba como estava: com negócio eles são uma
 * cópia do negócio; sem negócio, moram só aqui. Ver src/lib/evento-do-orcamento.ts.
 */
export interface EventoDaProposta {
  tipoEvento?: string;
  horario?: string;
  horarioFim?: string;
  local?: string;
  tipoRecepcao?: string;
  cerimonial?: string;
  cidade?: string;
  /** dim_tipo_evento.id e o texto do "Outro". */
  tipoEventoId?: string;
  tipoEventoOutro?: string;
  /** O nome do espaço e o endereço. */
  espaco?: string;
  cep?: string;
  logradouro?: string;
  numero?: string;
  complemento?: string;
  bairro?: string;
  uf?: string;
  tipoServico?: string[];
  tipoServicoObs?: string;
  restricoes?: string[];
  restricoesObs?: string;
  bebidas?: string[];
  bebidasObs?: string;
}

/** Os campos do evento que são texto (os que o definirEvento troca). */
export type CampoDeTextoDoEvento = {
  [K in keyof EventoDaProposta]-?: NonNullable<EventoDaProposta[K]> extends string ? K : never
}[keyof EventoDaProposta];

export type Selo = 'veggie' | 'semGluten' | 'zeroLactose' | 'favorito';

/**
 * O que vai para o cliente. Pedido da dona, 19/10/2026, na janela dos
 * cardápios prontos: "escolher o modelo de layout que ele vai usar ou se vai
 * usar o resumido". 'modelo' é a proposta com o layout do modelo; 'resumo', o
 * resumo do evento. Migração 20261019130000.
 */
export type DocumentoDaProposta = 'modelo' | 'resumo';

export interface PropostaVisual {
  orcamento_id: string;
  modelo_id: string | null;
  /** O que vai para o cliente: a proposta com o modelo ou o resumo do evento. */
  documento: DocumentoDaProposta;
  paginas_desligadas: string[];
  momentos: MomentoDaProposta[];
  textos: Record<string, string>;
  /** Espaço de foto → caminho no bucket. */
  fotos: Record<string, string>;
  cores: Record<string, string>;
  /** Adicional → descrição e foto próprias nesta proposta. */
  adicionais: Record<string, { descricao: string; foto?: string }>;
  /** Receita → selos (vegetariano, sem glúten…). */
  selos: Record<string, Selo[]>;
  evento: EventoDaProposta;
  /** Cópias dos adicionais do banco escolhidos para esta proposta (formato do gerador). */
  adicionais_escolhidos: Record<string, unknown>[];
}

export const propostaVazia = (orcamentoId: string): PropostaVisual => ({
  orcamento_id: orcamentoId,
  modelo_id: null,
  documento: 'modelo',
  paginas_desligadas: [],
  momentos: [],
  textos: {},
  fotos: {},
  cores: {},
  adicionais: {},
  selos: {},
  evento: {},
  adicionais_escolhidos: [],
});

const objeto = <T,>(v: unknown, padrao: T): T => (v && typeof v === 'object' && !Array.isArray(v) ? (v as T) : padrao);
const lista = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

export async function buscarPropostaVisual(orcamentoId: string): Promise<PropostaVisual | null> {
  const { data, error } = await t('prec_proposta').select('*').eq('orcamento_id', orcamentoId).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    orcamento_id: data.orcamento_id,
    modelo_id: data.modelo_id ?? null,
    // Sem a coluna (antes da migração) ou com outro valor, vale a proposta com o modelo.
    documento: data.documento === 'resumo' ? 'resumo' : 'modelo',
    paginas_desligadas: lista<string>(data.paginas_desligadas),
    momentos: lista<MomentoDaProposta>(data.momentos),
    textos: objeto(data.textos, {}),
    fotos: objeto(data.fotos, {}),
    cores: objeto(data.cores, {}),
    adicionais: objeto(data.adicionais, {}),
    selos: objeto(data.selos, {}),
    evento: objeto(data.evento, {}),
    adicionais_escolhidos: lista<Record<string, unknown>>(data.adicionais_escolhidos),
  };
}

export async function salvarPropostaVisual(p: PropostaVisual): Promise<void> {
  const { error } = await t('prec_proposta')
    .upsert({ ...p, atualizado_em: new Date().toISOString() }, { onConflict: 'orcamento_id' });
  if (error) throw error;
}

// ── Banco de adicionais ─────────────────────────────────────────────────────

export interface AdicionalDoBanco {
  id: string;
  /** O adicional no formato do gerador (nome, grupo, descrição, inclui, conta ou valor por convidado). */
  dados: Record<string, unknown> & { nome: string };
  ordem: number;
}

export async function listarAdicionais(empresaId: string): Promise<AdicionalDoBanco[]> {
  const { data, error } = await t('prec_adicional').select('*').eq('empresa_id', empresaId).order('ordem').order('criado_em');
  if (error) throw error;
  return (data ?? []).map((x: any) => ({ id: x.id, dados: { ...objeto(x.dados, {}), id: x.id }, ordem: x.ordem }));
}

export async function salvarAdicional(
  empresaId: string, dados: Record<string, unknown> & { nome: string }, id?: string | null,
): Promise<string> {
  const { id: _semId, ...semId } = dados as Record<string, unknown>;
  const linha = { empresa_id: empresaId, dados: semId, atualizado_em: new Date().toISOString() };
  const q = id ? t('prec_adicional').update(linha).eq('id', id).select('id').single()
    : t('prec_adicional').insert(linha).select('id').single();
  const { data, error } = await q;
  if (error) throw error;
  return data.id as string;
}

export async function excluirAdicional(id: string): Promise<void> {
  const { error } = await t('prec_adicional').delete().eq('id', id);
  if (error) throw error;
}

// ── Perfil do buffet nas propostas ──────────────────────────────────────────

export interface PerfilDoBuffet {
  nome: string;
  instagram: string;
  telefone: string;
  /** Caminho do logo no bucket; nulo = sem logo. */
  logo: string | null;
  /** Os textos de sempre (história, sobre nós, condições, forma de pagamento, validade). */
  textos: Record<string, string>;
}

export const PERFIL_VAZIO: PerfilDoBuffet = { nome: '', instagram: '', telefone: '', logo: null, textos: {} };

export async function buscarPerfilDoBuffet(empresaId: string): Promise<PerfilDoBuffet | null> {
  const { data, error } = await t('prec_perfil_buffet').select('*').eq('empresa_id', empresaId).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    nome: data.nome ?? '', instagram: data.instagram ?? '', telefone: data.telefone ?? '',
    logo: data.logo ?? null, textos: objeto(data.textos, {}),
  };
}

export async function salvarPerfilDoBuffet(empresaId: string, p: PerfilDoBuffet): Promise<void> {
  const { error } = await t('prec_perfil_buffet')
    .upsert({ empresa_id: empresaId, ...p, atualizado_em: new Date().toISOString() }, { onConflict: 'empresa_id' });
  if (error) throw error;
}

/**
 * O que o sistema já sabe do buffet, para o perfil das propostas nascer
 * preenchido (pedido da dona, 16/10/2026: "pode colocar as infos que já tem do
 * buffet"): o nome e a história do robô do buffet (ou o nome do cadastro), os
 * diferenciais do robô para o Sobre nós, o número do WhatsApp conectado e, como
 * logo, a foto do buffet no sistema (a do seletor de buffet, 19/10/2026). Cada
 * leitura que falhar só deixa aquele campo vazio.
 */
export async function sugestaoDoPerfil(empresaId: string): Promise<{ nome: string; telefone: string; historia: string; diferenciais: string; logo: string | null }> {
  const ler = async <T,>(q: Promise<{ data: T | null; error: unknown }>): Promise<T | null> => {
    try { const { data, error } = await q; return error ? null : data; } catch { return null; }
  };
  const [robo, numero, empresa, buffets] = await Promise.all([
    ler<any>(t('robo_perfil').select('nome_do_buffet, historia, diferenciais').eq('empresa_id', empresaId).maybeSingle()),
    ler<any[]>(t('whatsapp_numero').select('telefone, atualizado_em').eq('empresa_id', empresaId).not('telefone', 'is', null).order('atualizado_em', { ascending: false }).limit(1)),
    ler<any>(t('empresa').select('nome').eq('id', empresaId).maybeSingle()),
    // A foto do buffet (a do dono) vem da mesma lista do seletor de buffet.
    ler<any[]>((supabase as any).rpc('crm_buffets')),
  ]);
  const foto = (buffets ?? []).find((b) => b?.empresa_id === empresaId)?.avatar_url;
  const digitos = String(numero?.[0]?.telefone ?? '').replace(/\D/g, '');
  return {
    nome: String(robo?.nome_do_buffet ?? '').trim() || String(empresa?.nome ?? '').trim(),
    // O WhatsApp guarda só os dígitos com o país; o campo de telefone quer o +.
    telefone: digitos ? `+${digitos}` : '',
    historia: String(robo?.historia ?? '').trim(),
    diferenciais: String(robo?.diferenciais ?? '').trim(),
    // Endereço público (bucket avatars): a proposta e o PDF usam direto.
    logo: typeof foto === 'string' && foto.trim() ? foto.trim() : null,
  };
}

// ── Fotos ───────────────────────────────────────────────────────────────────

const extensao = (f: File) => (f.type === 'image/png' ? 'png' : f.type === 'image/webp' ? 'webp' : 'jpg');

/**
 * Envia uma foto da proposta (ou o logo) para a pasta do buffet. O orçamento
 * da Regra 3 (sem buffet) usa a pasta "regra3", que só o admin alcança.
 */
export async function enviarFotoDaProposta(empresaId: string | null, arquivo: File, prefixo: string): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/.test(arquivo.type)) throw new Error('Envie uma foto em JPG, PNG ou WEBP.');
  if (arquivo.size > 8 * 1024 * 1024) throw new Error('A foto passa de 8 MB. Diminua e envie de novo.');
  const caminho = `${empresaId ?? 'regra3'}/${prefixo}-${crypto.randomUUID()}.${extensao(arquivo)}`;
  const { error } = await supabase.storage.from(BUCKET).upload(caminho, arquivo, { contentType: arquivo.type, upsert: false });
  if (error) throw error;
  return caminho;
}

/**
 * Os endereços das fotos (o bucket é privado: links assinados por 2 horas,
 * tempo de sobra para editar e imprimir). Caminho que não é do bucket (a foto
 * do próprio modelo, um endereço pronto) passa direto.
 */
export async function enderecosDasFotos(caminhos: string[]): Promise<Record<string, string>> {
  const doBucket = [...new Set(caminhos.filter((c) => c && !/^(https?:|data:|blob:|\/)/.test(c)))];
  const mapa: Record<string, string> = {};
  if (doBucket.length) {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(doBucket, 60 * 60 * 2);
    if (error) throw error;
    (data ?? []).forEach((d) => { if (d.path && d.signedUrl) mapa[d.path] = d.signedUrl; });
  }
  caminhos.forEach((c) => { if (c && !mapa[c] && /^(https?:|data:|blob:|\/)/.test(c)) mapa[c] = c; });
  return mapa;
}

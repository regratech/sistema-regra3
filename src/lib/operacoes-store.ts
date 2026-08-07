// Acesso ao banco do módulo OPERAÇÕES (schema calendario, tabelas operacao_*).
//
// Espelha a mecânica de Ações de Vendas: o admin padroniza blocos/ações por
// TIPO de evento (operacao_templates) e cada operação criada pelo usuário
// instancia esse pacote em operacao_acoes, com prazos contados para trás a
// partir da data do evento.
//
// Nada aqui toca o CRM: o cliente é texto livre com sugestões por buffet
// (operacao_clientes). O responsável casa por NOME com a equipe (members),
// igual às ações de campanha.
import { format, parseISO, subDays } from 'date-fns';
import { cal } from '@/integrations/supabase/client';

export type StatusAcao = 'Pendente' | 'Iniciado' | 'Concluído';

export interface OperacaoTipo {
  key: string;
  label: string;
  /** Cor da borda do card e das etiquetas (definida pelo admin). */
  color: string;
  sort_order: number;
  active: boolean;
}

/** Cor de fallback quando o tipo sumiu ou ainda não carregou. */
export const COR_TIPO_PADRAO = '#7D6B57';

/**
 * Paleta da marca Regra 3 — os mesmos tons das categorias do Calendário
 * (dourado, petróleo, terracota) e variações que convivem com eles. Nada de
 * azul/roxo de biblioteca: o sistema inteiro é terroso.
 */
export const CORES_SUGERIDAS = [
  '#C8912E', // dourado (marca)
  '#8A6420', // dourado escuro
  '#B26E4A', // terracota (marca)
  '#8C5638', // terracota escura
  '#3E7C86', // petróleo (marca)
  '#2C5B63', // petróleo escuro
  '#6B7F5E', // sálvia
  '#9E5B4E', // telha
  '#7D6B57', // areia escura
  '#4B5563', // grafite
];

export interface Operacao {
  id: string;
  user_id: string;
  name: string;
  event_date: string;
  tipo_key: string;
  cliente_nome: string;
  titulo_negocio: string;
  convidados: number | null;
  valor_proposta: number | null;
  local_evento: string;
  responsible: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface OperacaoAcao {
  id: string;
  operacao_id: string;
  user_id: string;
  bloco: string;
  what_to_do: string;
  days_to_delivery: number | null;
  delivery_date: string | null;
  status: StatusAcao;
  responsible: string;
  notes: string;
  sort_order: number;
  is_user_created: boolean;
  /** false = ação do método travada pelo admin (texto não editável pelo buffet). */
  editable: boolean;
  /** Ação escondida pelo buffet: some da fila de Próximas Ações e do andamento. */
  hidden: boolean;
}

export interface OperacaoTemplate {
  id: string;
  tipo_key: string;
  bloco: string;
  what_to_do: string;
  days_to_delivery: number | null;
  sort_order: number;
  editable: boolean;
}

// Prazo da ação: N dias antes da data do evento.
export function dataDaAcao(eventDate: string, daysToDelivery: number): string {
  return format(subDays(parseISO(eventDate), daysToDelivery), 'yyyy-MM-dd');
}

/* eslint-disable @typescript-eslint/no-explicit-any */
// As tabelas operacao_* ainda não estão nos tipos gerados; o cast é local.
const t = (nome: string) => cal().from(nome as never) as any;

// ── Tipos de evento ───────────────────────────────────────────────────────

export async function getTipos(somenteAtivos = true): Promise<OperacaoTipo[]> {
  let q = t('operacao_tipos').select('*').order('sort_order', { ascending: true });
  if (somenteAtivos) q = q.eq('active', true);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as OperacaoTipo[];
}

export function slugTipo(label: string): string {
  return label
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'tipo';
}

export async function addTipo(label: string): Promise<OperacaoTipo> {
  const existentes = await getTipos(false);
  const base = slugTipo(label);
  let key = base;
  let n = 2;
  while (existentes.some((x) => x.key === key)) key = `${base}-${n++}`;
  const maxOrder = Math.max(0, ...existentes.map((x) => x.sort_order));
  // Cor: a próxima da paleta que ninguém está usando (evita dois tipos iguais).
  const usadas = new Set(existentes.map((x) => x.color));
  const cor = CORES_SUGERIDAS.find((c) => !usadas.has(c)) ?? COR_TIPO_PADRAO;
  const { data, error } = await t('operacao_tipos')
    .insert({ key, label: label.trim(), color: cor, sort_order: maxOrder + 10 })
    .select()
    .single();
  if (error) throw error;
  return data as OperacaoTipo;
}

export async function updateTipo(
  key: string,
  patch: Partial<Pick<OperacaoTipo, 'label' | 'active' | 'sort_order' | 'color'>>,
): Promise<void> {
  const { error } = await t('operacao_tipos').update(patch).eq('key', key);
  if (error) throw error;
}

/** Excluir tipo: os templates dele caem juntos (cascade); operações existentes seguram (FK). */
export async function deleteTipo(key: string): Promise<void> {
  const { error } = await t('operacao_tipos').delete().eq('key', key);
  if (error) {
    if ((error as { code?: string }).code === '23503') {
      throw new Error('Há operações cadastradas com esse tipo. Desative-o em vez de excluir.');
    }
    throw error;
  }
}

// ── Operações ─────────────────────────────────────────────────────────────

/**
 * Operações visíveis. O RLS já isola por buffet — o `userId` existe para o
 * ADMIN, que enxerga todos e precisa escolher de quem quer ver (mesma lógica
 * do calendário de campanhas).
 */
export async function getOperacoes(userId?: string | null): Promise<Operacao[]> {
  let q = t('operacoes').select('*').order('event_date', { ascending: true });
  if (userId) q = q.eq('user_id', userId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as Operacao[];
}

export async function getOperacao(id: string): Promise<Operacao | null> {
  const { data, error } = await t('operacoes').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return (data as Operacao) ?? null;
}

export type OperacaoInsert = Omit<Operacao, 'id' | 'created_at' | 'updated_at'>;

export async function criarOperacao(payload: OperacaoInsert): Promise<Operacao> {
  const { data, error } = await t('operacoes').insert(payload).select().single();
  if (error) throw error;
  const op = data as Operacao;
  await instanciarTemplates(op);
  await registrarCliente(op.user_id, op.cliente_nome);
  return op;
}

export async function updateOperacao(id: string, patch: Partial<OperacaoInsert>): Promise<Operacao> {
  const { data, error } = await t('operacoes').update(patch).eq('id', id).select().single();
  if (error) throw error;
  const op = data as Operacao;
  // Data mudou → os prazos derivados de "dias antes" andam juntos (as ações
  // com data escolhida à mão, sem days_to_delivery, ficam como estão).
  if (patch.event_date) {
    const acoes = await getAcoesDaOperacao(id);
    const updates = acoes
      .filter((a) => a.days_to_delivery !== null)
      .map((a) => ({ id: a.id, delivery_date: dataDaAcao(op.event_date, a.days_to_delivery!) }));
    for (const u of updates) {
      const { error: e } = await t('operacao_acoes').update({ delivery_date: u.delivery_date }).eq('id', u.id);
      if (e) throw e;
    }
  }
  if (patch.cliente_nome) await registrarCliente(op.user_id, op.cliente_nome);
  return op;
}

export async function deleteOperacao(id: string): Promise<void> {
  const { error } = await t('operacoes').delete().eq('id', id);
  if (error) throw error;
}

// ── Clientes (sugestões; não é o CRM) ─────────────────────────────────────

export async function getClientesSugestoes(ownerId?: string | null): Promise<string[]> {
  let q = t('operacao_clientes').select('nome').order('nome');
  // Admin enxerga todos os buffets: sem recorte, sugeriria cliente de outro.
  if (ownerId) q = q.eq('owner_id', ownerId);
  const { data, error } = await q;
  if (error) throw error;
  return ((data ?? []) as Array<{ nome: string }>).map((c) => c.nome);
}

async function registrarCliente(ownerId: string, nome: string): Promise<void> {
  const limpo = nome.trim();
  if (!limpo) return;
  // Conflito = o nome já existe para o buffet; não é erro.
  const { error } = await t('operacao_clientes')
    .upsert({ owner_id: ownerId, nome: limpo }, { onConflict: 'owner_id,nome', ignoreDuplicates: true });
  if (error) throw error;
}

// ── Ações ─────────────────────────────────────────────────────────────────

export async function getAcoesDaOperacao(operacaoId: string): Promise<OperacaoAcao[]> {
  const { data, error } = await t('operacao_acoes')
    .select('*')
    .eq('operacao_id', operacaoId)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as OperacaoAcao[];
}

/** Todas as ações visíveis (RLS escopa) — Próximas Ações e barras de andamento.
 *  `userId` recorta por buffet, para o admin escolher de quem ver. */
export async function getTodasAcoes(userId?: string | null): Promise<OperacaoAcao[]> {
  let q = t('operacao_acoes')
    .select('*')
    .order('delivery_date', { ascending: true, nullsFirst: false });
  if (userId) q = q.eq('user_id', userId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as OperacaoAcao[];
}

export async function addAcao(
  a: Omit<OperacaoAcao, 'id' | 'sort_order' | 'editable' | 'hidden'>
    & { sort_order?: number; editable?: boolean; hidden?: boolean },
): Promise<OperacaoAcao> {
  // Ação criada pelo buffet é dele: nasce editável. Travar é decisão do admin,
  // e só vale para o que vem do padrão do tipo.
  const { data, error } = await t('operacao_acoes')
    .insert({ editable: true, hidden: false, ...a })
    .select().single();
  if (error) throw error;
  return data as OperacaoAcao;
}

export async function updateAcao(id: string, patch: Partial<OperacaoAcao>): Promise<void> {
  const { error } = await t('operacao_acoes').update(patch).eq('id', id);
  if (error) throw error;
}

export async function deleteAcao(id: string): Promise<void> {
  const { error } = await t('operacao_acoes').delete().eq('id', id);
  if (error) throw error;
}

/** Esconde (ou mostra) o bloco inteiro de uma operação, de uma vez. */
export async function ocultarBloco(operacaoId: string, bloco: string, oculto: boolean): Promise<void> {
  const { error } = await t('operacao_acoes')
    .update({ hidden: oculto })
    .eq('operacao_id', operacaoId)
    .eq('bloco', bloco);
  if (error) throw error;
}

// ── Templates (admin) ─────────────────────────────────────────────────────

export async function getTemplates(tipoKey: string): Promise<OperacaoTemplate[]> {
  const { data, error } = await t('operacao_templates')
    .select('*')
    .eq('tipo_key', tipoKey)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as OperacaoTemplate[];
}

/** Quantas ações padrão cada tipo tem (mostrado na lista de tipos do admin). */
export async function getTemplateCountsPorTipo(): Promise<Record<string, number>> {
  const { data, error } = await t('operacao_templates').select('tipo_key');
  if (error) throw error;
  const mapa: Record<string, number> = {};
  ((data ?? []) as Array<{ tipo_key: string }>).forEach((r) => {
    mapa[r.tipo_key] = (mapa[r.tipo_key] ?? 0) + 1;
  });
  return mapa;
}

export async function addTemplate(tpl: Omit<OperacaoTemplate, 'id' | 'editable'> & { editable?: boolean }): Promise<void> {
  const { error } = await t('operacao_templates').insert({ editable: true, ...tpl });
  if (error) throw error;
}

/** Reordena as etapas (blocos) trocando as faixas de sort_order das ações. */
export async function moverBloco(
  itens: Array<{ id: string; bloco: string; sort_order: number }>,
  bloco: string,
  direcao: -1 | 1,
  tabela: 'operacao_templates' | 'operacao_acoes',
): Promise<void> {
  const ordenados = [...itens].sort((a, b) => a.sort_order - b.sort_order);
  const nomes: string[] = [];
  ordenados.forEach((x) => { if (!nomes.includes(x.bloco)) nomes.push(x.bloco); });
  const i = nomes.indexOf(bloco);
  const j = i + direcao;
  if (i < 0 || j < 0 || j >= nomes.length) return;
  [nomes[i], nomes[j]] = [nomes[j], nomes[i]];

  // Renumera tudo na nova ordem dos blocos, mantendo a ordem interna de cada um.
  let n = 1;
  const novos: Array<{ id: string; sort_order: number }> = [];
  for (const nome of nomes) {
    for (const x of ordenados) if (x.bloco === nome) novos.push({ id: x.id, sort_order: n++ });
  }
  const mudou = novos.filter((x) => itens.find((o) => o.id === x.id)?.sort_order !== x.sort_order);
  for (const u of mudou) {
    const { error } = await t(tabela).update({ sort_order: u.sort_order }).eq('id', u.id);
    if (error) throw error;
  }
}

export async function updateTemplate(id: string, patch: Partial<OperacaoTemplate>): Promise<void> {
  const { error } = await t('operacao_templates').update(patch).eq('id', id);
  if (error) throw error;
}

export async function deleteTemplate(id: string): Promise<void> {
  const { error } = await t('operacao_templates').delete().eq('id', id);
  if (error) throw error;
}

export async function renameBloco(tipoKey: string, de: string, para: string): Promise<void> {
  const { error } = await t('operacao_templates').update({ bloco: para }).eq('tipo_key', tipoKey).eq('bloco', de);
  if (error) throw error;
}

export async function deleteBloco(tipoKey: string, bloco: string): Promise<void> {
  const { error } = await t('operacao_templates').delete().eq('tipo_key', tipoKey).eq('bloco', bloco);
  if (error) throw error;
}

// ── Instanciação: operação nova recebe o pacote do tipo ───────────────────

/**
 * Aplica o pacote do tipo ATUAL na operação, pulando o que já existe (mesmo
 * bloco + mesmo texto). Usado quando o tipo é trocado depois de criada: nada
 * do checklist em andamento é apagado, só entra o que falta.
 */
export async function aplicarPadraoDoTipo(operacaoId: string): Promise<number> {
  const op = await getOperacao(operacaoId);
  if (!op) throw new Error('Operação não encontrada');
  const [pack, atuais] = await Promise.all([getTemplates(op.tipo_key), getAcoesDaOperacao(operacaoId)]);
  const jaTem = new Set(atuais.map((a) => `${a.bloco}||${a.what_to_do}`));
  const novas = pack.filter((p) => !jaTem.has(`${p.bloco}||${p.what_to_do}`));
  if (novas.length === 0) return 0;
  const base = Math.max(0, ...atuais.map((a) => a.sort_order));
  const linhas = novas.map((p, i) => ({
    operacao_id: op.id,
    user_id: op.user_id,
    bloco: p.bloco,
    what_to_do: p.what_to_do,
    days_to_delivery: p.days_to_delivery,
    delivery_date: p.days_to_delivery !== null ? dataDaAcao(op.event_date, p.days_to_delivery) : null,
    status: 'Pendente',
    editable: p.editable,
    hidden: false,
    sort_order: base + (i + 1) * 10,
    is_user_created: false,
  }));
  const { error } = await t('operacao_acoes').insert(linhas);
  if (error) throw error;
  return linhas.length;
}

async function instanciarTemplates(op: Operacao): Promise<number> {
  const pack = await getTemplates(op.tipo_key);
  if (pack.length === 0) return 0;
  const linhas = pack.map((p, i) => ({
    operacao_id: op.id,
    user_id: op.user_id,
    bloco: p.bloco,
    what_to_do: p.what_to_do,
    days_to_delivery: p.days_to_delivery,
    delivery_date: p.days_to_delivery !== null ? dataDaAcao(op.event_date, p.days_to_delivery) : null,
    status: 'Pendente',
    editable: p.editable,
    sort_order: p.sort_order || (i + 1) * 10,
    is_user_created: false,
  }));
  const { error } = await t('operacao_acoes').insert(linhas);
  if (error) throw error;
  return linhas.length;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

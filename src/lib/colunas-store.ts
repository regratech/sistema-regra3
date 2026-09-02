// Colunas personalizadas das tabelas de ações (etapas).
//
// O admin define a coluna (nome, tipo, opções, em quais etapas aparece) e ela
// vale para todos os buffets. O VALOR de cada ação vive no jsonb
// `campos_extras` da própria ação — herda o RLS da linha, então quem pode
// editar a ação pode editar o valor.
import { cal } from '@/integrations/supabase/client';

export type TipoColuna = 'texto' | 'numero' | 'data' | 'sim_nao' | 'dropdown' | 'sistema';
export type EscopoColuna = 'campanha' | 'operacao' | 'ambos';

/** Colunas nativas da tabela — cada uma tem seu controle próprio na tela. */
export type ChaveSistema = 'what_to_do' | 'responsavel' | 'dias' | 'data' | 'status';

export const TIPOS_COLUNA: { value: TipoColuna; label: string }[] = [
  { value: 'texto',    label: 'Texto' },
  { value: 'numero',   label: 'Número' },
  { value: 'data',     label: 'Data' },
  { value: 'sim_nao',  label: 'Sim / Não' },
  { value: 'dropdown', label: 'Lista de opções (dropdown)' },
];

export const ESCOPOS_COLUNA: { value: EscopoColuna; label: string }[] = [
  { value: 'campanha', label: 'Calendário' },
  { value: 'operacao', label: 'Operação' },
  { value: 'ambos',    label: 'Ambos' },
];

export interface ColunaPersonalizada {
  id: string;
  label: string;
  tipo: TipoColuna;
  opcoes: string[];
  escopo: EscopoColuna;
  /** Nomes das etapas (blocos) onde a coluna aparece. Vazio nas do sistema. */
  etapas: string[];
  sort_order: number;
  active: boolean;
  /** Coluna nativa da tabela: reordenável, mas não editável nem excluível. */
  sistema: boolean;
  /** Qual controle nativo renderizar. Nulo nas criadas pelo admin. */
  chave: ChaveSistema | null;
}

/** Valor gravado por ação: { coluna_id: valor }. */
export type CamposExtras = Record<string, string | number | boolean | null>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const t = () => cal().from('acao_colunas' as never) as any;

export async function listarColunas(incluirInativas = false): Promise<ColunaPersonalizada[]> {
  let q = t().select('*').order('sort_order').order('created_at');
  if (!incluirInativas) q = q.eq('active', true);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as ColunaPersonalizada[];
}

export async function criarColuna(
  c: Omit<ColunaPersonalizada, 'id' | 'sort_order' | 'active' | 'sistema' | 'chave'>,
): Promise<ColunaPersonalizada> {
  const existentes = await listarColunas(true);
  const ultima = Math.max(0, ...existentes.map((x) => x.sort_order));
  const { data, error } = await t()
    .insert({ ...c, sort_order: ultima + 10 })
    .select().single();
  if (error) throw error;
  return data as ColunaPersonalizada;
}

export async function atualizarColuna(
  id: string,
  patch: Partial<Omit<ColunaPersonalizada, 'id'>>,
): Promise<void> {
  const { error } = await t().update(patch).eq('id', id);
  if (error) throw error;
}

export async function excluirColuna(id: string): Promise<void> {
  const { error } = await t().delete().eq('id', id);
  if (error) throw error;
}

/**
 * Grava a ordem das colunas — é ela que decide a sequência na tabela de ações.
 *
 * Mesma mecânica da ordem dos blocos de etapa: a lista chega já reordenada e
 * cada linha recebe sua posição. Um update por coluna porque são poucas (o
 * admin não cria dezenas) e assim cada uma passa pela policy individualmente.
 */
export async function salvarOrdemDasColunas(
  ordens: Array<{ id: string; ordem: number }>,
): Promise<void> {
  const erros = await Promise.all(
    ordens.map(async ({ id, ordem }) => {
      const { error } = await t().update({ sort_order: ordem }).eq('id', id);
      return error;
    }),
  );
  const falhou = erros.find(Boolean);
  if (falhou) throw falhou;
}

// ── Catálogo de etapas ────────────────────────────────────────────────────

/**
 * Etapas que existem de fato em cada módulo, para o admin escolher de uma lista
 * em vez de digitar (e errar) o nome.
 *
 * Vem de DUAS fontes por módulo: o padrão do método (templates) e o que os
 * buffets já usam nas ações. Um bloco criado à mão por um buffet não está no
 * template, mas é uma etapa real — e é justamente onde uma coluna nova pode
 * fazer falta.
 */
export async function listarEtapas(escopo: 'campanha' | 'operacao'): Promise<string[]> {
  const [tpl, uso] = escopo === 'campanha'
    ? [
        cal().from('action_templates').select('category_key'),
        cal().from('actions').select('category_key'),
      ]
    : [
        cal().from('operacao_templates' as never).select('bloco'),
        cal().from('operacao_acoes' as never).select('bloco'),
      ];

  const [a, b] = await Promise.all([tpl, uso]);
  const campo = escopo === 'campanha' ? 'category_key' : 'bloco';
  const nomes = [...(a.data ?? []), ...(b.data ?? [])]
    .map((r) => String((r as Record<string, unknown>)[campo] ?? '').trim())
    .filter(Boolean);

  // Deduplica ignorando acento/caixa, mas devolve a grafia original.
  const vistos = new Map<string, string>();
  nomes.forEach((n) => { if (!vistos.has(normalizar(n))) vistos.set(normalizar(n), n); });
  return [...vistos.values()].sort((x, y) => x.localeCompare(y, 'pt-BR'));
}

// ── Casamento coluna ↔ etapa ──────────────────────────────────────────────

/** Compara nomes de etapa ignorando acento, caixa e espaço extra — o título do
 *  bloco é texto livre, e "Pré-Produção" e "pre-producao" são a mesma etapa. */
const normalizar = (s: string) =>
  s.trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');

/**
 * As colunas da tabela de uma etapa, JÁ NA ORDEM — nativas e personalizadas
 * misturadas, porque a ordem é do catálogo inteiro.
 *
 * Coluna do sistema aparece em toda etapa; personalizada só onde o admin
 * marcou. `listarColunas` já devolve ordenado por sort_order, então aqui basta
 * filtrar sem reordenar.
 */
export function colunasDaEtapa(
  colunas: ColunaPersonalizada[],
  escopo: 'campanha' | 'operacao',
  etapa: string,
): ColunaPersonalizada[] {
  const alvo = normalizar(etapa);
  return colunas.filter((c) => {
    if (!c.active) return false;
    if (c.sistema) return true;
    if (c.escopo !== 'ambos' && c.escopo !== escopo) return false;
    return c.etapas.some((e) => normalizar(e) === alvo);
  });
}

/** Só as personalizadas — para telas que ainda tratam as nativas à parte. */
export const soPersonalizadas = (colunas: ColunaPersonalizada[]) =>
  colunas.filter((c) => !c.sistema);

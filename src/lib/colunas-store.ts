// Colunas personalizadas das tabelas de ações (etapas).
//
// O admin define a coluna (nome, tipo, opções, em quais etapas aparece) e ela
// vale para todos os buffets. O VALOR de cada ação vive no jsonb
// `campos_extras` da própria ação — herda o RLS da linha, então quem pode
// editar a ação pode editar o valor.
//
// Dois alcances:
//   GLOBAL — criada no botão "Colunas" das telas de evento/operação. Prende-se
//     ao NOME do bloco: marcar "Posts" põe a coluna no bloco Posts de todas as
//     campanhas, porque todas têm um bloco Posts.
//   DE UM EVENTO — criada dentro de "Editar ações de vendas" (numa campanha do
//     catálogo) ou de "Editar ações de eventos" (num tipo de evento). Só aparece
//     nas tabelas daquele evento, nos blocos escolhidos ou em todos.
//   DE UM PACOTE — criada na aba "Ações padrão" (categoria + subcategoria).
//     Aparece em todo evento dessa categoria e subcategoria.
import { cal } from '@/integrations/supabase/client';

export type TipoColuna = 'texto' | 'numero' | 'data' | 'sim_nao' | 'dropdown' | 'sistema';
export type EscopoColuna = 'campanha' | 'operacao' | 'ambos';

/** Colunas nativas da tabela — cada uma tem seu controle próprio na tela. */
export type ChaveSistema = 'what_to_do' | 'responsavel' | 'dias' | 'data' | 'status';

export const TIPOS_COLUNA: { value: TipoColuna; label: string }[] = [
  { value: 'texto',    label: 'Texto' },
  { value: 'numero',   label: 'Número' },
  { value: 'data',     label: 'Data' },
  { value: 'sim_nao',  label: 'Sim / não' },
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
  /** Coluna de UMA campanha do catálogo. Nulo = não é de um evento só. */
  suggested_event_id: string | null;
  /** Coluna de UM tipo de evento das operações. Nulo = não é de um tipo só. */
  operacao_tipo_key: string | null;
  /** Coluna de UM pacote de Ações padrão: categoria + subcategoria (sempre as duas). */
  pacote_categoria: string | null;
  pacote_subcategoria: string | null;
  /**
   * Coluna de UM evento de UM buffet (a linha de `calendario.events`).
   *
   * É o dono mais estreito que existe: os outros alcançam todo mundo que tem
   * aquela campanha, aquele pacote ou aquele tipo. Este é o "só para este
   * cliente" — o buffet vem junto porque o evento já é a cópia dele.
   */
  evento_id: string | null;
  /**
   * Vale em TODOS os blocos do evento — inclusive nos criados depois. Por isso
   * é uma marca, e não a lista dos blocos de hoje copiada em `etapas`.
   */
  todas_etapas: boolean;
  /**
   * Exigida no formulário de nova ação? Falso só nas colunas que se preenchem
   * DEPOIS da ação acontecer ("Resultado / próximo passo" da degustação).
   * Ausente vale como verdadeiro, que é a regra de sempre.
   */
  obrigatoria?: boolean;
}

/** Valor gravado por ação: { coluna_id: valor }. */
export type CamposExtras = Record<string, string | number | boolean | null>;

/**
 * O evento em cuja tabela a coluna está sendo desenhada. É o que separa a
 * coluna "de um evento só" das outras: sem contexto, ela não aparece — antes
 * esconder do que vazar para o evento errado.
 */
export type ContextoDoEvento = {
  sugestaoId?: string | null;
  tipoKey?: string | null;
  /** Categoria e subcategoria do evento: decidem as colunas de pacote. */
  categoria?: string | null;
  subcategoria?: string | null;
  /** A linha de `calendario.events` aberta: decide as colunas de um buffet só. */
  eventoId?: string | null;
};

/** O evento dono de uma coluna criada dentro de "Editar ações". */
export type EventoDaColuna =
  | { modulo: 'campanha'; sugestaoId: string; nome: string; blocos: string[] }
  | { modulo: 'operacao'; tipoKey: string; nome: string; blocos: string[] }
  | { modulo: 'pacote'; categoria: string; subcategoria: string; nome: string; blocos: string[] }
  /** O evento de um buffet, aberto no calendário dele. */
  | { modulo: 'buffet'; eventoId: string; nome: string; blocos: string[] };

/** O que se escolhe ao criar — o resto (ordem, ativa, sistema) é do banco. */
export type NovaColuna =
  Pick<ColunaPersonalizada, 'label' | 'tipo' | 'opcoes' | 'escopo' | 'etapas'>
  & Partial<Pick<ColunaPersonalizada,
    'suggested_event_id' | 'operacao_tipo_key' | 'pacote_categoria' | 'pacote_subcategoria'
    | 'evento_id' | 'todas_etapas'>>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const t = () => cal().from('acao_colunas' as never) as any;

export async function listarColunas(incluirInativas = false): Promise<ColunaPersonalizada[]> {
  let q = t().select('*').order('sort_order').order('created_at');
  if (!incluirInativas) q = q.eq('active', true);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as ColunaPersonalizada[];
}

export async function criarColuna(c: NovaColuna): Promise<ColunaPersonalizada> {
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
 * O texto da confirmação de excluir: diz de ONDE a coluna some, pelo dono
 * dela. Excluir a coluna de um pacote mexe em todo evento que usa o pacote, e
 * quem clica no cabeçalho de um evento precisa saber disso antes.
 */
export function oQueSomeAoExcluir(c: Pick<ColunaPersonalizada,
  'label' | 'evento_id' | 'suggested_event_id' | 'operacao_tipo_key' | 'pacote_categoria' | 'pacote_subcategoria'>): string {
  const onde = c.evento_id
    ? 'some da tabela deste evento, só neste buffet'
    : c.suggested_event_id
      ? 'some deste evento no calendário de todos os buffets'
      : c.pacote_categoria
        ? `some de todos os eventos e operações do pacote ${c.pacote_categoria} / ${c.pacote_subcategoria}`
        : c.operacao_tipo_key
          ? 'some de todas as operações deste tipo'
          : 'some das tabelas de todos os buffets';
  return `"${c.label}" ${onde}. Os valores já preenchidos deixam de aparecer. Para esconder sem perder nada, desative em vez de excluir.`;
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

/** A coluna tem dono (campanha, tipo de operação, pacote ou evento de um buffet)? */
export const colunaDeUmEvento = (
  c: Pick<ColunaPersonalizada, 'suggested_event_id' | 'operacao_tipo_key' | 'pacote_categoria' | 'evento_id'>,
) => !!c.suggested_event_id || !!c.operacao_tipo_key || !!c.pacote_categoria || !!c.evento_id;

// ── De quem é a coluna (a lista da janela "Colunas personalizadas") ────────

export type DonoDaColuna = 'todas' | 'pacote' | 'sugestao' | 'operacao' | 'buffet';

/** O grupo da coluna na lista: quem é o dono e qual é (a chave junta as do mesmo dono). */
export interface GrupoDaColuna {
  dono: DonoDaColuna;
  /** Igual para as colunas do mesmo pacote, evento ou tipo. */
  chave: string;
  /** O id ou a chave do dono, para achar o nome dele. */
  ref: string | null;
}

/**
 * Antes a lista era uma fila só, com "Só num pacote" nas colunas de pacote: as
 * da degustação individual e as da coletiva ficavam lado a lado, com o mesmo
 * nome, e não dava para saber qual era de qual (pedido do dono, 06/10/2026).
 */
export function grupoDaColuna(c: Pick<ColunaPersonalizada,
  'sistema' | 'evento_id' | 'suggested_event_id' | 'operacao_tipo_key' | 'pacote_categoria' | 'pacote_subcategoria'>): GrupoDaColuna {
  if (c.sistema) return { dono: 'todas', chave: 'todas', ref: null };
  if (c.evento_id) return { dono: 'buffet', chave: `buffet|${c.evento_id}`, ref: c.evento_id };
  if (c.suggested_event_id) return { dono: 'sugestao', chave: `sugestao|${c.suggested_event_id}`, ref: c.suggested_event_id };
  if (c.pacote_categoria) {
    return { dono: 'pacote', chave: `pacote|${c.pacote_categoria}|${c.pacote_subcategoria ?? ''}`, ref: null };
  }
  if (c.operacao_tipo_key) return { dono: 'operacao', chave: `operacao|${c.operacao_tipo_key}`, ref: c.operacao_tipo_key };
  return { dono: 'todas', chave: 'todas', ref: null };
}

/** A ordem dos grupos na lista: o que vale para todos primeiro, o mais estreito por último. */
export const ORDEM_DOS_DONOS: DonoDaColuna[] = ['todas', 'pacote', 'sugestao', 'operacao', 'buffet'];

/** Nome dos eventos de um buffet (as colunas "só para este buffet"), para o título do grupo. */
export async function nomesDosEventos(ids: readonly string[]): Promise<Record<string, { nome: string; data: string | null }>> {
  if (ids.length === 0) return {};
  const { data, error } = await cal().from('events').select('id, name, event_date').in('id', [...ids]);
  if (error) throw error;
  const mapa: Record<string, { nome: string; data: string | null }> = {};
  for (const e of (data ?? []) as Array<{ id: string; name: string; event_date: string | null }>) {
    mapa[e.id] = { nome: e.name, data: e.event_date };
  }
  return mapa;
}

/**
 * As colunas da tabela de uma etapa, JÁ NA ORDEM — nativas e personalizadas
 * misturadas, porque a ordem é do catálogo inteiro.
 *
 * Coluna do sistema aparece em toda etapa; personalizada só onde o admin
 * marcou. Coluna DE UM EVENTO só na tabela daquele evento: um bloco "Posts" em
 * outra campanha não a recebe, por mais que o nome bata — era exatamente isso
 * que a coluna global fazia e que a coluna por evento veio evitar.
 *
 * `listarColunas` já devolve ordenado por sort_order, então aqui basta filtrar.
 */
export function colunasDaEtapa(
  colunas: ColunaPersonalizada[],
  escopo: 'campanha' | 'operacao',
  etapa: string,
  contexto: ContextoDoEvento = {},
): ColunaPersonalizada[] {
  const alvo = normalizar(etapa);
  return colunas.filter((c) => {
    if (!c.active) return false;
    if (!colunaValeNoEvento(c, escopo, contexto)) return false;
    if (c.sistema || c.todas_etapas) return true;
    return c.etapas.some((e) => normalizar(e) === alvo);
  });
}

/**
 * A coluna pode aparecer nas tabelas DESTE evento (ou operação)? Sem olhar a
 * etapa nem se está ligada: é a pergunta da janela "Colunas" aberta dentro de
 * um evento, que mostrava o catálogo inteiro (as colunas das degustações num
 * evento de datas comemorativas, caso de 06/10/2026).
 */
export function colunaValeNoEvento(
  c: ColunaPersonalizada,
  escopo: 'campanha' | 'operacao',
  contexto: ContextoDoEvento = {},
): boolean {
  if (c.sistema) return true;
  if (c.escopo !== 'ambos' && c.escopo !== escopo) return false;
  // Sem o contexto do evento a coluna de um evento só não aparece: é melhor
  // faltar numa tela esquecida do que aparecer na campanha errada.
  if (c.suggested_event_id && c.suggested_event_id !== (contexto.sugestaoId ?? null)) return false;
  if (c.operacao_tipo_key && c.operacao_tipo_key !== (contexto.tipoKey ?? null)) return false;
  if (c.pacote_categoria && (c.pacote_categoria !== (contexto.categoria ?? null)
    || c.pacote_subcategoria !== (contexto.subcategoria ?? null))) return false;
  // Coluna de um buffet: só na tabela daquele evento dele, e de mais nenhum.
  if (c.evento_id && c.evento_id !== (contexto.eventoId ?? null)) return false;
  return true;
}

/** As colunas criadas dentro de um evento (ativas ou não), para gerenciá-las ali. */
export function colunasDoEvento(colunas: ColunaPersonalizada[], ev: EventoDaColuna): ColunaPersonalizada[] {
  return colunas.filter((c) => {
    if (c.sistema) return false;
    if (ev.modulo === 'campanha') return c.suggested_event_id === ev.sugestaoId;
    if (ev.modulo === 'operacao') return c.operacao_tipo_key === ev.tipoKey;
    if (ev.modulo === 'buffet') return c.evento_id === ev.eventoId;
    return c.pacote_categoria === ev.categoria && c.pacote_subcategoria === ev.subcategoria;
  });
}

/**
 * Bloco renomeado dentro de um evento: quais colunas DESTE evento estavam
 * marcadas nele (e ainda não conhecem o nome novo). Decisão pura, testável.
 *
 * Colunas em "todos os blocos" não entram: já valem em qualquer nome.
 */
export function colunasParaRenomear(
  colunas: ColunaPersonalizada[],
  dono: ContextoDoEvento,
  antigo: string,
  novo: string,
): ColunaPersonalizada[] {
  const de = normalizar(antigo), para = normalizar(novo);
  return colunas.filter((c) =>
    !c.sistema && !c.todas_etapas
    && ((!!dono.sugestaoId && c.suggested_event_id === dono.sugestaoId)
      || (!!dono.tipoKey && c.operacao_tipo_key === dono.tipoKey)
      || (!!dono.eventoId && c.evento_id === dono.eventoId)
      || (!!dono.categoria && c.pacote_categoria === dono.categoria
        && c.pacote_subcategoria === (dono.subcategoria ?? null)))
    && c.etapas.some((e) => normalizar(e) === de)
    && !c.etapas.some((e) => normalizar(e) === para));
}

/**
 * Grava o nome novo nas colunas do evento marcadas no bloco renomeado.
 *
 * O nome ANTIGO FICA: renomear no catálogo não mexe nas cópias que os buffets
 * já receberam, e nelas o bloco segue com o nome antigo — a coluna tem de
 * continuar aparecendo lá também. Sem isto, a coluna sumia do bloco renomeado
 * e de tudo que fosse publicado depois.
 */
export async function renomearEtapaNasColunasDoEvento(
  dono: ContextoDoEvento,
  antigo: string,
  novo: string,
): Promise<number> {
  const alvos = colunasParaRenomear(await listarColunas(true), dono, antigo, novo);
  await Promise.all(alvos.map((c) => atualizarColuna(c.id, { etapas: [...c.etapas, novo] })));
  return alvos.length;
}

/**
 * O `campos_extras` com o valor desta coluna trocado — usado no valor PADRÃO
 * que o pacote de Ações padrão guarda para cada ação.
 *
 * Vazio (nulo ou texto em branco) SAI do objeto em vez de virar `null`: no
 * pacote, "sem padrão" é não ter a chave. O gatilho do banco copia o objeto
 * inteiro para a ação nova, e uma chave com `null` chegaria ao evento como um
 * valor apagado de propósito.
 */
export function comValor(
  campos: CamposExtras | null | undefined,
  colunaId: string,
  valor: unknown,
): CamposExtras {
  const novo: CamposExtras = { ...(campos ?? {}) };
  const vazio = valor === null || valor === undefined
    || (typeof valor === 'string' && valor.trim() === '');
  if (vazio) delete novo[colunaId];
  else novo[colunaId] = valor as string | number | boolean;
  return novo;
}

/** Só as personalizadas — para telas que ainda tratam as nativas à parte. */
export const soPersonalizadas = (colunas: ColunaPersonalizada[]) =>
  colunas.filter((c) => !c.sistema);

/**
 * O campo desta coluna está preenchido? (formulário de nova ação)
 *
 * Duas exceções, e as duas pelo mesmo motivo — "obrigatório" não pode virar
 * "clique aqui para conseguir salvar":
 *   STATUS já nasce em "Pendente"; é uma lista sem opção vazia.
 *   SIM / NÃO conta preenchido nas duas posições: um interruptor desligado é
 *     uma resposta, e exigir que ele fosse ligado seria exigir a resposta.
 */
export function campoPreenchido(coluna: ColunaPersonalizada, valor: unknown): boolean {
  if (coluna.chave === 'status') return true;
  if (!coluna.sistema && coluna.tipo === 'sim_nao') return typeof valor === 'boolean';
  if (typeof valor === 'number') return Number.isFinite(valor);
  if (typeof valor === 'string') return valor.trim() !== '';
  return valor !== null && valor !== undefined;
}

/** A coluna é exigida no formulário de nova ação? (nativa sempre é) */
export const colunaObrigatoria = (coluna: ColunaPersonalizada): boolean =>
  coluna.sistema || coluna.obrigatoria !== false;

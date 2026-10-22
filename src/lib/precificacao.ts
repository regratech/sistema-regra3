// Precificação (14/10/2026): o preço do evento pela planilha "Construção de
// preço" da Regra 3, com as decisões da dona:
//   * imposto DENTRO do preço: o custo é dividido em cascata pela margem de
//     contribuição, pela comissão, por outros valores e pelo imposto;
//   * equipe arredondada para o mais próximo (o ROUND do Excel);
//   * louças e verba extra como porcentagem do CMV (9 e 2 para cada 18).
//
// Correções da planilha: quem come da equipe conta cada função uma vez
// (quantidade x diárias de todas), e a verba extra usa o CMV alvo e o %
// digitados. Funções puras: a tela e o teste usam as mesmas contas.
import { custoDaFicha, type ItemDaFicha, type Medida, type PrecoDeReferencia, type Produto, type Receita } from '@/lib/produtos';

// ── Tipos ───────────────────────────────────────────────────────────────────

export interface Percentuais {
  cmv_alvo_pct: number;
  equipe_alvo_pct: number;
  loucas_pct: number;
  extra_pct: number;
  margem_pct: number;
  comissao_pct: number;
  outros_pct: number;
  imposto_pct: number;
  despesas_fixas_pct: number;
  investimento_pct: number;
  /** Quanto se produz além dos convidados (10 = 1,1 por convidado). Multiplica a quantidade de cada prato. */
  producao_pct: number;
}

export type TipoDoOrcamento = 'simulacao' | 'proposta';

export const TIPOS_DO_ORCAMENTO: { value: TipoDoOrcamento; label: string }[] = [
  { value: 'simulacao', label: 'Simulação' },
  { value: 'proposta', label: 'Proposta' },
];

export interface Orcamento extends Percentuais {
  id: string | null;
  /** O número do orçamento no buffet (#12), dado pelo banco ao gravar. */
  codigo?: number | null;
  empresa_id: string | null;
  /** O negócio do funil. Com ele, o cliente é o do negócio. */
  lead_id: string | null;
  /** O cliente (sem negócio, o orçamento é só dele). */
  cliente_id: string | null;
  tipo: TipoDoOrcamento;
  nome: string;
  versao: number;
  convidados: number;
  data_evento: string | null;
  verba_bebida: number;
  verba_gelo: number;
  verba_descartaveis: number;
  alimentacao_equipe: number;
  degustacao: number;
  custo_total: number | null;
  preco_total: number | null;
  observacoes: string | null;
  atualizado_em?: string;
}

export interface ItemDoOrcamento {
  receita_id: string | null;
  nome: string;
  categoria: string;
  medida: Medida;
  /** Por convidado, na medida da receita (60 = 60 g). */
  porcao: number;
  fator_correcao: number;
  /** Reais por g, ml ou unidade. null = a receita está sem custo. */
  custo_unidade: number | null;
}

export interface FuncaoDaEquipe {
  funcao: string;
  /** 1 profissional a cada N convidados. null = quantidade fixa. */
  proporcao: number | null;
  /** A quantidade fixa (quando não há proporção). */
  quantidade: number | null;
  diarias: number;
  valor_diaria: number;
  /** Quem da equipe do buffet já está nesta função (crm_equipe.id). */
  pessoas?: string[];
}

// ── Padrões (os da planilha) ────────────────────────────────────────────────

export const PERCENTUAIS_PADRAO: Percentuais = {
  cmv_alvo_pct: 18,
  equipe_alvo_pct: 16,
  loucas_pct: 9,
  extra_pct: 2,
  margem_pct: 55,
  comissao_pct: 2,
  outros_pct: 0,
  imposto_pct: 18,
  despesas_fixas_pct: 25,
  investimento_pct: 5,
  // 22/10/2026, pedido da dona depois de comparar com o curso: em buffet se produz 1,1 por convidado.
  producao_pct: 10,
};

/**
 * Referências por convidado para bebida, gelo e descartáveis: só aparecem na
 * tela como sugestão (as verbas nascem zeradas, pedido da dona de 16/10/2026).
 */
export const REFERENCIA_DAS_VERBAS = {
  bebida: 'R$ 3,00 a R$ 3,50 por convidado (água, suco e refrigerante). Com cerveja sobe bastante.',
  gelo: 'R$ 1,50 a R$ 2,00 por convidado. Em coffee break, sem bebida alcoólica, bem menos.',
  descartaveis: 'R$ 1,00 a R$ 1,50 por convidado (embalagens, descartáveis e limpeza).',
} as const;

/** A equipe da planilha, com as proporções, diárias e valores dela. */
export const EQUIPE_PADRAO: FuncaoDaEquipe[] = [
  { funcao: 'Chef', proporcao: null, quantidade: 1, diarias: 1, valor_diaria: 250 },
  { funcao: 'Cozinheiro', proporcao: 50, quantidade: null, diarias: 1, valor_diaria: 120 },
  { funcao: 'Cozinheiro extra produção', proporcao: 50, quantidade: null, diarias: 1, valor_diaria: 120 },
  { funcao: 'Auxiliar de cozinha', proporcao: 100, quantidade: null, diarias: 1, valor_diaria: 180 },
  { funcao: 'Copeiro', proporcao: 120, quantidade: null, diarias: 1, valor_diaria: 200 },
  { funcao: 'Coordenador', proporcao: null, quantidade: 0, diarias: 1, valor_diaria: 500 },
  { funcao: 'Maître', proporcao: 150, quantidade: null, diarias: 1, valor_diaria: 250 },
  { funcao: 'Garçom', proporcao: 10, quantidade: null, diarias: 1, valor_diaria: 160 },
  { funcao: 'Cambuza', proporcao: 150, quantidade: null, diarias: 1, valor_diaria: 180 },
  { funcao: 'Garçom bilíngue', proporcao: null, quantidade: 0, diarias: 1, valor_diaria: 250 },
  { funcao: 'Bartender', proporcao: null, quantidade: 0, diarias: 1, valor_diaria: 300 },
];

// ── Padrões do orçamento do buffet (16/10/2026) ─────────────────────────────
// "Faz a janela padrões do orçamento": cada buffet grava as verbas por
// convidado, os outros custos e as referências da planilha com que o orçamento
// NOVO nasce (prec_padrao_orcamento). Margem e imposto ficam de fora: vêm dos
// Parâmetros do Financeiro, uma fonte só.

export interface PadraoDoOrcamento {
  verba_bebida: number;
  verba_gelo: number;
  verba_descartaveis: number;
  alimentacao_equipe: number;
  degustacao: number;
  comissao_pct: number;
  outros_pct: number;
  cmv_alvo_pct: number;
  loucas_pct: number;
  extra_pct: number;
  equipe_alvo_pct: number;
  despesas_fixas_pct: number;
  investimento_pct: number;
  producao_pct: number;
}

export const CAMPOS_DO_PADRAO = [
  'verba_bebida', 'verba_gelo', 'verba_descartaveis', 'alimentacao_equipe', 'degustacao',
  'comissao_pct', 'outros_pct', 'cmv_alvo_pct', 'loucas_pct', 'extra_pct', 'equipe_alvo_pct',
  'despesas_fixas_pct', 'investimento_pct', 'producao_pct',
] as const satisfies readonly (keyof PadraoDoOrcamento)[];

/**
 * O padrão da planilha da Regra 3 (o que vale sem padrão do buffet). As verbas
 * por convidado começam zeradas (pedido da dona, 16/10/2026: "por que tem valor
 * de bebida se não coloquei?"): só entram se o buffet puser, no orçamento ou nos
 * padrões do orçamento. A planilha usava 3 de bebida, 1,50 de gelo e 1 de descartáveis.
 */
export const PADRAO_DA_PLANILHA: PadraoDoOrcamento = {
  verba_bebida: 0,
  verba_gelo: 0,
  verba_descartaveis: 0,
  alimentacao_equipe: 0,
  degustacao: 0,
  comissao_pct: PERCENTUAIS_PADRAO.comissao_pct,
  outros_pct: PERCENTUAIS_PADRAO.outros_pct,
  cmv_alvo_pct: PERCENTUAIS_PADRAO.cmv_alvo_pct,
  loucas_pct: PERCENTUAIS_PADRAO.loucas_pct,
  extra_pct: PERCENTUAIS_PADRAO.extra_pct,
  equipe_alvo_pct: PERCENTUAIS_PADRAO.equipe_alvo_pct,
  despesas_fixas_pct: PERCENTUAIS_PADRAO.despesas_fixas_pct,
  investimento_pct: PERCENTUAIS_PADRAO.investimento_pct,
  producao_pct: PERCENTUAIS_PADRAO.producao_pct,
};

/** O padrão gravado por cima do da planilha (coluna nula = o da planilha). */
export const padraoEfetivo = (gravado?: Partial<Record<keyof PadraoDoOrcamento, number | null>> | null): PadraoDoOrcamento => {
  const p = { ...PADRAO_DA_PLANILHA };
  CAMPOS_DO_PADRAO.forEach((k) => {
    const v = gravado?.[k];
    if (v != null && Number.isFinite(v)) p[k] = v;
  });
  return p;
};

/** Os números do orçamento que viram o padrão do buffet. */
export const comoPadraoDoOrcamento = (o: Orcamento): PadraoDoOrcamento =>
  Object.fromEntries(CAMPOS_DO_PADRAO.map((k) => [k, o[k]])) as unknown as PadraoDoOrcamento;

/** O que impede gravar o padrão (os mesmos limites da tela do orçamento). */
export const camposErradosDoPadrao = (p: PadraoDoOrcamento): (keyof PadraoDoOrcamento)[] =>
  CAMPOS_DO_PADRAO.filter((k) => {
    const v = p[k];
    if (!Number.isFinite(v) || v < 0) return true;
    if (k === 'cmv_alvo_pct') return !(v > 0 && v < 100);
    return k.endsWith('_pct') && !(v < 100);
  });

export function orcamentoNovo(args: {
  empresaId: string | null;
  margemDoFinanceiro?: number | null;
  impostoDoFinanceiro?: number | null;
  /** A % da despesa fixa no faturamento líquido, do Financeiro do buffet. */
  despesasFixasDoFinanceiro?: number | null;
  /** Os padrões do orçamento do buffet (prec_padrao_orcamento). */
  padrao?: Partial<Record<keyof PadraoDoOrcamento, number | null>> | null;
}): Orcamento {
  const padrao = padraoEfetivo(args.padrao);
  // Margem e imposto do Financeiro do buffet, quando ele cadastrou; senão os
  // da planilha. 0 no Financeiro conta como "não cadastrado".
  const margem = args.margemDoFinanceiro && args.margemDoFinanceiro > 0 && args.margemDoFinanceiro < 100
    ? args.margemDoFinanceiro : PERCENTUAIS_PADRAO.margem_pct;
  const imposto = args.impostoDoFinanceiro && args.impostoDoFinanceiro > 0 && args.impostoDoFinanceiro < 100
    ? args.impostoDoFinanceiro : PERCENTUAIS_PADRAO.imposto_pct;
  // A despesa fixa: a conta do Financeiro; sem ela, o padrão do buffet (ou o 25 da planilha).
  const despesas = args.despesasFixasDoFinanceiro != null && args.despesasFixasDoFinanceiro > 0 && args.despesasFixasDoFinanceiro < 100
    ? Math.round(args.despesasFixasDoFinanceiro * 10) / 10 : padrao.despesas_fixas_pct;
  return {
    ...PERCENTUAIS_PADRAO,
    ...padrao,
    margem_pct: margem,
    imposto_pct: imposto,
    despesas_fixas_pct: despesas,
    id: null,
    empresa_id: args.empresaId,
    lead_id: null,
    cliente_id: null,
    tipo: 'simulacao',
    nome: '',
    versao: 1,
    convidados: 100,
    data_evento: null,
    custo_total: null,
    preco_total: null,
    observacoes: null,
  };
}

// ── A equipe do buffet ──────────────────────────────────────────────────────
// As diárias saem do cadastro Equipe do buffet (crm_equipe): para cada função,
// a MEDIANA da diária de quem faz aquela função (uma pessoa cara ou barata não
// puxa a média). A proporção por convidados continua sendo a da planilha: o
// cadastro não guarda isso.

export interface PessoaDaEquipe {
  /** Vem do cadastro; o cálculo das diárias não precisa dele. */
  id?: string;
  nome?: string;
  telefone?: string | null;
  funcoes: string[];
  diaria: number | null;
  /** A diária em cada função, quando muda (crm_equipe.diaria_por_funcao). */
  diaria_por_funcao?: Record<string, number> | null;
  ativo: boolean;
}
export interface DiariaDaFuncao { funcao: string; diaria: number; pessoas: number }

const chaveFuncao = (f: string) => f.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Funções da planilha que usam a diária de outra função do cadastro. */
const PARECIDAS: Record<string, string[]> = {
  'cozinheiro extra producao': ['cozinheiro'],
  'auxiliar de cozinha': ['auxiliar de producao', 'auxiliar', 'apoio'],
  'garcom bilingue': ['garcom'],
  'garcom': ['atendente'],
  'cambuza': ['copeiro'],
  chef: ['chef de cozinha', 'cozinheiro'],
};

const mediana = (v: number[]) => {
  const o = [...v].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
};

/** A diária de cada função, pela equipe ativa com diária. */
export function diariasDaEquipe(pessoas: PessoaDaEquipe[]): Map<string, DiariaDaFuncao> {
  const porFuncao = new Map<string, { nome: string; valores: number[] }>();
  pessoas.filter((p) => p.ativo).forEach((p) => {
    (p.funcoes ?? []).forEach((f) => {
      const k = chaveFuncao(f);
      // O que a pessoa cobra POR ESTA função (15/10/2026: "sempre o valor que
      // ele cobra por aquele serviço"). A diária única do cadastro antigo só
      // vale para quem faz uma coisa só.
      const propria = Number(p.diaria_por_funcao?.[f] ?? 0);
      const valor = propria > 0 ? propria : (p.funcoes ?? []).length === 1 ? Number(p.diaria ?? 0) : 0;
      if (!k || !(valor > 0)) return;
      const atual = porFuncao.get(k) ?? { nome: f.trim(), valores: [] };
      atual.valores.push(valor);
      porFuncao.set(k, atual);
    });
  });
  const mapa = new Map<string, DiariaDaFuncao>();
  porFuncao.forEach((v, k) => mapa.set(k, { funcao: v.nome, diaria: mediana(v.valores), pessoas: v.valores.length }));
  return mapa;
}

/** A diária da equipe para uma função do orçamento (ou uma parecida), ou null. */
export function diariaDaFuncao(funcao: string, mapa: Map<string, DiariaDaFuncao>): DiariaDaFuncao | null {
  const k = chaveFuncao(funcao);
  return mapa.get(k) ?? (PARECIDAS[k] ?? []).map((p) => mapa.get(p)).find(Boolean) ?? null;
}

/**
 * A função do cadastro da pessoa que é ESTA função do orçamento (só muda
 * acento e caixa), ou null se ela não faz. Sem as parecidas: para vincular
 * alguém, ele tem de ter a função na aba Equipe (pedido da dona, 15/10/2026).
 */
export function funcaoDaPessoa(p: PessoaDaEquipe, funcao: string): string | null {
  const k = chaveFuncao(funcao);
  if (!k) return null;
  return (p.funcoes ?? []).find((x) => chaveFuncao(x) === k) ?? null;
}

/**
 * O que a pessoa cobra por ESTA função ("sempre o valor que ele cobra por
 * aquele serviço"). A diária única do cadastro antigo só vale para quem faz
 * uma coisa só; com mais de uma função e sem o valor desta, é null.
 */
export function diariaDaPessoa(p: PessoaDaEquipe, funcao: string): number | null {
  const f = funcaoDaPessoa(p, funcao);
  if (!f) return null;
  const propria = Number(p.diaria_por_funcao?.[f] ?? 0);
  if (propria > 0) return propria;
  const unica = (p.funcoes ?? []).length === 1 ? Number(p.diaria ?? 0) : 0;
  return unica > 0 ? unica : null;
}

/** Quem pode entrar na função: ativo e com a função na aba Equipe. */
export const aptoParaFuncao = (p: PessoaDaEquipe, funcao: string) => p.ativo && !!funcaoDaPessoa(p, funcao);

/** A equipe com a diária do cadastro onde ele tem a função. */
export function comDiariasDaEquipe(equipe: FuncaoDaEquipe[], mapa: Map<string, DiariaDaFuncao>): FuncaoDaEquipe[] {
  return equipe.map((f) => {
    const d = diariaDaFuncao(f.funcao, mapa);
    return d ? { ...f, valor_diaria: Math.round(d.diaria * 100) / 100 } : f;
  });
}

// ── A equipe padrão do buffet ───────────────────────────────────────────────
// Cada buffet guarda as funções, as proporções e, se quiser, a diária
// (prec_equipe_padrao, 15/10/2026). Diária em branco segue o cadastro Equipe;
// sem nada lá, a da planilha.

export interface FuncaoPadrao extends Omit<FuncaoDaEquipe, 'valor_diaria'> {
  /** Nula = a diária do cadastro Equipe do buffet (ou a da planilha). */
  valor_diaria: number | null;
}

/** A diária da planilha para uma função com o mesmo nome, ou 0. */
const diariaDaPlanilha = (funcao: string): number =>
  EQUIPE_PADRAO.find((f) => chaveFuncao(f.funcao) === chaveFuncao(funcao))?.valor_diaria ?? 0;

/** A equipe com que o orçamento novo nasce. */
export function equipeInicial(padrao: FuncaoPadrao[], mapa: Map<string, DiariaDaFuncao>): FuncaoDaEquipe[] {
  if (padrao.length === 0) return comDiariasDaEquipe(EQUIPE_PADRAO.map((f) => ({ ...f })), mapa);
  return padrao.map((p) => {
    if (p.valor_diaria != null) return { ...p, valor_diaria: p.valor_diaria };
    const d = diariaDaFuncao(p.funcao, mapa);
    return { ...p, valor_diaria: d ? Math.round(d.diaria * 100) / 100 : diariaDaPlanilha(p.funcao) };
  });
}

/**
 * A equipe de um orçamento vira padrão do buffet: a diária igual à do
 * cadastro Equipe fica em branco (para seguir o cadastro quando ele mudar); a
 * diferente fica fixa.
 */
export function comoPadrao(equipe: FuncaoDaEquipe[], mapa: Map<string, DiariaDaFuncao>): FuncaoPadrao[] {
  return equipe.filter((f) => f.funcao.trim()).map((f) => {
    const d = diariaDaFuncao(f.funcao, mapa);
    const igual = d ? Math.abs(Math.round(d.diaria * 100) / 100 - f.valor_diaria) < 0.005 : false;
    return { ...f, funcao: f.funcao.trim(), valor_diaria: igual ? null : f.valor_diaria };
  });
}

// ── O custo da receita ──────────────────────────────────────────────────────

/**
 * Reais por g, ml ou unidade da receita, pela ficha técnica (o preço de hoje
 * dos produtos). Sem ficha, vale o custo da planilha. Ficha com produto sem
 * preço: null (custo pela metade engana mais do que custo nenhum).
 */
export function custoBaseDaReceita(
  r: Pick<Receita, 'rendimento' | 'custo_medio'>,
  itens: Pick<ItemDaFicha, 'produto_id' | 'quantidade'>[],
  produtos: Map<string, Pick<Produto, 'fator_correcao'>>,
  precos: Map<string, PrecoDeReferencia | null>,
): number | null {
  if (!(r.rendimento > 0)) return null;
  if (itens.length === 0) {
    return r.custo_medio != null && r.custo_medio > 0 ? r.custo_medio / r.rendimento : null;
  }
  const ficha = custoDaFicha(itens, produtos, precos);
  return ficha.semPreco === 0 ? ficha.total / r.rendimento : null;
}

// ── A conta ─────────────────────────────────────────────────────────────────

/** O ROUND do Excel: a metade vai para longe do zero (0,5 vira 1). */
export const arredondarComoExcel = (n: number): number => Math.sign(n) * Math.round(Math.abs(n));

export function quantidadeDaFuncao(f: FuncaoDaEquipe, convidados: number): number {
  if (f.proporcao != null) return f.proporcao > 0 ? arredondarComoExcel(convidados / f.proporcao) : 0;
  return Math.max(0, Math.trunc(f.quantidade ?? 0));
}

export interface LinhaDoItem {
  item: ItemDoOrcamento;
  /** Quanto sai para o evento, na medida da receita (com a produção a mais). */
  totalNaMedida: number;
  custo: number | null;
  custoPorConvidado: number | null;
}

export interface LinhaDaEquipe {
  funcao: FuncaoDaEquipe;
  quantidade: number;
  total: number;
}

export interface Resultado {
  itens: LinhaDoItem[];
  equipe: LinhaDaEquipe[];
  /** Pratos sem custo: com eles o preço sai incompleto. */
  semCusto: number;
  gramasPorConvidado: number;
  alimentos: number;
  pessoasDaEquipe: number;
  alimentacaoEquipe: number;
  verbas: { bebida: number; gelo: number; descartaveis: number; total: number };
  cmv: number;
  maoDeObra: number;
  loucas: number;
  extra: number;
  degustacao: number;
  custoTotal: number;
  cascata: {
    comMargem: number;
    comComissao: number;
    comOutros: number;
    preco: number;
    margem: number;
    comissao: number;
    outros: number;
    imposto: number;
  };
  divisao: { despesasFixas: number; investimento: number; lucro: number; lucroPct: number };
  precoPorConvidado: number;
  /** O preço sem o imposto: a base dos percentuais de CMV e equipe. */
  valorSemImposto: number;
  /** % do valor sem imposto, para comparar com o alvo (o imposto sai antes da conta). */
  cmvPct: number;
  maoDeObraPct: number;
  /**
   * O preço que cada bloco sozinho sugere: o custo dele ÷ o alvo dá o valor
   * sem imposto, e o imposto entra por cima. Serve para conferir o preço por
   * pelo menos dois blocos.
   */
  pilares: { cmv: number | null; equipe: number | null };
  /** Markup efetivo sobre o custo (preço ÷ custo). */
  markup: number;
}

const divide = (valor: number, pct: number) => valor / (1 - pct / 100);

export function calcularOrcamento(
  o: Orcamento,
  itens: ItemDoOrcamento[],
  equipe: FuncaoDaEquipe[],
): Resultado {
  const convidados = Math.max(0, o.convidados || 0);
  // A produção a mais (1,1 por convidado com 10%): o orçamento de antes de 22/10/2026 tem 0.
  const producao = 1 + Math.max(0, o.producao_pct || 0) / 100;

  const linhasItens: LinhaDoItem[] = itens.map((item) => {
    const totalNaMedida = convidados * producao * item.porcao * item.fator_correcao;
    const custo = item.custo_unidade == null ? null : totalNaMedida * item.custo_unidade;
    return { item, totalNaMedida, custo, custoPorConvidado: custo == null || !convidados ? null : custo / convidados };
  });
  const alimentos = linhasItens.reduce((s, l) => s + (l.custo ?? 0), 0);
  const semCusto = linhasItens.filter((l) => l.custo == null).length;
  // O peso servido por convidado: só o que é medido em gramas, sem o fator.
  const gramasPorConvidado = itens.filter((i) => i.medida === 'g').reduce((s, i) => s + i.porcao, 0);

  const linhasEquipe: LinhaDaEquipe[] = equipe.map((funcao) => {
    const quantidade = quantidadeDaFuncao(funcao, convidados);
    return { funcao, quantidade, total: quantidade * funcao.diarias * funcao.valor_diaria };
  });
  const maoDeObra = linhasEquipe.reduce((s, l) => s + l.total, 0);
  const pessoasDaEquipe = linhasEquipe.reduce((s, l) => s + l.quantidade * l.funcao.diarias, 0);
  const alimentacaoEquipe = pessoasDaEquipe * o.alimentacao_equipe;

  const verbas = {
    bebida: convidados * o.verba_bebida,
    gelo: convidados * o.verba_gelo,
    descartaveis: convidados * o.verba_descartaveis,
    total: 0,
  };
  verbas.total = verbas.bebida + verbas.gelo + verbas.descartaveis;

  const cmv = alimentos + alimentacaoEquipe + verbas.total;
  const loucas = o.cmv_alvo_pct > 0 ? (cmv / o.cmv_alvo_pct) * o.loucas_pct : 0;
  const extra = o.cmv_alvo_pct > 0 ? (cmv / o.cmv_alvo_pct) * o.extra_pct : 0;
  const custoTotal = cmv + loucas + extra + maoDeObra + o.degustacao;

  const comMargem = divide(custoTotal, o.margem_pct);
  const comComissao = divide(comMargem, o.comissao_pct);
  const comOutros = divide(comComissao, o.outros_pct);
  const preco = divide(comOutros, o.imposto_pct);

  // A divisão da margem incide sobre o valor com margem (o C74 da planilha).
  const lucroPct = o.margem_pct - o.despesas_fixas_pct - o.investimento_pct;

  // Os alvos de CMV e equipe valem sobre o valor sem imposto.
  const valorSemImposto = comOutros;
  const pilar = (custo: number, alvoPct: number) =>
    custo > 0 && alvoPct > 0 ? divide(custo / (alvoPct / 100), o.imposto_pct) : null;

  return {
    itens: linhasItens,
    equipe: linhasEquipe,
    semCusto,
    gramasPorConvidado,
    alimentos,
    pessoasDaEquipe,
    alimentacaoEquipe,
    verbas,
    cmv,
    maoDeObra,
    loucas,
    extra,
    degustacao: o.degustacao,
    custoTotal,
    cascata: {
      comMargem, comComissao, comOutros, preco,
      margem: comMargem - custoTotal,
      comissao: comComissao - comMargem,
      outros: comOutros - comComissao,
      imposto: preco - comOutros,
    },
    divisao: {
      despesasFixas: (comMargem * o.despesas_fixas_pct) / 100,
      investimento: (comMargem * o.investimento_pct) / 100,
      lucro: (comMargem * lucroPct) / 100,
      lucroPct,
    },
    precoPorConvidado: convidados ? preco / convidados : 0,
    valorSemImposto,
    cmvPct: valorSemImposto > 0 ? (cmv * 100) / valorSemImposto : 0,
    maoDeObraPct: valorSemImposto > 0 ? (maoDeObra * 100) / valorSemImposto : 0,
    pilares: { cmv: pilar(cmv, o.cmv_alvo_pct), equipe: pilar(maoDeObra, o.equipe_alvo_pct) },
    markup: custoTotal > 0 ? preco / custoTotal : 0,
  };
}

// ── Conferências para a tela ────────────────────────────────────────────────

/** O primeiro problema que impede gravar, ou null. */
export function problemaNoOrcamento(o: Orcamento, itens: ItemDoOrcamento[]): string | null {
  // O do buffet é sempre de alguém (o do admin da Regra 3 não tem clientes).
  if (o.empresa_id && !o.lead_id && !o.cliente_id) return 'Escolha o cliente ou o negócio deste orçamento.';
  if (!o.nome.trim()) return 'Dê um nome ao orçamento.';
  if (!(o.convidados >= 1)) return 'Informe quantos convidados.';
  if (!Number.isInteger(o.convidados)) return 'O número de convidados precisa ser inteiro.';
  if (itens.some((i) => !(i.porcao > 0))) return 'Todo prato precisa de porção maior que zero.';
  const cascata: [keyof Percentuais, string][] = [
    ['margem_pct', 'A margem'], ['comissao_pct', 'A comissão'], ['outros_pct', 'Outros valores'], ['imposto_pct', 'O imposto'],
  ];
  for (const [chave, nome] of cascata) {
    if (!(o[chave] < 100)) return `${nome} precisa ficar abaixo de 100%.`;
  }
  if (!(o.cmv_alvo_pct > 0)) return 'O CMV alvo precisa ser maior que zero.';
  if (!(o.producao_pct >= 0 && o.producao_pct <= 100)) return 'A produção a mais precisa ficar entre 0% e 100%.';
  return null;
}

/** Avisos que não impedem gravar. */
export function avisosDoOrcamento(o: Orcamento, r: Resultado): string[] {
  const avisos: string[] = [];
  if (r.itens.length === 0) avisos.push('Nenhum prato no cardápio: o preço sai só com verbas e equipe.');
  if (r.semCusto > 0) {
    avisos.push(r.semCusto === 1
      ? '1 prato está sem custo: falta o preço de algum produto da ficha.'
      : `${r.semCusto} pratos estão sem custo: falta o preço de algum produto da ficha.`);
  }
  if (o.margem_pct < 0) avisos.push('Margem negativa: o preço fica abaixo do custo.');
  if (r.divisao.lucroPct < 0) avisos.push('Despesas fixas e investimento passam da margem: o evento dá prejuízo.');
  return avisos;
}

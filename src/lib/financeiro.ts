// Tipos, listas e a MATEMÁTICA do módulo Financeiro.
//
// As contas ficam aqui, puras (entra número, sai número), separadas do acesso
// ao banco e das telas: é o miolo do método Regra 3 e precisa ser conferível
// linha a linha contra a planilha "Ferramenta de reajuste de preço".
//
// Correspondência com a planilha (aba "Custo fixo", bloco MFL à direita):
//
//   F9  Média de faturamento anual (líquida) → faturamentoLiquidoAnual
//   G9  Despesas fixas - Anual               → despesaFixaAnual
//   H9  Margem de despesa fixa %             → margemDespesaFixaPct
//   F13 Despesas fixas - Mensal              → despesaFixaMensal
//   G13 Dias produtivos (22)                 → custoPorDiaProdutivo
//   H13 Horas Produtivas (8)                 → custoPorHoraProdutiva
//   F17 Margem de contribuição               → config.margem_contribuicao_pct
//   G17 Ponto de Equilíbrio                  → pontoEquilibrio
//   F20 Valor médio de eventos               → valorMedioEvento
//   G20 Meta mínima de eventos               → eventosParaEquilibrio
//   H20 Média de MC p/ evento                → mcPorEvento
//   F23 Meta de lucro p/ mês                 → config.meta_lucro_mensal
//   G23 Resultado a ser alcançado            → resultadoAAlcancar
//   H23 Meta de venda (líquido)              → metaVendaLiquida
//   G26 Meta de venda (Bruto)                → metaVendaBruta
//   H26 Meta mensal de venda                 → eventosParaMeta
//
// Uma diferença de propósito: a planilha soma só três dos quatro grupos no
// "Despesas fixas - Mensal" (F13 = C26+C42+C52, sem "Desenvolvimento interno").
// Aqui entram TODOS os grupos ativos — deixar curso e treinamento de fora do
// ponto de equilíbrio subestima o quanto o mês precisa faturar.

// ── Custos fixos ───────────────────────────────────────────────────────────

export type Periodicidade =
  | 'mensal' | 'bimestral' | 'trimestral' | 'quadrimestral' | 'semestral' | 'anual'
  | 'parcelado';

/** De quantos em quantos meses a conta chega (o parcelado é mensal enquanto dura). */
export const MESES_DA_PERIODICIDADE: Record<Periodicidade, number> = {
  mensal: 1,
  bimestral: 2,
  trimestral: 3,
  quadrimestral: 4,
  semestral: 6,
  anual: 12,
  parcelado: 1,
};

// "Parcelado" PRIMEIRO: é a opção que ninguém adivinha que existe. No fim da
// lista ela ficava abaixo da dobra do dropdown, e quem lançava um curso em 7×
// acabava marcando "Mensal" — que é o lançamento errado.
export const PERIODICIDADES: {
  value: Periodicidade; label: string; abrev: string; detalhe: string;
}[] = [
  { value: 'parcelado',     label: 'Parcelado',     abrev: 'Parc.',  detalhe: 'compra em N vezes, com fim' },
  { value: 'mensal',        label: 'Mensal',        abrev: 'Mensal', detalhe: 'todo mês' },
  { value: 'bimestral',     label: 'Bimestral',     abrev: 'Bim.',   detalhe: 'a cada 2 meses' },
  { value: 'trimestral',    label: 'Trimestral',    abrev: 'Trim.',  detalhe: 'a cada 3 meses' },
  { value: 'quadrimestral', label: 'Quadrimestral', abrev: 'Quadr.', detalhe: 'a cada 4 meses' },
  { value: 'semestral',     label: 'Semestral',     abrev: 'Sem.',   detalhe: 'a cada 6 meses' },
  { value: 'anual',         label: 'Anual',         abrev: 'Anual',  detalhe: 'uma vez por ano' },
];

export const rotuloPeriodicidade = (p: string): string =>
  PERIODICIDADES.find((x) => x.value === p)?.label ?? p;

/**
 * O QUE A TELA PERGUNTA: com que frequência a conta chega — e, quando ela
 * ACABA, em quantas vezes.
 *
 * Duas famílias, e a diferença entre elas é ter fim ou não:
 *
 *   RECORRENTES (mensal … anual) — a conta que se repete e não acaba sozinha.
 *     A água chega todo mês; o IPTU, uma vez por ano, e entra amortizado. Elas
 *     não têm data de término: quem encerra é o gestor, DESATIVANDO a conta.
 *
 *   COM FIM (parcelado, única) — a compra em N vezes e o pagamento de uma vez
 *     só. Saem sozinhas do ponto de equilíbrio depois da última parcela.
 *
 * "Única" não é um valor do banco: é o parcelado com UMA parcela. Guardar um
 * oitavo valor de periodicidade só para dizer "parcelas = 1" seria duas fontes
 * de verdade sobre o mesmo número.
 */
export const COBRANCA_UNICA = 'unica';

export const OPCOES_COBRANCA: { value: string; label: string }[] = [
  { value: 'parcelado', label: 'Parcelado' },
  { value: COBRANCA_UNICA, label: 'Única' },
];

/**
 * Como a cobrança se lê numa lista: "12×" ou "Única".
 *
 * O número é a informação: "Parcelado" repetido em trinta linhas não separa o
 * aluguel de 12× do forno de 10×, e é essa diferença que o gestor procura ao
 * correr o olho pela lista.
 */
export const rotuloCobranca = (
  c: Pick<CustoFixo, 'periodicidade' | 'parcelas'>,
): string => {
  if (c.periodicidade === 'mensal') return 'Recorrente';
  if (!ehParcelado(c.periodicidade)) return rotuloPeriodicidade(c.periodicidade);
  const total = Math.max(c.parcelas ?? 1, 1);
  return total === 1 ? 'Única' : `${total}×`;
};

export const ehParcelado = (p: string): boolean => p === 'parcelado';

/**
 * Quanto este custo pesa POR MÊS (é isto que entra no ponto de equilíbrio).
 *
 * No parcelado o próprio valor já é a parcela mensal — não se divide nada.
 */
export const valorMensalDe = (valor: number, p: Periodicidade): number =>
  ehParcelado(p) ? valor : valor / MESES_DA_PERIODICIDADE[p];

/**
 * Quanto este custo custa no ANO.
 *
 * No parcelado é quanto SAI no ano: parcela × nº de parcelas, no teto de 12 —
 * um 24× não pode contar dois anos de desembolso como se fossem um. O custo
 * total da compra é outro número (`totalDoParcelamento`), mostrado à parte.
 */
export const valorAnualDe = (valor: number, p: Periodicidade, parcelas?: number | null): number =>
  ehParcelado(p)
    ? valor * Math.min(Math.max(parcelas ?? 1, 1), 12)
    : valor * (12 / MESES_DA_PERIODICIDADE[p]);

/** O que a compra custou por inteiro — o número que o gestor negociou. */
export const totalDoParcelamento = (valor: number, parcelas: number): number =>
  valor * Math.max(parcelas, 1);

export interface CategoriaCusto {
  id: string;
  empresa_id: string;
  nome: string;
  /**
   * O que entra neste grupo, em uma frase — vira o "i" ao lado do nome.
   *
   * "Administrativos" e "Contratação de terceiros" são claros para quem deu a
   * aula e opacos para quem está lançando a primeira conta: o contador é
   * terceiro ou é administrativo? Errar aí não muda o total, mas embaralha o
   * relatório por categoria, que é a leitura que o método propõe.
   *
   * Nulo = grupo sem explicação (o "i" não aparece). É o estado de todo grupo
   * que o próprio gestor cria até ele escrever a sua.
   */
  descricao: string | null;
  ordem: number;
  /** Veio da planilha do método (o buffet pode renomear, mas nasce pronto). */
  sistema: boolean;
  ativo: boolean;
  criado_em: string;
}

export interface ItemCusto {
  id: string;
  empresa_id: string;
  categoria_id: string;
  nome: string;
  ordem: number;
  sistema: boolean;
  ativo: boolean;
  criado_em: string;
}

export interface CustoFixo {
  id: string;
  empresa_id: string;
  categoria_id: string;
  /** Item do catálogo escolhido no dropdown. null = nome digitado livre. */
  item_id: string | null;
  nome: string;
  /** No parcelado é o valor de UMA parcela. */
  valor: number;
  periodicidade: Periodicidade;
  /** Só no parcelado: em quantas vezes a compra foi dividida. */
  parcelas: number | null;
  /** Só no parcelado: vencimento da 1ª parcela — é o que define o fim. */
  primeira_parcela: string | null;
  /**
   * Vigência (não se aplica ao parcelado, que tem a janela própria).
   *
   * Vazios = perpétua. Fora da janela a conta vale 0 no mês e sai do ponto de
   * equilíbrio — é o que faz o seguro de dois anos parar de pesar sozinho.
   */
  inicio: string | null;
  fim: string | null;
  observacoes: string | null;
  ativo: boolean;
  /**
   * O valor muda todo mês (água, luz, gás, tarifa de cartão).
   *
   * É o que faz "puxar o mês anterior" ser um clique só: estas nascem EM
   * BRANCO, esperando a fatura, e as estáveis nascem com o valor do mês
   * passado. Sem isso o gestor escolheria entre apagar vinte valores ou
   * digitar vinte e seis.
   */
  varia: boolean;
  /** Colunas GERADAS pelo banco a partir de valor + periodicidade. */
  valor_mensal: number;
  valor_anual: number;
  criado_em: string;
  atualizado_em: string;
}

export type SituacaoParcelamento = 'a_comecar' | 'em_curso' | 'encerrado';

export interface Parcelamento {
  total: number;
  /** aaaa-mm-dd da primeira e da última parcela. */
  primeira: string;
  ultima: string;
  /** Quantas já venceram (0 antes de começar, `total` depois de acabar). */
  pagas: number;
  situacao: SituacaoParcelamento;
  /** Quanto a compra custou por inteiro. */
  valorTotal: number;
}

/**
 * A janela de um custo parcelado. `null` para tudo que não é parcelado.
 *
 * Sem `primeira_parcela` não dá para saber quando acaba, então o custo é
 * tratado como em curso — melhor superestimar a despesa fixa do que sumir com
 * ela do ponto de equilíbrio.
 */
export function parcelamentoDe(
  c: Pick<CustoFixo, 'periodicidade' | 'valor' | 'parcelas' | 'primeira_parcela'>,
  hoje: string,
): Parcelamento | null {
  if (!ehParcelado(c.periodicidade)) return null;
  const total = Math.max(c.parcelas ?? 1, 1);
  const primeira = c.primeira_parcela ?? hoje;
  const ultima = somarMeses(primeira, total - 1);

  const situacao: SituacaoParcelamento =
    hoje < primeira ? 'a_comecar' : hoje > ultima ? 'encerrado' : 'em_curso';

  // Quantas venceram: os meses cheios entre a primeira e hoje, mais a atual.
  const pagas =
    situacao === 'a_comecar' ? 0
    : situacao === 'encerrado' ? total
    : Math.min(total, mesesEntre(primeira, hoje) + 1);

  return {
    total, primeira, ultima, pagas, situacao,
    valorTotal: totalDoParcelamento(Number(c.valor), total),
  };
}

// ── Vigência: desde quando a conta vale, e até quando ──────────────────────
//
// Antes, só o parcelado tinha janela. Uma conta anual ou mensal era perpétua: o
// seguro de dois anos que venceu e a sala que o buffet devolveu continuavam
// pesando no ponto de equilíbrio até alguém lembrar de desativá-los — e ninguém
// lembra de desativar o que parou de chegar.
//
// Agora qualquer conta pode ter `inicio` e `fim`. Vazios (o estado de todas as
// contas cadastradas até aqui) significam perpétua, e é por isso que nada muda
// de número enquanto ninguém preencher uma data.
//
// A janela diz em QUE MESES o custo acontece. Ela não substitui o rateio: uma
// conta anual dentro da janela continua entrando amortizada (R$ 1.200 = R$ 100
// por mês), que é como a planilha do método calcula.

/**
 * A forma mínima para perguntar por vigência. `inicio`/`fim` são opcionais aqui
 * de propósito: quem monta um custo à mão (um teste, um formulário meio
 * preenchido) não deve ser obrigado a declarar "sem prazo" — ausente já é isso.
 */
export type ComVigencia =
  Pick<CustoFixo, 'periodicidade' | 'parcelas' | 'primeira_parcela'>
  & Partial<Pick<CustoFixo, 'inicio' | 'fim'>>;

export interface Janela {
  /** Mês (aaaa-mm) do primeiro peso. null = desde sempre. */
  de: string | null;
  /** Mês (aaaa-mm) do último peso. null = sem prazo. */
  ate: string | null;
}

/**
 * A janela de qualquer custo, em meses.
 *
 * No parcelado ela continua saindo de `primeira_parcela` + `parcelas` — a única
 * fonte de verdade sobre em que meses a parcela cai. Nas demais, das datas de
 * vigência. Duas fontes para a mesma janela divergiriam no primeiro reajuste.
 */
export function janelaDe(c: ComVigencia): Janela {
  if (ehParcelado(c.periodicidade)) {
    const cortada = c.fim ? mesDe(c.fim) : null;
    if (!c.primeira_parcela) return { de: null, ate: cortada };
    const total = Math.max(c.parcelas ?? 1, 1);
    const ultima = mesDe(somarMeses(c.primeira_parcela, total - 1));
    return {
      de: mesDe(c.primeira_parcela),
      // O que vier PRIMEIRO: a última parcela ou o dia em que a conta foi
      // desativada. Antes o parcelado ignorava o `fim`, e desativar um deles
      // não tinha efeito nenhum sobre a janela.
      ate: cortada && cortada < ultima ? cortada : ultima,
    };
  }
  return {
    de: c.inicio ? mesDe(c.inicio) : null,
    ate: c.fim ? mesDe(c.fim) : null,
  };
}

/** O mês está dentro da janela? Sem janela, sempre sim. */
export const dentroDaJanela = (j: Janela, mes: string): boolean =>
  (!j.de || mes >= j.de) && (!j.ate || mes <= j.ate);

/**
 * Este custo pesa no mês de hoje?
 *
 * Responde "não" fora da vigência: antes de começar ainda não sai dinheiro, e
 * depois do fim ele parou de sair. Contar um parcelamento encerrado (ou um
 * seguro vencido) mantém o ponto de equilíbrio alto para sempre por causa de
 * uma conta que já foi paga — que é exatamente o erro que a janela evita.
 */
export function contaNoMes(
  c: ComVigencia & Pick<CustoFixo, 'ativo'>,
  hoje: string,
): boolean {
  if (!c.ativo) return false;
  return dentroDaJanela(janelaDe(c), mesDe(hoje));
}

// ── A linha do tempo do custo fixo ─────────────────────────────────────────
//
// A tela de custos era uma FOTO DE HOJE: um total só, que valia enquanto nada
// vencesse. Com parcelamento isso não basta — 7× de R$ 110,39 muda a despesa
// fixa de sete meses e some no oitavo, e o gestor precisa enxergar essa curva
// para saber quando o caixa alivia.
//
// O que cada mês mostra é o DESEMBOLSO daquele mês:
//   - recorrente (mensal, semestral, anual…): o peso mensal já amortizado, que
//     é como o método trata conta que não chega todo mês (IPTU de R$ 1.200 =
//     R$ 100/mês). É constante, então não é ele que faz a curva subir e descer.
//   - parcelado: a parcela cheia, e SÓ nos meses em que ela realmente vence.

/** Mês (aaaa-mm) de uma data ISO. */
export const mesDe = (iso: string): string => iso.slice(0, 7);

/** Rótulo de um mês (aaaa-mm) — "ago/2026". */
export const rotuloMes = (mes: string): string => {
  const [ano, m] = mes.split('-');
  return `${MESES_CURTOS[Number(m) - 1]}/${ano}`;
};

/**
 * O mês por extenso — "Agosto 2026".
 *
 * Para onde o mês É o assunto e há largura para ele: o seletor da folha. No
 * meio de uma frase ou de uma tabela apertada, continua valendo o `rotuloMes`.
 */
export const rotuloMesLongo = (mes: string): string => {
  const [ano, m] = mes.split('-');
  return `${MESES_LONGOS[Number(m) - 1]} ${ano}`;
};

/** Anda N meses a partir de um mês (aaaa-mm). */
export const somarMesesAoMes = (mes: string, n: number): string =>
  mesDe(somarMeses(`${mes}-01`, n));

/**
 * Quanto este custo pesa no mês informado (aaaa-mm).
 *
 * Zero quando é um parcelamento fora da própria janela — é isso que faz o
 * total do mês cair sozinho quando a última parcela passa.
 */
export function custoNoMes(
  c: ComVigencia & Pick<CustoFixo, 'valor' | 'valor_mensal' | 'ativo'>,
  mes: string,
): number {
  if (!c.ativo) return 0;
  // Fora da vigência não sai dinheiro — vale para o parcelamento encerrado e,
  // agora, para o seguro que venceu e o aluguel que o buffet devolveu.
  if (!dentroDaJanela(janelaDe(c), mes)) return 0;
  // Dentro dela, o peso é o de sempre: a parcela cheia no parcelado, o valor já
  // amortizado nas demais frequências.
  return ehParcelado(c.periodicidade) ? Number(c.valor || 0) : Number(c.valor_mensal || 0);
}

/**
 * Onde a conta está no próprio ciclo, no formato curto "5/12".
 *
 * No parcelado é a parcela da vez sobre o total — "5 de 12" é o que o gestor
 * confere no boleto. Nas outras frequências é o mês da vez dentro do rateio: um
 * anual em agosto, com o ciclo começando em janeiro, está no 8º dos 12 meses
 * pelos quais aquela cobrança está dividida.
 *
 * Vazio quando não há ciclo a contar: no mensal (que não rateia nada) e na
 * conta sem `inicio` — sem saber onde o ciclo começou, qualquer número aqui
 * seria um chute com cara de fato.
 */
export function posicaoNoCiclo(
  c: ComVigencia,
  mes: string,
): string {
  if (ehParcelado(c.periodicidade)) {
    const n = parcelaNoMes(c, mes);
    return n ? `${n}/${Math.max(c.parcelas ?? 1, 1)}` : '';
  }
  const doCiclo = MESES_DA_PERIODICIDADE[c.periodicidade];
  if (doCiclo <= 1 || !c.inicio) return '';
  const desde = mesesEntre(`${mesDe(c.inicio)}-01`, `${mes}-01`);
  if (desde < 0) return '';
  return `${(desde % doCiclo) + 1}/${doCiclo}`;
}

/**
 * Como a vigência se lê numa linha: "desde jan/2026", "até out/2027",
 * "jan/2026 → out/2027" ou vazio quando a conta é perpétua.
 */
export function rotuloJanela(j: Janela): string {
  if (j.de && j.ate) return `${rotuloMes(j.de)} → ${rotuloMes(j.ate)}`;
  if (j.de) return `desde ${rotuloMes(j.de)}`;
  if (j.ate) return `até ${rotuloMes(j.ate)}`;
  return '';
}

/** Qual parcela cai neste mês (1…N), ou null se nenhuma. */
export function parcelaNoMes(
  c: Pick<CustoFixo, 'periodicidade' | 'parcelas' | 'primeira_parcela'>,
  mes: string,
): number | null {
  if (!ehParcelado(c.periodicidade) || !c.primeira_parcela) return null;
  const total = Math.max(c.parcelas ?? 1, 1);
  const n = mesesEntre(`${mesDe(c.primeira_parcela)}-01`, `${mes}-01`) + 1;
  return n >= 1 && n <= total ? n : null;
}

/**
 * Os meses que a visão completa precisa cobrir: do mais antigo parcelamento
 * até a última parcela em aberto — nunca menos que um ano à frente, para a
 * tela dizer alguma coisa mesmo em um buffet que ainda não parcelou nada.
 */
export function horizonteDeMeses(
  custos: (ComVigencia & Pick<CustoFixo, 'ativo'>)[],
  hoje: string,
  minimoAFrente = 11,
  /**
   * Meses que a linha do tempo precisa cobrir mesmo sem parcelamento — na
   * prática, os que já foram LANÇADOS.
   *
   * Sem isto, um buffet que nunca parcelou nada mas lançou de janeiro a julho
   * abria a tela em agosto e não via nenhum dos sete: justamente a única
   * variação real que ele tem, e a razão de a tela existir.
   */
  extras: Iterable<string> = [],
): string[] {
  const mesHoje = mesDe(hoje);
  let inicio = mesHoje;
  let fim = somarMesesAoMes(mesHoje, minimoAFrente);

  custos.forEach((c) => {
    if (!c.ativo) return;
    // Qualquer janela puxa o horizonte, não só a do parcelamento: um seguro que
    // vence em out/2027 precisa aparecer na linha do tempo para o gestor ver o
    // degrau que ele vai deixar.
    const { de, ate } = janelaDe(c);
    if (de && de < inicio) inicio = de;
    if (ate && ate > fim) fim = ate;
  });

  for (const m of extras) {
    if (m < inicio) inicio = m;
    if (m > fim) fim = m;
  }

  const meses: string[] = [];
  for (let m = inicio; m <= fim; m = somarMesesAoMes(m, 1)) meses.push(m);
  return meses;
}

/** Meses cheios entre duas datas ISO (negativo se `ate` vier antes de `de`). */
export function mesesEntre(de: string, ate: string): number {
  const [a1, m1, d1] = de.split('-').map(Number);
  const [a2, m2, d2] = ate.split('-').map(Number);
  return (a2 - a1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
}

/** O mês anterior a um mês (aaaa-mm). */
export const mesAnterior = (mes: string): string => somarMesesAoMes(mes, -1);

// ── O MÊS LANÇADO ──────────────────────────────────────────────────────────
//
// "Fixo" é o compromisso, não o valor: a conta de luz de um buffet varia com o
// número de eventos do mês, e água, gás e tarifa de cartão idem. O cadastro
// guarda o valor de REFERÊNCIA (o que se espera pagar); a FOLHA DO MÊS guarda o
// que veio de fato.
//
// O contrato — o mesmo escrito na migration 20260826120000, e é dele que sai
// todo o resto:
//
//   nenhuma linha no mês      → o mês nunca foi aberto. Vale a referência, que
//                               é exatamente o comportamento anterior à folha.
//   linha com valor           → alguém digitou olhando a conta. É a verdade.
//   linha com valor null      → está na folha, o valor ainda não chegou. CAI NA
//                               REFERÊNCIA, nunca em zero: mês pela metade não
//                               pode derrubar o ponto de equilíbrio e fazer o
//                               buffet fechar o mês achando que lucrou.
//   linha com incluido=false  → o gestor TIROU esta conta deste mês. Vale 0.
//   sem linha, mês aberto     → conta cadastrada depois de o mês ser aberto.
//                               Cai na referência: some da tela, não do total.
//
// Só o MENSAL entra na folha. Bimestral, semestral e anual continuam
// amortizados (IPTU de R$ 1.200 = R$ 100/mês), que é como a planilha do método
// calcula — lançar os R$ 1.200 no mês da guia faria o painel pedir R$ 2.400 a
// mais de faturamento naquele mês por causa de uma conta anual. E o parcelado
// nunca ganha linha: quem manda na janela dele continua sendo `parcelas` +
// `primeira_parcela`, e uma segunda fonte de verdade sobre isso seria a maneira
// mais rápida de quebrar o que já funciona.

export interface CustoMes {
  id: string;
  empresa_id: string;
  custo_id: string;
  /** Sempre normalizado para aaaa-mm (no banco é o dia 1). */
  mes: string;
  /** null = a conta é deste mês e o valor ainda não chegou. */
  valor: number | null;
  /** false = o gestor tirou esta conta deste mês. */
  incluido: boolean;
  observacoes: string | null;
}

/**
 * A folha de todos os meses, indexada para leitura em O(1).
 *
 * `abertos` é o que distingue "mês que ninguém lançou" de "mês lançado em que
 * esta conta não está" — e é essa distinção que decide entre cair na referência
 * e valer zero.
 */
export interface Lancamentos {
  linhas: Map<string, CustoMes>;
  abertos: Set<string>;
}

export const LANCAMENTOS_VAZIO: Lancamentos = { linhas: new Map(), abertos: new Set() };

const chaveLinha = (custoId: string, mes: string): string => `${custoId}|${mes}`;

export function montarLancamentos(rows: CustoMes[]): Lancamentos {
  const linhas = new Map<string, CustoMes>();
  const abertos = new Set<string>();
  rows.forEach((r) => {
    const mes = mesDe(r.mes);
    const linha: CustoMes = {
      ...r,
      mes,
      valor: r.valor == null ? null : Number(r.valor),
      incluido: r.incluido !== false,
    };
    linhas.set(chaveLinha(r.custo_id, mes), linha);
    /*
      O mês só conta como PREENCHIDO se houver alguma coisa dita nele: um
      valor, ou uma conta explicitamente tirada dali.

      Linha com valor nulo não conta. Ela sobra de quem digitou e apagou — e
      sobrava marcando o mês como lançado, o que fazia outubro aparecer como
      "preenchido" no seletor e perder o "x" de remover, sem um único número
      dentro dele.
    */
    if (linha.valor != null || linha.incluido === false) abertos.add(mes);
  });
  return { linhas, abertos };
}

/**
 * Este mês tem alguma coisa lançada?
 *
 * Um valor digitado, ou uma conta tirada dele de propósito. Campo que foi
 * aberto e apagado não conta: ele não diz nada sobre o mês.
 */
export const mesAberto = (mes: string, l?: Lancamentos): boolean =>
  !!l && l.abertos.has(mes);

/**
 * Este custo entra na folha do mês?
 *
 * TODA conta ativa entra. Não há mais dois tipos de linha na folha: o que
 * existia era resquício das frequências que a tela deixou de oferecer — a
 * anual chegava "amortizada" e por isso não tinha o que digitar, enquanto a
 * mensal tinha. Com recorrente e parcelado, toda conta tem um valor que pode
 * chegar diferente naquele mês, e nenhuma precisa ficar travada.
 *
 * A janela continua mandando por fora: parcela fora dela vale zero, tenha
 * linha lançada ou não (ver `valorDoMes`).
 */
export const lancavel = (c: Pick<CustoFixo, 'periodicidade' | 'ativo'>): boolean => c.ativo;

/**
 * A REFERÊNCIA de um custo num mês: quanto ele vale enquanto ninguém informa
 * o número daquele mês.
 *
 * É o VALOR DO MÊS ANTERIOR, quando existe. A última conta que chegou é a
 * melhor estimativa da próxima — a luz de agosto diz mais sobre setembro do
 * que um valor de cadastro digitado uma vez, meses atrás. E é o número que a
 * tela já mostra na coluna ao lado do campo, então as duas leituras passam a
 * dizer a mesma coisa em vez de divergirem.
 *
 * UM passo atrás, não uma corrente: se o mês passado também está vazio, vale o
 * cadastro. Caminhar meses para trás faria o total de agosto depender de um
 * número digitado em janeiro, sem nada na tela dizendo isso.
 */
export function referenciaDoMes(
  c: ComVigencia & Pick<CustoFixo, 'id' | 'valor' | 'valor_mensal' | 'ativo'>,
  mes: string,
  l?: Lancamentos,
): number {
  const ant = linhaDoMes(c.id, mesAnterior(mes), l);
  if (ant && ant.incluido && ant.valor != null) return Number(ant.valor);
  return custoNoMes(c, mes);
}

/** A linha deste custo na folha deste mês (undefined = não está na folha). */
export const linhaDoMes = (
  custoId: string, mes: string, l?: Lancamentos,
): CustoMes | undefined => l?.linhas.get(chaveLinha(custoId, mes));

/**
 * Quanto este custo pesa no mês, JÁ CONSIDERANDO a folha lançada.
 *
 * Sem folha (ou em mês que ninguém abriu) devolve exatamente `custoNoMes` — é
 * essa identidade que garante que nada muda de número no dia do deploy, e ela
 * é testada.
 */
export function valorDoMes(
  c: ComVigencia & Pick<CustoFixo, 'id' | 'valor' | 'valor_mensal' | 'ativo' | 'varia'>,
  mes: string,
  l?: Lancamentos,
): number {
  const base = custoNoMes(c, mes);

  /*
    A VIGÊNCIA VENCE A FOLHA — e esta ordem não é detalhe.

    Sem esta linha, `linha.valor ?? base` deixava o valor lançado passar por
    cima da janela: um aluguel com fim em jul/2026, puxado para a folha de
    agosto antes de a data ser preenchida, continuava somando R$ 4.500 num mês
    em que ele não existe mais. Com margem de 50%, R$ 9.000 a mais de
    faturamento mínimo — e a tela ainda exibia "até jul/2026" ao lado do valor
    que continuava contando.

    O caminho mais provável é justamente esse: primeiro se lança o mês, depois
    se lembra de registrar que a conta acabou. A data preenchida DEPOIS tem de
    corrigir o passado sozinha, senão ela não serve para nada.
  */
  if (!dentroDaJanela(janelaDe(c), mes)) return 0;

  if (!lancavel(c)) return base;

  /*
    O TOTAL É A SOMA DO QUE ESTÁ PREENCHIDO — em qualquer mês.

    Quem VARIA (água, luz, gás, cartão) só entra quando o número chega: até
    lá o campo está vazio na tela, e um total que contasse um palpite invisível
    nunca bateria com a coluna que a pessoa está lendo.

    Quem NÃO varia entra sempre, porque está sempre preenchida: o aluguel, a
    folha e a parcela do forno aparecem na tela com o valor do mês passado (ou
    o do cadastro) mesmo sem ninguém ter digitado — para elas a referência não
    é palpite, é o contrato.

    A consequência a conhecer: no começo do mês, antes de as faturas chegarem,
    a despesa fixa fica menor do que vai ser — e o ponto de equilíbrio junto.
    É o preço de o total sempre fechar com o que está à vista.
  */
  const linha = linhaDoMes(c.id, mes, l);
  if (linha && !linha.incluido) return 0;  // tirada deste mês, de propósito
  if (linha?.valor != null) return linha.valor;
  /*
    LINHA EXISTE E ESTÁ VAZIA = alguém apagou este valor de propósito.

    Vale zero para qualquer conta, inclusive a estável. Só existe linha vazia
    quando a borracha da tela foi usada — "este mês não teve aluguel" —, e
    devolver a referência ali faria o número reaparecer sozinho no lugar de
    onde acabou de ser apagado.
  */
  if (linha) return 0;
  // Sem linha nenhuma: a que varia fica em zero (a fatura não chegou), a
  // estável vale a referência — o mês passado e, na falta dele, o cadastro.
  return c.varia ? 0 : referenciaDoMes(c, mes, l);
}

/**
 * A despesa fixa do mês — o número que vira ponto de equilíbrio.
 *
 * É a ÚNICA soma de despesa fixa mensal do módulo. Antes ela estava copiada no
 * painel, na faixa de resumo e no cabeçalho de cada categoria, e três cópias da
 * mesma conta é como painel e cadastro divergem sem ninguém perceber.
 */
export function despesaFixaDoMes(
  custos: (ComVigencia & Pick<CustoFixo, 'id' | 'valor' | 'valor_mensal' | 'ativo' | 'varia'>)[],
  mes: string,
  l?: Lancamentos,
): number {
  return custos.reduce((s, c) => s + valorDoMes(c, mes, l), 0);
}

/**
 * As contas que ainda esperam o valor DAQUELE mês chegar.
 *
 * São as marcadas como "o valor muda todo mês" (água, luz, gás, cartão) que
 * ainda não tiveram o número informado: nelas o total está usando a referência
 * do cadastro, que é um palpite. As estáveis não entram — o aluguel de agosto
 * é o mesmo de julho até alguém dizer o contrário, e cobrar confirmação delas
 * transformaria "faltam 3 contas" em "faltam 27" todo santo mês.
 *
 * É o "faltam 3 contas" da tela — e o rodapé de honestidade do painel, que
 * avisa que aquele ponto de equilíbrio ainda tem palpite dentro.
 */
export function pendenciasDoMes<
  T extends Pick<CustoFixo, 'id' | 'periodicidade' | 'ativo' | 'varia'>,
>(custos: T[], mes: string, l?: Lancamentos): T[] {
  return custos.filter((c) => {
    if (!lancavel(c) || !c.varia) return false;
    const linha = linhaDoMes(c.id, mes, l);
    // Tirada do mês não falta: alguém decidiu que ela não existe ali.
    if (linha && !linha.incluido) return false;
    return linha?.valor == null;
  });
}

/** As contas tiradas deste mês — o que o "+ Acrescentar" oferece de volta. */
export function removidasDoMes<T extends Pick<CustoFixo, 'id' | 'periodicidade' | 'ativo'>>(
  custos: T[], mes: string, l?: Lancamentos,
): T[] {
  if (!mesAberto(mes, l)) return [];
  return custos.filter((c) => linhaDoMes(c.id, mes, l)?.incluido === false);
}

/**
 * Os meses que o seletor da folha oferece: um ano para trás, o mês corrente e
 * o seguinte — mais qualquer mês já lançado que caia fora dessa faixa.
 *
 * O mês seguinte existe porque conta chega adiantada; mais que isso vira lista
 * de meses vazios para rolar.
 */
export function mesesParaSeletor(
  hoje: string,
  l?: Lancamentos,
  /**
   * Quantos meses à FRENTE do atual a lista alcança.
   *
   * Um por padrão: quem só quer lançar o mês corrente não precisa rolar por um
   * ano de datas que ainda não existem. Quem está planejando — "e se eu
   * assinar isso em novembro?" — estica a lista pelo próprio seletor, um mês
   * de cada vez.
   */
  aFrente = 1,
): string[] {
  const atual = mesDe(hoje);
  const meses = new Set<string>();
  for (let i = -12; i <= Math.max(1, aFrente); i += 1) meses.add(somarMesesAoMes(atual, i));
  l?.abertos.forEach((m) => meses.add(m));

  /*
    CONTÍGUA, sempre.

    Um mês com valores fora da faixa entrava sozinho na lista e o seletor
    passava a pular: "Dezembro, Setembro, Agosto…" — como se outubro e
    novembro não existissem. Preenchendo tudo entre o mais antigo e o mais
    novo, a sequência fica inteira, e quem chegou lá pela seta encontra o
    caminho de volta mês a mês.
  */
  const ordenados = [...meses].sort();
  const inteira: string[] = [];
  for (let m = ordenados[0]; m <= ordenados[ordenados.length - 1]; m = somarMesesAoMes(m, 1)) {
    inteira.push(m);
  }
  return inteira.reverse();
}

// ── Faturamento ────────────────────────────────────────────────────────────

export type OrigemReceita = 'manual' | 'operacao';

export type FormaPagamento =
  | 'pix' | 'dinheiro' | 'cartao_credito' | 'cartao_debito'
  | 'boleto' | 'transferencia' | 'cheque' | 'outro';

export const FORMAS_PAGAMENTO: { value: FormaPagamento; label: string }[] = [
  { value: 'pix',            label: 'Pix' },
  { value: 'dinheiro',       label: 'Dinheiro' },
  { value: 'cartao_credito', label: 'Cartão de crédito' },
  { value: 'cartao_debito',  label: 'Cartão de débito' },
  { value: 'boleto',         label: 'Boleto' },
  { value: 'transferencia',  label: 'Transferência' },
  { value: 'cheque',         label: 'Cheque' },
  { value: 'outro',          label: 'Outro' },
];

export const rotuloForma = (f: string | null): string =>
  FORMAS_PAGAMENTO.find((x) => x.value === f)?.label ?? '';

/**
 * Uma entrada de dinheiro numa parcela.
 *
 * Existe porque a parcela quase nunca entra de uma vez só: o cliente manda uma
 * parte no pix agora, outra na semana da festa e o resto no dia. Antes só cabia
 * uma data e um valor, e quem dava a baixa tinha que escolher entre registrar
 * "recebi tudo" cedo demais ou não registrar nada — nos dois casos o caixa do
 * mês saía errado.
 */
export interface Recebimento {
  id: string;
  empresa_id: string;
  parcela_id: string;
  /** O dia em que o dinheiro entrou. */
  data: string;
  valor: number;
  forma: FormaPagamento | null;
  observacoes: string | null;
  criado_em?: string;
}

export interface Parcela {
  id: string;
  empresa_id: string;
  receita_id: string;
  num: number;
  descricao: string | null;
  /** O COMBINADO. O que entrou está no histórico; a diferença é o que falta. */
  valor: number;
  /** Quando o dinheiro DEVE entrar. */
  vencimento: string;
  /**
   * Quando a parcela FECHOU. null = ainda falta dinheiro.
   *
   * Derivado do histórico por gatilho no banco — não escreva aqui. Sobrevive
   * porque metade do sistema (painel, indicadores, filtros) pergunta "esta
   * parcela está quitada?" e essa continua sendo a resposta mais barata.
   */
  recebido_em: string | null;
  /** Forma do ÚLTIMO recebimento, quando a parcela fechou. Também derivada. */
  forma: FormaPagamento | null;
  observacoes: string | null;
  /** Carregado junto com a parcela. Ausente = não veio na consulta. */
  recebimentos?: Recebimento[];
}

/**
 * Quanto já entrou nesta parcela.
 *
 * O `?? ` do fim é para quem monta parcela na mão (o formulário de
 * faturamento edita `recebido_em` direto, sem passar pelo histórico): ali o
 * campo continua valendo "entrou tudo".
 */
export const recebidoDaParcela = (p: Pick<Parcela, 'valor' | 'recebido_em' | 'recebimentos'>): number => {
  const historico = p.recebimentos;
  if (historico && historico.length > 0) {
    return historico.reduce((s, r) => s + Number(r.valor || 0), 0);
  }
  return p.recebido_em ? Number(p.valor || 0) : 0;
};

/** O que ainda falta entrar. Nunca negativo: pagar a mais não vira crédito. */
export const faltaDaParcela = (p: Pick<Parcela, 'valor' | 'recebido_em' | 'recebimentos'>): number =>
  Math.max(0, Number(p.valor || 0) - recebidoDaParcela(p));

export const quitada = (p: Pick<Parcela, 'valor' | 'recebido_em' | 'recebimentos'>): boolean =>
  faltaDaParcela(p) < 0.005 && Number(p.valor || 0) > 0;

/**
 * O último pagamento — é ele que a lista mostra ao lado da parcela.
 *
 * Ordena por DATA e não por ordem de gravação: quem lança hoje a entrada da
 * semana passada não deve virar "o mais recente".
 */
export const ultimoRecebimento = (p: Pick<Parcela, 'recebimentos'>): Recebimento | null => {
  const historico = [...(p.recebimentos ?? [])].sort((a, b) => a.data.localeCompare(b.data));
  return historico.length > 0 ? historico[historico.length - 1] : null;
};

export interface Receita {
  id: string;
  empresa_id: string;
  descricao: string;
  origem: OrigemReceita;
  cliente_id: string | null;
  operacao_id: string | null;
  /** Fotografia do valor fechado na operação — nunca muda quando o valor faturado muda. */
  valor_operacao: number | null;
  /** Data do evento = competência (quando o serviço foi/será prestado). */
  data_evento: string | null;
  observacoes: string | null;
  criado_em: string;
  atualizado_em: string;
  /** Vem do vínculo a cada leitura; não é coluna. */
  cliente_nome?: string;
  /** Parcelas carregadas junto (o valor do faturamento é a soma delas). */
  parcelas?: Parcela[];
}

export type StatusParcela = 'recebido' | 'parcial' | 'atrasado' | 'previsto';

export const STATUS_PARCELA: { value: StatusParcela; label: string }[] = [
  { value: 'recebido', label: 'Recebido' },
  { value: 'parcial',  label: 'Parcial' },
  { value: 'previsto', label: 'A receber' },
  { value: 'atrasado', label: 'Atrasado' },
];

/**
 * Situação da parcela. Derivada, nunca gravada: uma parcela "a receber" vira
 * "atrasada" sozinha ao passar da data, e um status gravado ficaria mentindo
 * até alguém abrir a tela.
 */
export function statusDaParcela(
  p: Pick<Parcela, 'recebido_em' | 'vencimento'> & Partial<Pick<Parcela, 'valor' | 'recebimentos'>>,
  hojeIso: string,
): StatusParcela {
  if (p.recebido_em) return 'recebido';
  // ATRASADO ganha do parcial: metade paga não tira o vencido do vermelho —
  // ainda há dinheiro devendo, e é isso que a pessoa precisa ver na lista.
  if (p.vencimento < hojeIso) return 'atrasado';
  const entrou = recebidoDaParcela({ valor: p.valor ?? 0, recebido_em: p.recebido_em, recebimentos: p.recebimentos });
  return entrou > 0.005 ? 'parcial' : 'previsto';
}

/** Soma das parcelas = o valor faturado. O total não é campo: é consequência. */
export const totalDaReceita = (r: Pick<Receita, 'parcelas'>): number =>
  (r.parcelas ?? []).reduce((s, p) => s + Number(p.valor || 0), 0);

export const recebidoDaReceita = (r: Pick<Receita, 'parcelas'>): number =>
  (r.parcelas ?? []).reduce((s, p) => s + recebidoDaParcela(p), 0);

// ── Parâmetros do painel ───────────────────────────────────────────────────

export interface ConfigFinanceiro {
  empresa_id: string;
  margem_contribuicao_pct: number;
  dias_produtivos: number;
  horas_produtivas: number;
  aliquota_imposto_pct: number;
  meta_lucro_mensal: number;
  /** null = o painel usa o ticket médio real do período. */
  valor_medio_evento: number | null;
}

export const CONFIG_PADRAO: Omit<ConfigFinanceiro, 'empresa_id'> = {
  margem_contribuicao_pct: 50,
  dias_produtivos: 22,
  horas_produtivas: 8,
  aliquota_imposto_pct: 6,
  meta_lucro_mensal: 0,
  valor_medio_evento: null,
};

// ── O cálculo do método (MFL — Meta de Faturamento Lucrativo) ──────────────

export interface EntradaPainel {
  /** Soma de valor_mensal dos custos fixos ativos. */
  despesaFixaMensal: number;
  /** Soma de valor_anual dos custos fixos ativos. */
  despesaFixaAnual: number;
  /** Faturamento BRUTO do período de 12 meses analisado. */
  faturamentoBrutoAnual: number;
  /** Quantos eventos/faturamentos compuseram esse bruto (para o ticket médio). */
  eventosNoPeriodo: number;
  config: ConfigFinanceiro;
}

export interface Painel {
  despesaFixaMensal: number;
  despesaFixaAnual: number;
  faturamentoBrutoAnual: number;
  faturamentoBrutoMensalMedio: number;
  impostoAnual: number;
  faturamentoLiquidoAnual: number;
  /** Quanto por cento do faturamento líquido some só para manter a porta aberta. */
  margemDespesaFixaPct: number | null;
  custoPorDiaProdutivo: number;
  custoPorHoraProdutiva: number;
  /** Faturamento mínimo do mês para não ter prejuízo. */
  pontoEquilibrio: number;
  /** Ticket médio: informado na configuração, ou o real do período. */
  valorMedioEvento: number | null;
  /** Margem de contribuição que cada evento médio deixa. */
  mcPorEvento: number | null;
  eventosParaEquilibrio: number | null;
  /** Meta de lucro + despesa fixa = o que a margem de contribuição precisa cobrir. */
  resultadoAAlcancar: number;
  metaVendaLiquida: number;
  metaVendaBruta: number;
  eventosParaMeta: number | null;
}

const div = (a: number, b: number): number | null => (b > 0 ? a / b : null);

export function calcularPainel(e: EntradaPainel): Painel {
  const { config: c } = e;
  const mc = c.margem_contribuicao_pct / 100;

  const impostoAnual = e.faturamentoBrutoAnual * (c.aliquota_imposto_pct / 100);
  const faturamentoLiquidoAnual = e.faturamentoBrutoAnual - impostoAnual;

  // Ticket médio: o que o gestor informou manda; sem isso, o real do período.
  const valorMedioEvento =
    c.valor_medio_evento && c.valor_medio_evento > 0
      ? c.valor_medio_evento
      : div(e.faturamentoBrutoAnual, e.eventosNoPeriodo);

  const pontoEquilibrio = mc > 0 ? e.despesaFixaMensal / mc : 0;
  const resultadoAAlcancar = c.meta_lucro_mensal + e.despesaFixaMensal;
  const metaVendaLiquida = mc > 0 ? resultadoAAlcancar / mc : 0;
  // A planilha faz =H23/(100-F26)% — ou seja, "quanto preciso vender para que,
  // tirado o imposto, sobre o líquido de que preciso".
  const metaVendaBruta = metaVendaLiquida / (1 - c.aliquota_imposto_pct / 100);

  return {
    despesaFixaMensal: e.despesaFixaMensal,
    despesaFixaAnual: e.despesaFixaAnual,
    faturamentoBrutoAnual: e.faturamentoBrutoAnual,
    faturamentoBrutoMensalMedio: e.faturamentoBrutoAnual / 12,
    impostoAnual,
    faturamentoLiquidoAnual,
    margemDespesaFixaPct:
      faturamentoLiquidoAnual > 0 ? 100 * (e.despesaFixaAnual / faturamentoLiquidoAnual) : null,
    custoPorDiaProdutivo: e.despesaFixaMensal / c.dias_produtivos,
    custoPorHoraProdutiva: e.despesaFixaMensal / c.dias_produtivos / c.horas_produtivas,
    pontoEquilibrio,
    valorMedioEvento,
    mcPorEvento: valorMedioEvento != null ? valorMedioEvento * mc : null,
    eventosParaEquilibrio: valorMedioEvento ? div(pontoEquilibrio, valorMedioEvento) : null,
    resultadoAAlcancar,
    metaVendaLiquida,
    metaVendaBruta,
    eventosParaMeta: valorMedioEvento ? div(metaVendaBruta, valorMedioEvento) : null,
  };
}

/**
 * Simulação livre: "e se eu quiser lucrar X?" / "e se eu fizer N eventos de Y?"
 *
 * É a mesma conta do painel com outros números na entrada — existe separada
 * para a tela poder mexer nos parâmetros sem gravar nada.
 */
export interface Simulacao {
  /** Quanto o buffet precisa faturar (bruto) para chegar ao lucro desejado. */
  faturamentoNecessario: number;
  /** Quantos eventos, ao ticket informado. */
  eventosNecessarios: number | null;
  /** Se ele fizer exatamente esses eventos: quanto sobra de lucro. */
  lucroNoCenario: number;
  /** Quanto falta (ou sobra) em relação ao que já está faturado no período. */
  diferencaParaOJaFaturado: number;
}

export function simular(entrada: {
  despesaFixaMensal: number;
  margemContribuicaoPct: number;
  aliquotaPct: number;
  lucroDesejado: number;
  ticketMedio: number;
  eventosPlanejados: number;
  jaFaturado: number;
}): Simulacao {
  const mc = entrada.margemContribuicaoPct / 100;
  const liquidoNecessario = mc > 0 ? (entrada.lucroDesejado + entrada.despesaFixaMensal) / mc : 0;
  const faturamentoNecessario = liquidoNecessario / (1 - entrada.aliquotaPct / 100);

  const receitaDoCenario = entrada.ticketMedio * entrada.eventosPlanejados;
  const liquidoDoCenario = receitaDoCenario * (1 - entrada.aliquotaPct / 100);
  const lucroNoCenario = liquidoDoCenario * mc - entrada.despesaFixaMensal;

  return {
    faturamentoNecessario,
    eventosNecessarios: entrada.ticketMedio > 0 ? faturamentoNecessario / entrada.ticketMedio : null,
    lucroNoCenario,
    diferencaParaOJaFaturado: faturamentoNecessario - entrada.jaFaturado,
  };
}

// ── Formatação ─────────────────────────────────────────────────────────────

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const BRL_CURTO = new Intl.NumberFormat('pt-BR', {
  style: 'currency', currency: 'BRL', maximumFractionDigits: 0,
});

export const brl = (v: number | null | undefined): string =>
  v == null || Number.isNaN(v) ? '—' : BRL.format(v);

/** Sem centavos — para os cartões do painel, onde o centavo só polui. */
export const brlCurto = (v: number | null | undefined): string =>
  v == null || Number.isNaN(v) ? '—' : BRL_CURTO.format(v);

export const pct = (v: number | null | undefined, casas = 1): string =>
  v == null || Number.isNaN(v) ? '—' : `${v.toFixed(casas).replace('.', ',')}%`;

/** Número com uma casa, para "2,4 eventos". */
export const num = (v: number | null | undefined, casas = 1): string =>
  v == null || Number.isNaN(v) ? '—' : v.toFixed(casas).replace('.', ',');

/**
 * Texto digitado em campo de dinheiro → número.
 * Aceita "1.234,56", "1234,56", "1234.56" e "R$ 1.234,56".
 */
export function paraNumero(texto: string): number {
  const limpo = String(texto).replace(/[^\d,.-]/g, '');
  if (!limpo) return 0;
  // Com vírgula, ela é o separador decimal e o ponto é milhar (padrão pt-BR).
  const normalizado = limpo.includes(',')
    ? limpo.replace(/\./g, '').replace(',', '.')
    : limpo;
  const n = Number(normalizado);
  return Number.isFinite(n) ? n : 0;
}

/** Número → texto do campo de dinheiro (sem o "R$", que fica no prefixo). */
export function paraTextoDinheiro(v: number | null | undefined): string {
  if (v == null || Number.isNaN(v)) return '';
  return v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// ── Datas (ISO aaaa-mm-dd, como no resto do sistema) ───────────────────────

export const hojeIso = (): string => diaDe(new Date());

/**
 * Dia (aaaa-mm-dd) de um instante, no fuso de quem está olhando.
 *
 * `criado_em`/`atualizado_em` chegam do banco em UTC. Cortar os dez primeiros
 * caracteres da string parece funcionar e erra por um dia toda vez que o
 * registro nasce depois das 21h de Brasília — que é exatamente quando o gestor
 * de buffet está lançando as contas.
 */
export const diaDe = (instante: string | Date): string => {
  const d = instante instanceof Date ? instante : new Date(instante);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
};

/** Primeiro e último dia de um ano, em ISO. */
export const faixaDoAno = (ano: number): { de: string; ate: string } => ({
  de: `${ano}-01-01`,
  ate: `${ano}-12-31`,
});

/** Primeiro e último dia de um mês (mes: 1..12). */
export const faixaDoMes = (ano: number, mes: number): { de: string; ate: string } => {
  const ultimo = new Date(ano, mes, 0).getDate();
  const mm = String(mes).padStart(2, '0');
  return { de: `${ano}-${mm}-01`, ate: `${ano}-${mm}-${String(ultimo).padStart(2, '0')}` };
};

export const MESES_CURTOS = [
  'jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez',
];

export const MESES_LONGOS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

/** "mar/2027" a partir de um ISO — o formato de fim de parcelamento. */
export const mesAno = (iso: string): string => {
  const [ano, mes] = iso.split('-');
  return `${MESES_CURTOS[Number(mes) - 1]}/${ano}`;
};

/** "15/03/2026" a partir de um ISO — a data como o gestor escreve. */
export const dataBr = (iso: string): string => {
  const [ano, mes, dia] = iso.split('-');
  return `${dia}/${mes}/${ano}`;
};

/** Soma meses a uma data ISO mantendo o dia (ou o último do mês, se não existir). */
export function somarMeses(iso: string, meses: number): string {
  const [a, m, d] = iso.split('-').map(Number);
  const alvo = new Date(a, m - 1 + meses, 1);
  const ultimoDia = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate();
  const dia = Math.min(d, ultimoDia);
  return `${alvo.getFullYear()}-${String(alvo.getMonth() + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/**
 * Divide um valor em N parcelas SEM perder centavo: as primeiras absorvem o
 * resto do arredondamento. R$ 1.000 em 3 vira 333,34 + 333,33 + 333,33.
 */
export function dividirEmParcelas(total: number, n: number): number[] {
  if (n <= 0) return [];
  const centavos = Math.round(total * 100);
  const base = Math.floor(centavos / n);
  const resto = centavos - base * n;
  return Array.from({ length: n }, (_, i) => (base + (i < resto ? 1 : 0)) / 100);
}

/**
 * Os VENCIMENTOS de um parcelamento, no modelo do método: a cobrança acontece
 * ANTES da festa. As N datas se distribuem por igual entre a primeira cobrança
 * (o sinal — por padrão, hoje) e a data do evento, com a última caindo NO dia
 * do evento ("o resto no dia"). Realizar evento de cliente devendo é o
 * prejuízo que o método manda evitar — um default que começasse a cobrar na
 * festa e terminasse depois dela agendaria exatamente esse erro.
 *
 * Sem data de evento, ou com ela no passado (ou antes da primeira cobrança),
 * cai no carnê clássico: mensal para a frente a partir da primeira — é a
 * cobrança de um serviço já prestado, e aí não existe "antes da festa".
 */
export function vencimentosAteOEvento(
  primeira: string, dataEvento: string | null | undefined, n: number,
): string[] {
  const qtd = Math.max(1, Math.floor(n) || 1);
  if (!dataEvento || dataEvento <= primeira) {
    return Array.from({ length: qtd }, (_, i) => somarMeses(primeira, i));
  }
  if (qtd === 1) return [primeira];
  const ini = new Date(`${primeira}T00:00:00`);
  const dias = Math.round(
    (new Date(`${dataEvento}T00:00:00`).getTime() - ini.getTime()) / 86400000,
  );
  return Array.from({ length: qtd }, (_, i) => {
    const d = new Date(ini);
    d.setDate(d.getDate() + Math.round((dias * i) / (qtd - 1)));
    return diaDe(d);
  });
}

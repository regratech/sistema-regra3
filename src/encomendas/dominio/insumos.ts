import { normalizarNome, type TabelaDePrecos } from './custos';
import { ErroDeAcesso } from './erros';
import type { Receita } from './produtos';

/** Unidades aceitas no estoque, nos insumos e nos componentes das receitas novas. */
export const UNIDADES = ['g', 'kg', 'ml', 'L', 'und'] as const;
export type Unidade = (typeof UNIDADES)[number];
export type Grandeza = 'massa' | 'volume' | 'unidade';

/** Conversão pedida entre grandezas diferentes (massa, volume, unidade) ou unidade desconhecida: nunca é presumida. */
export class ErroDeUnidade extends ErroDeAcesso {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroDeUnidade';
  }
}

/** Grandeza e quanto vale na unidade-base da grandeza (g, ml, und). */
const TABELA: Record<Unidade, { grandeza: Grandeza; fator: number }> = {
  g: { grandeza: 'massa', fator: 1 },
  kg: { grandeza: 'massa', fator: 1000 },
  ml: { grandeza: 'volume', fator: 1 },
  L: { grandeza: 'volume', fator: 1000 },
  und: { grandeza: 'unidade', fator: 1 },
};
/** A unidade em que o preço das receitas é guardado (`TabelaDePrecos`): por kg, por L ou por unidade. */
const UNIDADE_DO_PRECO: Record<Grandeza, Unidade> = { massa: 'kg', volume: 'L', unidade: 'und' };

const ESCRITAS: Record<string, Unidade> = {
  g: 'g',
  gr: 'g',
  grama: 'g',
  gramas: 'g',
  kg: 'kg',
  quilo: 'kg',
  quilos: 'kg',
  kilo: 'kg',
  kilos: 'kg',
  ml: 'ml',
  mililitro: 'ml',
  mililitros: 'ml',
  l: 'L',
  lt: 'L',
  litro: 'L',
  litros: 'L',
  und: 'und',
  un: 'und',
  unid: 'und',
  unidade: 'und',
  unidades: 'und',
};

/** A unidade escrita de qualquer jeito ("KG", "Unid.", "litros"); `null` quando não é uma unidade conhecida. */
export function lerUnidade(texto: unknown): Unidade | null {
  if (typeof texto !== 'string') return null;
  return ESCRITAS[normalizarNome(texto).replace(/\.$/, '')] ?? null;
}

export const ehUnidade = (u: unknown): u is Unidade => typeof u === 'string' && (UNIDADES as readonly string[]).includes(u);

function exigirUnidade(u: string): Unidade {
  const lida = ehUnidade(u) ? u : lerUnidade(u);
  if (!lida) throw new ErroDeUnidade(`Unidade desconhecida: "${u}".`);
  return lida;
}

export const grandezaDe = (u: string): Grandeza => TABELA[exigirUnidade(u)].grandeza;

/** As duas unidades medem a mesma grandeza (dá para converter)? Unidade desconhecida nunca converte. */
export function mesmaGrandeza(a: string, b: string): boolean {
  const ua = ehUnidade(a) ? a : lerUnidade(a);
  const ub = ehUnidade(b) ? b : lerUnidade(b);
  return ua !== null && ub !== null && TABELA[ua].grandeza === TABELA[ub].grandeza;
}

/** Converte só dentro da mesma grandeza (g ↔ kg, ml ↔ L, und ↔ und); entre grandezas é erro, nunca um palpite. */
export function converter(quantidade: number, de: string, para: string): number {
  const a = exigirUnidade(de);
  const b = exigirUnidade(para);
  if (a === b) return quantidade;
  if (TABELA[a].grandeza !== TABELA[b].grandeza) throw new ErroDeUnidade(`Não é possível converter ${a} em ${b}: são medidas diferentes.`);
  return (quantidade * TABELA[a].fator) / TABELA[b].fator;
}

export const ALERTAS = ['atingir', 'abaixo'] as const;
/**
 * O aviso do estoque é opcional e sempre diz "quando restar esta quantidade ou menos" (`estoqueMinimo`, saldo ≤
 * quantidade): é o modo 'atingir'. O modo 'abaixo' (saldo < mínimo) é de dados antigos: vale como 'atingir' e sai ao
 * ler e ao gravar (decisão da dona em 14/10/2026). O tipo fica para os dados guardados continuarem válidos.
 */
export type AlertaQuando = (typeof ALERTAS)[number];

/** O insumo com o aviso do jeito de hoje: o modo antigo 'abaixo' vira 'atingir' (a quantidade fica). */
export const comAvisoAtual = <T extends Pick<Insumo, 'alertaQuando'>>(i: T): T => (i.alertaQuando === 'atingir' ? i : { ...i, alertaQuando: 'atingir' });

/** Os insumos que nasceram dos ingredientes das receitas da planilha e não estão na planilha de insumos ficam neste grupo. */
// padrão-dos-textos: manter (é o valor guardado nos insumos; na tela ele passa por `rotuloDaCategoria`)
export const CATEGORIA_DAS_RECEITAS = 'Itens das receitas';

/** De onde veio um preço de base (pesquisa de mercado): mostrado, discreto, no detalhe do item. */
export interface OrigemDoPrecoDeBase {
  fonte: string;
  /** Data da pesquisa, como veio no arquivo (AAAA-MM-DD). */
  data: string;
}

export interface Insumo {
  id: string;
  /** "Código" da planilha de insumos da dona (ex.: MPAV014). Pode repetir entre itens e pode faltar. */
  codigo?: string;
  /** "Descrição": o nome do produto. */
  nome: string;
  /** Só organiza e filtra a lista (não é campo da ficha). `''` = Sem Categoria. */
  categoria: string;
  subcategoria?: string;
  unidade: Unidade;
  /**
   * Fator De Correção, vindo da planilha (não é editado na tela). Ausente = "Sem FC": o Rendimento e o Custo Líquido
   * não são calculados (nunca se presume 1).
   */
  fc?: number;
  /** Como a planilha mede o item que entra por unidade: Bandeja, Pacote, Caixa ou Fardo (só informativo). */
  tipoDeEmbalagem?: string;
  /** Campo antigo, que a ficha não pede mais (decisão da dona em 13/10/2026). */
  pesoPorEmbalagemG?: number;
  /**
   * O "Preço De Compra Por Unidade" é `precoPorEmbalagem ÷ quantidadeNaEmbalagem` (`precoPorUnidade`). A ficha grava
   * sempre a embalagem de 1 unidade; quantidades diferentes de 1 só existem em dados antigos.
   */
  precoPorEmbalagem: number;
  /** Quanto vem na embalagem, na unidade do insumo. */
  quantidadeNaEmbalagem: number;
  /** "Sem Preço": o item ainda não tem preço nenhum (o `precoPorEmbalagem` fica 0 e não vale em conta nenhuma). */
  semPreco?: boolean;
  /**
   * Presente quando o preço em uso é um "Preço De Base" (pesquisa de mercado, não digitado pela dona). Some assim que
   * a dona digita ou confirma o preço. Um preço de base nunca liga `precoDefinido`.
   */
  precoDeBase?: OrigemDoPrecoDeBase;
  /** Quantidade mínima para alerta, SEMPRE na unidade do insumo (as contas comparam com o saldo, também nela). */
  estoqueMinimo?: number;
  /**
   * A unidade em que a dona escreveu o aviso (500 g num insumo em kg): só para mostrar. A quantidade fica guardada em
   * `estoqueMinimo`, já convertida para a unidade do insumo. Só existe com o aviso e dentro da mesma medida.
   */
  unidadeDoAviso?: Unidade;
  alertaQuando: AlertaQuando;
  /**
   * O preço foi editado ou importado pela dona. Só então ele entra na conta das receitas; sem isso (insumo nascido da
   * planilha), cada receita continua com o preço que tem na própria linha.
   */
  precoDefinido?: boolean;
  /** Nomes antigos (normalizados) pelos quais as receitas ainda o chamam; preenchido sozinho ao renomear. */
  outrosNomes?: string[];
  /** Saldo na unidade do insumo. Só muda por movimentação (`estoque.lancar`); salvar o insumo nunca mexe nele. */
  saldo: number;
  /** Data da última movimentação; ausente = nunca movimentado. */
  ultimaMovimentacaoEm?: string;
  /**
   * `false`: desativado (o insumo tem histórico ou ligações, então não pode ser excluído). Some das listas de escolha e,
   * de início, da lista de Insumos (um filtro mostra); pode ser reativado. Sem o campo, está ativo.
   */
  ativo?: boolean;
  /**
   * "Não uso" (pedido da dona de 03/11/2026): o item não entra na lista de compras por nada automático (alerta do
   * estoque, pedido, Ordem de Produção, receita, evento ou PAX). Só existe quando verdadeiro.
   */
  naoUso?: true;
  /** Trazido do Regra 3 pelo botão "Produtos Festa salva" (05/11/2026): o id dele no Regra 3. Só estes saem por "Excluir" ali. */
  origemNoRegra3?: string;
}

/** O que a dona preenche no cadastro (o saldo não é campo editável). */
export type DadosDoInsumo = Omit<Insumo, 'id' | 'saldo' | 'ultimaMovimentacaoEm' | 'outrosNomes' | 'origemNoRegra3'> & { id?: string };

export const chaveDoInsumo = (nome: string) => normalizarNome(nome);
/** Todos os nomes (normalizados) que apontam para o insumo. */
export const chavesDoInsumo = (i: Pick<Insumo, 'nome' | 'outrosNomes'>): string[] => [...new Set([chaveDoInsumo(i.nome), ...(i.outrosNomes ?? [])])];

export function insumoPeloNome<T extends Pick<Insumo, 'nome' | 'outrosNomes'>>(insumos: readonly T[], nome: string): T | undefined {
  const chave = chaveDoInsumo(nome);
  return insumos.find((i) => chaveDoInsumo(i.nome) === chave) ?? insumos.find((i) => chavesDoInsumo(i).includes(chave));
}

type Preco = Pick<Insumo, 'unidade' | 'precoPorEmbalagem' | 'quantidadeNaEmbalagem'>;

/** O insumo tem Fator De Correção (número maior que zero)? Sem ele é "Sem FC". */
export const temFC = <T extends Pick<Insumo, 'fc'>>(i: T): i is T & { fc: number } => typeof i.fc === 'number' && Number.isFinite(i.fc) && i.fc > 0;

/** Rendimento (%) = 100 ÷ FC, em número inteiro (FC 1,02 → 98; FC 0,54 → 185). */
export const rendimentoPercentual = (fc: number): number => Math.round(100 / fc);

/** Custo Líquido = Preço De Compra × FC, com duas casas (6,98 × 1,02 = 7,12; 6,00 × 0,54 = 3,24). */
export const custoLiquido = (precoDeCompra: number, fc: number): number => Math.round((precoDeCompra * fc + 1e-9) * 100) / 100;

export type SituacaoDoPreco = 'sem' | 'base' | 'ajustado';

/**
 * "Sem Preço" (nenhum preço ainda), "Preço De Base" (veio da pesquisa de mercado) ou "Preço Ajustado" (o preço é da
 * dona: digitado, importado ou o que já vinha nas receitas da planilha dela).
 */
export function situacaoDoPreco(i: Pick<Insumo, 'semPreco' | 'precoDeBase'>): SituacaoDoPreco {
  if (i.semPreco) return 'sem';
  return i.precoDeBase ? 'base' : 'ajustado';
}

/** Preço de 1 unidade do insumo (1 g, 1 kg, 1 ml, 1 L ou 1 und, conforme a unidade dele). */
export const precoPorUnidade = (i: Preco): number => (i.quantidadeNaEmbalagem > 0 ? i.precoPorEmbalagem / i.quantidadeNaEmbalagem : 0);

/** Custo proporcional: preço da embalagem ÷ quantidade na embalagem × quantidade usada (R$ 20 / 1000 g → 100 g = R$ 2,00). */
export function custoProporcional(i: Preco, quantidade: number, unidade: string = i.unidade): number {
  return precoPorUnidade(i) * converter(quantidade, unidade, i.unidade);
}

/** Preço como as receitas da planilha guardam: por kg, por L ou por unidade. */
export function precoBase(i: Preco): number {
  const naBase = converter(i.quantidadeNaEmbalagem, i.unidade, UNIDADE_DO_PRECO[grandezaDe(i.unidade)]);
  return naBase > 0 ? i.precoPorEmbalagem / naBase : 0;
}

/** O preço da embalagem que dá `base` (por kg, L ou und) sem mexer na unidade nem na quantidade da embalagem. */
export function precoDaEmbalagemPeloPrecoBase(i: Pick<Insumo, 'unidade' | 'quantidadeNaEmbalagem'>, base: number): number {
  return base * converter(i.quantidadeNaEmbalagem, i.unidade, UNIDADE_DO_PRECO[grandezaDe(i.unidade)]);
}

/**
 * A tabela de preços das receitas (`calcularReceita`, `custoDoProduto`, `origemDoCusto`): só os insumos com preço
 * definido pela dona, pelo nome normalizado (e pelos nomes antigos). Os demais ficam de fora: a linha da receita usa o
 * preço da planilha, e nenhum custo muda sozinho.
 */
export function tabelaDePrecosDosInsumos(insumos: readonly Insumo[]): TabelaDePrecos {
  const tabela: TabelaDePrecos = {};
  for (const i of insumos) if (i.precoDefinido) for (const chave of chavesDoInsumo(i)) tabela[chave] = precoBase(i);
  return tabela;
}

const numero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Os erros do cadastro (vazio = pode salvar). `existentes`: o cadastro atual, para recusar nome repetido. */
export function validarInsumo(dados: Partial<DadosDoInsumo>, existentes: readonly Pick<Insumo, 'id' | 'nome' | 'outrosNomes'>[] = []): string[] {
  const erros: string[] = [];
  const nome = (dados.nome ?? '').trim();
  if (!nome) erros.push('Informe o nome.');
  if (!ehUnidade(dados.unidade)) erros.push('Informe a unidade (g, kg, ml, L ou und).');
  // item "Sem Preço" não precisa de preço; qualquer outro, sim
  const semPreco = dados.semPreco === true && (dados.precoPorEmbalagem === undefined || dados.precoPorEmbalagem === 0);
  if (!semPreco) {
    if (!numero(dados.precoPorEmbalagem)) erros.push('Informe o preço de compra.');
    else if (dados.precoPorEmbalagem < 0) erros.push('O preço de compra não pode ser negativo.');
  }
  if (dados.fc !== undefined && !(numero(dados.fc) && dados.fc > 0)) erros.push('O fator de correção precisa ser maior que zero.');
  if (!numero(dados.quantidadeNaEmbalagem)) erros.push('Informe a quantidade na embalagem.');
  else if (!(dados.quantidadeNaEmbalagem > 0)) erros.push('A quantidade na embalagem precisa ser maior que zero.');
  if (dados.pesoPorEmbalagemG !== undefined && !(numero(dados.pesoPorEmbalagemG) && dados.pesoPorEmbalagemG >= 0))
    erros.push('O peso por embalagem não pode ser negativo.');
  if (dados.estoqueMinimo !== undefined && !(numero(dados.estoqueMinimo) && dados.estoqueMinimo >= 0)) erros.push('O estoque mínimo não pode ser negativo.');
  if (dados.alertaQuando !== undefined && !(ALERTAS as readonly string[]).includes(dados.alertaQuando)) erros.push('Escolha quando o alerta do estoque mínimo aparece.');
  if (nome) {
    const chave = chaveDoInsumo(nome);
    if (existentes.some((e) => e.id !== dados.id && chavesDoInsumo(e).includes(chave))) erros.push('Já existe um insumo com esse nome.');
  }
  return erros;
}

const texto = (t: string | undefined) => (t ?? '').replace(/\s+/g, ' ').trim();
/** Só os campos do cadastro, limpos (campo opcional vazio não é guardado). */
function camposDoCadastro(d: DadosDoInsumo) {
  const subcategoria = texto(d.subcategoria);
  return {
    nome: texto(d.nome),
    categoria: texto(d.categoria),
    ...(subcategoria ? { subcategoria } : {}),
    unidade: d.unidade,
    ...(d.pesoPorEmbalagemG !== undefined ? { pesoPorEmbalagemG: d.pesoPorEmbalagemG } : {}),
    precoPorEmbalagem: d.precoPorEmbalagem,
    quantidadeNaEmbalagem: d.quantidadeNaEmbalagem,
    ...(d.estoqueMinimo !== undefined ? { estoqueMinimo: d.estoqueMinimo } : {}),
    ...(d.estoqueMinimo !== undefined && ehUnidade(d.unidadeDoAviso) && mesmaGrandeza(d.unidadeDoAviso, d.unidade) ? { unidadeDoAviso: d.unidadeDoAviso } : {}),
    // o aviso é sempre "quando restar a quantidade ou menos" (ver `AlertaQuando`)
    alertaQuando: 'atingir' as const,
    ...(d.naoUso ? { naoUso: true as const } : {}),
  };
}

/** O que vem da planilha de insumos e a tela não edita: só entra na criação (ou pela importação). */
function camposDaPlanilha(d: Pick<Insumo, 'codigo' | 'fc' | 'tipoDeEmbalagem'>) {
  const codigo = texto(d.codigo);
  const tipoDeEmbalagem = texto(d.tipoDeEmbalagem);
  return { ...(codigo ? { codigo } : {}), ...(temFC(d) ? { fc: d.fc } : {}), ...(tipoDeEmbalagem ? { tipoDeEmbalagem } : {}) };
}

/**
 * Um insumo novo do cadastro (ou da importação): nasce sem saldo. Com preço, ele é da dona e já vale nas contas
 * (`precoDefinido`); sem preço (`semPreco`), fica "Sem Preço" e não vale em conta nenhuma.
 */
export function novoInsumo(dados: DadosDoInsumo, idsUsados: readonly string[]): Insumo {
  const campos = camposDoCadastro(dados);
  const semPreco = dados.semPreco === true && !(campos.precoPorEmbalagem > 0);
  return {
    id: criarId(dados.nome, idsUsados, 'insumo'),
    ...campos,
    ...(semPreco ? { precoPorEmbalagem: 0 } : {}),
    ...camposDaPlanilha(dados),
    ...(semPreco ? { semPreco: true, precoDefinido: false } : { precoDefinido: true }),
    saldo: 0,
  };
}

export const MENSAGEM_UNIDADE_COM_MOVIMENTACAO = 'Este insumo já tem movimentações no estoque: a unidade só pode mudar dentro da mesma medida (g e kg, ou ml e L).';

/**
 * O insumo guardado com os dados novos do cadastro. O saldo não vem do cadastro: fica o guardado (convertido, se a
 * unidade mudou dentro da mesma grandeza; mudar de grandeza com movimentações é recusado). Ao renomear, o nome antigo
 * continua apontando para ele (as receitas não perdem a ligação). O preço passa a valer nas receitas (`precoDefinido`)
 * quando muda, ou quando `dados.precoDefinido` vem verdadeiro; depois de definido, não volta atrás.
 */
export function atualizarInsumo(atual: Insumo, dados: DadosDoInsumo): Insumo {
  const campos = camposDoCadastro(dados);
  const mesma = mesmaGrandeza(atual.unidade, campos.unidade);
  if (!mesma && atual.ultimaMovimentacaoEm !== undefined) throw new ErroDeAcesso(MENSAGEM_UNIDADE_COM_MOVIMENTACAO);
  const mudouOPreco = Math.abs(precoBaseSeguro(atual) - precoBaseSeguro(campos)) > 1e-9 || !mesma;
  const confirmado = dados.precoDefinido === true;
  // "Sem Preço" continua assim até chegar um preço maior que zero.
  const semPreco = (atual.semPreco === true || dados.semPreco === true) && !(campos.precoPorEmbalagem > 0);
  // O preço de base valia para a medida antiga: trocar de medida (kg por und) sem informar o preço deixa o item "Sem Preço".
  const baseSemMedida = !!atual.precoDeBase && !mesma && !confirmado && Math.abs(precoPorUnidade(atual) - precoPorUnidade(campos)) < 1e-9;
  const ficaSemPreco = semPreco || baseSemMedida;
  // Continua "Preço De Base" enquanto a dona não digita outro valor nem confirma o que está lá.
  const continuaDeBase = !!atual.precoDeBase && !ficaSemPreco && !mudouOPreco && !confirmado;
  const outrosNomes = [...new Set([...(atual.outrosNomes ?? []), chaveDoInsumo(atual.nome)])].filter((n) => n !== chaveDoInsumo(campos.nome));
  return {
    id: atual.id,
    ...campos,
    ...(ficaSemPreco ? { precoPorEmbalagem: 0, quantidadeNaEmbalagem: 1, semPreco: true } : {}),
    // código, FC e tipo de embalagem vêm da planilha: salvar o cadastro nunca os troca
    ...camposDaPlanilha(atual),
    ...(continuaDeBase ? { precoDeBase: atual.precoDeBase } : {}),
    precoDefinido: ficaSemPreco ? false : continuaDeBase ? atual.precoDefinido === true : atual.precoDefinido === true || confirmado || mudouOPreco,
    ...(outrosNomes.length ? { outrosNomes } : {}),
    saldo: mesma ? converter(atual.saldo, atual.unidade, campos.unidade) : 0,
    ...(atual.ultimaMovimentacaoEm !== undefined ? { ultimaMovimentacaoEm: atual.ultimaMovimentacaoEm } : {}),
    // salvar o cadastro não reativa: só `insumos.definirAtivo` muda isso
    ...(atual.ativo === false ? { ativo: false } : {}),
    // a origem do Regra 3 ("Produtos Festa salva") fica: salvar o cadastro não a tira
    ...(atual.origemNoRegra3 !== undefined ? { origemNoRegra3: atual.origemNoRegra3 } : {}),
  };
}
const precoBaseSeguro = (i: Preco) => (ehUnidade(i.unidade) ? precoBase(i) : 0);

export type SituacaoDoEstoque ='Normal' | 'Baixo' | 'Zerado';
type Saldo = Pick<Insumo, 'saldo' | 'estoqueMinimo' | 'alertaQuando' | 'naoUso'>;

/** Folga das contas com quantidades quebradas. */
const FOLGA = 1e-9;

/** Zerado (saldo zero), Baixo (restou a quantidade do aviso ou menos) ou Normal (também quando não há aviso). */
export function situacaoDoEstoque(i: Saldo): SituacaoDoEstoque {
  if (!(i.saldo > FOLGA)) return 'Zerado';
  if (i.estoqueMinimo === undefined) return 'Normal';
  return i.saldo <= i.estoqueMinimo + FOLGA ? 'Baixo' : 'Normal';
}

export type MotivoDoAlerta = 'zerado' | 'minimo';

/**
 * O insumo pede compra? `'zerado'` (o saldo zerou), `'minimo'` (atingiu ou ficou abaixo do mínimo) ou `null`.
 * REGRA PENDENTE: insumo sem estoque mínimo e que nunca teve movimentação (todos os que nasceram das receitas) não
 * avisa: o saldo dele ainda não "zerou", só nunca foi informado. Sem isso a lista de compras nasceria com tudo.
 */
export function alertaDoInsumo(i: Saldo & Pick<Insumo, 'ultimaMovimentacaoEm'>): MotivoDoAlerta | null {
  if (i.naoUso) return null;
  const situacao = situacaoDoEstoque(i);
  if (situacao === 'Normal') return null;
  if (situacao === 'Baixo') return 'minimo';
  return i.estoqueMinimo !== undefined || i.ultimaMovimentacaoEm !== undefined ? 'zerado' : null;
}

/** O insumo desse nome (como as contas o acham) está marcado como "Não uso"? */
export function insumoSemUso(insumos: readonly Pick<Insumo, 'nome' | 'outrosNomes' | 'naoUso'>[], nome: string): boolean {
  return insumoPeloNome(insumos, nome)?.naoUso === true;
}

/** Os ingredientes sem os dos insumos marcados como "Não uso" (eles não entram em compra automática). */
export function semOsNaoUsados<T extends { nome: string }>(ingredientes: readonly T[], insumos: readonly Pick<Insumo, 'nome' | 'outrosNomes' | 'naoUso'>[]): T[] {
  return ingredientes.filter((i) => !insumoSemUso(insumos, i.nome));
}

/**
 * Quanto falta para o saldo voltar ao mínimo (0 sem mínimo, ou com o saldo exatamente no mínimo).
 * REGRA PENDENTE: quanto sugerir comprar num alerta; por ora a lista leva só o que falta para o mínimo e a dona edita.
 */
export const faltaParaOMinimo = (i: Pick<Insumo, 'saldo' | 'estoqueMinimo'>): number => Math.max(0, (i.estoqueMinimo ?? 0) - i.saldo);

/**
 * O que a tela manda ao gravar o "Preço De Compra Por Unidade": embalagem de 1 unidade, e o preço passa a ser da dona
 * (deixa de ser "Sem Preço" ou "Preço De Base" e vale nas contas das receitas).
 */
export const dadosComPrecoDeCompra = (i: Insumo, precoDeCompra: number): DadosDoInsumo => ({ ...i, precoPorEmbalagem: precoDeCompra, quantidadeNaEmbalagem: 1, precoDefinido: true });
/**
 * A compra inteira (12/11/2026, só na biblioteca dos modelos, decisão 6.5 da dona): a quantidade da compra (na unidade
 * do insumo) e o preço dela (5 kg por R$ 25). A conta por unidade continua a de sempre (`precoPorUnidade`: R$ 5 o kg).
 */
export const dadosComACompra = (i: Insumo, quantidade: number, preco: number): DadosDoInsumo => ({ ...i, quantidadeNaEmbalagem: quantidade, precoPorEmbalagem: preco, precoDefinido: true });

/**
 * O que a tela manda ao trocar a "Unidade". Dentro da mesma medida (kg e g, L e ml) o preço e o mínimo do estoque
 * acompanham (R$ 6,98 por kg são R$ 0,00698 por g): o valor real não muda, e o preço continua de quem era (de base,
 * da dona ou das receitas). Para outra medida (kg por und) o número do preço fica como está, para a dona corrigir.
 */
export function dadosComUnidade(i: Insumo, unidade: Unidade): DadosDoInsumo {
  const porUnidade = precoPorUnidade(i);
  if (!mesmaGrandeza(i.unidade, unidade)) return { ...i, unidade, precoPorEmbalagem: porUnidade, quantidadeNaEmbalagem: 1 };
  const umaNova = converter(1, unidade, i.unidade); // quanto 1 unidade nova vale na antiga
  return {
    ...i,
    unidade,
    precoPorEmbalagem: porUnidade * umaNova,
    quantidadeNaEmbalagem: 1,
    ...(i.estoqueMinimo !== undefined ? { estoqueMinimo: converter(i.estoqueMinimo, i.unidade, unidade) } : {}),
  };
}

export interface GrupoDeInsumos {
  /** Nome normalizado da categoria (`''` = Sem Categoria): é o que os filtros comparam. */
  chave: string;
  /** O nome como está no cadastro (o primeiro encontrado). */
  nome: string;
  quantidade: number;
  subcategorias: { chave: string; nome: string; quantidade: number }[];
}

export const chaveDaCategoria = (categoria: string | undefined) => normalizarNome(categoria ?? '');

/**
 * As categorias em uso, com quantos itens cada uma tem e as suas subcategorias: em ordem alfabética, com "Itens das
 * receitas" e os sem categoria no fim. Maiúsculas, acentos e espaços não separam categorias.
 */
export function gruposDeInsumos(insumos: readonly Pick<Insumo, 'categoria' | 'subcategoria'>[]): GrupoDeInsumos[] {
  type Sub = GrupoDeInsumos['subcategorias'][number];
  const grupos = new Map<string, { grupo: GrupoDeInsumos; subs: Map<string, Sub> }>();
  for (const i of insumos) {
    const chave = chaveDaCategoria(i.categoria);
    let achado = grupos.get(chave);
    if (!achado) grupos.set(chave, (achado = { grupo: { chave, nome: (i.categoria ?? '').trim(), quantidade: 0, subcategorias: [] }, subs: new Map() }));
    achado.grupo.quantidade++;
    const sub = chaveDaCategoria(i.subcategoria);
    if (!sub) continue;
    const doGrupo = achado.subs.get(sub);
    if (doGrupo) doGrupo.quantidade++;
    else achado.subs.set(sub, { chave: sub, nome: (i.subcategoria ?? '').trim(), quantidade: 1 });
  }
  const noFim = (g: GrupoDeInsumos) => (g.chave === '' ? 2 : g.chave === chaveDaCategoria(CATEGORIA_DAS_RECEITAS) ? 1 : 0);
  return [...grupos.values()]
    .map(({ grupo, subs }) => ({ ...grupo, subcategorias: [...subs.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')) }))
    .sort((a, b) => noFim(a) - noFim(b) || a.nome.localeCompare(b.nome, 'pt-BR'));
}

/** Categorias em uso, em ordem alfabética (para os filtros). */
export function categoriasDosInsumos(insumos: readonly Pick<Insumo, 'categoria'>[]): string[] {
  return [...new Set(insumos.map((i) => i.categoria.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

/** Identificador a partir do nome (sem acento, minúsculo, com hífens), sem repetir os que já existem. */
export function criarId(nome: string, usados: readonly string[], padrao = 'item'): string {
  const base =
    normalizarNome(nome)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || padrao;
  if (!usados.includes(base)) return base;
  for (let n = 2; ; n++) if (!usados.includes(`${base}-${n}`)) return `${base}-${n}`;
}

/** A unidade do insumo que nasce de uma linha de receita: a embalagem é de 1 kg, 1 L ou 1 und ao preço da linha. */
function unidadeDaLinha(unidade: string): Unidade {
  const lida = lerUnidade(unidade);
  return lida ? UNIDADE_DO_PRECO[TABELA[lida].grandeza] : 'kg';
}

/**
 * Um insumo para cada ingrediente das receitas que não é ligação a outro preparo (pelo nome normalizado), com o preço
 * da planilha (embalagem de 1 kg / 1 L / 1 und ao preço da linha) e `precoDefinido` falso: existe para o estoque e para
 * a dona editar, mas não muda custo nenhum sozinho. `jaExistem`: insumos do cadastro, que não se repetem.
 * REGRA PENDENTE: o mesmo ingrediente aparece com preços diferentes em receitas diferentes (ex.: farinha de trigo a
 * 4,90, 5,00, 5,50 e 5,80); o insumo nasce com o da primeira linha encontrada. Enquanto o preço não for definido, cada
 * receita segue com o seu.
 */
export function insumosDasReceitas(receitas: readonly Receita[], jaExistem: readonly Pick<Insumo, 'id' | 'nome' | 'outrosNomes'>[] = []): Insumo[] {
  const chaves = new Set(jaExistem.flatMap(chavesDoInsumo));
  const ids = jaExistem.map((i) => i.id);
  const novos: Insumo[] = [];
  for (const r of receitas)
    r.blocos.forEach((b, i) =>
      b.ingredientes.forEach((l, j) => {
        const alvo = b.ligacoes?.[j] ?? null;
        if (alvo !== null && alvo !== i && r.blocos[alvo] !== undefined) return; // a linha usa outro preparo da receita
        const chave = chaveDoInsumo(l[0]);
        if (!chave || chaves.has(chave)) return;
        chaves.add(chave);
        const id = criarId(l[0], ids, 'insumo');
        ids.push(id);
        novos.push({
          id,
          nome: l[0].replace(/\s+/g, ' ').trim(),
          categoria: CATEGORIA_DAS_RECEITAS,
          unidade: unidadeDaLinha(l[2]),
          precoPorEmbalagem: l[5] ?? 0,
          quantidadeNaEmbalagem: 1,
          alertaQuando: 'atingir',
          precoDefinido: false,
          saldo: 0,
        });
      }),
    );
  return novos;
}

/**
 * Os preços que a dona já tinha editado nas receitas (tabela antiga, nome normalizado → preço por kg/L/und) passam para
 * os insumos, com `precoDefinido` verdadeiro; nome que não está em insumo nenhum vira um insumo novo.
 */
export function aplicarPrecosAntigos(insumos: readonly Insumo[], antigos: TabelaDePrecos): Insumo[] {
  const lista = [...insumos];
  for (const [nome, preco] of Object.entries(antigos)) {
    if (!numero(preco)) continue;
    const atual = insumoPeloNome(lista, nome);
    if (atual) {
      // o preço passa a ser da dona: deixa de ser "Sem Preço" ou "Preço De Base"
      const { semPreco: _semPreco, precoDeBase: _precoDeBase, ...resto } = atual;
      lista[lista.indexOf(atual)] = { ...resto, precoPorEmbalagem: precoDaEmbalagemPeloPrecoBase(atual, preco), precoDefinido: true };
    } else
      lista.push({
        id: criarId(nome, lista.map((i) => i.id), 'insumo'),
        nome,
        categoria: '',
        unidade: 'kg',
        precoPorEmbalagem: preco,
        quantidadeNaEmbalagem: 1,
        alertaQuando: 'atingir',
        precoDefinido: true,
        saldo: 0,
      });
  }
  return lista;
}

/** O prazo da referência dos preços (pedido da dona: conferir a cada 30 dias). */
export const REFERENCIA_VALE_DIAS = 30;

/**
 * A data da pesquisa mais nova entre os itens que estão com o "Preço De Referência" em uso (AAAA-MM-DD); `null` quando
 * nenhum está. É a data que a tela mostra em "Atualizado em …".
 */
export function dataDaReferencia(insumos: readonly Pick<Insumo, 'semPreco' | 'precoDeBase'>[]): string | null {
  let maisNova: string | null = null;
  for (const i of insumos) {
    const data = i.precoDeBase?.data ?? '';
    if (situacaoDoPreco(i) !== 'base' || !/^\d{4}-\d{2}-\d{2}$/.test(data)) continue;
    if (maisNova === null || data > maisNova) maisNova = data;
  }
  return maisNova;
}

/** Quantos dias se passaram da data da pesquisa (AAAA-MM-DD) até `hoje`, pelo calendário (as horas não contam). */
export function diasDaReferencia(data: string, hoje: Date): number {
  const [a, m, d] = data.split('-').map(Number);
  return Math.round((Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()) - Date.UTC(a, m - 1, d)) / 86_400_000);
}

/** A referência passou do prazo (mais de `REFERENCIA_VALE_DIAS` dias)? Sem data, não há aviso. */
export const referenciaAntiga = (data: string | null, hoje: Date): boolean => data !== null && diasDaReferencia(data, hoje) > REFERENCIA_VALE_DIAS;

/**
 * Os grupos principais da tela de Insumos: só organizam a navegação (as categorias guardadas não mudam). A ordem é a
 * da barra de grupos.
 */
export const GRUPOS_PRINCIPAIS = ['Hortifruti', 'Carnes e Peixes', 'Laticínios e Frios', 'Secos e Mercearia', 'Panificação e Confeitaria', 'Bebidas', 'Congelados', 'Outros'] as const;
export type GrupoPrincipal = (typeof GRUPOS_PRINCIPAIS)[number];

/** Grupo principal → as categorias guardadas dele. O que não está aqui (Snacks, Especiais, Itens das Receitas…) vai para "Outros". */
const CATEGORIAS_DOS_GRUPOS: [GrupoPrincipal, string[]][] = [
  ['Hortifruti', ['HORTIFRUTI', 'FLORES']],
  ['Carnes e Peixes', ['BOVINO', 'AVES', 'SUÍNO', 'OVINO', 'PEIXES / FRUTOS DO MAR']],
  ['Laticínios e Frios', ['LATICÍNIOS', 'EMBUTIDOS']],
  ['Secos e Mercearia', ['SECOS', 'AZEITES, ÓLEOS E TEMPEROS', 'MASSAS', 'MASSAS VEGANAS', 'DRY GOODS', 'GELÉIAS']],
  ['Panificação e Confeitaria', ['PANIFICAÇÃO', 'CONFEITARIA', 'MASSA BASE']],
  ['Bebidas', ['BEBIDAS ALC', 'BEBIDAS NÃO ALC', 'BEBIDAS NÃO ALC CONGELADA']],
  ['Congelados', ['CONGELADOS', 'FRUTA/POLPA CONGELADA', 'LEGUMES/VERDURAS CONG', 'SORVETES']],
];
const GRUPO_DA_CATEGORIA = new Map(CATEGORIAS_DOS_GRUPOS.flatMap(([grupo, categorias]) => categorias.map((c) => [chaveDaCategoria(c), grupo] as const)));

/** O grupo principal de uma categoria guardada (maiúsculas, acentos e espaços não contam). */
export const grupoPrincipal = (categoria: string | undefined): GrupoPrincipal => GRUPO_DA_CATEGORIA.get(chaveDaCategoria(categoria)) ?? 'Outros';

export interface GrupoPrincipalEmUso {
  nome: GrupoPrincipal;
  quantidade: number;
  /** As categorias guardadas que caem neste grupo, com as subcategorias (as de `gruposDeInsumos`). */
  categorias: GrupoDeInsumos[];
}

/** Os grupos principais em uso, na ordem de `GRUPOS_PRINCIPAIS`, com a contagem e as categorias de cada um. */
export function gruposPrincipais(insumos: readonly Pick<Insumo, 'categoria' | 'subcategoria'>[]): GrupoPrincipalEmUso[] {
  const categorias = gruposDeInsumos(insumos);
  return GRUPOS_PRINCIPAIS.map((nome) => {
    const doGrupo = categorias.filter((c) => grupoPrincipal(c.nome) === nome);
    return { nome, quantidade: doGrupo.reduce((s, c) => s + c.quantidade, 0), categorias: doGrupo };
  }).filter((g) => g.quantidade > 0);
}

/** Grafias da mesma palavra que a busca trata como uma só (já normalizadas: sem acento e em minúsculas). */
const SINONIMOS_DA_BUSCA: [RegExp, string][] = [[/\b(mucarela|muzarela|mozarela|mozzarella|muzzarela|mussarella)\b/g, 'mussarela']];
const paraBusca = (texto: string) => SINONIMOS_DA_BUSCA.reduce((t, [de, para]) => t.replace(de, para), normalizarNome(texto));
const ORDEM_PT_BR = new Intl.Collator('pt-BR').compare;

/**
 * A busca da tela de Insumos, pelo nome ou pelo código (sem acento, sem caixa, com as grafias da muçarela). Os mais
 * parecidos vêm primeiro: o nome igual ao termo, depois os que começam por ele, depois os que o têm no meio e, por fim,
 * os achados pelo código; dentro de cada grupo, em ordem alfabética. Sem termo, todos em ordem alfabética.
 */
export function buscarInsumos<T extends Pick<Insumo, 'nome' | 'codigo'>>(insumos: readonly T[], termo: string): T[] {
  const alvo = paraBusca(termo);
  // a mesma ordem do `localeCompare(…, 'pt-BR')`, com um comparador só (criar um a cada comparação pesava a cada tecla)
  const alfabetica = (a: T, b: T) => ORDEM_PT_BR(a.nome, b.nome);
  if (!alvo) return [...insumos].sort(alfabetica);
  const nivel = (i: T): number => {
    const nome = paraBusca(i.nome);
    if (nome === alvo) return 0;
    if (nome.startsWith(alvo)) return 1;
    if (nome.includes(alvo)) return 2;
    return paraBusca(i.codigo ?? '').includes(alvo) ? 3 : -1;
  };
  return insumos
    .map((i) => ({ i, n: nivel(i) }))
    .filter((x) => x.n >= 0)
    .sort((a, b) => a.n - b.n || alfabetica(a.i, b.i))
    .map((x) => x.i);
}

/** A quantidade do aviso digitada em `unidadeDoAviso` (500 g) na unidade do insumo (0,5 kg): é o `estoqueMinimo`. */
export const estoqueMinimoPeloAviso = (quantidade: number, unidadeDoAviso: string, unidadeDoInsumo: string): number =>
  converter(quantidade, unidadeDoAviso, unidadeDoInsumo);

/**
 * As unidades que o aviso do estoque oferece para ESTE insumo (16/10/2026): as da mesma medida do insumo (massa: g e kg;
 * volume: ml e L; unidade: und). O item por unidade mostra também o tipo de embalagem ("und (Bandeja)"): é a mesma
 * unidade, só o nome que a dona reconhece. A quantidade sempre é convertida para a unidade do insumo
 * (`estoqueMinimoPeloAviso`), então a comparação com o saldo não muda.
 */
export function unidadesDoAviso(i: Pick<Insumo, 'unidade' | 'tipoDeEmbalagem'>): { unidade: Unidade; rotulo: string }[] {
  const embalagem = (i.tipoDeEmbalagem ?? '').trim();
  return UNIDADES.filter((u) => mesmaGrandeza(u, i.unidade)).map((u) => ({ unidade: u, rotulo: u === 'und' && embalagem ? `und (${embalagem})` : u }));
}

/** O aviso como a tela mostra: na unidade em que a dona o escreveu (ou na do insumo); `null` sem aviso. */
export function avisoNaUnidade(i: Pick<Insumo, 'estoqueMinimo' | 'unidade' | 'unidadeDoAviso'>): { quantidade: number; unidade: Unidade } | null {
  if (i.estoqueMinimo === undefined) return null;
  const unidade = i.unidadeDoAviso && mesmaGrandeza(i.unidadeDoAviso, i.unidade) ? i.unidadeDoAviso : i.unidade;
  return { quantidade: converter(i.estoqueMinimo, i.unidade, unidade), unidade };
}

export const insumoAtivo = (i: Pick<Insumo, 'ativo'>): boolean => i.ativo !== false;

export const MENSAGEM_INSUMO_EM_USO = 'Este insumo não pode ser excluído: ele tem histórico ou ligações. Você pode desativá-lo.';

/** O que `usosDoInsumo` olha: só as partes que importam de cada cadastro. */
export interface LigacoesDoInsumo {
  receitas: readonly {
    titulo: string;
    blocos: readonly { ingredientes: readonly (readonly unknown[])[]; ligacoes?: readonly (number | null)[] }[];
    componentes?: readonly { tipo: string; id: string }[];
  }[];
  movimentacoes: readonly { alvo: string; alvoId: string }[];
  tarefas: readonly { baixa?: { linhas: readonly { alvo: string; alvoId: string | null }[] }; devolucoes?: readonly { alvo: string; alvoId: string }[] }[];
  listaDeCompras: readonly { chave: string }[];
}

/**
 * Por que o insumo não pode ser excluído (vazio = pode): é ingrediente de uma receita (da planilha, pelo nome e pelos
 * nomes antigos; ou nova, pelo id), tem histórico no estoque (movimentação, saldo ou data da última), aparece numa
 * tarefa de produção ou está na lista de compras. Com qualquer motivo, a saída é desativar: nada fica sem dono.
 */
export function usosDoInsumo(insumo: Pick<Insumo, 'id' | 'nome' | 'outrosNomes' | 'saldo' | 'ultimaMovimentacaoEm'>, ligacoes: LigacoesDoInsumo): string[] {
  const usos: string[] = [];
  const chaves = new Set(chavesDoInsumo(insumo));
  for (const r of ligacoes.receitas) {
    const naPlanilha = r.blocos.some((b, i) =>
      b.ingredientes.some((l, j) => {
        const alvo = b.ligacoes?.[j] ?? null;
        if (alvo !== null && alvo !== i) return false; // a linha usa outro preparo da receita
        return typeof l[0] === 'string' && chaves.has(chaveDoInsumo(l[0]));
      }),
    );
    const naNova = (r.componentes ?? []).some((c) => c.tipo === 'insumo' && c.id === insumo.id);
    if (naPlanilha || naNova) usos.push(`Usado na receita ${r.titulo}.`);
  }
  const temHistorico = ligacoes.movimentacoes.some((m) => m.alvo === 'insumo' && m.alvoId === insumo.id);
  if (temHistorico || Math.abs(insumo.saldo) > FOLGA || insumo.ultimaMovimentacaoEm !== undefined) usos.push('Tem histórico de movimentações.');
  const daTarefa = (l: { alvo: string; alvoId: string | null }) => l.alvo === 'insumo' && l.alvoId === insumo.id;
  if (ligacoes.tarefas.some((t) => (t.baixa?.linhas ?? []).some(daTarefa) || (t.devolucoes ?? []).some(daTarefa))) usos.push('Aparece em tarefas de produção.');
  if (ligacoes.listaDeCompras.some((i) => chaves.has(i.chave))) usos.push('Está na lista de compras.');
  return usos;
}

import type { AjustesItem, Ideia, ItemCardapio, Medida, Produto } from '../modelo';
import { formatarNumero } from '../numeros';
import { dividirNome } from '../textos';
import type { Aviso } from './avisos';

export interface ResultadoItem {
  id: string;
  /** Produto da planilha que dá o custo; null na ficha digitada. */
  produtoId: string | null;
  /** Item escolhido do Guia MIL Ideias; no item da equipe, que entra como as ideias, o id dele no Banco de itens. */
  ideiaId: string | null;
  /** true = item do Guia ou da equipe sem produto: o custo vem da ficha digitada (peso e preço podem ainda faltar). */
  fichaDigitada: boolean;
  /**
   * Bloco em que o item conta ("escolher N", alvo de gramas, peso). Nos itens do Guia é o bloco da parte
   * (seção 5.7); fica '' quando a ideia vem da ligação do próprio grupo (conta só na quantidade do grupo). No item
   * da equipe, a categoria dele.
   */
  blocoId: string;
  subgrupoId: string | null;
  nome: string;
  descricao: string;
  medida: Medida;
  modoQuantidade: Produto['quantidade']['tipo'];
  porPax: number;
  /** Porções (ou unidades) servidas. */
  porcoes: number;
  pesoUnitario: number;
  /** porções × peso, em g ou mL. */
  total: number;
  fc: number;
  embalagem: number;
  compraPor: Produto['compraPor'];
  compraAuto: number;
  /** Quantidade de compra (digitada ou automática). */
  compra: number;
  compraManual: boolean;
  unidade: string;
  precoUnitario: number;
  /**
   * true = nem a base nem a equipe deram preço (o preço vale 0 e o campo aparece vazio). O aviso é `semPreco`
   * nos itens da planilha e `fichaIncompleta` na ficha digitada.
   */
  semPreco: boolean;
  custo: number;
  custoPorPessoa: number;
  /** Gramas servidas (0 para bebidas em mL). */
  gramas: number;
  /** Campos com valor digitado pelo usuário. */
  ajustados: (keyof AjustesItem)[];
  avisos: Aviso[];
}

/** Unidade de compra padrão (seção 8, passo 4). */
export function unidadeCompra(dados: { compraPor: Produto['compraPor']; medida: Medida; embalagem: number }): string {
  if (dados.compraPor === 'unidade') return 'un';
  if (dados.embalagem === 1000) return dados.medida === 'ML' ? 'L' : 'kg';
  if (dados.medida === 'ML') return `emb. ${formatarNumero(dados.embalagem / 1000)} L`;
  return `emb. ${formatarNumero(dados.embalagem)} g`;
}

/** Preço unitário que faz o item custar `total` (total do item digitado). null sem quantidade de compra. */
export function precoUnitarioParaTotal(total: number, compra: number): number | null {
  return compra > 0 ? total / compra : null;
}

/**
 * Cálculo de um item (seção 6.1 do design). Com `ideia` (item do Guia), nome e descrição vêm do Guia
 * e o custo vem do produto de referência.
 */
export function calcularItem(item: ItemCardapio, produto: Produto, convidados: number, ideia?: Ideia): ResultadoItem {
  const ajustes = item.ajustes;
  const avisos: Aviso[] = [];
  const doNome = dividirNome(ideia ? ideia.nome : produto.nome);
  const nome = ajustes.nome ?? doNome.nome;
  const porPax = ajustes.porPax ?? produto.porPaxAoSelecionar;
  const pesoUnitario = ajustes.pesoUnitario ?? produto.pesoUnitario;
  const fc = ajustes.fc ?? produto.fc;
  const embalagem = ajustes.embalagem ?? produto.embalagem;
  const porUnidade = produto.compraPor === 'unidade';

  let porcoesAuto = convidados * porPax;
  if (produto.quantidade.tipo === 'fixa') porcoesAuto = produto.quantidade.valor;
  if (produto.quantidade.tipo === 'manual') porcoesAuto = 0;
  const totalAuto = porcoesAuto * pesoUnitario;
  const compraAuto = ((porUnidade ? porcoesAuto : totalAuto) * fc) / embalagem;

  const compraManual = ajustes.quantidade !== undefined;
  const compra = ajustes.quantidade ?? compraAuto;
  if (produto.quantidade.tipo === 'manual' && !compraManual) {
    avisos.push({ tipo: 'quantidadePendente', itemId: item.id, nome });
  }
  // Com a quantidade digitada, porções e total passam a acompanhar a compra.
  const medidaComprada = (compra * embalagem) / fc;
  // Sem peso da porção (ficha ainda sem peso), não há como converter a compra em porções.
  const porcoesDaCompra = porUnidade ? medidaComprada : pesoUnitario > 0 ? medidaComprada / pesoUnitario : 0;
  const porcoes = !compraManual ? porcoesAuto : porcoesDaCompra;
  const total = !compraManual ? totalAuto : porUnidade ? medidaComprada * pesoUnitario : medidaComprada;

  const semPreco = ajustes.precoUnitario === undefined && produto.precoUnitario === null;
  if (semPreco) avisos.push({ tipo: 'semPreco', itemId: item.id, nome });
  const precoUnitario = ajustes.precoUnitario ?? produto.precoUnitario ?? 0;
  const custo = compra * precoUnitario;

  return {
    id: item.id,
    produtoId: produto.id,
    ideiaId: ideia?.id ?? null,
    fichaDigitada: false,
    blocoId: produto.blocoId,
    subgrupoId: produto.subgrupoId,
    nome,
    descricao: ajustes.descricao ?? doNome.descricao,
    medida: produto.medida,
    modoQuantidade: produto.quantidade.tipo,
    porPax,
    porcoes,
    pesoUnitario,
    total,
    fc,
    embalagem,
    compraPor: produto.compraPor,
    compraAuto,
    compra,
    compraManual,
    unidade: ajustes.unidade ?? unidadeCompra({ compraPor: produto.compraPor, medida: produto.medida, embalagem }),
    precoUnitario,
    semPreco,
    custo,
    custoPorPessoa: convidados > 0 ? custo / convidados : 0,
    gramas: produto.medida === 'ML' ? 0 : total,
    ajustados: Object.keys(ajustes) as (keyof AjustesItem)[],
    avisos,
  };
}

/**
 * Ficha inicial de um item do Guia sem produto (seção 5.7): 1 por pessoa, sem fator de correção,
 * compra por kg ou litro (por unidade quando a medida é UND); peso e preço ficam para a equipe digitar.
 */
export function produtoDaFicha(ideia: Ideia, medida: Medida, blocoId: string): Produto {
  const porUnidade = medida === 'UND';
  return {
    id: ideia.id,
    nome: ideia.nome,
    blocoId,
    subgrupoId: null,
    medida,
    porPaxBase: 1,
    porPaxAoSelecionar: 1,
    pesoUnitario: 0,
    fc: 1,
    embalagem: porUnidade ? 1 : 1000,
    compraPor: porUnidade ? 'unidade' : 'medida',
    precoUnitario: null,
    quantidade: { tipo: 'porConvidados' },
    selecionadoNoExemplo: false,
    origem: ideia.origem,
  };
}

/**
 * Item do Guia ou da equipe sem produto: custo pela ficha, com aviso enquanto faltar peso ou preço. No item da equipe,
 * o peso e o preço do cadastro (a cópia guardada no cardápio) valem enquanto a equipe não digitar outros no cardápio
 * nem trocar a medida.
 */
export function calcularFichaDigitada(item: ItemCardapio, ideia: Ideia, blocoId: string, convidados: number): ResultadoItem {
  const medida = item.ajustes.medida ?? ideia.medida;
  // O peso e o preço do cadastro são da medida do cadastro: com outra medida no cardápio, a ficha é digitada de novo
  const doCadastro = medida === ideia.medida ? item.itemProprio : undefined;
  const ficha = produtoDaFicha(ideia, medida, blocoId);
  if (doCadastro?.pesoUnitario !== undefined) ficha.pesoUnitario = doCadastro.pesoUnitario;
  if (doCadastro?.precoUnitario !== undefined) ficha.precoUnitario = doCadastro.precoUnitario;
  const resultado = calcularItem(item, ficha, convidados, ideia);
  const faltando: ('peso' | 'preco')[] = [];
  if (item.ajustes.pesoUnitario === undefined && doCadastro?.pesoUnitario === undefined) faltando.push('peso');
  if (item.ajustes.precoUnitario === undefined && doCadastro?.precoUnitario === undefined) faltando.push('preco');
  const avisos = resultado.avisos.filter((aviso) => aviso.tipo !== 'semPreco');
  if (faltando.length > 0) avisos.push({ tipo: 'fichaIncompleta', itemId: item.id, nome: resultado.nome, faltando });
  return { ...resultado, produtoId: null, fichaDigitada: true, avisos };
}

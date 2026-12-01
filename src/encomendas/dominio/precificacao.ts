import { PAX_BASE_DA_PLANILHA } from './constantes-da-planilha';
import { modoDePrecoDe, temPrecoDeVenda, temRegraDePrecoCalculado, vendidoPorPeso, type Embalagem, type PesoDeVenda, type Produto } from './produtos';
import { arredondar } from './dinheiro';

export function rendimentoEmPessoas(p: Produto) {
  return p.pesoUnitario ? p.pesoReceita / p.pesoUnitario : 0;
}

export function precoSemEmbalagem(p: Produto) {
  return p.custo / (1 - p.percentualVenda / 100);
}

/** A conta da planilha (coluna Q): preço sem embalagem mais a embalagem. Não olha o modo de preço. */
export function valorUnitarioDaPlanilha(p: Produto, e?: Embalagem) {
  return precoSemEmbalagem(p) + (e?.custo ?? 0);
}

/**
 * O preço de venda de uma unidade, ou `null` quando o produto não tem preço. Preço Informado: o que o ADM digitou, já
 * final (a embalagem não soma). Preço Calculado: a conta da planilha (decisão da dona de 15/10/2026, a mesma para os
 * produtos da planilha e os cadastrados à mão): custo ÷ (1 − % de venda) + embalagem. No produto cadastrado à mão, o
 * custo é o da receita ligada (`custoDoProdutoNovo`, já posto em `custo`); sem receita ou sem custo, não há preço.
 */
export function precoDeVenda(p: Produto, e?: Embalagem): number | null {
  // o produto vendido por peso só tem o preço digitado (o do kg, decisão da dona de 26/11/2026)
  if (vendidoPorPeso(p) && modoDePrecoDe(p) !== 'informado') return null;
  if (modoDePrecoDe(p) === 'informado') return temPrecoDeVenda(p) ? p.precoInformado! : null;
  if (!temRegraDePrecoCalculado(p)) return null;
  if (!p.criadoNoAdm) return valorUnitarioDaPlanilha(p, e);
  if (!(Number.isFinite(p.custo) && p.custo > 0)) return null;
  const valor = valorUnitarioDaPlanilha(p, e);
  return Number.isFinite(valor) && valor > 0 ? valor : null;
}

/** O preço de venda de uma unidade (o que a loja mostra e o pedido cobra). Sem preço de venda, 0: o produto não se vende. */
export function valorUnitario(p: Produto, e?: Embalagem) {
  return precoDeVenda(p, e) ?? 0;
}

/**
 * O preço de um peso do produto "Por peso" (decisão da dona de 26/11/2026): o produto por peso usa sempre o Preço
 * Informado, que é o preço do kg, já final (a embalagem não soma, como em todo preço informado). O peso paga a parte
 * dele, arredondada em centavos. Sem preço informado válido (ou fora do modo informado), 0: o produto não se vende.
 */
export function precoDoPeso(p: Produto, _e: Embalagem | undefined, g: PesoDeVenda): number {
  if (!vendidoPorPeso(p) || modoDePrecoDe(p) !== 'informado' || !temPrecoDeVenda(p)) return 0;
  return arredondar((p.precoInformado! * g) / 1000);
}

export function valorPorPessoa(p: Produto, e?: Embalagem) {
  // REGRA PENDENTE: preço por pessoa definitivo. Hoje repete a planilha (coluna R, PAX base 10):
  // nas Tortas inclui a embalagem (Q ÷ PAX); nas outras categorias não inclui (O ÷ PAX).
  const base = p.categoria === 'Tortas' ? valorUnitarioDaPlanilha(p, e) : precoSemEmbalagem(p);
  return base / PAX_BASE_DA_PLANILHA;
}

export function custoParaPessoas(p: Produto, _pessoas: number) {
  // REGRA PENDENTE: custo calculado pela quantidade de pessoas do evento. Hoje é o custo fixo da planilha.
  return { valor: p.custo, provisorio: true as const };
}

export function simulacao(p: Produto, e: Embalagem | undefined, pessoas: number) {
  const quantidade = pessoas * p.porPax;
  return {
    quantidade,
    pesoTotal: quantidade * p.pesoUnitario,
    custo: custoParaPessoas(p, pessoas),
    precoDeVenda: arredondar(valorPorPessoa(p, e) * pessoas),
  };
}

/** Os valores calculados de uma linha da planilha (as colunas que não se digitam), na ordem da planilha. */
export function linhaDaPlanilha(p: Produto, e?: Embalagem) {
  const custoSemEmbalagem = precoSemEmbalagem(p);
  const valorTotalUnitario = valorUnitarioDaPlanilha(p, e);
  return {
    rendimento: rendimentoEmPessoas(p),
    custo: p.custo,
    markup: p.custo ? custoSemEmbalagem / p.custo : null,
    lucro: custoSemEmbalagem - p.custo,
    custoSemEmbalagem,
    valorTotalUnitario,
    valorPorPessoa: valorPorPessoa(p, e),
    valorSugerido: valorTotalUnitario * p.porPax,
  };
}

import { ehReceitaNova } from '@/encomendas/dominio/fichas';
import type { ItemDoPedido } from '@/encomendas/dominio/pedidos';
import { vendidoPorPeso, type Produto, type Receita } from '@/encomendas/dominio/produtos';

/** A unidade de produção do produto vendido por peso: 500 g (decisão de 26/11/2026; todos os pesos são múltiplos dela). */
export const GRAMAS_DA_UNIDADE_POR_PESO = 500;

/** O que a conta da unidade de produção lê do produto. */
export type DadosDaUnidadeDeProducao = Partial<Pick<Produto, 'pesoReceita' | 'pesoUnitario' | 'vendaPorPeso'>>;

/** As gramas da unidade vendida por unidade: o peso de 1 unidade na receita nova; o Peso da Receita na da planilha. */
function gramasDaUnidadeVendida(produto: DadosDaUnidadeDeProducao, receita: Pick<Receita, 'componentes'> | undefined): number {
  return (receita && ehReceitaNova(receita) ? produto.pesoUnitario : produto.pesoReceita) ?? 0;
}

/**
 * Quantas gramas da receita 1 unidade de produção do produto pede: 500 no produto vendido por peso; `pesoUnitario` no
 * produto de receita nova; `pesoReceita` no da planilha (a conta de sempre). 0 = sem conta.
 */
export function gramasPorUnidadeDeProducao(produto: DadosDaUnidadeDeProducao, receita: Pick<Receita, 'componentes'> | undefined): number {
  return vendidoPorPeso(produto) ? GRAMAS_DA_UNIDADE_POR_PESO : gramasDaUnidadeVendida(produto, receita);
}

/**
 * Quantas unidades de produção o item vale (sempre um número inteiro: a cozinha faz unidades inteiras). Item por peso:
 * `quantidade × pesoEscolhido ÷ 500` (2 × 1 kg = 4, exato). Item sem peso (todos os pedidos de antes): a quantidade,
 * como sempre. Quando o produto mudou de jeito de vender depois do pedido, o item vira a escala nova pelas gramas que
 * pedia, arredondado para cima (nunca falta): o item antigo de um produto que passou a ser por peso,
 * `quantidade × peso da unidade vendida ÷ 500` (2 × 1050 g = 4,2 → 5); o item por peso de um produto que voltou a ser
 * por unidade, `quantidade × pesoEscolhido ÷ peso da unidade vendida`. O pedido antigo por pessoa vale 0.
 */
export function unidadesEquivalentes(
  item: Pick<ItemDoPedido, 'modo' | 'quantidade' | 'pesoEscolhido'>,
  produto?: DadosDaUnidadeDeProducao,
  receita?: Pick<Receita, 'componentes'>,
): number {
  if (item.modo !== 'unidades') return 0;
  if (item.pesoEscolhido) {
    // o produto que voltou a ser por unidade conta o item pela escala dele (sem escala, pela de 500 g)
    const daUnidade = produto && !vendidoPorPeso(produto) ? gramasDaUnidadeVendida(produto, receita) : 0;
    if (daUnidade > 0) return paraCima((item.quantidade * item.pesoEscolhido) / daUnidade);
    return (item.quantidade * item.pesoEscolhido) / GRAMAS_DA_UNIDADE_POR_PESO;
  }
  if (produto && vendidoPorPeso(produto)) {
    const antigas = gramasDaUnidadeVendida(produto, receita);
    if (antigas > 0) return paraCima((item.quantidade * antigas) / GRAMAS_DA_UNIDADE_POR_PESO);
  }
  return item.quantidade;
}

/** Para cima, com folga das contas quebradas (4,0000000001 são 4). */
const paraCima = (n: number) => Math.ceil(n - 1e-9);

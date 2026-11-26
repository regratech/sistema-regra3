import { describe, expect, it } from 'vitest';
import { adicionarNaLista, chaveDoIngrediente, marcarComoComprado, origemDoPedido, origemDoProduto, porFalta, situacaoPorItem, type FaltasDaProducao, type ItemDaLista } from '@/encomendas/dominio/compras';

/**
 * A regra da Ordem de Produção "Por Item" com a Lista de Compras (16/10/2026): a Torta de Frango em 2 pedidos (1 unidade
 * em cada), 300 g de farinha no total (150 g por pedido).
 */
const TORTA = 'torta-de-frango';
const PEDIDOS = [
  { pedidoId: 'p1', unidades: 1 },
  { pedidoId: 'p2', unidades: 1 },
];
const FARINHA = chaveDoIngrediente('Farinha de trigo', 'g');
/** O que a Ordem "Por Pedido" faz ao marcar Falta: põe na lista com a origem do pedido e marca a falta. */
function marcarNoPedido(lista: ItemDaLista[], faltas: FaltasDaProducao, pedidoId: string, quantidade: number) {
  const origem = origemDoPedido(pedidoId);
  return { lista: adicionarNaLista(lista, { nome: 'Farinha de trigo', unidade: 'g', quantidade }, origem), faltas: porFalta(faltas, origem, FARINHA) };
}
const situacao = (lista: ItemDaLista[], faltas: FaltasDaProducao) => situacaoPorItem(FARINHA, TORTA, PEDIDOS, 300, faltas, lista);

describe('situacaoPorItem: a Falta "Por item" vai com a origem do produto, sem repetir o que já foi pelos pedidos', () => {
  it('nada na lista: Disponível, e a Falta manda o total do produto (300 g) com a origem do produto', () => {
    expect(situacao([], {})).toEqual({ estado: 'Disponível', origem: null, aEnviar: 300 });
  });

  it('um dos pedidos já mandou a farinha (Por pedido): manda só a parte do outro pedido (150 g)', () => {
    const { lista, faltas } = marcarNoPedido([], {}, 'p1', 150);
    expect(situacao(lista, faltas)).toEqual({ estado: 'Disponível', origem: null, aEnviar: 150 });
  });

  it('todos os pedidos já mandaram: não manda nada de novo; aparece marcado, com o estado dos pedidos (desfaz-se Por pedido)', () => {
    let { lista, faltas } = marcarNoPedido([], {}, 'p1', 150);
    ({ lista, faltas } = marcarNoPedido(lista, faltas, 'p2', 150));
    expect(situacao(lista, faltas)).toEqual({ estado: 'Na lista de compras', origem: 'pedidos', aEnviar: 0 });
    // comprado nos dois pedidos: Comprado
    lista = marcarComoComprado(lista, 'farinha de trigo');
    expect(situacao(lista, faltas)).toEqual({ estado: 'Comprado', origem: 'pedidos', aEnviar: 0 });
  });

  it('mandado Por item: a origem é a do produto (desmarcar tira só ela); a lista soma uma vez só', () => {
    const origem = origemDoProduto(TORTA);
    const lista = adicionarNaLista([], { nome: 'Farinha de trigo', unidade: 'g', quantidade: 300 }, origem);
    const faltas = porFalta({}, origem, FARINHA);
    expect(situacao(lista, faltas)).toEqual({ estado: 'Na lista de compras', origem: 'produto', aEnviar: 0 });
    expect(lista[0].partes).toEqual([{ origem, unidade: 'g', quantidade: 300 }]);
  });

  it('metade por pedido e o resto Por item: a lista fica com 150 g + 150 g, nunca 450 g', () => {
    let { lista, faltas } = marcarNoPedido([], {}, 'p1', 150);
    const { aEnviar } = situacao(lista, faltas);
    const origem = origemDoProduto(TORTA);
    lista = adicionarNaLista(lista, { nome: 'Farinha de trigo', unidade: 'g', quantidade: aEnviar }, origem);
    faltas = porFalta(faltas, origem, FARINHA);
    expect(lista[0].partes.reduce((s, p) => s + p.quantidade, 0)).toBe(300);
    expect(situacao(lista, faltas).estado).toBe('Na lista de compras');
  });
});

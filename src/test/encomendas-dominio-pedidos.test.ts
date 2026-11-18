import { describe, expect, it } from 'vitest';
import type { Embalagem, Produto } from '@/encomendas/dominio/produtos';
import { comComprovante, comPagamento, podeMudarEntrega, rotuloDoPagamentoAoCliente, grupoDoPedido, GRUPOS_DE_PEDIDOS, montarItem, numeroDoPedido, rotuloDaQuantidade, totais, type Pedido } from '@/encomendas/dominio/pedidos';

// Cópia dos dados da semente das Encomendas (produtos.json e EMBALAGEM_DA_PLANILHA), sem trazer a semente inteira.
const e: Embalagem = { id: 'embalagem-da-planilha', nome: 'Embalagem da planilha', custo: 10, unidade: 'unidade' };
const alho = {
  id: 'torta-mousse-de-alho-poro',
  nome: 'Torta Mousse de Alho Poró',
  categoria: 'Tortas',
  unidade: 'G',
  porPax: 1,
  pesoUnitario: 70,
  pesoReceita: 2450,
  custo: 30.88,
  percentualVenda: 80,
  embalagemId: 'embalagem-da-planilha',
  receitaId: 'torta-mousse-de-alho-poro',
} as Produto;

describe('pedidos', () => {
  it('numera com 4 dígitos', () => expect(numeroDoPedido(7)).toBe('#0007'));
  it('item por unidades usa o valor unitário', () => {
    expect(montarItem(alho, e, 'unidades', 2)).toMatchObject({ precoAplicado: 164.4, valor: 328.8, modo: 'unidades' });
  });
  it('item por pessoas usa o valor por pessoa', () => {
    expect(montarItem(alho, e, 'pessoas', 30)).toMatchObject({ precoAplicado: 16.44, valor: 493.2 });
  });
  it('total = subtotal (entrega a combinar fica fora)', () => {
    const itens = [montarItem(alho, e, 'unidades', 1), montarItem(alho, e, 'pessoas', 10)];
    expect(totais(itens)).toEqual({ subtotal: 328.8, total: 328.8 });
  });
  it('rótulos de quantidade', () => {
    expect(rotuloDaQuantidade({ modo: 'unidades', quantidade: 1 })).toBe('1 unidade');
    expect(rotuloDaQuantidade({ modo: 'unidades', quantidade: 3 })).toBe('3 unidades');
    expect(rotuloDaQuantidade({ modo: 'pessoas', quantidade: 30 })).toBe('30 pessoas');
  });
  it('comprovante muda só o pagamento para "Comprovante enviado"', () => {
    const base = { situacaoDoPagamento: 'Aguardando pagamento', situacaoDaEntrega: 'A preparar' } as Pedido;
    const c = { nomeDoArquivo: 'pix.png', tipo: 'image/png', conteudo: 'data:', enviadoEm: '2026-12-01T10:00:00Z' };
    expect(comComprovante(base, c)).toMatchObject({ situacaoDoPagamento: 'Comprovante enviado', situacaoDaEntrega: 'A preparar', comprovante: c });
    expect(() => comComprovante({ ...base, situacaoDoPagamento: 'Em análise' }, c)).toThrow('O pagamento já está em análise.');
    expect(() => comComprovante({ ...base, situacaoDoPagamento: 'Confirmado' }, c)).toThrow('O pagamento deste pedido já foi confirmado.');
  });
  it('agrupa o pedido pelo pagamento e pela entrega', () => {
    expect(GRUPOS_DE_PEDIDOS).toEqual(['Aguardando pagamento', 'Pagamento feito', 'Em transporte', 'Finalizado']);
    const g = (situacaoDoPagamento: Pedido['situacaoDoPagamento'], situacaoDaEntrega: Pedido['situacaoDaEntrega']) => grupoDoPedido({ situacaoDoPagamento, situacaoDaEntrega });
    expect(g('Aguardando pagamento', 'A preparar')).toBe('Aguardando pagamento');
    expect(g('Comprovante enviado', 'Em preparação')).toBe('Aguardando pagamento');
    expect(g('Confirmado', 'Pronto')).toBe('Pagamento feito');
    expect(g('Confirmado', 'Em transporte')).toBe('Em transporte');
    expect(g('Aguardando pagamento', 'Em transporte')).toBe('Em transporte');
    expect(g('Confirmado', 'Entregue')).toBe('Finalizado');
    expect(g('Aguardando pagamento', 'Entregue')).toBe('Finalizado');
  });
});

describe('preparo só depois do pagamento confirmado', () => {
  const base = { situacaoDoPagamento: 'Comprovante enviado', situacaoDaEntrega: 'A preparar' } as Pedido;
  it('antes de confirmar, o pedido não sai de "A preparar"; depois, anda livre', () => {
    expect(podeMudarEntrega(base, 'Em preparação')).toBe(false);
    expect(podeMudarEntrega(base, 'Entregue')).toBe(false);
    expect(podeMudarEntrega(base, 'A preparar')).toBe(true);
    expect(podeMudarEntrega({ ...base, situacaoDoPagamento: 'Confirmado' }, 'Pronto')).toBe(true);
    // pedido antigo já adiantado continua andando
    expect(podeMudarEntrega({ ...base, situacaoDaEntrega: 'Pronto' }, 'Em transporte')).toBe(true);
  });
  it('confirmar o pagamento leva o pedido "A preparar" para "Em preparação"; nas outras situações a entrega fica', () => {
    expect(comPagamento(base, 'Confirmado')).toMatchObject({ situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em preparação' });
    expect(comPagamento({ ...base, situacaoDaEntrega: 'Pronto' }, 'Confirmado').situacaoDaEntrega).toBe('Pronto');
    expect(comPagamento(base, 'Em análise')).toMatchObject({ situacaoDoPagamento: 'Em análise', situacaoDaEntrega: 'A preparar' });
  });
  it('o cliente lê "Pagamento em análise" ou "Pagamento confirmado, em preparo" (sem travessão)', () => {
    expect(rotuloDoPagamentoAoCliente('Comprovante enviado')).toBe('Pagamento em análise');
    expect(rotuloDoPagamentoAoCliente('Em análise')).toBe('Pagamento em análise');
    expect(rotuloDoPagamentoAoCliente('Confirmado')).toBe('Pagamento confirmado, em preparo');
    expect(rotuloDoPagamentoAoCliente('Aguardando pagamento')).toBe('Aguardando pagamento');
  });
});

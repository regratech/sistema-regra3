import { describe, expect, it } from 'vitest';
import type { Pedido } from '@/encomendas/dominio/pedidos';
import { mesDe, relatorio } from '@/encomendas/dominio/relatorio';

function pedido(extra: Partial<Pedido>): Pedido {
  return {
    id: Math.random().toString(36),
    numero: 1,
    contaId: 'c',
    criadoEm: '2026-12-10T12:00:00',
    itens: [],
    subtotal: 0,
    total: 0,
    formaDePagamento: 'pix',
    situacaoDoPagamento: 'Aguardando pagamento',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana', email: 'a@ex.com', whatsapp: '1' },
    ...extra,
  };
}
const item = (produtoId: string, nome: string, quantidade: number, valor: number, modo: 'unidades' | 'pessoas' = 'unidades') => ({
  produtoId,
  nome,
  modo,
  quantidade,
  precoAplicado: valor / quantidade,
  valor,
});

describe('relatorio', () => {
  // horas locais (sem "Z"): o dia conta na hora de quem usa
  const pedidos = [
    pedido({ criadoEm: '2026-12-01T00:10:00', total: 100, itens: [item('a', 'Bolo', 2, 100)], situacaoDoPagamento: 'Confirmado' }),
    pedido({ criadoEm: '2026-12-15T09:00:00', total: 60, itens: [item('a', 'Bolo', 1, 50), item('b', 'Arroz', 10, 10, 'pessoas')], situacaoDoPagamento: 'Comprovante enviado' }),
    pedido({ criadoEm: '2026-12-31T23:50:00', total: 40.5, itens: [item('b', 'Arroz', 20, 40.5, 'pessoas')] }),
    pedido({ criadoEm: '2026-12-20T10:00:00', total: 999, itens: [item('a', 'Bolo', 9, 999)], excluidoEm: '2026-12-21T00:00:00' }),
    pedido({ criadoEm: '2026-11-30T23:59:00', total: 70, itens: [item('a', 'Bolo', 1, 70)] }),
    pedido({ criadoEm: '2027-01-01T00:00:00', total: 80, itens: [item('a', 'Bolo', 1, 80)] }),
  ].map((p) => ({ ...p, criadoEm: new Date(p.criadoEm).toISOString() }));

  it('conta só os pedidos fora da lixeira criados no período (de e até inclusive)', () => {
    const r = relatorio(pedidos, '2026-12-01', '2026-12-31');
    expect(r.pedidos).toBe(3);
    expect(r.totalVendido).toBe(200.5);
    expect(r.totalConfirmado).toBe(100);
    expect(r.ticketMedio).toBe(66.83); // 200,50 ÷ 3
  });

  it('por produto (unidades, pessoas e valor), do que mais vendeu para o que menos', () => {
    expect(relatorio(pedidos, '2026-12-01', '2026-12-31').porProduto).toEqual([
      { produtoId: 'a', nome: 'Bolo', unidades: 3, pessoas: 0, valor: 150 },
      { produtoId: 'b', nome: 'Arroz', unidades: 0, pessoas: 30, valor: 50.5 },
    ]);
  });

  it('por situação do pagamento, nas quatro situações e na ordem delas', () => {
    expect(relatorio(pedidos, '2026-12-01', '2026-12-31').porSituacao).toEqual([
      { situacao: 'Aguardando pagamento', pedidos: 1, valor: 40.5 },
      { situacao: 'Comprovante enviado', pedidos: 1, valor: 60 },
      { situacao: 'Em análise', pedidos: 0, valor: 0 },
      { situacao: 'Confirmado', pedidos: 1, valor: 100 },
    ]);
  });

  it('por forma de pagamento: PIX e o grupo "A combinar" (quem escolheu combinar pelo WhatsApp)', () => {
    const comCombinar = [...pedidos, pedido({ criadoEm: new Date('2026-12-05T10:00:00').toISOString(), total: 25, formaDePagamento: 'a-combinar' })];
    expect(relatorio(comCombinar, '2026-12-01', '2026-12-31').porForma).toEqual([
      { forma: 'pix', nome: 'PIX', pedidos: 3, valor: 200.5 },
      { forma: 'a-combinar', nome: 'A combinar (WhatsApp)', pedidos: 1, valor: 25 },
    ]);
    // o pedido "A combinar" segue aguardando pagamento: não entra no total confirmado
    expect(relatorio(comCombinar, '2026-12-01', '2026-12-31').totalConfirmado).toBe(100);
  });

  it('os pedidos de teste (12/11/2026) ficam fora dos totais', () => {
    const r = relatorio([pedido({ total: 50, itens: [item('a', 'Bolo', 1, 50)], teste: true }), pedido({ total: 10, itens: [item('a', 'Bolo', 1, 10)] })], '2026-12-01', '2026-12-31');
    expect([r.pedidos, r.totalVendido, r.porProduto[0].valor]).toEqual([1, 10, 10]);
  });

  it('sem pedidos no período, tudo zero (ticket médio 0)', () => {
    const r = relatorio(pedidos, '2025-01-01', '2025-01-31');
    expect([r.pedidos, r.totalVendido, r.totalConfirmado, r.ticketMedio, r.porProduto.length]).toEqual([0, 0, 0, 0, 0]);
  });
});

describe('mesDe', () => {
  it('o período padrão é o mês de hoje, do dia 1 ao último dia', () => {
    expect(mesDe(new Date(2026, 1, 14))).toEqual({ de: '2026-02-01', ate: '2026-02-28' });
    expect(mesDe(new Date(2026, 11, 31, 23))).toEqual({ de: '2026-12-01', ate: '2026-12-31' });
  });
});

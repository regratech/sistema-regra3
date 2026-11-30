import { describe, expect, it } from 'vitest';
import { PRODUTOS_DA_PLANILHA, RECEITAS } from '@/test/fixtures-encomendas/semente';
import { calcularReceita } from '@/encomendas/dominio/custos';
import type { Pedido } from '@/encomendas/dominio/pedidos';
import { ingredientesParaComprar, ingredientesPorProduto, itensDaProducao, produtosDaProducao, produtosDoPedido, unidadesParaProducao, type ProdutoDaProducao } from '@/encomendas/dominio/producao';
import type { Produto, Receita } from '@/encomendas/dominio/produtos';

const LIMAO = 'torta-de-limao-com-merengue-tostado-20cm';

function pedido(extra: Partial<Pedido>): Pedido {
  return {
    id: Math.random().toString(36),
    numero: 1,
    contaId: 'c',
    criadoEm: '2026-12-01T12:00:00.000Z',
    itens: [],
    subtotal: 0,
    total: 0,
    formaDePagamento: 'pix',
    situacaoDoPagamento: 'Confirmado',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana', email: 'a@ex.com', whatsapp: '1' },
    ...extra,
  };
}
const item = (produtoId: string, nome: string, quantidade: number, modo: 'unidades' | 'pessoas' = 'unidades') => ({
  produtoId,
  nome,
  modo,
  quantidade,
  precoAplicado: 10,
  valor: 10 * quantidade,
});

describe('produtosDaProducao', () => {
  const pedidos = [
    pedido({ entrega: { tipo: 'entrega', data: '2026-12-24' }, itens: [item('a', 'Bolo', 2), item('b', 'Arroz', 20, 'pessoas')] }),
    pedido({ entrega: { tipo: 'retirada', data: '2026-12-24' }, itens: [item('a', 'Bolo', 1)], situacaoDoPagamento: 'Confirmado' }),
    pedido({ entrega: { tipo: 'entrega', data: '2026-12-24' }, itens: [item('a', 'Bolo', 5)], excluidoEm: '2026-12-02T00:00:00Z' }),
    pedido({ entrega: { tipo: 'entrega', data: '2026-12-31' }, itens: [item('a', 'Bolo', 7)], situacaoDaEntrega: 'Pronto' }),
    pedido({ entrega: { tipo: 'entrega', data: '2026-12-20' }, itens: [item('a', 'Bolo', 4)], situacaoDaEntrega: 'Entregue' }),
    pedido({ itens: [item('b', 'Arroz', 3)] }),
    // sem pagamento confirmado não entra (comprovante enviado, em análise ou aguardando)
    pedido({ itens: [item('a', 'Bolo', 50)], situacaoDoPagamento: 'Comprovante enviado' }),
    pedido({ itens: [item('b', 'Arroz', 50)], situacaoDoPagamento: 'Em análise' }),
    pedido({ itens: [item('a', 'Bolo', 50)], situacaoDoPagamento: 'Aguardando pagamento', situacaoDaEntrega: 'Pronto' }),
  ];

  it('soma, por produto, os pedidos com pagamento confirmado, fora da lixeira e não entregues, de qualquer data (ou sem data)', () => {
    expect(produtosDaProducao(pedidos)).toEqual([
      { produtoId: 'b', nome: 'Arroz', unidades: 3, pessoas: 20, pedidos: 2 },
      { produtoId: 'a', nome: 'Bolo', unidades: 10, pessoas: 0, pedidos: 3 },
    ]);
  });

  it('pedidos antigos por pessoa não viram unidades de produção (nenhuma conversão inventada)', () => {
    expect(unidadesParaProducao({ unidades: 2, pessoas: 20 } as Pick<ProdutoDaProducao, 'unidades'>)).toBe(2);
  });
});

describe('ingredientesParaComprar', () => {
  const produtos = PRODUTOS_DA_PLANILHA;
  const receitas = RECEITAS;

  it('Torta de Limão, 1 unidade: a receita de 1.800 g escalada para 1.050 g, descendo pelos preparos ligados', () => {
    const r = ingredientesParaComprar({ [LIMAO]: 1 }, produtos, receitas, {});
    const qtd = (nome: string) => r.linhas.find((l) => l.nome === nome)?.quantidade;
    const f = 1050 / 1800;
    expect(qtd('Farinha de trigo')).toBeCloseTo(200 * f, 6); // 116,67 g
    expect(qtd('Leite condensado')).toBeCloseTo(437.5, 6);
    expect(qtd('Limão tahiti sumo')).toBeCloseTo(625 * f, 6); // a quantidade bruta (FC 2,5)
    expect(qtd('Claras')).toBeCloseTo(70, 6);
    expect(qtd('Açúcar refinado')).toBeCloseTo(280, 6); // 58,33 na base + 221,67 no merengue, numa linha só
    expect(r.linhas.filter((l) => l.nome === 'Açúcar refinado')).toHaveLength(1);
    expect(r.linhas.map((l) => l.nome)).not.toContain('Merengue'); // preparo ligado não é ingrediente
    expect(r.linhas.find((l) => l.nome === 'Açúcar refinado')?.custo).toBeCloseTo(1.4, 6); // 280 g × R$ 5/kg
    expect(r.linhas.find((l) => l.nome === 'Açúcar refinado')?.unidade).toBe('g');
    // o total bate com o custo da receita para o peso do produto
    const custoPorKg = calcularReceita(receitas.find((x) => x.id === 'torta-de-limao-e-merengue')!, {})[0].custoPorKg;
    expect(r.total).toBeCloseTo((custoPorKg * 1050) / 1000, 6);
    expect(r.semReceita).toEqual([]);
  });

  it('em ordem de nome; 2 unidades dobram; usa o preço editado', () => {
    const um = ingredientesParaComprar({ [LIMAO]: 1 }, produtos, receitas, {});
    const dois = ingredientesParaComprar({ [LIMAO]: 2 }, produtos, receitas, { 'acucar refinado': 10 });
    const nomes = dois.linhas.map((l) => l.nome);
    expect(nomes).toEqual([...nomes].sort((a, b) => a.localeCompare(b, 'pt-BR')));
    expect(dois.linhas.find((l) => l.nome === 'Claras')?.quantidade).toBeCloseTo(140, 6);
    expect(dois.linhas.find((l) => l.nome === 'Açúcar refinado')?.custo).toBeCloseTo(5.6, 6); // 560 g × R$ 10/kg
    expect(dois.total).toBeCloseTo(2 * um.total + (5.6 - 2.8), 6);
  });

  it('linhas por unidade: quantidade × preço; nomes iguais com acento diferente somam juntos; produto sem receita fica avisado', () => {
    const receita: Receita = {
      id: 'r',
      titulo: 'R',
      categoria: 'x',
      blocos: [
        {
          nome: 'Principal',
          meta: {},
          ingredientes: [
            ['Açucar', 50, 'g', 1, 50, 4, 0.2],
            ['Ovo', 2, 'und', 1, 2, 1.5, 3],
            ['Massa', 100, 'g', 1, 100, 0, 0],
          ],
          ligacoes: [null, null, 1],
          total: 0,
          resumo: [['Custo total receita', 200, 0]],
          passos: [],
          observacoes: [],
        },
        {
          nome: 'Massa',
          meta: {},
          ingredientes: [
            ['açúcar', 25, 'g', 1, 25, 4, 0.1],
            ['Ovo', 1, 'und', 1, 1, 1.5, 1.5],
          ],
          ligacoes: [null, null],
          total: 0,
          resumo: [['Custo total receita', 50, 0]],
          passos: [],
          observacoes: [],
        },
      ],
    };
    const base = produtos[0];
    const ps: Produto[] = [
      { ...base, id: 'p', nome: 'P', pesoReceita: 400, receitaId: 'r' },
      { ...base, id: 's', nome: 'Sem receita', receitaId: undefined },
    ];
    // fator 2 no principal; a Massa entra com 100 g × 2 = 200 g de um preparo de 50 g: fator 4
    const r = ingredientesParaComprar({ p: 1, s: 3 }, ps, [receita], {});
    expect(r.linhas).toEqual([
      { nome: 'Açucar', quantidade: 200, unidade: 'g', custo: 0.8 }, // 50×2 + 25×4
      { nome: 'Ovo', quantidade: 8, unidade: 'und', custo: 12 }, // 2×2 + 1×4, × R$ 1,50
    ]);
    expect(r.total).toBeCloseTo(12.8, 6);
    expect(r.semReceita).toEqual(['Sem receita']);
  });
});

describe('ingredientesPorProduto', () => {
  const ALHO = 'torta-mousse-de-alho-poro';
  const linha = (produtoId: string, nome: string, unidades: number, pessoas = 0): ProdutoDaProducao => ({ produtoId, nome, unidades, pessoas, pedidos: 1 });

  it('cada produto leva só os ingredientes dele, para as unidades pedidas dele; a soma dos produtos é a do dia', () => {
    const doDia = [linha(LIMAO, 'Torta de Limão', 2), linha(ALHO, 'Torta de Alho Poró', 1)];
    const [limao, alho] = ingredientesPorProduto(doDia, PRODUTOS_DA_PLANILHA, RECEITAS, {});
    const qtd = (p: typeof limao, nome: string) => p.ingredientes.linhas.find((l) => l.nome === nome)?.quantidade;
    expect(qtd(limao, 'Açúcar refinado')).toBeCloseTo(560);
    expect(qtd(limao, 'Manteiga sem sal')).toBeCloseTo(116.67, 1);
    expect(qtd(alho, 'Açúcar refinado')).toBeUndefined();
    expect(qtd(alho, 'manteiga sem sal')).toBeCloseTo(147);
    const doDiaInteiro = ingredientesParaComprar({ [LIMAO]: 2, [ALHO]: 1 }, PRODUTOS_DA_PLANILHA, RECEITAS, {});
    expect(limao.ingredientes.total + alho.ingredientes.total).toBeCloseTo(doDiaInteiro.total);
  });

  it('pedido antigo só por pessoa não gera ingredientes (nenhuma conversão inventada)', () => {
    const [p] = ingredientesPorProduto([linha(LIMAO, 'Torta de Limão', 0, 20)], PRODUTOS_DA_PLANILHA, RECEITAS, {});
    expect(p.ingredientes.linhas).toEqual([]);
    expect(p.ingredientes.semReceita).toEqual([]);
  });
});

describe('ingredientes de um pedido (Ordem de produção por pedido)', () => {
  it('soma os ingredientes dos produtos do pedido pelas unidades pedidas; o pedido por pessoa fica fora', async () => {
    const { ingredientesDoPedido, ingredientesParaComprar } = await import('@/encomendas/dominio/producao');
    const PRODUTOS = PRODUTOS_DA_PLANILHA;
    const limao = PRODUTOS.find((p) => p.id === 'torta-de-limao-com-merengue-tostado-20cm')!;
    const pedido = {
      itens: [
        { produtoId: limao.id, nome: limao.nome, modo: 'unidades' as const, quantidade: 2, precoAplicado: 1, valor: 2 },
        { produtoId: limao.id, nome: limao.nome, modo: 'pessoas' as const, quantidade: 10, precoAplicado: 1, valor: 10 },
      ],
    };
    expect(ingredientesDoPedido(pedido, PRODUTOS, RECEITAS, {})).toEqual(ingredientesParaComprar({ [limao.id]: 2 }, PRODUTOS, RECEITAS, {}));
  });
});

describe('itensDaProducao (Ordem de produção "Por item", 16/10/2026)', () => {
  const ALHO = 'torta-mousse-de-alho-poro';
  const limao = PRODUTOS_DA_PLANILHA.find((p) => p.id === LIMAO)!;
  const alho = PRODUTOS_DA_PLANILHA.find((p) => p.id === ALHO)!;

  it('agrupa por produto os pedidos que entram na produção, somando as unidades, e diz quais pedidos (com quanto cada um)', () => {
    const a = pedido({ id: 'a', numero: 1, itens: [item(LIMAO, limao.nome, 1), item(ALHO, alho.nome, 2)] });
    const b = pedido({ id: 'b', numero: 2, itens: [item(LIMAO, limao.nome, 1), item(LIMAO, limao.nome, 10, 'pessoas')] });
    const fora = pedido({ id: 'c', numero: 3, itens: [item(LIMAO, limao.nome, 9)], situacaoDoPagamento: 'Comprovante enviado' });
    const itens = itensDaProducao([a, b, fora], PRODUTOS_DA_PLANILHA, RECEITAS, {});
    expect(itens.map((i) => [i.nome, i.unidades, i.pessoas, i.pedidos.map((p) => [p.pedidoId, p.numero, p.unidades, p.pessoas])])).toEqual(
      [
        [alho.nome, 2, 0, [['a', 1, 2, 0]]],
        [limao.nome, 2, 10, [['a', 1, 1, 0], ['b', 2, 1, 10]]],
      ].sort((x, y) => String(x[0]).localeCompare(String(y[0]), 'pt-BR')),
    );
  });

  it('por peso: lista cada linha pedida ("2 × 1 kg", "1 × 500 g") somando os pedidos; por unidade não traz a lista', () => {
    const porPeso = (q: number, g: 500 | 1000) => ({ ...item(LIMAO, limao.nome, q), pesoEscolhido: g });
    const a = pedido({ id: 'a', numero: 1, itens: [porPeso(2, 1000), item(ALHO, alho.nome, 2)] });
    const b = pedido({ id: 'b', numero: 2, itens: [porPeso(1, 500)] });
    const itens = itensDaProducao([a, b], PRODUTOS_DA_PLANILHA, RECEITAS, {});
    expect(itens.find((i) => i.produtoId === LIMAO)!.pesosDoPedido).toEqual(['2 × 1 kg', '1 × 500 g']);
    expect(itens.find((i) => i.produtoId === ALHO)!.pesosDoPedido).toBeUndefined();
  });

  it('os ingredientes do produto são a mesma conta para o total de unidades: a soma do que cada pedido pede dele, sem contar nada duas vezes', () => {
    const a = pedido({ id: 'a', numero: 1, itens: [item(LIMAO, limao.nome, 1), item(ALHO, alho.nome, 1)] });
    const b = pedido({ id: 'b', numero: 2, itens: [item(LIMAO, limao.nome, 2)] });
    const doLimao = itensDaProducao([a, b], PRODUTOS_DA_PLANILHA, RECEITAS, {}).find((i) => i.produtoId === LIMAO)!;
    expect(doLimao.ingredientes).toEqual(ingredientesParaComprar({ [LIMAO]: 3 }, PRODUTOS_DA_PLANILHA, RECEITAS, {}));
    const porPedido = [a, b].flatMap((p) => produtosDoPedido(p, PRODUTOS_DA_PLANILHA, RECEITAS, {}).filter((x) => x.produtoId === LIMAO));
    const acucar = (l: { linhas: { nome: string; quantidade: number }[] }) => l.linhas.find((x) => x.nome === 'Açúcar refinado')!.quantidade;
    expect(acucar(doLimao.ingredientes)).toBeCloseTo(porPedido.reduce((s, x) => s + acucar(x.ingredientes), 0), 6);
    expect(acucar(doLimao.ingredientes)).toBeCloseTo(840);
  });
});

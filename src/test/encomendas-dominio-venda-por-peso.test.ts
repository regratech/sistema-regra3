import { describe, expect, it } from 'vitest';
import { PRODUTOS_DA_PLANILHA, RECEITAS } from '@/test/fixtures-encomendas/semente';
import { itensDaComanda, pedidoProntoNaCozinha } from '@/encomendas/dominio/comandas';
import { calcularPlanoDeEvento, pesoDaUnidade, unidadesParaConvidados } from '@/encomendas/dominio/evento';
import { necessidadesDaReceita, type Cadastro } from '@/encomendas/dominio/fichas';
import type { Insumo } from '@/encomendas/dominio/insumos';
import { mensagemDoPedidoNovo } from '@/encomendas/dominio/notificacoes';
import { montarItem, rotuloDaQuantidade, type ItemDoPedido, type Pedido } from '@/encomendas/dominio/pedidos';
import { precoDeVenda, precoDoPeso } from '@/encomendas/dominio/precificacao';
import { necessidadesDoProduto } from '@/encomendas/dominio/preparos';
import { ingredientesDoPedido, ingredientesParaComprar, itensDaProducao, produtosDaProducao, produtosDoPedido } from '@/encomendas/dominio/producao';
import { apareceNaLoja, estaAVenda, menorPeso, PESOS_DE_VENDA, pesosDe, rotuloDoPeso, vendidoPorPeso, type Embalagem, type Produto, type Receita } from '@/encomendas/dominio/produtos';
import { composicaoDoPedido, etapasDoProduto, novasTarefas, unidadesDoItem } from '@/encomendas/dominio/tarefas';
import { gramasPorUnidadeDeProducao } from '@/encomendas/dominio/unidade-de-producao';

// Cópia de src/dominio/venda-por-peso.test.ts das Encomendas. A EMBALAGEM_DA_PLANILHA da semente vem copiada aqui (como em
// encomendas-dominio-pedidos.test.ts); o caso do relatório ficou de fora: o Regra+ não tem o relatório (dominio/relatorio.ts).
const e: Embalagem = { id: 'embalagem-da-planilha', nome: 'Embalagem da planilha', custo: 10, unidade: 'unidade' };

const alho = PRODUTOS_DA_PLANILHA.find((p) => p.nome === 'Torta Mousse de Alho Poró')!;
/** Produto da planilha com os valores reais da semente (pesoUnitario = porção por convidado, pesoReceita = 1 unidade). */
const LIMAO = PRODUTOS_DA_PLANILHA.find((p) => p.id === 'torta-de-limao-com-merengue-tostado-20cm')!;
const RECEITA_DO_LIMAO = RECEITAS.find((r) => r.id === LIMAO.receitaId)!;
/** O mesmo limão, agora vendido por peso: só ganha os pesos e o preço do kg; os pesos da semente ficam. */
const LIMAO_POR_PESO: Produto = { ...LIMAO, modoDePreco: 'informado', precoInformado: 200, vendaPorPeso: { pesos: [500, 1000] } };
/** O limão por unidade cuja unidade pesa 2000 g: a régua de "a receita escalada para 2000 g". */
const LIMAO_DE_2KG: Produto = { ...LIMAO, pesoReceita: 2000 };

// receita nova (insumos), que rende 2 kg
const FARINHA = { id: 'farinha', nome: 'Farinha Nova', categoria: '', unidade: 'kg', fc: 1.2, precoPorEmbalagem: 5, quantidadeNaEmbalagem: 1, saldo: 10 } as Insumo;
const NOVA: Receita = {
  id: 'massa-nova',
  titulo: 'Massa Nova',
  categoria: '',
  blocos: [],
  componentes: [{ tipo: 'insumo', id: 'farinha', quantidade: 1000, unidade: 'g' }],
  rendimento: { quantidade: 2, unidade: 'kg' },
};
const CADASTRO_NOVO: Cadastro = { insumos: [FARINHA], preparos: [], receitas: [NOVA] };
/** Produto cadastrado à mão, com a receita nova: a unidade dele pesa 900 g. */
const DA_RECEITA_NOVA: Produto = { ...LIMAO, id: 'bolo-novo', nome: 'Bolo Novo', criadoNoAdm: true, receitaId: NOVA.id, pesoReceita: 0, pesoUnitario: 900 };
const DA_RECEITA_NOVA_POR_PESO: Produto = { ...DA_RECEITA_NOVA, modoDePreco: 'informado', precoInformado: 120, vendaPorPeso: { pesos: [1000] } };

const informado = (preco: number, extra: Partial<Produto> = {}): Produto => ({
  ...alho,
  id: 'costela',
  nome: 'Costela',
  modoDePreco: 'informado',
  precoInformado: preco,
  vendaPorPeso: { pesos: [500, 1000, 1500, 2000] },
  ...extra,
});

const itemDe = (p: Produto, quantidade: number, pesoEscolhido?: 500 | 1000 | 1500 | 2000): ItemDoPedido => ({
  produtoId: p.id,
  nome: p.nome,
  modo: 'unidades',
  quantidade,
  precoAplicado: 10,
  valor: 10 * quantidade,
  ...(pesoEscolhido ? { pesoEscolhido } : {}),
});

function pedido(itens: ItemDoPedido[], extra: Partial<Pedido> = {}): Pedido {
  return {
    id: 'p1',
    numero: 5400,
    contaId: 'c',
    criadoEm: '2026-12-01T12:00:00.000Z',
    itens,
    subtotal: 0,
    total: 0,
    formaDePagamento: 'pix',
    situacaoDoPagamento: 'Confirmado',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana', email: 'a@ex.com', whatsapp: '1' },
    ...extra,
  };
}

/** As gramas da receita que o pedido manda produzir: (gramas por unidade da etapa principal) × unidades do pedido. */
function gramasProduzidas(p: Pedido, produto: Produto, receita: Receita): number {
  const principal = etapasDoProduto(produto, receita).etapas.find((x) => x.principal)!;
  expect(principal.unidade).toBe('g');
  return principal.quantidadePorUnidade * unidadesDoItem(p, produto.id, produto, receita);
}

/** As linhas de compra com a quantidade arredondada (para comparar contas que dão o mesmo número por caminhos diferentes). */
const linhas = (l: ReturnType<typeof ingredientesParaComprar>) => l.linhas.map((x) => [x.nome, x.unidade, Number(x.quantidade.toFixed(6))]);

describe('pesos de venda e rótulos', () => {
  it('os quatro pesos, com os rótulos da dona', () => {
    expect(PESOS_DE_VENDA).toEqual([500, 1000, 1500, 2000]);
    expect(PESOS_DE_VENDA.map(rotuloDoPeso)).toEqual(['500 g', '1 kg', '1,5 kg', '2 kg']);
  });
  it('produto sem a escolha nova é por unidade, como hoje', () => {
    expect(vendidoPorPeso(alho)).toBe(false);
    expect(pesosDe(alho)).toEqual([]);
    expect(menorPeso(alho)).toBeUndefined();
  });
  it('os pesos do produto saem em ordem, sem repetir e só os permitidos; o menor é o "pedido mínimo"', () => {
    const p = { ...alho, vendaPorPeso: { pesos: [2000, 1000, 2000, 750 as never] } } as Produto;
    expect(vendidoPorPeso(p)).toBe(true);
    expect(pesosDe(p)).toEqual([1000, 2000]);
    expect(menorPeso(p)).toBe(1000);
  });
});

describe('precoDoPeso: o preço informado é o do kg (decisão da dona)', () => {
  it('R$ 288,00 / kg: 500 g = 144, 1 kg = 288, 1,5 kg = 432, 2 kg = 576', () => {
    const p = informado(288);
    expect([500, 1000, 1500, 2000].map((g) => precoDoPeso(p, undefined, g as 500))).toEqual([144, 288, 432, 576]);
  });
  it('a embalagem não soma (o preço informado já é final)', () => {
    expect(precoDoPeso(informado(288), e, 1000)).toBe(288);
    expect(precoDoPeso(informado(288), e, 500)).toBe(144);
  });
  it('o produto por peso no preço calculado, ou sem preço informado válido, não tem preço e não aparece', () => {
    const calculado = informado(288, { modoDePreco: 'calculado' });
    expect([precoDoPeso(calculado, e, 1000), precoDeVenda(calculado, e), apareceNaLoja(calculado), estaAVenda(calculado)]).toEqual([0, null, false, false]);
    const semPreco = informado(0);
    expect([precoDoPeso(semPreco, e, 1000), apareceNaLoja(semPreco), estaAVenda(semPreco)]).toEqual([0, false, false]);
  });
  it('o produto por unidade no preço calculado continua como hoje', () => {
    expect(precoDeVenda(alho, e)).toBeCloseTo(164.4, 2);
    expect(apareceNaLoja(alho)).toBe(true);
  });
});

describe('montarItem por peso (Review Focus 1)', () => {
  it('o preço aplicado é o do peso, e o valor é preço × porções', () => {
    expect(montarItem(informado(288), e, 'unidades', 2, 1500)).toEqual({
      produtoId: 'costela',
      nome: 'Costela',
      modo: 'unidades',
      quantidade: 2,
      pesoEscolhido: 1500,
      precoAplicado: 432,
      valor: 864,
    });
  });
  it('o preço do peso com o arredondamento em centavos (R$ 99,99 / kg, 500 g = R$ 50,00)', () => {
    const item = montarItem(informado(99.99), undefined, 'unidades', 3, 500);
    expect([item.precoAplicado, item.valor]).toEqual([50, 150]);
  });
  it('sem peso, como hoje (e o item não ganha o campo novo)', () => {
    const item = montarItem(alho, e, 'unidades', 2);
    expect(item).toMatchObject({ precoAplicado: 164.4, valor: 328.8, modo: 'unidades' });
    expect('pesoEscolhido' in item).toBe(false);
  });
});

describe('rotuloDaQuantidade', () => {
  it('o item por peso: "{quantidade} × {peso}"', () => {
    expect(rotuloDaQuantidade({ quantidade: 2, pesoEscolhido: 1000 })).toBe('2 × 1 kg');
    expect(rotuloDaQuantidade({ modo: 'unidades', quantidade: 1, pesoEscolhido: 1500 })).toBe('1 × 1,5 kg');
  });
  it('o item por unidade, como hoje', () => {
    expect(rotuloDaQuantidade({ modo: 'unidades', quantidade: 2 })).toBe('2 unidades');
    expect(rotuloDaQuantidade({ modo: 'pessoas', quantidade: 30 })).toBe('30 pessoas');
  });
});

describe('a unidade de produção', () => {
  it('500 g no produto por peso; o peso da unidade na receita nova; o Peso da Receita na planilha', () => {
    expect(gramasPorUnidadeDeProducao(LIMAO_POR_PESO, RECEITA_DO_LIMAO)).toBe(500);
    expect(gramasPorUnidadeDeProducao(DA_RECEITA_NOVA_POR_PESO, NOVA)).toBe(500);
    expect(gramasPorUnidadeDeProducao(DA_RECEITA_NOVA, NOVA)).toBe(900);
    expect(gramasPorUnidadeDeProducao(LIMAO, RECEITA_DO_LIMAO)).toBe(LIMAO.pesoReceita);
  });
  it('2 × 1 kg são 4 unidades de 500 g (sempre inteiro), sem precisar do peso da unidade', () => {
    expect(unidadesDoItem(pedido([itemDe(LIMAO_POR_PESO, 2, 1000)]), LIMAO.id, LIMAO_POR_PESO, RECEITA_DO_LIMAO)).toBe(4);
    const semPeso = { ...LIMAO_POR_PESO, pesoUnitario: 0 };
    expect(unidadesDoItem(pedido([itemDe(semPeso, 3, 1500)]), LIMAO.id, semPeso, RECEITA_DO_LIMAO)).toBe(9);
  });
});

describe('produção do item por peso, em gramas (Review Focus 3)', () => {
  const p = pedido([itemDe(LIMAO_POR_PESO, 2, 1000)]);
  const pNovo = pedido([itemDe(DA_RECEITA_NOVA_POR_PESO, 2, 1000)]);

  it('produto da planilha: 2 × 1 kg produzem exatamente 2000 g da receita', () => {
    expect(gramasProduzidas(p, LIMAO_POR_PESO, RECEITA_DO_LIMAO)).toBe(2000);
  });
  it('produto de receita nova: 2 × 1 kg produzem exatamente 2000 g da receita', () => {
    expect(gramasProduzidas(pNovo, DA_RECEITA_NOVA_POR_PESO, NOVA)).toBe(2000);
    const semPeso = { ...DA_RECEITA_NOVA_POR_PESO, pesoUnitario: 0 };
    expect(gramasProduzidas(pedido([itemDe(semPeso, 2, 1000)]), semPeso, NOVA)).toBe(2000);
  });
  it('lista de compras e Ordem de produção: os ingredientes da receita escalada para 2000 g', () => {
    const de2kg = ingredientesParaComprar({ [LIMAO.id]: 1 }, [LIMAO_DE_2KG], RECEITAS, {});
    expect(de2kg.linhas.length).toBeGreaterThan(0);
    const produtos = [LIMAO_POR_PESO];
    expect(ingredientesDoPedido(p, produtos, RECEITAS, {})).toEqual(de2kg);
    expect(produtosDoPedido(p, produtos, RECEITAS, {})[0]).toMatchObject({ unidades: 4, ingredientes: de2kg });
    expect(itensDaProducao([p], produtos, RECEITAS, {})[0]).toMatchObject({ unidades: 4, pedidos: [{ pedidoId: 'p1', unidades: 4 }], ingredientes: de2kg });
    expect(produtosDaProducao([p], produtos, RECEITAS)[0].unidades).toBe(4);
  });
  it('a demanda dos preparos e dos insumos é a da receita para 2000 g (planilha e receita nova)', () => {
    const cadastro: Cadastro = { insumos: [], preparos: [], receitas: RECEITAS };
    expect(necessidadesDoProduto(LIMAO_POR_PESO, 4, cadastro)).toEqual(necessidadesDoProduto(LIMAO_DE_2KG, 1, cadastro));
    expect(necessidadesDoProduto(DA_RECEITA_NOVA_POR_PESO, 4, CADASTRO_NOVO)).toEqual({ linhas: necessidadesDaReceita(NOVA, CADASTRO_NOVO, 2000 / 2000) });
  });
  it('comandas e tarefas: 4 unidades de 500 g', () => {
    const [comanda] = itensDaComanda(p, [LIMAO_POR_PESO], RECEITAS, [], []);
    expect(comanda.unidades).toBe(4);
    expect(comanda.etapas.find((x) => x.principal)).toMatchObject({ quantidadePorUnidade: 500, quantidade: 2000 });
    expect(composicaoDoPedido(p, [LIMAO_POR_PESO], RECEITAS, [])[0].unidades).toBe(4);
    const t = novasTarefas(p, LIMAO_POR_PESO, RECEITA_DO_LIMAO, [], [{ bloco: 0, unidades: 4 }], { agora: '2026-12-01T12:00:00.000Z', id: () => 't1' });
    expect(t[0]).toMatchObject({ unidades: 4, quantidade: 2000 });
  });
  it('o pedido só fica pronto com as 4 unidades concluídas', () => {
    const tarefa = (unidades: number) => ({ pedidoId: 'p1', produtoId: LIMAO.id, bloco: 0, estado: 'Concluída' as const, unidades });
    expect(pedidoProntoNaCozinha(p, [tarefa(2)], [LIMAO_POR_PESO], RECEITAS)).toBe(false);
    expect(pedidoProntoNaCozinha(p, [tarefa(4)], [LIMAO_POR_PESO], RECEITAS)).toBe(true);
  });
});

describe('pedido antigo de um produto que passou a ser por peso (Review Focus 4)', () => {
  it('planilha: 2 unidades (2 × 1050 g) viram 5 unidades inteiras de 500 g: nunca menos do que o pedido pedia', () => {
    const antigo = pedido([itemDe(LIMAO, 2)]);
    expect(LIMAO.pesoReceita).toBe(1050);
    const unidades = unidadesDoItem(antigo, LIMAO.id, LIMAO_POR_PESO, RECEITA_DO_LIMAO);
    expect(unidades).toBe(5);
    expect(gramasProduzidas(antigo, LIMAO_POR_PESO, RECEITA_DO_LIMAO)).toBe(2500);
    expect(gramasProduzidas(antigo, LIMAO, RECEITA_DO_LIMAO)).toBe(2 * LIMAO.pesoReceita);
    expect(linhas(ingredientesDoPedido(antigo, [LIMAO_POR_PESO], RECEITAS, {}))).toEqual(linhas(ingredientesParaComprar({ [LIMAO.id]: 5 }, [LIMAO_POR_PESO], RECEITAS, {})));
    expect(rotuloDaQuantidade(antigo.itens[0])).toBe('2 unidades');
  });
  it('a cozinha consegue fazer o pedido antigo: a tarefa nasce com as 5 unidades e o pedido fica pronto', () => {
    const antigo = pedido([itemDe(LIMAO, 2)]);
    const [comanda] = itensDaComanda(antigo, [LIMAO_POR_PESO], RECEITAS, [], []);
    expect(comanda.etapas.length).toBeGreaterThan(0);
    expect(comanda.etapas.every((x) => x.restantes === 5)).toBe(true);
    const tarefas = comanda.etapas.map(
      (x, i) => novasTarefas(antigo, LIMAO_POR_PESO, RECEITA_DO_LIMAO, [], [{ bloco: x.bloco, unidades: x.restantes }], { agora: '2026-12-01T12:00:00.000Z', id: () => `t${i}` })[0],
    );
    expect(tarefas.every((t) => t.unidades === 5)).toBe(true);
    const concluidas = tarefas.map((t) => ({ ...t, estado: 'Concluída' as const }));
    expect(pedidoProntoNaCozinha(antigo, concluidas, [LIMAO_POR_PESO], RECEITAS)).toBe(true);
  });
  it('receita nova: 2 unidades (2 × 900 g = 1800 g) viram 4 unidades de 500 g', () => {
    const antigo = pedido([itemDe(DA_RECEITA_NOVA, 2)]);
    expect(unidadesDoItem(antigo, DA_RECEITA_NOVA.id, DA_RECEITA_NOVA_POR_PESO, NOVA)).toBe(4);
    expect(gramasProduzidas(antigo, DA_RECEITA_NOVA, NOVA)).toBe(1800);
  });
  it('o item por peso de um produto que voltou a ser por unidade: unidades inteiras, para cima', () => {
    expect(unidadesDoItem(pedido([itemDe(LIMAO_POR_PESO, 2, 1000)]), LIMAO.id, LIMAO, RECEITA_DO_LIMAO)).toBe(2); // 2000 ÷ 1050 = 1,9
    expect(unidadesDoItem(pedido([itemDe(LIMAO_POR_PESO, 3, 1500)]), LIMAO.id, LIMAO, RECEITA_DO_LIMAO)).toBe(5); // 4500 ÷ 1050 = 4,3
    expect(unidadesDoItem(pedido([itemDe(DA_RECEITA_NOVA_POR_PESO, 1, 500)]), DA_RECEITA_NOVA.id, DA_RECEITA_NOVA, NOVA)).toBe(1); // 500 ÷ 900
  });
  it('o produto por unidade com o pedido antigo: a quantidade, exatamente como hoje', () => {
    const antigo = pedido([itemDe(LIMAO, 2)]);
    expect(unidadesDoItem(antigo, LIMAO.id, LIMAO, RECEITA_DO_LIMAO)).toBe(2);
    expect(unidadesDoItem(antigo, LIMAO.id)).toBe(2);
    expect(produtosDoPedido(antigo, [LIMAO], RECEITAS, {})[0].unidades).toBe(2);
  });
});

describe('Planejar evento com o produto por peso', () => {
  it('100 convidados × 70 g pedem 7000 g da receita (14 unidades de 500 g)', () => {
    const consumo = { tipo: 'quantidade' as const, quantidade: 70, unidade: 'g' as const };
    expect(pesoDaUnidade(LIMAO_POR_PESO)).toBe(500);
    expect(unidadesParaConvidados(100, consumo, LIMAO_POR_PESO)).toEqual({ exato: 14, unidades: 14 });
    const cadastro: Cadastro = { insumos: [], preparos: [], receitas: RECEITAS };
    const plano = calcularPlanoDeEvento({ convidados: 100, itens: [{ produtoId: LIMAO.id, consumo }], compras: [] } as never, [LIMAO_POR_PESO], cadastro);
    expect(plano.produtos[0].unidades).toBe(14);
    expect(necessidadesDoProduto(LIMAO_POR_PESO, 14, cadastro)).toEqual(necessidadesDoProduto({ ...LIMAO, pesoReceita: 7000 }, 1, cadastro));
    // o produto por unidade continua com o peso dele
    expect(pesoDaUnidade(LIMAO)).toBe(1050);
  });
});

describe('vitrine: o produto "Por peso" precisa de um peso e do preço informado', () => {
  it('sem nenhum peso marcado, não aparece', () => {
    expect(apareceNaLoja(informado(288, { vendaPorPeso: { pesos: [] } }))).toBe(false);
  });
  it('com um peso e o preço informado, aparece e se vende, mesmo sem o peso da unidade', () => {
    const p = informado(288, { pesoUnitario: 0 });
    expect([apareceNaLoja(p), estaAVenda(p)]).toEqual([true, true]);
  });
});

describe('textos com o item por peso', () => {
  it('o e-mail de pedido novo escreve "2 × 1 kg de Costela"', () => {
    const p = pedido([montarItem(informado(288), undefined, 'unidades', 2, 1000), itemDe(alho, 1)], { total: 586 });
    const { texto } = mensagemDoPedidoNovo(p, 'Buffet');
    expect(texto).toContain('Itens:\n2 × 1 kg de Costela\n1 x Torta Mousse de Alho Poró');
  });
});

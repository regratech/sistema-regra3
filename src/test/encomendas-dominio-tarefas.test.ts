import { describe, expect, it } from 'vitest';
import { PRODUTOS_DA_PLANILHA, RECEITAS } from '@/test/fixtures-encomendas/semente';
import { ErroDeAcesso } from '@/encomendas/dominio/erros';
import type { Preparo } from '@/encomendas/dominio/estoque';
import type { Cadastro } from '@/encomendas/dominio/fichas';
import { insumosDasReceitas, type Insumo } from '@/encomendas/dominio/insumos';
import type { Pedido } from '@/encomendas/dominio/pedidos';
import type { Receita } from '@/encomendas/dominio/produtos';
import { ingredientesParaComprar } from '@/encomendas/dominio/producao';
import {
  composicaoDoPedido,
  conferirTarefa,
  ESTADOS_DA_TAREFA,
  etapasDoProduto,
  exigirTransicao,
  linhasDaEtapa,
  MENSAGEM_SEM_CONTA,
  novasTarefas,
  planoDaBaixa,
  podeMudarEstado,
  preparosEmFalta,
  tarefasDoMembro,
  tarefasPorPedido,
  tarefasPorPreparo,
  temFalta,
  validarDevolucoes,
  validarMembro,
  type TarefaDeProducao,
} from '@/encomendas/dominio/tarefas';

const LIMAO = PRODUTOS_DA_PLANILHA.find((p) => p.id === 'torta-de-limao-com-merengue-tostado-20cm')!;
const RECEITA = RECEITAS.find((r) => r.id === LIMAO.receitaId)!;

function pedido(numero: number, unidades: number, extra: Partial<Pedido> = {}): Pedido {
  return {
    id: `pedido-${numero}`,
    numero,
    contaId: 'c',
    criadoEm: '2026-12-01T12:00:00.000Z',
    itens: [{ produtoId: LIMAO.id, nome: LIMAO.nome, modo: 'unidades', quantidade: unidades, precoAplicado: 10, valor: 10 * unidades }],
    subtotal: 0,
    total: 0,
    formaDePagamento: 'pix',
    situacaoDoPagamento: 'Confirmado',
    situacaoDaEntrega: 'Em preparação',
    dados: { nomeCompleto: 'Ana', email: 'a@ex.com', whatsapp: '1' },
    ...extra,
  };
}
let n = 0;
const retrato = (liberar = false) => ({ agora: '2026-12-20T10:00:00.000Z', id: () => `t${++n}`, liberar });
const insumos = (saldos: Record<string, number> = {}): Insumo[] => insumosDasReceitas(RECEITAS).map((i) => ({ ...i, unidade: 'g' as const, saldo: saldos[i.nome] ?? 0 }));
const cadastro = (saldos: Record<string, number> = {}, preparos: Preparo[] = []): Cadastro => ({ insumos: insumos(saldos), preparos, receitas: RECEITAS });
const BASE: Preparo = { id: 'base-doce', nome: 'Base Doce Pronta', unidade: 'g', receitaId: RECEITA.id, blocoDaReceita: 1, custoUnitario: 0, saldo: 0 };

describe('etapas do produto', () => {
  it('uma etapa por preparo da receita alcançado do principal, com a parte de cada um por unidade', () => {
    const { etapas, semConta } = etapasDoProduto(LIMAO, RECEITA);
    expect(semConta).toBeUndefined();
    expect(etapas.map((e) => [e.bloco, e.nome, e.principal])).toEqual([
      [0, 'Torta de limão com merengue tostado', true],
      [1, 'Base doce assada 25cm', false],
      [2, 'Creme de limão', false],
      [3, 'Merengue', false],
    ]);
    // 1050 g de torta; a receita rende 1800 g com 400 g de base, 1000 g de creme e 400 g de merengue
    expect(etapas[0].quantidadePorUnidade).toBe(1050);
    expect(etapas[1].quantidadePorUnidade).toBeCloseTo((1050 / 1800) * 400, 6);
    expect(etapas[2].quantidadePorUnidade).toBeCloseTo((1050 / 1800) * 1000, 6);
    expect(etapas.every((e) => e.unidade === 'g')).toBe(true);
  });
  it('preparo fora do caminho do principal não vira etapa', () => {
    const alho = PRODUTOS_DA_PLANILHA.find((p) => p.id === 'torta-mousse-de-alho-poro')!;
    const { etapas } = etapasDoProduto(alho, RECEITAS.find((r) => r.id === alho.receitaId));
    expect(etapas.map((e) => e.bloco)).toEqual([0, 1, 2, 3, 4, 5]);
  });
  it('produto sem receita da planilha tem uma etapa só e não baixa o estoque', () => {
    expect(etapasDoProduto(LIMAO, undefined)).toEqual({ etapas: [{ bloco: 0, nome: LIMAO.nome, principal: true, quantidadePorUnidade: 1, unidade: 'und' }], semConta: 'sem-receita' });
  });

  it('a soma das linhas diretas de todas as etapas é a lista de ingredientes da Produção (nada conta duas vezes)', () => {
    const { etapas } = etapasDoProduto(LIMAO, RECEITA);
    const soma = new Map<string, number>();
    for (const e of etapas)
      for (const l of linhasDaEtapa(RECEITA, e.bloco, 3 * e.quantidadePorUnidade)) if (l.tipo === 'insumo') soma.set(l.nome, (soma.get(l.nome) ?? 0) + l.quantidade);
    const lista = ingredientesParaComprar({ [LIMAO.id]: 3 }, PRODUTOS_DA_PLANILHA, RECEITAS, {});
    expect(soma.size).toBe(lista.linhas.length);
    for (const l of lista.linhas) expect(soma.get(l.nome), l.nome).toBeCloseTo(l.quantidade, 6);
  });
  it('a linha que usa outro preparo não desce: é outra etapa', () => {
    const linhas = linhasDaEtapa(RECEITA, 0, 1800);
    expect(linhas).toEqual([
      { tipo: 'interno', nome: 'Base doce assada 25cm', quantidade: 400, unidade: 'g', bloco: 1 },
      { tipo: 'interno', nome: 'Creme de limão', quantidade: 1000, unidade: 'g', bloco: 2 },
      { tipo: 'interno', nome: 'Merengue', quantidade: 400, unidade: 'g', bloco: 3 },
    ]);
  });
});

describe('tarefas por pedido', () => {
  it('três pedidos da mesma torta ficam três: cada tarefa é de um pedido, com as suas unidades', () => {
    const pedidos = [pedido(5400, 1), pedido(5401, 1), pedido(5402, 1)];
    const tarefas = pedidos.flatMap((p) => novasTarefas(p, LIMAO, RECEITA, [], [{ bloco: 1, unidades: 1 }], retrato()));
    expect(tarefas.map((t) => [t.pedidoId, t.pedidoNumero, t.etapa, t.unidades, t.estado])).toEqual([
      ['pedido-5400', 5400, 'Base doce assada 25cm', 1, 'Planejada'],
      ['pedido-5401', 5401, 'Base doce assada 25cm', 1, 'Planejada'],
      ['pedido-5402', 5402, 'Base doce assada 25cm', 1, 'Planejada'],
    ]);
    expect(tarefasPorPedido(tarefas).map((g) => [g.numero, g.tarefas.length])).toEqual([[5400, 1], [5401, 1], [5402, 1]]);
    // a visão por preparo soma, e continua mostrando cada pedido com a sua quantidade
    const [grupo] = tarefasPorPreparo(tarefas);
    expect(grupo.etapa).toBe('Base doce assada 25cm');
    expect(grupo.pedidos).toEqual([5400, 5401, 5402]);
    expect(grupo.quantidade).toBeCloseTo(3 * (1050 / 1800) * 400, 6);
    expect(grupo.tarefas.map((t) => t.pedidoNumero)).toEqual([5400, 5401, 5402]);
  });

  it('seleção parcial: de três tortas, três massas e só dois recheios; o resto fica por escolher', () => {
    const p = pedido(5400, 3);
    const tarefas = novasTarefas(p, LIMAO, RECEITA, [], [{ bloco: 1, unidades: 3 }, { bloco: 2, unidades: 2 }], retrato(true));
    expect(tarefas.map((t) => [t.etapa, t.unidades, t.estado])).toEqual([
      ['Base doce assada 25cm', 3, 'Liberada'],
      ['Creme de limão', 2, 'Liberada'],
    ]);
    expect(tarefas[1].quantidade).toBeCloseTo(2 * (1050 / 1800) * 1000, 6);
    expect(tarefas[0].historico.map((h) => h.acao)).toEqual(['Criada', 'Liberada']);
    const [item] = composicaoDoPedido(p, PRODUTOS_DA_PLANILHA, RECEITAS, tarefas);
    expect(item.unidades).toBe(3);
    expect(item.etapas.map((e) => [e.bloco, e.emTarefas, e.restantes])).toEqual([[0, 0, 3], [1, 3, 0], [2, 2, 1], [3, 0, 3]]);
    // não dá para escolher mais do que resta; a tarefa cancelada devolve as unidades
    expect(() => novasTarefas(p, LIMAO, RECEITA, tarefas, [{ bloco: 2, unidades: 2 }], retrato())).toThrow('Creme de limão: o pedido só tem 1 unidade sem tarefa.');
    const comCancelada = tarefas.map((t) => (t.bloco === 2 ? { ...t, estado: 'Cancelada' as const } : t));
    expect(novasTarefas(p, LIMAO, RECEITA, comCancelada, [{ bloco: 2, unidades: 3 }], retrato())).toHaveLength(1);
  });

  it('recusa pedido fora da produção, etapa que não é do produto e quantidade inválida', () => {
    const escolha = [{ bloco: 1, unidades: 1 }];
    for (const extra of [{ situacaoDoPagamento: 'Em análise' as const }, { excluidoEm: '2026-12-02' }, { situacaoDaEntrega: 'Entregue' as const }])
      expect(() => novasTarefas(pedido(1, 1, extra), LIMAO, RECEITA, [], escolha, retrato())).toThrow(ErroDeAcesso);
    expect(() => novasTarefas(pedido(1, 1), LIMAO, RECEITA, [], [{ bloco: 9, unidades: 1 }], retrato())).toThrow('Etapa inválida para este produto.');
    expect(() => novasTarefas(pedido(1, 1), LIMAO, RECEITA, [], [{ bloco: 1, unidades: 0.5 }], retrato())).toThrow(/número inteiro/);
    expect(() => novasTarefas(pedido(1, 1), LIMAO, RECEITA, [], [], retrato())).toThrow('Escolha pelo menos uma etapa.');
    expect(() => novasTarefas(pedido(1, 1), LIMAO, RECEITA, [], [{ bloco: 1, unidades: 1 }, { bloco: 1, unidades: 1 }], retrato())).toThrow(ErroDeAcesso);
  });

  it('pedido antigo por pessoa fica fora das tarefas', () => {
    const p = pedido(1, 0, { itens: [{ produtoId: LIMAO.id, nome: LIMAO.nome, modo: 'pessoas', quantidade: 20, precoAplicado: 1, valor: 20 }] });
    expect(composicaoDoPedido(p, PRODUTOS_DA_PLANILHA, RECEITAS, [])[0]).toMatchObject({ unidades: 0, pessoas: 20 });
    expect(() => novasTarefas(p, LIMAO, RECEITA, [], [{ bloco: 1, unidades: 1 }], retrato())).toThrow('Este pedido não tem unidades deste produto.');
  });
});

describe('estados', () => {
  it('só as transições válidas passam', () => {
    const validas = ['Planejada>Liberada', 'Planejada>Cancelada', 'Liberada>Em Andamento', 'Liberada>Planejada', 'Liberada>Cancelada', 'Em Andamento>Concluída', 'Em Andamento>Cancelada'];
    for (const de of ESTADOS_DA_TAREFA) for (const para of ESTADOS_DA_TAREFA) expect(podeMudarEstado(de, para), `${de}>${para}`).toBe(validas.includes(`${de}>${para}`));
    expect(() => exigirTransicao('Planejada', 'Em Andamento')).toThrow('A tarefa está planejada: não pode passar para em andamento.');
    expect(() => exigirTransicao('Concluída', 'Cancelada')).toThrow(ErroDeAcesso);
  });
});

describe('conferência e baixa', () => {
  const tarefaDaBase = (unidades: number) => novasTarefas(pedido(5400, unidades), LIMAO, RECEITA, [], [{ bloco: 1, unidades }], retrato(true))[0];
  const tarefaDaMontagem = (unidades: number) => novasTarefas(pedido(5400, unidades), LIMAO, RECEITA, [], [{ bloco: 0, unidades }], retrato(true))[0];

  it('a etapa pede só os insumos dela, na quantidade escolhida, comparados com o saldo', () => {
    const fator = (2 * (1050 / 1800) * 400) / 400;
    const c = conferirTarefa(tarefaDaBase(2), cadastro({ 'Farinha de trigo': 1000, 'Açúcar refinado': 10 }));
    expect(c.linhas.map((l) => l.nome)).toEqual(['Farinha de trigo', 'Açúcar refinado', 'Sal refinado', 'Ovos', 'Manteiga sem sal']);
    expect(c.linhas[0]).toMatchObject({ alvo: 'insumo', unidade: 'g', saldo: 1000, falta: 0 });
    expect(c.linhas[0].necessario).toBeCloseTo(200 * fator, 6);
    expect(c.linhas[1].falta).toBeCloseTo(100 * fator - 10, 6);
    expect(temFalta(c)).toBe(true);
  });

  it('com falta, recusa com a lista do que falta; a decisão de baixar o que existe nunca deixa saldo negativo', () => {
    const c = conferirTarefa(tarefaDaBase(1), cadastro({ 'Farinha de trigo': 50, 'Açúcar refinado': 5000, 'Sal refinado': 5000, Ovos: 5000, 'Manteiga sem sal': 5000 }));
    expect(() => planoDaBaixa(c)).toThrow(/^Saldo insuficiente para começar a tarefa: Farinha de trigo \(faltam 66,667 g\)\.$/);
    const plano = planoDaBaixa(c, 'baixar-o-que-existe');
    expect(plano.decisao).toBe('baixar-o-que-existe');
    expect(plano.linhas[0]).toMatchObject({ nome: 'Farinha de trigo', baixado: 50 });
    expect(plano.linhas[0].faltou).toBeCloseTo(116.6667 - 50, 3);
    expect(plano.linhas[1].faltou).toBe(0);
    // com tudo em estoque, a baixa é completa
    const cheio = planoDaBaixa(conferirTarefa(tarefaDaBase(1), cadastro({ 'Farinha de trigo': 5000, 'Açúcar refinado': 5000, 'Sal refinado': 5000, Ovos: 5000, 'Manteiga sem sal': 5000 })));
    expect(cheio.decisao).toBe('completa');
    expect(cheio.linhas.every((l) => l.faltou === 0 && l.baixado === l.necessario)).toBe(true);
  });

  it('o preparo pronto em estoque é o que a tarefa usa: os insumos dele não entram de novo', () => {
    const c = conferirTarefa(tarefaDaMontagem(1), cadastro({}, [{ ...BASE, saldo: 1000 }]));
    const base = c.linhas.find((l) => l.nome === 'Base Doce Pronta')!;
    expect(base).toMatchObject({ alvo: 'preparo', alvoId: 'base-doce', unidade: 'g', saldo: 1000, falta: 0 });
    expect(base.necessario).toBeCloseTo((1050 / 1800) * 400, 6);
    expect(c.linhas.some((l) => l.alvo === 'insumo')).toBe(false);
    // os outros preparos da receita, sem Preparo Pronto cadastrado, ficam só informados: nada a baixar nesta tarefa
    expect(c.linhas.filter((l) => l.semEstoque).map((l) => l.nome)).toEqual(['Creme de limão', 'Merengue']);
    expect(temFalta(c)).toBe(false);
    expect(planoDaBaixa(c).linhas.map((l) => [l.nome, l.baixado > 0])).toEqual([['Base Doce Pronta', true], ['Creme de limão', false], ['Merengue', false]]);
  });

  it('preparo pronto insuficiente aparece como falta, para planejar a produção dele', () => {
    const c = conferirTarefa(tarefaDaMontagem(3), cadastro({}, [{ ...BASE, unidade: 'kg', saldo: 0.2 }]));
    const [falta] = preparosEmFalta(c);
    expect(falta).toMatchObject({ nome: 'Base Doce Pronta', unidade: 'kg', saldo: 0.2 });
    expect(falta.falta).toBeCloseTo(0.7 - 0.2, 6);
    expect(temFalta(c)).toBe(true);
  });

  it('unidade de outra medida e insumo sem cadastro viram problema na tarefa, nunca um palpite', () => {
    const c = cadastro({});
    const semFarinha = { ...c, insumos: c.insumos.filter((i) => i.nome !== 'Farinha de trigo').map((i) => (i.nome === 'Ovos' ? { ...i, unidade: 'und' as const, saldo: 100 } : i)) };
    const conferencia = conferirTarefa(tarefaDaBase(1), semFarinha);
    expect(conferencia.linhas.find((l) => l.nome === 'Farinha de trigo')).toMatchObject({ alvoId: null, saldo: null, problema: 'Farinha de trigo: insumo sem cadastro.' });
    expect(conferencia.linhas.find((l) => l.nome === 'Ovos')).toMatchObject({ saldo: null, problema: 'Ovos: a unidade g da receita não combina com a do cadastro (und).' });
    expect(temFalta(conferencia)).toBe(true);
    const plano = planoDaBaixa(conferencia, 'baixar-o-que-existe');
    expect(plano.linhas.find((l) => l.nome === 'Ovos')).toMatchObject({ baixado: 0, problema: expect.any(String) });
  });

  it('o que a própria tarefa já baixou volta à conta: repetir não enxerga falta', () => {
    const c = cadastro({ 'Farinha de trigo': 0 });
    const farinha = c.insumos.find((i) => i.nome === 'Farinha de trigo')!;
    const conferencia = conferirTarefa(tarefaDaBase(1), c, { [`insumo|${farinha.id}`]: 116.66666666666667 });
    expect(conferencia.linhas[0].falta).toBe(0);
  });

  it('tarefa sem conta não tem o que baixar', () => {
    const [t] = novasTarefas(pedido(1, 2), LIMAO, undefined, [], [{ bloco: 0, unidades: 2 }], retrato());
    expect(t).toMatchObject({ etapa: LIMAO.nome, quantidade: 2, unidade: 'und', semConta: 'sem-receita' });
    expect(t.receitaId).toBeUndefined();
    expect(conferirTarefa(t, cadastro())).toEqual({ linhas: [], aviso: 'Produto sem receita da planilha: a tarefa não baixa o estoque.' });
  });
});

describe('cancelamento depois da baixa', () => {
  const baixa = { em: 'x', decisao: 'completa' as const, linhas: [
    { alvo: 'insumo' as const, alvoId: 'farinha', nome: 'Farinha', necessario: 200, baixado: 200, faltou: 0, unidade: 'g' },
    { alvo: 'insumo' as const, alvoId: 'sal', nome: 'Sal', necessario: 1, baixado: 0, faltou: 1, unidade: 'g' },
  ] };
  it('nada volta sozinho: cada item baixado precisa da quantidade que volta (zero vale), nunca mais do que saiu', () => {
    expect(() => validarDevolucoes({ baixa }, undefined)).toThrow('Informe quanto volta ao estoque de cada item baixado (pode ser zero).');
    expect(() => validarDevolucoes({ baixa }, [])).toThrow(ErroDeAcesso);
    expect(() => validarDevolucoes({ baixa }, [{ alvo: 'insumo', alvoId: 'farinha', quantidade: 201 }])).toThrow('Farinha: não pode voltar mais do que saiu (200 g).');
    expect(() => validarDevolucoes({ baixa }, [{ alvo: 'insumo', alvoId: 'farinha', quantidade: 1 }, { alvo: 'insumo', alvoId: 'outro', quantidade: 1 }])).toThrow(ErroDeAcesso);
    expect(validarDevolucoes({ baixa }, [{ alvo: 'insumo', alvoId: 'farinha', quantidade: 0 }])).toEqual([{ alvo: 'insumo', alvoId: 'farinha', nome: 'Farinha', quantidade: 0, unidade: 'g' }]);
    expect(validarDevolucoes({ baixa }, [{ alvo: 'insumo', alvoId: 'farinha', quantidade: 0.15, unidade: 'kg' }])[0].quantidade).toBeCloseTo(150, 9);
  });
  it('sem baixa, não há o que devolver', () => {
    expect(validarDevolucoes({}, undefined)).toEqual([]);
  });
});

describe('equipe', () => {
  it('nome e função são obrigatórios', () => {
    expect(validarMembro({})).toEqual(['Informe o nome.', 'Informe a função.']);
    expect(validarMembro({ nome: 'Bia', funcao: 'Confeiteira' })).toEqual([]);
  });
  it('as tarefas em curso de cada pessoa', () => {
    const base = novasTarefas(pedido(5400, 2), LIMAO, RECEITA, [], [{ bloco: 1, unidades: 2 }, { bloco: 2, unidades: 2 }], retrato());
    const tarefas: TarefaDeProducao[] = [{ ...base[0], responsavelId: 'bia' }, { ...base[1], responsavelId: 'bia', estado: 'Concluída' }];
    expect(tarefasDoMembro(tarefas, 'bia').map((t) => t.etapa)).toEqual(['Base doce assada 25cm']);
  });
});

/**
 * Regra da dona (14/10/2026): o produto feito com uma receita nova usa a receita pelo peso. Uma unidade consome
 * (peso de 1 unidade do produto ÷ rendimento da receita) de cada componente: a torta de 500 g de uma receita que rende
 * 2 kg usa 1/4 de cada um (a quantidade líquida × FC do insumo, como as necessidades do estoque).
 */
describe('produto com receita nova: baixa pelo peso do produto', () => {
  const FARINHA: Insumo = { id: 'farinha', nome: 'Farinha Nova', categoria: '', unidade: 'kg', fc: 1.2, precoPorEmbalagem: 5, quantidadeNaEmbalagem: 1, saldo: 10 } as Insumo;
  const AGUA: Insumo = { id: 'agua', nome: 'Água Nova', categoria: '', unidade: 'kg', precoPorEmbalagem: 1, quantidadeNaEmbalagem: 1, saldo: 10 } as Insumo;
  const RECHEIO: Preparo = { id: 'recheio-pronto', nome: 'Recheio Pronto', unidade: 'g', custoUnitario: 0, saldo: 100 };
  const nova = (extra: Partial<Receita> = {}): Receita => ({
    id: 'massa-nova',
    titulo: 'Massa Nova',
    categoria: '',
    blocos: [],
    componentes: [
      { tipo: 'insumo', id: 'farinha', quantidade: 1000, unidade: 'g' },
      { tipo: 'preparo', id: 'recheio-pronto', quantidade: 400, unidade: 'g' },
    ],
    rendimento: { quantidade: 2, unidade: 'kg' },
    ...extra,
  });
  const cadastroNovo = (r: Receita): Cadastro => ({ insumos: [FARINHA, AGUA], preparos: [RECHEIO], receitas: [r] });
  const TORTA = { ...LIMAO, pesoUnitario: 500 };

  it('a etapa é o produto inteiro, em gramas: o peso de 1 unidade', () => {
    expect(etapasDoProduto(TORTA, nova())).toEqual({ etapas: [{ bloco: 0, nome: LIMAO.nome, principal: true, quantidadePorUnidade: 500, unidade: 'g' }] });
  });

  it('500 g de uma receita que rende 2 kg usam 1/4 de cada componente (o insumo com o FC; o preparo pronto do estoque dele)', () => {
    const c = conferirTarefa({ receitaId: 'massa-nova', bloco: 0, quantidade: 500 }, cadastroNovo(nova()));
    expect(c.aviso).toBeUndefined();
    expect(c.linhas.map((l) => [l.alvo, l.alvoId, l.necessario, l.unidade])).toEqual([
      ['insumo', 'farinha', 0.25 * 1.2, 'kg'],
      ['preparo', 'recheio-pronto', 100, 'g'],
    ]);
    expect(temFalta(c)).toBe(false);
    // duas tortas: o dobro, e o recheio passa do saldo
    const duas = conferirTarefa({ receitaId: 'massa-nova', bloco: 0, quantidade: 1000 }, cadastroNovo(nova()));
    expect(duas.linhas.find((l) => l.alvo === 'preparo')).toMatchObject({ necessario: 200, saldo: 100, falta: 100 });
    expect(planoDaBaixa(duas, 'baixar-o-que-existe').linhas.find((l) => l.alvo === 'preparo')).toMatchObject({ baixado: 100, faltou: 100 });
  });

  it('sem o peso do produto ou com rendimento que não é peso, a tarefa não baixa e o aviso diz o que falta', () => {
    expect(etapasDoProduto({ ...LIMAO, pesoUnitario: 0 }, nova()).semConta).toBe('receita-nova-sem-peso');
    expect(etapasDoProduto(TORTA, nova({ rendimento: { quantidade: 10, unidade: 'und' } })).semConta).toBe('receita-nova-sem-rendimento');
    expect(etapasDoProduto(TORTA, nova({ rendimento: { quantidade: 2, unidade: 'L' } })).semConta).toBe('receita-nova-sem-rendimento');
    expect(MENSAGEM_SEM_CONTA['receita-nova-sem-peso']).toMatch(/peso de 1 unidade do produto/);
    expect(MENSAGEM_SEM_CONTA['receita-nova-sem-rendimento']).toMatch(/rendimento em peso/);
    const t = novasTarefas(pedido(1, 2), { ...LIMAO, pesoUnitario: 0 }, nova(), [], [{ bloco: 0, unidades: 2 }], retrato());
    expect(t[0]).toMatchObject({ quantidade: 2, unidade: 'und', semConta: 'receita-nova-sem-peso' });
    expect(t[0].receitaId).toBeUndefined();
    expect(conferirTarefa(t[0], cadastroNovo(nova()))).toEqual({ linhas: [], aviso: MENSAGEM_SEM_CONTA['receita-nova-sem-peso'] });
  });

  it('a tarefa nova leva a receita e a quantidade em gramas; componente em unidade de outra medida vira problema, nunca palpite', () => {
    const [t] = novasTarefas(pedido(1, 3), TORTA, nova(), [], [{ bloco: 0, unidades: 3 }], retrato());
    expect(t).toMatchObject({ receitaId: 'massa-nova', quantidade: 1500, unidade: 'g', principal: true });
    expect(t.semConta).toBeUndefined();
    // a água da receita em ml e o cadastro em kg
    const comAgua = nova({ componentes: [{ tipo: 'insumo', id: 'agua', quantidade: 800, unidade: 'ml' }] });
    const c = conferirTarefa({ receitaId: 'massa-nova', bloco: 0, quantidade: 500 }, cadastroNovo(comAgua));
    expect(c.linhas).toEqual([expect.objectContaining({ alvo: 'insumo', alvoId: 'agua', necessario: 200, unidade: 'ml', saldo: null, problema: expect.stringContaining('não combina') })]);
    expect(temFalta(c)).toBe(true);
  });
});

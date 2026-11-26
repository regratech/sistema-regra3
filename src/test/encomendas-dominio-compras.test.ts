import { describe, expect, it } from 'vitest';
import {
  adicionarNaLista,
  apagarComprado,
  limparComprados,
  chaveDoIngrediente,
  desfazerCompra,
  estadoDoIngrediente,
  estadoNoProduto,
  itemComprado,
  itemPendente,
  marcarComoComprado,
  migrarFaltas,
  migrarLista,
  migrarOrigem,
  ORIGEM_GERAL,
  origemDoProduto,
  origensDoItem,
  porFalta,
  produtoDaOrigem,
  quantidadesDoItem,
  tirarFaltasDoItem,
  tirarItem,
  tirarOrigem,
  type ItemDaLista,
} from '@/encomendas/dominio/compras';

const acucar = { nome: 'Açúcar refinado', unidade: 'g', quantidade: 560 };
const A = origemDoProduto('a');
const B = origemDoProduto('b');

describe('lista de compras', () => {
  it('um ingrediente novo entra com a sua origem (o produto)', () => {
    const lista = adicionarNaLista([], acucar, A);
    expect(lista).toEqual([{ chave: 'acucar refinado', nome: 'Açúcar refinado', partes: [{ origem: 'produto:a', unidade: 'g', quantidade: 560 }] }]);
    expect(produtoDaOrigem(A)).toBe('a');
    expect(produtoDaOrigem(ORIGEM_GERAL)).toBeNull();
  });

  it('a mesma origem nunca duplica: igual ou menor não muda nada, maior cresce; outro produto soma, com duas origens', () => {
    let lista: ItemDaLista[] = adicionarNaLista([], acucar, A);
    lista = adicionarNaLista(lista, { ...acucar, quantidade: 100 }, A);
    expect(lista).toHaveLength(1);
    expect(quantidadesDoItem(lista[0])).toEqual([{ unidade: 'g', quantidade: 560 }]);
    lista = adicionarNaLista(lista, { ...acucar, quantidade: 840 }, A);
    expect(lista[0].partes).toEqual([{ origem: A, unidade: 'g', quantidade: 840 }]);
    // nome escrito diferente é o mesmo ingrediente
    lista = adicionarNaLista(lista, { nome: 'ACUCAR  refinado', unidade: 'g', quantidade: 280 }, B);
    expect(lista).toHaveLength(1);
    expect(quantidadesDoItem(lista[0])).toEqual([{ unidade: 'g', quantidade: 1120 }]);
    expect(lista[0].partes.map((p) => p.origem)).toEqual([A, B]);
  });

  it('unidades diferentes ficam separadas na quantidade do mesmo item', () => {
    let lista = adicionarNaLista([], { nome: 'Ovos', unidade: 'un', quantidade: 6 }, A);
    lista = adicionarNaLista(lista, { nome: 'Ovos', unidade: 'g', quantidade: 100 }, A);
    expect(lista).toHaveLength(1);
    expect(quantidadesDoItem(lista[0])).toEqual([
      { unidade: 'un', quantidade: 6 },
      { unidade: 'g', quantidade: 100 },
    ]);
  });

  it('tirar a origem de um produto mantém as outras; sem origem nenhuma, o item sai', () => {
    let lista = adicionarNaLista([], acucar, A);
    lista = adicionarNaLista(lista, { ...acucar, quantidade: 280 }, B);
    lista = tirarOrigem(lista, 'acucar refinado', A, 'g');
    expect(quantidadesDoItem(lista[0])).toEqual([{ unidade: 'g', quantidade: 280 }]);
    expect(tirarOrigem(lista, 'acucar refinado', B, 'g')).toEqual([]);
  });

  it('remover o item desmarca a falta dele em todas as origens, e só dele', () => {
    const faltas = { [A]: ['acucar refinado|g', 'claras|g'], [B]: ['acucar refinado|g'] };
    expect(tirarFaltasDoItem(faltas, 'acucar refinado')).toEqual({ [A]: ['claras|g'] });
  });

  it('estado: Disponível, Falta (marcada e fora da lista) ou Na lista de compras', () => {
    const lista = adicionarNaLista([], acucar, A);
    const chave = chaveDoIngrediente('Açúcar refinado', 'g');
    expect(estadoDoIngrediente(chave, A, {}, lista)).toBe('Disponível');
    expect(estadoDoIngrediente(chave, A, { [A]: [chave] }, lista)).toBe('Na lista de compras');
    expect(estadoDoIngrediente(chave, B, { [B]: [chave] }, lista)).toBe('Falta');
  });
});

describe('marcar como comprado', () => {
  const chave = chaveDoIngrediente('Açúcar refinado', 'g');
  const faltas = { [A]: [chave] };

  it('o item comprado sai da lista pendente, fica em "Comprados" e o ingrediente fica "Comprado"', () => {
    const lista = marcarComoComprado(adicionarNaLista([], acucar, A), 'acucar refinado');
    expect(itemPendente(lista[0])).toBe(false);
    expect(itemComprado(lista[0])).toBe(true);
    expect(quantidadesDoItem(lista[0])).toEqual([]);
    expect(quantidadesDoItem(lista[0], 'comprada')).toEqual([{ unidade: 'g', quantidade: 560 }]);
    expect(estadoDoIngrediente(chave, A, faltas, lista)).toBe('Comprado');
    expect(estadoNoProduto(chave, 'a', faltas, lista)).toEqual({ estado: 'Comprado', origem: A, marcada: true });
  });

  it('não volta sozinho: marcar de novo a mesma necessidade (ou menor) não cria pendente', () => {
    let lista = marcarComoComprado(adicionarNaLista([], acucar, A), 'acucar refinado');
    lista = adicionarNaLista(lista, acucar, A);
    lista = adicionarNaLista(lista, { ...acucar, quantidade: 300 }, A);
    expect(itemPendente(lista[0])).toBe(false);
    expect(estadoDoIngrediente(chave, A, faltas, lista)).toBe('Comprado');
  });

  it('nova necessidade: mais quantidade no mesmo produto deixa pendente só a diferença', () => {
    let lista = marcarComoComprado(adicionarNaLista([], acucar, A), 'acucar refinado');
    lista = adicionarNaLista(lista, { ...acucar, quantidade: 840 }, A);
    expect(itemPendente(lista[0])).toBe(true);
    expect(quantidadesDoItem(lista[0])).toEqual([{ unidade: 'g', quantidade: 280 }]);
    expect(quantidadesDoItem(lista[0], 'comprada')).toEqual([{ unidade: 'g', quantidade: 560 }]);
    expect(estadoDoIngrediente(chave, A, faltas, lista)).toBe('Na lista de compras');
  });

  it('nova necessidade: outro produto entra pendente só com a parte dele; o comprado continua comprado', () => {
    let lista = marcarComoComprado(adicionarNaLista([], acucar, A), 'acucar refinado');
    lista = adicionarNaLista(lista, { ...acucar, quantidade: 200 }, B);
    expect(quantidadesDoItem(lista[0])).toEqual([{ unidade: 'g', quantidade: 200 }]);
    expect(origensDoItem(lista[0])).toEqual([B]);
    expect(origensDoItem(lista[0], 'comprada')).toEqual([A]);
    expect(estadoDoIngrediente(chave, A, { [A]: [chave], [B]: [chave] }, lista)).toBe('Comprado');
    expect(estadoDoIngrediente(chave, B, { [A]: [chave], [B]: [chave] }, lista)).toBe('Na lista de compras');
  });

  it('desfazer devolve o item inteiro à lista pendente', () => {
    const lista = desfazerCompra(marcarComoComprado(adicionarNaLista([], acucar, A), 'acucar refinado'), 'acucar refinado');
    expect(lista).toEqual(adicionarNaLista([], acucar, A));
    expect(estadoDoIngrediente(chave, A, faltas, lista)).toBe('Na lista de compras');
  });

  it('tirar a origem ou remover o item tira só o pendente: o já comprado fica', () => {
    let lista = marcarComoComprado(adicionarNaLista([], acucar, A), 'acucar refinado');
    lista = adicionarNaLista(lista, { ...acucar, quantidade: 840 }, A);
    lista = adicionarNaLista(lista, { ...acucar, quantidade: 100 }, B);
    expect(tirarOrigem(lista, 'acucar refinado', A, 'g')[0].partes).toEqual([
      { origem: A, unidade: 'g', quantidade: 560, comprada: 560 },
      { origem: B, unidade: 'g', quantidade: 100 },
    ]);
    const semPendente = tirarItem(lista, 'acucar refinado');
    expect(semPendente[0].partes).toEqual([{ origem: A, unidade: 'g', quantidade: 560, comprada: 560 }]);
    expect(itemPendente(semPendente[0])).toBe(false);
    expect(tirarItem(adicionarNaLista([], acucar, A), 'acucar refinado')).toEqual([]);
  });
});

describe('dados antigos (origem com data)', () => {
  it('"data::produto" vira a origem do produto; só a data (ou sem-data) vira a geral; a de hoje fica igual', () => {
    expect(migrarOrigem('2026-12-24::a')).toBe(A);
    expect(migrarOrigem('sem-data::b')).toBe(B);
    expect(migrarOrigem('2026-12-24')).toBe(ORIGEM_GERAL);
    expect(migrarOrigem('sem-data')).toBe(ORIGEM_GERAL);
    expect(migrarOrigem(A)).toBe(A);
    expect(migrarOrigem(ORIGEM_GERAL)).toBe(ORIGEM_GERAL);
  });

  it('a lista junta as partes do mesmo produto (datas diferentes) e as gerais, somando; nada se perde', () => {
    const antiga: ItemDaLista[] = [
      {
        chave: 'manteiga',
        nome: 'Manteiga',
        partes: [
          { origem: '2026-12-24::a', unidade: 'g', quantidade: 100 },
          { origem: '2026-12-31::a', unidade: 'g', quantidade: 50 },
          { origem: '2026-12-24::b', unidade: 'g', quantidade: 70 },
          { origem: '2026-12-24', unidade: 'g', quantidade: 30 },
          { origem: 'sem-data', unidade: 'g', quantidade: 20 },
        ],
      },
    ];
    const migrada = migrarLista(antiga);
    expect(migrada[0].partes).toEqual([
      { origem: A, unidade: 'g', quantidade: 150 },
      { origem: B, unidade: 'g', quantidade: 70 },
      { origem: ORIGEM_GERAL, unidade: 'g', quantidade: 50 },
    ]);
    expect(quantidadesDoItem(migrada[0])).toEqual(quantidadesDoItem(antiga[0], 'total'));
    expect(migrarLista(migrada)).toEqual(migrada);
  });

  it('as faltas antigas juntam-se na origem nova, sem repetir', () => {
    const antigas = { '2026-12-24::a': ['manteiga|g'], '2026-12-31::a': ['manteiga|g', 'claras|g'], '2026-12-24': ['ovos|un'], 'sem-data': ['ovos|un'] };
    const novas = migrarFaltas(antigas);
    expect(novas).toEqual({ [A]: ['manteiga|g', 'claras|g'], [ORIGEM_GERAL]: ['ovos|un'] });
    expect(migrarFaltas(novas)).toEqual(novas);
  });

  it('a marca geral vale para todos os produtos; a do produto, só para ele', () => {
    const lista = adicionarNaLista([], { nome: 'Manteiga', unidade: 'g', quantidade: 100 }, A);
    const faltas = porFalta({}, A, 'manteiga|g');
    expect(estadoNoProduto('manteiga|g', 'a', faltas, lista)).toEqual({ estado: 'Na lista de compras', origem: A, marcada: true });
    expect(estadoNoProduto('manteiga|g', 'b', faltas, lista)).toEqual({ estado: 'Disponível', origem: null, marcada: false });

    const gerais = { [ORIGEM_GERAL]: ['manteiga|g'] };
    const listaGeral = adicionarNaLista([], { nome: 'Manteiga', unidade: 'g', quantidade: 150 }, ORIGEM_GERAL);
    expect(estadoNoProduto('manteiga|g', 'a', gerais, listaGeral)).toEqual({ estado: 'Na lista de compras', origem: ORIGEM_GERAL, marcada: true });
    expect(estadoNoProduto('manteiga|g', 'b', gerais, [])).toEqual({ estado: 'Falta', origem: ORIGEM_GERAL, marcada: true });
  });

  it('remover o item da lista desmarca em todas as origens, do produto e gerais', () => {
    const faltas = porFalta(porFalta(porFalta({}, A, 'manteiga|g'), B, 'manteiga|g'), ORIGEM_GERAL, 'manteiga|g');
    expect(tirarFaltasDoItem(faltas, 'manteiga')).toEqual({});
  });
});

describe('origem de um pedido (Ordem de produção por pedido, 14/10/2026)', () => {
  it('"pedido:<id>" é da Produção, não vira a geral nas migrações e soma com a de outro pedido num item só', async () => {
    const { origemDoPedido, pedidoDaOrigem, tipoDaOrigem, origemDaProducao } = await import('@/encomendas/dominio/compras');
    const a = origemDoPedido('p1');
    const b = origemDoPedido('p2');
    expect([tipoDaOrigem(a), pedidoDaOrigem(a), origemDaProducao(a)]).toEqual(['pedido', 'p1', true]);
    const lista = adicionarNaLista(adicionarNaLista([], { nome: 'Açúcar', unidade: 'g', quantidade: 100 }, a), { nome: 'açúcar', unidade: 'g', quantidade: 50 }, b);
    expect(lista).toHaveLength(1);
    expect(migrarLista(lista)[0].partes.map((p) => [p.origem, p.quantidade])).toEqual([
      [a, 100],
      [b, 50],
    ]);
    expect(migrarFaltas({ [a]: ['acucar|g'] })).toEqual({ [a]: ['acucar|g'] });
    expect(estadoDoIngrediente('acucar|g', a, { [a]: ['acucar|g'] }, lista)).toBe('Na lista de compras');
  });
});

describe('Comprados: desfazer exato e apagar dos concluídos (rodada de 14/10)', () => {
  const chave = chaveDoIngrediente('Açúcar refinado', 'g');

  it('desfazer devolve cada parte exatamente como estava antes de marcar: a compra parcial anterior continua, a já comprada antes continua comprada', () => {
    // A: 560 g já comprados antes; depois A pede 840 (280 pendentes); B pede 100
    let lista = marcarComoComprado(adicionarNaLista([], acucar, A), 'acucar refinado');
    lista = adicionarNaLista(lista, { ...acucar, quantidade: 840 }, A);
    lista = adicionarNaLista(lista, { ...acucar, quantidade: 100 }, B);
    const antes = lista;
    const comprado = marcarComoComprado(lista, 'acucar refinado');
    expect(itemPendente(comprado[0])).toBe(false);
    const desfeito = desfazerCompra(comprado, 'acucar refinado');
    expect(desfeito[0].partes).toEqual(antes[0].partes);
    expect(desfeito[0].antesDaCompra).toBeUndefined();
    expect(quantidadesDoItem(desfeito[0])).toEqual([{ unidade: 'g', quantidade: 380 }]);
    expect(estadoDoIngrediente(chave, A, { [A]: [chave] }, desfeito)).toBe('Na lista de compras');
  });

  it('desfazer duas vezes não muda mais nada; desfazer sem compra não muda nada', () => {
    const lista = adicionarNaLista([], acucar, A);
    expect(desfazerCompra(lista, 'acucar refinado')).toEqual(lista);
    const uma = desfazerCompra(marcarComoComprado(lista, 'acucar refinado'), 'acucar refinado');
    expect(desfazerCompra(uma, 'acucar refinado')).toEqual(lista);
  });

  it('apagar dos concluídos tira só o que foi comprado; o pendente de outra origem fica; o item sem nada sai', () => {
    let lista = marcarComoComprado(adicionarNaLista([], acucar, A), 'acucar refinado');
    lista = adicionarNaLista(lista, { ...acucar, quantidade: 100 }, B);
    const depois = apagarComprado(lista, 'acucar refinado');
    expect(depois[0].partes).toEqual([{ origem: B, unidade: 'g', quantidade: 100 }]);
    expect(itemComprado(depois[0])).toBe(false);
    expect(itemPendente(depois[0])).toBe(true);
    expect(apagarComprado(marcarComoComprado(adicionarNaLista([], acucar, A), 'acucar refinado'), 'acucar refinado')).toEqual([]);
  });

  it('apagar uma parte comprada só em parte deixa pendente só o que faltava comprar', () => {
    let lista = marcarComoComprado(adicionarNaLista([], acucar, A), 'acucar refinado');
    lista = adicionarNaLista(lista, { ...acucar, quantidade: 840 }, A);
    expect(apagarComprado(lista, 'acucar refinado')[0].partes).toEqual([{ origem: A, unidade: 'g', quantidade: 280 }]);
  });

  it('limpar os comprados apaga os concluídos de todos os itens; os só pendentes ficam iguais', () => {
    const ovos = { nome: 'Ovos', unidade: 'und', quantidade: 12 };
    let lista = adicionarNaLista(adicionarNaLista([], acucar, A), ovos, A);
    lista = marcarComoComprado(lista, 'acucar refinado');
    expect(limparComprados(lista)).toEqual([adicionarNaLista([], ovos, A)[0]]);
  });
});

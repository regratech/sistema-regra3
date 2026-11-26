import { describe, expect, it } from 'vitest';
import { CATALOGO_MINI } from '@/cardapios/testes/catalogo-mini';
import { indexarCatalogo } from '../catalogo';
import type { ItemCardapio, ItemProprio, SecaoCardapio, TipoCardapio } from '../modelo';
import { textoAviso } from './avisos';
import { calcularSecao } from './secao';

const indice = indexarCatalogo(CATALOGO_MINI);
const tipo2 = indice.tipos.get('almoco-jantar-tipo-2')!;

function secao(origem: SecaoCardapio['origem'], produtosIds: string[]): SecaoCardapio {
  return {
    id: 's1',
    origem,
    titulo: 'Parte',
    adicional: false,
    itens: produtosIds.map((produtoId, n) => ({ id: `i${n}`, produtoId, ajustes: {} })),
  };
}
const doBloco = (blocoId: string, produtosIds: string[]) => secao({ tipo: 'bloco', blocoId }, produtosIds);
const doGrupo = (grupoId: string, produtosIds: string[]) => secao({ tipo: 'grupo', grupoId }, produtosIds);

describe('calcularSecao — totais', () => {
  it('soma custo, medida e peso da parte (sobremesas do exemplo)', () => {
    const r = calcularSecao(doBloco('aj-sobremesas-volante', ['aj-268', 'aj-269']), indice, null, 100);
    expect(r.itens).toHaveLength(2);
    expect(r.custo).toBeCloseTo(474.92, 10);
    expect(r.custoPorPessoa).toBeCloseTo(4.7492, 10);
    expect(r).toMatchObject({ totalMedida: 11000, medidaPorPessoa: 110, gramas: 11000 });
  });

  it('não soma no peso os blocos fora da fórmula de peso nem bebidas', () => {
    expect(calcularSecao(doBloco('aj-mesa-de-cafe', ['aj-307']), indice, null, 100).gramas).toBe(0);
    const bebidas = calcularSecao(doBloco('aj-bebidas-s-alcool', ['aj-11', 'aj-17']), indice, null, 100);
    expect(bebidas).toMatchObject({ custo: 202.5, gramas: 0, totalMedida: 30000, avisos: [] });
  });
});

describe('calcularSecao — escolhas e precedência', () => {
  it('no grupo com número do Tipo vale a quantidade do Tipo (2 entradas de um bloco "escolher 1")', () => {
    const r = calcularSecao(doGrupo('entrada', ['aj-141', 'aj-144']), indice, tipo2, 100);
    expect(r.escolhas).toEqual([{ nome: '', esperado: 2, escolhidos: 2 }]);
    expect(r.avisos).toEqual([]);
  });

  it('avisa quando falta ou sobra item no grupo', () => {
    const falta = calcularSecao(doGrupo('entrada', ['aj-141']), indice, tipo2, 100);
    expect(falta.avisos.map(textoAviso)).toEqual(['Falta escolher 1']);
    const sobra = calcularSecao(doGrupo('entrada', ['aj-141', 'aj-144', 'aj-141']), indice, tipo2, 100);
    expect(sobra.avisos.map(textoAviso)).toEqual(['1 a mais que o previsto (previsto: 2)']);
  });

  it('no grupo sem número vale o "escolher N" dos blocos de origem, e os faltantes viram aviso', () => {
    const r = calcularSecao(doGrupo('toppings', ['aj-160', 'aj-188']), indice, tipo2, 100);
    expect(r.escolhas).toEqual([{ nome: 'Molho de salada', esperado: 1, escolhidos: 1 }]);
    expect(r.avisos.map(textoAviso)).toEqual(['Parmesão: não está cadastrado na base']);
    const semMolho = calcularSecao(doGrupo('toppings', ['aj-188']), indice, tipo2, 100);
    expect(semMolho.avisos.map(textoAviso)).toEqual(['Falta escolher 1 em Molho de salada', 'Parmesão: não está cadastrado na base']);
  });

  it('em complementos valem o bloco e os subgrupos', () => {
    const canapes = calcularSecao(doBloco('aj-canapes', ['aj-77']), indice, null, 100);
    expect(canapes.escolhas).toEqual([
      { nome: 'Frios', esperado: 4, escolhidos: 1 },
      { nome: 'Quentes fritos', esperado: 2, escolhidos: 0 },
    ]);
    expect(canapes.avisos.map(textoAviso)).toEqual(['Falta escolher 3 em Frios', 'Falta escolher 2 em Quentes fritos']);
    const finger = calcularSecao(doBloco('aj-finger-food', []), indice, null, 100);
    expect(finger.avisos.map(textoAviso)).toEqual(['Falta escolher 1']);
    const bebidas = calcularSecao(doBloco('aj-bebidas-s-alcool', ['aj-17', 'aj-18']), indice, null, 100);
    expect(bebidas.avisos.map(textoAviso)).toEqual(['1 a mais que o previsto em Sucos (previsto: 1)']);
  });
});

describe('calcularSecao — alvo de gramas e problemas de referência', () => {
  it('avisa quando a medida por pessoa foge do alvo do bloco', () => {
    const r = calcularSecao(doBloco('aj-sobremesas-volante', ['aj-268', 'aj-269']), indice, null, 100);
    expect(r.avisos).toEqual([{ tipo: 'alvoGramas', nome: 'Sobremesas volante', alvo: 100, atual: 110 }]);
    expect(textoAviso(r.avisos[0])).toBe('Sobremesas volante: 110 g por pessoa (previsto: 100 g)');
    expect(calcularSecao(doBloco('aj-sobremesas-volante', ['aj-268', 'aj-269']), indice, null, 0).avisos).toEqual([]);
  });

  it('aponta produto e origem que não existem na base', () => {
    const r = calcularSecao(doGrupo('proteina', ['aj-999']), indice, tipo2, 100);
    expect(r.avisos).toEqual([
      { tipo: 'produtoInexistente', itemId: 'i0', produtoId: 'aj-999' },
      { tipo: 'origemInexistente', secaoId: 's1' },
    ]);
    expect(calcularSecao(doGrupo('entrada', []), indice, null, 100).avisos).toEqual([{ tipo: 'origemInexistente', secaoId: 's1' }]);
  });

  it('junta vários faltantes numa frase', () => {
    expect(textoAviso({ tipo: 'faltantes', itens: ['leite', 'chá'] })).toBe('Leite e chá: não estão cadastrados na base');
  });
});

describe('calcularSecao — itens do Guia', () => {
  const doGuia = (id: string, ideiaId: string, ajustes: ItemCardapio['ajustes'] = {}, produtoId: string | null = null): ItemCardapio => ({
    id,
    produtoId,
    ideiaId,
    ajustes,
  });

  it('numa parte de bloco, a ficha conta no alvo, no custo e no peso do bloco', () => {
    const secao = doBloco('aj-sobremesas-volante', ['aj-268']);
    secao.itens.push(doGuia('g1', 'gm-073-torta-de-limao', { pesoUnitario: 30, precoUnitario: 20 }));
    const r = calcularSecao(secao, indice, null, 100);
    expect(r.itens[1]).toMatchObject({ fichaDigitada: true, blocoId: 'aj-sobremesas-volante', nome: 'Torta de limão', custo: 60 });
    expect(r).toMatchObject({ totalMedida: 10000, medidaPorPessoa: 100, gramas: 10000, avisos: [] });
    expect(r.custo).toBeCloseTo(474.96, 8);
  });

  it('num grupo, a ficha usa o bloco da fonte que trouxe a ideia e conta na quantidade do Tipo', () => {
    const secao = doGrupo('entrada', ['aj-141']);
    secao.itens.push(doGuia('g2', 'gm-045-salada-caesar'));
    const r = calcularSecao(secao, indice, tipo2, 100);
    expect(r.itens[1]).toMatchObject({ fichaDigitada: true, blocoId: 'aj-saladas-verdes' });
    expect(r.escolhas).toEqual([{ nome: '', esperado: 2, escolhidos: 2 }]);
    expect(r.avisos).toEqual([]);
    expect(r.itens[1].avisos.map(textoAviso)).toEqual(['Salada caesar: informe o peso da porção e o preço']);
  });

  it('ideia vinda da ligação do grupo não conta no "escolher N" dos blocos, mas pesa na parte', () => {
    const secao = doGrupo('toppings', ['aj-160']);
    secao.itens.push(doGuia('g3', 'gm-054-farofa-de-banana', { pesoUnitario: 20, precoUnitario: 18 }));
    const r = calcularSecao(secao, indice, tipo2, 100);
    expect(r.itens[1]).toMatchObject({ blocoId: '', total: 2000, custo: 36 });
    expect(r.escolhas).toEqual([{ nome: 'Molho de salada', esperado: 1, escolhidos: 1 }]);
    expect(r.gramas).toBe(3500);
    expect(r.avisos.map(textoAviso)).toEqual(['Parmesão: não está cadastrado na base']);
  });

  it('a ficha não pesa numa parte fora do peso total', () => {
    const secao = doBloco('aj-mesa-de-cafe', []);
    secao.itens.push(doGuia('g4', 'gm-005-cha-de-camomila', { medida: 'G', pesoUnitario: 10, precoUnitario: 80 }));
    const r = calcularSecao(secao, indice, null, 100);
    expect(r.itens[0]).toMatchObject({ gramas: 1000, custo: 80 });
    expect(r.gramas).toBe(0);
  });

  it('com produto de referência, o item conta na parte (o produto só dá o custo) e usa o nome do Guia', () => {
    const secao = doBloco('aj-canapes', []);
    secao.itens.push(doGuia('g5', 'gm-023-mini-quiche-de-palmito', {}, 'aj-77'));
    const r = calcularSecao(secao, indice, null, 100);
    expect(r.itens[0]).toMatchObject({
      produtoId: 'aj-77',
      ideiaId: 'gm-023-mini-quiche-de-palmito',
      nome: 'Mini quiche de palmito',
      blocoId: 'aj-canapes',
      subgrupoId: null,
    });
    expect(r.itens[0].custo).toBeCloseTo(1.3 * 54.02, 10);
    expect(r.escolhas).toEqual([
      { nome: 'Frios', esperado: 4, escolhidos: 0 },
      { nome: 'Quentes fritos', esperado: 2, escolhidos: 0 },
    ]);
  });

  it('com produto de referência de outro bloco, o item conta no alvo de gramas e no peso da parte', () => {
    const secao = doBloco('aj-sobremesas-volante', ['aj-268']);
    secao.itens.push(doGuia('g8', 'gm-073-torta-de-limao', {}, 'aj-307'));
    const r = calcularSecao(secao, indice, null, 100);
    expect(r.itens[1]).toMatchObject({ produtoId: 'aj-307', blocoId: 'aj-sobremesas-volante', nome: 'Torta de limão', total: 480 });
    expect(r.gramas).toBe(7480);
    expect(r.avisos).toEqual([{ tipo: 'alvoGramas', nome: 'Sobremesas volante', alvo: 100, atual: expect.closeTo(74.8, 10) }]);
  });

  it('ideia vinda da ligação do grupo, com produto de referência, pesa na parte como a ficha', () => {
    const secao = doGrupo('toppings', []);
    secao.itens.push(doGuia('g16', 'gm-054-farofa-de-banana', {}, 'aj-307'));
    const r = calcularSecao(secao, indice, tipo2, 100);
    expect(r.itens[0]).toMatchObject({ produtoId: 'aj-307', blocoId: '', total: 480 });
    expect(r.gramas).toBe(480);
  });

  it('a ligação do Guia indica o subgrupo (suco natural conta em Sucos)', () => {
    const secao = doBloco('aj-bebidas-s-alcool', []);
    secao.itens.push(doGuia('g9', 'gm-007-suco-de-abacaxi'), doGuia('g10', 'gm-010-cha-mate-com-limao'));
    const r = calcularSecao(secao, indice, null, 100);
    expect(r.itens.map((i) => [i.id, i.subgrupoId])).toEqual([
      ['g9', 'aj-bebidas-s-alcool--sucos'],
      ['g10', null],
    ]);
    expect(r.escolhas).toEqual([{ nome: 'Sucos', esperado: 1, escolhidos: 1 }]);
    expect(r.avisos).toEqual([]);
  });

  it('sem ligação que indique, vale o subgrupo escolhido pela equipe, se for do bloco da parte', () => {
    const secao = doBloco('aj-canapes', []);
    secao.itens.push(
      { ...doGuia('g11', 'gm-023-mini-quiche-de-palmito'), subgrupoId: 'aj-canapes--quentes-fritos' },
      { ...doGuia('g12', 'gm-013-stick-caprese-mucarela-de-bufala-tomate-cereja-e-folhas-de-m'), subgrupoId: 'aj-bebidas-s-alcool--sucos' },
    );
    const r = calcularSecao(secao, indice, null, 100);
    expect(r.itens.map((i) => i.subgrupoId)).toEqual(['aj-canapes--quentes-fritos', null]);
    expect(r.escolhas).toEqual([
      { nome: 'Frios', esperado: 4, escolhidos: 0 },
      { nome: 'Quentes fritos', esperado: 2, escolhidos: 1 },
    ]);
  });

  it('item do Guia cujo produto de referência saiu da base: aviso, e o item fica fora do cálculo', () => {
    const secao = doBloco('aj-canapes', []);
    secao.itens.push(doGuia('g14', 'gm-023-mini-quiche-de-palmito', {}, 'aj-999'));
    const r = calcularSecao(secao, indice, null, 100);
    expect(r.itens).toEqual([]);
    expect(r.avisos[0]).toEqual({ tipo: 'produtoInexistente', itemId: 'g14', produtoId: 'aj-999' });
  });

  it('num grupo só de produtos, o item do Guia pesa conforme os blocos desses produtos', () => {
    const tipoCom = (produtoId: string): TipoCardapio => ({
      ...tipo2,
      grupos: [{ id: 'extra', rotulo: 'extra', quantidade: null, fontes: [{ tipo: 'produtos', produtosIds: [produtoId] }], faltantes: [] }],
    });
    const secao = doGrupo('extra', []);
    secao.itens.push(doGuia('g15', 'gm-005-cha-de-camomila', { medida: 'G', pesoUnitario: 10, precoUnitario: 80 }));
    expect(calcularSecao(secao, indice, tipoCom('aj-307'), 100)).toMatchObject({ gramas: 0, custo: 80 });
    expect(calcularSecao(secao, indice, tipoCom('aj-268'), 100)).toMatchObject({ gramas: 1000, custo: 80 });
  });

  it('aponta ideias que não existem e mantém o item que tem produto', () => {
    const secao = doBloco('aj-canapes', []);
    secao.itens.push(doGuia('g6', 'gm-999-sumiu'), doGuia('g7', 'gm-999-tambem', {}, 'aj-77'));
    const r = calcularSecao(secao, indice, null, 100);
    expect(r.itens.map((i) => [i.id, i.nome])).toEqual([['g7', 'Cestinha filo com creme de brie e geleia de damasco']]);
    expect(r.avisos.slice(0, 2)).toEqual([
      { tipo: 'ideiaInexistente', itemId: 'g6', ideiaId: 'gm-999-sumiu' },
      { tipo: 'ideiaInexistente', itemId: 'g7', ideiaId: 'gm-999-tambem' },
    ]);
  });
});

describe('calcularSecao — itens da equipe', () => {
  const NHOQUE: ItemProprio = { id: 'item-1', nome: 'Nhoque de batata (ao sugo)', blocoId: 'aj-massas' };
  const ESPETINHO: ItemProprio = { id: 'item-2', nome: 'Espetinho de queijo coalho', blocoId: 'aj-canapes' };
  const daEquipe = (id: string, itemProprio: ItemProprio, extra: Partial<ItemCardapio> = {}): ItemCardapio => ({
    id,
    produtoId: null,
    itemProprio,
    ajustes: {},
    ...extra,
  });

  it('entra como item do Guia sem produto: ficha digitada, aviso até ter peso e preço, e conta na regra da parte', () => {
    const secao = doGrupo('massa', []);
    secao.itens.push(daEquipe('e1', NHOQUE));
    const r = calcularSecao(secao, indice, tipo2, 100);
    expect(r.itens[0]).toMatchObject({ produtoId: null, fichaDigitada: true, blocoId: 'aj-massas', nome: 'Nhoque de batata', descricao: 'ao sugo', medida: 'G', custo: 0 });
    expect(r.itens[0].avisos.map(textoAviso)).toEqual(['Nhoque de batata: informe o peso da porção e o preço']);
    expect(r.escolhas).toEqual([{ nome: '', esperado: 1, escolhidos: 1 }]);

    secao.itens[0].ajustes = { pesoUnitario: 120, precoUnitario: 30 };
    // 100 convidados × 1 por pessoa × 120 g = 12 kg, a R$ 30,00 o kg
    const comFicha = calcularSecao(secao, indice, tipo2, 100);
    expect(comFicha.itens[0]).toMatchObject({ compra: 12, custo: 360, avisos: [] });
    expect(comFicha.gramas).toBe(12000);
  });

  it('com produto de referência, o nome continua o do item e o custo vem do produto', () => {
    const secao = doGrupo('massa', []);
    secao.itens.push(daEquipe('e2', NHOQUE, { produtoId: 'aj-206' }));
    const r = calcularSecao(secao, indice, tipo2, 100);
    expect(r.itens[0]).toMatchObject({ produtoId: 'aj-206', fichaDigitada: false, blocoId: 'aj-massas', nome: 'Nhoque de batata', precoUnitario: 28 });
  });

  it('conta no subgrupo escolhido pela equipe, se for da categoria do item', () => {
    const secao = doBloco('aj-canapes', ['aj-77']);
    secao.itens.push(
      daEquipe('e3', ESPETINHO, { subgrupoId: 'aj-canapes--quentes-fritos' }),
      daEquipe('e4', { ...ESPETINHO, id: 'item-3' }, { subgrupoId: 'aj-bebidas-s-alcool--sucos' }),
    );
    const r = calcularSecao(secao, indice, null, 100);
    expect(r.itens.map((i) => i.subgrupoId)).toEqual(['aj-canapes--frios', 'aj-canapes--quentes-fritos', null]);
    expect(r.escolhas).toEqual([
      { nome: 'Frios', esperado: 4, escolhidos: 1 },
      { nome: 'Quentes fritos', esperado: 2, escolhidos: 1 },
    ]);
  });
});

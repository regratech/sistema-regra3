import { describe, expect, it } from 'vitest';
import { cardapioSchema, itemCardapioSchema, percentuaisSchema, produtoSchema, type Cardapio, type Produto } from './modelo';

const produto: Produto = {
  id: 'aj-11',
  nome: 'Coca',
  blocoId: 'aj-bebidas-s-alcool',
  subgrupoId: null,
  medida: 'ML',
  porPaxBase: 1,
  porPaxAoSelecionar: 1,
  pesoUnitario: 150,
  fc: 1,
  embalagem: 2000,
  compraPor: 'medida',
  precoUnitario: 11,
  quantidade: { tipo: 'porConvidados' },
  selecionadoNoExemplo: true,
  origem: { arquivo: 'R3 - Almoço - Jantar.xlsx', aba: 'Almoço - Jantar', linha: 11 },
};

const cardapio: Cardapio = {
  id: 'c1',
  nome: 'Casamento',
  criadoEm: '2026-09-16T12:00:00.000Z',
  atualizadoEm: '2026-09-16T12:00:00.000Z',
  etapa: 1,
  fluxo: 2,
  status: 'rascunho',
  uso: 'base',
  baseId: null,
  baseNome: '',
  servicoId: null,
  tipoId: null,
  formatoProprio: null,
  servicos: [],
    adicionaisEscolhidos: [],
  convidados: 100,
  evento: {},
  secoes: [],
  equipe: [],
  outrosCustos: [],
  percentuais: { margemPct: 40, comissaoPct: 0, impostoPct: 0 },
  proposta: { templateId: null, paginasDesligadas: [], momentos: [], textos: {}, fotos: {}, cores: {}, adicionais: {}, selos: {} },
};

describe('produtoSchema', () => {
  it('aceita um produto válido e aceita preço ausente', () => {
    expect(produtoSchema.parse(produto)).toEqual(produto);
    expect(produtoSchema.safeParse({ ...produto, precoUnitario: null }).success).toBe(true);
  });

  it('recusa medida desconhecida e peso zero', () => {
    expect(produtoSchema.safeParse({ ...produto, medida: 'KG' }).success).toBe(false);
    expect(produtoSchema.safeParse({ ...produto, pesoUnitario: 0 }).success).toBe(false);
  });
});

describe('ajustes do item', () => {
  it('aceita só os campos previstos', () => {
    expect(itemCardapioSchema.safeParse({ id: 'i1', produtoId: 'aj-11', ajustes: { quantidade: 10 } }).success).toBe(true);
    expect(itemCardapioSchema.safeParse({ id: 'i1', produtoId: 'aj-11', ajustes: { custo: 10 } }).success).toBe(false);
    expect(itemCardapioSchema.safeParse({ id: 'i1', produtoId: 'aj-11', ajustes: { fc: 0 } }).success).toBe(false);
  });
});

describe('item do Guia', () => {
  it('aceita ideia com produto de referência ou com ficha digitada', () => {
    expect(itemCardapioSchema.safeParse({ id: 'i1', produtoId: 'aj-98', ideiaId: 'gm-023-mini-quiche-de-palmito', ajustes: {} }).success).toBe(true);
    expect(
      itemCardapioSchema.safeParse({ id: 'i1', produtoId: null, ideiaId: 'gm-023-mini-quiche-de-palmito', ajustes: { medida: 'UND', pesoUnitario: 40 } })
        .success,
    ).toBe(true);
  });

  it('guarda o subgrupo escolhido pela equipe para o item do Guia', () => {
    const item = { id: 'i1', produtoId: null, ideiaId: 'gm-020-camarao-na-cana-de-acucar', subgrupoId: 'aj-canapes--quentes-assados', ajustes: {} };
    expect(itemCardapioSchema.parse(item)).toEqual(item);
    expect(itemCardapioSchema.safeParse({ ...item, subgrupoId: '' }).success).toBe(false);
  });

  it('exige a ideia (ou o item da equipe) quando não há produto e recusa medida desconhecida', () => {
    const semIdeia = itemCardapioSchema.safeParse({ id: 'i1', produtoId: null, ajustes: {} });
    expect(semIdeia.success).toBe(false);
    expect(semIdeia.error?.issues[0]).toMatchObject({ path: ['ideiaId'], message: 'Item sem produto precisa de uma ideia do Guia ou de um item da equipe' });
    expect(itemCardapioSchema.safeParse({ id: 'i1', produtoId: null, ideiaId: 'gm-005-cha-de-camomila', ajustes: { medida: 'KG' } }).success).toBe(false);
  });
});

describe('item da equipe', () => {
  it('guarda a cópia do item do Banco de itens (nome e categoria), com a ficha digitada ou um produto de referência', () => {
    const item = { id: 'i1', produtoId: null, itemProprio: { id: 'item-1', nome: 'Nhoque de batata', blocoId: 'aj-massas' }, ajustes: { pesoUnitario: 120 } };
    expect(itemCardapioSchema.parse(item)).toEqual(item);
    expect(itemCardapioSchema.safeParse({ ...item, produtoId: 'aj-206' }).success).toBe(true);
    expect(itemCardapioSchema.safeParse({ ...item, itemProprio: { ...item.itemProprio, nome: '' } }).success).toBe(false);
    expect(itemCardapioSchema.safeParse({ ...item, itemProprio: { id: 'item-1', nome: 'Nhoque de batata' } }).success).toBe(false);
  });
});

describe('percentuaisSchema', () => {
  it('permite margem negativa e bloqueia 100%', () => {
    expect(percentuaisSchema.safeParse({ margemPct: -5, comissaoPct: 0, impostoPct: 0 }).success).toBe(true);
    expect(percentuaisSchema.safeParse({ margemPct: 100, comissaoPct: 0, impostoPct: 0 }).success).toBe(false);
    expect(percentuaisSchema.safeParse({ margemPct: 40, comissaoPct: 100, impostoPct: 0 }).success).toBe(false);
    expect(percentuaisSchema.safeParse({ margemPct: 40, comissaoPct: 0, impostoPct: -1 }).success).toBe(false);
  });
});

describe('cardapioSchema', () => {
  it('aceita um cardápio novo', () => {
    expect(cardapioSchema.parse(cardapio)).toEqual(cardapio);
  });

  it('exige convidados inteiros a partir de 1', () => {
    expect(cardapioSchema.safeParse({ ...cardapio, convidados: null }).success).toBe(true);
    expect(cardapioSchema.safeParse({ ...cardapio, convidados: 0 }).success).toBe(false);
    expect(cardapioSchema.safeParse({ ...cardapio, convidados: 10.5 }).success).toBe(false);
  });

  it('o cardápio gravado antes do fluxo de 30/09/2026 (sem "fluxo" nem "servicos") abre como fluxo 1, sem serviços', () => {
    const { fluxo: _fluxo, servicos: _servicos, ...gravadoAntes } = cardapio;
    const lido = cardapioSchema.parse({ ...gravadoAntes, etapa: 3 });
    expect(lido.fluxo).toBe(1);
    expect(lido.servicos).toEqual([]);
    expect(lido).toEqual({ ...cardapio, etapa: 3, fluxo: 1 });
  });

  it('guarda os serviços do modelo usados no cardápio, cada um com o formato dele', () => {
    const grupo = { id: 'jantar--p1', rotulo: '2 saladas', quantidade: 2, fontes: [{ tipo: 'bloco', blocoId: 'aj-saladas-verdes' }], faltantes: [] };
    const servicos = [
      { id: 'jantar', nome: 'Jantar', familia: 'almoco-jantar', formatoId: 'formato-1', formatoNome: 'Jantar Premium', grupos: [grupo] },
      { id: 'bebidas', nome: 'Bebidas', familia: null, formatoId: null, formatoNome: '', grupos: [] },
    ];
    expect(cardapioSchema.parse({ ...cardapio, servicos }).servicos).toEqual(servicos);
    // o serviço tem nome; o fluxo é 1, 2 ou 3
    expect(cardapioSchema.safeParse({ ...cardapio, servicos: [{ ...servicos[1], nome: '' }] }).success).toBe(false);
    expect(cardapioSchema.safeParse({ ...cardapio, fluxo: 3 }).success).toBe(true);
    expect(cardapioSchema.safeParse({ ...cardapio, fluxo: 4 }).success).toBe(false);
  });

  it('o serviço gravado antes da família de formato (01/10/2026), sem o campo, abre sem família', () => {
    const semFamilia = { id: 'jantar', nome: 'Jantar', formatoId: null, formatoNome: '', grupos: [] };
    expect(cardapioSchema.parse({ ...cardapio, servicos: [semFamilia] }).servicos).toEqual([{ ...semFamilia, familia: null }]);
  });

  it('recusa etapa fora de 1 a 7 e selo desconhecido', () => {
    expect(cardapioSchema.safeParse({ ...cardapio, etapa: 7 }).success).toBe(true);
    expect(cardapioSchema.safeParse({ ...cardapio, etapa: 8 }).success).toBe(false);
    expect(cardapioSchema.safeParse({ ...cardapio, etapa: 0 }).success).toBe(false);
    const comSelo = { ...cardapio, proposta: { ...cardapio.proposta, selos: { i1: ['vegano'] } } };
    expect(cardapioSchema.safeParse(comSelo).success).toBe(false);
  });
});

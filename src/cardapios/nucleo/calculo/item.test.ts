import { describe, expect, it } from 'vitest';
import { ideiaMini, produtoMini } from '@/cardapios/testes/catalogo-mini';
import type { AjustesItem } from '../modelo';
import { textoAviso } from './avisos';
import { calcularFichaDigitada, calcularItem, precoUnitarioParaTotal, produtoDaFicha, unidadeCompra } from './item';

const calcular = (produtoId: string, convidados = 100, ajustes: AjustesItem = {}) =>
  calcularItem({ id: `i-${produtoId}`, produtoId, ajustes }, produtoMini(produtoId), convidados);

const STICK = 'gm-013-stick-caprese-mucarela-de-bufala-tomate-cereja-e-folhas-de-m';
const QUICHE = 'gm-023-mini-quiche-de-palmito';
const SUCO = 'gm-007-suco-de-abacaxi';
const ficha = (ideiaId: string, ajustes: AjustesItem = {}, blocoId = 'aj-canapes') =>
  calcularFichaDigitada({ id: 'g1', produtoId: null, ideiaId, ajustes }, ideiaMini(ideiaId), blocoId, 100);

describe('ficha do item da equipe (Banco de itens)', () => {
  const ideia = { id: 'item-1', nome: 'Nhoque de batata', secao: '', categoria: 'Massas', lista: '', medida: 'G' as const, origem: { arquivo: 'itens.json', nota: 'item da equipe' } };
  const doBanco = { id: 'item-1', nome: 'Nhoque de batata', blocoId: 'aj-massas' };

  it('com peso e preço no cadastro, o custo sai sem aviso; o que a equipe digita no cardápio vale mais', () => {
    const item = { id: 'i1', produtoId: null, itemProprio: { ...doBanco, pesoUnitario: 180, precoUnitario: 40 }, ajustes: {} };
    const calculado = calcularFichaDigitada(item, ideia, 'aj-massas', 100);
    // 100 porções × 180 g = 18 kg × R$ 40,00
    expect(calculado).toMatchObject({ fichaDigitada: true, pesoUnitario: 180, precoUnitario: 40, semPreco: false, custo: 720, ajustados: [], avisos: [] });

    const ajustado = calcularFichaDigitada({ ...item, ajustes: { precoUnitario: 50, pesoUnitario: 200 } }, ideia, 'aj-massas', 100);
    expect(ajustado).toMatchObject({ pesoUnitario: 200, precoUnitario: 50, custo: 1000, avisos: [] });
    expect(ajustado.ajustados).toEqual(expect.arrayContaining(['precoUnitario', 'pesoUnitario']));
  });

  it('sem a ficha no cadastro (ou só com uma parte dela), avisa o que falta', () => {
    const semFicha = calcularFichaDigitada({ id: 'i1', produtoId: null, itemProprio: doBanco, ajustes: {} }, ideia, 'aj-massas', 100);
    expect(semFicha.avisos).toEqual([{ tipo: 'fichaIncompleta', itemId: 'i1', nome: 'Nhoque de batata', faltando: ['peso', 'preco'] }]);
    const soPreco = calcularFichaDigitada({ id: 'i1', produtoId: null, itemProprio: { ...doBanco, precoUnitario: 40 }, ajustes: {} }, ideia, 'aj-massas', 100);
    expect(soPreco.avisos).toEqual([{ tipo: 'fichaIncompleta', itemId: 'i1', nome: 'Nhoque de batata', faltando: ['peso'] }]);
  });
});

describe('calcularItem — itens do Guia', () => {
  it('com produto de referência: nome e descrição do Guia, custo do produto', () => {
    const item = calcularItem({ id: 'g1', produtoId: 'aj-141', ideiaId: STICK, ajustes: {} }, produtoMini('aj-141'), 100, ideiaMini(STICK));
    expect(item).toMatchObject({
      produtoId: 'aj-141',
      ideiaId: STICK,
      fichaDigitada: false,
      nome: 'Stick caprese',
      descricao: 'muçarela de búfala, tomate cereja e folhas de manjericão',
      blocoId: 'aj-saladas-verdes',
      compra: 3,
      avisos: [],
    });
    expect(item.custo).toBeCloseTo(183.51, 10);
  });

  it('itens da planilha continuam sem ideia', () => {
    expect(calcular('aj-11')).toMatchObject({ produtoId: 'aj-11', ideiaId: null, fichaDigitada: false });
  });

  it('monta a ficha inicial: 1 por pessoa, sem fator de correção, compra por kg, litro ou unidade', () => {
    expect(produtoDaFicha(ideiaMini(QUICHE), 'G', 'aj-canapes')).toMatchObject({
      id: QUICHE,
      nome: 'Mini quiche de palmito',
      blocoId: 'aj-canapes',
      porPaxAoSelecionar: 1,
      pesoUnitario: 0,
      fc: 1,
      embalagem: 1000,
      compraPor: 'medida',
      precoUnitario: null,
      quantidade: { tipo: 'porConvidados' },
      origem: { arquivo: '09.Regra-3-Guia-mil-ideias.pdf', pagina: 23 },
    });
    expect(produtoDaFicha(ideiaMini(QUICHE), 'UND', '')).toMatchObject({ embalagem: 1, compraPor: 'unidade' });
  });

  it('ficha sem peso e preço: custo zero e aviso', () => {
    const item = ficha(QUICHE);
    expect(item).toMatchObject({
      produtoId: null,
      ideiaId: QUICHE,
      fichaDigitada: true,
      blocoId: 'aj-canapes',
      medida: 'G',
      porPax: 1,
      porcoes: 100,
      total: 0,
      compra: 0,
      unidade: 'kg',
      custo: 0,
      semPreco: true,
    });
    expect(item.avisos).toEqual([{ tipo: 'fichaIncompleta', itemId: 'g1', nome: 'Mini quiche de palmito', faltando: ['peso', 'preco'] }]);
  });

  it('ficha só com o preço pede o peso da porção', () => {
    const item = ficha(QUICHE, { precoUnitario: 20 });
    expect(item).toMatchObject({ semPreco: false, precoUnitario: 20, total: 0, compra: 0, custo: 0 });
    expect(item.avisos.map(textoAviso)).toEqual(['Mini quiche de palmito: informe o peso da porção']);
  });

  it('ficha com quantidade digitada e sem peso não divide por zero', () => {
    expect(ficha(QUICHE, { quantidade: 5 })).toMatchObject({ compra: 5, compraManual: true, porcoes: 0, total: 5000 });
    expect(ficha(QUICHE, { quantidade: 0 })).toMatchObject({ compra: 0, porcoes: 0, total: 0, custo: 0 });
  });

  it('ficha sem convidados fica zerada', () => {
    const item = calcularFichaDigitada(
      { id: 'g1', produtoId: null, ideiaId: QUICHE, ajustes: { pesoUnitario: 40, precoUnitario: 26.96 } },
      ideiaMini(QUICHE),
      'aj-canapes',
      0,
    );
    expect(item).toMatchObject({ porcoes: 0, total: 0, compra: 0, custo: 0, custoPorPessoa: 0, gramas: 0, avisos: [] });
  });

  it('ficha completa calcula como um produto da base', () => {
    const item = ficha(QUICHE, { pesoUnitario: 40, precoUnitario: 26.96 });
    expect(item).toMatchObject({ total: 4000, compra: 4, gramas: 4000, avisos: [] });
    expect(item.custo).toBeCloseTo(107.84, 10);
  });

  it('bebida compra por litro e, só com o peso, pede o preço', () => {
    const suco = ficha(SUCO, { pesoUnitario: 150 }, 'aj-bebidas-s-alcool');
    expect(suco).toMatchObject({ medida: 'ML', total: 15000, compra: 15, unidade: 'L', gramas: 0, custo: 0 });
    expect(suco.avisos.map(textoAviso)).toEqual(['Suco de abacaxi: informe o preço']);
  });

  it('a medida digitada muda o modo de compra', () => {
    const item = ficha(QUICHE, { medida: 'UND', pesoUnitario: 30, precoUnitario: 2 });
    expect(item).toMatchObject({ medida: 'UND', compraPor: 'unidade', embalagem: 1, compra: 100, unidade: 'un', total: 3000, custo: 200 });
  });
});

describe('calcularItem — valores da planilha (100 convidados)', () => {
  it('bebida em mL comprada por embalagem (Coca, linha 11)', () => {
    expect(calcular('aj-11')).toMatchObject({
      nome: 'Coca',
      porPax: 1,
      porcoes: 100,
      total: 15000,
      compra: 7.5,
      compraManual: false,
      unidade: 'emb. 2 L',
      precoUnitario: 11,
      custo: 82.5,
      custoPorPessoa: 0.825,
      gramas: 0,
      avisos: [],
    });
  });

  it('por pessoa fracionado e embalagem de 500 g (Café, linha 307)', () => {
    const cafe = calcular('aj-307');
    expect(cafe).toMatchObject({ porPax: 0.6, unidade: 'emb. 500 g', gramas: 480 });
    expect(cafe.porcoes).toBeCloseTo(60, 10);
    expect(cafe.compra).toBeCloseTo(0.96, 10);
    expect(cafe.custo).toBeCloseTo(28.8, 10);
  });

  it('fator de correção entra na compra e no custo (Penne, correção E2)', () => {
    expect(calcular('aj-206')).toMatchObject({ porPax: 1, total: 10000, compra: 5, unidade: 'kg', custo: 140, gramas: 10000 });
  });

  it('compra por unidade (Nozes, linha 280)', () => {
    expect(calcular('aj-280')).toMatchObject({ porcoes: 100, total: 2000, compra: 100, unidade: 'un', gramas: 2000 });
    expect(calcular('aj-280').custo).toBeCloseTo(114, 10);
  });

  it('UND com embalagem de 1 kg compra por peso (mini bolo, correção E4)', () => {
    const miniBolo = calcular('cb-68');
    expect(miniBolo).toMatchObject({ total: 2500, compra: 2.5, unidade: 'kg' });
    expect(miniBolo.custo).toBeCloseTo(94.35, 10);
  });
});

describe('calcularItem — modos de quantidade', () => {
  it('quantidade fixa não depende dos convidados (quiche)', () => {
    expect(calcular('cb-33', 10)).toMatchObject({ modoQuantidade: 'fixa', porcoes: 5, total: 7000, compra: 5, custo: 138.75 });
  });

  it('quantidade manual sem número: custo zero e aviso', () => {
    const bolo = calcular('cb-67');
    expect(bolo).toMatchObject({ modoQuantidade: 'manual', porcoes: 0, compra: 0, custo: 0 });
    expect(bolo.avisos).toEqual([{ tipo: 'quantidadePendente', itemId: 'i-cb-67', nome: 'Bolo de cenoura grande decorado' }]);
  });

  it('quantidade manual informada (bolo grande do exemplo: 100)', () => {
    const bolo = calcular('cb-67', 100, { quantidade: 100 });
    expect(bolo).toMatchObject({ compra: 100, compraManual: true, porcoes: 100, total: 100, gramas: 100, avisos: [] });
    expect(bolo.custo).toBeCloseTo(2549, 10);
  });

  it('quantidade digitada vira manual e arrasta porções e total', () => {
    const salada = calcular('aj-141', 100, { quantidade: 4 });
    expect(salada).toMatchObject({ compraAuto: 3, compra: 4, compraManual: true, total: 4000, ajustados: ['quantidade'] });
    expect(salada.porcoes).toBeCloseTo(4000 / 30, 10);
    expect(salada.custo).toBeCloseTo(244.68, 10);
  });

  it('sem convidados, tudo que depende deles fica zero', () => {
    expect(calcular('aj-11', 0)).toMatchObject({ porcoes: 0, compra: 0, custo: 0, custoPorPessoa: 0 });
  });
});

describe('calcularItem — preço, nome e ajustes', () => {
  it('produto sem preço custa zero e gera aviso até receber um preço', () => {
    const coxinha = calcular('aj-119');
    expect(coxinha).toMatchObject({ porPax: 1, compra: 8, precoUnitario: 0, semPreco: true, custo: 0 });
    expect(coxinha.avisos).toEqual([{ tipo: 'semPreco', itemId: 'i-aj-119', nome: 'Coxinha de camarão ao molho de cebolinha' }]);
    expect(calcular('aj-119', 100, { precoUnitario: 40 })).toMatchObject({ semPreco: false, custo: 320, avisos: [] });
  });

  it('separa nome e descrição e aceita os dois editados', () => {
    expect(calcular('aj-141')).toMatchObject({
      nome: 'Salada Caprese',
      descricao: 'Rúcula, tomate sweet grape, mussarela de búfala com manjericão e molho pesto',
    });
    expect(calcular('aj-141', 100, { nome: 'Caprese', descricao: '' })).toMatchObject({ nome: 'Caprese', descricao: '' });
  });

  it('usa os valores digitados de por pessoa, peso, FC, embalagem e unidade', () => {
    const item = calcular('aj-141', 100, { porPax: 2, pesoUnitario: 50, fc: 1.2, embalagem: 500, unidade: 'bandeja' });
    expect(item).toMatchObject({ porcoes: 200, total: 10000, unidade: 'bandeja' });
    expect(item.compra).toBeCloseTo(24, 10);
    expect(item.ajustados).toEqual(['porPax', 'pesoUnitario', 'fc', 'embalagem', 'unidade']);
  });
});

describe('unidadeCompra e precoUnitarioParaTotal', () => {
  it('escolhe a unidade de compra padrão', () => {
    expect(unidadeCompra({ compraPor: 'unidade', medida: 'UND', embalagem: 1 })).toBe('un');
    expect(unidadeCompra({ compraPor: 'medida', medida: 'ML', embalagem: 1000 })).toBe('L');
    expect(unidadeCompra({ compraPor: 'medida', medida: 'G', embalagem: 1000 })).toBe('kg');
    expect(unidadeCompra({ compraPor: 'medida', medida: 'ML', embalagem: 1500 })).toBe('emb. 1,5 L');
    expect(unidadeCompra({ compraPor: 'medida', medida: 'ML', embalagem: 330 })).toBe('emb. 0,33 L');
    expect(unidadeCompra({ compraPor: 'medida', medida: 'G', embalagem: 500 })).toBe('emb. 500 g');
  });

  it('total digitado vira preço unitário (R$ 244,68 com 4 kg → R$ 61,17)', () => {
    expect(precoUnitarioParaTotal(244.68, 4)).toBeCloseTo(61.17, 10);
    expect(precoUnitarioParaTotal(100, 0)).toBeNull();
  });
});

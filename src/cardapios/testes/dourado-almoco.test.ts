/**
 * Exemplo da planilha "R3 - Almoço - Jantar.xlsx" (100 convidados, 31 itens com "Por pax" > 0).
 * Valores de referência: seção 6.6 do design. Onde o sistema corrige a planilha, o valor do Excel fica no comentário.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { calcularCardapio, type ResultadoCardapio } from '@/cardapios/nucleo/calculo/cardapio';
import type { ResultadoItem } from '@/cardapios/nucleo/calculo/item';
import type { IndiceCatalogo } from '@/cardapios/nucleo/catalogo';
import { cardapioComProdutos, indiceReal } from './apoio';

let indice: IndiceCatalogo;
let resultado: ResultadoCardapio;
const item = (produtoId: string): ResultadoItem =>
  resultado.secoes.flatMap((s) => s.itens).find((i) => i.produtoId === produtoId)!;

beforeAll(async () => {
  indice = await indiceReal();
  const escolhidos = indice.catalogo.produtos.filter((p) => p.id.startsWith('aj-') && p.selecionadoNoExemplo).map((p) => p.id);
  expect(escolhidos).toHaveLength(31);
  resultado = calcularCardapio(cardapioComProdutos(indice, escolhidos), indice);
});

describe('exemplo Almoço/Jantar — blocos e itens', () => {
  it('reproduz o custo de cada bloco (coluna L, linhas de total)', () => {
    const esperado: Record<string, number> = {
      's-aj-welcome-drink': 32,
      's-aj-bebidas-s-alcool': 355.24,
      's-aj-canapes': 626.5335,
      's-aj-finger-food': 402.48,
      's-aj-saladas-verdes': 266.1,
      's-aj-molho-de-salada': 39.3,
      's-aj-risotos': 614.25,
      's-aj-guarnicao': 238.42,
      's-aj-massas': 191.9,
      's-aj-molhos': 256.7,
      's-aj-carnes': 371.16,
      's-aj-aves': 300.96,
      's-aj-sobremesas-volante': 474.92,
      's-aj-mesa-de-cafe': 43.8,
    };
    expect(resultado.secoes.map((s) => s.id)).toEqual(Object.keys(esperado));
    for (const secao of resultado.secoes) expect(secao.custo, secao.id).toBeCloseTo(esperado[secao.id], 6);
  });

  it('reproduz linhas da planilha', () => {
    expect(item('aj-11')).toMatchObject({ porcoes: 100, total: 15000, compra: 7.5, custo: 82.5 }); // Coca, linha 11
    expect(item('aj-307').compra).toBeCloseTo(0.96, 10); // Café, linha 307
    expect(item('aj-307').custo).toBeCloseTo(28.8, 10);
    expect(item('aj-309')).toMatchObject({ compra: 0.5, custo: 15 }); // Petit fours, linha 309
    expect(item('aj-82').custo).toBeCloseTo(54.8295, 10); // Macaron, linha 82
    expect(item('aj-82').custoPorPessoa).toBeCloseTo(0.548295, 10);
  });

  it('usa a compra com FC no custo das massas secas (correção E2; o Excel daria R$ 280)', () => {
    const penne = calcularCardapio(cardapioComProdutos(indice, ['aj-206']), indice);
    expect(penne.secoes[0].custo).toBeCloseTo(140, 10);
  });
});

describe('exemplo Almoço/Jantar — resumo', () => {
  it('reproduz equipe (R$ 1.770) e outros valores (R$ 1.850)', () => {
    expect(resultado.equipe.reduce((t, l) => t + l.total, 0)).toBe(1770);
    expect(resultado.outrosCustos.reduce((t, o) => t + o.total, 0)).toBe(1850);
  });

  it('reproduz o CMV e corrige subtotal e preço (correção E1)', () => {
    const { resumo } = resultado;
    expect(resumo.cmv).toBeCloseTo(4513.7635, 6);
    expect(resumo.subtotal).toBeCloseTo(7833.7635, 6); // Excel: 7.912,101135
    expect(resumo.preco).toBeCloseTo(13056.2725, 6); // Excel: 13.186,835225
    expect(resumo.porConvidado).toBeCloseTo(130.562725, 6); // Excel: 131,86835225
    expect(resumo.encargos).toBe(0);
  });

  it('reproduz o peso total e por pessoa', () => {
    expect(resultado.peso.total).toBeCloseTo(102250, 6);
    expect(resultado.peso.porPessoa).toBeCloseTo(1022.5, 6);
  });
});

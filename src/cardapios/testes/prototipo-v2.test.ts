/**
 * Cardápio do protótipo v2 aprovado: Almoço/Jantar Tipo 2 com bebidas e sobremesas, 100 convidados.
 * Confere a precedência do Tipo, os avisos, a margem pelo preço digitado, adicionais e encargos.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { textoAviso } from '@/cardapios/nucleo/calculo/avisos';
import { calcularCardapio } from '@/cardapios/nucleo/calculo/cardapio';
import { margemParaPreco } from '@/cardapios/nucleo/calculo/resumo';
import type { IndiceCatalogo } from '@/cardapios/nucleo/catalogo';
import { criarCardapio } from '@/cardapios/nucleo/criar-cardapio';
import type { Cardapio, SecaoCardapio } from '@/cardapios/nucleo/modelo';
import { indiceReal } from './apoio';

let indice: IndiceCatalogo;
let cardapio: Cardapio;

function parte(id: string, origem: SecaoCardapio['origem'], titulo: string, produtosIds: string[]): SecaoCardapio {
  return { id, origem, titulo, adicional: false, itens: produtosIds.map((produtoId) => ({ id: `i-${produtoId}`, produtoId, ajustes: {} })) };
}

beforeAll(async () => {
  indice = await indiceReal();
  const base = criarCardapio({ id: 'prototipo', nome: 'Protótipo v2', agora: '2026-09-16T12:00:00.000Z', convidados: 100 }, indice.catalogo.regras);
  cardapio = {
    ...base,
    servicoId: 'almoco-jantar',
    tipoId: 'almoco-jantar-tipo-2',
    secoes: [
      parte('entrada', { tipo: 'grupo', grupoId: 'entrada' }, 'Entradas', ['aj-141', 'aj-144']),
      parte('acompanhamento', { tipo: 'grupo', grupoId: 'acompanhamento' }, 'Acompanhamentos', ['aj-186', 'aj-165']),
      parte('massa', { tipo: 'grupo', grupoId: 'massa' }, 'Massa', ['aj-202']),
      parte('molho', { tipo: 'grupo', grupoId: 'molho-da-massa' }, 'Molho da massa', ['aj-220']),
      parte('proteina', { tipo: 'grupo', grupoId: 'proteina' }, 'Proteína', ['aj-238']),
      parte('toppings', { tipo: 'grupo', grupoId: 'toppings' }, 'Toppings', ['aj-160']),
      parte('bebidas', { tipo: 'bloco', blocoId: 'aj-bebidas-s-alcool' }, 'Bebidas', ['aj-11', 'aj-12', 'aj-13', 'aj-14', 'aj-15', 'aj-17']),
      parte('sobremesas', { tipo: 'bloco', blocoId: 'aj-sobremesas-volante' }, 'Sobremesas', ['aj-268', 'aj-269']),
    ],
  };
});

describe('protótipo v2 — Almoço/Jantar Tipo 2', () => {
  it('chega ao custo e ao preço do protótipo', () => {
    const { resumo, peso } = calcularCardapio(cardapio, indice);
    expect(resumo.subtotal).toBeCloseTo(6198.58, 6);
    expect(resumo.preco).toBeCloseTo(10330.9666666667, 6);
    expect(resumo.porConvidado).toBeCloseTo(103.309666666667, 6);
    expect(peso.porPessoa).toBeCloseTo(615, 6);
  });

  it('mostra só os avisos esperados', () => {
    const avisos = Object.fromEntries(calcularCardapio(cardapio, indice).secoes.map((s) => [s.id, s.avisos.map(textoAviso)]));
    expect(avisos).toEqual({
      entrada: [],
      acompanhamento: [],
      massa: [],
      molho: [],
      proteina: [],
      toppings: ['Parmesão: não está cadastrado na base'],
      bebidas: [],
      sobremesas: ['Sobremesas volante: 110 g por pessoa (previsto: 100 g)'],
    });
  });

  it('avisa quando falta item num grupo do Tipo', () => {
    const semProteina = { ...cardapio, secoes: cardapio.secoes.map((s) => (s.id === 'proteina' ? { ...s, itens: [] } : s)) };
    const proteina = calcularCardapio(semProteina, indice).secoes.find((s) => s.id === 'proteina')!;
    expect(proteina.avisos.map(textoAviso)).toEqual(['Falta escolher 1']);
  });

  it('acha a margem de um preço digitado (R$ 12.000 → 48,35%)', () => {
    const { resumo } = calcularCardapio(cardapio, indice);
    const margem = margemParaPreco(resumo.subtotal, 12000, resumo.comissaoPct)!;
    expect(margem).toBeCloseTo(48.3451666667, 6);
    const novo = calcularCardapio({ ...cardapio, percentuais: { ...cardapio.percentuais, margemPct: margem } }, indice);
    expect(novo.resumo.preco).toBeCloseTo(12000, 6);
  });

  it('com as sobremesas como adicional, o preço principal cai e o adicional tem preço por pessoa', () => {
    const comAdicional = {
      ...cardapio,
      secoes: cardapio.secoes.map((s) => (s.id === 'sobremesas' ? { ...s, adicional: true } : s)),
    };
    const r = calcularCardapio(comAdicional, indice);
    expect(r.resumo.subtotal).toBeCloseTo(6198.58 - 474.92, 6);
    expect(r.peso.porPessoa).toBeCloseTo(505, 6);
    expect(r.adicionais).toHaveLength(1);
    expect(r.adicionais[0].preco).toBeCloseTo(791.533333333333, 6);
    expect(r.adicionais[0].porConvidado).toBeCloseTo(7.91533333333333, 6);
  });

  it('com imposto de 15%, o preço exibido não muda e os encargos ficam à parte', () => {
    const comImposto = { ...cardapio, percentuais: { ...cardapio.percentuais, impostoPct: 15 } };
    const { resumo } = calcularCardapio(comImposto, indice);
    expect(resumo.preco).toBeCloseTo(10330.9666666667, 6);
    expect(resumo.encargos).toBeCloseTo(1549.645, 6);
    expect(resumo.precoComEncargos).toBeCloseTo(11880.6116666667, 6);
  });
});

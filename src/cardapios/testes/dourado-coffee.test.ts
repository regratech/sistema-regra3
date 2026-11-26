/**
 * Exemplo da planilha "Welcome coffee e coffee break - modelo Engrenagem.xlsx" (100 convidados, 57 itens).
 * O bolo grande (linha 67) recebe quantidade manual 100 para reproduzir o Excel (correção E6).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { calcularCardapio, type ResultadoCardapio } from '@/cardapios/nucleo/calculo/cardapio';
import type { ResultadoItem } from '@/cardapios/nucleo/calculo/item';
import type { IndiceCatalogo } from '@/cardapios/nucleo/catalogo';
import { cardapioComProdutos, indiceReal } from './apoio';

let indice: IndiceCatalogo;
let escolhidos: string[];
let resultado: ResultadoCardapio;
const item = (produtoId: string): ResultadoItem =>
  resultado.secoes.flatMap((s) => s.itens).find((i) => i.produtoId === produtoId)!;
const custoDosItens = (r: ResultadoCardapio) => r.secoes.reduce((total, s) => total + s.custo, 0);

beforeAll(async () => {
  indice = await indiceReal();
  escolhidos = indice.catalogo.produtos.filter((p) => p.id.startsWith('cb-')).map((p) => p.id);
  expect(escolhidos).toHaveLength(57);
  resultado = calcularCardapio(cardapioComProdutos(indice, escolhidos, { ajustes: { 'cb-67': { quantidade: 100 } } }), indice);
});

describe('exemplo Coffee break', () => {
  it('calcula o custo de alimentos com a compra do mini bolo corrigida (E4; Excel: 6.567,6023)', () => {
    expect(custoDosItens(resultado)).toBeCloseTo(6571.3763, 6);
    expect(item('cb-68').compra).toBeCloseTo(2.5, 10);
    expect(item('cb-68').custo).toBeCloseTo(94.35, 10);
  });

  it('corrige a quiche de alho poró (E3: por pessoa e total)', () => {
    expect(item('cb-34')).toMatchObject({ porcoes: 5, total: 7000, compra: 5 });
    expect(item('cb-34').custoPorPessoa).toBeCloseTo(1.5325, 10);
  });

  it('pede a quantidade do bolo grande quando não informada (E6)', () => {
    expect(item('cb-67')).toMatchObject({ compra: 100, compraManual: true, avisos: [] });
    expect(item('cb-67').custo).toBeCloseTo(2549, 10);
    const semQuantidade = calcularCardapio(cardapioComProdutos(indice, escolhidos), indice);
    const bolo = semQuantidade.secoes.flatMap((s) => s.itens).find((i) => i.produtoId === 'cb-67')!;
    expect(bolo).toMatchObject({ compra: 0, custo: 0 });
    expect(bolo.avisos).toEqual([{ tipo: 'quantidadePendente', itemId: 'i-cb-67', nome: 'Bolo de cenoura grande decorado' }]);
    expect(custoDosItens(semQuantidade)).toBeCloseTo(6571.3763 - 2549, 6);
  });

  it('soma o peso de todos os itens em gramas (E3/E5; Excel: 81.870)', () => {
    expect(resultado.peso.total).toBeCloseTo(98865, 6);
  });

  it('aplica as regras de custo do almoço (decisão do design)', () => {
    const { resumo } = resultado;
    expect(resumo.cmv).toBeCloseTo(6871.3763, 6);
    expect(resumo.subtotal).toBeCloseTo(10191.3763, 6);
    expect(resumo.preco).toBeCloseTo(16985.6271666667, 6);
    expect(resumo.porConvidado).toBeCloseTo(169.856271666667, 6);
  });
});

/**
 * Itens do Guia no cardápio com o catálogo real (decisões da equipe em 17/09/2026, seção 5.7): o item conta
 * na parte onde está (o produto de referência só dá o custo), e o subgrupo vem da ligação do Guia
 * (categoria) ou, quando nenhuma indica, da escolha da equipe.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { textoAviso } from '@/cardapios/nucleo/calculo/avisos';
import { calcularSecao } from '@/cardapios/nucleo/calculo/secao';
import type { IndiceCatalogo } from '@/cardapios/nucleo/catalogo';
import type { ItemCardapio, SecaoCardapio } from '@/cardapios/nucleo/modelo';
import { indiceReal } from './apoio';

let indice: IndiceCatalogo;
beforeAll(async () => {
  indice = await indiceReal();
});

const parte = (blocoId: string, itens: ItemCardapio[]): SecaoCardapio => ({
  id: 's1',
  origem: { tipo: 'bloco', blocoId },
  titulo: 'Parte',
  adicional: false,
  itens,
});
const doGuia = (id: string, ideiaId: string, extra: Partial<ItemCardapio> = {}): ItemCardapio => ({
  id,
  produtoId: null,
  ideiaId,
  ajustes: {},
  ...extra,
});

describe('itens do Guia com o catálogo real', () => {
  it('Canapés: a categoria do Guia indica o subgrupo; sem indicação, vale a escolha da equipe', () => {
    const itens = [
      doGuia('f1', 'gm-013-espetada-de-parma-com-melao-cantaloupe'), // COQUETEL - ITENS FRIOS
      doGuia('f2', 'gm-025-arancini-com-acafrao-e-emmenthal'), // ITENS QUENTES > Frito
      doGuia('f3', 'gm-022-almofadinha-de-parmesao'), // ITENS QUENTES > Assado
      doGuia('f4', 'gm-020-camarao-na-cana-de-acucar'), // ITENS QUENTES > Sticks, espetinho… (sem indicação)
      doGuia('f5', 'gm-020-bolinha-de-polvo-no-palito-de-cana', { subgrupoId: 'aj-canapes--quentes-assados' }),
    ];
    const r = calcularSecao(parte('aj-canapes', itens), indice, null, 100);
    expect(r.itens.map((i) => [i.id, i.subgrupoId])).toEqual([
      ['f1', 'aj-canapes--frios'],
      ['f2', 'aj-canapes--quentes-fritos'],
      ['f3', 'aj-canapes--quentes-assados'],
      ['f4', null],
      ['f5', 'aj-canapes--quentes-assados'],
    ]);
    expect(r.escolhas).toEqual([
      { nome: 'Frios', esperado: 4, escolhidos: 1 },
      { nome: 'Quentes fritos', esperado: 2, escolhidos: 1 },
      { nome: 'Quentes assados', esperado: 2, escolhidos: 2 },
    ]);
  });

  it('Bebidas s/ álcool: suco natural do Guia conta em Sucos', () => {
    const r = calcularSecao(parte('aj-bebidas-s-alcool', [doGuia('f1', 'gm-007-suco-de-abacaxi')]), indice, null, 100);
    expect(r.escolhas).toEqual([{ nome: 'Sucos', esperado: 1, escolhidos: 1 }]);
    expect(r.avisos).toEqual([]);
  });

  it('Bolos: ideia de bolo com o custo da Mousse (Sobremesas volante) confere o alvo dos Bolos e entra no peso', () => {
    expect(indice.produtos.get('aj-268')?.nome).toBe('Mousse de chocolate');
    const bolo = doGuia('r1', 'gm-080-bolo-de-banana-e-mel', { produtoId: 'aj-268' });
    const r = calcularSecao(parte('aj-bolos', [bolo]), indice, null, 100);
    expect(r.itens[0]).toMatchObject({ blocoId: 'aj-bolos', nome: 'Bolo de banana e mel', total: 7000 });
    expect(r.gramas).toBe(7000);
    expect(r.avisos.map(textoAviso)).toEqual(['Bolos: 70 g por pessoa (previsto: 100 g)']);
  });
});

import { describe, expect, it } from 'vitest';
import {
  adicionarNaLista,
  definirTotal,
  desfazerCompra,
  itemPendente,
  marcarComoComprado,
  migrarOrigem,
  ORIGEM_AJUSTE,
  ORIGEM_ESTOQUE,
  ORIGEM_MANUAL,
  origemDoPedido,
  quantidadesDoItem,
  tipoDaOrigem,
  type ItemDaLista,
} from '@/encomendas/dominio/compras';

const A = origemDoPedido('a');
const B = origemDoPedido('b');
/** Manteiga: 116,7 g do pedido A e 147 g do pedido B (263,7 g no total). */
function manteiga(): ItemDaLista[] {
  const comA = adicionarNaLista([], { nome: 'Manteiga', unidade: 'g', quantidade: 116.7 }, A);
  return adicionarNaLista(comA, { nome: 'Manteiga', unidade: 'g', quantidade: 147 }, B);
}
const partes = (lista: ItemDaLista[]) => lista[0].partes.map((p) => [p.origem, p.quantidade, p.unidade]);
const totalEmG = (lista: ItemDaLista[]) => quantidadesDoItem(lista[0]).reduce((s, q) => s + (q.unidade === 'kg' ? q.quantidade * 1000 : q.quantidade), 0);

describe('definirTotal: a dona edita o TOTAL a comprar (15/10/2026)', () => {
  it('"ajuste" é uma origem própria (Ajuste manual), que não vira a geral antiga', () => {
    expect(tipoDaOrigem(ORIGEM_AJUSTE)).toBe('ajuste');
    expect(migrarOrigem(ORIGEM_AJUSTE)).toBe(ORIGEM_AJUSTE);
  });

  it('mais do que as origens pedem: cada origem fica igual e a diferença vira a parte "Ajuste manual"', () => {
    const lista = definirTotal(manteiga(), 'manteiga', 300, 'g');
    expect(partes(lista)).toEqual([
      [A, 116.7, 'g'],
      [B, 147, 'g'],
      [ORIGEM_AJUSTE, 36.3, 'g'],
    ]);
    expect(totalEmG(lista)).toBeCloseTo(300, 9);
    // editar de novo troca o ajuste (não soma outro)
    const outra = definirTotal(lista, 'manteiga', 0.4, 'kg');
    expect(partes(outra)).toEqual([
      [A, 116.7, 'g'],
      [B, 147, 'g'],
      [ORIGEM_AJUSTE, 136.3, 'g'],
    ]);
    // voltar exatamente à soma das origens tira o ajuste
    expect(partes(definirTotal(outra, 'manteiga', 263.7, 'g'))).toEqual([
      [A, 116.7, 'g'],
      [B, 147, 'g'],
    ]);
  });

  it('menos do que as origens pedem: o ajuste sai e as origens diminuem na proporção, sem ficar abaixo de zero e somando exatamente o total', () => {
    const comAjuste = definirTotal(manteiga(), 'manteiga', 300, 'g');
    const lista = definirTotal(comAjuste, 'manteiga', 100, 'g');
    expect(lista[0].partes.map((p) => p.origem)).toEqual([A, B]);
    const [a, b] = lista[0].partes;
    expect(a.quantidade).toBeGreaterThan(0);
    expect(b.quantidade).toBeGreaterThan(0);
    expect(a.quantidade + b.quantidade).toBeCloseTo(100, 9);
    // na proporção: 116,7 / 263,7 de 100 = 44,255…; 147 / 263,7 = 55,744…
    expect(a.quantidade).toBeCloseTo(44.255, 2);
    expect(b.quantidade).toBeCloseTo(55.745, 2);
    // a parte editada não é trocada pela verificação automática
    expect(lista[0].partes.every((p) => p.editada)).toBe(true);
  });

  it('origens em g e kg: soma na medida comum e o ajuste vai na unidade pedida', () => {
    const lista = adicionarNaLista(adicionarNaLista([], { nome: 'Farinha', unidade: 'g', quantidade: 500 }, A), { nome: 'Farinha', unidade: 'kg', quantidade: 1 }, ORIGEM_MANUAL);
    expect(partes(definirTotal(lista, 'farinha', 2, 'kg'))).toEqual([
      [A, 500, 'g'],
      [ORIGEM_MANUAL, 1, 'kg'],
      [ORIGEM_AJUSTE, 0.5, 'kg'],
    ]);
  });

  it('a quantidade a definir (alerta do estoque sem quantidade) recebe a diferença, em vez de um ajuste', () => {
    const lista: ItemDaLista[] = [{ chave: 'sal', nome: 'Sal', partes: [{ origem: ORIGEM_ESTOQUE, unidade: 'kg', quantidade: 0 }] }];
    expect(partes(definirTotal(lista, 'sal', 4, 'kg'))).toEqual([[ORIGEM_ESTOQUE, 4, 'kg']]);
  });

  it('o que já foi comprado fica: o total é do que ainda falta comprar', () => {
    const comprada = [{ chave: 'manteiga', nome: 'Manteiga', partes: [{ origem: A, unidade: 'g', quantidade: 200, comprada: 50 }] }];
    const lista = definirTotal(comprada, 'manteiga', 100, 'g');
    expect(lista[0].partes).toEqual([{ origem: A, unidade: 'g', quantidade: 150, comprada: 50, editada: true }]);
  });

  it('"Marcar como comprado" e "Desfazer" tratam o ajuste como as outras partes', () => {
    const lista = definirTotal(manteiga(), 'manteiga', 300, 'g');
    const comprada = marcarComoComprado(lista, 'manteiga');
    expect(itemPendente(comprada[0])).toBe(false);
    const desfeita = desfazerCompra(comprada, 'manteiga');
    expect(partes(desfeita)).toEqual(partes(lista));
    expect(itemPendente(desfeita[0])).toBe(true);
  });

  it('recusa total que não é maior que zero, unidade de outra medida e item fora da lista', () => {
    expect(() => definirTotal(manteiga(), 'manteiga', 0, 'g')).toThrow('A quantidade precisa ser maior que zero.');
    expect(() => definirTotal(manteiga(), 'manteiga', 1, 'L')).toThrow('Use uma unidade da mesma medida do item (g ou kg).');
    expect(() => definirTotal(manteiga(), 'acucar', 1, 'g')).toThrow('Este item não está mais na lista de compras.');
  });
});

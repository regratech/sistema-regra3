import { describe, expect, it } from 'vitest';
import { CATALOGO_MINI } from '@/cardapios/testes/catalogo-mini';
import { indexarCatalogo } from './catalogo';
import { BIBLIOTECA_DE_ITENS_VAZIA, bibliotecaDeItensSchema, conferirBibliotecaDeItens, itemComoIdeia } from './itens-proprios';
import type { ItemProprio } from './modelo';

const indice = indexarCatalogo(CATALOGO_MINI);
const NHOQUE: ItemProprio = { id: 'item-1', nome: 'Nhoque de batata (ao sugo)', blocoId: 'aj-massas' };
const LIMONADA: ItemProprio = { id: 'item-2', nome: 'Limonada suíça', blocoId: 'aj-bebidas-s-alcool' };

describe('itens da equipe (Banco de itens)', () => {
  it('a biblioteca guarda o nome e a categoria de cada item e começa vazia', () => {
    expect(bibliotecaDeItensSchema.parse(BIBLIOTECA_DE_ITENS_VAZIA)).toEqual({ itens: [] });
    expect(bibliotecaDeItensSchema.parse({ itens: [NHOQUE] })).toEqual({ itens: [NHOQUE] });
    expect(bibliotecaDeItensSchema.safeParse({ itens: [{ ...NHOQUE, nome: '' }] }).success).toBe(false);
    expect(bibliotecaDeItensSchema.safeParse({ itens: [{ id: 'item-3', nome: 'Sem categoria' }] }).success).toBe(false);
  });

  it('o item pode guardar a ficha (medida, peso e preço), que é opcional', () => {
    const comFicha = { ...NHOQUE, medida: 'G', pesoUnitario: 180, precoUnitario: 42.5 };
    expect(bibliotecaDeItensSchema.parse({ itens: [comFicha, LIMONADA] })).toEqual({ itens: [comFicha, LIMONADA] });
    expect(bibliotecaDeItensSchema.parse({ itens: [{ ...NHOQUE, precoUnitario: 0 }] })).toEqual({ itens: [{ ...NHOQUE, precoUnitario: 0 }] });
    expect(bibliotecaDeItensSchema.safeParse({ itens: [{ ...NHOQUE, pesoUnitario: 0 }] }).success).toBe(false);
    expect(bibliotecaDeItensSchema.safeParse({ itens: [{ ...NHOQUE, precoUnitario: -1 }] }).success).toBe(false);
    expect(bibliotecaDeItensSchema.safeParse({ itens: [{ ...NHOQUE, medida: 'KG' }] }).success).toBe(false);
    // A medida do cadastro vale na ficha
    expect(itemComoIdeia({ ...LIMONADA, medida: 'UND' }, indice)).toMatchObject({ medida: 'UND' });
  });

  it('confere a biblioteca contra a base: a categoria existe e os ids não se repetem', () => {
    expect(conferirBibliotecaDeItens({ itens: [NHOQUE, LIMONADA] }, indice)).toEqual([]);
    expect(conferirBibliotecaDeItens({ itens: [NHOQUE, { ...LIMONADA, blocoId: 'aj-nao-existe' }, NHOQUE] }, indice)).toEqual([
      'Limonada suíça: categoria aj-nao-existe não encontrada na base',
      'item item-1 repetido',
    ]);
  });

  it('um item guardado cuja categoria saiu da base (numa importação nova) não impede mudar os outros', () => {
    const fora: ItemProprio = { id: 'item-9', nome: 'Nhoque artesanal', blocoId: 'aj-massas-artesanais' };
    const guardada = { itens: [fora] };
    expect(conferirBibliotecaDeItens({ itens: [fora, LIMONADA] }, indice, guardada)).toEqual([]);
    expect(conferirBibliotecaDeItens({ itens: [{ ...fora, nome: 'Nhoque da casa' }] }, indice, guardada)).toEqual([]);
    // Mudar para outra categoria fora da base continua recusado
    expect(conferirBibliotecaDeItens({ itens: [{ ...fora, blocoId: 'aj-nao-existe' }] }, indice, guardada)).toEqual([
      'Nhoque artesanal: categoria aj-nao-existe não encontrada na base',
    ]);
  });

  it('entra no cardápio como uma ideia do Guia sem produto: ficha em mL nas bebidas e em g no resto', () => {
    expect(itemComoIdeia(NHOQUE, indice)).toMatchObject({ id: 'item-1', nome: 'Nhoque de batata (ao sugo)', categoria: 'Massas', medida: 'G' });
    expect(itemComoIdeia(LIMONADA, indice)).toMatchObject({ categoria: 'Bebidas s/ álcool', medida: 'ML' });
  });
});

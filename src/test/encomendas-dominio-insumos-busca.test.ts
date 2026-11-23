import { describe, expect, it } from 'vitest';
import { buscarInsumos, type Insumo } from '@/encomendas/dominio/insumos';

const base = (extra: Partial<Insumo> & { id: string; nome: string }): Insumo => ({
  categoria: 'SECOS',
  unidade: 'kg',
  precoPorEmbalagem: 10,
  quantidadeNaEmbalagem: 1,
  alertaQuando: 'atingir',
  precoDefinido: false,
  saldo: 0,
  ...extra,
});
describe('a busca (5.6)', () => {
  const lista = [
    base({ id: '1', nome: 'Biscoito Club Social de Tomate Seco' }),
    base({ id: '2', nome: 'Tomate italiano' }),
    base({ id: '3', nome: 'Polpa de tomate' }),
    base({ id: '4', nome: 'Tomate' }),
    base({ id: '5', nome: 'Queijo mussarela', codigo: 'MPLT010' }),
    base({ id: '6', nome: 'Alface' }),
  ];
  it('o nome igual vem primeiro, depois os que começam pelo termo e só então os que o têm no meio', () => {
    expect(buscarInsumos(lista, 'tomate').map((i) => i.nome)).toEqual(['Tomate', 'Tomate italiano', 'Biscoito Club Social de Tomate Seco', 'Polpa de tomate']);
    expect(buscarInsumos(lista, '  TOMATE ').map((i) => i.id)).toEqual(['4', '2', '1', '3']);
  });
  it('acha pelo código, sem acento e com as grafias da muçarela', () => {
    expect(buscarInsumos(lista, 'mplt010').map((i) => i.id)).toEqual(['5']);
    for (const termo of ['muçarela', 'mucarela', 'mozarela', 'mussarela']) expect(buscarInsumos(lista, termo).map((i) => i.id)).toEqual(['5']);
  });
  it('sem termo, todos em ordem alfabética', () => {
    expect(buscarInsumos(lista, '').map((i) => i.id)).toEqual(['6', '1', '3', '5', '4', '2']);
  });
});

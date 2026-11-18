import { describe, expect, it } from 'vitest';
import { lerNumero } from '@/encomendas/dominio/dinheiro';

describe('lerNumero', () => {
  it('lê inteiros e decimais com vírgula ou ponto', () => {
    expect(lerNumero('12')).toBe(12);
    expect(lerNumero(' 12,5 ')).toBe(12.5);
    expect(lerNumero('1.5')).toBe(1.5);
    expect(lerNumero('-5')).toBe(-5);
  });
  it('vazio ou fora do formato vira null', () => {
    for (const t of ['', '   ', 'abc', 'Infinity', '-Infinity', '1e3', '1,2,3', '1.234,50', ',5', '5,', '0x10']) expect(lerNumero(t)).toBeNull();
  });
});

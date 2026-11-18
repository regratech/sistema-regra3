import { describe, expect, it } from 'vitest';
import { normalizarPlaca, rotuloDoVeiculo } from '@/encomendas/dominio/veiculos';

describe('veículos', () => {
  it('a placa fica em maiúsculas, sem espaços e com no máximo 8 caracteres', () => {
    expect(normalizarPlaca(' abc1d23 ')).toBe('ABC1D23');
    expect(normalizarPlaca('abc-1234')).toBe('ABC-1234');
    expect(normalizarPlaca('a b c 1 2 3 4 5 6')).toBe('ABC12345');
  });
  it('o rótulo junta nome e placa; sem placa, só o nome', () => {
    expect(rotuloDoVeiculo({ nome: 'Fiorino', placa: 'ABC1D23' })).toBe('Fiorino · ABC1D23');
    expect(rotuloDoVeiculo({ nome: 'Moto', placa: '' })).toBe('Moto');
  });
});

describe('veículo do pedido', () => {
  it('comVeiculo troca, tira (null) ou mantém (undefined) o veículo', async () => {
    const { comVeiculo } = await import('@/encomendas/dominio/veiculos');
    const p = { id: 'p', veiculoId: 'v1' };
    expect(comVeiculo(p, 'v2')).toEqual({ id: 'p', veiculoId: 'v2' });
    expect(comVeiculo(p, null)).toEqual({ id: 'p' });
    expect(comVeiculo(p, undefined)).toBe(p);
  });
});

import { describe, expect, it } from 'vitest';
import { previaDoSaldo } from '@/encomendas/dominio/estoque';

describe('o que a movimentação vai mudar, antes de confirmar (5.7)', () => {
  it('entrada soma, perda tira, ajuste leva ao saldo contado; sempre na unidade do saldo', () => {
    expect(previaDoSaldo({ saldo: 2, unidade: 'kg' }, 'compra', 3, 'kg')).toEqual({ novo: 5, diferenca: 3 });
    expect(previaDoSaldo({ saldo: 2, unidade: 'kg' }, 'compra', 500, 'g')).toEqual({ novo: 2.5, diferenca: 0.5 });
    expect(previaDoSaldo({ saldo: 2, unidade: 'kg' }, 'perda', 200, 'g')).toEqual({ novo: 1.8, diferenca: -0.2 });
    expect(previaDoSaldo({ saldo: 2, unidade: 'kg' }, 'ajuste', 1500, 'g')).toEqual({ novo: 1.5, diferenca: -0.5 });
    expect(previaDoSaldo({ saldo: 2, unidade: 'kg' }, 'ajuste', 0, 'kg')).toEqual({ novo: 0, diferenca: -2 });
  });
  it('sem número, número inválido, perda maior que o saldo, ajuste igual ou outra medida: não há prévia (vem o motivo)', () => {
    expect(previaDoSaldo({ saldo: 2, unidade: 'kg' }, 'compra', null, 'kg')).toBeNull();
    expect(previaDoSaldo({ saldo: 2, unidade: 'kg' }, 'compra', 0, 'kg')).toEqual({ erro: 'A quantidade precisa ser maior que zero.' });
    expect(previaDoSaldo({ saldo: 2, unidade: 'kg' }, 'perda', 3, 'kg')).toEqual({ erro: 'A perda é maior que o saldo em estoque (2 kg). Se a contagem está diferente, use o ajuste.' });
    expect(previaDoSaldo({ saldo: 2, unidade: 'kg' }, 'ajuste', 2000, 'g')).toEqual({ erro: 'O saldo contado é igual ao saldo atual.' });
    expect(previaDoSaldo({ saldo: 2, unidade: 'kg' }, 'ajuste', -1, 'kg')).toEqual({ erro: 'Informe o saldo contado.' });
    expect(previaDoSaldo({ saldo: 2, unidade: 'kg' }, 'compra', 1, 'L')).toEqual({ erro: 'Não é possível converter L em kg: são medidas diferentes.' });
  });
  it('a perda do saldo inteiro, mesmo convertida, zera (sem sobra de arredondamento)', () => {
    expect(previaDoSaldo({ saldo: 0.3, unidade: 'kg' }, 'perda', 300, 'g')).toEqual({ novo: 0, diferenca: -0.3 });
  });
});

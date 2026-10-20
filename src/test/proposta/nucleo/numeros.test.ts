import { describe, expect, it } from 'vitest';
import { arredondarExcel, formatarDinheiro, formatarNumero, lerNumeroBR, somar } from '@/proposta/nucleo/numeros';

describe('lerNumeroBR', () => {
  it('lê números no formato brasileiro', () => {
    expect(lerNumeroBR('1.000,50')).toBe(1000.5);
    expect(lerNumeroBR('61,17')).toBe(61.17);
    expect(lerNumeroBR('10.330,97')).toBe(10330.97);
    expect(lerNumeroBR('R$ 1.234,56')).toBe(1234.56);
    expect(lerNumeroBR('48,35%')).toBe(48.35);
    expect(lerNumeroBR('-2,5')).toBe(-2.5);
  });

  it('trata ponto sozinho como milhar só quando forma grupos de 3 dígitos', () => {
    expect(lerNumeroBR('1.000')).toBe(1000);
    expect(lerNumeroBR('12.500')).toBe(12500);
    expect(lerNumeroBR('61.17')).toBe(61.17);
    expect(lerNumeroBR('0.960')).toBe(0.96);
    expect(lerNumeroBR('100')).toBe(100);
  });

  it('aceita a vírgula no começo ou no fim (número ainda sendo digitado)', () => {
    expect(lerNumeroBR(',5')).toBe(0.5);
    expect(lerNumeroBR('5,')).toBe(5);
    expect(lerNumeroBR('1.000,')).toBe(1000);
    expect(lerNumeroBR('-,25')).toBe(-0.25);
  });

  it('devolve null para texto que não é número', () => {
    expect(lerNumeroBR('')).toBeNull();
    expect(lerNumeroBR('   ')).toBeNull();
    expect(lerNumeroBR('abc')).toBeNull();
    expect(lerNumeroBR('1,000,50')).toBeNull();
    expect(lerNumeroBR('1..0')).toBeNull();
    expect(lerNumeroBR(',')).toBeNull();
    expect(lerNumeroBR('-')).toBeNull();
    expect(lerNumeroBR('-,')).toBeNull();
  });
});

describe('somar', () => {
  it('soma listas, inclusive vazias', () => {
    expect(somar([32, 355.24, 626.5335])).toBeCloseTo(1013.7735, 10);
    expect(somar([])).toBe(0);
  });
});

describe('arredondarExcel', () => {
  it('arredonda metade para longe do zero, como o ARRED do Excel', () => {
    expect(arredondarExcel(30 / 20)).toBe(2);
    expect(arredondarExcel(25 / 20)).toBe(1);
    expect(arredondarExcel(10 / 20)).toBe(1);
    expect(arredondarExcel(50 / 20)).toBe(3);
    expect(arredondarExcel(-2.5)).toBe(-3);
    expect(arredondarExcel(-0.4)).toBe(0);
  });

  it('aceita casas decimais e corrige resíduos de ponto flutuante', () => {
    expect(arredondarExcel(1.005, 2)).toBe(1.01);
    expect(arredondarExcel(2.675, 2)).toBe(2.68);
  });
});

describe('formatação pt-BR', () => {
  it('formata números com até 3 casas, sem zeros à direita', () => {
    expect(formatarNumero(2.475)).toBe('2,475');
    expect(formatarNumero(1000)).toBe('1.000');
    expect(formatarNumero(1022.5)).toBe('1.022,5');
    expect(formatarNumero(0.33333, 2)).toBe('0,33');
  });

  it('formata dinheiro em reais', () => {
    expect(formatarDinheiro(1234.56)).toBe('R$ 1.234,56');
    expect(formatarDinheiro(130.562725)).toBe('R$ 130,56');
  });
});

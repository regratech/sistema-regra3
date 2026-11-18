import { describe, expect, it } from 'vitest';
import { emFrase, rotuloDoValor } from '@/encomendas/dominio/titulo';

describe('emFrase (padrão de frase, decisão da dona de 16/10/2026)', () => {
  it('a primeira letra em maiúscula e o resto como está escrito', () => {
    expect(emFrase('aguardando confirmação do pagamento.')).toBe('Aguardando confirmação do pagamento.');
    expect(emFrase('Em transporte')).toBe('Em transporte');
    expect(emFrase('qui, 24/12')).toBe('Qui, 24/12');
  });

  it('não muda os dados no meio do texto nem o que não começa com letra', () => {
    expect(emFrase('Falta Farinha de Trigo Especial no estoque.')).toBe('Falta Farinha de Trigo Especial no estoque.');
    expect(emFrase('5 pessoas')).toBe('5 pessoas');
    expect(emFrase('')).toBe('');
  });

  it('o texto que começa com um dado de `preservar` fica como está', () => {
    expect(emFrase('farinha sem estoque.', ['farinha'])).toBe('farinha sem estoque.');
  });

  it('os valores guardados no padrão antigo aparecem como frase, sem mudar o valor', () => {
    expect(emFrase('Em Andamento')).toBe('Em andamento');
    expect(emFrase('A Fazer')).toBe('A fazer');
    expect(rotuloDoValor('Pronto no Estoque')).toBe('Pronto no estoque');
    expect(rotuloDoValor('Outro Motivo')).toBe('Outro motivo');
    expect(rotuloDoValor('descarte do lote')).toBe('descarte do lote');
  });

});

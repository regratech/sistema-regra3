import { describe, expect, it } from 'vitest';
import { CATALOGO_MINI } from '@/cardapios/testes/catalogo-mini';
import { validarCatalogo } from './validar-catalogo';

describe('validarCatalogo (núcleo)', () => {
  it('devolve o catálogo quando esquemas e referências estão certos', () => {
    expect(validarCatalogo(structuredClone(CATALOGO_MINI))).toEqual(CATALOGO_MINI);
  });

  it('indica o campo e a linha de origem do erro', () => {
    const produtos = structuredClone(CATALOGO_MINI.produtos);
    produtos[0].pesoUnitario = 0;
    expect(() => validarCatalogo({ ...CATALOGO_MINI, produtos })).toThrow(
      /produtos\.0\.pesoUnitario: .* \(R3 - Almoço - Jantar\.xlsx, linha 11\)/,
    );
  });

  it('recusa referências quebradas', () => {
    const produtos = structuredClone(CATALOGO_MINI.produtos);
    produtos[0].blocoId = 'aj-inexistente';
    expect(() => validarCatalogo({ ...CATALOGO_MINI, produtos })).toThrow('produto aj-11: bloco aj-inexistente não existe');
  });
});

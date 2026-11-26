import { describe, expect, it } from 'vitest';
import { adicionarPaleta, bibliotecaDePaletasSchema, BIBLIOTECA_DE_PALETAS_VAZIA, conferirPaletas, excluirPaleta } from './paletas-salvas';

const AZUL = { id: 'p1', nome: 'Azul da casa', fundo: '#f3f6fb', texto: '#1d2a44', destaque: '#3d6db5' };

describe('conjuntos de cores salvos', () => {
  it('aceita três cores e um nome; recusa cor que não é #rrggbb e nome vazio', () => {
    expect(bibliotecaDePaletasSchema.safeParse({ paletas: [AZUL] }).success).toBe(true);
    expect(bibliotecaDePaletasSchema.safeParse({ paletas: [{ ...AZUL, fundo: 'azul' }] }).success).toBe(false);
    expect(bibliotecaDePaletasSchema.safeParse({ paletas: [{ ...AZUL, destaque: '#3D6DB5' }] }).success).toBe(false);
    expect(bibliotecaDePaletasSchema.safeParse({ paletas: [{ ...AZUL, nome: '  ' }] }).success).toBe(false);
  });

  it('adiciona no fim (com o nome aparado) e exclui pelo id', () => {
    const uma = adicionarPaleta(BIBLIOTECA_DE_PALETAS_VAZIA, { ...AZUL, nome: '  Azul da casa ' });
    expect(uma).toEqual({ paletas: [AZUL] });
    const duas = adicionarPaleta(uma, { ...AZUL, id: 'p2', nome: 'Rosa' });
    expect(duas.paletas.map((paleta) => paleta.nome)).toEqual(['Azul da casa', 'Rosa']);
    expect(excluirPaleta(duas, 'p1').paletas.map((paleta) => paleta.id)).toEqual(['p2']);
    expect(BIBLIOTECA_DE_PALETAS_VAZIA).toEqual({ paletas: [] });
  });

  it('aponta id repetido e nome repetido (também com o de uma paleta do app)', () => {
    expect(conferirPaletas({ paletas: [AZUL] }, ['Vinho'])).toEqual([]);
    expect(conferirPaletas({ paletas: [AZUL, { ...AZUL, nome: 'Outro' }] })).toEqual(['conjunto de cores p1 repetido']);
    expect(conferirPaletas({ paletas: [AZUL, { ...AZUL, id: 'p2', nome: 'azul da casa' }] })).toEqual(['já existe um conjunto de cores chamado azul da casa']);
    expect(conferirPaletas({ paletas: [{ ...AZUL, nome: 'vinho' }] }, ['Vinho'])).toEqual(['já existe um conjunto de cores chamado vinho']);
  });
});

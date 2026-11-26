import { describe, expect, it } from 'vitest';
import { BIBLIOTECA_DE_PASTAS_VAZIA, bibliotecaDePastasSchema, conferirPastas, moverCardapio, pastaDoCardapio, type Pasta } from './pastas';

const CASAMENTOS: Pasta = { id: 'pasta-1', nome: 'Casamentos', cardapiosIds: ['c1', 'c2'] };
const EMPRESAS: Pasta = { id: 'pasta-2', nome: 'Empresas', cardapiosIds: [] };

describe('pastas de Meus cardápios', () => {
  it('a biblioteca guarda o nome e os cardápios de cada pasta e começa vazia', () => {
    expect(bibliotecaDePastasSchema.parse(BIBLIOTECA_DE_PASTAS_VAZIA)).toEqual({ pastas: [] });
    expect(bibliotecaDePastasSchema.parse({ pastas: [CASAMENTOS, EMPRESAS] })).toEqual({ pastas: [CASAMENTOS, EMPRESAS] });
    expect(bibliotecaDePastasSchema.safeParse({ pastas: [{ ...EMPRESAS, nome: '' }] }).success).toBe(false);
    expect(bibliotecaDePastasSchema.safeParse({ pastas: [{ id: 'pasta-3', nome: 'Sem lista' }] }).success).toBe(false);
  });

  it('confere as pastas: sem repetir a pasta e cada cardápio numa pasta só', () => {
    expect(conferirPastas({ pastas: [CASAMENTOS, EMPRESAS] })).toEqual([]);
    expect(conferirPastas({ pastas: [CASAMENTOS, { ...EMPRESAS, cardapiosIds: ['c2'] }, CASAMENTOS] })).toEqual([
      'o cardápio c2 está em mais de uma pasta',
      'pasta pasta-1 repetida',
    ]);
  });

  it('move o cardápio para uma pasta (no fim dela) ou para fora das pastas, sem mudar a biblioteca recebida', () => {
    const biblioteca = { pastas: [CASAMENTOS, EMPRESAS] };
    expect(moverCardapio(biblioteca, 'c1', 'pasta-2').pastas).toEqual([
      { ...CASAMENTOS, cardapiosIds: ['c2'] },
      { ...EMPRESAS, cardapiosIds: ['c1'] },
    ]);
    expect(moverCardapio(biblioteca, 'c2', null).pastas).toEqual([{ ...CASAMENTOS, cardapiosIds: ['c1'] }, EMPRESAS]);
    expect(moverCardapio(biblioteca, 'c9', 'pasta-1').pastas[0].cardapiosIds).toEqual(['c1', 'c2', 'c9']);
    expect(biblioteca.pastas[0].cardapiosIds).toEqual(['c1', 'c2']);
  });

  it('diz em que pasta o cardápio está', () => {
    const biblioteca = { pastas: [CASAMENTOS, EMPRESAS] };
    expect(pastaDoCardapio(biblioteca, 'c2')?.nome).toBe('Casamentos');
    expect(pastaDoCardapio(biblioteca, 'c9')).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { capitalizarFrase, dividirNome, fraseBrasileira, normalizarEspacos, slug } from './textos';

describe('normalizarEspacos', () => {
  it('junta espaços repetidos, quebras de linha e espaço não separável', () => {
    expect(normalizarEspacos('  Canapés  (4 opções)\n ')).toBe('Canapés (4 opções)');
    expect(normalizarEspacos('Coca ')).toBe('Coca');
  });
});

describe('slug', () => {
  it('gera identificadores sem acentos, em minúsculas, com hífens', () => {
    expect(slug('Bebidas s/ álcool')).toBe('bebidas-s-alcool');
    expect(slug('Mesa de café')).toBe('mesa-de-cafe');
    expect(slug('Sanduíches / frios')).toBe('sanduiches-frios');
    expect(slug('  Tipo 4 – finger food ')).toBe('tipo-4-finger-food');
  });
});

describe('dividirNome', () => {
  it('usa o texto entre parênteses do fim como descrição', () => {
    expect(dividirNome('Água saborizada (Abacaxi ou limão siciliano, hortelã, morango)')).toEqual({
      nome: 'Água saborizada',
      descricao: 'Abacaxi ou limão siciliano, hortelã, morango',
    });
    expect(dividirNome('Tartar vegano ( tomate italiano assado, abobrinha)')).toEqual({
      nome: 'Tartar vegano',
      descricao: 'tomate italiano assado, abobrinha',
    });
  });

  it('mantém o nome inteiro quando os parênteses não fecham o texto', () => {
    expect(dividirNome('Toast de abacate (temperado com limão) com brotinhos')).toEqual({
      nome: 'Toast de abacate (temperado com limão) com brotinhos',
      descricao: '',
    });
    expect(dividirNome('Coca ')).toEqual({ nome: 'Coca', descricao: '' });
  });

  it('usa só os últimos parênteses e não divide parênteses dentro de parênteses', () => {
    expect(dividirNome('Chia Pudding (matchá) com iogurte (coulis de morango)')).toEqual({
      nome: 'Chia Pudding (matchá) com iogurte',
      descricao: 'coulis de morango',
    });
    expect(dividirNome('Mix de folhas (americana (roxa), rúcula)')).toEqual({
      nome: 'Mix de folhas (americana (roxa), rúcula)',
      descricao: '',
    });
  });
});

describe('capitalizarFrase', () => {
  it('deixa só a primeira letra maiúscula', () => {
    expect(capitalizarFrase('SANDUÍCHES / FRIOS ')).toBe('Sanduíches / frios');
    expect(capitalizarFrase('Ilha Gastronômica')).toBe('Ilha gastronômica');
    expect(capitalizarFrase('Bebidas s/ álcool')).toBe('Bebidas s/ álcool');
  });
});

describe('fraseBrasileira (pedido da dona de 26/10/2026)', () => {
  it('deixa a primeira letra maiúscula e as outras minúsculas, no texto inteiro', () => {
    expect(fraseBrasileira('Lascas de Parmesão com mel')).toBe('Lascas de parmesão com mel');
    expect(fraseBrasileira('Ilha Gastronômica (300 g)')).toBe('Ilha gastronômica (300 g)');
    expect(fraseBrasileira('Paella Espanhola')).toBe('Paella espanhola');
    expect(fraseBrasileira('Paella Espanhola: Lulas')).toBe('Paella espanhola: lulas');
    expect(fraseBrasileira('ESTAÇÃO DE CEVICHE')).toBe('Estação de ceviche');
    expect(fraseBrasileira('Jamón serrano (1 peça para 200 pax)')).toBe('Jamón serrano (1 peça para 200 pax)');
  });

  it('mantém em maiúsculas os numerais romanos curtos (I a IV), em qualquer posição', () => {
    expect(fraseBrasileira('Crepe II')).toBe('Crepe II');
    expect(fraseBrasileira('CREPE I')).toBe('Crepe I');
    expect(fraseBrasileira('Crepe iii doce')).toBe('Crepe III doce');
    expect(fraseBrasileira('Estação IV')).toBe('Estação IV');
  });

  it('apara e junta os espaços; vazio fica vazio', () => {
    expect(fraseBrasileira('  Mesa  de\n Café ')).toBe('Mesa de café');
    expect(fraseBrasileira('')).toBe('');
    expect(fraseBrasileira('   ')).toBe('');
  });
});

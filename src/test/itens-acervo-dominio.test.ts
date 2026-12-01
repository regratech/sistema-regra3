// Acervo de materiais: preço de locação, filtro, agrupamento e validação.
import { describe, it, expect } from 'vitest';
import {
  FATOR_DE_LOCACAO_PADRAO, SUBCATEGORIAS_ACERVO, agruparAcervo, filtrarAcervo, precoDeLocacao, reais, rotuloDaQuantidade,
  rotuloDoFator, validarAcervo,
  type ItemDeAcervo,
} from '@/itens/dominio/acervo';

const item = (p: Partial<ItemDeAcervo>): ItemDeAcervo => ({
  id: 'x', empresa_id: 'buffet', nome: 'Material', subcategoria: 'Talheres', preco_compra: 10, fator_locacao_pct: 15,
  cor: null, material: null, medidas: null, diametro_cm: null, volume_l: null, quantidade: null, foto_caminho: null,
  preco_base_fonte: null, preco_base_data: null, observacoes: null, ativo: true,
  versao: 1, origem_id: null, origem_versao: null, criado_em: '2026-11-27T00:00:00Z', atualizado_em: '2026-11-27T00:00:00Z',
  ...p,
});

const vazio = { busca: '', subcategorias: [], semPreco: false, semFoto: false };

describe('o preço de locação', () => {
  it('é a compra vezes o fator, com 2 casas', () => {
    expect(precoDeLocacao({ preco_compra: 659.9, fator_locacao_pct: 12 })).toBe(79.19);
    expect(precoDeLocacao({ preco_compra: 25, fator_locacao_pct: FATOR_DE_LOCACAO_PADRAO })).toBe(3.75);
  });
  it('sem preço (ou fator inválido) é null, nunca 0', () => {
    expect(precoDeLocacao({ preco_compra: null, fator_locacao_pct: 15 })).toBeNull();
    expect(precoDeLocacao({ preco_compra: 0, fator_locacao_pct: 15 })).toBeNull();
    expect(precoDeLocacao({ preco_compra: 10, fator_locacao_pct: 0 })).toBeNull();
    // resultado que arredondaria para 0 vira o mínimo de R$ 0,01
    expect(precoDeLocacao({ preco_compra: 0.01, fator_locacao_pct: 12 })).toBe(0.01);
  });
});

describe('os rótulos da tela', () => {
  it('reais com o espaço comum, fator com vírgula e quantidade com traço quando vazia', () => {
    expect(reais(79.19)).toBe('R$ 79,19');
    expect(rotuloDoFator(12)).toBe('12%');
    expect(rotuloDoFator(12.5)).toBe('12,5%');
    expect(rotuloDaQuantidade(40)).toBe('40 un.');
    expect(rotuloDaQuantidade(null)).toBe('—');
  });
});

describe('agrupar o acervo', () => {
  it('segue a ordem das subcategorias, depois as livres; itens por nome', () => {
    const grupos = agruparAcervo([
      item({ id: '1', nome: 'Garfo', subcategoria: 'Talheres' }),
      item({ id: '2', nome: 'Vaso', subcategoria: 'Decoração' }),
      item({ id: '3', nome: 'Bandeja', subcategoria: 'Bandejas e Salvinhas' }),
      item({ id: '4', nome: 'Faca', subcategoria: 'Talheres' }),
      item({ id: '5', nome: 'Sem grupo', subcategoria: '' }),
    ]);
    expect(grupos.map((g) => g.subcategoria)).toEqual(['Bandejas e Salvinhas', 'Talheres', 'Decoração', 'Sem subcategoria']);
    expect(grupos[1].itens.map((i) => i.nome)).toEqual(['Faca', 'Garfo']);
    expect(SUBCATEGORIAS_ACERVO.indexOf('Bandejas e Salvinhas')).toBeLessThan(SUBCATEGORIAS_ACERVO.indexOf('Talheres'));
  });
});

describe('filtrar o acervo', () => {
  const lista = [
    item({ id: '1', nome: 'Taça martini', subcategoria: 'Copos e Taças', preco_compra: null, foto_caminho: 'a.jpg' }),
    item({ id: '2', nome: 'Prato raso', preco_compra: 5, foto_caminho: null, medidas: '27 cm' }),
    item({ id: '3', nome: 'Garfo', preco_compra: 3, foto_caminho: 'g.jpg', subcategoria: 'Talheres' }),
  ];
  it('busca sem acento e sem maiúscula, também nas medidas', () => {
    expect(filtrarAcervo(lista, { ...vazio, busca: 'taca' }).map((i) => i.id)).toEqual(['1']);
    expect(filtrarAcervo(lista, { ...vazio, busca: '27 CM' }).map((i) => i.id)).toEqual(['2']);
  });
  it('sem preço e sem foto; as marcas combinam (E)', () => {
    expect(filtrarAcervo(lista, { ...vazio, semPreco: true }).map((i) => i.id)).toEqual(['1']);
    expect(filtrarAcervo(lista, { ...vazio, semFoto: true }).map((i) => i.id)).toEqual(['2']);
    expect(filtrarAcervo(lista, { ...vazio, semPreco: true, semFoto: true })).toEqual([]);
  });
  it('subcategorias vazias = todas', () => {
    expect(filtrarAcervo(lista, vazio)).toHaveLength(3);
    expect(filtrarAcervo(lista, { ...vazio, subcategorias: ['Copos e Taças'] }).map((i) => i.id)).toEqual(['1']);
  });
});

describe('validar o acervo', () => {
  const ok = { nome: 'Garfo', subcategoria: 'Talheres', preco_compra: 10, fator_locacao_pct: 15, quantidade: 4 };
  it('aceita dados completos e preço vazio', () => {
    expect(validarAcervo(ok)).toEqual([]);
    expect(validarAcervo({ ...ok, preco_compra: null })).toEqual([]);
  });
  it('recusa com as mensagens novas', () => {
    expect(validarAcervo({ ...ok, nome: ' ' })).toContain('Informe o nome.');
    expect(validarAcervo({ ...ok, quantidade: 1_000_000 })).toEqual([]);
    expect(validarAcervo({ ...ok, quantidade: 1_000_001 })).toContain('A quantidade pode ir até 1.000.000.');
    expect(validarAcervo({ ...ok, subcategoria: '' })).toContain('Escolha a subcategoria.');
    expect(validarAcervo({ ...ok, fator_locacao_pct: 0 })).toContain('O fator de locação precisa ser maior que zero.');
    expect(validarAcervo({ ...ok, preco_compra: -1 })).toContain('O preço precisa ser maior que zero.');
    expect(validarAcervo({ ...ok, quantidade: -1 })).toContain('A quantidade não pode ser negativa.');
  });
  it('a quantidade é um número inteiro (a coluna do banco é integer)', () => {
    expect(validarAcervo({ ...ok, quantidade: 2.5 })).toEqual(['A quantidade precisa ser um número inteiro.']);
    expect(validarAcervo({ ...ok, quantidade: 0 })).toEqual([]);
    expect(validarAcervo({ ...ok, quantidade: null })).toEqual([]);
    // Negativa e quebrada: só a mensagem de negativa.
    expect(validarAcervo({ ...ok, quantidade: -1.5 })).toEqual(['A quantidade não pode ser negativa.']);
  });
  it('diâmetro e volume: vazios valem; o que vier precisa ser maior que zero', () => {
    expect(validarAcervo({ ...ok, diametro_cm: null, volume_l: null })).toEqual([]);
    expect(validarAcervo({ ...ok, diametro_cm: 27.5, volume_l: 0.35 })).toEqual([]);
    expect(validarAcervo({ ...ok, diametro_cm: 0 })).toEqual(['O diâmetro precisa ser maior que zero.']);
    expect(validarAcervo({ ...ok, volume_l: NaN })).toEqual(['O volume precisa ser maior que zero.']);
  });
  it('NaN de uma leitura ruim cai na mesma mensagem do campo', () => {
    expect(validarAcervo({ ...ok, fator_locacao_pct: NaN })).toContain('O fator de locação precisa ser maior que zero.');
    expect(validarAcervo({ ...ok, preco_compra: NaN })).toContain('O preço precisa ser maior que zero.');
    // Letras na quantidade não são "negativa": a mensagem é a do inteiro.
    expect(validarAcervo({ ...ok, quantidade: NaN })).toEqual(['A quantidade precisa ser um número inteiro.']);
    expect(validarAcervo({ ...ok, quantidade: Infinity })).toEqual(['A quantidade precisa ser um número inteiro.']);
  });
});

// Itens comprados (24/11/2026): preço por unidade, categorias, busca e validação.
import { describe, it, expect } from 'vitest';
import {
  CATEGORIAS_ALIMENTO, CATEGORIAS_BEBIDA, SUBCATEGORIAS_SUPRIMENTO, agruparPorCategoria, categoriasDoTipo,
  chaveDeBusca, filtrarItens, lerNumero, precoPorUnidade, rotuloDoPreco, situacaoDoPreco, tipoPelaCategoria,
  validarItem, type ItemComprado,
} from '@/itens/dominio/itens';

const item = (p: Partial<ItemComprado>): ItemComprado => ({
  id: 'x', empresa_id: 'buffet', tipo: 'alimento', codigo: null, nome: 'Item', categoria: 'Secos', subcategoria: null,
  unidade: 'kg', fc: 1, tipo_embalagem: null, preco_embalagem: null, quantidade_embalagem: 1,
  preco_base_fonte: null, preco_base_data: null, marca: null, codigo_barras: null, observacoes: null, ativo: true,
  versao: 1, origem_id: null, origem_versao: null, criado_em: '2026-11-24T00:00:00Z', atualizado_em: '2026-11-24T00:00:00Z',
  ...p,
});

describe('o preço do item', () => {
  it('divide o preço da embalagem pela quantidade; sem preço ou sem quantidade é null', () => {
    expect(precoPorUnidade({ preco_embalagem: 138, quantidade_embalagem: 20 })).toBe(6.9);
    expect(precoPorUnidade({ preco_embalagem: null, quantidade_embalagem: 20 })).toBeNull();
    expect(precoPorUnidade({ preco_embalagem: 138, quantidade_embalagem: 0 })).toBeNull();
  });

  it('a situação: sem preço, preço de base ou preço próprio', () => {
    expect(situacaoDoPreco({ preco_embalagem: null, quantidade_embalagem: 1, preco_base_fonte: null })).toBe('sem');
    expect(situacaoDoPreco({ preco_embalagem: 14.5, quantidade_embalagem: 1, preco_base_fonte: 'Regra 3 (estimativa)' })).toBe('base');
    expect(situacaoDoPreco({ preco_embalagem: 14.5, quantidade_embalagem: 1, preco_base_fonte: null })).toBe('proprio');
  });

  it('o rótulo mostra R$/unidade e o detalhe', () => {
    expect(rotuloDoPreco(item({ preco_embalagem: 14.5, quantidade_embalagem: 1, preco_base_fonte: 'Regra 3', preco_base_data: '2026-10-01' })))
      .toEqual({ principal: 'R$ 14,50/kg', detalhe: 'preço de base' });
    expect(rotuloDoPreco(item({ preco_embalagem: 138, quantidade_embalagem: 20, tipo_embalagem: 'saco' })))
      .toEqual({ principal: 'R$ 6,90/kg', detalhe: 'saco de 20 kg' });
    expect(rotuloDoPreco(item({ preco_embalagem: 138, quantidade_embalagem: 20 })))
      .toEqual({ principal: 'R$ 6,90/kg', detalhe: 'embalagem de 20 kg' });
    expect(rotuloDoPreco(item({ preco_embalagem: 9, quantidade_embalagem: 1.5, unidade: 'L' })).detalhe).toBe('embalagem de 1,5 L');
    expect(rotuloDoPreco(item({ preco_embalagem: null }))).toEqual({ principal: 'sem preço', detalhe: null });
    expect(rotuloDoPreco(item({ preco_embalagem: 10, quantidade_embalagem: 0 }))).toEqual({ principal: 'sem preço', detalhe: null });
  });
});

describe('as categorias', () => {
  it('bebida e alimento se separam pela categoria; suprimento tem as suas subcategorias', () => {
    expect(tipoPelaCategoria('Bebidas com álcool')).toBe('bebida');
    expect(tipoPelaCategoria('Hortifrúti')).toBe('alimento');
    expect(categoriasDoTipo('suprimento')).toEqual(SUBCATEGORIAS_SUPRIMENTO);
    expect(categoriasDoTipo('bebida')).toEqual(CATEGORIAS_BEBIDA);
    expect(categoriasDoTipo('alimento')).toEqual(CATEGORIAS_ALIMENTO);
    for (const b of CATEGORIAS_BEBIDA) expect(CATEGORIAS_ALIMENTO).not.toContain(b);
  });
});

describe('a busca e o filtro', () => {
  const itens = [
    item({ id: '1', nome: 'Limão siciliano', codigo: 'HF001', preco_embalagem: 8, quantidade_embalagem: 1 }),
    item({ id: '2', nome: 'Alho', codigo: 'HF002', preco_embalagem: 30, quantidade_embalagem: 1, preco_base_fonte: 'Regra 3' }),
    item({ id: '3', nome: 'Arroz', codigo: null, preco_embalagem: null }),
  ];

  it('chaveDeBusca tira acento, caixa e espaço sobrando', () => {
    expect(chaveDeBusca('  Limão   Siciliano ')).toBe('limao siciliano');
  });

  it('acha pelo nome sem acento e pelo código', () => {
    const f = { busca: '', categorias: [], precos: [] };
    expect(filtrarItens(itens, { ...f, busca: 'limao' }).map((i) => i.id)).toEqual(['1']);
    expect(filtrarItens(itens, { ...f, busca: 'hf002' }).map((i) => i.id)).toEqual(['2']);
  });

  it('filtra por situação do preço e, com listas vazias, traz tudo', () => {
    expect(filtrarItens(itens, { busca: '', categorias: [], precos: ['sem'] }).map((i) => i.id)).toEqual(['3']);
    expect(filtrarItens(itens, { busca: '', categorias: [], precos: ['base'] }).map((i) => i.id)).toEqual(['2']);
    expect(filtrarItens(itens, { busca: '', categorias: [], precos: [] })).toHaveLength(3);
    expect(filtrarItens(itens, { busca: '', categorias: ['Secos'], precos: [] })).toHaveLength(3);
    expect(filtrarItens(itens, { busca: '', categorias: ['Aves'], precos: [] })).toHaveLength(0);
  });

  it('agrupa por categoria em ordem alfabética, itens por nome; categoria vazia vira "Sem categoria"', () => {
    const g = agruparPorCategoria([
      item({ id: 'a', nome: 'Zebu', categoria: 'Bovinos' }),
      item({ id: 'b', nome: 'Alcatra', categoria: 'Bovinos' }),
      item({ id: 'c', nome: 'Água', categoria: 'Álcool' }),
      item({ id: 'd', nome: 'Sem nada', categoria: '' }),
    ]);
    expect(g.map((x) => x.categoria)).toEqual(['Álcool', 'Bovinos', 'Sem categoria']);
    expect(g[1].itens.map((i) => i.id)).toEqual(['b', 'a']);
  });
});

describe('a validação', () => {
  it('recusa nome vazio, quantidade, preço e FC inválidos', () => {
    expect(validarItem({ nome: '  ' })).toContain('Informe o nome.'); // TEXTO NOVO
    expect(validarItem({ nome: 'A', quantidade_embalagem: 0 })).toContain('A quantidade na embalagem precisa ser maior que zero.'); // TEXTO NOVO
    expect(validarItem({ nome: 'A', preco_embalagem: -1 })).toContain('O preço precisa ser maior que zero.'); // TEXTO NOVO
    expect(validarItem({ nome: 'A', tipo: 'suprimento', fc: 1.2 })).toContain('Suprimento não tem fator de correção.'); // TEXTO NOVO
    expect(validarItem({ nome: 'A', fc: 0 })).toContain('O fator de correção precisa ser maior que zero.'); // TEXTO NOVO
  });

  it('item correto, sem preço e sem FC, passa', () => {
    expect(validarItem({ nome: 'Arroz', tipo: 'alimento', quantidade_embalagem: 1, preco_embalagem: null, fc: null })).toEqual([]);
  });
});

describe('ler número digitado', () => {
  it('aceita vírgula, R$ e milhar; o resto é null', () => {
    expect(lerNumero('1,35')).toBe(1.35);
    expect(lerNumero('R$ 14,50')).toBe(14.5);
    expect(lerNumero('R$ 1.234,50')).toBe(1234.5);
    expect(lerNumero('0.250')).toBe(0.25);
    expect(lerNumero('0,250')).toBe(0.25);
    expect(lerNumero('1.234')).toBe(1234);
    expect(lerNumero('')).toBeNull();
    expect(lerNumero('abc')).toBeNull();
  });
});

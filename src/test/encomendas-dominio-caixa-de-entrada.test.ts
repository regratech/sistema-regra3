import { describe, expect, it } from 'vitest';
import {
  avisosParaOBuffet,
  caixaGuardada,
  comAtualizado,
  comItemNovo,
  comLidas,
  linkDoItem,
  MAXIMO_DE_AVISOS,
  MAXIMO_DE_LIDAS,
  MAXIMO_NA_CAIXA,
  tituloDoItem,
  type AvisoDaPlataforma,
  type ItemDoBuffet,
} from '@/encomendas/dominio/caixa-de-entrada';

const item = (n: number, mais: Partial<ItemDoBuffet> = {}): ItemDoBuffet => ({ id: `i${n}`, tipo: 'pedido-novo', em: '2026-11-09T10:00:00.000Z', pedidoId: `p${n}`, numero: n, ...mais });

describe('caixa de entrada: os itens do buffet', () => {
  it('os títulos sugeridos no desenho', () => {
    expect(tituloDoItem(item(5401))).toBe('Encomenda nova #5401');
    expect(tituloDoItem(item(5402, { tipo: 'pedido-cancelado' }))).toBe('Encomenda #5402 cancelada');
    expect(tituloDoItem({ id: 'x', tipo: 'produto-esgotado', em: '', produtoId: 'beef', produto: 'Beef Wellington' })).toBe('Beef Wellington esgotou');
  });

  it('cada item leva à encomenda ou ao produto no ADM', () => {
    expect(linkDoItem(item(5401, { pedidoId: 'abc' }))).toBe('/encomendas/pedidos/abc');
    expect(linkDoItem(item(5401, { tipo: 'pedido-cancelado', pedidoId: 'a b' }))).toBe('/encomendas/pedidos/a%20b');
    expect(linkDoItem({ id: 'x', tipo: 'produto-esgotado', em: '', produtoId: 'beef', produto: 'Beef' })).toBe('/encomendas/produtos/beef');
  });

  it('o mais novo vem primeiro e a caixa guarda no máximo os últimos 200', () => {
    let caixa = caixaGuardada(null);
    expect(caixa).toEqual({ itens: [], lidas: [] });
    for (let n = 1; n <= MAXIMO_NA_CAIXA + 5; n++) caixa = comItemNovo(caixa, item(n));
    expect(caixa.itens).toHaveLength(MAXIMO_NA_CAIXA);
    expect(caixa.itens[0].id).toBe(`i${MAXIMO_NA_CAIXA + 5}`);
    expect(caixa.itens.at(-1)!.id).toBe('i6');
  });

  it('um texto guardado estragado vale como caixa vazia', () => {
    expect(caixaGuardada('não é json')).toEqual({ itens: [], lidas: [] });
    expect(caixaGuardada('{"itens":3}')).toEqual({ itens: [], lidas: [] });
  });

  it('as lidas: sem repetir, as mais novas primeiro, até o máximo', () => {
    let caixa = comLidas(caixaGuardada(null), ['a', 'b'], ['a', 'b', 'c']);
    caixa = comLidas(caixa, ['b', 'c'], ['a', 'b', 'c']);
    expect(caixa.lidas).toEqual(['b', 'c', 'a']);
    const muitas = Array.from({ length: MAXIMO_DE_LIDAS + 10 }, (_, i) => `x${i}`);
    expect(comLidas(caixa, muitas, muitas).lidas.length).toBeGreaterThanOrEqual(MAXIMO_DE_LIDAS);
    expect(comLidas(caixa, muitas, []).lidas).toHaveLength(MAXIMO_DE_LIDAS);
  });

  it('o limite nunca tira a marca de um item que ainda está na caixa (10/11/2026): saem só as dos que já saíram', () => {
    // "antigo" foi lido primeiro e continua na caixa; depois, muitas marcas de itens que já não estão nela
    let caixa = comLidas(caixaGuardada(null), ['antigo'], ['antigo']);
    const fora = Array.from({ length: MAXIMO_DE_LIDAS + 50 }, (_, i) => `fora${i}`);
    caixa = { ...caixa, lidas: [...fora, ...caixa.lidas] };
    const naCaixa = ['antigo', 'novo', ...Array.from({ length: MAXIMO_DE_LIDAS - 2 }, (_, i) => `presente${i}`)];
    caixa = comLidas(caixa, ['novo', ...naCaixa.slice(2)], naCaixa);
    expect(caixa.lidas).toContain('antigo');
    expect(caixa.lidas).toContain('novo');
    expect(naCaixa.every((id) => caixa.lidas.includes(id))).toBe(true);
    expect(caixa.lidas).toHaveLength(MAXIMO_DE_LIDAS);
    // mais itens na caixa do que o limite: nenhuma marca deles sai
    const muitos = Array.from({ length: MAXIMO_DE_LIDAS + 20 }, (_, i) => `m${i}`);
    expect(comLidas(caixaGuardada(null), muitos, muitos).lidas).toHaveLength(MAXIMO_DE_LIDAS + 20);
  });

  it('"Atualizado" também marca como lido sem tirar as marcas dos que estão na caixa', () => {
    const fora = Array.from({ length: MAXIMO_DE_LIDAS }, (_, i) => `fora${i}`);
    const caixa = { itens: [], lidas: [...fora, 'lido-na-caixa'] };
    const nova = comAtualizado(caixa, 'aviso', ['lido-na-caixa', 'aviso']);
    expect(nova.lidas.slice(0, 1)).toEqual(['aviso']);
    expect(nova.lidas).toContain('lido-na-caixa');
    expect(nova.atualizados).toEqual(['aviso']);
  });
});

describe('caixa de entrada: os avisos da plataforma', () => {
  const aviso = (id: string, para?: string[]): AvisoDaPlataforma => ({ id, tipo: 'aviso', titulo: id, texto: '', em: '2026-11-09T10:00:00.000Z', ...(para && { para }) });

  it('sem `para`, vale para todos os buffets; com `para`, só para os da lista', () => {
    const avisos = [aviso('todos'), aviso('so-b', ['b']), aviso('so-c', ['c'])];
    expect(avisosParaOBuffet(avisos, 'b').map((a) => a.id)).toEqual(['todos', 'so-b']);
  });

  it('o limite dos avisos guardados', () => {
    expect(MAXIMO_DE_AVISOS).toBe(200);
  });
});

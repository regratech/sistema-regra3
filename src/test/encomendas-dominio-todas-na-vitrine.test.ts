import { describe, expect, it } from 'vitest';
import {
  alternarDestaque,
  comoMostrarTodasDe,
  destaquesDe,
  destaquesGuardaveis,
  errosDeComoMostrarTodas,
  MENSAGEM_DESTAQUE_INVALIDO,
  MENSAGEM_LIMITE_DE_DESTAQUES,
  primeirosDaCategoria,
} from '@/encomendas/dominio/todas-na-vitrine';

const p = (id: string, categoria = 'Tortas') => ({ id, categoria });

describe('como mostrar os produtos em "Todas"', () => {
  it('sem nada guardado (as lojas de antes) ou com algo estranho: com "Ver todas", como era', () => {
    expect(comoMostrarTodasDe(undefined)).toBe('com-ver-todas');
    expect(comoMostrarTodasDe('outro')).toBe('com-ver-todas');
    expect(comoMostrarTodasDe('cardapio-completo')).toBe('cardapio-completo');
  });

  it('o servidor só aceita as duas opções (sem o campo, nada a conferir)', () => {
    expect(errosDeComoMostrarTodas(undefined)).toEqual([]);
    expect(errosDeComoMostrarTodas('com-ver-todas')).toEqual([]);
    expect(errosDeComoMostrarTodas('cardapio-completo')).toEqual([]);
    expect(errosDeComoMostrarTodas('tudo')).toHaveLength(1);
    expect(errosDeComoMostrarTodas(3)).toHaveLength(1);
  });
});

describe('destaques na categoria', () => {
  it('a leitura fica só com os textos, sem repetir', () => {
    expect(destaquesDe(undefined)).toEqual([]);
    expect(destaquesDe('a')).toEqual([]);
    expect(destaquesDe(['a', 3, 'b', 'a'])).toEqual(['a', 'b']);
  });

  it('os primeiros da categoria: os destaques na ordem escolhida e depois os outros na ordem de sempre', () => {
    const itens = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => p(id));
    expect(primeirosDaCategoria(itens, [], 4).map((x) => x.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(primeirosDaCategoria(itens, ['f', 'c'], 4).map((x) => x.id)).toEqual(['f', 'c', 'a', 'b']);
    // destaque que não está entre os itens (fora da vitrine, de outra categoria, que a busca tirou) não conta
    expect(primeirosDaCategoria(itens, ['z', 'e'], 4).map((x) => x.id)).toEqual(['e', 'a', 'b', 'c']);
    expect(primeirosDaCategoria(itens.slice(0, 2), ['b'], 4).map((x) => x.id)).toEqual(['b', 'a']);
  });

  it('alternar: marca no fim da lista, desmarca, e recusa o quinto da mesma categoria', () => {
    const produtos = [p('a'), p('b'), p('c'), p('d'), p('e'), p('s', 'Saladas')];
    expect(alternarDestaque([], 'a', produtos)).toEqual(['a']);
    expect(alternarDestaque(['a', 'b'], 'a', produtos)).toEqual(['b']);
    expect(alternarDestaque(['a', 'b', 'c', 'd'], 'e', produtos)).toBeNull();
    expect(alternarDestaque(['a', 'b', 'c', 'd'], 's', produtos)).toEqual(['a', 'b', 'c', 'd', 's']);
  });

  it('gravar: no máximo 4 por categoria, só produtos que existem; os que saíram do catálogo somem sem travar', () => {
    const produtos = [p('a'), p('b'), p('c'), p('d'), p('e'), p('s', 'Saladas')];
    expect(destaquesGuardaveis(undefined, [], produtos)).toEqual({ erros: [], destaques: undefined });
    expect(destaquesGuardaveis(['a', 's'], [], produtos)).toEqual({ erros: [], destaques: ['a', 's'] });
    expect(destaquesGuardaveis(['a', 'b', 'c', 'd', 'e'], [], produtos).erros).toEqual([MENSAGEM_LIMITE_DE_DESTAQUES]);
    expect(destaquesGuardaveis(['a', 'zzz'], [], produtos).erros).toEqual([MENSAGEM_DESTAQUE_INVALIDO]);
    expect(destaquesGuardaveis('a', [], produtos).erros).toEqual([MENSAGEM_DESTAQUE_INVALIDO]);
    expect(destaquesGuardaveis(['a', 'a'], [], produtos).erros).toEqual([MENSAGEM_DESTAQUE_INVALIDO]);
    expect(destaquesGuardaveis([3], [], produtos).erros).toEqual([MENSAGEM_DESTAQUE_INVALIDO]);
    // um produto já guardado que foi apagado: sai da lista, e o resto da configuração grava
    expect(destaquesGuardaveis(['a', 'velho'], ['a', 'velho'], produtos)).toEqual({ erros: [], destaques: ['a'] });
  });

  it('uma categoria que ficou com mais de 4 (um produto mudou de categoria) não trava a gravação de outra coisa', () => {
    const produtos = [p('a'), p('b'), p('c'), p('d'), p('e')];
    const guardados = ['a', 'b', 'c', 'd', 'e'];
    expect(destaquesGuardaveis(guardados, guardados, produtos).erros).toEqual([]);
    // mas pôr mais um nela é recusado
    expect(destaquesGuardaveis([...guardados.slice(0, 4), 'e'], ['a', 'b', 'c', 'd'], produtos).erros).toEqual([MENSAGEM_LIMITE_DE_DESTAQUES]);
  });
});

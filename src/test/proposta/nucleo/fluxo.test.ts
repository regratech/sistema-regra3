import { describe, expect, it } from 'vitest';
import { paginarFluxo, type BlocoDoFluxo } from '@/proposta/nucleo/fluxo';

const bloco = (conteudo: string, altura: number, juntoComProximo = false): BlocoDoFluxo<string> => ({ conteudo, altura, juntoComProximo });
const nomes = (paginas: BlocoDoFluxo<string>[][]) => paginas.map((pagina) => pagina.map((b) => b.conteudo));

describe('paginarFluxo', () => {
  it('põe os blocos um embaixo do outro e passa para a página seguinte quando não cabem', () => {
    expect(nomes(paginarFluxo([bloco('a', 40), bloco('b', 40), bloco('c', 40), bloco('d', 10)], 100))).toEqual([['a', 'b'], ['c', 'd']]);
    expect(nomes(paginarFluxo([bloco('a', 50), bloco('b', 50)], 100))).toEqual([['a', 'b']]);
    expect(paginarFluxo([], 100)).toEqual([]);
  });

  it('um título nunca termina a página: vai com o bloco seguinte', () => {
    // O título cabe no fim da página 1, mas o item não: os dois vão para a página 2
    expect(nomes(paginarFluxo([bloco('a', 80), bloco('Título', 10, true), bloco('item', 20)], 100))).toEqual([['a'], ['Título', 'item']]);
    // Títulos em sequência (momento e parte) grudam todos no primeiro item
    expect(nomes(paginarFluxo([bloco('a', 75), bloco('Momento', 10, true), bloco('Parte', 10, true), bloco('item', 10)], 100))).toEqual([
      ['a'],
      ['Momento', 'Parte', 'item'],
    ]);
  });

  it('um bloco maior que a página fica numa página só, sem quebrar por dentro', () => {
    expect(nomes(paginarFluxo([bloco('a', 30), bloco('grande', 150), bloco('b', 30)], 100))).toEqual([['a'], ['grande'], ['b']]);
    // Um título com o seu seguinte, maiores que a página, também
    expect(nomes(paginarFluxo([bloco('Título', 10, true), bloco('grande', 150)], 100))).toEqual([['Título', 'grande']]);
  });

  it('devolve os próprios blocos, na ordem, com a altura de cada um', () => {
    const paginas = paginarFluxo([bloco('a', 60), bloco('b', 60)], 100);
    expect(paginas).toEqual([[{ conteudo: 'a', altura: 60, juntoComProximo: false }], [{ conteudo: 'b', altura: 60, juntoComProximo: false }]]);
  });
});

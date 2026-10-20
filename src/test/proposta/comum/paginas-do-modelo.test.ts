import { describe, expect, it } from 'vitest';
import type { DadosProposta } from '@/proposta/nucleo/dados';
import type { ManifestoModelo, PaginaDaProposta, TipoPagina } from '@/proposta/modelos/tipos';
import { paginaDesligada, semAsDesligadas } from '@/proposta/modelos/comum/paginas-do-modelo';

/** Só o que estas funções leem do manifesto: as páginas que o modelo deixa desativar. */
const manifesto = (mudar: Partial<ManifestoModelo> = {}): ManifestoModelo => ({ opcionais: ['capa', 'adicionais'], ...mudar }) as ManifestoModelo;

/** Só o que estas funções leem dos dados: as páginas desativadas. */
const dados = (mudar: Partial<DadosProposta> = {}): DadosProposta => ({ textos: {}, fotos: {}, ...mudar }) as DadosProposta;

const pagina = (chave: string, tipo: TipoPagina, tipos?: TipoPagina[]): PaginaDaProposta => ({ chave, tipo, titulo: chave, tipos, conteudo: null });

describe('paginaDesligada', () => {
  it('só está desativada a página que o modelo deixa desativar e que a equipe desativou', () => {
    const d = dados({ desligadas: ['capa', 'evento'] });
    expect(paginaDesligada(manifesto(), d, 'capa')).toBe(true);
    // O modelo deixa, mas a equipe não desativou
    expect(paginaDesligada(manifesto(), d, 'adicionais')).toBe(false);
    // A equipe desativou (noutro modelo), mas este modelo não deixa: a página fica
    expect(paginaDesligada(manifesto(), d, 'evento')).toBe(false);
    expect(paginaDesligada(manifesto({ opcionais: [] }), d, 'capa')).toBe(false);
  });

  it('sem a lista das desativadas nos dados, nenhuma página está desativada', () => {
    expect(paginaDesligada(manifesto(), dados(), 'capa')).toBe(false);
    expect(paginaDesligada(manifesto(), dados({ desligadas: [] }), 'capa')).toBe(false);
  });
});

describe('semAsDesligadas', () => {
  const lista = [pagina('capa', 'capa'), pagina('evento', 'evento'), pagina('adicionais-1', 'adicionais'), pagina('adicionais-2', 'adicionais'), pagina('sobreNos', 'sobreNos')];
  const chaves = (paginas: PaginaDaProposta[]) => paginas.map((uma) => uma.chave);

  it('tira todas as páginas do tipo desativado e mantém as outras na mesma ordem', () => {
    expect(chaves(semAsDesligadas(manifesto(), dados({ desligadas: ['adicionais'] }), lista))).toEqual(['capa', 'evento', 'sobreNos']);
    expect(chaves(semAsDesligadas(manifesto(), dados({ desligadas: ['capa', 'adicionais'] }), lista))).toEqual(['evento', 'sobreNos']);
  });

  it('sem nada desativado, devolve todas; ativar de novo traz a página de volta', () => {
    expect(chaves(semAsDesligadas(manifesto(), dados(), lista))).toEqual(chaves(lista));
    expect(chaves(semAsDesligadas(manifesto(), dados({ desligadas: [] }), lista))).toEqual(chaves(lista));
  });

  it('a página que o modelo não deixa desativar fica, mesmo na lista das desativadas', () => {
    expect(chaves(semAsDesligadas(manifesto(), dados({ desligadas: ['evento', 'sobreNos', 'cardapio'] }), lista))).toEqual(chaves(lista));
  });

  it('uma folha com vários tipos (a carta) fica, mesmo que o tipo dela esteja desativado', () => {
    const daCarta = [pagina('capa', 'capa'), pagina('pagina-2', 'adicionais', ['adicionais', 'investimento'])];
    expect(chaves(semAsDesligadas(manifesto(), dados({ desligadas: ['capa', 'adicionais'] }), daCarta))).toEqual(['pagina-2']);
  });

  it('não muda a lista recebida', () => {
    const copia = [...lista];
    semAsDesligadas(manifesto(), dados({ desligadas: ['capa'] }), lista);
    expect(lista).toEqual(copia);
  });
});

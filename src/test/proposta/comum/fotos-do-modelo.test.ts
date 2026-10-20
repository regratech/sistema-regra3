import { describe, expect, it } from 'vitest';
import type { DadosProposta } from '@/proposta/nucleo/dados';
import { fotoPeloNome, fotosDoModeloNaProposta, fotosPorTitulo, simples, temPalavra, type FotoDeSecao, type FotosDoModelo } from '@/proposta/modelos/comum/fotos-do-modelo';

/** As fotos das páginas de cardápio do Modelo 01, com as mesmas palavras e na mesma ordem (só o endereço é de teste). */
const CARDAPIO: FotoDeSecao[] = [
  { pagina: 'Bebidas', palavras: ['bebida'], foto: 'bebidas.jpg' },
  { pagina: 'Coquetel volante', palavras: ['coquetel'], foto: 'coquetel.jpg' },
  { pagina: 'Jantar franco-americano', palavras: ['jantar', 'almoco'], foto: 'jantar.jpg' },
  { pagina: 'Sobremesa', palavras: ['sobremesa', 'doce'], foto: 'sobremesa.jpg' },
  { pagina: 'Lanche da madrugada', palavras: ['lanche', 'madrugada'], foto: 'lanche.jpg' },
  { pagina: 'Mesa de saída', palavras: ['mesa de saida'], foto: 'mesa.jpg' },
];

describe('fotosPorTitulo', () => {
  it('liga o título à foto pelo nome, sem olhar acento nem maiúsculas, na ordem dos títulos', () => {
    expect(fotosPorTitulo(['MESA DE SAÍDA', 'Almoço', 'bebidas', 'Lanche da Madrugada'], CARDAPIO)).toEqual([
      'mesa.jpg',
      'jantar.jpg',
      'bebidas.jpg',
      'lanche.jpg',
    ]);
  });

  it('"Doces finos" recebe a foto da Sobremesa', () => {
    expect(fotosPorTitulo(['Doces finos'], CARDAPIO)).toEqual(['sobremesa.jpg']);
    expect(fotosPorTitulo(['Doces'], CARDAPIO)).toEqual(['sobremesa.jpg']);
  });

  it('o título sem foto pelo nome recebe, em ordem, as fotos que ninguém pegou pelo nome (decisão da dona de 02/10/2026: as fotos do modelo continuam preenchendo)', () => {
    // Bebidas e Jantar têm dono; as livres, em ordem, são Coquetel, Sobremesa, Lanche e Mesa de saída
    expect(fotosPorTitulo(['Ilha de massas', 'Jantar', 'Estação de risotos', 'Bebidas'], CARDAPIO)).toEqual([
      'coquetel.jpg',
      'jantar.jpg',
      'sobremesa.jpg',
      'bebidas.jpg',
    ]);
    // A foto que um título posterior pega pelo nome não é dada antes a um título sem nome
    expect(fotosPorTitulo(['Ilha de massas', 'Bebidas'], CARDAPIO)).toEqual(['coquetel.jpg', 'bebidas.jpg']);
    expect(fotosPorTitulo(['Ilha de massas'], CARDAPIO)).toEqual(['bebidas.jpg']);
  });

  it('dois títulos com o mesmo nome de foto ficam os dois com ela', () => {
    expect(fotosPorTitulo(['Jantar', 'Almoço', 'Sobremesa', 'Doces'], CARDAPIO)).toEqual(['jantar.jpg', 'jantar.jpg', 'sobremesa.jpg', 'sobremesa.jpg']);
  });

  it('com mais títulos sem nome do que fotos, os que sobram ficam sem foto (null); sem fotos ou sem títulos, nada', () => {
    const duas = CARDAPIO.slice(0, 2);
    expect(fotosPorTitulo(['Ilha de massas', 'Estação de risotos', 'Mesa de frios'], duas)).toEqual(['bebidas.jpg', 'coquetel.jpg', null]);
    // A foto pega pelo nome não sobra para os outros
    expect(fotosPorTitulo(['Bebidas', 'Ilha de massas', 'Estação de risotos'], duas)).toEqual(['bebidas.jpg', 'coquetel.jpg', null]);
    expect(fotosPorTitulo(['Ilha de massas'], [])).toEqual([null]);
    expect(fotosPorTitulo([], CARDAPIO)).toEqual([]);
  });
});

describe('simples, temPalavra e fotoPeloNome', () => {
  it('simples: minúsculas e sem acento', () => {
    expect(simples('MESA DE SAÍDA')).toBe('mesa de saida');
    expect(simples('Ilha Gastronômica')).toBe('ilha gastronomica');
    expect(simples('')).toBe('');
  });

  it('temPalavra: uma das palavras dentro do título, sem olhar acento nem maiúsculas', () => {
    expect(temPalavra('Ilha Gastronômica', ['ilha'])).toBe(true);
    expect(temPalavra('Almoço', ['jantar', 'almoco'])).toBe(true);
    expect(temPalavra('Doces finos', ['sobremesa', 'doce'])).toBe(true);
    expect(temPalavra('Estação de risotos', ['jantar', 'almoco'])).toBe(false);
    expect(temPalavra('Jantar', [])).toBe(false);
  });

  it('fotoPeloNome: a foto cuja palavra está no título; a primeira da lista quando duas batem; null sem nome parecido', () => {
    expect(fotoPeloNome('Lanche da Madrugada', CARDAPIO)).toBe('lanche.jpg');
    expect(fotoPeloNome('Doces', CARDAPIO)).toBe('sobremesa.jpg');
    // "Jantar e bebidas" tem as duas palavras: fica com a primeira foto da lista (Bebidas vem antes de Jantar)
    expect(fotoPeloNome('Jantar e bebidas', CARDAPIO)).toBe('bebidas.jpg');
    expect(fotoPeloNome('Ilha de massas', CARDAPIO)).toBeNull();
    expect(fotoPeloNome('Jantar', [])).toBeNull();
  });
});

describe('fotosDoModeloNaProposta', () => {
  const FOTOS: FotosDoModelo = {
    espacos: { capa: 'capa.jpg', evento: 'evento.jpg' },
    cardapio: CARDAPIO.slice(0, 3),
    adicionais: [{ pagina: 'Ilha gastronômica', palavras: ['ilha'], foto: 'ilha.jpg' }],
  };
  /** Só o que a função lê da proposta: os títulos dos momentos e dos adicionais. */
  const dados = (momentos: [string, string][], adicionais: [string, string][] | null): DadosProposta =>
    ({
      momentos: momentos.map(([id, titulo]) => ({ id, titulo })),
      adicionais: adicionais && { abertura: '', itens: adicionais.map(([id, titulo]) => ({ id, titulo })) },
    }) as unknown as DadosProposta;

  it('devolve a foto de cada espaço pelo nome do campo do editor', () => {
    const porCampo = fotosDoModeloNaProposta(
      FOTOS,
      dados(
        [
          ['m1', 'Jantar'],
          ['m2', 'Ilha de massas'],
        ],
        [['a1', 'Ilha gastronômica']],
      ),
    );
    // "Ilha de massas" (m2) não tem foto com o nome: recebe a primeira que sobrou (Bebidas)
    expect(porCampo).toEqual({
      'foto.capa': 'capa.jpg',
      'foto.evento': 'evento.jpg',
      'momento.m1.foto.0': 'jantar.jpg',
      'momento.m2.foto.0': 'bebidas.jpg',
      'adicional.a1.foto': 'ilha.jpg',
    });
  });

  it('quem fica sem foto não entra; sem adicionais na proposta, só os espaços e os momentos', () => {
    const porCampo = fotosDoModeloNaProposta(
      FOTOS,
      dados(
        [
          ['m1', 'Estação 1'],
          ['m2', 'Estação 2'],
          ['m3', 'Estação 3'],
          ['m4', 'Estação 4'],
        ],
        null,
      ),
    );
    // Nenhuma "Estação" tem nome de foto: as três fotos do cardápio vão para as três primeiras, na ordem; a 4ª fica sem.
    // Sem adicionais na proposta, a foto de adicional do modelo não entra em campo nenhum (não há mais adicionais de exemplo, 06/10/2026)
    expect(Object.keys(porCampo)).toEqual(['foto.capa', 'foto.evento', 'momento.m1.foto.0', 'momento.m2.foto.0', 'momento.m3.foto.0']);
    expect(Object.keys(porCampo).some((chave) => chave.startsWith('adicion'))).toBe(false);
    expect([porCampo['momento.m1.foto.0'], porCampo['momento.m2.foto.0'], porCampo['momento.m3.foto.0']]).toEqual(['bebidas.jpg', 'coquetel.jpg', 'jantar.jpg']);

    // Dois adicionais para uma foto só: o que tem o nome dela ("ilha") a recebe e nada sobra para o outro
    const comAdicionais = fotosDoModeloNaProposta(
      FOTOS,
      dados(
        [],
        [
          ['a1', 'Ilha de queijos'],
          ['a2', 'Carrinho de pipoca'],
        ],
      ),
    );
    expect(comAdicionais['adicional.a1.foto']).toBe('ilha.jpg');
    expect(comAdicionais).not.toHaveProperty('adicional.a2.foto');
    // Com a ordem trocada, a foto continua com a Ilha
    const trocados = fotosDoModeloNaProposta(
      FOTOS,
      dados(
        [],
        [
          ['a1', 'Carrinho de pipoca'],
          ['a2', 'Ilha de queijos'],
        ],
      ),
    );
    expect(trocados).not.toHaveProperty('adicional.a1.foto');
    expect(trocados['adicional.a2.foto']).toBe('ilha.jpg');
  });
});

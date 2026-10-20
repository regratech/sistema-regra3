import { describe, expect, it } from 'vitest';
import { corMaisClara, corMaisEscura, PALETAS } from '@/proposta/modelos/comum/paletas';

describe('paletas de cores', () => {
  it('são as 4 do protótipo aprovado: fundo, texto e destaque', () => {
    expect(PALETAS.map((paleta) => [paleta.nome, paleta.fundo, paleta.texto, paleta.destaque])).toEqual([
      ['Marfim e dourado', '#fbf7ef', '#2b2620', '#a87a2a'],
      ['Preto e dourado', '#15161a', '#efe9dc', '#d4a94f'],
      ['Verde oliva', '#f4f3ea', '#26301f', '#5e6f3a'],
      ['Vinho', '#fbf4f1', '#2e1b1c', '#8a2f3b'],
    ]);
  });

  it('a cor mais escura da paleta é o texto nas claras e o fundo na Preto e dourado', () => {
    expect(PALETAS.map(corMaisEscura)).toEqual(['#2b2620', '#15161a', '#26301f', '#2e1b1c']);
  });

  it('a cor mais clara da paleta é o fundo nas claras e o texto na Preto e dourado', () => {
    expect(PALETAS.map(corMaisClara)).toEqual(['#fbf7ef', '#efe9dc', '#f4f3ea', '#fbf4f1']);
  });
});

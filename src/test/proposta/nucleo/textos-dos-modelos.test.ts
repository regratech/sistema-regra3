import { describe, expect, it } from 'vitest';
import { descricaoDoModelo, TEXTOS_DOS_MODELOS } from '@/proposta/nucleo/textos-dos-modelos';

describe('TEXTOS_DOS_MODELOS', () => {
  it('o Modelo 01 (do Word) tem os textos do Word: rodapé, complemento do investimento, observações e fechamento', () => {
    expect(TEXTOS_DOS_MODELOS['modelo-carta']).toEqual({
      'rodape.frase': 'O nosso objetivo é tornar o que já é bom ainda melhor!',
      'investimento.complemento': '+ 15% de encargos fiscais',
      'observacoes.abertura': 'Listamos importantes informações para a contratação e execução do seu evento.',
      'fechamento.texto': 'Qualquer dúvida, estou à disposição.\nAtenciosamente,',
    });
    expect(TEXTOS_DOS_MODELOS['modelo-01']).toBeUndefined();
  });
});

describe('descricaoDoModelo', () => {
  it('acha a descrição pelo título do momento, sem ligar para maiúsculas e acentos', () => {
    expect(descricaoDoModelo('Jantar Franco-Americano')).toMatch(/^O jantar franco-americano oferece personalização/);
    expect(descricaoDoModelo('ILHA GASTRONOMICA')).toMatch(/^Experiência gastronômica, repleta de variedade/);
  });

  it('entende os outros títulos que os modelos usam para o mesmo momento', () => {
    expect(descricaoDoModelo('Saída')).toBe(descricaoDoModelo('Mesa de saída'));
    expect(descricaoDoModelo('Sobremesas')).toBe(descricaoDoModelo('Sobremesa'));
  });

  it('sem descrição pronta para o título, devolve null', () => {
    expect(descricaoDoModelo('Churrasco')).toBeNull();
    expect(descricaoDoModelo('Bebidas')).toBeNull();
  });
});

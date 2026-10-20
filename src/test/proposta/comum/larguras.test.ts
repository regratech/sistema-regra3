import { describe, expect, it } from 'vitest';
import { larguraDoMaiorPedaco, larguraDoTexto, linhasDoTexto } from '@/proposta/modelos/comum/larguras';

describe('larguraDoTexto', () => {
  it('bate com a largura medida no navegador', () => {
    // "Água natural e com gás" em Montserrat 15,6 pt mede 65,6 mm na página do Modelo 01
    expect(larguraDoTexto('Água natural e com gás', 'Montserrat 400', 15.6)).toBeCloseTo(65.7, 1);
  });

  it('soma o espaço entre letras', () => {
    const sem = larguraDoTexto('FESTA', 'Lato 400', 20);
    expect(larguraDoTexto('FESTA', 'Lato 400', 20, 0.1)).toBeCloseTo(sem + 5 * 0.1 * 20 * (25.4 / 72), 5);
  });

  it('um caractere sem tabela conta como "o"', () => {
    expect(larguraDoTexto('☺', 'Montserrat 400', 10)).toBe(larguraDoTexto('o', 'Montserrat 400', 10));
  });
});

describe('linhasDoTexto', () => {
  it('quebra nos espaços como a página (descrições do Modelo 01 em 13,8 pt, caixa de 129 mm)', () => {
    const coquetel =
      'O coquetel volante, servido em bandejas personalizadas pelos nossos atendentes, leva comodidade e sofisticação à festa, garantindo uma experiência gastronômica única, sem interromper a diversão de seus convidados.';
    const jantar =
      'O jantar franco-americano oferece personalização e liberdade aos convidados, permitindo que escolham como servir o seu prato, tornando a experiência agradável e harmoniosa.';
    expect(linhasDoTexto(coquetel, 'Montserrat 400', 13.8, 129)).toBe(5);
    expect(linhasDoTexto(jantar, 'Montserrat 400', 13.8, 129)).toBe(4);
  });

  it('texto vazio não ocupa linha; cada quebra digitada começa uma linha', () => {
    expect(linhasDoTexto('', 'Montserrat 400', 12, 100)).toBe(0);
    expect(linhasDoTexto('Um\n\nDois', 'Montserrat 400', 12, 100)).toBe(3);
  });

  it('uma palavra maior que a caixa ocupa uma linha sozinha', () => {
    expect(linhasDoTexto('Pão Superextraordinariamente', 'Montserrat 400', 12, 20)).toBe(2);
  });

  it('quebra depois do hífen entre letras, como o navegador', () => {
    const inteira = larguraDoTexto('franco-americano', 'Montserrat 400', 12);
    const comeco = larguraDoTexto('franco-', 'Montserrat 400', 12);
    expect(linhasDoTexto('franco-americano', 'Montserrat 400', 12, inteira - 1)).toBe(2);
    expect(linhasDoTexto('franco-americano', 'Montserrat 400', 12, comeco - 1)).toBe(2);
    expect(linhasDoTexto('franco-americano', 'Montserrat 400', 12, inteira)).toBe(1);
    // Hífen solto (entre espaços) não é quebra
    expect(linhasDoTexto('Doce - salgado', 'Montserrat 400', 12, 100)).toBe(1);
  });

  it('a peça do fim vai para a linha seguinte quando não cabe', () => {
    const largura = larguraDoTexto('Mini brownie', 'Montserrat 400', 12);
    expect(linhasDoTexto('Mini brownie', 'Montserrat 400', 12, largura + 1, { pecaNoFim: 3 })).toBe(2);
    expect(linhasDoTexto('Mini brownie', 'Montserrat 400', 12, largura + 4, { pecaNoFim: 3 })).toBe(1);
  });

  it('com quebraNaPalavra, um pedaço maior que a caixa continua nas linhas de baixo (e-mail comprido)', () => {
    const email = 'financeiro.eventos@buffetsaboresdecampinas.com.br';
    const caixa = larguraDoTexto(email, 'Jost 360', 13.8) / 2.5;
    expect(linhasDoTexto(`E-mail: ${email}`, 'Jost 360', 13.8, caixa)).toBe(2);
    expect(linhasDoTexto(`E-mail: ${email}`, 'Jost 360', 13.8, caixa, { quebraNaPalavra: true })).toBe(4);
  });
});

describe('larguraDoMaiorPedaco', () => {
  it('mede o maior pedaço que não quebra: entre espaços e depois do hífen entre letras; a barra não quebra', () => {
    const fonte = 'Ms Madi 400';
    expect(larguraDoMaiorPedaco('Almoço/Jantar', fonte, 52)).toBe(larguraDoTexto('Almoço/Jantar', fonte, 52));
    const pedacos = ['Jantar', 'franco-', 'americano'].map((pedaco) => larguraDoTexto(pedaco, fonte, 52));
    expect(larguraDoMaiorPedaco('Jantar franco-americano', fonte, 52)).toBe(Math.max(...pedacos));
    expect(larguraDoMaiorPedaco('', fonte, 52)).toBe(0);
  });
});

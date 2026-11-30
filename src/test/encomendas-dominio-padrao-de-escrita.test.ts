import { describe, expect, it } from 'vitest';
import { noPadraoDeEscrita } from '@/encomendas/dominio/padrao-de-escrita';

describe('noPadraoDeEscrita (o padrão de escrita da dona nos textos que entram da planilha)', () => {
  it('só a primeira letra maiúscula: as palavras comuns vão para minúscula, com os acentos', () => {
    expect(noPadraoDeEscrita('Farinha De Trigo')).toBe('Farinha de trigo');
    expect(noPadraoDeEscrita('FARINHA DE TRIGO')).toBe('Farinha de trigo');
    expect(noPadraoDeEscrita('BEBIDAS NÃO ALC')).toBe('Bebidas não alc');
    expect(noPadraoDeEscrita('LATICÍNIOS')).toBe('Laticínios');
    expect(noPadraoDeEscrita('Pão De Açúcar Orgânico')).toBe('Pão de açúcar orgânico');
    expect(noPadraoDeEscrita('chás variados')).toBe('Chás variados');
  });

  it('marcas, nomes próprios, lugares e variedades que a dona escolheu ficam com maiúscula', () => {
    expect(noPadraoDeEscrita('Queijo Pepper Jack')).toBe('Queijo pepper Jack');
    expect(noPadraoDeEscrita('QUEIJO PEPPER JACK')).toBe('Queijo pepper Jack');
    expect(noPadraoDeEscrita('Queijo Grana Padano')).toBe('Queijo Grana Padano');
    expect(noPadraoDeEscrita('Batata Argentina')).toBe('Batata Argentina');
    expect(noPadraoDeEscrita('Cogumelo Porto Belo')).toBe('Cogumelo Porto Belo');
    expect(noPadraoDeEscrita('Bife Ancho Seleção 200g (Wessel)')).toBe('Bife ancho Seleção 200g (Wessel)');
    expect(noPadraoDeEscrita('Vinho Branco Anduco Chardonnay 2020, Argentina')).toBe('Vinho branco Anduco Chardonnay 2020, Argentina');
    expect(noPadraoDeEscrita('Torta De Frango 1,6 KG Biscoito Fino')).toBe('Torta de frango 1,6 kg Biscoito Fino');
    expect(noPadraoDeEscrita('Petit Four Biscoito Amareto 500g')).toBe('Petit four biscoito amareto 500g');
    expect(noPadraoDeEscrita('LEITE CONDENSADO NESTLÉ')).toBe('Leite condensado Nestlé');
    expect(noPadraoDeEscrita('Chocolate Sonho De Valsa')).toBe('Chocolate Sonho de Valsa');
    expect(noPadraoDeEscrita('Linguiça Sicao')).toBe('Linguiça Sicao');
    expect(noPadraoDeEscrita('Licor Stock Curaçao Blue 720ml')).toBe('Licor Stock Curaçao blue 720ml');
  });

  it('siglas e unidades: "Kg" e "KG" viram "kg"; a sigla e a letra de tamanho ficam', () => {
    expect(noPadraoDeEscrita('Gelo Seco Kg')).toBe('Gelo seco kg');
    expect(noPadraoDeEscrita('GELO SECO KG')).toBe('Gelo seco kg');
    expect(noPadraoDeEscrita('Suco do Chef BAG')).toBe('Suco do chef bag');
    expect(noPadraoDeEscrita('Goma LBG (goma alfarroba)')).toBe('Goma LBG (goma alfarroba)');
    expect(noPadraoDeEscrita('GOMA LBG')).toBe('Goma LBG');
    expect(noPadraoDeEscrita('Outro Item sem FC')).toBe('Outro item sem FC');
    expect(noPadraoDeEscrita('Folha de algas (PCT c/10 FOLHAS)')).toBe('Folha de algas (PCT c/10 folhas)');
    expect(noPadraoDeEscrita('Camarão rosa limpo GG')).toBe('Camarão rosa limpo GG');
    expect(noPadraoDeEscrita('Flor de borago (azul) 40 UN')).toBe('Flor de borago (azul) 40 UN');
    expect(noPadraoDeEscrita('Filé de linguado 1,5 UP sem pele')).toBe('Filé de linguado 1,5 UP sem pele');
    expect(noPadraoDeEscrita('Polpa di tomate - BAG 10KG')).toBe('Polpa di tomate - bag 10KG');
    expect(noPadraoDeEscrita('Camarão Cinza M Limpo')).toBe('Camarão cinza M limpo');
    expect(noPadraoDeEscrita('Forno E Fogão')).toBe('Forno e fogão');
    expect(noPadraoDeEscrita('Pão S/ Glúten')).toBe('Pão s/ glúten');
    expect(noPadraoDeEscrita('Suco Cramberry 1L')).toBe('Suco cramberry 1L');
    expect(noPadraoDeEscrita('MIlho Chico Bento')).toBe('Milho Chico Bento');
  });

  it('a palavra toda em maiúsculas no meio de um texto misturado também segue o padrão (decisão da dona, 09/11/2026)', () => {
    expect(noPadraoDeEscrita('FARINHA de Trigo')).toBe('Farinha de trigo');
    expect(noPadraoDeEscrita('Torta ratatouille VEGAN e GLÚTEN FREE')).toBe('Torta ratatouille vegan e glúten free');
    expect(noPadraoDeEscrita('Coxinha de cogumelos (VEGAN) 25g')).toBe('Coxinha de cogumelos (vegan) 25g');
    // a marca mantida volta com a inicial maiúscula
    expect(noPadraoDeEscrita('Carne seca desfiada VAPZA')).toBe('Carne seca desfiada Vapza');
    expect(noPadraoDeEscrita('Creme de avelã NUTELLA 350g')).toBe('Creme de avelã Nutella 350g');
    expect(noPadraoDeEscrita('NUTELLA de Natal')).toBe('Nutella de Natal');
    expect(noPadraoDeEscrita('Torta de frango BISCOITO FINO')).toBe('Torta de frango Biscoito Fino');
  });

  it('o que já está no padrão não muda, e texto vazio fica vazio', () => {
    for (const t of ['Itens das receitas', 'Leite condensado Nestlé', 'Açúcar', '', 'Mini cheesecake Veggy 55g']) expect(noPadraoDeEscrita(t)).toBe(t);
    expect(noPadraoDeEscrita(noPadraoDeEscrita('QUEIJO PEPPER JACK'))).toBe('Queijo pepper Jack');
  });
});

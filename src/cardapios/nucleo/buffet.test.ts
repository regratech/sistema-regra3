import { describe, expect, it } from 'vitest';
import { BUFFET_PADRAO, CONDICOES_PADRAO, meuBuffetSchema, SOBRE_NOS_PADRAO } from './buffet';

describe('textos dos modelos', () => {
  it('são os textos dos modelos da Regra 3 que se repetem em todo cardápio', () => {
    expect(meuBuffetSchema.parse(BUFFET_PADRAO)).toEqual(BUFFET_PADRAO);
    expect(Object.keys(BUFFET_PADRAO).sort()).toEqual(['formaPagamento', 'frase', 'saudacao', 'textoAdicionais', 'validadeDias']);
    expect(BUFFET_PADRAO.validadeDias).toBe(10);
    expect(BUFFET_PADRAO.saudacao.split('\n')[0]).toBe('Olá, {cliente}!');
    expect(BUFFET_PADRAO.formaPagamento).toBe('');
  });

  it('"Sobre nós" e as condições da Regra 3 são o começo de cada cardápio', () => {
    expect(SOBRE_NOS_PADRAO).toMatch(/^Para que conheça um pouco mais sobre a entrega do nosso serviço/);
    expect(CONDICOES_PADRAO).toHaveLength(8);
    expect(CONDICOES_PADRAO[0]).toBe('Estamos à disposição para qualquer tipo de esclarecimento e negociação.');
  });
});

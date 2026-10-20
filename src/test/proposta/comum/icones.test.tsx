import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CONDICOES_PADRAO } from '@/proposta/nucleo/padroes';
import { IconeDaCondicao } from '@/proposta/modelos/comum/icones';

const classeDoIcone = (condicao: string) => render(<IconeDaCondicao condicao={condicao} tamanho="10mm" />).container.querySelector('svg')?.getAttribute('class');

describe('ícone da condição de "Sobre nós"', () => {
  it('cada condição da Regra 3 tem o seu ícone (pelo texto da condição)', () => {
    expect(classeDoIcone(CONDICOES_PADRAO[0])).toContain('lucide-circle-dollar-sign');
    expect(classeDoIcone(CONDICOES_PADRAO[3])).toContain('lucide-baby');
    expect(classeDoIcone(CONDICOES_PADRAO[7])).toContain('lucide-file-pen-line');
  });

  it('a condição escrita pela equipe usa o visto', () => {
    expect(classeDoIcone('Taxa de deslocamento à parte.')).toContain('lucide-check');
  });
});

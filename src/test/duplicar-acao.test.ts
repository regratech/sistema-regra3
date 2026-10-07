import { describe, expect, it } from 'vitest';
import { podeDuplicar, textoDaCopia, textoSemCopia } from '@/lib/duplicar-acao';

describe('textoDaCopia', () => {
  it('põe "(cópia)" no texto da original', () => {
    expect(textoDaCopia('Post de Natal', ['Post de Natal'])).toBe('Post de Natal (cópia)');
  });

  it('numera quando a etapa já tem a cópia', () => {
    expect(textoDaCopia('Post', ['Post', 'Post (cópia)'])).toBe('Post (cópia 2)');
    expect(textoDaCopia('Post', ['Post', 'Post (cópia)', 'Post (cópia 2)'])).toBe('Post (cópia 3)');
  });

  it('duplicar a cópia não empilha "(cópia) (cópia)"', () => {
    expect(textoDaCopia('Post (cópia)', ['Post', 'Post (cópia)'])).toBe('Post (cópia 2)');
    expect(textoDaCopia('Post (cópia 2)', ['Post', 'Post (cópia)', 'Post (cópia 2)'])).toBe('Post (cópia 3)');
  });

  it('compara sem espaços nas pontas e sem maiúsculas', () => {
    expect(textoDaCopia('  Post  ', [' post (CÓPIA) '])).toBe('Post (cópia 2)');
  });

  it('a cópia da cópia sem a original na etapa volta a ser "(cópia)"', () => {
    expect(textoDaCopia('Post (cópia 4)', ['Post (cópia 4)'])).toBe('Post (cópia)');
  });
});

describe('textoSemCopia e podeDuplicar', () => {
  it('tira só o sufixo do fim', () => {
    expect(textoSemCopia('Post (cópia)')).toBe('Post');
    expect(textoSemCopia('Post (cópia 12) ')).toBe('Post');
    expect(textoSemCopia('(cópia) do cardápio')).toBe('(cópia) do cardápio');
  });

  it('linha sem texto não duplica', () => {
    expect(podeDuplicar('')).toBe(false);
    expect(podeDuplicar('   ')).toBe(false);
    expect(podeDuplicar(null)).toBe(false);
    expect(podeDuplicar('Post')).toBe(true);
  });
});

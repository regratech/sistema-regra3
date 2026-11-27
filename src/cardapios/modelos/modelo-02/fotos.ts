import type { FotoDeSecao } from '../comum/fotos-do-modelo';
import capa from './fotos/capa-slide-01.jpg';
import jantar from './fotos/componente-1-slide-04.jpg';
import saida from './fotos/componente-1-slide-05.jpg';
import investimento from './fotos/componente-1-slide-06.jpg';
import sobremesas from './fotos/componente-2-slide-04.jpg';
import bebidas from './fotos/componente-2-slide-05.jpg';
import adicional from './fotos/componente-2-slide-06.jpg';
import colagem1 from './fotos/corpo-1-slide-03.jpg';
import colagem2 from './fotos/corpo-2-slide-03.jpg';
import colagem3 from './fotos/corpo-3-slide-03.jpg';
import colagem4 from './fotos/corpo-4-slide-03.jpg';
import colagem5 from './fotos/corpo-5-slide-03.jpg';
import sobreNos from './fotos/informativo-slide-07.jpg';
import evento from './fotos/o-evento-1-slide-02.jpg';
import coquetel from './fotos/o-evento-2-slide-02.jpg';

/**
 * Fotos do Modelo 02 da Regra 3 (pasta `fotos`, com o nome e o slide do arquivo enviado em 30/09/2026). Cada imagem
 * já está do tamanho e no enquadramento em que aparece na página do arquivo original.
 */
export const FOTOS_DO_MODELO_02 = {
  /** Espaço de foto do modelo → imagem. */
  espacos: { capa, evento, investimento, sobreNos } as Readonly<Record<string, string>>,
  /**
   * Cardápio com uma foto só (o 1º título, na página O evento, e os painéis), na ordem do arquivo: Coquetel volante
   * (slide 2), Jantar e Sobremesas (4), Saída e Bebidas (5). "Doces" usa a das Sobremesas, como no Modelo 01.
   */
  cardapio: [
    { pagina: 'Coquetel volante', palavras: ['coquetel'], foto: coquetel },
    { pagina: 'Jantar', palavras: ['jantar', 'almoco'], foto: jantar },
    { pagina: 'Sobremesas', palavras: ['sobremesa', 'doce'], foto: sobremesas },
    { pagina: 'Saída', palavras: ['saida'], foto: saida },
    { pagina: 'Bebidas', palavras: ['bebida'], foto: bebidas },
  ] as readonly FotoDeSecao[],
  /** As 5 fotos do cardápio em página inteira (slide 3, Ilha gastronômica): a colagem de 4 e a de baixo. */
  colagem: [colagem1, colagem2, colagem3, colagem4, colagem5] as readonly string[],
  /** Foto do adicional (slide 6, Bar de coquetéis). */
  adicional,
};

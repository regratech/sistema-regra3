import type { FotoDeSecao } from '../comum/fotos-do-modelo';
import capa from './fotos/capa-slide-01.jpg';
import coquetel2 from './fotos/corpo-1-slide-03.jpg';
import ilha from './fotos/corpo-1-slide-04.jpg';
import coquetel1 from './fotos/corpo-2-slide-03.jpg';
import sobremesa from './fotos/corpo-2-slide-04.jpg';
import jantar from './fotos/corpo-3-slide-04.jpg';
import saida from './fotos/final-1-slide-05.jpg';
import lanche from './fotos/final-2-slide-05.jpg';
import bebidas from './fotos/final-3-slide-05.jpg';
import evento from './fotos/o-evento-slide-02.jpg';

/**
 * Fotos do Modelo 03 da Regra 3 (pasta `fotos`, com o nome e o slide do arquivo enviado em 01/10/2026). Cada imagem é
 * o recorte exato do círculo (ou do retângulo) do arquivo original: entra inteira no espaço do modelo. O número do
 * "componente" nos arquivos não segue a ordem da página: a ligação abaixo é a dos prints (camarão em cima, quiche
 * embaixo no Coquetel; Ilha, Jantar e Sobremesa; Lanche, Saída e Bebidas).
 */
export const FOTOS_DO_MODELO_03 = {
  /** Espaço de foto do modelo → imagem. */
  espacos: { capa, evento } as Readonly<Record<string, string>>,
  /**
   * Uma foto por título do cardápio, na ordem do arquivo: Coquetel volante (slide 3), Ilha gastronômica, Jantar e
   * Sobremesa (4), Lanche da madrugada, Saída e Bebidas (5). "Doces" usa a da Sobremesa, como nos outros modelos.
   */
  cardapio: [
    { pagina: 'Coquetel volante', palavras: ['coquetel'], foto: coquetel1 },
    { pagina: 'Ilha gastronômica', palavras: ['ilha'], foto: ilha },
    { pagina: 'Jantar franco-americano', palavras: ['jantar', 'almoco'], foto: jantar },
    { pagina: 'Sobremesa', palavras: ['sobremesa', 'doce'], foto: sobremesa },
    { pagina: 'Lanche da madrugada', palavras: ['lanche', 'madrugada'], foto: lanche },
    { pagina: 'Saída', palavras: ['saida'], foto: saida },
    { pagina: 'Bebidas', palavras: ['bebida'], foto: bebidas },
  ] as readonly FotoDeSecao[],
  /** A 2ª foto da 1ª página de cardápio (slide 3, a quiche do Coquetel volante). */
  segundaDoDestaque: coquetel2,
};

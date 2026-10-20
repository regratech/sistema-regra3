import type { FotosDoModelo } from '../comum/fotos-do-modelo';
import adicional1 from './fotos/adicionais-1-slide-12.jpg';
import adicional2 from './fotos/adicionais-2-slide-12.jpg';
import capa from './fotos/capa-slide-01.jpg';
import corpo05 from './fotos/corpo-slide-05.jpg';
import corpo06 from './fotos/corpo-slide-06.jpg';
import corpo07 from './fotos/corpo-slide-07.jpg';
import corpo08 from './fotos/corpo-slide-08.jpg';
import corpo09 from './fotos/corpo-slide-09.jpg';
import corpo10 from './fotos/corpo-slide-10.jpg';
import evento from './fotos/o-evento-slide-04.jpg';
import historia from './fotos/historia-slide-02.jpg';
import investimento from './fotos/investimento-slide-11.jpg';
import saudacao1 from './fotos/saudacao-1-slide-03.jpg';
import saudacao2 from './fotos/saudacao-2-slide-03.jpg';
import saudacao3 from './fotos/saudacao-3-slide-03.jpg';
import sobreNos from './fotos/sobre-nos-slide-13.jpg';

/**
 * Fotos do Modelo 01 da Regra 3 (pasta `fotos`, uma por espaço, com o nome e o slide do arquivo enviado em
 * 30/09/2026). Cada imagem já está do tamanho e no enquadramento em que aparece na página do arquivo original.
 * As das páginas de cardápio ("Corpo") seguem a página do slide: Bebidas (05), Coquetel volante (06), Jantar (07),
 * Sobremesa (08), Lanche da madrugada (09) e Mesa de saída (10); "Doces" usa a da Sobremesa (decisão da dona).
 */
export const FOTOS_DO_MODELO_01: FotosDoModelo = {
  espacos: { capa, historia, saudacao1, saudacao2, saudacao3, evento, investimento, sobreNos },
  cardapio: [
    { pagina: 'Bebidas', palavras: ['bebida'], foto: corpo05 },
    { pagina: 'Coquetel volante', palavras: ['coquetel'], foto: corpo06 },
    { pagina: 'Jantar franco-americano', palavras: ['jantar', 'almoco'], foto: corpo07 },
    { pagina: 'Sobremesa', palavras: ['sobremesa', 'doce'], foto: corpo08 },
    { pagina: 'Lanche da madrugada', palavras: ['lanche', 'madrugada'], foto: corpo09 },
    { pagina: 'Mesa de saída', palavras: ['mesa de saida'], foto: corpo10 },
  ],
  adicionais: [
    { pagina: 'Ilha gastronômica', palavras: ['ilha'], foto: adicional1 },
    { pagina: 'Bar de coquetéis', palavras: ['bar', 'coquete', 'drink'], foto: adicional2 },
  ],
};

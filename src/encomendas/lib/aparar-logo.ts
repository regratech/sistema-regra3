/**
 * Aparar o logo ao enviar (pedido da dona de 10/11/2026): muitos logos chegam com uma margem vazia grande em volta, e o
 * logo parecia pequeno na tela. O fundo é reconhecido pelos quatro cantos da imagem:
 *  - cantos transparentes: corta só o que é transparente em volta (um logo branco para fundo escuro fica inteiro);
 *  - cantos brancos ou quase brancos (sem transparência): corta a margem branca;
 *  - qualquer outro fundo (um logo num quadro de cor): não corta nada.
 * Fica uma folga pequena em volta (2% do lado maior, no mínimo 2 px), para nada do desenho encostar na borda.
 */

/** O lado maior do logo guardado, em px (a qualidade de sobra para as telas e para a impressão). */
export const LADO_MAXIMO_DO_LOGO = 1200;
/** Abaixo disto o pixel conta como transparente. */
const QUASE_TRANSPARENTE = 16;
/** A partir disto, em cada canal, o pixel conta como branco. */
const QUASE_BRANCO = 240;

export interface Recorte {
  x: number;
  y: number;
  largura: number;
  altura: number;
}

/**
 * O retângulo com o desenho do logo (com a folga), nos dados RGBA da imagem (`largura`×`altura`). `null`: nada a cortar
 * (sem margem vazia, fundo de cor ou imagem toda vazia).
 */
export function limitesDoConteudo(dados: Uint8ClampedArray, largura: number, altura: number): Recorte | null {
  if (largura < 1 || altura < 1 || dados.length < largura * altura * 4) return null;
  // `i`: onde o pixel começa nos dados (sem criar nada por pixel: um logo grande tem milhões deles)
  const indice = (x: number, y: number) => (y * largura + x) * 4;
  const cantos = [indice(0, 0), indice(largura - 1, 0), indice(0, altura - 1), indice(largura - 1, altura - 1)];
  const transparente = (i: number) => dados[i + 3] <= QUASE_TRANSPARENTE;
  const branco = (i: number) => dados[i] >= QUASE_BRANCO && dados[i + 1] >= QUASE_BRANCO && dados[i + 2] >= QUASE_BRANCO;
  let vazio: (i: number) => boolean;
  if (cantos.every(transparente)) vazio = transparente;
  else if (cantos.every((i) => !transparente(i) && branco(i))) vazio = (i) => transparente(i) || branco(i);
  else return null;

  let x0 = largura;
  let y0 = altura;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < altura; y++)
    for (let x = 0; x < largura; x++) {
      if (vazio(indice(x, y))) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  if (x1 < 0) return null;
  const folga = Math.max(2, Math.round(Math.max(largura, altura) * 0.02));
  const recorte = { x: Math.max(0, x0 - folga), y: Math.max(0, y0 - folga), largura: 0, altura: 0 };
  recorte.largura = Math.min(largura - 1, x1 + folga) - recorte.x + 1;
  recorte.altura = Math.min(altura - 1, y1 + folga) - recorte.y + 1;
  return recorte.largura === largura && recorte.altura === altura ? null : recorte;
}

/** O tamanho final (px) do logo aparado: o lado maior até `LADO_MAXIMO_DO_LOGO`, sem aumentar. */
export function medidasDoLogoAparado(largura: number, altura: number): { largura: number; altura: number } {
  const escala = Math.min(1, LADO_MAXIMO_DO_LOGO / Math.max(largura, altura));
  return { largura: Math.max(1, Math.round(largura * escala)), altura: Math.max(1, Math.round(altura * escala)) };
}

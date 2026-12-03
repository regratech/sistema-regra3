/**
 * O tamanho do logo do buffet na tela (pedido da dona de 10/11/2026): cada buffet envia um logo de um formato (largo,
 * quadrado, alto), e na mesma altura um logo quadrado ou alto parecia minúsculo perto de um largo. Cada formato ganha uma
 * altura própria, em vezes a altura do lugar (a do logo do sistema), para todos ficarem legíveis e com o mesmo destaque
 * do logo do sistema, sem esticar nada (a proporção do arquivo fica igual):
 *  - largo (3:1 ou mais): 1,1 vez a altura, até 7 alturas de largura (um muito largo fica mais baixo para caber);
 *  - quadrado (1:1): 1,35 vez;
 *  - alto (1:2 ou mais alto): 1,75 vez.
 * Entre um formato e outro, a altura vai mudando aos poucos. Num quadro de altura fixa (o cartão da capa), o logo não
 * passa da altura do quadro.
 */

/** Quantas vezes a altura do lugar, pelo formato (largura ÷ altura do arquivo). */
const ALTURA_DO_LARGO = 1.1;
const ALTURA_DO_QUADRADO = 1.35;
export const ALTURA_DO_ALTO = 1.75;
/** A largura máxima, em alturas do lugar. */
export const LARGURA_MAXIMA_DO_LOGO = 7;

/** Vai de `a` (em `de`) a `b` (em `ate`), aos poucos. */
const entre = (x: number, de: number, ate: number, a: number, b: number) => a + ((b - a) * (Math.min(Math.max(x, de), ate) - de)) / (ate - de);

/** Quantas vezes a altura do lugar o logo deste formato ocupa. */
export function fatorDaAltura(proporcao: number): number {
  return proporcao >= 1 ? entre(proporcao, 1, 3, ALTURA_DO_QUADRADO, ALTURA_DO_LARGO) : entre(proporcao, 0.5, 1, ALTURA_DO_ALTO, ALTURA_DO_QUADRADO);
}

/** A largura e a altura (px) do logo com estas medidas do arquivo, para a `altura` do lugar; sem medidas, `undefined`. */
export function medidasDoLogo(larguraDoArquivo: number, alturaDoArquivo: number, altura: number): { largura: number; altura: number } | undefined {
  if (!(larguraDoArquivo > 0 && alturaDoArquivo > 0 && altura > 0)) return undefined;
  const proporcao = larguraDoArquivo / alturaDoArquivo;
  let h = altura * fatorDaAltura(proporcao);
  let w = h * proporcao;
  if (w > altura * LARGURA_MAXIMA_DO_LOGO) {
    w = altura * LARGURA_MAXIMA_DO_LOGO;
    h = w / proporcao;
  }
  return { largura: w, altura: h };
}


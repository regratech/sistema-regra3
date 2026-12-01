/**
 * Formas do Modelo 03 (mm, no sistema da página de 508 × 285,75 mm), medidas no arquivo da Regra 3
 * (docs/superpowers/specs/modelos/modelo-03.md). Os enfeites de banco do Canva são redesenhados em SVG.
 */

export const LARGURA = 508;
export const ALTURA = 285.75;

/** Faixa preta do rodapé (capa, O evento e cardápio). */
export const FAIXA = { y: 272.97, altura: 12.78 };

/** Divisão entre a metade branca e a metade preta (Investimento e Sobre nós). */
export const DIVISA = 264.17;

/**
 * Raios da capa: saem de trás da foto redonda, na direção de um ponto escondido por ela. Só as pontas do lado
 * esquerdo ficam à mostra; cada raio é desenhado com 20 mm e a foto, pintada por cima, esconde o resto.
 */
export const PONTAS_DOS_RAIOS: readonly (readonly [number, number])[] = [
  [260.3, 11.9],
  [240.3, 17.8],
  [221.4, 26.9],
  [204.2, 38.8],
  [189.1, 53.3],
  [176.5, 70.0],
  [166.8, 88.6],
  [160.1, 108.4],
  [156.6, 129.1],
  [156.6, 150.0],
  [159.8, 170.7],
  [166.3, 190.6],
  [175.8, 209.2],
  [188.3, 226.1],
  [203.2, 240.8],
  [220.2, 252.9],
];
const FOCO_DOS_RAIOS = [348.33, 106.75] as const;
export const RAIO = { comprimento: 20, espessura: 2.36 };

/** Segmentos dos raios: da ponta até 20 mm na direção do foco. */
export function segmentosDosRaios(): { x1: number; y1: number; x2: number; y2: number }[] {
  return PONTAS_DOS_RAIOS.map(([x, y]) => {
    const dx = FOCO_DOS_RAIOS[0] - x;
    const dy = FOCO_DOS_RAIOS[1] - y;
    const distancia = Math.hypot(dx, dy);
    return { x1: x, y1: y, x2: x + (dx / distancia) * RAIO.comprimento, y2: y + (dy / distancia) * RAIO.comprimento };
  });
}

/** Linha ondulada y(x) = meio + amplitude · cos(2π (x − origem) / período). */
export interface Onda {
  meio: number;
  amplitude: number;
  periodo: number;
  origem: number;
}

const numero = (valor: number) => Number(valor.toFixed(3)).toString();

/** Caminho SVG da onda de `de` até `ate`, em curvas de Bézier com a inclinação exata da onda (8 por período). */
export function caminhoDaOnda(onda: Onda, de: number, ate: number): string {
  const w = (2 * Math.PI) / onda.periodo;
  const y = (x: number) => onda.meio + onda.amplitude * Math.cos(w * (x - onda.origem));
  const inclinacao = (x: number) => -onda.amplitude * w * Math.sin(w * (x - onda.origem));
  const trechos = Math.max(1, Math.ceil(((ate - de) * 8) / onda.periodo - 1e-9));
  const h = (ate - de) / trechos;
  const partes = [`M${numero(de)},${numero(y(de))}`];
  for (let i = 0; i < trechos; i++) {
    const a = de + i * h;
    const b = a + h;
    partes.push(
      `C${numero(a + h / 3)},${numero(y(a) + (h / 3) * inclinacao(a))} ${numero(b - h / 3)},${numero(y(b) - (h / 3) * inclinacao(b))} ${numero(b)},${numero(y(b))}`,
    );
  }
  return partes.join(' ');
}

/**
 * Onda de O evento: começa embaixo, 11 períodos. Branca sobre o bloco preto e preta fora dele (a troca de cor é na
 * borda do bloco).
 */
export const ONDA_DO_EVENTO = { onda: { meio: 92.36, amplitude: 2.52, periodo: 14.74, origem: 61.69 }, de: 61.69, ate: 223.83, divisa: 136.13, espessura: 0.72 };

/** Três ondas de Investimento e Sobre nós, centradas na divisão: pretas no lado branco e brancas no lado preto. */
export const ONDAS_TRIPLAS = { meios: [256.14, 265.64, 275.14], amplitude: -2.85, periodo: 15.97, origem: 200.04, de: 200.04, ate: 328.3, espessura: 0.63 };

/** Chevron (">" largo, só contorno) ao lado do título da 1ª página de cardápio; pontos relativos ao canto da caixa. */
export const CHEVRON = { pontos: '1.61,0.14 7.58,6.08 1.61,12.01 0.15,10.56 4.6,6.08 0.15,1.59', largura: 7.73, altura: 12.15, passo: 8.975, quantos: 4, espessura: 0.28 };

/** Triângulos (só contorno) no canto inferior direito das páginas de colunas; saem da página pela direita e por baixo. */
export const TRIANGULOS = {
  pontos: [
    '459.89,214.05 496.43,210.98 462.97,250.6',
    '472.47,224.68 509.01,221.61 475.55,261.23',
    '485.05,235.31 521.59,232.24 488.13,271.86',
    '497.63,245.94 534.17,242.87 500.71,282.49',
  ],
  espessura: 0.59,
};

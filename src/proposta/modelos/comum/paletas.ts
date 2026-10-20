/**
 * Paletas de cores (design de 21/09/2026, Parte 4): as 4 do protótipo aprovado (artifact "Gerador de Cardápios R3",
 * 16/09/2026), com fundo, texto e destaque. Cada modelo diz como a paleta vira as cores dele (`coresDaPaleta`), como a
 * dona aprovou nas imagens de 22/09/2026.
 */
export interface Paleta {
  id: string;
  nome: string;
  fundo: string;
  texto: string;
  destaque: string;
}

export const PALETAS: readonly Paleta[] = [
  { id: 'marfim-e-dourado', nome: 'Marfim e dourado', fundo: '#fbf7ef', texto: '#2b2620', destaque: '#a87a2a' },
  { id: 'preto-e-dourado', nome: 'Preto e dourado', fundo: '#15161a', texto: '#efe9dc', destaque: '#d4a94f' },
  { id: 'verde-oliva', nome: 'Verde oliva', fundo: '#f4f3ea', texto: '#26301f', destaque: '#5e6f3a' },
  { id: 'vinho', nome: 'Vinho', fundo: '#fbf4f1', texto: '#2e1b1c', destaque: '#8a2f3b' },
];

/** Luminância relativa (WCAG) de uma cor "#rrggbb". */
function luminancia(cor: string): number {
  const canal = (inicio: number) => {
    const valor = parseInt(cor.slice(inicio, inicio + 2), 16) / 255;
    return valor <= 0.03928 ? valor / 12.92 : ((valor + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(1) + 0.7152 * canal(3) + 0.0722 * canal(5);
}

/** A mais escura entre o fundo e o texto da paleta: o texto de um modelo de página branca. */
export const corMaisEscura = (paleta: Paleta): string => (luminancia(paleta.fundo) < luminancia(paleta.texto) ? paleta.fundo : paleta.texto);

/** A mais clara entre o fundo e o texto da paleta: o texto sobre o painel da capa do Modelo 01 (carta). */
export const corMaisClara = (paleta: Paleta): string => (luminancia(paleta.fundo) < luminancia(paleta.texto) ? paleta.texto : paleta.fundo);

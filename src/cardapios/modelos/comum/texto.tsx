import type { CSSProperties, ReactNode } from 'react';
import { mm } from './folha';

/** mm por ponto tipográfico. */
export const PT = 25.4 / 72;

/** Medidas verticais das fontes (em em), medidas no navegador com as fontes do Google Fonts. */
export const METRICAS = {
  Lato: { ascendente: 0.987, descendente: 0.213, maiuscula: 0.719 },
  Montserrat: { ascendente: 0.968, descendente: 0.251, maiuscula: 0.703 },
  Roboto: { ascendente: 0.95, descendente: 0.25, maiuscula: 0.719 },
  'Gilda Display': { ascendente: 0.892, descendente: 0.285, maiuscula: 0.703 },
  'Playfair Display': { ascendente: 1.082, descendente: 0.251, maiuscula: 0.719 },
  Jost: { ascendente: 1.07, descendente: 0.375, maiuscula: 0.703 },
  'Ms Madi': { ascendente: 0.9, descendente: 0.42, maiuscula: 0.656 },
  'Yanone Kaffeesatz': { ascendente: 0.735, descendente: 0.2, maiuscula: 0.703 },
  Raleway: { ascendente: 0.94, descendente: 0.234, maiuscula: 0.719 },
} as const;

export type Fonte = keyof typeof METRICAS;

/**
 * Topo (mm) da caixa de texto para que a primeira linha de base caia em `base`, com a entrelinha `passo` (mm)
 * no `line-height` (sem passo: `line-height: normal`).
 */
export function topoPelaBase(base: number, fonte: Fonte, pt: number, passo?: number): number {
  const { ascendente, descendente } = METRICAS[fonte];
  const corpo = pt * PT;
  const altura = passo ?? (ascendente + descendente) * corpo;
  return base - ((altura - (ascendente + descendente) * corpo) / 2 + ascendente * corpo);
}

/** Altura das maiúsculas (mm) de uma fonte num tamanho em pt. */
export const alturaDaMaiuscula = (fonte: Fonte, pt: number): number => METRICAS[fonte].maiuscula * pt * PT;

export interface TextoProps {
  /** Ponto de referência em x (mm): a borda esquerda, o centro ou a borda direita, conforme `alinhar`. */
  x: number;
  /** Linha de base da primeira linha (mm). */
  base: number;
  fonte: Fonte;
  pt: number;
  /** Entrelinha em mm (várias linhas). */
  passo?: number;
  /** Largura da caixa (mm); sem largura, a linha não quebra. */
  largura?: number;
  alinhar?: 'esquerda' | 'centro' | 'direita' | 'justificado';
  peso?: number;
  italico?: boolean;
  /** Espaçamento entre letras em em. */
  espaco?: number;
  maiusculas?: boolean;
  cor?: string;
  campo?: string;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}

/**
 * Texto posicionado pela linha de base, como no arquivo do modelo. Sem largura, o texto não quebra e a caixa tem
 * a largura do texto (centrada ou encostada à direita no ponto x), para não cobrir os campos vizinhos na prévia.
 */
export function Texto(props: TextoProps) {
  const alinhar = props.alinhar ?? 'esquerda';
  const { largura } = props;
  const recuo = alinhar === 'centro' ? 0.5 : alinhar === 'direita' ? 1 : 0;
  const estilo: CSSProperties = {
    position: 'absolute',
    left: mm(largura === undefined ? props.x : props.x - largura * recuo),
    width: largura === undefined ? (recuo === 0 ? undefined : 'max-content') : mm(largura),
    transform: largura === undefined && recuo > 0 ? `translateX(${-recuo * 100}%)` : undefined,
    top: mm(topoPelaBase(props.base, props.fonte, props.pt, props.passo)),
    fontFamily: `'${props.fonte}'`,
    fontSize: `${props.pt}pt`,
    fontWeight: props.peso ?? 400,
    fontStyle: props.italico ? 'italic' : 'normal',
    lineHeight: props.passo === undefined ? 'normal' : mm(props.passo),
    letterSpacing: props.espaco === undefined ? undefined : `${props.espaco}em`,
    textTransform: props.maiusculas ? 'uppercase' : undefined,
    color: props.cor,
    textAlign: alinhar === 'centro' ? 'center' : alinhar === 'direita' ? 'right' : alinhar === 'justificado' ? 'justify' : 'left',
    whiteSpace: props.largura === undefined ? 'pre' : 'pre-line',
    ...props.style,
  };
  return (
    <div className={props.className} style={estilo} data-campo={props.campo}>
      {props.children}
    </div>
  );
}

/** Tamanho que cabe: o maior tamanho cuja estimativa de largura (em caracteres por linha) não passa do limite. */
export function tamanhoQueCabe(texto: string, opcoes: readonly { pt: number; ate: number }[]): number {
  const tamanho = texto.length;
  for (const opcao of opcoes) if (tamanho <= opcao.ate) return opcao.pt;
  return opcoes[opcoes.length - 1].pt;
}

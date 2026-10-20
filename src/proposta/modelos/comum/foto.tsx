import { Camera } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { caixa, mm } from './folha';

/** Forma de um espaço de foto, nas medidas da caixa (mm, origem no canto da caixa). */
export type FormaDaFoto =
  | { tipo: 'circulo' }
  | { tipo: 'retangulo'; raio?: number }
  /** Caminho SVG em mm, relativo ao canto da caixa (ou ao canto da página, com `naPagina`). */
  | { tipo: 'caminho'; d: string; naPagina?: boolean };

export interface FotoProps {
  /** Arquivo enviado (vazio = a foto do próprio modelo; sem ela, preenchimento neutro na cor do modelo). */
  arquivo: string | null | undefined;
  /** Endereço da foto do próprio modelo para este espaço: aparece enquanto a pessoa não envia a dela. */
  padrao?: string | null;
  urlDaFoto: (arquivo: string) => string;
  /** Caixa em mm na página. */
  x: number;
  y: number;
  largura: number;
  altura: number;
  forma: FormaDaFoto;
  /** Cor sem foto (padrão: a variável --cor-vazio do modelo). */
  vazio?: string;
  /** Sombra (valor de `drop-shadow` do CSS), como nas fotos em mancha do Modelo 01. */
  sombra?: string;
  /** Campo do editor (clicar na prévia leva a ele). */
  campo?: string;
  rotulo?: string;
}

/** Espaço de foto com forma: a foto enviada preenche a forma (recortada, sem deformar). */
export function Foto(props: FotoProps) {
  const id = useId().replace(/:/g, '');
  const { largura: w, altura: h } = props;
  /** Lado do ícone da câmera do espaço vazio, em mm. */
  const camera = Math.max(5, Math.min(18, Math.min(w, h) * 0.25));
  const forma =
    props.forma.tipo === 'circulo' ? (
      <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} />
    ) : props.forma.tipo === 'retangulo' ? (
      <rect width={w} height={h} rx={props.forma.raio ?? 0} ry={props.forma.raio ?? 0} />
    ) : (
      <path d={props.forma.d} transform={props.forma.naPagina ? `translate(${-props.x} ${-props.y})` : undefined} />
    );
  // A câmera fica no centro da forma que aparece (a parte da forma dentro da caixa), e não no centro da caixa
  const medida = useRef<SVGGElement>(null);
  const [centro, setCentro] = useState({ x: w / 2, y: h / 2 });
  const endereco = props.arquivo ? props.urlDaFoto(props.arquivo) : (props.padrao ?? null);
  const vazio = endereco === null;
  useLayoutEffect(() => {
    const desenho = medida.current;
    if (!vazio || !desenho || typeof desenho.getBBox !== 'function') return;
    let forma: DOMRect;
    try {
      forma = desenho.getBBox();
    } catch {
      return; // fora da prévia a câmera não aparece, e o navegador pode não medir
    }
    const esquerda = Math.max(0, forma.x);
    const direita = Math.min(w, forma.x + forma.width);
    const topo = Math.max(0, forma.y);
    const base = Math.min(h, forma.y + forma.height);
    if (direita <= esquerda || base <= topo) return;
    setCentro((atual) => {
      const novo = { x: (esquerda + direita) / 2, y: (topo + base) / 2 };
      return Math.abs(novo.x - atual.x) < 0.01 && Math.abs(novo.y - atual.y) < 0.01 ? atual : novo;
    });
  }, [vazio, w, h, props.forma, props.x, props.y]);
  const estilo: CSSProperties = { ...caixa(props.x, props.y, props.largura, props.altura), overflow: 'visible' };
  if (props.sombra) estilo.filter = `drop-shadow(${props.sombra})`;
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      width={mm(w)}
      height={mm(h)}
      style={estilo}
      role="img"
      aria-label={props.rotulo ?? 'Foto'}
      data-campo={props.campo}
    >
      <defs>
        <clipPath id={`forma-${id}`}>{forma}</clipPath>
      </defs>
      {endereco !== null ? (
        <image
          href={endereco}
          width={w}
          height={h}
          preserveAspectRatio="xMidYMid slice"
          clipPath={`url(#forma-${id})`}
        />
      ) : (
        <g clipPath={`url(#forma-${id})`}>
          <rect width={w} height={h} fill={props.vazio ?? 'var(--cor-vazio)'} />
          {/* A câmera mostra onde enviar a foto: só na prévia do editor (proposta.css), nunca no PDF */}
          {props.campo !== undefined && (
            <g className="camera-da-foto" display="none">
              <g ref={medida} visibility="hidden" fill="none">
                {forma}
              </g>
              <Camera x={centro.x - camera / 2} y={centro.y - camera / 2} width={camera} height={camera} color="rgb(0 0 0 / 0.45)" strokeWidth={1.5} aria-hidden />
            </g>
          )}
        </g>
      )}
    </svg>
  );
}

/** Logo do buffet numa caixa (sem logo, o espaço fica vazio: seção 9.1). */
export function Logo(props: {
  arquivo: string | null;
  urlDaFoto: (arquivo: string) => string;
  x: number;
  y: number;
  largura: number;
  altura: number;
  /** Onde a imagem encosta dentro da caixa. */
  alinhamento?: CSSProperties['objectPosition'];
}) {
  if (!props.arquivo) return null;
  return (
    <img
      src={props.urlDaFoto(props.arquivo)}
      alt="Logo"
      data-campo="foto.logo"
      style={{ ...caixa(props.x, props.y, props.largura, props.altura), objectFit: 'contain', objectPosition: props.alinhamento ?? 'center' }}
    />
  );
}

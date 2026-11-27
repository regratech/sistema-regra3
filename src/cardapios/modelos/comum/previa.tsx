import { useLayoutEffect, useState, type ReactNode } from 'react';
import type { DadosProposta } from '@/cardapios/nucleo/proposta/dados';
import type { ApoioDoModelo, ManifestoModelo, ModeloDeProposta, PaginaDaProposta } from '../tipos';
import { Folha } from './folha';
import './folha.css';

/** px por mm na tela (96 dpi). */
export const PX_POR_MM = 96 / 25.4;

/** Mostra a página reduzida para caber na largura pedida (px), guardando o espaço certo na tela. */
export function EscalaDaFolha(props: { manifesto: ManifestoModelo; largura: number; children: ReactNode }) {
  const { largura: mmLargura, altura: mmAltura } = props.manifesto.formato;
  const escala = props.largura > 0 ? props.largura / (mmLargura * PX_POR_MM) : 1;
  return (
    <div style={{ width: props.largura, height: mmAltura * PX_POR_MM * escala, overflow: 'hidden' }}>
      <div style={{ transform: `scale(${escala})`, transformOrigin: 'top left', width: `${mmLargura}mm`, height: `${mmAltura}mm` }}>
        {props.children}
      </div>
    </div>
  );
}

/**
 * Largura atual de um elemento (0 até medir; a medida chega antes de a tela ser desenhada). A referência é uma
 * função: mede também quando o elemento só aparece depois (ex.: dentro de uma janela que abre).
 */
export function useLargura<T extends HTMLElement>() {
  const [elemento, setElemento] = useState<T | null>(null);
  const [largura, setLargura] = useState(0);
  useLayoutEffect(() => {
    if (!elemento) return;
    setLargura(elemento.clientWidth);
    const observador = new ResizeObserver(() => setLargura(elemento.clientWidth));
    observador.observe(elemento);
    return () => observador.disconnect();
  }, [elemento]);
  return [setElemento, largura] as const;
}

/** Uma página da proposta dentro da folha do modelo. */
export function FolhaDaPagina(props: { modelo: ModeloDeProposta; dados: DadosProposta; pagina: PaginaDaProposta }) {
  return (
    <Folha manifesto={props.modelo.manifesto} cores={props.dados.cores}>
      {props.pagina.conteudo}
    </Folha>
  );
}

export const paginasDoModelo = (modelo: ModeloDeProposta, dados: DadosProposta, apoio: ApoioDoModelo): PaginaDaProposta[] =>
  modelo.paginas(dados, apoio);

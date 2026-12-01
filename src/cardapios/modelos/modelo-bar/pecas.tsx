import type { DadosProposta } from '@/cardapios/nucleo/proposta/dados';
import { caixa } from '../comum/folha';
import { Texto } from '../comum/texto';

/** Folha A4 vertical do Modelo Bar (mm). */
export const LARGURA = 210;
export const ALTURA = 297;
/** Margem das páginas internas. */
export const MARGEM = 18;
export const LARGURA_UTIL = LARGURA - 2 * MARGEM;
export const CENTRO = LARGURA / 2;

/** Cobre (os títulos e os fios) e o texto claro, pelas variáveis do modelo. */
export const COBRE = 'var(--cor-destaque)';
export const CLARO = 'var(--cor-texto)';
export const APAGADA = 'var(--cor-apagada)';

/** Um fio horizontal em cobre (0,3 mm). */
export function Fio(props: { x: number; y: number; largura: number; fino?: boolean }) {
  return <div style={{ ...caixa(props.x, props.y - 0.15, props.largura, props.fino ? 0.2 : 0.3), background: COBRE, opacity: props.fino ? 0.7 : 1 }} aria-hidden />;
}

/** O brilho suave de cobre no alto da página, para o fundo escuro não ficar chapado. */
export function Brilho() {
  return <div className="mbar-brilho" style={caixa(0, 0, LARGURA, ALTURA)} aria-hidden />;
}

/** A moldura dupla da capa: um fio a 8 mm da borda e outro, mais fino, a 11 mm. */
export function Moldura() {
  return (
    <>
      <div style={{ ...caixa(8, 8, LARGURA - 16, ALTURA - 16), border: `0.3mm solid ${COBRE}`, boxSizing: 'border-box' }} aria-hidden />
      <div style={{ ...caixa(11, 11, LARGURA - 22, ALTURA - 22), border: `0.15mm solid ${COBRE}`, boxSizing: 'border-box', opacity: 0.6 }} aria-hidden />
    </>
  );
}

/** O anel de cobre em volta de uma foto redonda (3 mm fora dela). */
export function Anel(props: { x: number; y: number; lado: number }) {
  const folga = 3;
  return (
    <div
      style={{ ...caixa(props.x - folga, props.y - folga, props.lado + 2 * folga, props.lado + 2 * folga), border: `0.35mm solid ${COBRE}`, borderRadius: '50%', boxSizing: 'border-box' }}
      aria-hidden
    />
  );
}

/** Um rótulo pequeno em cobre, centrado, com dois fios curtos aos lados ("BAR", "continuação"). */
export function Ornamento(props: { texto: string; base: number; pt?: number }) {
  const pt = props.pt ?? 11;
  const fio = 14;
  const vao = 20;
  return (
    <>
      <Fio x={CENTRO - vao - fio} y={props.base - 1.4} largura={fio} />
      <Texto x={CENTRO} base={props.base} fonte="Jost" pt={pt} peso={700} espaco={0.42} maiusculas alinhar="centro" cor={COBRE}>
        {props.texto}
      </Texto>
      <Fio x={CENTRO + vao} y={props.base - 1.4} largura={fio} />
    </>
  );
}

/** O título de uma página interna (Playfair, cobre, centrado), com um fio curto embaixo. */
export function TituloDaPagina(props: { texto: string; base?: number }) {
  const base = props.base ?? 46;
  return (
    <>
      <Texto x={CENTRO} base={base} fonte="Playfair Display" pt={38} alinhar="centro" cor={COBRE}>
        {props.texto}
      </Texto>
      <Fio x={CENTRO - 16} y={base + 7} largura={32} />
    </>
  );
}

/** Rodapé de toda página interna: o fio, o Instagram à esquerda, o nome do buffet no meio e o telefone à direita. */
export function Rodape(props: { dados: DadosProposta }) {
  const telefone = props.dados.buffet.telefone.trim();
  const instagram = props.dados.buffet.instagram.trim();
  const nome = props.dados.buffet.nome.trim();
  return (
    <>
      <Fio x={MARGEM} y={280} largura={LARGURA_UTIL} fino />
      {instagram !== '' && (
        <Texto x={MARGEM} base={287} fonte="Jost" pt={9.5} cor={APAGADA} campo="buffet.instagram">
          {instagram}
        </Texto>
      )}
      {nome !== '' && (
        <Texto x={CENTRO} base={287} fonte="Jost" pt={8.5} peso={700} espaco={0.3} maiusculas alinhar="centro" cor={COBRE}>
          {nome}
        </Texto>
      )}
      {telefone !== '' && (
        <Texto x={LARGURA - MARGEM} base={287} fonte="Jost" pt={9.5} alinhar="direita" cor={APAGADA} campo="buffet.telefone">
          {`Tel: ${telefone}`}
        </Texto>
      )}
    </>
  );
}

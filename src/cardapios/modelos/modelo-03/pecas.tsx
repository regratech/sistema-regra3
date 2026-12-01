import { useId, type ReactNode } from 'react';
import type { DadosProposta } from '@/cardapios/nucleo/proposta/dados';
import { caixa, mm } from '../comum/folha';
import { Texto } from '../comum/texto';
import {
  ALTURA,
  CHEVRON,
  caminhoDaOnda,
  DIVISA,
  FAIXA,
  LARGURA,
  ONDA_DO_EVENTO,
  ONDAS_TRIPLAS,
  RAIO,
  segmentosDosRaios,
  TRIANGULOS,
} from './formas';

/** Cores dos papéis do modelo. */
export const PRETO = 'var(--cor-destaque)';
export const SOBRE_O_PRETO = 'var(--cor-textoSobreDestaque)';

/** Desenho em SVG no sistema da página inteira (enfeites: não recebem cliques). */
function Desenho(props: { children: ReactNode }) {
  return (
    <svg
      viewBox={`0 0 ${LARGURA} ${ALTURA}`}
      width={mm(LARGURA)}
      height={mm(ALTURA)}
      style={{ ...caixa(0, 0), overflow: 'visible', pointerEvents: 'none' }}
      aria-hidden
    >
      {props.children}
    </svg>
  );
}

/** Faixa preta do rodapé, de borda a borda. */
export function Faixa() {
  return <div style={{ ...caixa(0, FAIXA.y, LARGURA, FAIXA.altura), background: PRETO }} />;
}

/**
 * Instagram à esquerda e "Tel:" à direita, na mesma linha. Com a faixa, os dois ficam na cor sobre o preto; sem a
 * faixa (Investimento e Sobre nós), o Instagram fica no preto (lado branco) e o telefone, no lado preto.
 */
export function ContatosDoRodape(props: { dados: DadosProposta; faixa: boolean }) {
  const telefone = props.dados.buffet.telefone.trim();
  return (
    <>
      <Texto x={24.14} base={280.96} fonte="Yanone Kaffeesatz" pt={16} cor={props.faixa ? SOBRE_O_PRETO : PRETO} campo="buffet.instagram">
        {props.dados.buffet.instagram}
      </Texto>
      {telefone !== '' && (
        <Texto x={484.8} base={280.96} fonte="Yanone Kaffeesatz" pt={16} largura={140} alinhar="direita" cor={SOBRE_O_PRETO} campo="buffet.telefone">
          {`Tel: ${telefone}`}
        </Texto>
      )}
    </>
  );
}

/** Rodapé: com a faixa preta (capa, O evento, cardápio) ou sem ela (Investimento e Sobre nós). */
export function Rodape(props: { dados: DadosProposta; faixa: boolean }) {
  return (
    <>
      {props.faixa && <Faixa />}
      <ContatosDoRodape dados={props.dados} faixa={props.faixa} />
    </>
  );
}

/** Raios pretos da capa (a foto redonda, pintada depois, esconde a parte de dentro). */
export function Raios() {
  return (
    <Desenho>
      {segmentosDosRaios().map((raio, i) => (
        <line key={i} {...raio} stroke={PRETO} strokeWidth={RAIO.espessura} strokeLinecap="round" />
      ))}
    </Desenho>
  );
}

/**
 * Linhas desenhadas numa cor até a divisa (em x) e noutra depois dela: cada cor recorta as mesmas linhas, para a
 * troca ser exata na divisa e as pontas de fora continuarem arredondadas.
 */
function DuasCores(props: { caminhos: string[]; divisa: number; antes: string; depois: string; espessura: number }) {
  const id = useId().replace(/:/g, '');
  const lados = [
    { chave: 'antes', cor: props.antes, x: 0, largura: props.divisa },
    { chave: 'depois', cor: props.depois, x: props.divisa, largura: LARGURA - props.divisa },
  ];
  return (
    <Desenho>
      <defs>
        {lados.map((lado) => (
          <clipPath key={lado.chave} id={`${lado.chave}-${id}`}>
            <rect x={lado.x} y={0} width={lado.largura} height={ALTURA} />
          </clipPath>
        ))}
      </defs>
      {lados.map((lado) => (
        <g key={lado.chave} clipPath={`url(#${lado.chave}-${id})`} fill="none" stroke={lado.cor} strokeWidth={props.espessura} strokeLinecap="round">
          {props.caminhos.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
      ))}
    </Desenho>
  );
}

/** Onda de O evento: branca sobre o bloco preto, preta fora dele. */
export function OndaDoEvento() {
  const { onda, de, ate, divisa, espessura } = ONDA_DO_EVENTO;
  return <DuasCores caminhos={[caminhoDaOnda(onda, de, ate)]} divisa={divisa} antes={SOBRE_O_PRETO} depois={PRETO} espessura={espessura} />;
}

/** Metade direita preta (Investimento e Sobre nós). */
export function MetadePreta() {
  return <div style={{ ...caixa(DIVISA, 0, LARGURA - DIVISA, ALTURA), background: PRETO }} />;
}

/** Três ondas sobre a divisão: pretas no lado branco, brancas no lado preto. */
export function OndasTriplas() {
  const { meios, amplitude, periodo, origem, de, ate, espessura } = ONDAS_TRIPLAS;
  const caminhos = meios.map((meio) => caminhoDaOnda({ meio, amplitude, periodo, origem }, de, ate));
  return <DuasCores caminhos={caminhos} divisa={DIVISA} antes={PRETO} depois={SOBRE_O_PRETO} espessura={espessura} />;
}

/** Quatro chevrons (">" só em contorno) a partir de `x`, centrados na altura `meio`. */
export function Chevrons(props: { x: number; meio: number }) {
  const topo = props.meio - CHEVRON.altura / 2;
  return (
    <Desenho>
      {Array.from({ length: CHEVRON.quantos }, (_, i) => (
        <polygon
          key={i}
          points={CHEVRON.pontos}
          transform={`translate(${props.x + i * CHEVRON.passo} ${topo})`}
          fill="var(--cor-fundo)"
          stroke={PRETO}
          strokeWidth={CHEVRON.espessura}
          strokeLinejoin="miter"
        />
      ))}
    </Desenho>
  );
}

/** Triângulos em contorno no canto inferior direito das páginas de colunas. */
export function Triangulos() {
  return (
    <Desenho>
      {TRIANGULOS.pontos.map((pontos) => (
        <polygon key={pontos} points={pontos} fill="none" stroke={PRETO} strokeWidth={TRIANGULOS.espessura} strokeLinejoin="miter" />
      ))}
    </Desenho>
  );
}

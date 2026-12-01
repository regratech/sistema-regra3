import type { DadosProposta } from '@/cardapios/nucleo/proposta/dados';
import { caixa, mm } from '../comum/folha';
import { Logo } from '../comum/foto';
import { Texto } from '../comum/texto';
import type { ApoioDoModelo } from '../tipos';
import { RISQUINHO, TRACO_VERDE } from './formas';
import texturaAltoDireita from './fotos/textura-alto-direita.png';
import texturaAltoEsquerda from './fotos/textura-alto-esquerda.png';
import texturaBaixoEsquerda from './fotos/textura-baixo-esquerda.png';

/** Traço verde (pincelada) sob o título das páginas internas. */
export function TracoVerde() {
  return (
    <svg viewBox="0 0 90 60" width={mm(90)} height={mm(60)} style={caixa(0, 0)} aria-hidden>
      <path d={TRACO_VERDE} fill="var(--cor-destaque)" />
      <path d={RISQUINHO} stroke="var(--cor-destaque)" strokeWidth={0.6} strokeLinecap="round" fill="none" />
    </svg>
  );
}

/** Onde cada textura fica na página (mm), como no arquivo da Regra 3. */
const TEXTURAS = {
  altoEsquerda: { imagem: texturaAltoEsquerda, x: 0, y: 0, largura: 21.5, altura: 82 },
  altoDireita: { imagem: texturaAltoDireita, x: 177.6, y: 0, largura: 32.4, altura: 83.9 },
  baixoEsquerda: { imagem: texturaBaixoEsquerda, x: 0, y: 215, largura: 25, altura: 82 },
};

/** Linhas onduladas finíssimas num canto da página: a própria textura do arquivo da Regra 3 (imagem com fundo vazado). */
export function Textura(props: { onde: keyof typeof TEXTURAS }) {
  const { imagem, x, y, largura, altura } = TEXTURAS[props.onde];
  return <img src={imagem} alt="" aria-hidden style={caixa(x, y, largura, altura)} />;
}

/** Logo e contatos no rodapé (logo pequeno ou grande, como nas páginas do modelo). */
export function Rodape(props: { dados: DadosProposta; apoio: ApoioDoModelo; logo: 'pequeno' | 'grande' }) {
  const { dados } = props;
  const logo = props.logo === 'grande' ? { x: 167.2, y: 252.9, largura: 21.8, altura: 23.0 } : { x: 171.1, y: 256.9, largura: 18.0, altura: 19.2 };
  return (
    <>
      <Logo arquivo={dados.buffet.logo} urlDaFoto={props.apoio.urlDaFoto} {...logo} alinhamento="center bottom" />
      <Texto x={180.1} base={282.3} fonte="Gilda Display" pt={10.7} espaco={0.067} alinhar="centro" cor="var(--cor-destaque)" campo="buffet.instagram">
        {dados.buffet.instagram}
      </Texto>
      <Texto x={180.1} base={287.7} fonte="Gilda Display" pt={10.7} espaco={0.067} alinhar="centro" cor="var(--cor-destaque)" campo="buffet.telefone">
        {dados.buffet.telefone}
      </Texto>
    </>
  );
}

/** Logo no alto, à direita (História e Saudação). */
export function LogoNoAlto(props: { dados: DadosProposta; apoio: ApoioDoModelo }) {
  return <Logo arquivo={props.dados.buffet.logo} urlDaFoto={props.apoio.urlDaFoto} x={171.1} y={21.0} largura={18.0} altura={19.2} />;
}

/** Título de página em maiúsculas com o traço verde embaixo (Cardápio, Adicionais, Sobre nós). */
export function TituloComTraco(props: { texto: string; pt?: number; campo?: string }) {
  return (
    <>
      <Texto x={5.3} base={43.6} fonte="Lato" pt={props.pt ?? 36} maiusculas campo={props.campo}>
        {props.texto}
      </Texto>
      <TracoVerde />
    </>
  );
}

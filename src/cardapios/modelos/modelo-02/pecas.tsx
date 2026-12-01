import type { DadosProposta } from '@/cardapios/nucleo/proposta/dados';
import { caixa, mm } from '../comum/folha';
import { Foto } from '../comum/foto';
import { larguraDoTexto } from '../comum/larguras';
import { METRICAS, PT, Texto } from '../comum/texto';
import type { ApoioDoModelo } from '../tipos';
import { ARCO_DOS_PAINEIS } from './formas';
import fundoDosPaineis from './fotos/fundo-slides-04-05-06.jpg';

/** Peças do Modelo 02 que se repetem nas páginas (medidas em mm, do arquivo da Regra 3). */

/** Espaço que o letter-spacing do CSS deixa depois da última letra (mm): tira do centro e da direita. */
export const espacoNoFim = (pt: number, espaco: number): number => pt * PT * espaco;

/**
 * Entrelinha (mm) de um texto que quebra em várias linhas num tamanho que o modelo só mostra em uma linha (frase
 * de destaque e forma de pagamento em 15,6 pt; 9,6 pt): a mesma proporção do texto dos painéis (6,9 mm em 13,8 pt).
 */
export const entrelinha = (pt: number): number => (pt * 6.9) / 13.8;

/** Linhas finas em arco, por baixo das fotos e dos textos: pêssego dos títulos a 15%, traço de 0,45 mm. */
export function Arcos(props: { caminhos: string[] }) {
  return (
    <svg viewBox="0 0 210 297" width={mm(210)} height={mm(297)} style={caixa(0, 0)} aria-hidden>
      {props.caminhos.map((d) => (
        <path key={d} d={d} fill="none" stroke="var(--cor-titulo)" strokeOpacity={0.15} strokeWidth={0.45} />
      ))}
    </svg>
  );
}

/**
 * Rodapé de contatos: caixa dourada com a linha até a borda da página; o Instagram no lugar do site do modelo
 * e o telefone (seção 9.1). No Sobre nós, a caixa fica na cor do fundo (`invertido`).
 */
export function Rodape(props: { dados: DadosProposta; invertido?: boolean }) {
  const cor = props.invertido ? 'var(--cor-fundo)' : 'var(--cor-destaque)';
  const texto = { fonte: 'Playfair Display', pt: 9.5, peso: 480, espaco: 0.12 } as const;
  // Centro da caixa (157,06 mm), mais meio espaço entre letras que o CSS põe depois da última.
  const x = 157.06 + espacoNoFim(texto.pt, texto.espaco) / 2;
  const estilo = { fontVariantNumeric: 'lining-nums' } as const;
  return (
    <>
      <div style={{ ...caixa(124.46, 280.1, 65.2, 10.54), background: cor }} />
      <div style={{ ...caixa(189.66, 285.37 - 0.225, 20.34, 0.45), background: cor }} />
      <Texto x={x} base={283.22} {...texto} alinhar="centro" style={estilo} campo="buffet.instagram">
        {props.dados.buffet.instagram}
      </Texto>
      <Texto x={x} base={288.56} {...texto} alinhar="centro" style={estilo} campo="buffet.telefone">
        {props.dados.buffet.telefone}
      </Texto>
    </>
  );
}

/**
 * Páginas com painéis (cardápio e investimento): duas linhas, cada uma com a foto à esquerda e o painel de borda
 * branca à direita. Medidas das três páginas do modelo, com o painel e a foto de baixo alinhados aos de cima.
 */
export const LINHAS_DOS_PAINEIS = [21.0, 151.33] as const;
export const FOTO_DO_PAINEL = { x: 21.02, largura: 62.96 };
export const PAINEL = { x: 89.48, largura: 99.49, altura: 123.56 };
/** Área do texto dentro do painel: 6 mm de cada lado; o texto termina 2 mm acima da borda de baixo (`fim`, a partir do alto do painel). */
export const TEXTO_DO_PAINEL = { x: PAINEL.x + 6, largura: 87.5, fim: 121.2 };
/** Linha de base do título do painel, a partir do alto do painel (+16,7 e +18,0 no modelo: um valor só). */
const BASE_DO_TITULO_DO_PAINEL = 17.3;
/** Um título comprido (ex.: um momento renomeado) diminui até 18 pt para caber no painel. */
const TITULO_DO_PAINEL = { pt: 46, minimo: 18 };
/** Fim da caixa do título do painel (a descida das letras em 46 pt), a partir do alto do painel. */
export const FIM_DO_TITULO_DO_PAINEL = BASE_DO_TITULO_DO_PAINEL + METRICAS['Ms Madi'].descendente * TITULO_DO_PAINEL.pt * PT;

/** Fundo das páginas com painéis (a pedra escura do arquivo da Regra 3, com a foto de fundo dele) e a linha em arco. */
export function FundoDosPaineis() {
  return (
    <>
      <div className="m02-fundo-dos-paineis" style={{ ...caixa(0, 0, 210, 297), backgroundImage: `url("${fundoDosPaineis}")`, backgroundSize: '100% 100%' }} />
      <Arcos caminhos={[ARCO_DOS_PAINEIS]} />
    </>
  );
}

/** Título à mão do painel: 46 pt; um título comprido diminui até caber numa linha, entre as margens do painel. */
export function tamanhoDoTituloDoPainel(titulo: string): number {
  const largura = larguraDoTexto(titulo, 'Ms Madi 400', TITULO_DO_PAINEL.pt);
  if (largura <= TEXTO_DO_PAINEL.largura) return TITULO_DO_PAINEL.pt;
  return Math.max(TITULO_DO_PAINEL.minimo, Math.floor(((TITULO_DO_PAINEL.pt * TEXTO_DO_PAINEL.largura) / largura) * 10) / 10);
}

/** Painel sem preenchimento, com borda branca de 0,5 mm e o título à mão centrado. */
/** `altura`: a do painel (a padrão, ou a alta quando a página tem um título só). */
export function Painel(props: { y: number; titulo: string; campo?: string; altura?: number }) {
  return (
    <>
      <div className="m02-painel" style={caixa(PAINEL.x, props.y, PAINEL.largura, props.altura ?? PAINEL.altura)} />
      <Texto
        x={PAINEL.x + PAINEL.largura / 2}
        base={props.y + BASE_DO_TITULO_DO_PAINEL}
        fonte="Ms Madi"
        pt={tamanhoDoTituloDoPainel(props.titulo)}
        alinhar="centro"
        cor="var(--cor-titulo)"
        campo={props.campo}
      >
        {props.titulo}
      </Texto>
    </>
  );
}

/** Foto à esquerda do painel (cantos retos). */
export function FotoDoPainel(props: { y: number; arquivo: string | null | undefined; padrao?: string; apoio: ApoioDoModelo; campo: string; rotulo: string; altura?: number }) {
  return (
    <Foto
      arquivo={props.arquivo}
      padrao={props.padrao}
      urlDaFoto={props.apoio.urlDaFoto}
      x={FOTO_DO_PAINEL.x}
      y={props.y}
      largura={FOTO_DO_PAINEL.largura}
      altura={props.altura ?? PAINEL.altura}
      forma={{ tipo: 'retangulo' }}
      campo={props.campo}
      rotulo={props.rotulo}
    />
  );
}

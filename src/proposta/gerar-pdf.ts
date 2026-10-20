// O PDF da proposta e do resumo como ARQUIVO (16/10/2026, pedido da dona: "faz
// o pdf entrar sozinho no histórico"). Até aqui o PDF saía pela impressão do
// navegador ("Salvar como PDF"), que não devolve o arquivo para o sistema; para
// anexar no histórico e baixar com um clique, o arquivo nasce aqui mesmo, no
// navegador:
//   1. as páginas são montadas fora da tela (num canto que ninguém vê, mas com
//      leiaute de verdade: display none não mede nada), no tamanho real do modelo;
//   2. espera as letras e as fotos, como a impressão;
//   3. cada página vira uma imagem (html2canvas, com o dobro da resolução da
//      tela) e entra numa folha do PDF (jsPDF) do tamanho do modelo.
// O PDF é de imagens: o texto não se seleciona, mas sai igual à prévia. O
// html2canvas e o jsPDF entram só quando alguém gera o PDF (import tardio),
// fora do pacote principal do app.
import { createElement, type ReactElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type { ApoioDoModelo, DadosProposta, ModeloDeProposta } from '@/proposta/nucleo';
import type { ResumoImpressoProps } from '@/components/proposta/ResumoImpresso';
import { FolhaDaPagina, PX_POR_MM } from './modelos/comum/previa';
import { esperarFontesEFotos } from './esperar-fontes-e-fotos';
import './modelos/comum/folha.css';

/** Pixels da imagem por pixel da tela: 2 deixa a letra nítida no papel sem pesar demais. */
const ESCALA = 2;
/**
 * A qualidade do JPEG de cada página, da melhor para a mais leve. O histórico aceita até 10 MB por arquivo
 * (gatilho lead_evento_da_tela): se o PDF passa do limite, ele é refeito com a qualidade seguinte.
 */
const QUALIDADES = [0.92, 0.8, 0.65] as const;
const LIMITE_DO_ARQUIVO = 9.5 * 1024 * 1024;

/** A folha do resumo (A4) e o respiro das páginas seguintes, os mesmos da impressão (resumo-impresso.css). */
const A4 = { largura: 210, altura: 297 } as const;
const MARGEM_DE_CIMA = 16;
const MARGEM_DE_BAIXO = 18;

/** As páginas do modelo, uma por folha no tamanho do modelo, num PDF. */
export async function gerarPdfDaProposta(args: {
  modelo: ModeloDeProposta;
  dados: DadosProposta;
  apoio: ApoioDoModelo;
}): Promise<Blob> {
  const { modelo, dados, apoio } = args;
  const paginas = modelo.paginas(dados, apoio);
  if (paginas.length === 0) throw new Error('A proposta não tem nenhuma página para o PDF.');
  const formato = modelo.manifesto.formato;

  // Cada página na mesma folha da impressão (Folha com as cores da proposta), no tamanho real em mm.
  const conteudo = createElement(
    'div',
    null,
    paginas.map((pagina) =>
      createElement('div', { key: pagina.chave, 'data-pagina-do-pdf': '' }, createElement(FolhaDaPagina, { modelo, dados, pagina })),
    ),
  );

  return montarForaDaTela(conteudo, async (caixa, html2canvas) => {
    const folhas: HTMLCanvasElement[] = [];
    try {
      for (const pagina of caixa.querySelectorAll<HTMLElement>('[data-pagina-do-pdf]')) {
        const folha = (pagina.firstElementChild as HTMLElement | null) ?? pagina;
        folhas.push(await capturar(html2canvas, folha, caixa));
      }
      return await pdfMaisLeveQueOLimite(async (qualidade) => {
        const { jsPDF } = await import('jspdf');
        const orientacao = formato.largura > formato.altura ? 'landscape' : 'portrait';
        const pdf = new jsPDF({ orientation: orientacao, unit: 'mm', format: [formato.largura, formato.altura], compress: true });
        folhas.forEach((folha, i) => {
          if (i > 0) pdf.addPage([formato.largura, formato.altura], orientacao);
          pdf.addImage(folha.toDataURL('image/jpeg', qualidade), 'JPEG', 0, 0, formato.largura, formato.altura);
        });
        return pdf.output('blob');
      });
    } finally {
      folhas.forEach(soltarImagem);
    }
  });
}

/** O resumo do evento (A4) num PDF. */
export async function gerarPdfDoResumo(props: ResumoImpressoProps): Promise<Blob> {
  const { default: ResumoImpresso } = await import('@/components/proposta/ResumoImpresso');
  const conteudo = createElement('div', { style: { width: `${A4.largura}mm`, background: '#ffffff' } }, createElement(ResumoImpresso, props));

  return montarForaDaTela(conteudo, async (caixa, html2canvas) => {
    const documento = caixa.querySelector<HTMLElement>('.resumo-folha') ?? (caixa.firstElementChild as HTMLElement);
    // A folha como na impressão (o @media print do resumo-impresso.css não vale aqui): a largura do A4 inteira,
    // com o respiro do papel e sem a sombra da tela.
    for (const [propriedade, valor] of [
      ['width', `${A4.largura}mm`],
      ['max-width', 'none'],
      ['margin', '0'],
      ['padding', `${MARGEM_DE_CIMA}mm 16mm ${MARGEM_DE_BAIXO}mm`],
      ['box-shadow', 'none'],
    ] as const) {
      documento.style.setProperty(propriedade, valor, 'important');
    }
    const blocos = blocosQueNaoSeParte(documento);
    const imagem = await capturar(html2canvas, documento, caixa);
    try {
      // O resumo cresce com o cardápio: a imagem comprida é repartida em folhas A4.
      const pxDaTelaPorPxDaImagem = (A4.largura * PX_POR_MM) / imagem.width;
      const alturaNaTela = imagem.height * pxDaTelaPorPxDaImagem;
      const alturaDaImagemMm = (imagem.height / imagem.width) * A4.largura;
      const fatias = fatiasDoResumo(alturaNaTela, blocos);

      return await pdfMaisLeveQueOLimite(async (qualidade) => {
        const { jsPDF } = await import('jspdf');
        const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [A4.largura, A4.altura], compress: true });
        const dadosDaImagem = imagem.toDataURL('image/jpeg', qualidade);
        fatias.forEach((fatia, i) => {
          if (i > 0) pdf.addPage([A4.largura, A4.altura], 'portrait');
          // A mesma imagem em todas as folhas (o apelido faz o jsPDF guardá-la uma vez só), deslocada para mostrar
          // a fatia; o que sobra acima e abaixo dela é coberto de branco, que é a margem da folha.
          const topo = i === 0 ? 0 : MARGEM_DE_CIMA;
          pdf.addImage(dadosDaImagem, 'JPEG', 0, topo - fatia.inicio / PX_POR_MM, A4.largura, alturaDaImagemMm, 'resumo');
          pdf.setFillColor(255, 255, 255);
          if (topo > 0) pdf.rect(0, 0, A4.largura, topo, 'F');
          const fim = topo + (fatia.fim - fatia.inicio) / PX_POR_MM;
          if (fim < A4.altura) pdf.rect(0, fim, A4.largura, A4.altura - fim, 'F');
        });
        return pdf.output('blob');
      });
    } finally {
      soltarImagem(imagem);
    }
  });
}

/** Baixa o arquivo no computador de quem clicou. */
export function baixarArquivo(blob: Blob, nomeArquivo: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeArquivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// ── A repartição do resumo em folhas ──────────────────────────────────────

/** Um trecho do documento (em px da tela, do topo do documento) que não deve ser cortado ao meio. */
export interface BlocoDoResumo {
  topo: number;
  base: number;
}

/** Uma folha do resumo: o trecho do documento que ela mostra, em px da tela. */
export interface FatiaDoResumo {
  inicio: number;
  fim: number;
}

/**
 * Onde cortar o resumo comprido em folhas A4. A primeira folha leva o topo do documento (que já tem o respiro de
 * cima) e deixa a margem de baixo; as seguintes têm as duas margens. O corte sobe até o começo do bloco que ele
 * partiria ao meio (uma linha, um item, um título do cardápio), menos quando isso esvaziaria a folha: aí o bloco
 * grande é cortado e vale o bloco menor de dentro dele.
 */
export function fatiasDoResumo(alturaTotal: number, blocos: readonly BlocoDoResumo[]): FatiaDoResumo[] {
  const fatias: FatiaDoResumo[] = [];
  let inicio = 0;
  for (let n = 0; ; n++) {
    // A última folha leva o respiro de baixo do próprio documento.
    const cabeNaUltima = (n === 0 ? A4.altura : A4.altura - MARGEM_DE_CIMA) * PX_POR_MM;
    if (alturaTotal - inicio <= cabeNaUltima + 1) {
      fatias.push({ inicio, fim: alturaTotal });
      return fatias;
    }
    const cabe = (n === 0 ? A4.altura - MARGEM_DE_BAIXO : A4.altura - MARGEM_DE_CIMA - MARGEM_DE_BAIXO) * PX_POR_MM;
    const minimo = inicio + cabe * 0.25;
    let corte = inicio + cabe;
    for (let mudou = true; mudou; ) {
      mudou = false;
      for (const b of blocos) {
        if (b.topo < corte && b.base > corte && b.topo > minimo) {
          corte = b.topo;
          mudou = true;
        }
      }
    }
    fatias.push({ inicio, fim: corte });
    inicio = corte;
  }
}

/** Os blocos do resumo que não devem ser partidos, medidos na tela a partir do topo do documento. */
function blocosQueNaoSeParte(documento: HTMLElement): BlocoDoResumo[] {
  const topo = documento.getBoundingClientRect().top;
  const blocos: BlocoDoResumo[] = [];
  documento.querySelectorAll('.resumo-quebra, header, footer, h2, h3, h4, p, dt, dd, li, tr').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.height > 0) blocos.push({ topo: r.top - topo, base: r.bottom - topo });
  });
  return blocos;
}

// ── Montagem fora da tela e captura ───────────────────────────────────────

type Html2Canvas = (typeof import('html2canvas'))['default'];

/**
 * Monta o conteúdo num canto fora da tela, espera letras e fotos, prepara o que o html2canvas não sabe desenhar e
 * entrega para o trabalho. A caixa sai da página no fim, também quando dá erro.
 */
async function montarForaDaTela<T>(
  conteudo: ReactElement,
  trabalho: (caixa: HTMLElement, html2canvas: Html2Canvas) => Promise<T>,
): Promise<T> {
  const { default: html2canvas } = await import('html2canvas');
  const caixa = document.createElement('div');
  caixa.setAttribute('aria-hidden', 'true');
  caixa.setAttribute('data-pdf-fora-da-tela', '');
  Object.assign(caixa.style, {
    position: 'fixed',
    left: '-100000px',
    top: '0',
    width: 'max-content',
    pointerEvents: 'none',
    background: '#ffffff',
  });
  document.body.appendChild(caixa);
  const medida = document.createElement('style');
  medida.textContent = MEDIDA_DA_LETRA;
  document.head.appendChild(medida);
  const raiz = createRoot(caixa);
  try {
    flushSync(() => raiz.render(conteudo));
    await esperarFontesEFotos();
    await prepararParaCaptura(caixa);
    return await trabalho(caixa, html2canvas);
  } finally {
    raiz.unmount();
    caixa.remove();
    medida.remove();
  }
}

/**
 * Para achar a linha de base de cada letra, o html2canvas põe na página uma caixa escondida com um texto e uma
 * imagem de 1 px alinhada na base. O Tailwind (preflight) faz toda imagem virar bloco, a imagem cai para baixo da
 * linha e o texto do PDF saía mais baixo do que na tela (no selo do Instagram do Modelo 02, quase 1 mm). Enquanto o
 * PDF é gerado, a imagem dessa caixa volta a ficar na linha.
 */
const MEDIDA_DA_LETRA =
  'body > div[style*="visibility: hidden"][style*="white-space: nowrap"] > img { display: inline !important; }';

function capturar(html2canvas: Html2Canvas, alvo: HTMLElement, caixa: HTMLElement): Promise<HTMLCanvasElement> {
  return html2canvas(alvo, {
    scale: ESCALA,
    useCORS: true,
    backgroundColor: '#ffffff',
    logging: false,
    // O html2canvas copia a página inteira antes de desenhar: o resto do app na cópia é só peso (e risco de erro
    // num estilo que ele não lê). Ficam a caixa da proposta e os estilos.
    ignoreElements: (el) =>
      el.parentElement === document.body && el !== caixa && !(el instanceof HTMLStyleElement || el instanceof HTMLLinkElement),
    onclone: (_copia, alvoNaCopia) => svgsSemPosicao(alvoNaCopia),
  });
}

/**
 * O html2canvas desenha cada SVG como uma imagem à parte, levando junto todo o estilo calculado dele, inclusive a
 * posição na folha (position absolute, left em px). Dentro da imagem essa posição empurra o desenho para fora: a foto
 * do Modelo 03 em O evento (left 270 mm) saía em branco. Na cópia que ele desenha, a posição passa para uma caixa em
 * volta do SVG, com a mesma medida, e o SVG fica parado dentro dela: o lugar na folha é o mesmo.
 */
function svgsSemPosicao(alvo: HTMLElement): void {
  const documento = alvo.ownerDocument;
  for (const svg of Array.from(alvo.querySelectorAll('svg'))) {
    if (svg.parentElement?.closest('svg')) continue;
    const estilo = svg.style;
    const posicao = estilo.getPropertyValue('position');
    const transformado = ['transform', 'translate', 'rotate', 'scale'].some((p) => {
      const v = estilo.getPropertyValue(p);
      return v !== '' && v !== 'none';
    });
    if ((posicao === '' || posicao === 'static') && !transformado) continue;
    const caixa = documento.createElement('div');
    caixa.style.cssText = estilo.cssText;
    if (estilo.getPropertyValue('display') === 'inline') caixa.style.setProperty('display', 'inline-block');
    svg.parentNode?.insertBefore(caixa, svg);
    caixa.appendChild(svg);
    for (const [propriedade, valor] of [
      ['position', 'static'],
      ['inset', 'auto'],
      ['margin', '0'],
      ['transform', 'none'],
      ['translate', 'none'],
      ['rotate', 'none'],
      ['scale', 'none'],
      ['display', 'block'],
    ] as const) {
      estilo.setProperty(propriedade, valor);
    }
  }
}

/** Refaz o PDF com menos qualidade enquanto ele passa do limite do histórico (a última tentativa fica como está). */
async function pdfMaisLeveQueOLimite(montar: (qualidade: number) => Promise<Blob>): Promise<Blob> {
  let pdf: Blob | null = null;
  for (const qualidade of QUALIDADES) {
    pdf = await montar(qualidade);
    if (pdf.size <= LIMITE_DO_ARQUIVO) break;
  }
  return pdf as Blob;
}

/** Libera a memória da imagem (cada página A4 em dobro passa de 14 MB descomprimida). */
function soltarImagem(imagem: HTMLCanvasElement): void {
  try {
    imagem.width = 0;
    imagem.height = 0;
  } catch {
    // Sem a memória de volta, só demora mais para o navegador recolher.
  }
}

// ── O que o html2canvas não desenha sozinho ───────────────────────────────
// O html2canvas redesenha a página com as regras dele, e algumas coisas dos modelos ficariam erradas no PDF. Antes
// da captura, a cópia fora da tela é ajustada (é só dela: a tela de quem usa não muda):
//   * a foto dos espaços com forma é um <image> dentro de um SVG, que ele desenha como uma imagem à parte, e imagem
//     SVG não busca nada de fora: sem trazer a foto para dentro (data URL), o espaço sai vazio;
//   * pelo mesmo motivo, o texto dentro de um SVG (a capa do Modelo 02) sairia com a letra do sistema: a letra
//     entra no próprio SVG;
//   * ele não conhece o object-fit e esticaria o logo: a imagem vira o fundo da caixa, com o mesmo encaixe;
//   * ele não lê as cores novas do CSS (color-mix, que o navegador devolve como color(srgb ...)) e para com erro:
//     essas cores viram rgb.

const SVG_NS = 'http://www.w3.org/2000/svg';
const GIF_TRANSPARENTE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
/** Os arquivos já trazidos (fotos e letras), pelo endereço: a mesma foto em várias páginas é baixada uma vez. */
const emDataUrlPorEndereco = new Map<string, Promise<string | null>>();

async function prepararParaCaptura(caixa: HTMLElement): Promise<void> {
  await fotosDosSvgsParaDentro(caixa);
  await letrasDosSvgsParaDentro(caixa);
  encaixeDasImagensNoFundo(caixa);
  coresQueOHtml2canvasLe(caixa);
}

function emDataUrl(endereco: string): Promise<string | null> {
  if (endereco.startsWith('data:')) return Promise.resolve(endereco);
  let pronto = emDataUrlPorEndereco.get(endereco);
  if (!pronto) {
    pronto = (async () => {
      try {
        const resposta = await fetch(endereco, { mode: 'cors', credentials: 'omit' });
        if (!resposta.ok) return null;
        const arquivo = await resposta.blob();
        return await new Promise<string | null>((resolver) => {
          const leitor = new FileReader();
          leitor.onload = () => resolver(typeof leitor.result === 'string' ? leitor.result : null);
          leitor.onerror = () => resolver(null);
          leitor.readAsDataURL(arquivo);
        });
      } catch {
        return null;
      }
    })();
    emDataUrlPorEndereco.set(endereco, pronto);
    // Endereço que falhou (ex.: link assinado vencido) tenta de novo na próxima vez.
    void pronto.then((dados) => {
      if (dados === null) emDataUrlPorEndereco.delete(endereco);
    });
  }
  return pronto;
}

async function fotosDosSvgsParaDentro(caixa: HTMLElement): Promise<void> {
  const imagens = [...caixa.querySelectorAll('image')];
  await Promise.all(
    imagens.map(async (imagem) => {
      const endereco = imagem.getAttribute('href') ?? imagem.getAttribute('xlink:href');
      if (!endereco || endereco.startsWith('data:')) return;
      const dados = await emDataUrl(new URL(endereco, document.baseURI).href);
      // A foto que não veio fica com o endereço: o espaço sai vazio, mas o PDF sai.
      if (dados) imagem.setAttribute('href', dados);
    }),
  );
}

/** As regras @font-face das folhas de estilo da página (as de outro domínio, que não se deixam ler, ficam de fora). */
function regrasDeLetra(): CSSFontFaceRule[] {
  const regras: CSSFontFaceRule[] = [];
  const visitar = (lista: CSSRuleList) => {
    for (const regra of Array.from(lista)) {
      if (typeof CSSFontFaceRule !== 'undefined' && regra instanceof CSSFontFaceRule) regras.push(regra);
      else if ('cssRules' in regra && (regra as CSSGroupingRule).cssRules) visitar((regra as CSSGroupingRule).cssRules);
    }
  };
  for (const folha of Array.from(document.styleSheets)) {
    try {
      visitar(folha.cssRules);
    } catch {
      // Folha de outro domínio.
    }
  }
  return regras;
}

const semAspas = (familia: string) => familia.trim().replace(/^["']|["']$/g, '').toLowerCase();

async function letrasDosSvgsParaDentro(caixa: HTMLElement): Promise<void> {
  const svgs = [...caixa.querySelectorAll('svg')].filter((svg) => svg.querySelector('text'));
  if (svgs.length === 0) return;
  const regras = regrasDeLetra();
  for (const svg of svgs) {
    const familias = new Set<string>();
    svg.querySelectorAll('text, tspan').forEach((texto) => {
      const primeira = getComputedStyle(texto).fontFamily.split(',')[0];
      if (primeira) familias.add(semAspas(primeira));
    });
    const blocos: string[] = [];
    for (const regra of regras) {
      const familia = semAspas(regra.style.getPropertyValue('font-family'));
      if (!familias.has(familia)) continue;
      const url = /url\(\s*(['"]?)([^'")]+)\1\s*\)/.exec(regra.style.getPropertyValue('src'))?.[2];
      if (!url) continue;
      const base = regra.parentStyleSheet?.href ?? document.baseURI;
      const dados = await emDataUrl(new URL(url, base).href);
      if (!dados) continue;
      const detalhes = ['font-style', 'font-weight', 'font-stretch', 'unicode-range']
        .map((p) => {
          const v = regra.style.getPropertyValue(p);
          return v ? `${p}:${v};` : '';
        })
        .join('');
      blocos.push(`@font-face{font-family:"${regra.style.getPropertyValue('font-family').replace(/["']/g, '').trim()}";${detalhes}src:url("${dados}");}`);
    }
    if (blocos.length === 0) continue;
    const estilo = document.createElementNS(SVG_NS, 'style');
    estilo.textContent = blocos.join('');
    svg.insertBefore(estilo, svg.firstChild);
  }
}

function encaixeDasImagensNoFundo(caixa: HTMLElement): void {
  caixa.querySelectorAll('img').forEach((imagem) => {
    const estilo = getComputedStyle(imagem);
    const encaixe = estilo.objectFit;
    if (!encaixe || encaixe === 'fill') return;
    const endereco = imagem.currentSrc || imagem.src;
    if (!endereco || endereco === GIF_TRANSPARENTE) return;
    // "none" é o tamanho natural e "scale-down" o menor entre ele e o "contain": para o logo, "contain" serve.
    const tamanho = encaixe === 'cover' ? 'cover' : 'contain';
    imagem.style.setProperty('background-image', `url("${endereco}")`, 'important');
    imagem.style.setProperty('background-size', tamanho, 'important');
    imagem.style.setProperty('background-position', estilo.objectPosition || '50% 50%', 'important');
    imagem.style.setProperty('background-repeat', 'no-repeat', 'important');
    imagem.removeAttribute('srcset');
    imagem.src = GIF_TRANSPARENTE;
  });
}

/** As funções de cor que o html2canvas 1.4 não lê (ele só conhece rgb, hsl, hexadecimal e os nomes). */
const COR_NOVA = /\b(color-mix|color|oklch|oklab|lab|lch|hwb)\(/i;
const PROPRIEDADES_DE_COR = [
  'color',
  'background-color',
  'background-image',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'outline-color',
  'text-decoration-color',
  'box-shadow',
  'text-shadow',
  '-webkit-text-stroke-color',
] as const;

function coresQueOHtml2canvasLe(caixa: HTMLElement): void {
  const elementos = [caixa, ...caixa.querySelectorAll<HTMLElement | SVGElement>('*')];
  for (const el of elementos) {
    // Dentro do SVG quem desenha é o navegador (o html2canvas faz do SVG uma imagem): só a raiz dele é lida.
    if (el instanceof SVGElement && !(el instanceof SVGSVGElement)) continue;
    const estilo = getComputedStyle(el);
    for (const propriedade of PROPRIEDADES_DE_COR) {
      const valor = estilo.getPropertyValue(propriedade);
      if (!valor || !COR_NOVA.test(valor)) continue;
      const novo = trocarCoresNovas(valor);
      if (novo !== valor) el.style.setProperty(propriedade, novo, 'important');
    }
  }
}

/** Troca cada função de cor nova do valor (que pode estar dentro de um degradê ou de uma sombra) por rgba. */
function trocarCoresNovas(valor: string): string {
  let resultado = '';
  let resto = valor;
  for (let busca = COR_NOVA.exec(resto); busca; busca = COR_NOVA.exec(resto)) {
    const comeco = busca.index;
    let profundidade = 0;
    let fim = comeco + busca[0].length - 1;
    for (; fim < resto.length; fim++) {
      if (resto[fim] === '(') profundidade++;
      else if (resto[fim] === ')' && --profundidade === 0) break;
    }
    const rgba = corEmRgba(resto.slice(comeco, fim + 1));
    // Sem conversão possível, o valor fica como está.
    if (rgba === null) return valor;
    resultado += resto.slice(0, comeco) + rgba;
    resto = resto.slice(fim + 1);
  }
  return resultado + resto;
}

let pincel: CanvasRenderingContext2D | null | undefined;
const rgbaPorCor = new Map<string, string | null>();

/** A cor como o navegador a pinta, lida de um pixel: funciona com qualquer cor que ele conheça. */
function corEmRgba(cor: string): string | null {
  if (rgbaPorCor.has(cor)) return rgbaPorCor.get(cor) ?? null;
  if (pincel === undefined) {
    const tela = document.createElement('canvas');
    tela.width = 1;
    tela.height = 1;
    pincel = tela.getContext('2d', { willReadFrequently: true });
  }
  let rgba: string | null = null;
  if (pincel) {
    pincel.clearRect(0, 0, 1, 1);
    pincel.fillStyle = '#000000';
    pincel.fillStyle = cor;
    pincel.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = pincel.getImageData(0, 0, 1, 1).data;
    rgba = `rgba(${r}, ${g}, ${b}, ${Math.round((a / 255) * 1000) / 1000})`;
  }
  rgbaPorCor.set(cor, rgba);
  return rgba;
}

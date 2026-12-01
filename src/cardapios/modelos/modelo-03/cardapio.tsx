import type { Selo } from '@/cardapios/nucleo/modelo';
import type { DadosProposta, ItemDaProposta, MomentoNaProposta } from '@/cardapios/nucleo/proposta/dados';
import type { VagaDeCardapio } from '@/cardapios/nucleo/proposta/paginacao';
import { descidaParaEquilibrar } from '@/cardapios/nucleo/proposta/paginacao';
import { caixa, campo, mm } from '../comum/folha';
import { Foto } from '../comum/foto';
import { IconeDoSelo, NOMES_DOS_SELOS, SELOS } from '../comum/icones';
import { larguraDoTexto, linhasDoTexto } from '../comum/larguras';
import { PT, Texto, topoPelaBase } from '../comum/texto';
import type { LeiauteDoModelo, ApoioDoModelo } from '../tipos';
import { CHEVRON } from './formas';
import { Chevrons, PRETO, Rodape, Triangulos } from './pecas';

/**
 * Páginas de cardápio do Modelo 03 (medidas em mm, do arquivo da Regra 3):
 * - leiaute A (1ª página de cardápio): o 1º momento, com o título em duas linhas e os chevrons, duas fotos
 *   redondas com legenda, a lista corrida (sem títulos de parte) e a caixa "VEGGIE" com a legenda dos selos;
 * - leiaute B (as seguintes, a última se repete): três momentos em colunas, cada um com foto, título,
 *   descrição e a lista com marcadores.
 * O original não tem lugar para o horário, a frase de destaque nem (na página A) a descrição: eles foram encaixados
 * por decisão da dona, em estilos que o modelo já usa, e só aparecem quando preenchidos.
 */

/** Da linha de base do título do momento à 1ª linha de texto embaixo dele (colunas do modelo: 117,68 → 135,11). */
const DO_TITULO_AO_TEXTO = 17.43;

/** Horário, descrição e frase de destaque do momento, sem espaços nas pontas (vazio = não aparece). */
const textosDoMomento = (momento: MomentoNaProposta) => ({
  horario: momento.horario.trim(),
  descricao: momento.descricao.trim(),
  chamada: momento.chamada.trim(),
});

/** Largura dos ícones dos selos depois do nome (0,84 em cada, 1 mm entre eles, 1,8 mm antes). */
const larguraDosSelos = (quantos: number, pt: number): number => (quantos === 0 ? 0 : 1.8 + quantos * 0.84 * pt * PT + (quantos - 1));

/** Como no modelo: uma lista só sai sem título; com duas partes ou mais, cada parte tem título (só nas colunas). */
const comTitulosDasPartes = (momento: MomentoNaProposta): boolean => momento.partes.length >= 2;

// ——— Leiaute A ———

/** Título do momento em duas linhas escalonadas (80 pt), com os chevrons depois da 1ª linha. */
const TITULO_A = { pt: 80, linha1: { x: 57.96, base: 47.66 }, linha2: { x: 102.96, base: 76.51 }, vaoAntesDosChevrons: 7.16, meioDosChevrons: 10.1 };
/** Até onde o título pode ir (a caixa "VEGGIE" começa em 290,15). */
const FIM_DO_TITULO_A = 285;
/** Duas fotos redondas em diagonal, com a legenda centrada embaixo. */
const FOTOS_A = [
  { x: 15.31, y: 66.06, centro: 55.31, baseDaLegenda: 151.83 },
  { x: 52.25, y: 163.11, centro: 92.25, baseDaLegenda: 251.81 },
];
const DIAMETRO_A = 80;
const LEGENDA_DA_FOTO = { pt: 16, passo: 7.67, largura: 100 };
/**
 * Lista do estilo.css (.m03-lista-a): itens de 23 pt com entrelinha de 11,11 mm e 6,05 mm entre itens (17,16 mm
 * entre as bases de itens de uma linha, como no modelo); a lista vai até 262 mm (9 itens de uma linha).
 */
const LISTA_A = { x: 148.65, base: 108.38, largura: 130, pt: 23, passo: 11.11, entre: 6.05, limite: 262 };
const DESCRICAO_DO_ITEM_A = { pt: 16, passo: 7.67 };
const TOPO_A = topoPelaBase(LISTA_A.base, 'Yanone Kaffeesatz', LISTA_A.pt, LISTA_A.passo);

/**
 * Textos do momento antes da lista (encaixes; .m03-texto-a e .m03-chamada-a do estilo.css): horário e descrição no
 * estilo das descrições das colunas (Yanone 16 pt, #2B2B2B, entrelinha 7,67 mm) e a frase de destaque no dos valores
 * do Investimento (Yanone 30 pt, preto, entrelinha 14,82 mm), na largura da lista, com os 6,05 mm da lista entre os
 * blocos e antes do 1º item. Com algum deles, a coluna começa mais alto: a 1ª linha fica a 17,43 mm da 2ª linha
 * do título, como nas colunas.
 */
const TEXTO_A = { pt: 16, passo: 7.67 };
const CHAMADA_A = { pt: 30, passo: 14.82 };
const TOPO_A_COM_TEXTOS = topoPelaBase(TITULO_A.linha2.base + DO_TITULO_AO_TEXTO, 'Yanone Kaffeesatz', TEXTO_A.pt, TEXTO_A.passo);

/** Alturas (mm) dos textos antes da lista que o momento tem, em ordem: horário, descrição, frase de destaque. */
function alturasDosTextosDeDestaque(momento: MomentoNaProposta): number[] {
  const { horario, descricao, chamada } = textosDoMomento(momento);
  return [
    linhasDoTexto(horario, 'Yanone Kaffeesatz 400', TEXTO_A.pt, LISTA_A.largura) * TEXTO_A.passo,
    linhasDoTexto(descricao, 'Yanone Kaffeesatz 400', TEXTO_A.pt, LISTA_A.largura) * TEXTO_A.passo,
    linhasDoTexto(chamada, 'Yanone Kaffeesatz 400', CHAMADA_A.pt, LISTA_A.largura) * CHAMADA_A.passo,
  ].filter((altura) => altura > 0);
}

/** O que cada peça ocupa na coluna do 1º momento (mm, a partir do topo mais alto); cada peça conta o espaço antes dela. */
export const LEIAUTE_DESTAQUE: LeiauteDoModelo = {
  id: 'destaque',
  vagas: 1,
  fotos: 2,
  legendas: true,
  // A primeira peça não tem o espaço antes dela: a capacidade ganha esse espaço.
  capacidade: LISTA_A.limite - TOPO_A_COM_TEXTOS + LISTA_A.entre,
  propria: true,
  ocupa: {
    // Título e fotos ficam fora da coluna. Sem horário, descrição e frase de destaque, a lista começa onde está no
    // modelo; com eles, a coluna começa mais alto e cada bloco conta o espaço antes dele, como os itens.
    cabecalho: (momento) => {
      const alturas = alturasDosTextosDeDestaque(momento);
      return alturas.length === 0 ? TOPO_A - TOPO_A_COM_TEXTOS : alturas.reduce((soma, altura) => soma + LISTA_A.entre + altura, 0);
    },
    parte: () => 0,
    item: (item) =>
      LISTA_A.entre +
      linhasDoTexto(item.nome, 'Yanone Kaffeesatz 400', LISTA_A.pt, LISTA_A.largura, { pecaNoFim: larguraDosSelos(item.selos.length, LISTA_A.pt) }) * LISTA_A.passo +
      linhasDoTexto(item.descricao, 'Yanone Kaffeesatz 400', DESCRICAO_DO_ITEM_A.pt, LISTA_A.largura) * DESCRICAO_DO_ITEM_A.passo,
    observacao: (momento) =>
      momento.observacao === '' ? 0 : LISTA_A.entre + linhasDoTexto(momento.observacao, 'Yanone Kaffeesatz 400', LISTA_A.pt, LISTA_A.largura) * LISTA_A.passo,
  },
};

/** Caixa "VEGGIE": moldura que sai da página pela direita, título, itens com a folha e a legenda dos selos. */
const VEGGIE = {
  moldura: { x: 290.15, y: 44.75, largura: 556.2 - 290.15, altura: 231.74 - 44.75, borda: 0.54 },
  titulo: { x: 310.98, base: 84.96, pt: 92 },
  /** Itens do estilo.css (.m03-veggie-itens): 23 pt, entrelinha de 11,11 mm e 6,58 mm entre itens (17,69 entre bases). */
  itens: { x: 310.98, base: 117.22, largura: 176, pt: 23, passo: 11.11, entre: 6.58, limite: 200 },
  /** Folha depois do item: altura das maiúsculas, apoiada na linha de base, a 6,2 mm do texto. */
  folha: { tamanho: 7.2, antes: 5.6, abaixo: 0.9 },
};
const TOPO_VEGGIE = topoPelaBase(VEGGIE.itens.base, 'Yanone Kaffeesatz', VEGGIE.itens.pt, VEGGIE.itens.passo);

/**
 * Legenda dos selos (Lato 16,05 pt): nome e ícone, com os espaços do modelo. `largura` é a largura do desenho do
 * ícone no modelo (o ícone fica centrado nela) e `tamanho`, a caixa do ícone.
 */
const LEGENDA = { x: 314.45, base: 215.89, pt: 16.05, meio: 214, antes: 2.76, depois: 8.27 };
const ICONES_DA_LEGENDA: Record<Selo, { largura: number; tamanho: number }> = {
  veggie: { largura: 7.26, tamanho: 7.3 },
  semGluten: { largura: 7.15, tamanho: 8.6 },
  zeroLactose: { largura: 5.53, tamanho: 7.6 },
  favorito: { largura: 4.23, tamanho: 5 },
};

/**
 * Itens da caixa "VEGGIE": os itens com o selo veggie de todos os momentos da proposta, em ordem, até onde a
 * caixa comporta (5 itens de uma linha antes da legenda). `fora` são os que não cabem (o passo 6 avisa).
 */
export function itensDaCaixaVeggie(momentos: readonly MomentoNaProposta[]): { itens: ItemDaProposta[]; fora: ItemDaProposta[] } {
  const veggies = momentos.flatMap((momento) => momento.partes.flatMap((parte) => parte.itens)).filter((item) => item.selos.includes('veggie'));
  const itens: ItemDaProposta[] = [];
  let fundo = TOPO_VEGGIE - VEGGIE.itens.entre;
  for (const item of veggies) {
    const linhas = linhasDoTexto(item.nome.toUpperCase(), 'Yanone Kaffeesatz 300', VEGGIE.itens.pt, VEGGIE.itens.largura, {
      pecaNoFim: VEGGIE.folha.antes + VEGGIE.folha.tamanho,
    });
    const novoFundo = fundo + VEGGIE.itens.entre + linhas * VEGGIE.itens.passo;
    if (novoFundo > VEGGIE.itens.limite) break;
    itens.push(item);
    fundo = novoFundo;
  }
  return { itens, fora: veggies.slice(itens.length) };
}

/** 1ª linha do título: a primeira palavra (ou até a quebra digitada); 2ª linha: o resto. */
export function linhasDoTituloDeDestaque(titulo: string): [string, string] {
  const limpo = titulo.trim();
  const quebra = limpo.indexOf('\n');
  if (quebra >= 0) return [limpo.slice(0, quebra).trim(), limpo.slice(quebra + 1).replace(/\s+/g, ' ').trim()];
  const espaco = limpo.search(/\s/);
  return espaco < 0 ? [limpo, ''] : [limpo.slice(0, espaco), limpo.slice(espaco + 1).replace(/\s+/g, ' ').trim()];
}

/** Tamanho do título: 80 pt como no modelo; um título comprido diminui até caber antes da caixa "VEGGIE". */
function tamanhoDoTituloDeDestaque(linha1: string, linha2: string): number {
  const largura = (texto: string) => larguraDoTexto(texto.toUpperCase(), 'Yanone Kaffeesatz 400', TITULO_A.pt);
  const chevrons = TITULO_A.vaoAntesDosChevrons + (CHEVRON.quantos - 1) * CHEVRON.passo + CHEVRON.largura;
  const cabe1 = (FIM_DO_TITULO_A - TITULO_A.linha1.x - chevrons) / largura(linha1);
  const cabe2 = linha2 === '' ? Infinity : (FIM_DO_TITULO_A - TITULO_A.linha2.x) / largura(linha2);
  return Math.max(30, Math.min(TITULO_A.pt, TITULO_A.pt * cabe1, TITULO_A.pt * cabe2));
}

function TituloDeDestaque(props: { momento: MomentoNaProposta }) {
  const { momento } = props;
  const [linha1, linha2] = linhasDoTituloDeDestaque(momento.titulo);
  const pt = tamanhoDoTituloDeDestaque(linha1, linha2);
  const fimDaLinha1 = TITULO_A.linha1.x + larguraDoTexto(linha1.toUpperCase(), 'Yanone Kaffeesatz 400', pt);
  const nomeDoCampo = `momento.${momento.id}.titulo`;
  return (
    <>
      <Texto x={TITULO_A.linha1.x} base={TITULO_A.linha1.base} fonte="Yanone Kaffeesatz" pt={pt} maiusculas cor={PRETO} campo={nomeDoCampo}>
        {linha1}
      </Texto>
      {linha2 !== '' && (
        <Texto x={TITULO_A.linha2.x} base={TITULO_A.linha2.base} fonte="Yanone Kaffeesatz" pt={pt} maiusculas cor={PRETO} campo={nomeDoCampo}>
          {linha2}
        </Texto>
      )}
      <Chevrons x={fimDaLinha1 + TITULO_A.vaoAntesDosChevrons} meio={TITULO_A.linha1.base - TITULO_A.meioDosChevrons * (pt / TITULO_A.pt)} />
    </>
  );
}

/** Ícones dos selos depois do nome do item, na cor do preto do modelo. */
function Selos(props: { selos: Selo[] }) {
  if (props.selos.length === 0) return null;
  return (
    <span className="m03-selos">
      {props.selos.map((selo) => (
        <IconeDoSelo key={selo} selo={selo} tamanho="0.84em" />
      ))}
    </span>
  );
}

function ItemDaListaDeDestaque(props: { item: ItemDaProposta }) {
  const { item } = props;
  return (
    <li {...campo(`item.${item.id}`)}>
      {item.nome}
      <Selos selos={item.selos} />
      {item.descricao !== '' && <span className="m03-item-descricao-a">{item.descricao}</span>}
    </li>
  );
}

function CaixaVeggie(props: { dados: DadosProposta }) {
  const { itens } = itensDaCaixaVeggie(props.dados.momentos);
  const { moldura } = VEGGIE;
  // Posições da legenda: nome, espaço, ícone (centrado na largura do desenho do modelo), espaço, próximo nome.
  let x = LEGENDA.x;
  const legenda = SELOS.map((selo) => {
    const nome = NOMES_DOS_SELOS[selo];
    const icone = ICONES_DA_LEGENDA[selo];
    const texto = x;
    const inicioDoIcone = texto + larguraDoTexto(nome, 'Lato 400', LEGENDA.pt) + LEGENDA.antes;
    x = inicioDoIcone + icone.largura + LEGENDA.depois;
    return { selo, nome, texto, centroDoIcone: inicioDoIcone + icone.largura / 2, tamanho: icone.tamanho };
  });
  return (
    <>
      <div
        style={{
          ...caixa(moldura.x, moldura.y, moldura.largura, moldura.altura),
          border: `${mm(moldura.borda)} solid var(--cor-texto)`,
        }}
      />
      {itens.length > 0 && (
        <>
          <Texto x={VEGGIE.titulo.x} base={VEGGIE.titulo.base} fonte="Yanone Kaffeesatz" pt={VEGGIE.titulo.pt} cor={PRETO}>
            {NOMES_DOS_SELOS.veggie.toUpperCase()}
          </Texto>
          <ul className="m03-veggie-itens" style={caixa(VEGGIE.itens.x, TOPO_VEGGIE, VEGGIE.itens.largura)}>
            {itens.map((item) => (
              <li key={item.id} {...campo(`item.${item.id}`)}>
                {item.nome}
                <IconeDoSelo
                  selo="veggie"
                  tamanho={mm(VEGGIE.folha.tamanho)}
                  cor={PRETO}
                  style={{ marginLeft: mm(VEGGIE.folha.antes), verticalAlign: mm(-VEGGIE.folha.abaixo) }}
                />
              </li>
            ))}
          </ul>
        </>
      )}
      {legenda.map(({ selo, nome, texto, centroDoIcone, tamanho }) => (
        <div key={selo}>
          <Texto x={texto} base={LEGENDA.base} fonte="Lato" pt={LEGENDA.pt}>
            {nome}
          </Texto>
          <div style={caixa(centroDoIcone - tamanho / 2, LEGENDA.meio - tamanho / 2, tamanho, tamanho)}>
            <IconeDoSelo selo={selo} tamanho={mm(tamanho)} cor={PRETO} style={{ display: 'block' }} />
          </div>
        </div>
      ))}
    </>
  );
}

/** 1ª página de cardápio (leiaute A): o 1º momento e a caixa "VEGGIE". */
export function PaginaDeDestaque(props: { vaga: VagaDeCardapio; dados: DadosProposta; apoio: ApoioDoModelo; padroes: Record<string, string> }) {
  const { momento, continuacao } = props.vaga;
  const itens = momento.partes.flatMap((parte) => parte.itens);
  const { horario, descricao, chamada } = textosDoMomento(momento);
  const comTextos = horario !== '' || descricao !== '' || chamada !== '';
  return (
    <>
      <TituloDeDestaque momento={momento} />
      {!continuacao &&
        FOTOS_A.map((foto, n) => {
          const legenda = momento.fotos[n]?.legenda.trim() ?? '';
          return (
            <div key={n}>
              <Foto
                arquivo={momento.fotos[n]?.arquivo}
                padrao={props.padroes[`momento.${momento.id}.foto.${n}`]}
                urlDaFoto={props.apoio.urlDaFoto}
                x={foto.x}
                y={foto.y}
                largura={DIAMETRO_A}
                altura={DIAMETRO_A}
                forma={{ tipo: 'circulo' }}
                campo={`momento.${momento.id}.foto.${n}`}
                rotulo={`Foto ${n + 1} de ${momento.titulo}`}
              />
              {legenda !== '' && (
                <Texto
                  x={foto.centro}
                  base={foto.baseDaLegenda}
                  fonte="Yanone Kaffeesatz"
                  pt={LEGENDA_DA_FOTO.pt}
                  passo={LEGENDA_DA_FOTO.passo}
                  largura={LEGENDA_DA_FOTO.largura}
                  alinhar="centro"
                  campo={`momento.${momento.id}.legenda.${n}`}
                >
                  {legenda}
                </Texto>
              )}
            </div>
          );
        })}
      {/* O título com página própria e poucos itens: a lista desce para o meio do espaço livre */}
      <div
        className="m03-lista-a"
        style={caixa(LISTA_A.x, (comTextos ? TOPO_A_COM_TEXTOS : TOPO_A) + descidaParaEquilibrar(LEIAUTE_DESTAQUE, props.vaga, props.dados.momentos.find((m) => m.id === momento.id)), LISTA_A.largura)}
      >
        {horario !== '' && (
          <p className="m03-texto-a" {...campo(`momento.${momento.id}.horario`)}>
            {horario}
          </p>
        )}
        {descricao !== '' && (
          <p className="m03-texto-a" {...campo(`momento.${momento.id}.descricao`)}>
            {descricao}
          </p>
        )}
        {chamada !== '' && (
          <p className="m03-chamada-a" {...campo(`momento.${momento.id}.chamada`)}>
            {chamada}
          </p>
        )}
        <ul>
          {itens.map((item) => (
            <ItemDaListaDeDestaque key={item.id} item={item} />
          ))}
        </ul>
        {momento.observacao !== '' && (
          <p className="m03-observacao-a" {...campo(`momento.${momento.id}.observacao`)}>
            {momento.observacao}
          </p>
        )}
      </div>
      <CaixaVeggie dados={props.dados} />
      <Rodape dados={props.dados} faixa />
    </>
  );
}

// ——— Leiaute B ———

/** As três colunas: início do texto, centro do título e a foto redonda (tamanhos e alturas do modelo). */
const COLUNAS = [
  { x: 40.54, centro: 96.26, foto: { x: 56.26, y: 19.49, largura: 80, altura: 80 } },
  { x: 199.75, centro: 255.27, foto: { x: 215.29, y: 15.98, largura: 80.93, altura: 80.92 } },
  { x: 358.55, centro: 414.06, foto: { x: 368.0, y: 9.34, largura: 86.47, altura: 86.47 } },
];
/** Título centrado (35 pt); um título comprido diminui até caber em 148 mm. */
const TITULO_B = { base: 117.68, pt: 35, caixa: 150, cabe: 148 };
/**
 * Estilos do estilo.css: descrição (.m03-descricao) e lista (.m03-lista), em mm. A lista começa 23,22 mm depois da
 * última linha da descrição (1ª base em 173,67 com 3 linhas, a mais usada no modelo) ou em 135,97 sem descrição.
 */
const DESCRICAO_B = { base: 135.11, pt: 16, passo: 7.67, largura: 111, depois: 14.69 };
/**
 * Encaixes (.m03-horario e .m03-chamada do estilo.css). Horário: centrado logo abaixo do título, no estilo das
 * legendas (Yanone 16 pt, #2B2B2B); a 1ª linha cabe entre o título e a descrição sem mexer nela, e cada linha a mais
 * empurra a coluna. Frase de destaque: antes da lista, no estilo do texto de 23 pt, em preto; depois da descrição,
 * uma linha em branco (7,67 mm); dela à lista, o espaço da descrição à lista.
 */
const HORARIO_B = { base: 126.5, pt: 16, passo: 7.67 };
const CHAMADA_B = { pt: 23, passo: 11.11, depoisDaDescricao: 7.67 };
const LISTA_B = { largura: 85.71, recuo: 8.63, pt: 14, passo: 6.88, antes: 1.05, limite: 256 };
/** Título da parte (Jost 700, maiúsculas): 1,89 mm até o 1º item; 6,09 mm depois da parte anterior. */
const PARTE_B = { depois: 1.89, entre: 6.09 };
const DESCRICAO_DO_ITEM_B = { pt: 12, passo: 5.9 };
const TOPO_B = topoPelaBase(DESCRICAO_B.base, 'Yanone Kaffeesatz', DESCRICAO_B.pt, DESCRICAO_B.passo);
const LARGURA_DO_ITEM_B = LISTA_B.largura - LISTA_B.recuo;

/** O que cada peça ocupa numa coluna (mm, com os espaços do modelo), igual ao que a página desenha. */
export const LEIAUTE_COLUNAS: LeiauteDoModelo = {
  id: 'colunas',
  vagas: 3,
  fotos: 1,
  legendas: false,
  capacidade: LISTA_B.limite - TOPO_B,
  ocupa: {
    cabecalho: (momento) => {
      const horario = linhasDoTexto(momento.horario.trim(), 'Yanone Kaffeesatz 400', HORARIO_B.pt, DESCRICAO_B.largura);
      const descricao = linhasDoTexto(momento.descricao, 'Yanone Kaffeesatz 400', DESCRICAO_B.pt, DESCRICAO_B.largura);
      const chamada = linhasDoTexto(momento.chamada.trim(), 'Yanone Kaffeesatz 400', CHAMADA_B.pt, DESCRICAO_B.largura);
      return (
        Math.max(0, horario - 1) * HORARIO_B.passo +
        descricao * DESCRICAO_B.passo +
        (descricao > 0 && chamada > 0 ? CHAMADA_B.depoisDaDescricao : 0) +
        chamada * CHAMADA_B.passo +
        (descricao > 0 || chamada > 0 ? DESCRICAO_B.depois : 0) +
        LISTA_B.antes
      );
    },
    parte: (parte, momento, primeira) =>
      comTitulosDasPartes(momento)
        ? linhasDoTexto(parte.titulo.toUpperCase(), 'Jost 700', LISTA_B.pt, LISTA_B.largura) * LISTA_B.passo + PARTE_B.depois + (primeira ? 0 : PARTE_B.entre)
        : 0,
    item: (item) =>
      linhasDoTexto(item.nome, 'Jost 400', LISTA_B.pt, LARGURA_DO_ITEM_B, { pecaNoFim: larguraDosSelos(item.selos.length, LISTA_B.pt) }) * LISTA_B.passo +
      linhasDoTexto(item.descricao, 'Jost 400', DESCRICAO_DO_ITEM_B.pt, LARGURA_DO_ITEM_B) * DESCRICAO_DO_ITEM_B.passo,
    observacao: (momento) => (momento.observacao === '' ? 0 : linhasDoTexto(momento.observacao, 'Jost 400', LISTA_B.pt, LISTA_B.largura) * LISTA_B.passo),
  },
};

function tamanhoDoTituloDaColuna(titulo: string): number {
  const largura = larguraDoTexto(titulo, 'Yanone Kaffeesatz 400', TITULO_B.pt);
  return largura <= TITULO_B.cabe ? TITULO_B.pt : Math.max(18, (TITULO_B.pt * TITULO_B.cabe) / largura);
}

function ItemDaColuna(props: { item: ItemDaProposta }) {
  const { item } = props;
  return (
    <li className="m03-item" {...campo(`item.${item.id}`)}>
      <span className="m03-marcador" aria-hidden />
      {item.nome}
      <Selos selos={item.selos} />
      {item.descricao !== '' && <span className="m03-item-descricao">{item.descricao}</span>}
    </li>
  );
}

function Coluna(props: { vaga: VagaDeCardapio; coluna: (typeof COLUNAS)[number]; dados: DadosProposta; apoio: ApoioDoModelo; padroes: Record<string, string> }) {
  const { vaga, coluna } = props;
  const { momento } = vaga;
  // A vaga pode ter só uma das partes: os títulos das partes dependem do momento inteiro.
  const inteiro = props.dados.momentos.find((m) => m.id === momento.id) ?? momento;
  const comTitulos = comTitulosDasPartes(inteiro);
  const { horario, chamada } = textosDoMomento(momento);
  return (
    <>
      {/* A foto do título volta na continuação dele (brief de 02/10/2026: a foto do próprio título pode repetir) */}
      <Foto
        arquivo={inteiro.fotos[0]?.arquivo}
        padrao={props.padroes[`momento.${momento.id}.foto.0`]}
        urlDaFoto={props.apoio.urlDaFoto}
        {...coluna.foto}
        forma={{ tipo: 'circulo' }}
        campo={`momento.${momento.id}.foto.0`}
        rotulo={`Foto de ${momento.titulo}`}
      />
      <Texto
        x={coluna.centro}
        base={TITULO_B.base}
        fonte="Yanone Kaffeesatz"
        pt={tamanhoDoTituloDaColuna(momento.titulo)}
        largura={TITULO_B.caixa}
        alinhar="centro"
        cor={PRETO}
        campo={`momento.${momento.id}.titulo`}
      >
        {momento.titulo}
      </Texto>
      <div className="m03-coluna" style={caixa(coluna.x, TOPO_B, DESCRICAO_B.largura)}>
        {horario !== '' && (
          <p className="m03-horario" {...campo(`momento.${momento.id}.horario`)}>
            {horario}
          </p>
        )}
        {momento.descricao !== '' && (
          <p className="m03-descricao" {...campo(`momento.${momento.id}.descricao`)}>
            {momento.descricao}
          </p>
        )}
        {chamada !== '' && (
          <p className="m03-chamada" {...campo(`momento.${momento.id}.chamada`)}>
            {chamada}
          </p>
        )}
        <div className="m03-lista">
          {momento.partes.map((parte) => (
            <section key={parte.id} className="m03-parte">
              {comTitulos && <h3 className="m03-titulo-da-parte">{parte.titulo}</h3>}
              <ul>
                {parte.itens.map((item) => (
                  <ItemDaColuna key={item.id} item={item} />
                ))}
              </ul>
            </section>
          ))}
          {momento.observacao !== '' && (
            <p className="m03-observacao" {...campo(`momento.${momento.id}.observacao`)}>
              {momento.observacao}
            </p>
          )}
        </div>
      </div>
    </>
  );
}

/** Página de colunas (leiaute B): até três momentos, da esquerda para a direita; as colunas sem momento ficam vazias. */
export function PaginaDeColunas(props: { vagas: VagaDeCardapio[]; dados: DadosProposta; apoio: ApoioDoModelo; padroes: Record<string, string> }) {
  return (
    <>
      <Triangulos />
      {props.vagas.map((vaga, i) => (
        <Coluna key={`${vaga.momento.id}-${i}`} vaga={vaga} coluna={COLUNAS[i]} dados={props.dados} apoio={props.apoio} padroes={props.padroes} />
      ))}
      <Rodape dados={props.dados} faixa />
    </>
  );
}

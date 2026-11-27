import type { CSSProperties } from 'react';
import type { DadosProposta, ItemDaProposta, MomentoNaProposta } from '@/cardapios/nucleo/proposta/dados';
import type { LeiauteDeCardapio, VagaDeCardapio } from '@/cardapios/nucleo/proposta/paginacao';
import { descidaParaEquilibrar } from '@/cardapios/nucleo/proposta/paginacao';
import { caixa, campo, mm } from '../comum/folha';
import { Foto } from '../comum/foto';
import { IconeDoSelo } from '../comum/icones';
import { larguraDoMaiorPedaco, linhasDoTexto, type FonteMedida } from '../comum/larguras';
import { PT, topoPelaBase, type Fonte } from '../comum/texto';
import type { LeiauteDoModelo, ApoioDoModelo } from '../tipos';
import { entrelinha, FIM_DO_TITULO_DO_PAINEL, FotoDoPainel, FundoDosPaineis, LINHAS_DOS_PAINEIS, PAINEL, Painel, Rodape, TEXTO_DO_PAINEL } from './pecas';

/**
 * Cardápio do Modelo 02 (medidas em mm, do arquivo da Regra 3). Três leiautes, nesta ordem (o último se repete):
 * - O evento: o 1º momento na metade de baixo da página O evento (título à mão, lista e foto redonda);
 * - página inteira: o 2º momento, com a colagem de fotos, o título serifado com a descrição à esquerda e o
 *   título à mão com a lista à direita;
 * - painéis: dois momentos por página, cada um com a foto à esquerda e o painel de borda branca à direita.
 * Como o modelo não é coerente nos títulos das partes, eles aparecem só quando o momento tem duas partes ou mais;
 * o marcador aparece sempre nos painéis e nunca nos outros leiautes (sugestão da análise).
 * O modelo não tem lugar para o horário e a frase de destaque; por decisão da dona, eles entram logo depois do
 * título à mão, antes da lista, nos estilos do modelo: o horário em 12 pt (como a descrição da "Saida") e a frase
 * de destaque em 15,6 pt (como os valores do investimento). Vazios, não ocupam lugar.
 */

/** Texto base (T7): Jost 360 em 13,8 pt, com +0,015 em entre letras. */
const TEXTO = { pt: 13.8, espaco: 0.015 };
/**
 * Texto menor (T10): 12 pt, +0,01 em, entrelinha 5,79 mm (descrição do item; descrição do momento no painel e em
 * O evento; horário do momento).
 */
const MENOR = { pt: 12, espaco: 0.01, passo: 5.79 };
/** Frase de destaque (T9, o estilo dos valores do investimento): 15,6 pt, sem espaço entre letras, à esquerda. */
const CHAMADA = { pt: 15.6, passo: entrelinha(15.6) };
/** Títulos das partes em maiúsculas (T8): as maiúsculas da Jost são mais largas que as do modelo. */
const ESPACO_DO_TITULO_DA_PARTE = -0.03;
/** Espaço a mais antes do título de uma parte que não é a primeira (13,0 − 6,9 mm nos painéis). */
const ENTRE_PARTES = 6.1;
/** Títulos à mão (T1) de O evento e da página inteira. */
const TITULO_A_MAO = 52;
/** Menor tamanho do título à mão (o mesmo do título do painel). */
const TITULO_A_MAO_MINIMO = 18;

interface EstiloDaLista {
  /** Entrelinha (mm) dos itens, dos títulos das partes e da observação. */
  passo: number;
  /** Espaço entre um item e o seguinte. */
  entreItens: number;
  /** Espaço entre o título da parte e o primeiro item. */
  tituloAteItem: number;
  /** Espaço antes do primeiro item quando o momento não mostra os títulos das partes. */
  semTitulos: number;
  /** Largura do nome do item. */
  item: number;
  /** Largura dos títulos das partes e da observação. */
  largura: number;
}

/** O evento: itens de 10,12 mm em 10,12 mm (entrelinha 6,98), sem marcador, até a foto redonda. */
const LISTA_DO_EVENTO: EstiloDaLista = { passo: 6.98, entreItens: 3.14, tituloAteItem: 3.14, semTitulos: 0, item: 93.5, largura: 93.5 };
/** Página inteira: itens de 10,1 mm em 10,1 mm, sem marcador, na coluna da direita. */
const LISTA_DA_PAGINA: EstiloDaLista = { passo: 6.98, entreItens: 3.12, tituloAteItem: 3.12, semTitulos: 0, item: 93.5, largura: 93.5 };
/**
 * Painel: itens seguidos (6,9 mm) com marcador, o texto 8,3 mm depois do começo da área (o padding-left do
 * estilo.css); do título da parte ao item, 8,6 mm; sem títulos de parte, o 1º item fica na mesma altura (a lista
 * desce 8,6 mm).
 */
const LISTA_DO_PAINEL: EstiloDaLista = {
  passo: 6.9,
  entreItens: 0,
  tituloAteItem: 1.7,
  semTitulos: 8.6,
  item: TEXTO_DO_PAINEL.largura - 8.3,
  largura: TEXTO_DO_PAINEL.largura,
};

/** Largura dos ícones dos selos depois do nome (0,8 em cada, 1 mm entre eles, 1,8 mm antes). */
const larguraDosSelos = (quantos: number): number => (quantos === 0 ? 0 : 1.8 + quantos * 0.8 * TEXTO.pt * PT + (quantos - 1));

const comTitulosDasPartes = (momento: MomentoNaProposta): boolean => momento.partes.length >= 2;

/** Quanto ocupam as partes, os itens e a observação (mm): cada item conta com o espaço que vem depois dele. */
function custosDaLista(estilo: EstiloDaLista): Omit<LeiauteDeCardapio['ocupa'], 'cabecalho'> {
  return {
    parte: (parte, momento, primeira) => {
      if (!comTitulosDasPartes(momento)) return primeira ? estilo.semTitulos : 0;
      const titulo = linhasDoTexto(parte.titulo.toUpperCase(), 'Jost 360', TEXTO.pt, estilo.largura, { espaco: ESPACO_DO_TITULO_DA_PARTE });
      return (primeira ? 0 : ENTRE_PARTES) + titulo * estilo.passo + estilo.tituloAteItem;
    },
    item: (item) => {
      const nome = linhasDoTexto(item.nome, 'Jost 360', TEXTO.pt, estilo.item, { espaco: TEXTO.espaco, pecaNoFim: larguraDosSelos(item.selos.length) });
      const descricao = linhasDoTexto(item.descricao, 'Jost 360', MENOR.pt, estilo.item, { espaco: MENOR.espaco });
      return nome * estilo.passo + descricao * MENOR.passo + estilo.entreItens;
    },
    observacao: (momento) =>
      momento.observacao === ''
        ? 0
        : linhasDoTexto(momento.observacao, 'Jost 360', TEXTO.pt, estilo.largura, { espaco: TEXTO.espaco }) * estilo.passo + estilo.entreItens,
  };
}

/**
 * Altura (mm) do horário e da frase de destaque, cada um com o espaço antes dele (o do título da parte até o item,
 * no leiaute). Vazios, 0.
 */
function alturaDoHorarioEDaChamada(momento: MomentoNaProposta, largura: number, espaco: number): number {
  const horario = linhasDoTexto(momento.horario, 'Jost 360', MENOR.pt, largura, { espaco: MENOR.espaco });
  const chamada = linhasDoTexto(momento.chamada, 'Jost 360', CHAMADA.pt, largura);
  return (horario > 0 ? espaco + horario * MENOR.passo : 0) + (chamada > 0 ? espaco + chamada * CHAMADA.passo : 0);
}

/** Tamanho em que o maior pedaço do texto cabe na largura: o do modelo ou, se não couber, menor (até o mínimo). */
function tamanhoQueCabe(texto: string, fonte: FonteMedida, pt: number, minimo: number, largura: number): number {
  const maior = larguraDoMaiorPedaco(texto, fonte, pt);
  if (maior <= largura) return pt;
  return Math.max(minimo, Math.floor(((pt * largura) / maior) * 10) / 10);
}

/**
 * Tamanho do título à mão de O evento e da página inteira: 52 pt, como no modelo; se uma palavra não cabe na largura
 * do título (ex.: "Almoço/Jantar", que não quebra na barra), ele diminui até ela caber, como o título do painel.
 */
export const tamanhoDoTituloAMao = (titulo: string, largura: number): number =>
  tamanhoQueCabe(titulo, 'Ms Madi 400', TITULO_A_MAO, TITULO_A_MAO_MINIMO, largura);

/**
 * Quanto o título à mão, o horário e a frase de destaque descem a lista (O evento e página inteira): o modelo
 * reserva duas linhas de título; o que passar delas desce a lista.
 */
function cabecaAMais(momento: MomentoNaProposta, titulo: { passo: number; largura: number }, extras: { largura: number; espaco: number }): number {
  const altura = linhasDoTexto(momento.titulo, 'Ms Madi 400', tamanhoDoTituloAMao(momento.titulo, titulo.largura), titulo.largura) * titulo.passo;
  return Math.max(0, altura + alturaDoHorarioEDaChamada(momento, extras.largura, extras.espaco) - 2 * titulo.passo);
}

/** Estilo do título: largura, recuo e entrelinha. */
const estiloDoTitulo = (titulo: { passo: number; largura: number; recuo: number }): CSSProperties => ({
  maxWidth: mm(titulo.largura),
  marginLeft: mm(titulo.recuo),
  lineHeight: mm(titulo.passo),
});

/**
 * Estilo de um título que diminui para caber: o do título e, quando ele diminui, o tamanho e um deslocamento que
 * mantém a linha de base onde o modelo a põe (a entrelinha não muda, então nada mais se move).
 */
function estiloQueCabe(titulo: { base: number; passo: number; largura: number; recuo: number }, fonte: Fonte, ptDoModelo: number, pt: number): CSSProperties {
  if (pt === ptDoModelo) return estiloDoTitulo(titulo);
  const descer = topoPelaBase(titulo.base, fonte, pt, titulo.passo) - topoPelaBase(titulo.base, fonte, ptDoModelo, titulo.passo);
  return { ...estiloDoTitulo(titulo), fontSize: `${pt}pt`, position: 'relative', top: mm(descer) };
}

/** Estilo do título à mão (O evento e página inteira). */
const estiloDoTituloAMao = (titulo: { base: number; passo: number; largura: number; recuo: number }, texto: string): CSSProperties =>
  estiloQueCabe(titulo, 'Ms Madi', TITULO_A_MAO, tamanhoDoTituloAMao(texto, titulo.largura));

/** Duas linhas de título reservadas, como no modelo. */
const duasLinhas = (titulo: { passo: number }): CSSProperties => ({ minHeight: mm(2 * titulo.passo) });

// ---------------------------------------------------------------------------------------------- O evento

/**
 * 1º momento em O evento: título à esquerda da foto redonda (até 85 mm; o horário e a frase de destaque também,
 * alinhados com a lista), lista a partir de 206,29 mm.
 */
const EVENTO = {
  x: 20.94,
  titulo: { base: 155.35, passo: 22.13, largura: 85, recuo: 0 },
  lista: { recuo: 0.15, base: 206.29 },
  /** Fim da lista: a altura da caixa do rodapé (8 itens de 1 linha, como no modelo). */
  limite: 280,
  /** Descrição (o modelo não tem lugar para ela nesta página): depois da lista, em letra menor. */
  antesDaDescricao: 6.1,
};
const TOPO_DO_TITULO_DO_EVENTO = topoPelaBase(EVENTO.titulo.base, 'Ms Madi', TITULO_A_MAO, EVENTO.titulo.passo);
const TOPO_DA_LISTA_DO_EVENTO = topoPelaBase(EVENTO.lista.base, 'Jost', TEXTO.pt, LISTA_DO_EVENTO.passo);
/** Horário e frase de destaque em O evento: começam na linha da lista e terminam onde termina o título (antes da foto). */
const EXTRAS_DO_EVENTO = { largura: EVENTO.titulo.largura - EVENTO.lista.recuo, espaco: LISTA_DO_EVENTO.tituloAteItem };

export const LEIAUTE_EVENTO: LeiauteDoModelo = {
  id: 'evento',
  vagas: 1,
  fotos: 1,
  legendas: false,
  capacidade: EVENTO.limite - TOPO_DA_LISTA_DO_EVENTO + LISTA_DO_EVENTO.entreItens,
  ocupa: {
    cabecalho: (momento) => {
      const descricao = linhasDoTexto(momento.descricao, 'Jost 360', MENOR.pt, LISTA_DO_EVENTO.largura, { espaco: MENOR.espaco });
      return (
        cabecaAMais(momento, EVENTO.titulo, EXTRAS_DO_EVENTO) +
        (descricao > 0 ? EVENTO.antesDaDescricao + descricao * MENOR.passo : 0)
      );
    },
    ...custosDaLista(LISTA_DO_EVENTO),
  },
};

// --------------------------------------------------------------------------------------- Página inteira

const PAGINA = {
  /** Coluna da direita: título à mão (2 linhas de até 93,4 mm, passo 25,84) e a lista a partir de 193,37 mm. */
  x: 105.15,
  titulo: { base: 147.48, passo: 25.84, largura: 93.4, recuo: 0.74 },
  lista: { base: 193.37 },
  /** Fim da lista: 6 mm acima da caixa do rodapé (8 itens de 1 linha, como no modelo). */
  limite: 274,
  /** Coluna da esquerda: título serifado (T4) em até 72 mm e a descrição (T7, passo 6,12) até a foto de baixo. */
  esquerda: { x: 10.54, largura: 72.5 },
  serifado: { base: 155.79, pt: 23.8, passo: 9.65, largura: 72, recuo: 0.3 },
  descricao: { base: 180, passo: 6.12, fim: 232.3 },
};
const TOPO_DO_TITULO_DA_PAGINA = topoPelaBase(PAGINA.titulo.base, 'Ms Madi', TITULO_A_MAO, PAGINA.titulo.passo);
const TOPO_DA_LISTA_DA_PAGINA = topoPelaBase(PAGINA.lista.base, 'Jost', TEXTO.pt, LISTA_DA_PAGINA.passo);
const TOPO_DO_SERIFADO = topoPelaBase(PAGINA.serifado.base, 'Playfair Display', PAGINA.serifado.pt, PAGINA.serifado.passo);
const TOPO_DA_DESCRICAO_DA_PAGINA = topoPelaBase(PAGINA.descricao.base, 'Jost', TEXTO.pt, PAGINA.descricao.passo);
/** Menor tamanho do título serifado. */
const SERIFADO_MINIMO = 12;

/** Título serifado (em maiúsculas): 23,8 pt; uma palavra que não cabe nos 72 mm (ex.: "ACOMPANHAMENTOS") diminui o título. */
export const tamanhoDoSerifado = (titulo: string): number =>
  tamanhoQueCabe(titulo.toUpperCase(), 'Playfair Display 480', PAGINA.serifado.pt, SERIFADO_MINIMO, PAGINA.serifado.largura);

/** Colagem do alto (cantos retos, 1,5 mm entre as fotos e 1,2 mm de moldura embaixo) e a foto de baixo, à esquerda. */
const MOLDURA_DA_COLAGEM = 125.6;
const FOTOS_DA_PAGINA_INTEIRA = [
  { x: 0, y: 0, largura: 128.32, altura: 81.53 },
  { x: 0, y: 83.03, largura: 57.18, altura: 41.37 },
  { x: 58.68, y: 83.03, largura: 69.64, altura: 41.37 },
  { x: 129.82, y: 0, largura: 80.18, altura: 124.4 },
  { x: 0, y: 234.36, largura: 84.95, altura: 62.64 },
];

/**
 * A área de cima da colagem (as 4 fotos) com menos fotos (brief de 02/10/2026: os espaços de foto se adaptam ao que há):
 * com 1 foto, ela ocupa a área inteira; com 2, as duas colunas da colagem; com 3 ou mais, os 4 espaços (os que faltam
 * ficam vazios, com a câmera). A foto de baixo, à esquerda, é sempre o 5º espaço.
 */
const AREA_DA_COLAGEM = { x: 0, y: 0, largura: 210, altura: 124.4 };
const COLAGEM_COM_DUAS = [
  { x: 0, y: 0, largura: 128.32, altura: 124.4 },
  { x: 129.82, y: 0, largura: 80.18, altura: 124.4 },
];
const FOTO_DE_BAIXO = 4;

/** Os espaços da área de cima da colagem para as fotos que há (o número do espaço de cada um, entre 0 e 3). */
export function espacosDaColagem(disponiveis: readonly number[]): { n: number; x: number; y: number; largura: number; altura: number }[] {
  if (disponiveis.length <= 1) return [{ n: disponiveis[0] ?? 0, ...AREA_DA_COLAGEM }];
  if (disponiveis.length === 2) return disponiveis.map((n, i) => ({ n, ...COLAGEM_COM_DUAS[i] }));
  return [0, 1, 2, 3].map((n) => ({ n, ...FOTOS_DA_PAGINA_INTEIRA[n] }));
}

export const LEIAUTE_PAGINA_INTEIRA: LeiauteDoModelo = {
  id: 'pagina',
  vagas: 1,
  fotos: 5,
  legendas: false,
  capacidade: PAGINA.limite - TOPO_DA_LISTA_DA_PAGINA + LISTA_DA_PAGINA.entreItens,
  propria: true,
  ocupa: {
    // A descrição fica na coluna da esquerda e não ocupa lugar na lista.
    cabecalho: (momento) => cabecaAMais(momento, PAGINA.titulo, { largura: LISTA_DA_PAGINA.largura, espaco: LISTA_DA_PAGINA.tituloAteItem }),
    ...custosDaLista(LISTA_DA_PAGINA),
  },
};

/** Descrição da coluna da esquerda: 13,8 pt como no modelo; um texto comprido diminui até caber antes da foto de baixo. */
function tamanhoDaDescricao(texto: string, altura: number): { pt: number; passo: number } {
  const opcoes = [13.8, 12, 10.5].map((pt) => ({ pt, passo: (pt * PAGINA.descricao.passo) / TEXTO.pt }));
  const cabe = ({ pt, passo }: { pt: number; passo: number }) => linhasDoTexto(texto, 'Jost 360', pt, PAGINA.esquerda.largura, { espaco: TEXTO.espaco }) * passo <= altura;
  return opcoes.find(cabe) ?? opcoes[opcoes.length - 1];
}

// --------------------------------------------------------------------------------------------- Painéis

const PAINEL_DO_CARDAPIO = {
  /** Linha de base do 1º título de parte, a partir do alto do painel (o 1º item fica em +42,2). */
  basePrimeiroTitulo: 33.6,
  /** Espaço mínimo acima e abaixo da descrição, que fica no meio do espaço livre embaixo da lista (como a da "Saida"). */
  espacoDaDescricao: 6,
};
const TOPO_DO_TEXTO_DO_PAINEL = topoPelaBase(PAINEL_DO_CARDAPIO.basePrimeiroTitulo, 'Jost', TEXTO.pt, LISTA_DO_PAINEL.passo);
/** Espaço livre entre a caixa do título do painel e a lista (4,34 mm): fica também depois do horário e da frase de destaque. */
const AR_DEPOIS_DO_TITULO_DO_PAINEL = TOPO_DO_TEXTO_DO_PAINEL - FIM_DO_TITULO_DO_PAINEL;

export const LEIAUTE_PAINEIS: LeiauteDoModelo = {
  id: 'paineis',
  vagas: 2,
  fotos: 1,
  legendas: false,
  capacidade: TEXTO_DO_PAINEL.fim - TOPO_DO_TEXTO_DO_PAINEL + LISTA_DO_PAINEL.entreItens,
  ocupa: {
    // O título fica no alto do painel e não ocupa lugar na lista; o horário e a frase de destaque descem a lista; a
    // descrição vem depois dela.
    cabecalho: (momento) => {
      const descricao = linhasDoTexto(momento.descricao, 'Jost 360', MENOR.pt, TEXTO_DO_PAINEL.largura, { espaco: MENOR.espaco });
      return (
        alturaDoHorarioEDaChamada(momento, TEXTO_DO_PAINEL.largura, LISTA_DO_PAINEL.tituloAteItem) +
        (descricao > 0 ? 2 * PAINEL_DO_CARDAPIO.espacoDaDescricao + descricao * MENOR.passo : 0)
      );
    },
    ...custosDaLista(LISTA_DO_PAINEL),
  },
};

// ------------------------------------------------------------------------------------------ Componentes

type Variante = 'evento' | 'pagina' | 'painel';

function Item(props: { item: ItemDaProposta; marcador: boolean }) {
  const { item } = props;
  return (
    <li className="m02-item" {...campo(`item.${item.id}`)}>
      {props.marcador && <span className="m02-marcador" aria-hidden />}
      <span>{item.nome}</span>
      {item.selos.length > 0 && (
        <span className="m02-selos">
          {item.selos.map((selo) => (
            <IconeDoSelo key={selo} selo={selo} tamanho="0.8em" cor="var(--cor-destaque)" />
          ))}
        </span>
      )}
      {item.descricao !== '' && <span className="m02-item-descricao">{item.descricao}</span>}
    </li>
  );
}

/**
 * Horário (T10) e frase de destaque (T9) de um momento, logo depois do título, cada um com `espaco` mm antes. O
 * horário fica centrado no painel (como a descrição da "Saida") e à esquerda nos outros leiautes; a frase de
 * destaque, à esquerda (como os valores do investimento). Vazios, não aparecem.
 */
function HorarioEChamada(props: { momento: MomentoNaProposta; espaco: number; centrado?: boolean; style?: CSSProperties }) {
  const { momento } = props;
  const estilo = { marginTop: mm(props.espaco), ...props.style };
  return (
    <>
      {momento.horario !== '' && (
        <p className={props.centrado ? 'm02-horario m02-centrado' : 'm02-horario'} style={estilo} {...campo(`momento.${momento.id}.horario`)}>
          {momento.horario}
        </p>
      )}
      {momento.chamada !== '' && (
        <p className="m02-chamada" style={estilo} {...campo(`momento.${momento.id}.chamada`)}>
          {momento.chamada}
        </p>
      )}
    </>
  );
}

/**
 * Partes, itens e observação de um momento. `comTitulos` vem do momento inteiro (a vaga pode ter só uma das
 * partes). A descrição entra no fim da lista em O evento e no painel (no meio do espaço livre); na página
 * inteira, ela fica na coluna da esquerda. No painel, o horário e a frase de destaque abrem a lista: começam logo
 * depois da caixa do título (a margem negativa sobe até ela) e deixam antes da lista o mesmo espaço livre.
 */
function Lista(props: { momento: MomentoNaProposta; variante: Variante; comTitulos: boolean; style: CSSProperties }) {
  const { momento, variante } = props;
  const descricao =
    momento.descricao === '' || variante === 'pagina' ? null : (
      <p className={`m02-descricao-no-${variante}`} {...campo(`momento.${momento.id}.descricao`)}>
        {momento.descricao}
      </p>
    );
  return (
    <div className={`m02-lista m02-lista-${variante}${props.comTitulos ? ' m02-com-titulos' : ''}`} style={props.style}>
      {variante === 'painel' && (momento.horario !== '' || momento.chamada !== '') && (
        <div style={{ marginTop: mm(-AR_DEPOIS_DO_TITULO_DO_PAINEL), marginBottom: mm(AR_DEPOIS_DO_TITULO_DO_PAINEL) }}>
          <HorarioEChamada momento={momento} espaco={LISTA_DO_PAINEL.tituloAteItem} centrado />
        </div>
      )}
      {momento.partes.map((parte) => (
        <section key={parte.id} className="m02-parte">
          {props.comTitulos && <h3 className="m02-titulo-da-parte">{parte.titulo}</h3>}
          <ul className="m02-itens">
            {parte.itens.map((item) => (
              <Item key={item.id} item={item} marcador={variante === 'painel'} />
            ))}
          </ul>
        </section>
      ))}
      {momento.observacao !== '' && (
        <p className="m02-observacao" {...campo(`momento.${momento.id}.observacao`)}>
          {momento.observacao}
        </p>
      )}
      {descricao && variante === 'painel' ? (
        <>
          <div className="m02-espaco" aria-hidden />
          {descricao}
          <div className="m02-espaco" aria-hidden />
        </>
      ) : (
        descricao
      )}
    </div>
  );
}

interface PropsDaVaga {
  vaga: VagaDeCardapio;
  dados: DadosProposta;
  apoio: ApoioDoModelo;
  /** Fotos do próprio modelo, pelo campo do editor (aparecem sem a foto enviada). */
  padroes: Record<string, string>;
  /** Lugar da 1ª foto desta vaga entre as fotos do título: a continuação mostra as seguintes (0 quando não vem). */
  desde?: number;
}

const momentoInteiro = (props: PropsDaVaga): MomentoNaProposta =>
  props.dados.momentos.find((m) => m.id === props.vaga.momento.id) ?? props.vaga.momento;

/** 1º momento na página O evento: foto redonda à direita; título à mão e lista à esquerda. */
export function MomentoDoEvento(props: PropsDaVaga) {
  const { momento, continuacao } = props.vaga;
  return (
    <>
      {!continuacao && (
        <Foto
          arquivo={momento.fotos[0]?.arquivo}
          padrao={props.padroes[`momento.${momento.id}.foto.0`]}
          urlDaFoto={props.apoio.urlDaFoto}
          x={106.04}
          y={131.73}
          largura={95.64}
          altura={95.64}
          forma={{ tipo: 'circulo' }}
          campo={`momento.${momento.id}.foto.0`}
          rotulo={`Foto de ${momento.titulo}`}
        />
      )}
      <div style={caixa(EVENTO.x, TOPO_DO_TITULO_DO_EVENTO, EVENTO.lista.recuo + LISTA_DO_EVENTO.largura)}>
        {/* Título, horário e frase de destaque: com um título de uma linha, os dois usam a 2ª linha reservada. */}
        <div style={duasLinhas(EVENTO.titulo)}>
          <h2 className="m02-titulo-a-mao" style={estiloDoTituloAMao(EVENTO.titulo, momento.titulo)} {...campo(`momento.${momento.id}.titulo`)}>
            {momento.titulo}
          </h2>
          <HorarioEChamada
            momento={momento}
            espaco={EXTRAS_DO_EVENTO.espaco}
            style={{ marginLeft: mm(EVENTO.lista.recuo), width: mm(EXTRAS_DO_EVENTO.largura) }}
          />
        </div>
        <Lista
          momento={momento}
          variante="evento"
          comTitulos={comTitulosDasPartes(momentoInteiro(props))}
          style={{
            width: mm(LISTA_DO_EVENTO.largura),
            marginLeft: mm(EVENTO.lista.recuo),
            marginTop: mm(TOPO_DA_LISTA_DO_EVENTO - TOPO_DO_TITULO_DO_EVENTO - 2 * EVENTO.titulo.passo),
          }}
        />
      </div>
    </>
  );
}

/**
 * Cardápio em página inteira (Corpo do modelo): colagem de 4 fotos no alto; à esquerda, o título serifado em
 * maiúsculas e a descrição; à direita, o título à mão e a lista; 1 foto embaixo, à esquerda. A área de cima se
 * adapta a quantas fotos há (`espacosDaColagem`); na continuação de um momento, os espaços são os seguintes dele.
 */
export function PaginaInteira(props: PropsDaVaga) {
  const { momento } = props.vaga;
  const desde = props.desde ?? 0;
  const fotos = momentoInteiro(props).fotos;
  const campoDaFoto = (n: number) => `momento.${momento.id}.foto.${desde + n}`;
  const temFoto = (n: number) => Boolean(fotos[desde + n]?.arquivo) || props.padroes[campoDaFoto(n)] !== undefined;
  const espacos = [...espacosDaColagem([0, 1, 2, 3].filter(temFoto)), { n: FOTO_DE_BAIXO, ...FOTOS_DA_PAGINA_INTEIRA[FOTO_DE_BAIXO] }];
  const serifado = tamanhoDoSerifado(momento.titulo);
  const serifadoAMais = Math.max(0, linhasDoTexto(momento.titulo.toUpperCase(), 'Playfair Display 480', serifado, PAGINA.serifado.largura) - 2);
  const descricao = tamanhoDaDescricao(momento.descricao, PAGINA.descricao.fim - TOPO_DA_DESCRICAO_DA_PAGINA - serifadoAMais * PAGINA.serifado.passo);
  return (
    <>
      <div style={{ ...caixa(0, 0, 210, MOLDURA_DA_COLAGEM), background: 'var(--cor-moldura)' }} />
      {espacos.map(({ n, ...espaco }) => (
        <Foto
          key={n}
          arquivo={fotos[desde + n]?.arquivo}
          padrao={props.padroes[campoDaFoto(n)]}
          urlDaFoto={props.apoio.urlDaFoto}
          {...espaco}
          forma={{ tipo: 'retangulo' }}
          campo={campoDaFoto(n)}
          rotulo={`Foto ${desde + n + 1} de ${momento.titulo}`}
        />
      ))}
      <div style={caixa(PAGINA.esquerda.x, TOPO_DO_SERIFADO, PAGINA.esquerda.largura)}>
        <h2
          className="m02-titulo-serifado"
          style={{ ...estiloQueCabe(PAGINA.serifado, 'Playfair Display', PAGINA.serifado.pt, serifado), ...duasLinhas(PAGINA.serifado) }}
          {...campo(`momento.${momento.id}.titulo`)}
        >
          {momento.titulo}
        </h2>
        {momento.descricao !== '' && (
          <p
            className="m02-descricao-da-pagina"
            style={{
              marginTop: mm(TOPO_DA_DESCRICAO_DA_PAGINA - TOPO_DO_SERIFADO - 2 * PAGINA.serifado.passo),
              fontSize: `${descricao.pt}pt`,
              lineHeight: mm(descricao.passo),
            }}
            {...campo(`momento.${momento.id}.descricao`)}
          >
            {momento.descricao}
          </p>
        )}
      </div>
      <div style={caixa(PAGINA.x, TOPO_DO_TITULO_DA_PAGINA, PAGINA.titulo.recuo + PAGINA.titulo.largura)}>
        {/* Título, horário e frase de destaque: com um título de uma linha, os dois usam a 2ª linha reservada. */}
        <div style={duasLinhas(PAGINA.titulo)}>
          <h2 className="m02-titulo-a-mao" style={estiloDoTituloAMao(PAGINA.titulo, momento.titulo)} {...campo(`momento.${momento.id}.titulo`)}>
            {momento.titulo}
          </h2>
          <HorarioEChamada momento={momento} espaco={LISTA_DA_PAGINA.tituloAteItem} style={{ width: mm(LISTA_DA_PAGINA.largura) }} />
        </div>
        <Lista
          momento={momento}
          variante="pagina"
          comTitulos={comTitulosDasPartes(momentoInteiro(props))}
          // O título com página própria e poucos itens: a lista desce para o meio do espaço livre
          style={{
            width: mm(LISTA_DA_PAGINA.largura),
            marginTop: mm(TOPO_DA_LISTA_DA_PAGINA - TOPO_DO_TITULO_DA_PAGINA - 2 * PAGINA.titulo.passo + descidaParaEquilibrar(LEIAUTE_PAGINA_INTEIRA, props.vaga, momentoInteiro(props))),
          }}
        />
      </div>
      <Rodape dados={props.dados} />
    </>
  );
}

/** Altura do painel alto: da linha de cima ao fim da linha de baixo (a página com um título só). */
export const ALTURA_DO_PAINEL_ALTO = Math.round((LINHAS_DOS_PAINEIS[1] + PAINEL.altura - LINHAS_DOS_PAINEIS[0]) * 100) / 100;

/**
 * Um momento numa linha de painel: foto à esquerda (na continuação, o espaço seguinte do momento), painel com o
 * título e a lista. `altura`: a do painel e da foto (a alta quando a página tem um título só).
 */
function MomentoNoPainel(props: PropsDaVaga & { y: number; altura?: number }) {
  const { momento } = props.vaga;
  const desde = props.desde ?? 0;
  const altura = props.altura ?? PAINEL.altura;
  const campoDaFoto = `momento.${momento.id}.foto.${desde}`;
  return (
    <>
      <FotoDoPainel
        y={props.y}
        altura={altura}
        arquivo={momentoInteiro(props).fotos[desde]?.arquivo}
        padrao={props.padroes[campoDaFoto]}
        apoio={props.apoio}
        campo={campoDaFoto}
        rotulo={desde === 0 ? `Foto de ${momento.titulo}` : `Foto ${desde + 1} de ${momento.titulo}`}
      />
      <Painel y={props.y} altura={altura} titulo={momento.titulo} campo={`momento.${momento.id}.titulo`} />
      <Lista
        momento={momento}
        variante="painel"
        comTitulos={comTitulosDasPartes(momentoInteiro(props))}
        style={caixa(TEXTO_DO_PAINEL.x, props.y + TOPO_DO_TEXTO_DO_PAINEL, TEXTO_DO_PAINEL.largura, TEXTO_DO_PAINEL.fim - TOPO_DO_TEXTO_DO_PAINEL + (altura - PAINEL.altura))}
      />
    </>
  );
}

/**
 * Cardápio em painéis (Corpo 2 e 3 do modelo): dois momentos por página; a última pode ter um só. Com um título só na
 * página, o painel e a foto ficam altos, ocupando as duas linhas (brief de 02/10/2026: o leiaute se adapta ao
 * conteúdo, sem preencher com o que não é da página). `desde`: o lugar da foto de cada vaga entre as fotos do título.
 */
export function PaginaDePaineis(props: { vagas: VagaDeCardapio[]; desde?: readonly number[]; dados: DadosProposta; apoio: ApoioDoModelo; padroes: Record<string, string> }) {
  const altura = props.vagas.length === 1 ? ALTURA_DO_PAINEL_ALTO : undefined;
  return (
    <>
      <FundoDosPaineis />
      {props.vagas.map((vaga, i) => (
        <MomentoNoPainel key={`${vaga.momento.id}-${i}`} vaga={vaga} desde={props.desde?.[i]} y={LINHAS_DOS_PAINEIS[i]} altura={altura} dados={props.dados} apoio={props.apoio} padroes={props.padroes} />
      ))}
      <Rodape dados={props.dados} />
    </>
  );
}

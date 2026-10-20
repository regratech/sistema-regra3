// Trazido do gerador de cardápios em 16/10/2026 (src/core/proposta/paginacao.ts), sem mudanças.
import type { ItemDaProposta, MomentoNaProposta, ParteDaProposta } from './dados';

/**
 * Leiaute de página de cardápio de um modelo (seção 9.4 do design): quantos momentos a página recebe
 * (colunas ou painéis) e quanto cabe em cada vaga. O modelo diz quanto cada peça ocupa, na mesma unidade.
 */
export interface LeiauteDeCardapio {
  id: string;
  vagas: number;
  /** Quanto cabe em cada vaga, na unidade que o modelo escolher (linhas ou mm). */
  capacidade: number;
  /** true = o leiaute de um título só, em página inteira: é o que recebe o título com "página própria". */
  propria?: boolean;
  ocupa: {
    /** Título, horário, frase de destaque, descrição e fotos (na continuação, só o título). */
    cabecalho: (momento: MomentoNaProposta, continuacao: boolean) => number;
    /**
     * Título da parte (0 quando o leiaute não mostra). `primeira` = é a primeira parte da vaga, sem o espaço
     * que a separaria da parte anterior.
     */
    parte: (parte: ParteDaProposta, momento: MomentoNaProposta, primeira: boolean) => number;
    /** Um item (o leiaute pode mudar o tamanho da lista conforme o momento, ex.: com ou sem títulos de parte). */
    item: (item: ItemDaProposta, momento: MomentoNaProposta) => number;
    observacao: (momento: MomentoNaProposta) => number;
  };
}

export interface VagaDeCardapio {
  /** O momento com só as partes e os itens desta vaga. */
  momento: MomentoNaProposta;
  /** true = o momento começou numa vaga anterior (a vaga repete só o título). */
  continuacao: boolean;
}

export interface PaginaDeCardapio {
  leiaute: string;
  vagas: VagaDeCardapio[];
}

/**
 * O que de um título está numa página: as partes e os itens dela (ids) e os espaços de foto dele que a página mostra
 * (`fotos`: do espaço `desde`, `quantas`). O passo 6 mostra só isso com a prévia nela.
 */
export interface TituloNaPagina {
  momentoId: string;
  partes: { id: string; itensIds: string[] }[];
  fotos?: { desde: number; quantas: number };
}

/**
 * Os títulos de uma página de cardápio, com as partes e os itens que estão nela (pedido de 02/10/2026). `fotos`: os
 * espaços de foto de cada vaga na página (quantos o leiaute mostra e a partir de qual espaço do título).
 */
export const titulosNaPagina = (vagas: readonly VagaDeCardapio[], fotos?: readonly { desde: number; quantas: number }[]): TituloNaPagina[] =>
  vagas.map((vaga, i) => ({
    momentoId: vaga.momento.id,
    partes: vaga.momento.partes.map((parte) => ({ id: parte.id, itensIds: parte.itens.map((item) => item.id) })),
    ...(fotos?.[i] ? { fotos: fotos[i] } : {}),
  }));

/**
 * Distribui os momentos pelas páginas de cardápio: cada momento ocupa uma vaga; as páginas seguem a sequência
 * de leiautes do modelo e a última se repete. O momento que não cabe continua na vaga seguinte, com o título e
 * a parte repetidos; descrição, frase de destaque, horário e fotos ficam na primeira vaga, e a observação, na
 * última. Cada vaga recebe pelo menos uma peça, mesmo que ela não caiba.
 *
 * O momento com "página própria" (design de 28/09/2026) fica sozinho na página (e nas de continuação), no leiaute de
 * um título só do modelo (`propria`); num modelo sem esse leiaute, fica sozinho no leiaute da vez. Quando a 1ª página
 * do modelo é de outro leiaute (a página O evento do Modelo 03, que recebe o 1º momento), ela sai vazia.
 */
export function paginarCardapio(momentos: readonly MomentoNaProposta[], sequencia: readonly LeiauteDeCardapio[]): PaginaDeCardapio[] {
  if (sequencia.length === 0) throw new Error('O modelo não tem leiaute de cardápio');
  const paginas: PaginaDeCardapio[] = [];
  /** O leiaute de cada página e se ela ainda recebe momentos (a página de um momento com página própria não recebe). */
  const abertas: { leiaute: LeiauteDeCardapio; fechada: boolean }[] = [];
  const leiauteDa = (pagina: number) => sequencia[Math.min(pagina, sequencia.length - 1)];
  const doTituloSo = sequencia.find((leiaute) => leiaute.propria);
  const abrir = (leiaute: LeiauteDeCardapio, fechada: boolean): LeiauteDeCardapio => {
    paginas.push({ leiaute: leiaute.id, vagas: [] });
    abertas.push({ leiaute, fechada });
    return leiaute;
  };

  /** Próxima vaga livre (abre página nova quando a atual está cheia). */
  const proximaVaga = (propria: boolean): LeiauteDeCardapio => {
    if (propria) {
      // A 1ª página do modelo, quando é de outro leiaute, continua existindo (vazia)
      if (paginas.length === 0 && doTituloSo && sequencia[0] !== doTituloSo) abrir(sequencia[0], true);
      return abrir(doTituloSo ?? leiauteDa(paginas.length), true);
    }
    const atual = abertas[abertas.length - 1];
    if (atual && !atual.fechada && paginas[paginas.length - 1].vagas.length < atual.leiaute.vagas) return atual.leiaute;
    return abrir(leiauteDa(paginas.length), false);
  };

  for (const momento of momentos) {
    let parte = 0;
    let item = 0;
    let observacaoPosta = false;
    let continuacao = false;
    while (!observacaoPosta) {
      const leiaute = proximaVaga(momento.paginaPropria === true);
      const cabecalho: MomentoNaProposta = continuacao
        ? { ...momento, horario: '', chamada: '', descricao: '', observacao: '', fotos: [], partes: [] }
        : { ...momento, observacao: '', partes: [] };
      let usado = leiaute.ocupa.cabecalho(cabecalho, continuacao);
      let posto = false;
      const cabe = (custo: number) => !posto || usado + custo <= leiaute.capacidade;
      const partes: ParteDaProposta[] = [];

      while (parte < momento.partes.length) {
        const atual = momento.partes[parte];
        const custoTitulo = leiaute.ocupa.parte(atual, momento, partes.length === 0);
        const custoItem = item < atual.itens.length ? leiaute.ocupa.item(atual.itens[item], momento) : 0;
        if (!cabe(custoTitulo + custoItem)) break;
        usado += custoTitulo;
        const itens: ItemDaProposta[] = [];
        while (item < atual.itens.length && cabe(leiaute.ocupa.item(atual.itens[item], momento))) {
          usado += leiaute.ocupa.item(atual.itens[item], momento);
          itens.push(atual.itens[item]);
          item++;
          posto = true;
        }
        partes.push({ ...atual, itens });
        if (item < atual.itens.length) break;
        parte++;
        item = 0;
      }

      const terminou = parte >= momento.partes.length;
      const observacao = terminou && cabe(leiaute.ocupa.observacao(momento)) ? momento.observacao : '';
      observacaoPosta = terminou && (observacao === momento.observacao);
      paginas[paginas.length - 1].vagas.push({ momento: { ...cabecalho, partes, observacao }, continuacao });
      continuacao = true;
    }
  }
  return paginas;
}

/**
 * Quanto sobra na vaga depois do que ela mostra (na unidade do leiaute); 0 quando está cheia. `inteiro` é o momento
 * com todas as partes (o leiaute decide por ele se mostra os títulos das partes), como na paginação.
 */
export function sobraDaVaga(leiaute: LeiauteDeCardapio, vaga: VagaDeCardapio, inteiro: MomentoNaProposta = vaga.momento): number {
  const { momento, continuacao } = vaga;
  let usado = leiaute.ocupa.cabecalho({ ...momento, observacao: '', partes: [] }, continuacao);
  momento.partes.forEach((parte, posicao) => {
    usado += leiaute.ocupa.parte(parte, inteiro, posicao === 0);
    for (const item of parte.itens) usado += leiaute.ocupa.item(item, inteiro);
  });
  if (momento.observacao !== '') usado += leiaute.ocupa.observacao(momento);
  return Math.max(0, leiaute.capacidade - usado);
}

/**
 * Quanto a lista de um título com "página própria" desce para ficar no meio do espaço livre (design de 28/09/2026):
 * com poucos itens, a página não fica vazia embaixo. Sem a página própria, a lista fica onde o modelo a põe.
 */
export const descidaParaEquilibrar = (leiaute: LeiauteDeCardapio, vaga: VagaDeCardapio, inteiro?: MomentoNaProposta): number =>
  vaga.momento.paginaPropria === true ? sobraDaVaga(leiaute, vaga, inteiro) / 2 : 0;

import { ligacaoTrazIdeia, ligacoesDoBloco, type IndiceCatalogo } from '../catalogo';
import { itemComoIdeia } from '../itens-proprios';
import type { Bloco, GrupoTipo, Ideia, ItemCardapio, SecaoCardapio, TipoCardapio } from '../modelo';
import { somar } from '../numeros';
import type { Aviso } from './avisos';
import { calcularFichaDigitada, calcularItem, type ResultadoItem } from './item';

/** Regra "escolha N" aplicada à parte (nome vazio) ou a um bloco/subgrupo. */
export interface Escolha {
  nome: string;
  esperado: number;
  escolhidos: number;
}

export interface ResultadoSecao {
  id: string;
  titulo: string;
  adicional: boolean;
  origem: SecaoCardapio['origem'];
  itens: ResultadoItem[];
  /** Soma dos totais (g/mL), como a linha "Estimativa de quantidade" da planilha. */
  totalMedida: number;
  medidaPorPessoa: number;
  custo: number;
  custoPorPessoa: number;
  /** Gramas dos itens de blocos que entram no peso total. */
  gramas: number;
  escolhas: Escolha[];
  /** Avisos da parte (os avisos de cada item ficam no item). */
  avisos: Aviso[];
}

const QUASE_ZERO = 1e-9;

function escolhasDoBloco(bloco: Bloco, itens: ResultadoItem[], nomeDoBloco: string, subgrupoId?: string): Escolha[] {
  const escolhas: Escolha[] = [];
  if (!subgrupoId && bloco.escolher !== null) {
    escolhas.push({ nome: nomeDoBloco, esperado: bloco.escolher, escolhidos: itens.filter((i) => i.blocoId === bloco.id).length });
  }
  for (const subgrupo of bloco.subgrupos) {
    if (subgrupo.escolher === null || (subgrupoId && subgrupo.id !== subgrupoId)) continue;
    escolhas.push({ nome: subgrupo.nome, esperado: subgrupo.escolher, escolhidos: itens.filter((i) => i.subgrupoId === subgrupo.id).length });
  }
  return escolhas;
}

/**
 * Regras de quantidade (seção 6.2): num grupo com número vindo do Tipo vale só esse número;
 * o "escolher N" de blocos e subgrupos vale para grupos sem número, complementos e partes do zero.
 */
function calcularEscolhas(
  indice: IndiceCatalogo,
  grupo: GrupoTipo | undefined,
  blocoOrigem: Bloco | undefined,
  itens: ResultadoItem[],
  daEquipe: number | undefined,
): Escolha[] {
  // A quantidade definida pela equipe na Estrutura vale no lugar das regras do formato e da base
  if (daEquipe !== undefined) return [{ nome: '', esperado: daEquipe, escolhidos: itens.length }];
  if (grupo && grupo.quantidade !== null) return [{ nome: '', esperado: grupo.quantidade, escolhidos: itens.length }];
  if (blocoOrigem) return escolhasDoBloco(blocoOrigem, itens, '');
  const escolhas: Escolha[] = [];
  for (const fonte of grupo?.fontes ?? []) {
    if (fonte.tipo !== 'bloco') continue;
    const bloco = indice.blocos.get(fonte.blocoId);
    if (bloco) escolhas.push(...escolhasDoBloco(bloco, itens, bloco.nome, fonte.subgrupoId));
  }
  return escolhas;
}

function avisosDeAlvo(indice: IndiceCatalogo, itens: ResultadoItem[], convidados: number): Aviso[] {
  if (convidados <= 0) return [];
  const avisos: Aviso[] = [];
  const conferir = (nome: string, alvo: number | null, doAlvo: ResultadoItem[]) => {
    if (alvo === null || doAlvo.length === 0) return;
    const atual = somar(doAlvo.filter((i) => i.medida !== 'ML').map((i) => i.total)) / convidados;
    if (Math.abs(atual - alvo) > QUASE_ZERO) avisos.push({ tipo: 'alvoGramas', nome, alvo, atual });
  };
  const blocosIds = [...new Set(itens.map((i) => i.blocoId))];
  for (const blocoId of blocosIds) {
    const bloco = indice.blocos.get(blocoId);
    if (!bloco) continue;
    conferir(bloco.nome, bloco.alvoGramasPorPessoa, itens.filter((i) => i.blocoId === blocoId));
    for (const subgrupo of bloco.subgrupos) {
      conferir(subgrupo.nome, subgrupo.alvoGramasPorPessoa, itens.filter((i) => i.subgrupoId === subgrupo.id));
    }
  }
  return avisos;
}

/**
 * Bloco em que um item do Guia conta (seção 5.7), com ou sem produto de referência: o bloco da parte ou,
 * numa parte de grupo, a fonte cuja ligação do Guia traz a ideia. '' quando nenhuma traz (ex.: ideia vinda
 * da ligação do próprio grupo, que conta só na quantidade do grupo).
 */
function blocoDaIdeia(indice: IndiceCatalogo, ideia: Ideia, grupo: GrupoTipo | undefined, blocoOrigem: Bloco | undefined): string {
  if (blocoOrigem) return blocoOrigem.id;
  for (const fonte of grupo?.fontes ?? []) {
    if (fonte.tipo !== 'bloco') continue;
    if (ligacoesDoBloco(indice, fonte.blocoId, fonte.subgrupoId).some((ligacao) => ligacaoTrazIdeia(ligacao, ideia))) {
      return fonte.blocoId;
    }
  }
  return '';
}

/**
 * Subgrupo em que um item do Guia conta: o da ligação do Guia que traz a ideia (ex.: suco natural → Sucos;
 * itens fritos → Quentes fritos) ou, quando nenhuma ligação indica, o escolhido pela equipe no item.
 */
function subgrupoDaIdeia(indice: IndiceCatalogo, ideia: Ideia, item: ItemCardapio, bloco: Bloco | undefined): string | null {
  if (!bloco) return null;
  const daLigacao = bloco.subgrupos.find((subgrupo) =>
    ligacoesDoBloco(indice, bloco.id, subgrupo.id).some((ligacao) => ligacaoTrazIdeia(ligacao, ideia)),
  );
  if (daLigacao) return daLigacao.id;
  return bloco.subgrupos.find((subgrupo) => subgrupo.id === item.subgrupoId)?.id ?? null;
}

/** Onde um item do Guia conta; o produto de referência só dá custo, peso da porção, embalagem e preço. */
function lugarDaIdeia(
  indice: IndiceCatalogo,
  ideia: Ideia,
  item: ItemCardapio,
  grupo: GrupoTipo | undefined,
  blocoOrigem: Bloco | undefined,
): Pick<ResultadoItem, 'blocoId' | 'subgrupoId'> {
  const blocoId = blocoDaIdeia(indice, ideia, grupo, blocoOrigem);
  return { blocoId, subgrupoId: subgrupoDaIdeia(indice, ideia, item, indice.blocos.get(blocoId)) };
}

/** O item da equipe conta na categoria dele e no subgrupo escolhido pela equipe, se for dessa categoria. */
function lugarDoItemProprio(indice: IndiceCatalogo, blocoId: string, item: ItemCardapio): Pick<ResultadoItem, 'blocoId' | 'subgrupoId'> {
  const subgrupo = indice.blocos.get(blocoId)?.subgrupos.find((s) => s.id === item.subgrupoId);
  return { blocoId, subgrupoId: subgrupo?.id ?? null };
}

/**
 * A parte entra no peso quando o bloco dela (ou algum bloco das fontes do grupo) entra; os itens do Guia (e os da
 * equipe, que entram como eles) seguem a parte.
 */
function parteContaNoPeso(indice: IndiceCatalogo, grupo: GrupoTipo | undefined, blocoOrigem: Bloco | undefined): boolean {
  if (blocoOrigem) return blocoOrigem.contaNoPeso;
  const blocosIds = (grupo?.fontes ?? []).flatMap((fonte) =>
    fonte.tipo === 'bloco' ? [fonte.blocoId] : fonte.produtosIds.map((id) => indice.produtos.get(id)?.blocoId ?? ''),
  );
  return blocosIds.some((id) => indice.blocos.get(id)?.contaNoPeso === true);
}

/** Cálculo de uma parte do cardápio, com totais e avisos. */
export function calcularSecao(secao: SecaoCardapio, indice: IndiceCatalogo, tipo: TipoCardapio | null, convidados: number): ResultadoSecao {
  const avisos: Aviso[] = [];
  const origem = secao.origem;
  const grupoId = origem.tipo === 'grupo' ? origem.grupoId : null;
  const grupo = grupoId === null ? undefined : tipo?.grupos.find((g) => g.id === grupoId);
  const blocoOrigem = origem.tipo === 'bloco' ? indice.blocos.get(origem.blocoId) : undefined;

  const itens: ResultadoItem[] = [];
  for (const item of secao.itens) {
    const doGuia = item.ideiaId === undefined ? undefined : indice.ideias.get(item.ideiaId);
    if (item.ideiaId !== undefined && !doGuia) avisos.push({ tipo: 'ideiaInexistente', itemId: item.id, ideiaId: item.ideiaId });
    // O item da equipe entra como uma ideia do Guia (ficha ou produto de referência), na categoria dele.
    const ideia = item.itemProprio ? itemComoIdeia(item.itemProprio, indice) : doGuia;
    let lugar: Pick<ResultadoItem, 'blocoId' | 'subgrupoId'> | undefined;
    if (item.itemProprio) lugar = lugarDoItemProprio(indice, item.itemProprio.blocoId, item);
    else if (ideia) lugar = lugarDaIdeia(indice, ideia, item, grupo, blocoOrigem);
    if (item.produtoId === null) {
      if (ideia && lugar) itens.push({ ...calcularFichaDigitada(item, ideia, lugar.blocoId, convidados), ...lugar });
      continue;
    }
    const produto = indice.produtos.get(item.produtoId);
    if (!produto) {
      avisos.push({ tipo: 'produtoInexistente', itemId: item.id, produtoId: item.produtoId });
      continue;
    }
    const resultado = calcularItem(item, produto, convidados, ideia);
    itens.push(lugar ? { ...resultado, ...lugar } : resultado);
  }
  if (origem.tipo === 'grupo' ? !grupo : !blocoOrigem) avisos.push({ tipo: 'origemInexistente', secaoId: secao.id });

  const escolhas = calcularEscolhas(indice, grupo, blocoOrigem, itens, secao.escolher);
  for (const escolha of escolhas) {
    if (escolha.escolhidos !== escolha.esperado) avisos.push({ tipo: 'escolha', ...escolha });
  }
  avisos.push(...avisosDeAlvo(indice, itens, convidados));
  if (grupo && grupo.faltantes.length > 0) avisos.push({ tipo: 'faltantes', itens: [...grupo.faltantes] });

  const totalMedida = somar(itens.map((i) => i.total));
  const custo = somar(itens.map((i) => i.custo));
  const guiaPesa = parteContaNoPeso(indice, grupo, blocoOrigem);
  const contaNoPeso = (i: ResultadoItem) => (i.ideiaId !== null ? guiaPesa : indice.blocos.get(i.blocoId)?.contaNoPeso === true);
  const gramas = somar(itens.filter(contaNoPeso).map((i) => i.gramas));
  return {
    id: secao.id,
    titulo: secao.titulo,
    adicional: secao.adicional,
    origem,
    itens,
    totalMedida,
    medidaPorPessoa: convidados > 0 ? totalMedida / convidados : 0,
    custo,
    custoPorPessoa: convidados > 0 ? custo / convidados : 0,
    gramas,
    escolhas,
    avisos,
  };
}

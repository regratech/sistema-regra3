import type { IndiceCatalogo } from '../catalogo';
import { titulosFixos } from '../formatos';
import type { Cardapio, Momento } from '../modelo';

/** Momento como a proposta mostra: gravado pela equipe ou automático (ainda não mexido). */
export interface MomentoDaProposta extends Momento {
  automatico: boolean;
}

/**
 * Momentos do cardápio na proposta (seção 5.2 do design). As partes do Tipo formam um momento com o nome do
 * serviço, e cada parte extra forma o seu. Os momentos que a equipe mexeu ficam gravados no cardápio; uma parte
 * que não está em nenhum deles (por exemplo, acrescentada depois) forma um momento automático. As partes
 * marcadas como adicional ficam de fora: vão para a página "Adicionais".
 *
 * A ordem dos momentos segue a primeira parte de cada um na Estrutura, e as partes de um momento seguem a
 * ordem da Estrutura: a equipe ordena tudo num lugar só.
 */
export function momentosDaProposta(cardapio: Cardapio, indice: IndiceCatalogo): MomentoDaProposta[] {
  const partes = cardapio.secoes.filter((secao) => !secao.adicional);
  const posicao = new Map(partes.map((secao, i) => [secao.id, i]));
  const usadas = new Set<string>();
  const momentos: MomentoDaProposta[] = [];

  for (const gravado of cardapio.proposta.momentos) {
    const secoesIds = gravado.secoesIds.filter((id) => posicao.has(id) && !usadas.has(id));
    if (secoesIds.length === 0) continue;
    for (const id of secoesIds) usadas.add(id);
    momentos.push({ ...gravado, secoesIds, automatico: false });
  }

  // Um momento gravado guarda o id "auto-…" de quando era automático, mesmo depois de a parte sair dele; o
  // automático novo dessa parte ganha outro id, para os dois não se confundirem.
  const idsGravados = new Set(cardapio.proposta.momentos.map((momento) => momento.id));
  const semRepetir = (momento: MomentoDaProposta): MomentoDaProposta => {
    let id = momento.id;
    for (let n = 2; idsGravados.has(id); n++) id = `${momento.id}-${n}`;
    return { ...momento, id };
  };

  const livres = partes.filter((secao) => !usadas.has(secao.id));
  const doTipo = livres.filter((secao) => secao.origem.tipo === 'grupo');
  if (doTipo.length > 0) {
    const servico = cardapio.servicoId === null ? undefined : indice.servicos.get(cardapio.servicoId);
    momentos.push(semRepetir(automatico(doTipo.map((secao) => secao.id), servico?.nome ?? doTipo[0].titulo)));
  }
  for (const secao of livres) {
    if (secao.origem.tipo === 'bloco') momentos.push(semRepetir(automatico([secao.id], secao.titulo)));
  }

  // Os títulos do formato da equipe vêm primeiro, na ordem do formato, como na Estrutura
  const doFormato = titulosFixos(cardapio).map((parte) => parte.id);
  const ordem = (id: string) => posicao.get(id) ?? 0;
  const primeira = (momento: MomentoDaProposta) =>
    doFormato.includes(momento.id) ? doFormato.indexOf(momento.id) - doFormato.length : Math.min(...momento.secoesIds.map(ordem));
  return momentos
    .map((momento) => ({ ...momento, secoesIds: [...momento.secoesIds].sort((a, b) => ordem(a) - ordem(b)) }))
    .sort((a, b) => primeira(a) - primeira(b));
}

function automatico(secoesIds: string[], titulo: string): MomentoDaProposta {
  return {
    id: `auto-${secoesIds[0]}`,
    titulo,
    horario: '',
    chamada: '',
    descricao: '',
    observacao: '',
    secoesIds,
    fotos: [],
    legendas: [],
    paginaPropria: false,
    automatico: true,
  };
}

/** Título principal do cardápio na Estrutura: um momento, mesmo ainda sem partes. */
export interface TituloDaEstrutura extends MomentoDaProposta {
  /** true = veio do formato da equipe (fica na Estrutura mesmo sem partes). */
  doFormato: boolean;
}

/** Momento novo, sem textos nem fotos. */
export const momentoNovo = (id: string, titulo: string, secoesIds: string[] = []): Momento => ({
  id,
  titulo,
  horario: '',
  chamada: '',
  descricao: '',
  observacao: '',
  secoesIds,
  fotos: [],
  legendas: [],
  paginaPropria: false,
});

/**
 * Os títulos principais da Estrutura (design de 28/09/2026): os momentos da proposta e, também, os títulos do formato
 * da equipe que ainda não têm partes. Os do formato vêm primeiro, na ordem do formato; depois, os outros, na ordem da
 * proposta. As partes adicionais ficam de fora (vão para a página "Adicionais").
 */
export function titulosDaEstrutura(cardapio: Cardapio, indice: IndiceCatalogo): TituloDaEstrutura[] {
  const comPartes = momentosDaProposta(cardapio, indice);
  const doFormato = titulosFixos(cardapio);
  const ordem = new Map(doFormato.map((parte, posicao) => [parte.id, posicao]));
  const titulos: TituloDaEstrutura[] = comPartes.map((momento) => ({ ...momento, doFormato: ordem.has(momento.id) }));
  for (const parte of doFormato) {
    if (titulos.some((titulo) => titulo.id === parte.id)) continue;
    const gravado = cardapio.proposta.momentos.find((momento) => momento.id === parte.id);
    titulos.push({ ...(gravado ?? momentoNovo(parte.id, parte.nome)), secoesIds: [], automatico: false, doFormato: true });
  }
  const lugar = (titulo: TituloDaEstrutura, posicao: number) => (titulo.doFormato ? (ordem.get(titulo.id) ?? 0) : doFormato.length + posicao);
  return titulos
    .map((titulo, posicao) => ({ titulo, lugar: lugar(titulo, posicao) }))
    .sort((a, b) => a.lugar - b.lugar)
    .map(({ titulo }) => titulo);
}

/**
 * As partes com que uma parte troca de lugar nas setas da Estrutura, na ordem: as da mesma página (o mesmo título). Em
 * que página a parte fica se decide à parte (`definirPaginaDaParte`). As partes adicionais trocam de lugar entre elas.
 */
export function partesParaMover(cardapio: Cardapio, indice: IndiceCatalogo, secaoId: string): string[] {
  const titulo = titulosDaEstrutura(cardapio, indice).find((um) => um.secoesIds.includes(secaoId));
  if (titulo) return titulo.secoesIds;
  return cardapio.secoes.filter((secao) => secao.adicional).map((secao) => secao.id);
}

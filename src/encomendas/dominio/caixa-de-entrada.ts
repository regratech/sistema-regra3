/**
 * A caixa de entrada do ADM (pedido da dona de 09/11/2026, desenho `2026-11-09-nossos-modelos-e-caixa-de-entrada`): o
 * sino no topo, com duas abas.
 *
 *  - "Festa salva": os avisos da plataforma. Ficam guardados UMA vez, nos dados do Regra 3
 *    (`CHAVE_DOS_AVISOS_DA_PLATAFORMA`), e cada buffet lê os que valem para ele (`para`: sem a lista, todos). O `tipo`
 *    e a `acao` deixam espaço para os avisos automáticos de depois (por exemplo, "modelo atualizado" só para os buffets
 *    que copiaram o item, com a ação de atualizar): a tela de hoje só sabe mostrar o título e o texto.
 *  - "Meu buffet": o que acontece no buffet (encomenda nova, encomenda cancelada pelo cliente, produto que esgotou),
 *    guardado nos dados do próprio buffet (`CHAVE_DA_CAIXA_DO_BUFFET`), na mesma gravação do que aconteceu.
 *
 * O que já foi lido fica na mesma chave do buffet (`lidas`, os ids dos dois tipos): é do BUFFET, não de cada pessoa
 * (os administradores do buffet dividem a mesma caixa). Tudo com limite: os últimos `MAXIMO_NA_CAIXA` itens, os
 * últimos `MAXIMO_DE_AVISOS` avisos e as últimas `MAXIMO_DE_LIDAS` marcas de lido (10/11/2026: a marca de um item que
 * ainda está na caixa nunca sai; saem só as dos que já saíram, `comLidas`).
 */

import type { AnexoDoAviso } from '@/encomendas/dominio/anexos-do-aviso';

/** A caixa de cada buffet (os itens de "Meu buffet" e o que já foi lido). */
export const CHAVE_DA_CAIXA_DO_BUFFET = 'encomendas:caixa-de-entrada';
/** Os avisos da plataforma, nos dados do Regra 3. */
export const CHAVE_DOS_AVISOS_DA_PLATAFORMA = 'encomendas:avisos-da-plataforma';

export const MAXIMO_NA_CAIXA = 200;
export const MAXIMO_DE_AVISOS = 200;
/** Os itens dos dois tipos cabem nas marcas de lido. */
export const MAXIMO_DE_LIDAS = MAXIMO_NA_CAIXA + MAXIMO_DE_AVISOS;

export const MAXIMO_DO_TITULO_DO_AVISO = 120;
export const MAXIMO_DO_TEXTO_DO_AVISO = 2000;

export type TipoDoItemDoBuffet = 'pedido-novo' | 'pedido-cancelado' | 'produto-esgotado';

/** Um acontecimento do buffet ("Meu buffet"). */
export interface ItemDoBuffet {
  id: string;
  tipo: TipoDoItemDoBuffet;
  /** Quando aconteceu (ISO). */
  em: string;
  pedidoId?: string;
  numero?: number;
  produtoId?: string;
  /** O nome do produto quando esgotou. */
  produto?: string;
}

/** Um aviso da plataforma ("Festa salva"). */
export interface AvisoDaPlataforma {
  id: string;
  /** 'aviso': escrito pelo ADM do Regra 3. Outros tipos (automáticos) podem vir depois. */
  tipo: string;
  titulo: string;
  texto: string;
  em: string;
  /** Só para estes buffets; sem a lista, para todos. */
  para?: string[];
  /**
   * Central de avisos (09/11/2026): o envio foi para "Todos os buffets" (os ativos naquela hora, que estão em `para`).
   * Só o Regra 3 vê (a caixa dos buffets tira, como tira `para`).
   */
  paraTodos?: boolean;
  /** Uma ação que o aviso oferece (`AcaoDeAtualizarModelo`: "Atualizar com a versão do Festa salva"). */
  acao?: { tipo: string } & Record<string, unknown>;
  /** Fotos, vídeos, links e arquivos PDF (11/11/2026, `anexos-do-aviso.ts`). */
  anexos?: AnexoDoAviso[];
}

/**
 * A ação do aviso "modelo atualizado" (09/11/2026, desenho item 4): o buffet troca a cópia dele deste produto ou desta
 * receita (o id no Regra 3) pela versão atual do Regra 3.
 */
export interface AcaoDeAtualizarModelo {
  tipo: 'atualizar-modelo';
  item: 'produto' | 'receita';
  id: string;
  nome: string;
}
export const ehAcaoDeAtualizarModelo = (acao: AvisoDaPlataforma['acao']): acao is AcaoDeAtualizarModelo & Record<string, unknown> =>
  acao?.tipo === 'atualizar-modelo' && (acao.item === 'produto' || acao.item === 'receita') && typeof acao.id === 'string';

/** O que fica guardado em cada buffet. */
export interface CaixaDoBuffet {
  itens: ItemDoBuffet[];
  lidas: string[];
  /** Os avisos "modelo atualizado" que o buffet já aplicou ("Atualizado"). */
  atualizados?: string[];
}

/** Um item ou aviso como a tela recebe: com a marca de lido. */
export type ComLida<T> = T & { lida: boolean };

/** O que `GET /api/caixa-de-entrada` devolve. */
export interface CaixaDeEntrada {
  /** `atualizado`: só nos avisos com a ação de atualizar (o buffet já aplicou). */
  festaSalva: (ComLida<AvisoDaPlataforma> & { atualizado?: boolean })[];
  meuBuffet: ComLida<ItemDoBuffet>[];
  naoLidas: number;
  /** A caixa do Regra 3 (central de avisos, 09/11/2026): a aba "Novidades do Regra 3" aparece. */
  regra3?: boolean;
}

const ehTexto = (v: unknown): v is string => typeof v === 'string';

/** A caixa guardada (texto da chave); nada guardado ou um texto estragado vale como caixa vazia. */
export function caixaGuardada(texto: string | null): CaixaDoBuffet {
  if (texto === null) return { itens: [], lidas: [] };
  try {
    const valor = JSON.parse(texto) as Partial<CaixaDoBuffet> | null;
    return {
      itens: Array.isArray(valor?.itens) ? valor.itens.filter((i) => i && typeof i === 'object' && ehTexto(i.id)) : [],
      lidas: Array.isArray(valor?.lidas) ? valor.lidas.filter(ehTexto) : [],
      ...(Array.isArray(valor?.atualizados) && { atualizados: valor.atualizados.filter(ehTexto) }),
    };
  } catch {
    return { itens: [], lidas: [] };
  }
}

/** Os avisos guardados no Regra 3 (texto da chave); um texto estragado vale como nenhum. */
export function avisosGuardados(texto: string | null): AvisoDaPlataforma[] {
  if (texto === null) return [];
  try {
    const valor = JSON.parse(texto) as unknown;
    return Array.isArray(valor) ? valor.filter((a): a is AvisoDaPlataforma => !!a && typeof a === 'object' && ehTexto((a as AvisoDaPlataforma).id)) : [];
  } catch {
    return [];
  }
}

/** O item novo na frente; só os últimos `MAXIMO_NA_CAIXA` ficam. */
export function comItemNovo(caixa: CaixaDoBuffet, item: ItemDoBuffet): CaixaDoBuffet {
  return { ...caixa, itens: [item, ...caixa.itens.filter((i) => i.id !== item.id)].slice(0, MAXIMO_NA_CAIXA) };
}

/** O aviso novo na frente; só os últimos `MAXIMO_DE_AVISOS` ficam. */
export const comAvisoNovo = (avisos: AvisoDaPlataforma[], aviso: AvisoDaPlataforma): AvisoDaPlataforma[] =>
  [aviso, ...avisos.filter((a) => a.id !== aviso.id)].slice(0, MAXIMO_DE_AVISOS);

/** Os ids do que está na caixa agora: os avisos que valem para o buffet e os itens dele. */
export const idsNaCaixa = (avisos: readonly { id: string }[], caixa: CaixaDoBuffet): string[] => [...avisos.map((a) => a.id), ...caixa.itens.map((i) => i.id)];

/**
 * Marca como lidos (os mais novos primeiro, sem repetir). O limite (10/11/2026: uma vez lido, nunca volta a não lido)
 * nunca tira a marca de um item que ainda está na caixa (`naCaixa`): só saem as marcas mais antigas dos que já saíram
 * dela, até sobrarem `MAXIMO_DE_LIDAS` (as dos que estão na caixa ficam todas, mesmo passando do limite).
 */
export function comLidas(caixa: CaixaDoBuffet, ids: readonly string[], naCaixa: readonly string[]): CaixaDoBuffet {
  const novas = [...new Set(ids)];
  const todas = [...novas, ...caixa.lidas.filter((id) => !novas.includes(id))];
  const presentes = new Set(naCaixa);
  const dentro = todas.filter((id) => presentes.has(id)).length;
  const fora = new Set(todas.filter((id) => !presentes.has(id)).slice(0, Math.max(0, MAXIMO_DE_LIDAS - dentro)));
  return { ...caixa, lidas: todas.filter((id) => presentes.has(id) || fora.has(id)) };
}

/** Marca o aviso como aplicado (e lido, com a mesma regra de `comLidas`); só as últimas `MAXIMO_DE_AVISOS` marcas de aplicado ficam. */
export function comAtualizado(caixa: CaixaDoBuffet, avisoId: string, naCaixa: readonly string[]): CaixaDoBuffet {
  const atualizados = [avisoId, ...(caixa.atualizados ?? []).filter((id) => id !== avisoId)].slice(0, MAXIMO_DE_AVISOS);
  return { ...comLidas(caixa, [avisoId], naCaixa), atualizados };
}

/** Os avisos que valem para este buffet. */
export const avisosParaOBuffet = (avisos: AvisoDaPlataforma[], buffetId: string): AvisoDaPlataforma[] =>
  avisos.filter((a) => !a.para || a.para.includes(buffetId));

/** O título de um item de "Meu buffet". */
export function tituloDoItem(item: ItemDoBuffet): string {
  if (item.tipo === 'pedido-novo') return `Encomenda nova #${item.numero ?? ''}`;
  if (item.tipo === 'pedido-cancelado') return `Encomenda #${item.numero ?? ''} cancelada`;
  return `${item.produto ?? ''} esgotou`;
}

/** Para onde o item leva: a encomenda ou o produto. NO REGRA+: `/encomendas/...` (na origem, `/adm/...`). */
export function linkDoItem(item: ItemDoBuffet): string | undefined {
  if (item.tipo === 'produto-esgotado') return item.produtoId ? `/encomendas/produtos/${encodeURIComponent(item.produtoId)}` : undefined;
  return item.pedidoId ? `/encomendas/pedidos/${encodeURIComponent(item.pedidoId)}` : undefined;
}

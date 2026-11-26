import { produtosDasFontes, type IndiceCatalogo } from '../catalogo';
import { tipoDoCardapio } from '../formatos';
import type { Bloco, Cardapio, FonteGrupo, GrupoTipo, ItemCardapio, Produto, SecaoCardapio } from '../modelo';
import { capitalizarFrase, dividirNome } from '../textos';
import { ErroComando, type Direcao } from './tipos';

export function acharSecao(cardapio: Cardapio, secaoId: string): SecaoCardapio {
  const secao = cardapio.secoes.find((s) => s.id === secaoId);
  if (!secao) throw new ErroComando('Parte do cardápio não encontrada');
  return secao;
}

export function acharItem(cardapio: Cardapio, itemId: string): { secao: SecaoCardapio; item: ItemCardapio; posicao: number } {
  for (const secao of cardapio.secoes) {
    const posicao = secao.itens.findIndex((i) => i.id === itemId);
    if (posicao >= 0) return { secao, item: secao.itens[posicao], posicao };
  }
  throw new ErroComando('Item não encontrado');
}

/** Troca de lugar com o vizinho; nas pontas, não faz nada. */
export function mover<T>(lista: T[], posicao: number, direcao: Direcao): void {
  const destino = direcao === 'cima' ? posicao - 1 : posicao + 1;
  if (posicao < 0 || destino < 0 || destino >= lista.length) return;
  [lista[posicao], lista[destino]] = [lista[destino], lista[posicao]];
}

/** De onde podem vir os produtos de uma parte: as fontes do grupo do formato ou o próprio bloco. */
export function fontesDaSecao(cardapio: Cardapio, secao: SecaoCardapio, indice: IndiceCatalogo): FonteGrupo[] {
  if (secao.origem.tipo === 'bloco') return [{ tipo: 'bloco', blocoId: secao.origem.blocoId }];
  const grupoId = secao.origem.grupoId;
  return tipoDoCardapio(cardapio, indice)?.grupos.find((g) => g.id === grupoId)?.fontes ?? [];
}

/**
 * Categorias (blocos da base) de uma parte: os blocos das fontes do grupo do formato ou o próprio bloco; numa fonte
 * que é uma lista de produtos ("Café, leite, chá"), os blocos desses produtos.
 */
export function categoriasDaSecao(cardapio: Cardapio, secao: SecaoCardapio, indice: IndiceCatalogo): string[] {
  const blocos = fontesDaSecao(cardapio, secao, indice).flatMap((fonte) =>
    fonte.tipo === 'bloco' ? [fonte.blocoId] : fonte.produtosIds.flatMap((id) => indice.produtos.get(id)?.blocoId ?? []),
  );
  return [...new Set(blocos)];
}

/** Item de um produto da base escolhido direto (não é item do Guia nem da equipe). */
export const itemDaBase = (item: ItemCardapio): boolean => item.ideiaId === undefined && item.itemProprio === undefined;

/** Nome sem o texto entre parênteses, para mensagens curtas. */
export const nomeCurto = (nome: string): string => dividirNome(nome).nome;

/** Produto que pode entrar na parte (validação da seção 7). */
export function produtoDaParte(cardapio: Cardapio, secao: SecaoCardapio, indice: IndiceCatalogo, produtoId: string): Produto {
  const produto = indice.produtos.get(produtoId);
  if (!produto) throw new ErroComando('Produto não encontrado na base');
  if (!produtosDasFontes(indice, fontesDaSecao(cardapio, secao, indice)).some((p) => p.id === produtoId)) {
    throw new ErroComando(`${nomeCurto(produto.nome)} não faz parte de ${secao.titulo}`);
  }
  return produto;
}

/** Título padrão da parte de um grupo: o rótulo da ligação ("entrada(s)" → "Entradas"); sem ligação, o rótulo do Tipo. */
export function tituloDoGrupo(indice: IndiceCatalogo, servicoId: string, grupo: GrupoTipo): string {
  const ligacao = indice.catalogo.ligacoes.find((l) => l.servicoId === servicoId && l.grupoId === grupo.id);
  return capitalizarFrase((ligacao?.rotulo ?? grupo.rotulo).replace(/\(s\)/g, 's'));
}

export function novaSecaoDeGrupo(
  indice: IndiceCatalogo,
  servicoId: string,
  grupo: GrupoTipo,
  id: string,
  titulo = tituloDoGrupo(indice, servicoId, grupo),
): SecaoCardapio {
  return { id, origem: { tipo: 'grupo', grupoId: grupo.id }, titulo, adicional: false, itens: [] };
}

export function novaSecaoDeBloco(bloco: Bloco, id: string): SecaoCardapio {
  return { id, origem: { tipo: 'bloco', blocoId: bloco.id }, titulo: bloco.nome, adicional: false, itens: [] };
}

export const plural = (quantidade: number, um: string, varios: string): string =>
  `${quantidade} ${quantidade === 1 ? um : varios}`;

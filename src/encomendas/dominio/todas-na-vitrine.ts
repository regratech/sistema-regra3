/**
 * Como a vitrine mostra os produtos em "Todas" (pedido da dona de 12/11/2026), escolhido por loja em Configurações ›
 * Identidade visual: "Cardápio completo" (todos os produtos de cada categoria, sem "Ver todas") ou com "Ver todas" (os
 * primeiros `PRODUTOS_POR_CATEGORIA_EM_TODAS` de cada categoria e o "Ver todas" quando há mais, como era antes; é o
 * padrão das lojas que não escolheram).
 *
 * Com "Ver todas", a loja escolhe QUAIS aparecem primeiro em cada categoria (Produtos › Na vitrine, a estrela "Destaque
 * na categoria"): até 4 por categoria. Faltando destaques, a categoria completa com os próximos na ordem de sempre. A
 * lista é uma só (os ids, na ordem em que foram marcados), guardada na configuração da loja; a categoria de cada um é a
 * do produto na hora, então renomear a categoria ou mudar o produto de categoria leva a estrela junto.
 */

export type ComoMostrarTodas = 'com-ver-todas' | 'cardapio-completo';
export const COMO_MOSTRAR_TODAS_PADRAO: ComoMostrarTodas = 'com-ver-todas';
export const OPCOES_DE_TODAS: { id: ComoMostrarTodas; nome: string; detalhe: string }[] = [
  { id: 'com-ver-todas', nome: 'Com “Ver todas”', detalhe: 'Os 4 primeiros de cada categoria.' },
  { id: 'cardapio-completo', nome: 'Cardápio completo', detalhe: 'Todos os produtos de cada categoria.' },
];

/** Quantos produtos cada categoria mostra em "Todas" com "Ver todas" (uma fileira de cartões no computador). */
export const PRODUTOS_POR_CATEGORIA_EM_TODAS = 4;
/** Os destaques de cada categoria cabem na fileira de "Todas". */
export const MAXIMO_DE_DESTAQUES_POR_CATEGORIA = PRODUTOS_POR_CATEGORIA_EM_TODAS;

export const MENSAGEM_COMO_MOSTRAR_TODAS = 'Escolha como mostrar os produtos.';
export const MENSAGEM_LIMITE_DE_DESTAQUES = `Até ${MAXIMO_DE_DESTAQUES_POR_CATEGORIA} destaques por categoria.`;
export const MENSAGEM_DESTAQUE_INVALIDO = 'Destaque de um produto que não existe.';

const ehComoMostrar = (v: unknown): v is ComoMostrarTodas => v === 'com-ver-todas' || v === 'cardapio-completo';

/** A opção em uso: a guardada ou, sem ela (as lojas de antes), com "Ver todas". */
export function comoMostrarTodasDe(guardado: unknown): ComoMostrarTodas {
  return ehComoMostrar(guardado) ? guardado : COMO_MOSTRAR_TODAS_PADRAO;
}

export function errosDeComoMostrarTodas(v: unknown): string[] {
  return v === undefined || ehComoMostrar(v) ? [] : [MENSAGEM_COMO_MOSTRAR_TODAS];
}

/** A lista guardada, só com os textos e sem repetir (algo estranho vira a lista vazia). */
export function destaquesDe(guardado: unknown): string[] {
  if (!Array.isArray(guardado)) return [];
  return [...new Set(guardado.filter((id): id is string => typeof id === 'string'))];
}

/** Os primeiros `quantos` itens: os destaques entre eles, na ordem marcada, e depois os outros na ordem de sempre. */
export function primeirosDaCategoria<T extends { id: string }>(itens: T[], destaques: readonly string[], quantos: number): T[] {
  const porId = new Map(itens.map((i) => [i.id, i]));
  const marcados = destaques.map((id) => porId.get(id)).filter((i): i is T => !!i);
  const usados = new Set(marcados.map((i) => i.id));
  return [...marcados, ...itens.filter((i) => !usados.has(i.id))].slice(0, quantos);
}

type ProdutoComCategoria = { id: string; categoria: string };

const quantosNaCategoria = (lista: readonly string[], categoria: string, produtos: readonly ProdutoComCategoria[]) =>
  lista.filter((id) => produtos.find((p) => p.id === id)?.categoria === categoria).length;

/**
 * Marca ou desmarca o produto (o marcado entra no fim da lista da categoria). `null`: a categoria dele já tem os 4.
 */
export function alternarDestaque(destaques: readonly string[], id: string, produtos: readonly ProdutoComCategoria[]): string[] | null {
  if (destaques.includes(id)) return destaques.filter((d) => d !== id);
  const categoria = produtos.find((p) => p.id === id)?.categoria;
  if (categoria !== undefined && quantosNaCategoria(destaques, categoria, produtos) >= MAXIMO_DE_DESTAQUES_POR_CATEGORIA) return null;
  return [...destaques, id];
}

/**
 * A conferência ao gravar a configuração (o servidor roda a mesma): uma lista de textos sem repetir; cada destaque NOVO
 * (que não estava guardado) é de um produto que existe e não passa a categoria dele de 4. Os guardados de produtos que
 * saíram do catálogo somem da lista sem travar a gravação (a configuração é gravada inteira, de várias telas).
 */
export function destaquesGuardaveis(
  recebidos: unknown,
  guardados: readonly string[],
  produtos: readonly ProdutoComCategoria[],
): { erros: string[]; destaques?: string[] } {
  if (recebidos === undefined) return { erros: [], destaques: undefined };
  if (!Array.isArray(recebidos) || recebidos.some((id) => typeof id !== 'string') || new Set(recebidos).size !== recebidos.length)
    return { erros: [MENSAGEM_DESTAQUE_INVALIDO] };
  const lista = recebidos as string[];
  const existe = (id: string) => produtos.some((p) => p.id === id);
  const novos = lista.filter((id) => !guardados.includes(id));
  if (novos.some((id) => !existe(id))) return { erros: [MENSAGEM_DESTAQUE_INVALIDO] };
  const destaques = lista.filter(existe);
  const categoriasDosNovos = new Set(novos.map((id) => produtos.find((p) => p.id === id)!.categoria));
  for (const c of categoriasDosNovos) if (quantosNaCategoria(destaques, c, produtos) > MAXIMO_DE_DESTAQUES_POR_CATEGORIA) return { erros: [MENSAGEM_LIMITE_DE_DESTAQUES] };
  return { erros: [], destaques };
}

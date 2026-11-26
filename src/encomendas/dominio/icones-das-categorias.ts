/**
 * O ícone de cada categoria da vitrine (pedido da dona de 11/11/2026): na janela "Categorias da vitrine" a dona escolhe,
 * para cada categoria, um dos ícones de comida abaixo (ou nenhum, o padrão). A vitrine mostra o ícone ao lado do nome,
 * na barra das categorias. Fica guardado à parte da lista das categorias (o nome da categoria → o id do ícone), para a
 * lista continuar como sempre foi.
 *
 * Aqui só as regras; o desenho de cada ícone fica em `componentes/icone-da-categoria.tsx`.
 */
import { mesmaCategoria } from '@/encomendas/dominio/categorias';

/** Os ícones que a dona pode escolher, na ordem da janela. O `id` é o que fica guardado. */
export const ICONES_DAS_CATEGORIAS = [
  { id: 'bolo', nome: 'Bolo' },
  { id: 'fatia-de-bolo', nome: 'Fatia de bolo' },
  { id: 'biscoito', nome: 'Biscoito' },
  { id: 'croissant', nome: 'Croissant' },
  { id: 'sanduiche', nome: 'Sanduíche' },
  { id: 'salada', nome: 'Salada' },
  { id: 'sopa', nome: 'Sopa' },
  { id: 'pizza', nome: 'Pizza' },
  { id: 'carne', nome: 'Carne' },
  { id: 'frango', nome: 'Frango' },
  { id: 'peixe', nome: 'Peixe' },
  { id: 'sorvete', nome: 'Sorvete' },
  { id: 'doce', nome: 'Doce' },
  { id: 'cafe', nome: 'Café' },
  { id: 'bebida', nome: 'Bebida' },
  { id: 'presente', nome: 'Presente' },
] as const;

export type IdDoIcone = (typeof ICONES_DAS_CATEGORIAS)[number]['id'];
/** O nome da categoria (como está na lista) → o ícone dela. Categoria fora do mapa: sem ícone. */
export type IconesDasCategorias = Record<string, IdDoIcone>;

export const MENSAGEM_ICONE_INVALIDO = 'Escolha um dos ícones da lista.';

export const ehIconeDaLista = (id: unknown): id is IdDoIcone => typeof id === 'string' && ICONES_DAS_CATEGORIAS.some((i) => i.id === id);

/** O ícone da categoria, olhando o nome sem maiúsculas nem espaços sobrando (ou `undefined`, sem ícone). */
export function iconeDe(mapa: IconesDasCategorias | undefined, categoria: string): IdDoIcone | undefined {
  if (!mapa) return undefined;
  const chave = Object.keys(mapa).find((c) => mesmaCategoria(c, categoria));
  return chave === undefined ? undefined : mapa[chave];
}

/** O mapa só com as categorias da lista e os ícones conhecidos (o guardado pode ter sobra de dado antigo). */
export function iconesValidos(mapa: unknown, lista: readonly string[]): IconesDasCategorias {
  if (!mapa || typeof mapa !== 'object' || Array.isArray(mapa)) return {};
  const limpo: IconesDasCategorias = {};
  for (const [categoria, icone] of Object.entries(mapa as Record<string, unknown>)) {
    const daLista = lista.find((c) => mesmaCategoria(c, categoria));
    if (daLista !== undefined && ehIconeDaLista(icone)) limpo[daLista] = icone;
  }
  return limpo;
}

/**
 * Põe (ou, com `null`, tira) o ícone de uma categoria da lista. A que não está na lista: nada muda. Ícone fora da
 * lista: a recusa.
 */
export function definirIcone(mapa: IconesDasCategorias, lista: readonly string[], categoria: unknown, icone: unknown): { mapa: IconesDasCategorias } | { erro: string } {
  if (icone !== null && !ehIconeDaLista(icone)) return { erro: MENSAGEM_ICONE_INVALIDO };
  const daLista = lista.find((c) => mesmaCategoria(c, categoria));
  const limpo = iconesValidos(mapa, lista);
  if (daLista === undefined) return { mapa: limpo };
  const { [daLista]: _antigo, ...resto } = limpo;
  // Regra+: `as IdDoIcone` só para o tsc sem `strict` (sem ele, a conferência acima não estreita o tipo); nada muda ao rodar
  return { mapa: icone === null ? resto : { ...resto, [daLista]: icone as IdDoIcone } };
}

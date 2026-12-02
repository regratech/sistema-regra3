// O que há dentro de um cartão da Início, em uma linha: as maiores categorias e quantas sobraram.

const MOSTRADAS = 3;

/**
 * "Hortifrúti, Carnes, Secos" ou "Hortifrúti, Carnes, Secos e mais 5"; sem categoria nenhuma, null. Só vírgula entre os
 * nomes: muitos já têm "e" dentro ("Pratos e xícaras").
 */
export function resumoDasCategorias(categorias: readonly string[]): string | null {
  const quantos = new Map<string, number>();
  for (const bruta of categorias) {
    const nome = bruta.trim();
    if (nome) quantos.set(nome, (quantos.get(nome) ?? 0) + 1);
  }
  const nomes = [...quantos]
    .sort(([a, na], [b, nb]) => nb - na || a.localeCompare(b, 'pt-BR'))
    .map(([nome]) => nome);
  if (nomes.length === 0) return null;
  const restam = nomes.length - MOSTRADAS;
  return nomes.slice(0, MOSTRADAS).join(', ') + (restam > 0 ? ` e mais ${restam}` : ''); // TEXTO NOVO
}

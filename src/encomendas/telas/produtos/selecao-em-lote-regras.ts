/** "Nenhum selecionado", "1 selecionado", "3 selecionados". */
export function textoDosSelecionados(n: number): string {
  return n === 0 ? 'Nenhum selecionado' : n === 1 ? '1 selecionado' : `${n} selecionados`;
}

/** As classes de um botão de ação da barra (o mesmo tamanho em todas as listas). */
export const BOTAO_DA_BARRA = 'flex-1 bg-card sm:flex-none';

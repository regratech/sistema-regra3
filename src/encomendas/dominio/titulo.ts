/**
 * O padrão dos textos de todas as telas (decisão da dona de 16/10/2026, que trocou a "Primeira Letra de Cada Palavra em
 * Maiúscula"): a frase começa com maiúscula e o resto fica como está escrito. Maiúscula no meio só em nomes próprios,
 * siglas e marcas (Regra 3, Google, WhatsApp, PIX, CEP…).
 *
 * Os valores guardados que ainda estão escritos no padrão antigo ("A Fazer", "Em Andamento"…) não mudam nos dados: a
 * tela mostra o rótulo de `ROTULOS_DOS_VALORES`.
 */
const ROTULOS_DOS_VALORES: Readonly<Record<string, string>> = {
  'A Fazer': 'A fazer',
  'Em Andamento': 'Em andamento',
  'Pronto no Estoque': 'Pronto no estoque',
  'Não Precisa': 'Não precisa',
  'Pedido Cancelado': 'Pedido cancelado',
  'Outro Motivo': 'Outro motivo',
  'Voltou a Planejada': 'Voltou a planejada',
  'Sem Responsável': 'Sem responsável',
  'Carnes e Peixes': 'Carnes e peixes',
  'Laticínios e Frios': 'Laticínios e frios',
  'Secos e Mercearia': 'Secos e mercearia',
  'Panificação e Confeitaria': 'Panificação e confeitaria',
};

/**
 * O texto como frase: a primeira letra em maiúscula e o resto como está (os dados, como nomes de insumos e de receitas,
 * nunca mudam). Um valor guardado do padrão antigo vira o rótulo dele. `preservar`: os dados do texto; se o texto
 * começa com um deles, nem a primeira letra muda.
 */
export function emFrase(texto: string, preservar: readonly string[] = []): string {
  const rotulo = ROTULOS_DOS_VALORES[texto];
  if (rotulo) return rotulo;
  if (preservar.some((p) => p && texto.startsWith(p))) return texto;
  return texto.replace(/^\p{L}/u, (letra) => letra.toLocaleUpperCase('pt-BR'));
}


/** O rótulo de um valor guardado: o do padrão antigo vira frase ("Em Andamento" → "Em andamento"); os outros ficam como estão. */
export const rotuloDoValor = (valor: string): string => ROTULOS_DOS_VALORES[valor] ?? valor;

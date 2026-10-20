// Trazido do gerador de cardápios em 16/10/2026 (src/core/numeros.ts), sem mudanças.
/**
 * Lê um número digitado no formato brasileiro ("1.000,50", "61,17", "R$ 10.330,97", "48,35%").
 * Sem vírgula, o ponto só é separador de milhar quando forma grupos de 3 dígitos ("1.000");
 * nos demais casos é ponto decimal ("61.17"). A vírgula pode ficar no começo ou no fim enquanto
 * o número é digitado (",5" = 0,5; "5," = 5). Devolve null quando o texto não é um número.
 */
export function lerNumeroBR(texto: string): number | null {
  const limpo = texto.replace(/R\$|%|\s/g, '');
  if (limpo === '') return null;
  let normalizado = limpo;
  if (limpo.includes(',')) {
    normalizado = limpo.replace(/\./g, '').replace(',', '.');
  } else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(limpo)) {
    normalizado = limpo.replace(/\./g, '');
  }
  if (!/^-?(\d+(\.\d*)?|\.\d+)$/.test(normalizado)) return null;
  return Number(normalizado);
}

/** Soma na ordem da lista (0 para lista vazia). */
export function somar(valores: readonly number[]): number {
  let total = 0;
  for (const valor of valores) total += valor;
  return total;
}

/** ARRED do Excel: arredonda a metade para longe do zero. */
export function arredondarExcel(valor: number, casas = 0): number {
  const fator = 10 ** casas;
  // toPrecision(15) remove resíduos como 1.005 * 100 = 100.49999999999999
  const arredondado = Math.round(Number((Math.abs(valor) * fator).toPrecision(15))) / fator;
  if (arredondado === 0) return 0;
  return valor < 0 ? -arredondado : arredondado;
}

const formatadoresNumero = new Map<number, Intl.NumberFormat>();

/** Número em pt-BR com até `casas` casas decimais, sem zeros à direita ("2,475", "1.000"). */
export function formatarNumero(valor: number, casas = 3): string {
  let formatador = formatadoresNumero.get(casas);
  if (!formatador) {
    formatador = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: casas });
    formatadoresNumero.set(casas, formatador);
  }
  return formatador.format(valor);
}

const formatadorDinheiro = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** Valor em reais com 2 casas ("R$ 1.234,56"; o espaço é o não separável do Intl). */
export function formatarDinheiro(valor: number): string {
  return formatadorDinheiro.format(valor);
}

export function arredondar(valor: number): number {
  return Math.round((valor + Number.EPSILON) * 100) / 100;
}

export function formatarReais(valor: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(valor);
}

/** Número digitado: dígitos com uma parte decimal opcional (vírgula ou ponto), ex.: "12", "-5", "12,5". Qualquer outra coisa vira `null`. */
export function lerNumero(texto: string): number | null {
  const t = texto.trim();
  if (!/^-?\d+([.,]\d+)?$/.test(t)) return null;
  return Number(t.replace(',', '.'));
}

/** Número no formato brasileiro, com até `casas` decimais (e no mínimo `minimo`), ex.: 2450 → "2.450". */
export function numeroBR(n: number, casas: number, minimo = 0): string {
  return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: minimo, maximumFractionDigits: casas }).format(n);
}

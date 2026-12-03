import { lerNumero } from '@/encomendas/dominio/dinheiro';

/** Milhares com ponto, como se escreve aqui: "1.000", "12.500", "2.500,50" (grupos de 3 números, sem começar por zero). */
const COM_MILHARES = /^[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/;

/** O número digitado num campo de valor: `lerNumero`, que lê "1.000" como 1, depois de tirar os pontos dos milhares. */
export function lerValor(texto: string): number | null {
  const t = texto.trim();
  return lerNumero(COM_MILHARES.test(t) ? t.replace(/\./g, '') : t);
}

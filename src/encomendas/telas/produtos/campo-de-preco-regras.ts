import { lerNumero } from '@/encomendas/dominio/dinheiro';

export type CampoEditavel = 'porPax' | 'pesoUnitario' | 'percentualVenda';

/** As regras dos três campos de preço que o ADM digita (iguais na página e na janela do produto). */
export const CAMPOS_DE_PRECO: Record<CampoEditavel, { nome: string; sufixo?: string; passo: string; maximo?: number; valida(n: number): boolean; mensagem: string }> = {
  porPax: { nome: 'Por PAX', passo: 'any', valida: (n) => n > 0, mensagem: 'Use um valor maior que zero.' },
  pesoUnitario: { nome: 'Peso unitário', sufixo: 'g', passo: 'any', valida: (n) => n > 0, mensagem: 'Use um valor maior que zero.' },
  percentualVenda: { nome: '% de venda', sufixo: '%', passo: '0.1', maximo: 99.9, valida: (n) => n >= 0 && n <= 99.9, mensagem: 'Use um valor de 0 a 99,9.' },
};

/** O texto digitado num campo de preço: o número, se válido pela regra do campo, ou a mensagem de erro. */
export function lerCampoDePreco(campo: CampoEditavel, texto: string): { valor: number; erro?: undefined } | { valor?: undefined; erro: string } {
  const regra = CAMPOS_DE_PRECO[campo];
  const n = lerNumero(texto);
  return n === null || !regra.valida(n) ? { erro: regra.mensagem } : { valor: n };
}

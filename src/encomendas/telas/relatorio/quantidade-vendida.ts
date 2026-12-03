import { rotuloDoPeso } from '@/encomendas/dominio/produtos';
import type { VendaDoProduto } from '@/encomendas/dominio/relatorio';
import { rotuloDasQuantidades } from '../producao/ordem-regras';

/**
 * "3 unidades · 2,5 kg · 20 pessoas" (o que houver). O `rotuloDasQuantidades` da produção não conhece o peso vendido, que
 * só o relatório tem: aqui ele entra no meio, como na origem.
 */
export const quantidadeVendida = (v: Pick<VendaDoProduto, 'unidades' | 'pessoas' | 'gramas'>): string =>
  [rotuloDasQuantidades({ unidades: v.unidades, pessoas: 0 }), v.gramas ? rotuloDoPeso(v.gramas) : '', rotuloDasQuantidades({ unidades: 0, pessoas: v.pessoas })].filter(Boolean).join(' · ');

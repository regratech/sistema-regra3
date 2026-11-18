import { nomeDaEtapaNaRetirada, type SituacaoDaEntrega } from '@/encomendas/dominio/pedidos';
import { emFrase } from '@/encomendas/dominio/titulo';

/**
 * O nome da etapa da entrega na tela. Na retirada, "Em transporte" aparece como "Pronto para retirada" (16/10/2026);
 * as outras etapas, como estão guardadas (frase).
 */
export const textoDaSituacaoDaEntrega = (situacao: SituacaoDaEntrega, retirada = false): string => nomeDaEtapaNaRetirada(situacao, retirada) ?? emFrase(situacao);

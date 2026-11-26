import type { Cardapio } from './modelo';

type Etapa = Cardapio['etapa'];

/** Passo do fluxo 1 (Criar, Formato, Estrutura, Planilha, Layout, Finalizar) → passo do fluxo 3. */
const DO_FLUXO_1: Record<number, Etapa> = { 1: 2, 2: 3, 3: 4, 4: 5, 5: 1, 6: 6 };
/** Passo do fluxo 2 (Modelo, Serviços, Formato, Itens, Estrutura, Planilha, Finalizar) → passo do fluxo 3. */
const DO_FLUXO_2: Record<number, Etapa> = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 5, 7: 6 };

/**
 * O cardápio no fluxo de 02/10/2026 (1 Modelo, 2 Serviços, 3 Formato, 4 Itens, 5 Planilha, 6 Finalizar; a Estrutura
 * saiu: cada serviço é uma página). O cardápio gravado antes abre na mesma tela em que estava, com o número novo dela
 * (o que estava na Estrutura abre na Planilha); o resto dele não muda.
 */
export function atualizarFluxo(cardapio: Cardapio): Cardapio {
  if (cardapio.fluxo === 3) return cardapio;
  const mapa = cardapio.fluxo === 2 ? DO_FLUXO_2 : DO_FLUXO_1;
  return { ...cardapio, fluxo: 3, etapa: mapa[cardapio.etapa] ?? 1 };
}

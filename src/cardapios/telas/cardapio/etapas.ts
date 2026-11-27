import type { Etapa } from '@/cardapios/nucleo/comandos/tipos';

/**
 * Os 6 passos do cardápio, na ordem (fluxo de 02/10/2026): o modelo vem primeiro, depois os serviços dele que o
 * cardápio usa, o formato de cada um, os itens, a planilha e a finalização. Não há passo de Estrutura: cada serviço
 * escolhido entra como uma página do cardápio, sozinho.
 */
export const NOMES_DAS_ETAPAS: Record<Etapa, string> = {
  1: 'Modelo',
  2: 'Serviços',
  3: 'Formato',
  4: 'Itens',
  5: 'Planilha',
  6: 'Finalizar',
  // O 7 só existe nos cardápios gravados no fluxo 2, trazidos ao 6 ao abrir
  7: 'Finalizar',
};

export const ETAPAS: readonly Etapa[] = [1, 2, 3, 4, 5, 6];

/** O último passo (onde fica o "Concluir"). */
export const ULTIMA_ETAPA: Etapa = 6;

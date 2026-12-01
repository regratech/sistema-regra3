import type { DadosProposta } from '@/cardapios/nucleo/proposta/dados';
import type { ManifestoModelo, PaginaDaProposta } from '../tipos';

/** A página deste tipo está desativada neste cardápio (só vale para as que o modelo deixa desativar). */
export const paginaDesligada = (manifesto: ManifestoModelo, dados: DadosProposta, tipo: string): boolean =>
  (manifesto.opcionais as string[]).includes(tipo) && (dados.desligadas?.includes(tipo) ?? false);

/**
 * As páginas sem as desativadas (pedido de 30/09/2026). A página continua no modelo, com os textos e as fotos dela:
 * só não entra neste cardápio, e volta quando for ativada de novo. Uma folha com vários tipos (a carta) fica.
 */
export function semAsDesligadas(manifesto: ManifestoModelo, dados: DadosProposta, paginas: PaginaDaProposta[]): PaginaDaProposta[] {
  return paginas.filter((pagina) => pagina.tipos !== undefined || !paginaDesligada(manifesto, dados, pagina.tipo));
}

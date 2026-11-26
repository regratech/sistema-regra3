import type { Cardapio } from './modelo';

/** Linha da tela "Meus cardápios" (a API devolve a lista pronta). */
export interface ResumoCardapio {
  id: string;
  nome: string;
  servicoId: string | null;
  tipoId: string | null;
  /** Nome do formato próprio na cópia do cardápio (vale quando ele foi excluído da biblioteca). */
  formatoNome: string | null;
  /** Os serviços do modelo usados no cardápio (os nomes, na ordem); sem o campo numa lista de antes. */
  servicos?: string[];
  convidados: number | null;
  etapa: Cardapio['etapa'];
  status: Cardapio['status'];
  /** Cardápio pronto ('base') ou proposta de cliente ('cliente'). */
  uso: Cardapio['uso'];
  /** Na proposta de cliente, o nome do cardápio pronto de onde ela veio. */
  baseNome: string;
  /** Nome do cliente do evento ('' sem cliente). */
  cliente: string;
  atualizadoEm: string;
  /** Do último cálculo salvo (null antes de o cardápio ser salvo com cálculo). */
  total: number | null;
  porConvidado: number | null;
}

export function resumirCardapio(cardapio: Cardapio): ResumoCardapio {
  return {
    id: cardapio.id,
    nome: cardapio.nome,
    servicoId: cardapio.servicoId,
    tipoId: cardapio.tipoId,
    formatoNome: cardapio.formatoProprio?.nome ?? null,
    servicos: cardapio.servicos.map((servico) => servico.nome),
    convidados: cardapio.convidados,
    etapa: cardapio.etapa,
    status: cardapio.status,
    uso: cardapio.uso,
    baseNome: cardapio.baseNome,
    cliente: cardapio.evento.cliente ?? '',
    atualizadoEm: cardapio.atualizadoEm,
    total: cardapio.ultimoCalculo?.total ?? null,
    porConvidado: cardapio.ultimoCalculo?.porConvidado ?? null,
  };
}

/** Mais recentes primeiro. */
export function ordenarPorAtualizacao(resumos: readonly ResumoCardapio[]): ResumoCardapio[] {
  return [...resumos].sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm));
}

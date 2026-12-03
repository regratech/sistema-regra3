import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { chamarRepositorio, chavesDasEncomendas } from '@/encomendas/dados/repositorio';
import type { NovaAtribuicao } from '@/encomendas/dominio/atribuicao';
import type { EntregadorNaTela } from '@/encomendas/dominio/entregadores';
import type { Pedido } from '@/encomendas/dominio/pedidos';
import type { Veiculo } from '@/encomendas/dominio/veiculos';
import type { Configuracao } from '../produtos/usar-salvar-configuracao';

/** O pedido do endereço; `null` = não existe (ou não é desta loja). */
export function usePedido(id: string) {
  return useQuery({
    queryKey: chavesDasEncomendas.pedido(id),
    queryFn: async () => (await chamarRepositorio<Pedido | undefined>('pedidos', 'obter', id)) ?? null,
  });
}

/** A configuração da loja inteira, como o servidor devolve (`retirada` e `enderecoRetirada` sempre vêm). */
export function useConfiguracao() {
  return useQuery({ queryKey: chavesDasEncomendas.configuracao, queryFn: () => chamarRepositorio<Configuracao>('configuracao', 'obter') });
}

export function useVeiculos() {
  return useQuery({ queryKey: chavesDasEncomendas.veiculos, queryFn: () => chamarRepositorio<Veiculo[]>('veiculos', 'listar') });
}

export function useEntregadores() {
  return useQuery({ queryKey: chavesDasEncomendas.entregadores, queryFn: () => chamarRepositorio<EntregadorNaTela[]>('entregadores', 'listar') });
}

/** Guarda quem leva a entrega de um pedido e avisa as telas que mostram pedidos. */
export function useAtribuirEntrega() {
  const consultas = useQueryClient();
  return useMutation({
    mutationFn: ({ id, atribuicao }: { id: string; atribuicao: NovaAtribuicao }) => chamarRepositorio<void>('pedidos', 'atribuirEntrega', id, atribuicao),
    onSuccess: () => consultas.invalidateQueries({ queryKey: ['encomendas'], predicate: (q) => q.queryKey[1] !== 'entrada' }),
  });
}

/** Depois de cancelar ou reabrir: o pedido novo na tela e as listas que o mostram (a lista de pedidos, o detalhe, as entregas). */
export function useAtualizarTudo(id: string) {
  const consultas = useQueryClient();
  return (novo?: Pedido) => {
    if (novo) consultas.setQueryData(chavesDasEncomendas.pedido(id), novo);
    void consultas.invalidateQueries({ queryKey: ['encomendas'], predicate: (q) => q.queryKey[1] !== 'entrada' });
  };
}

/** Reabrir um pedido cancelado. */
export function useReabrirPedido(id: string) {
  const atualizar = useAtualizarTudo(id);
  return useMutation({ mutationFn: () => chamarRepositorio<Pedido | undefined>('pedidos', 'reabrir', id), onSuccess: atualizar });
}

export const MENSAGEM_NAO_CANCELOU = 'Não foi possível cancelar o pedido.';
export const MENSAGEM_NAO_REABRIU = 'Não foi possível reabrir o pedido.';

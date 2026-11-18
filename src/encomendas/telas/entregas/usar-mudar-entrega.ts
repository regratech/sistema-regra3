import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ErroDasEncomendas } from '@/encomendas/dados/api';
import { chamarRepositorio, chavesDasEncomendas } from '@/encomendas/dados/repositorio';
import type { Pedido, SituacaoDaEntrega } from '@/encomendas/dominio/pedidos';
import { comVeiculo } from '@/encomendas/dominio/veiculos';

/**
 * Troca a situação da entrega e/ou o veículo (`null` tira o veículo). Como no detalhe do pedido, a base da gravação é o
 * que o servidor tem agora (a lista da tela pode estar velha): relê o pedido, muda só esses campos, guarda e avisa as
 * telas que mostram pedidos. Sem `situacao`, muda só o veículo.
 */
export function useMudarEntrega() {
  const consultas = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, situacao, veiculoId }: { id: string; situacao?: SituacaoDaEntrega; veiculoId?: string | null }) => {
      const atual = await chamarRepositorio<Pedido | undefined>('pedidos', 'obter', id);
      if (!atual) throw new ErroDasEncomendas('Pedido não encontrado.', 404);
      const novo = comVeiculo(situacao ? { ...atual, situacaoDaEntrega: situacao } : atual, veiculoId);
      await chamarRepositorio<void>('pedidos', 'salvar', novo);
      return novo;
    },
    onSuccess: (novo) => {
      consultas.setQueryData(chavesDasEncomendas.pedido(novo.id), novo);
      void consultas.invalidateQueries({ queryKey: ['encomendas'], predicate: (q) => q.queryKey[1] !== 'entrada' });
    },
  });
}

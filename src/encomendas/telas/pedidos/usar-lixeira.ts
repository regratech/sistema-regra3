import { useMutation, useQueryClient } from '@tanstack/react-query';
import { chamarRepositorio } from '@/encomendas/dados/repositorio';
import type { Pedido } from '@/encomendas/dominio/pedidos';

/** Excluir (vai para a lixeira), restaurar e apagar de vez um pedido; depois, avisa as telas que mostram pedidos. */
export function useLixeira() {
  const consultas = useQueryClient();
  const avisar = () => consultas.invalidateQueries({ queryKey: ['encomendas'], predicate: (q) => q.queryKey[1] !== 'entrada' });
  const excluir = useMutation({ mutationFn: (p: Pedido) => chamarRepositorio<void>('pedidos', 'excluir', p.id), onSuccess: avisar });
  const restaurar = useMutation({ mutationFn: (p: Pedido) => chamarRepositorio<void>('pedidos', 'restaurar', p.id), onSuccess: avisar });
  const apagar = useMutation({ mutationFn: (p: Pedido) => chamarRepositorio<void>('pedidos', 'apagar', p.id), onSuccess: avisar });
  return { excluir, restaurar, apagar };
}

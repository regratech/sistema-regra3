import { useMutation, useQueryClient } from '@tanstack/react-query';
import { chamarRepositorio, chavesDasEncomendas } from '@/encomendas/dados/repositorio';
import { comDisponibilidade, temPrecoDeVenda, type Disponibilidade, type Produto } from '@/encomendas/dominio/produtos';

/** Muda só a disponibilidade no produto guardado, na hora: é um controle de estado, não de preço. */
export function useMudarDisponibilidade() {
  const consultas = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, disponibilidade }: { id: string; disponibilidade: Disponibilidade }) => {
      const guardado = (await chamarRepositorio<Produto[]>('produtos', 'listar')).find((x) => x.id === id);
      if (guardado) await chamarRepositorio<void>('produtos', 'salvar', comDisponibilidade(guardado, disponibilidade));
    },
    onSuccess: () => void consultas.invalidateQueries({ queryKey: chavesDasEncomendas.produtos }),
  });
}

/**
 * A mesma troca para os selecionados de uma vez (10/11/2026), um depois do outro. "Pôr na vitrine" pula o que não tem
 * preço de venda, como o botão da linha (que fica desativado).
 */
export function useMudarDisponibilidadeEmLote() {
  const consultas = useQueryClient();
  return useMutation({
    mutationFn: async ({ ids, disponibilidade }: { ids: string[]; disponibilidade: Disponibilidade }) => {
      for (const id of ids) {
        const guardado = (await chamarRepositorio<Produto[]>('produtos', 'listar')).find((x) => x.id === id);
        if (guardado && (disponibilidade === 'oculto' || temPrecoDeVenda(guardado))) {
          await chamarRepositorio<void>('produtos', 'salvar', comDisponibilidade(guardado, disponibilidade));
        }
      }
    },
    onSuccess: () => void consultas.invalidateQueries({ queryKey: chavesDasEncomendas.produtos }),
  });
}

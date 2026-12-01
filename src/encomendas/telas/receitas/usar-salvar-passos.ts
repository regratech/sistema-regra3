import { useMutation, useQueryClient } from '@tanstack/react-query';
import { invalidarCustos } from '@/encomendas/dados/consultas-dos-produtos';
import { chamarRepositorio } from '@/encomendas/dados/repositorio';
import type { Receita } from '@/encomendas/dominio/produtos';

/** Uma mudança no passo a passo: recebe os passos guardados de agora e devolve os novos. */
export type MudancaDosPassos = (passos: readonly string[]) => string[];

/**
 * Grava uma mudança no passo a passo de uma receita: relê a receita guardada logo antes (a tela pode estar velha, com
 * um preço ou ingrediente que acabou de mudar) e troca só os passos dela; o resto da receita vai como está guardado.
 */
export function useSalvarPassos(receita: Receita, passosDe: (r: Receita) => readonly string[], comPassos: (r: Receita, passos: string[]) => Receita) {
  const consultas = useQueryClient();
  return useMutation({
    mutationFn: async (mudar: MudancaDosPassos) => {
      const atual = (await chamarRepositorio<Receita[]>('receitas', 'listar')).find((r) => r.id === receita.id) ?? receita;
      await chamarRepositorio('receitas', 'salvar', comPassos(atual, mudar(passosDe(atual))));
    },
    onSuccess: () => invalidarCustos(consultas),
  });
}

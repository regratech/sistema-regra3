import { useMutation, useQueryClient } from '@tanstack/react-query';
import { chamarRepositorio, chavesDasEncomendas } from '@/encomendas/dados/repositorio';
import type { Embalagem, Fornecedor, Produto } from '@/encomendas/dominio/produtos';

/**
 * Salva uma embalagem e atualiza as listas que mostram preços (a loja do cliente também).
 * Com `usarEm`: os produtos marcados passam a usar esta embalagem; os que a usavam e foram desmarcados ficam sem embalagem.
 * Com `fornecedor` (o nome do campo Fornecedor): a embalagem fica ligada ao fornecedor com esse nome, cadastrado na
 * hora se ainda não existir; vazio = sem fornecedor.
 */
export function useSalvarEmbalagem() {
  const consultas = useQueryClient();
  return useMutation({
    mutationFn: async ({ embalagem, usarEm, fornecedor }: { embalagem: Embalagem; usarEm?: string[]; fornecedor?: string }) => {
      const nomeDoFornecedor = fornecedor?.trim();
      const ligada = nomeDoFornecedor
        ? { ...embalagem, fornecedorId: (await chamarRepositorio<Fornecedor>('fornecedores', 'garantir', nomeDoFornecedor)).id }
        : embalagem;
      await chamarRepositorio('embalagens', 'salvar', ligada);
      if (!usarEm) return;
      // Sobre os produtos guardados (não os calculados), para o custo da planilha não ser sobrescrito.
      for (const p of await chamarRepositorio<Produto[]>('produtos', 'listar')) {
        const usa = usarEm.includes(p.id);
        if (usa && p.embalagemId !== embalagem.id) await chamarRepositorio('produtos', 'salvar', { ...p, embalagemId: embalagem.id });
        if (!usa && p.embalagemId === embalagem.id) await chamarRepositorio('produtos', 'salvar', { ...p, embalagemId: '' });
      }
    },
    onSuccess: () => {
      void consultas.invalidateQueries({ queryKey: chavesDasEncomendas.embalagens });
      void consultas.invalidateQueries({ queryKey: chavesDasEncomendas.fornecedores });
      void consultas.invalidateQueries({ queryKey: chavesDasEncomendas.produtos });
    },
  });
}

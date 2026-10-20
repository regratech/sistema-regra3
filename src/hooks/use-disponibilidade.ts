// Leituras da disponibilidade da agenda (pedido da dona, 19/10/2026).
//
// Fica fora de use-crm.ts de propósito: as telas que leem isto (a agenda, o
// formulário do compromisso, Minha equipe) têm testes que trocam use-crm por
// uma versão de mentira, e um hook novo lá faltaria em todas elas. Aqui o
// buffet vem de quem chama, e o erro já volta como "sem disponibilidade".
import { useQuery, type QueryClient } from '@tanstack/react-query';
import {
  listarDisponibilidades, obterDisponibilidade, pessoaDoMembro, minhaPessoaDoCrm,
} from '@/lib/disponibilidade';

export const chavesDisponibilidade = {
  tudo: ['crm', 'disponibilidade'] as const,
  doBuffet: (empresaId: string | null | undefined) => ['crm', 'disponibilidade', 'buffet', empresaId ?? ''] as const,
  daPessoa: (usuarioId: string | null | undefined) => ['crm', 'disponibilidade', 'pessoa', usuarioId ?? ''] as const,
  doMembro: (memberId: string | null | undefined) => ['crm', 'disponibilidade', 'membro', memberId ?? ''] as const,
  minhaPessoa: (userId: string | null | undefined) => ['crm', 'disponibilidade', 'minha-pessoa', userId ?? ''] as const,
};

/** Depois de salvar: a grade, o formulário e a ficha leem de novo. */
export const invalidarDisponibilidade = (qc: QueryClient) =>
  qc.invalidateQueries({ queryKey: chavesDisponibilidade.tudo });

/** A disponibilidade de toda a equipe do buffet (a grade pinta o cinza com ela). */
export function useDisponibilidades(empresaId: string | null | undefined) {
  return useQuery({
    queryKey: chavesDisponibilidade.doBuffet(empresaId),
    enabled: !!empresaId,
    staleTime: 60_000,
    queryFn: () => listarDisponibilidades(empresaId!),
  });
}

/** A disponibilidade de uma pessoa (ou nulo, quando nada foi salvo). */
export function useDisponibilidade(usuarioId: string | null | undefined) {
  return useQuery({
    queryKey: chavesDisponibilidade.daPessoa(usuarioId),
    enabled: !!usuarioId,
    queryFn: () => obterDisponibilidade(usuarioId!),
  });
}

/** A pessoa do CRM de um membro da equipe (ficha de Minha equipe). */
export function usePessoaDoMembro(memberId: string | null | undefined) {
  return useQuery({
    queryKey: chavesDisponibilidade.doMembro(memberId),
    enabled: !!memberId,
    queryFn: () => pessoaDoMembro(memberId!),
  });
}

/**
 * A pessoa do CRM de quem está logado, só para ler (Meus dados). O login vai
 * na chave: outra pessoa entrando na mesma aba não herda a de quem saiu.
 */
export function useMinhaPessoaDoCrm(userId: string | null | undefined) {
  return useQuery({
    queryKey: chavesDisponibilidade.minhaPessoa(userId),
    enabled: !!userId,
    staleTime: Infinity,
    queryFn: minhaPessoaDoCrm,
  });
}

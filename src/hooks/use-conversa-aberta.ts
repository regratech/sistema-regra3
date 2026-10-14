// As leituras da conversa aberta: a conversa (o contato) e as mensagens.
//
// A conversa e o painel do contato usam as mesmas: com a mesma chave, o React
// Query faz uma consulta só e os dois enxergam o mesmo dado (o painel conta as
// mensagens já carregadas, sem pedir outra coisa ao banco).
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  buscarConversa, chavesConversas, listarMensagens, proximaPaginaDeMensagens, type CursorDeMensagens,
} from '@/lib/conversas';

export function useConversa(empresa: string, conversaId: string) {
  return useQuery({
    queryKey: chavesConversas.conversa(empresa, conversaId),
    queryFn: () => buscarConversa(conversaId),
  });
}

/** De 50 em 50, da mais nova para a mais antiga (quem mostra inverte). */
export function useMensagensDaConversa(empresa: string, conversaId: string) {
  return useInfiniteQuery({
    queryKey: chavesConversas.mensagens(empresa, conversaId),
    queryFn: ({ pageParam }) => listarMensagens(conversaId, { antesDe: pageParam }),
    initialPageParam: null as CursorDeMensagens | null,
    getNextPageParam: (ultima) => proximaPaginaDeMensagens(ultima) ?? null,
  });
}

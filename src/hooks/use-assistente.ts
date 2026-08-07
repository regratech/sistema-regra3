// Consultas do assistente de suporte (React Query).
// O stream da resposta NÃO passa por aqui: ele é estado local do widget, porque
// muda a cada token e invalidaria o cache dezenas de vezes por resposta.
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { useIsAdmin } from '@/hooks/use-is-admin';
import {
  listarMensagens, ultimaConversa, meusTickets, listarTicketsAdmin,
} from '@/lib/assistente';

/**
 * Conversa em que o widget reabre.
 *
 * Só consulta depois que o painel abre: quem nunca usa o assistente não paga
 * uma query em toda tela logada — e o app não quebra se o front subir antes da
 * migration ter sido aplicada.
 */
export function useUltimaConversa(ativo: boolean) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['assistente-ultima-conversa', user?.id],
    enabled: !!user && ativo,
    staleTime: Infinity, // depois da primeira resposta quem manda é o estado local
    queryFn: ultimaConversa,
  });
}

export function useMensagens(conversaId: string | null) {
  return useQuery({
    queryKey: ['assistente-mensagens', conversaId],
    enabled: !!conversaId,
    staleTime: 30_000,
    queryFn: () => listarMensagens(conversaId!),
  });
}

export function useMeusTickets(ativo: boolean) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['meus-tickets', user?.id],
    enabled: !!user && ativo,
    staleTime: 30_000,
    queryFn: meusTickets,
  });
}

export function useTicketsAdmin() {
  const { isAdmin } = useIsAdmin();
  return useQuery({
    queryKey: ['tickets-admin'],
    enabled: isAdmin,
    staleTime: 30_000,
    queryFn: listarTicketsAdmin,
  });
}

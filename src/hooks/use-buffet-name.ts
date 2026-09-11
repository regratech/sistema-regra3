// Se o usuário logado for MEMBRO de um buffet, retorna o nome do buffet (dono).
// Se for o próprio dono (ou admin), retorna null.
//
// Só pergunta quando a resposta pode ser diferente de null: a RPC procura a
// linha do usuário em `members`, então para dono e admin ela sempre devolveria
// vazio. Era uma requisição em TODA sessão para alimentar um rótulo do menu
// que, para a maioria, nem aparece.
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { useMembership } from '@/hooks/use-membership';
import { cal } from '@/integrations/supabase/client';

export function useBuffetName(): string | null {
  const { user } = useAuth();
  const { isMember } = useMembership();
  const { data } = useQuery({
    queryKey: ['buffet-name', user?.id],
    enabled: !!user && isMember,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await cal().rpc('my_buffet_name' as any);
      if (error) return null;
      return (data as string | null) ?? null;
    },
  });
  return data ?? null;
}

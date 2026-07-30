// Se o usuário logado for MEMBRO de um buffet, retorna o nome do buffet (dono).
// Se for o próprio dono (ou admin), retorna null.
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { cal } from '@/integrations/supabase/client';

export function useBuffetName(): string | null {
  const { user } = useAuth();
  const { data } = useQuery({
    queryKey: ['buffet-name', user?.id],
    enabled: !!user,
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

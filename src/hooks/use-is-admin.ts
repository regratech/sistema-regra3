// Papel (admin/comum) via calendario.user_roles — com cache (React Query).
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { cal } from '@/integrations/supabase/client';

export function useIsAdmin(): { isAdmin: boolean; loading: boolean } {
  const { user } = useAuth();

  const { data, isLoading } = useQuery({
    queryKey: ['is-admin', user?.id],
    enabled: !!user,
    staleTime: 5 * 60_000, // papel muda raramente
    queryFn: async () => {
      const { data, error } = await cal()
        .from('user_roles')
        .select('role')
        .eq('user_id', user!.id)
        .eq('role', 'admin');
      if (error) throw error;
      return (data?.length ?? 0) > 0;
    },
  });

  return { isAdmin: !!data, loading: isLoading };
}

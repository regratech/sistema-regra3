// Papel (admin/comum) vem de calendario.user_roles do usuário logado.
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { cal } from '@/integrations/supabase/client';

export function useIsAdmin(): { isAdmin: boolean; loading: boolean } {
  const { user } = useAuth();
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    if (!user) {
      setIsAdmin(false);
      setLoading(false);
      return;
    }
    setLoading(true);
    cal()
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id)
      .eq('role', 'admin')
      .then(({ data }: { data: unknown[] | null }) => {
        if (!active) return;
        setIsAdmin((data?.length ?? 0) > 0);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  return { isAdmin, loading };
}

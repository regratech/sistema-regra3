// ⚠️ VERSÃO LOCAL (sem backend)
// O papel (admin/comum) vem do usuário de teste logado no AuthContext local.
import { useAuth } from '@/contexts/AuthContext';

export function useIsAdmin(): { isAdmin: boolean; loading: boolean } {
  const { user } = useAuth();
  return { isAdmin: user?.user_metadata?.role === 'admin', loading: false };
}

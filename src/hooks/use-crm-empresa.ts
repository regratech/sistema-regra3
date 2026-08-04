// Empresa do usuário logado e permissão base de escrita no CRM.
//
// Fica separado dos hooks de consulta (use-crm.ts) porque o contexto de escopo
// do admin depende deste hook — juntos, os dois arquivos formariam um ciclo.
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { useMembership } from './use-membership';
import { getMinhaEmpresa } from '@/lib/crm-store';

export function useCrm() {
  const { user } = useAuth();
  const { isMember, canEdit, loading: loadingMembro } = useMembership();

  const { data, isLoading, error } = useQuery({
    queryKey: ['crm', 'empresa', user?.id],
    enabled: !!user,
    staleTime: Infinity,
    queryFn: getMinhaEmpresa,
  });

  return {
    empresaId: data ?? null,
    // Dono e admin editam sempre; membro depende do papel (leitura só enxerga).
    podeEditar: !isMember || canEdit,
    loading: isLoading || loadingMembro,
    error,
  };
}

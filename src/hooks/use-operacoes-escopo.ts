// De qual BUFFET são as operações que estou vendo.
//
// Três situações, a mesma do calendário de campanhas:
// - dono: o próprio buffet;
// - membro: o buffet do dono (ele trabalha no calendário do dono);
// - admin: enxerga todos, então escolhe um no seletor — e a escolha é a mesma
//   de Ver Campanhas / Próximas Ações (localStorage compartilhado), para não
//   ter que reescolher a cada aba.
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useMembership } from '@/hooks/use-membership';
import { useAdminSelectedUser } from '@/hooks/use-admin-selected-user';
import { getAllOwners, type OwnerProfile } from '@/lib/supabase-store';

export interface OperacoesEscopo {
  isAdmin: boolean;
  /** Buffet em foco. null = admin ainda não escolheu ninguém. */
  buffetId: string | null;
  /** Lista de buffets para o seletor do admin. */
  owners: OwnerProfile[];
  adminUserId: string | null;
  setAdminUserId: (id: string | null) => void;
  /** true enquanto não dá para consultar (admin sem escolha ou membro carregando). */
  esperando: boolean;
}

export function useOperacoesEscopo(): OperacoesEscopo {
  const { user } = useAuth();
  const { isAdmin } = useIsAdmin();
  const { isMember, ownerId, loading: carregandoMembro } = useMembership();
  const [adminUserId, setAdminUserId] = useAdminSelectedUser();

  const { data: owners = [] } = useQuery({
    queryKey: ['admin-owners'], enabled: isAdmin, queryFn: getAllOwners,
  });

  const buffetId = isAdmin
    ? adminUserId
    : isMember
      ? ownerId
      : user?.id ?? null;

  return {
    isAdmin,
    buffetId,
    owners,
    adminUserId,
    setAdminUserId,
    esperando: isAdmin ? !adminUserId : (carregandoMembro || !buffetId),
  };
}

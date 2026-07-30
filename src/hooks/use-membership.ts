// Se o usuário logado for MEMBRO de um buffet, retorna o vínculo (dono + papel).
// Papéis: 'leitura' | 'editor' | 'admin_equipe'. Dono/admin => isMember=false.
// O RLS members_self_read permite o membro ler o próprio cadastro.
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { cal } from '@/integrations/supabase/client';

export type MemberRole = 'leitura' | 'editor' | 'admin_equipe';

export interface Membership {
  isMember: boolean;
  ownerId: string | null;
  name: string | null;   // nome do membro (usado para casar com o "responsável" das ações)
  role: MemberRole | null;
  canEdit: boolean;      // editor ou admin_equipe (tem algum poder de edição)
  isEditor: boolean;     // editor: edita SÓ as ações dele
  isTeamAdmin: boolean;  // admin_equipe: edita tudo do buffet (como o dono)
  loading: boolean;
}

export function useMembership(): Membership {
  const { user } = useAuth();

  const { data, isLoading } = useQuery({
    queryKey: ['membership', user?.id],
    enabled: !!user,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await cal()
        .from('members')
        .select('owner_id, name, permissions')
        .eq('member_user_id', user!.id)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const role = (((data as any).permissions?.role as MemberRole) || 'leitura') as MemberRole;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return { ownerId: (data as any).owner_id as string, name: (data as any).name as string, role };
    },
  });

  const role = data?.role ?? null;
  return {
    isMember: !!data,
    ownerId: data?.ownerId ?? null,
    name: data?.name ?? null,
    role,
    canEdit: role === 'editor' || role === 'admin_equipe',
    isEditor: role === 'editor',
    isTeamAdmin: role === 'admin_equipe',
    loading: isLoading,
  };
}

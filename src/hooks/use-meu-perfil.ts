// O nome e a foto de quem está logado, lidos da FONTE: calendario.profiles.
//
// Antes o menu lateral e o dono como responsável liam o `user_metadata` da
// sessão. Ele só muda na sessão de quem fez a troca: quando o admin edita o
// nome de alguém (ou a equipe edita o membro), o menu dessa pessoa continuava
// com o nome antigo até o token renovar. Nem recarregar a página resolvia
// (29/09/2026). O metadata agora é só a reserva enquanto a leitura não chega.
//
// A chave é a mesma de Meus dados, ['profile-me', uid]: salvar lá atualiza o
// menu na hora. O invalidarPessoas (src/lib/cadastro-sync.ts) alcança os dois.
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { cal } from '@/integrations/supabase/client';

export interface MeuPerfil {
  name: string | null;
  avatar_url: string | null;
}

export const chaveDoMeuPerfil = (userId: string | undefined) => ['profile-me', userId] as const;

export async function lerMeuPerfil(userId: string): Promise<MeuPerfil | null> {
  const { data, error } = await cal()
    .from('profiles').select('name, avatar_url').eq('user_id', userId).maybeSingle();
  // Falhou a leitura: a tela fica com a reserva do metadata, em vez de achar
  // que a pessoa não tem nome.
  if (error) throw error;
  const p = data as { name?: string | null; avatar_url?: string | null } | null;
  return p ? { name: p.name ?? null, avatar_url: p.avatar_url ?? null } : null;
}

export function useMeuPerfil() {
  const { user } = useAuth();
  const consulta = useQuery({
    queryKey: chaveDoMeuPerfil(user?.id),
    enabled: !!user,
    queryFn: () => lerMeuPerfil(user!.id),
  });

  const meta = (user?.user_metadata ?? {}) as { nome?: string; avatar_url?: string };
  const perfil = consulta.data;
  // `undefined` = ainda não chegou (ou falhou): vale o metadata. Com o perfil
  // lido, vale o perfil; o metadata só cobre o nome vazio.
  const chegou = perfil !== undefined;
  const falhou = !chegou && consulta.isError;
  const reserva = typeof meta.nome === 'string' ? meta.nome.trim() : '';
  const doEmail = user?.email?.split('@')[0] || '';
  // Enquanto a leitura não chega, só o nome do metadata serve de reserva. O
  // pedaço do e-mail entra só depois (perfil sem nome ou leitura que falhou):
  // antes, ele piscava no menu como se fosse o nome da pessoa.
  const nome = chegou
    ? (perfil?.name?.trim() || reserva || doEmail)
    : consulta.isLoading ? reserva : (reserva || doEmail);
  const avatarUrl = chegou ? (perfil?.avatar_url ?? null) : (meta.avatar_url ?? null);

  return { perfil, chegou, falhou, nome, avatarUrl, carregando: consulta.isLoading };
}

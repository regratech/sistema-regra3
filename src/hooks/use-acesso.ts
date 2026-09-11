// Funcionalidades liberadas para o usuário logado (grupo de acesso do buffet).
//
// O admin do sistema enxerga tudo. O usuário comum enxerga o que o grupo dele
// libera; membros de equipe herdam o grupo do dono (a RPC já resolve isso).
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import {
  comEmbutidas, getMeuAcesso, TODAS_AS_FUNCIONALIDADES, rotaInicial,
  type FuncionalidadeKey,
} from '@/lib/permissoes';

export interface AcessoAtual {
  /** Admin do sistema: passa por cima do grupo. */
  isAdmin: boolean;
  /** Nome do grupo que abre mais, para rótulo ("Organização 2026"). */
  grupo: string | null;
  /** Todos os grupos vigentes. Com produto = grupo, costumam ser vários. */
  grupos: Array<{ id: string; nome: string; slug: string; expira_em: string | null }>;
  /** O vencimento mais próximo, ou null se nada expira. */
  expiraEm: string | null;
  /** Dias até o vencimento mais próximo. null = nada a vencer. */
  diasParaVencer: number | null;
  funcionalidades: Set<FuncionalidadeKey>;
  /** Se a funcionalidade está liberada. Enquanto carrega, responde false. */
  pode: (key: FuncionalidadeKey) => boolean;
  /** Primeira tela que o usuário pode abrir (login e raiz do site). */
  rotaInicial: string;
  semNenhumAcesso: boolean;
  loading: boolean;
}

export function useAcesso(): AcessoAtual {
  const { user } = useAuth();

  const { data, isLoading, isError } = useQuery({
    queryKey: ['acesso', user?.id],
    enabled: !!user,
    staleTime: 5 * 60_000, // grupo muda raramente
    // Mais tentativas que o padrão: a primeira chamada pode sair antes de a
    // sessão estar restaurada, e insistir é melhor que barrar quem tem acesso.
    retry: 3,
    retryDelay: (tentativa) => Math.min(300 * 2 ** tentativa, 2_000),
    queryFn: getMeuAcesso,
  });

  const isAdmin = !!data?.admin;
  // `comEmbutidas`: Calendário traz as Próximas Ações junto, e Operações traz
  // as ações das operações — no grupo é uma marcação só.
  const funcionalidades = comEmbutidas(new Set<FuncionalidadeKey>(
    isAdmin ? TODAS_AS_FUNCIONALIDADES : (data?.funcionalidades ?? [])
  ));

  const expiraEm = data?.expira_em ?? null;
  // Arredondado para cima: faltando 6h e meia, ainda é "vence amanhã", não hoje.
  const diasParaVencer = expiraEm
    ? Math.ceil((new Date(expiraEm).getTime() - Date.now()) / 86_400_000)
    : null;

  return {
    isAdmin,
    grupo: data?.grupo ?? null,
    grupos: data?.grupos ?? [],
    expiraEm,
    diasParaVencer,
    funcionalidades,
    pode: (key) => funcionalidades.has(key),
    rotaInicial: rotaInicial(funcionalidades),
    semNenhumAcesso: !!data && funcionalidades.size === 0,
    // Sem resposta ainda (carregando ou tentando de novo) o app segura a
    // navegação em vez de concluir que a pessoa não tem acesso a nada.
    loading: isLoading || (!data && !isError),
  };
}

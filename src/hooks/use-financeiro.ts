// Escopo e leituras do módulo Financeiro.
//
// O Financeiro fica entre os dois modelos de isolamento do sistema:
//   - o dinheiro é da EMPRESA (`empresa_id`, schema public, como o CRM);
//   - os eventos que viram faturamento são do DONO do buffet
//     (`user_id`, calendario.operacoes).
//
// Por isso este hook devolve as duas chaves. Quem escolhe é o mesmo seletor de
// Operações e Calendário (`useAdminSelectedUser`, guardado em localStorage) —
// o admin não reescolhe o buffet a cada troca de módulo.
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useMembership } from '@/hooks/use-membership';
import { useAdminSelectedUser } from '@/hooks/use-admin-selected-user';
import { getAllOwners, type OwnerProfile } from '@/lib/supabase-store';
import { getOperacoes, getTodasAcoes } from '@/lib/operacoes-store';
import * as store from '@/lib/financeiro-store';
import { montarLancamentos } from '@/lib/financeiro';

export interface FinanceiroEscopo {
  isAdmin: boolean;
  /** Empresa dona do dinheiro. null enquanto não resolve (ou sem acesso). */
  empresaId: string | null;
  /** Dono do buffet — é por ele que se leem as operações. */
  donoUserId: string | null;
  owners: OwnerProfile[];
  adminUserId: string | null;
  setAdminUserId: (id: string | null) => void;
  podeEditar: boolean;
  /** true enquanto não dá para consultar (admin sem escolha, ou carregando). */
  esperando: boolean;
  /**
   * Admin escolheu um buffet que ainda não tem empresa no ERP — o aluno nunca
   * abriu CRM nem Financeiro. Sem isto a tela abriria vazia como se o buffet
   * simplesmente não tivesse lançado nada.
   */
  buffetSemFinanceiro: boolean;
  erro: unknown;
}

export function useFinanceiroEscopo(): FinanceiroEscopo {
  const { user } = useAuth();
  const { isAdmin } = useIsAdmin();
  const { isMember, canEdit, ownerId, loading: carregandoMembro } = useMembership();
  const [adminUserId, setAdminUserId] = useAdminSelectedUser();

  const { data: owners = [] } = useQuery({
    queryKey: ['admin-owners'], enabled: isAdmin, queryFn: getAllOwners,
  });

  const donoUserId = isAdmin ? adminUserId : isMember ? ownerId : user?.id ?? null;

  // Usuário comum: a RPC provisiona a empresa e semeia o catálogo do método na
  // primeira visita. Admin: resolve a empresa do buffet escolhido no seletor.
  const proprio = useQuery({
    queryKey: ['fin', 'empresa', user?.id],
    enabled: !!user && !isAdmin,
    staleTime: Infinity,
    queryFn: store.getMinhaEmpresaFinanceiro,
  });
  const doAdmin = useQuery({
    queryKey: ['fin', 'empresa-do-buffet', adminUserId],
    enabled: isAdmin && !!adminUserId,
    staleTime: 5 * 60_000,
    queryFn: () => store.getEmpresaDoBuffet(adminUserId!),
  });

  const empresaId = (isAdmin ? doAdmin.data : proprio.data) ?? null;
  const carregando = isAdmin ? doAdmin.isLoading : proprio.isLoading;

  return {
    isAdmin,
    empresaId,
    donoUserId,
    owners,
    adminUserId,
    setAdminUserId,
    // Admin corrige o financeiro dos alunos (o RLS libera); o usuário comum
    // depende do papel dele na equipe.
    podeEditar: isAdmin ? true : !isMember || canEdit,
    esperando: isAdmin
      ? !adminUserId || carregando
      : carregandoMembro || carregando || !empresaId,
    buffetSemFinanceiro: isAdmin && !!adminUserId && !carregando && !empresaId,
    erro: isAdmin ? doAdmin.error : proprio.error,
  };
}

// ── Leituras ───────────────────────────────────────────────────────────────
// Todas amarradas ao `empresaId`: sem ele o RLS não enxerga nada e as listas
// voltariam vazias sem erro — o que na tela pareceria "não tem nada cadastrado".

export function useCategorias(empresaId: string | null) {
  return useQuery({
    queryKey: ['fin', 'categorias', empresaId],
    enabled: !!empresaId,
    queryFn: () => store.listarCategorias(empresaId),
  });
}

export function useItensCusto(empresaId: string | null) {
  return useQuery({
    queryKey: ['fin', 'itens', empresaId],
    enabled: !!empresaId,
    queryFn: () => store.listarItens(empresaId),
  });
}

export function useCustos(empresaId: string | null) {
  return useQuery({
    queryKey: ['fin', 'custos', empresaId],
    enabled: !!empresaId,
    queryFn: () => store.listarCustos(empresaId),
  });
}

/**
 * A folha de todos os meses, já indexada.
 *
 * Sem recorte de mês de propósito: trinta contas por doze meses são ~360 linhas
 * por ano de buffet, e ter o ano inteiro em mãos é o que permite ao "puxar"
 * enxergar o mês anterior e à linha do tempo mostrar a variação real sem uma
 * consulta por mês.
 */
export function useLancamentos(empresaId: string | null) {
  return useQuery({
    queryKey: ['fin', 'custo-mes', empresaId],
    enabled: !!empresaId,
    queryFn: () => store.listarLancamentos(empresaId),
    select: montarLancamentos,
  });
}

export function useConfigFinanceiro(empresaId: string | null) {
  return useQuery({
    queryKey: ['fin', 'config', empresaId],
    enabled: !!empresaId,
    queryFn: () => store.getConfig(empresaId!),
  });
}

export function useReceitas(empresaId: string | null) {
  return useQuery({
    queryKey: ['fin', 'receitas', empresaId],
    enabled: !!empresaId,
    queryFn: () => store.listarReceitas(empresaId),
  });
}

/** Operações do buffet — a origem automática do faturamento. */
export function useOperacoesDoBuffet(donoUserId: string | null) {
  return useQuery({
    queryKey: ['operacoes', donoUserId],
    enabled: !!donoUserId,
    queryFn: () => getOperacoes(donoUserId),
  });
}

/** Ações das operações — é delas que sai "o checklist deste evento acabou". */
export function useAcoesDoBuffet(donoUserId: string | null) {
  return useQuery({
    queryKey: ['operacao-acoes-todas', donoUserId],
    enabled: !!donoUserId,
    queryFn: () => getTodasAcoes(donoUserId),
  });
}

// Quem vê o botão de excluir cliente.
//
// Decisão do dono (28/09/2026): excluem o dono do buffet, o admin da equipe e o
// admin do sistema. Vendedor (papel "editor") continua criando e editando, mas
// não exclui. A palavra final é do banco (public.crm_cliente_excluir confere de
// novo); aqui é só para não oferecer o botão a quem vai ouvir um "não".
import { useMembership } from './use-membership';
import { useEscopo } from '@/contexts/CrmEscopoContext';

/** A regra pura, para testar sem montar a tela. */
export function podeExcluirCliente(p: {
  isAdmin: boolean;
  podeEditar: boolean;
  /** Tem vínculo de membro com algum buffet (dono e admin não têm). */
  isMember: boolean;
  isTeamAdmin: boolean;
}): boolean {
  if (p.isAdmin) return true;
  // Quem não é membro de equipe é o dono do próprio buffet (ver use-membership).
  return p.podeEditar && (!p.isMember || p.isTeamAdmin);
}

export function usePodeExcluirCliente(): boolean {
  const { isAdmin, podeEditar } = useEscopo();
  const { isMember, isTeamAdmin, loading } = useMembership();
  // Enquanto o vínculo carrega, todo mundo parece dono: o botão espera.
  if (loading) return false;
  return podeExcluirCliente({ isAdmin, podeEditar, isMember, isTeamAdmin });
}

// Papel (admin/comum) do usuário logado.
//
// NÃO faz consulta própria: lê do mesmo cache de `useAcesso`, que já chama a
// RPC `meu_acesso()` — e essa RPC já devolve o campo `admin` (é o mesmo
// `has_role(auth.uid(),'admin')` que a tabela `user_roles` responderia).
//
// Antes eram duas requisições dizendo a mesma coisa, e a de `user_roles`
// saía em TODA tela do app (o hook é usado em 18 arquivos). Pior: várias
// telas têm consultas com `enabled: isAdmin`, então elas ficavam presas atrás
// desse round-trip — a tela em branco esperando uma resposta que já estava
// vindo por outro caminho.
import { useAcesso } from '@/hooks/use-acesso';

export function useIsAdmin(): { isAdmin: boolean; loading: boolean } {
  const { isAdmin, loading } = useAcesso();
  return { isAdmin, loading };
}

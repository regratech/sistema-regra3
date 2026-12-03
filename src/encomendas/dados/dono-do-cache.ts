// De quem são os dados das Encomendas guardados nesta aba. As chaves das consultas não têm a conta nem a loja, e a mesma
// aba pode trocar de conta ou de loja sem recarregar: sem isto, quem entrasse em seguida veria (e os formulários das
// Configurações gravariam) o que foi lido para a conta anterior. O dono é a conta e o ID da loja: mudar o nome ou o link
// da loja não troca o dono e não apaga nada.
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { useEntradaNasEncomendas } from './api';

const donos = new WeakMap<QueryClient, string>();
const ouvintes = new Set<() => void>();
const assinar = (avisar: () => void) => {
  ouvintes.add(avisar);
  return () => void ouvintes.delete(avisar);
};

/**
 * Tira do cache o que foi lido das Encomendas, também o que ainda está sendo lido (a resposta atrasada não entra). Ficam a
 * entrada da conta de agora (a chave dela tem a conta) e as consultas de Admin, que não são de loja nenhuma.
 */
function tirarOsDados(consultas: QueryClient, usuarioId: string | undefined) {
  consultas.removeQueries({
    queryKey: ['encomendas'],
    predicate: ({ queryKey: [, parte, conta] }) => parte !== 'admin' && !(parte === 'entrada' && usuarioId !== undefined && conta === usuarioId),
  });
}

function trocarDono(consultas: QueryClient, usuarioId: string | undefined, dono: string | undefined) {
  // o layout e o sino chamam juntos: só o primeiro limpa
  if (donos.get(consultas) === dono) return;
  tirarOsDados(consultas, usuarioId);
  if (dono === undefined) donos.delete(consultas);
  else donos.set(consultas, dono);
  ouvintes.forEach((avisar) => avisar());
}

/**
 * Os dados guardados já são só da conta e da loja da entrada? Enquanto `false`, quem usa não mostra nenhuma tela nem dado
 * das Encomendas: o que era de outro dono sai antes de a próxima pintura. Para o que fica por fora das telas: o
 * LayoutDasEncomendas e o sino do cabeçalho.
 */
export function useCacheDestaLoja(): boolean {
  const consultas = useQueryClient();
  const usuarioId = useAuth().user?.id;
  const lojaId = useEntradaNasEncomendas().data?.loja?.id;
  const dono = usuarioId && lojaId ? `${usuarioId} ${lojaId}` : undefined;
  const guardado = useSyncExternalStore(assinar, () => donos.get(consultas));
  useLayoutEffect(() => {
    if (dono !== undefined && guardado !== dono) trocarDono(consultas, usuarioId, dono);
  }, [consultas, usuarioId, dono, guardado]);
  return dono !== undefined && guardado === dono;
}

/**
 * De quem são os dados guardados agora (a conta e a loja). Para a resposta de uma gravação que vai direto para o cache: quem
 * guarda compara com o dono de quando a tela abriu, porque a resposta pode chegar depois de a conta ou a loja trocar.
 */
export const donoDoCache = (consultas: QueryClient): string | undefined => donos.get(consultas);

/** Saiu ou trocou de conta: os dados da anterior não ficam na memória da aba. Montado uma vez, no app inteiro. */
export function useEsquecerAsEncomendasAoSair(): void {
  const consultas = useQueryClient();
  const usuarioId = useAuth().user?.id;
  const anterior = useRef(usuarioId);
  useEffect(() => {
    const saiu = anterior.current;
    anterior.current = usuarioId;
    if (saiu === undefined || saiu === usuarioId) return;
    if (donos.get(consultas)?.startsWith(`${saiu} `)) trocarDono(consultas, usuarioId, undefined);
    else if (usuarioId === undefined) tirarOsDados(consultas, undefined);
  }, [consultas, usuarioId]);
}

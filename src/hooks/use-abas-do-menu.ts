// TEXTO NOVO: as abas do menu que o admin ligou ou desligou (tabela `menu_aba`).
// A tabela é pequena e vale para todo mundo: lê tudo de uma vez. Erro de leitura
// não derruba o menu: enquanto carrega ou se a leitura falhar, cada aba segue o
// padrão do código; a leitura tenta de novo e `erro` avisa a tela do admin.
// A última leitura boa fica guardada no navegador e serve de ponto de partida
// (placeholder) até a leitura de verdade chegar, para o menu não piscar com os
// padrões depois que o admin troca as abas.
import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/integrations/supabase/client';
import type { EstadoDaAba } from '@/lib/menu';

export const CHAVE_DAS_ABAS = ['menu', 'abas'] as const;
export const CHAVE_NO_NAVEGADOR = 'regra3.menu.abas';
const SEM_ABAS: Map<string, EstadoDaAba> = new Map();

// O armazenamento pode não existir (janela privada, dados bloqueados): nunca lança.
function lerGuardadas(): EstadoDaAba[] | undefined {
  try {
    const texto = window.localStorage.getItem(CHAVE_NO_NAVEGADOR);
    if (!texto) return undefined;
    const lista: unknown = JSON.parse(texto);
    return Array.isArray(lista) ? (lista as EstadoDaAba[]) : undefined;
  } catch {
    return undefined;
  }
}

function guardar(linhas: EstadoDaAba[]) {
  try { window.localStorage.setItem(CHAVE_NO_NAVEGADOR, JSON.stringify(linhas)); } catch { /* sem armazenamento: segue sem */ }
}

async function lerAbas(): Promise<EstadoDaAba[]> {
  const { data, error } = await db().from('menu_aba').select('href, ligada, atualizado_em');
  if (error) throw error;
  const linhas = (data ?? []) as EstadoDaAba[];
  guardar(linhas);
  return linhas;
}

export interface AbasDoMenu {
  estados: Map<string, EstadoDaAba>;
  /** Ainda sem a leitura de verdade (o que veio do navegador não conta). */
  carregando: boolean;
  /** A leitura falhou mesmo depois das novas tentativas. */
  erro: boolean;
}

export function useAbasDoMenu(): AbasDoMenu {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: CHAVE_DAS_ABAS,
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
    // Como em use-acesso: a primeira chamada pode sair antes de a sessão estar restaurada.
    retry: 3,
    retryDelay: (tentativa) => Math.min(300 * 2 ** tentativa, 2_000),
    placeholderData: () => lerGuardadas(),
    queryFn: lerAbas,
  });
  // Leitura falhou: o menu usa a última leitura boa guardada (se houver); sem ela, os padrões.
  // A tela do admin não trata essa cópia como real: `erro` fica true e ela trava.
  const linhas = q.data ?? (q.isError ? lerGuardadas() : undefined);
  // Memoizado: quem usa o mapa em dependências de efeito/memo não recalcula à toa.
  const estados = useMemo(() => (linhas ? new Map(linhas.map((l) => [l.href, l])) : SEM_ABAS), [linhas]);
  return { estados, carregando: !!user && (q.isLoading || q.isPlaceholderData), erro: q.isError };
}

// TEXTO NOVO: a tabela ainda não existe no banco (a migração não foi aplicada).
const TABELA_AUSENTE = 'As abas do menu ainda não estão prontas no banco.';

export function mensagemDeErroDaAba(e: unknown): string {
  const o = (e ?? {}) as { code?: string; message?: string };
  if (o.code === 'PGRST205' || o.code === '42P01' || /could not find the table/i.test(o.message ?? '')) return TABELA_AUSENTE;
  return o.message || 'Não deu para salvar a aba.'; // TEXTO NOVO
}

export function useLigarAba(): UseMutationResult<void, Error, { href: string; ligada: boolean }> {
  const qc = useQueryClient();
  return useMutation<void, Error, { href: string; ligada: boolean }>({
    mutationFn: async ({ href, ligada }) => {
      const { error } = await db().from('menu_aba').upsert({ href, ligada }, { onConflict: 'href' });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: CHAVE_DAS_ABAS }),
    // Falha nunca fica muda, mesmo que quem chamou não trate.
    onError: (e) => { toast.error(mensagemDeErroDaAba(e)); },
  });
}

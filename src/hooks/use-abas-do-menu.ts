// TEXTO NOVO: as abas do menu que o admin ligou ou desligou (tabela `menu_aba`).
// A tabela é pequena e vale para todo mundo: lê tudo de uma vez. Erro de leitura
// nunca chega na tela: sem linhas, cada aba segue o padrão do código.
import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/integrations/supabase/client';
import type { EstadoDaAba } from '@/lib/menu';

export const CHAVE_DAS_ABAS = ['menu', 'abas'] as const;
const SEM_ABAS: Map<string, EstadoDaAba> = new Map();

async function lerAbas(): Promise<EstadoDaAba[]> {
  try {
    const { data, error } = await db().from('menu_aba').select('href, ligada, atualizado_em');
    if (error) return [];
    return (data ?? []) as EstadoDaAba[];
  } catch {
    return [];
  }
}

export function useAbasDoMenu(): { estados: Map<string, EstadoDaAba>; carregando: boolean } {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: CHAVE_DAS_ABAS,
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
    queryFn: lerAbas,
  });
  const linhas = q.data;
  // Memoizado: quem usa o mapa em dependências de efeito/memo não recalcula à toa.
  const estados = useMemo(() => (linhas ? new Map(linhas.map((l) => [l.href, l])) : SEM_ABAS), [linhas]);
  return { estados, carregando: !!user && q.isLoading };
}

export function useLigarAba(): UseMutationResult<void, Error, { href: string; ligada: boolean }> {
  const qc = useQueryClient();
  return useMutation<void, Error, { href: string; ligada: boolean }>({
    mutationFn: async ({ href, ligada }) => {
      const { error } = await db().from('menu_aba').upsert({ href, ligada }, { onConflict: 'href' });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: CHAVE_DAS_ABAS }),
  });
}

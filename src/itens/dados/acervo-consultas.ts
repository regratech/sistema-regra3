// Consultas (TanStack Query) do acervo de materiais. O escopo é o do módulo Produtos:
// o admin cuida da biblioteca (`empresaId` null), o buffet, dos próprios materiais.
import { useMemo } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ProdutosEscopo } from '@/hooks/use-produtos';
import type { DadosDoAcervo, ItemDeAcervo } from '@/itens/dominio/acervo';
import { excluirAcervo, listarAcervo, salvarAcervo, urlsDasFotos } from './acervo-store';

export const chavesDoAcervo = {
  itens: (dono: string) => ['acervo', dono] as const,
  fotos: (dono: string) => ['acervo', 'fotos', dono] as const,
};

/** Dono da lista na chave do cache: o buffet, ou a biblioteca da Regra 3. */
const donoDe = (escopo: ProdutosEscopo) => escopo.empresaId ?? 'regra3';

const SEM_FOTOS = new Map<string, string>();
const UMA_HORA = 60 * 60 * 1000;

export function useAcervo(escopo: ProdutosEscopo) {
  return useQuery<ItemDeAcervo[]>({
    queryKey: chavesDoAcervo.itens(donoDe(escopo)),
    enabled: escopo.pronto,
    queryFn: () => listarAcervo(escopo.empresaId),
  });
}

/** Link assinado de cada foto, por caminho. Os links valem 2 h; o cache vale 1 h, então nunca serve um vencido. */
export function useFotosDoAcervo(escopo: ProdutosEscopo, itens: ItemDeAcervo[]): Map<string, string> {
  const caminhos = useMemo(
    () => [...new Set(itens.map((i) => i.foto_caminho).filter((c): c is string => !!c))].sort(),
    [itens],
  );
  const q = useQuery<Map<string, string>>({
    // Os caminhos entram na chave: foto nova ou trocada pede link novo.
    queryKey: [...chavesDoAcervo.fotos(donoDe(escopo)), caminhos],
    enabled: escopo.pronto && caminhos.length > 0,
    staleTime: UMA_HORA,
    refetchInterval: UMA_HORA, // aba esquecida aberta: renova antes de os links (2 h) vencerem
    placeholderData: keepPreviousData, // a chave muda ao salvar uma foto: as miniaturas não piscam
    queryFn: () => urlsDasFotos(caminhos),
  });
  return q.data ?? SEM_FOTOS;
}

export function useSalvarAcervo(escopo: ProdutosEscopo) {
  const qc = useQueryClient();
  return useMutation<ItemDeAcervo, Error, DadosDoAcervo>({
    mutationFn: salvarAcervo,
    onSuccess: () => qc.invalidateQueries({ queryKey: chavesDoAcervo.itens(donoDe(escopo)) }),
  });
}

export function useExcluirAcervo(escopo: ProdutosEscopo) {
  const qc = useQueryClient();
  return useMutation<void, Error, ItemDeAcervo>({
    mutationFn: excluirAcervo,
    onSuccess: () => qc.invalidateQueries({ queryKey: chavesDoAcervo.itens(donoDe(escopo)) }),
  });
}

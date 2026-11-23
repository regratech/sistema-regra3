// Consultas (TanStack Query) dos itens comprados. O escopo é o do módulo Produtos:
// o admin cuida da biblioteca (`empresaId` null), o buffet, dos próprios itens.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ProdutosEscopo } from '@/hooks/use-produtos';
import type { DadosDoItem, ItemComprado, TipoDeItem } from '@/itens/dominio/itens';
import {
  desligarFornecedor, ligarFornecedor, listarItens, listarLigacoes, salvarItem, tornarPreferencial,
  type LigacaoComFornecedor,
} from './store';

export const chavesDosItens = {
  itens: (tipo: TipoDeItem, dono: string) => ['itens', tipo, dono] as const,
  ligacoes: (dono: string) => ['itens', 'ligacoes', dono] as const,
};

/** Dono da lista na chave do cache: o buffet, ou a biblioteca da Regra 3. */
const donoDe = (escopo: ProdutosEscopo) => escopo.empresaId ?? 'regra3';

export function useItens(escopo: ProdutosEscopo, tipo: TipoDeItem) {
  return useQuery<ItemComprado[]>({
    queryKey: chavesDosItens.itens(tipo, donoDe(escopo)),
    enabled: escopo.pronto,
    queryFn: () => listarItens(tipo, escopo.empresaId),
  });
}

/** Desligada para o admin: a biblioteca não tem fornecedores. */
export function useLigacoes(escopo: ProdutosEscopo) {
  const empresaId = escopo.empresaId;
  return useQuery<LigacaoComFornecedor[]>({
    queryKey: chavesDosItens.ligacoes(donoDe(escopo)),
    enabled: escopo.pronto && empresaId != null,
    queryFn: () => listarLigacoes(empresaId as string),
  });
}

export function useSalvarItem(escopo: ProdutosEscopo, tipo: TipoDeItem) {
  const qc = useQueryClient();
  return useMutation<ItemComprado, Error, DadosDoItem>({
    mutationFn: salvarItem,
    onSuccess: () => qc.invalidateQueries({ queryKey: chavesDosItens.itens(tipo, donoDe(escopo)) }),
  });
}

type NovaLigacao = Parameters<typeof ligarFornecedor>[0];

/**
 * As três mudanças de fornecedor refazem a busca das ligações SEMPRE, também
 * no erro: `tornarPreferencial` faz dois updates, e se o segundo falha o banco
 * fica diferente do que a tela mostra.
 */
function useMudarLigacao<V>(escopo: ProdutosEscopo, mudar: (v: V) => Promise<void>) {
  const qc = useQueryClient();
  return useMutation<void, Error, V>({
    mutationFn: mudar,
    onSettled: () => qc.invalidateQueries({ queryKey: chavesDosItens.ligacoes(donoDe(escopo)) }),
  });
}

export const useLigarFornecedor = (escopo: ProdutosEscopo) =>
  useMudarLigacao<NovaLigacao>(escopo, ligarFornecedor);

export const useDesligarFornecedor = (escopo: ProdutosEscopo) =>
  useMudarLigacao<string>(escopo, desligarFornecedor);

export const useTornarPreferencial = (escopo: ProdutosEscopo) =>
  useMudarLigacao<{ itemId: string; ligacaoId: string }>(escopo, (v) => tornarPreferencial(v.itemId, v.ligacaoId));

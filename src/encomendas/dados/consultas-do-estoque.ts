// As consultas do estoque que a Produção não usa: as movimentações e o cadastro junto (insumos, preparos e receitas).
// As mesmas de dados/consultas-estoque.ts das Encomendas; a leitura de insumos, preparos e receitas e o `invalidarEstoque`
// já estão em consultas-da-producao.ts.
import { useQuery } from '@tanstack/react-query';
import type { AlvoDoEstoque, Movimentacao } from '@/encomendas/dominio/estoque';
import type { Cadastro } from '@/encomendas/dominio/fichas';
import { useInsumos, usePreparos, useReceitas } from './consultas-da-producao';
import { chamarRepositorio, chavesDasEncomendas } from './repositorio';

/** As movimentações do estoque, a mais nova primeiro: todas, ou só as de um insumo ou preparo. */
export function useMovimentacoes(filtro?: { alvo: AlvoDoEstoque; alvoId: string }, ligada = true) {
  return useQuery({
    queryKey: [...chavesDasEncomendas.movimentacoes, filtro?.alvo ?? 'tudo', filtro?.alvoId ?? 'tudo'],
    queryFn: () => chamarRepositorio<Movimentacao[]>('estoque', 'movimentacoes', filtro),
    enabled: ligada,
  });
}

/** Insumos, preparos prontos e receitas juntos: o que as contas das receitas novas pedem (`calcularFicha`). */
export function useCadastro(): { cadastro: Cadastro | undefined; carregando: boolean; erro: boolean } {
  const insumos = useInsumos();
  const preparos = usePreparos();
  const receitas = useReceitas();
  const cadastro = insumos.data && preparos.data && receitas.data ? { insumos: insumos.data, preparos: preparos.data, receitas: receitas.data } : undefined;
  return { cadastro, carregando: insumos.isLoading || preparos.isLoading || receitas.isLoading, erro: insumos.isError || preparos.isError || receitas.isError };
}

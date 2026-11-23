import { useInsumos, usePreparos, useReceitas } from '@/encomendas/dados/consultas-da-producao';
import type { Cadastro } from '@/encomendas/dominio/fichas';

/** Insumos, preparos prontos e receitas juntos: o que as contas das receitas novas pedem (o `useCadastro` da origem). */
export function useCadastro(): { cadastro: Cadastro | undefined; carregando: boolean; erro: boolean } {
  const insumos = useInsumos();
  const preparos = usePreparos();
  const receitas = useReceitas();
  const cadastro = insumos.data && preparos.data && receitas.data ? { insumos: insumos.data, preparos: preparos.data, receitas: receitas.data } : undefined;
  return { cadastro, carregando: insumos.isLoading || preparos.isLoading || receitas.isLoading, erro: insumos.isError || preparos.isError || receitas.isError };
}

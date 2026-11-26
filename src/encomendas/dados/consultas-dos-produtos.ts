// As consultas das telas de Produtos e Embalagens: as mesmas das Encomendas (dados/consultas.ts), chamando o
// repositório do servidor e com as chaves de chavesDasEncomendas. useProdutos, usePrecos e useReceitas estão em
// consultas-da-producao.ts; useConfiguracao, em telas/pedido/dados.ts.
import { useQuery, type QueryClient } from '@tanstack/react-query';
import type { IconesDasCategorias } from '@/encomendas/dominio/icones-das-categorias';
import type { Embalagem, Fornecedor } from '@/encomendas/dominio/produtos';
import { chamarRepositorio, chavesDasEncomendas } from './repositorio';

export function useEmbalagens(opcoes: { enabled?: boolean } = {}) {
  return useQuery({ ...opcoes, queryKey: chavesDasEncomendas.embalagens, queryFn: () => chamarRepositorio<Embalagem[]>('embalagens', 'listar') });
}

export function useFornecedores() {
  return useQuery({ queryKey: chavesDasEncomendas.fornecedores, queryFn: () => chamarRepositorio<Fornecedor[]>('fornecedores', 'listar') });
}

/** As categorias da vitrine do buffet, na ordem da lista (sem nada guardado, as de fábrica). */
export function useCategorias() {
  return useQuery({ queryKey: chavesDasEncomendas.categorias, queryFn: () => chamarRepositorio<string[]>('categorias', 'listar') });
}

/** O ícone de cada categoria da vitrine; `invalidarCategorias` refaz junto (a chave começa pela das categorias). */
export function useIconesDasCategorias() {
  return useQuery({
    queryKey: chavesDasEncomendas.iconesDasCategorias,
    queryFn: () => chamarRepositorio<IconesDasCategorias>('categorias', 'icones'),
  });
}

/** Depois de mudar um preço de ingrediente ou uma receita: refaz receitas, preços e o custo dos produtos. */
export function invalidarCustos(consultas: QueryClient): void {
  // como na origem: não devolve a promessa (quem chama no onSuccess não espera a releitura)
  const c = chavesDasEncomendas;
  for (const chave of [c.precos, c.receitas, c.produtos]) void consultas.invalidateQueries({ queryKey: chave });
}

/** Depois de criar, renomear, excluir ou mover uma categoria: refaz a lista e os produtos e receitas (renomear e excluir trocam o nome neles). */
export function invalidarCategorias(consultas: QueryClient) {
  const c = chavesDasEncomendas;
  return Promise.all([c.categorias, c.produtos, c.receitas].map((chave) => consultas.invalidateQueries({ queryKey: chave })));
}

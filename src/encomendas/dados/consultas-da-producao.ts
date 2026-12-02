// As consultas da Produção, da Lista de compras e da Cozinha: as mesmas das Encomendas (dados/consultas.ts,
// consultas-cozinha.ts e consultas-estoque.ts), chamando o repositório do servidor e com as chaves de chavesDasEncomendas.
import { useQuery, type QueryClient } from '@tanstack/react-query';
import { custoDoProdutoNovo } from '@/encomendas/dominio/cadastro-de-produto';
import type { FaltasDaProducao, ItemDaLista } from '@/encomendas/dominio/compras';
import type { ComandaDaCozinha, TarefaNoQuadro } from '@/encomendas/dominio/cozinha';
import { custoDoProduto, origemDoCusto, type OrigemDoCusto, type TabelaDePrecos } from '@/encomendas/dominio/custos';
import type { Preparo, PreparoComCusto } from '@/encomendas/dominio/estoque';
import type { PlanoDeEvento } from '@/encomendas/dominio/evento';
import type { Insumo } from '@/encomendas/dominio/insumos';
import type { Produto, Receita } from '@/encomendas/dominio/produtos';
import type { MembroDaCozinha } from '@/encomendas/dominio/tarefas';
import { chamarRepositorio, chavesDasEncomendas } from './repositorio';

export type ProdutoComCusto = Produto & { origemDoCusto: OrigemDoCusto };

/**
 * Produtos com o custo em uso: o da planilha até um ingrediente usado pela receita ter preço editado; daí, o da receita.
 * O produto cadastrado à mão tira o custo da receita ligada (`custoDoProdutoNovo`), com os insumos e os preparos.
 */
export function useProdutos(opcoes: { enabled?: boolean } = {}) {
  return useQuery({
    ...opcoes,
    queryKey: chavesDasEncomendas.produtos,
    queryFn: async (): Promise<ProdutoComCusto[]> => {
      const [produtos, receitas, precos] = await Promise.all([
        chamarRepositorio<Produto[]>('produtos', 'listar'),
        chamarRepositorio<Receita[]>('receitas', 'listar'),
        chamarRepositorio<TabelaDePrecos>('precos', 'obter'),
      ]);
      const comReceitaNova = produtos.some((p) => p.criadoNoAdm);
      const [insumos, preparos] = comReceitaNova
        ? await Promise.all([chamarRepositorio<Insumo[]>('insumos', 'listar'), chamarRepositorio<Preparo[]>('preparos', 'listar')])
        : [[], []];
      return produtos.map((p) => {
        if (p.criadoNoAdm) return { ...p, custo: custoDoProdutoNovo(p, { insumos, preparos, receitas }), origemDoCusto: 'receita' as const };
        const receita = receitas.find((x) => x.id === p.receitaId);
        return { ...p, custo: custoDoProduto(p, receita, precos), origemDoCusto: origemDoCusto(p, receita, precos) };
      });
    },
  });
}

/** Preços de ingredientes editados (nome normalizado → preço/kg). */
export function usePrecos() {
  return useQuery({ queryKey: chavesDasEncomendas.precos, queryFn: () => chamarRepositorio<TabelaDePrecos>('precos', 'obter') });
}

/** As receitas (da planilha, com as edições guardadas). */
export function useReceitas() {
  return useQuery({ queryKey: chavesDasEncomendas.receitas, queryFn: () => chamarRepositorio<Receita[]>('receitas', 'listar') });
}

/** O cadastro de insumos, com o saldo de cada um. */
export function useInsumos() {
  return useQuery({ queryKey: chavesDasEncomendas.insumos, queryFn: () => chamarRepositorio<Insumo[]>('insumos', 'listar') });
}

/** Os preparos prontos, com o saldo e o custo em uso de cada um. */
export function usePreparos() {
  return useQuery({ queryKey: chavesDasEncomendas.preparos, queryFn: () => chamarRepositorio<PreparoComCusto[]>('preparos', 'listar') });
}

/** A lista de compras e as faltas marcadas em cada produção; Produção e Lista de compras invalidam as duas juntas. */
export function useListaDeCompras() {
  return useQuery({ queryKey: chavesDasEncomendas.listaDeCompras, queryFn: () => chamarRepositorio<ItemDaLista[]>('compras', 'listar') });
}
export function useFaltasDaProducao() {
  return useQuery({ queryKey: chavesDasEncomendas.faltas, queryFn: () => chamarRepositorio<FaltasDaProducao>('compras', 'faltas') });
}

/** As tarefas de produção, prontas para as telas (sem cliente, preço nem custo). Produção e Cozinha leem a mesma chave. */
export function useTarefas() {
  return useQuery({ queryKey: chavesDasEncomendas.tarefas, queryFn: () => chamarRepositorio<TarefaNoQuadro[]>('tarefas', 'listar') });
}

/**
 * As comandas da cozinha (os pedidos inteiros, sem valores). Com `atualizar`, relê sozinha de tempos em tempos: na
 * tela própria da cozinha, o pedido novo aparece sem ninguém recarregar.
 */
export function useComandas(atualizar = false) {
  return useQuery({
    queryKey: chavesDasEncomendas.comandas,
    queryFn: () => chamarRepositorio<ComandaDaCozinha[]>('tarefas', 'comandas'),
    ...(atualizar ? { refetchInterval: 30_000 } : {}),
  });
}

/** A equipe da cozinha. */
export function useEquipeDaCozinha() {
  return useQuery({ queryKey: chavesDasEncomendas.equipe, queryFn: () => chamarRepositorio<MembroDaCozinha[]>('equipeDaCozinha', 'listar') });
}

/** Os planos de evento antigos: só a leitura, para a Lista de compras dar nome às compras "Evento: <nome>". */
export function usePlanosDeEvento() {
  return useQuery({ queryKey: chavesDasEncomendas.planos, queryFn: () => chamarRepositorio<PlanoDeEvento[]>('planosDeEvento', 'listar') });
}

/** Depois de gravar uma compra ou uma falta: refaz a lista de compras e as faltas juntas. */
export function invalidarCompras(consultas: QueryClient) {
  const c = chavesDasEncomendas;
  return Promise.all([c.listaDeCompras, c.faltas].map((chave) => consultas.invalidateQueries({ queryKey: chave })));
}

/**
 * Depois de gravar um insumo, um preparo, uma receita, uma movimentação, uma importação ou uma entrada de compra: refaz
 * o estoque e tudo o que sai dele (o preço de um insumo muda o custo das receitas e dos produtos; o saldo muda os alertas
 * da lista de compras). Um ponto só, para nenhuma tela ficar com número velho.
 */
export function invalidarEstoque(consultas: QueryClient) {
  const c = chavesDasEncomendas;
  return Promise.all(
    [c.insumos, c.preparos, c.movimentacoes, c.listaDeCompras, c.precos, c.receitas, c.produtos].map((chave) => consultas.invalidateQueries({ queryKey: chave })),
  );
}

/**
 * Depois de qualquer mudança numa tarefa ou na equipe: refaz as tarefas, as comandas, a equipe e o estoque (iniciar,
 * concluir e cancelar lançam movimentações, que mudam saldos e alertas da lista de compras) e os pedidos (a cozinha
 * leva o pedido a "Pronto").
 */
export function invalidarTarefas(consultas: QueryClient) {
  const c = chavesDasEncomendas;
  return Promise.all([
    ...[c.tarefas, c.comandas, c.equipe, c.pedidos].map((chave) => consultas.invalidateQueries({ queryKey: chave })),
    invalidarEstoque(consultas),
  ]);
}

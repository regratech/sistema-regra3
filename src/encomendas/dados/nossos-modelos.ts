// "Modelos festa salva" no Regra+: o dados/nossos-modelos.ts das Encomendas, só o ramo da loja, pelas rotas próprias do
// servidor (`/api/nossos-modelos*` e `/api/produtos-festasalva/*`), com o token do Regra+. Os produtos entram e saem pelas
// rotas de "Produtos Festa salva" (o produto sempre com a receita); as receitas sozinhas têm rota própria. A gestão dos
// modelos (Oferecer, Eventos, Avisar as lojas) é da Administração geral e não vem para cá.
import { useQuery, type QueryClient } from '@tanstack/react-query';
import type { IconeDoEvento } from '@/encomendas/dominio/eventos-dos-modelos';
import type { ProdutoParaVer, ReceitaParaVer } from '@/encomendas/dominio/modelos-para-ver';
import { chamarEncomendas } from './api';

export interface ProdutoDosModelos {
  id: string;
  nome: string;
  categoria: string;
  /** Do evento Natal (o Regra 3 decide). */
  natal: boolean;
  /** O buffet já tem: "Já está no seu buffet". */
  noBuffet: boolean;
}
export interface ReceitaDosModelos {
  id: string;
  titulo: string;
  categoria: string;
  noBuffet: boolean;
}
/** Um evento de Modelos festa salva como a tela recebe. */
export interface EventoDosModelosNaTela {
  id: string;
  nome: string;
  inicio?: string;
  fim?: string;
  descricao?: string;
  /** O ícone (11/11/2026); sem ele, o calendário. */
  icone?: IconeDoEvento;
  produtos: string[];
}
export interface NossosModelos {
  produtos: ProdutoDosModelos[];
  receitas: ReceitaDosModelos[];
  /** Os eventos (11/11/2026), cada um com os ids dos produtos (só os da lista `produtos`). */
  eventos: EventoDosModelosNaTela[];
}

const BASE = '/api/nossos-modelos';
const lista = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const mandar = (caminho: string, corpo: unknown) =>
  chamarEncomendas<Record<string, unknown>>(caminho, { method: 'POST', body: JSON.stringify(corpo) });

export async function listarModelos(): Promise<NossosModelos> {
  const r = await chamarEncomendas<Record<string, unknown>>(BASE);
  return { produtos: lista(r.produtos), receitas: lista(r.receitas), eventos: lista(r.eventos) };
}

/** Os produtos com as receitas (a mesma cópia do botão "Produtos Festa salva"). */
export async function copiarProdutos(ids: string[]): Promise<void> {
  await mandar('/api/produtos-festasalva/importar', { ids });
}

/** Devolve os ids (no Regra 3) dos que ficaram por ter encomenda em aberto. */
export async function excluirProdutos(ids: string[]): Promise<{ mantidos: string[] }> {
  const r = await mandar('/api/produtos-festasalva/excluir', { ids });
  return { mantidos: lista((r.excluidos as { mantidos?: unknown } | undefined)?.mantidos) };
}

export async function copiarReceitas(ids: string[]): Promise<void> {
  await mandar(`${BASE}/receitas/copiar`, { ids });
}

/** O produto do Festa salva inteiro, só para ler (o que a loja ainda não copiou). */
export async function verProduto(id: string): Promise<ProdutoParaVer> {
  return (await chamarEncomendas<{ produto: ProdutoParaVer }>(`${BASE}/produtos/${encodeURIComponent(id)}`)).produto;
}

/** A receita do Festa salva inteira, só para ler. */
export async function verReceita(id: string): Promise<ReceitaParaVer> {
  return (await chamarEncomendas<{ receita: ReceitaParaVer }>(`${BASE}/receitas/${encodeURIComponent(id)}`)).receita;
}

/** O caminho de uma foto ou de um vídeo do produto do Festa salva, para `useArquivoProtegido`. */
export const caminhoDaMidiaDoModelo = (produtoId: string, midiaId: string) =>
  `${BASE}/midia/${encodeURIComponent(produtoId)}/${encodeURIComponent(midiaId)}`;

export const CHAVE_DOS_MODELOS = ['encomendas', 'nossos-modelos'] as const;
export const chaveDoModelo = (item: 'produto' | 'receita', id: string) => ['encomendas', 'modelo-do-festa-salva', item, id] as const;

export function useNossosModelos() {
  return useQuery({ queryKey: CHAVE_DOS_MODELOS, queryFn: listarModelos });
}

/** Onde a origem relê tudo (copiar, excluir ou atualizar um modelo mexe em Produtos, Receitas, Insumos e Embalagens): tudo das Encomendas, menos a entrada. */
export const relerAsEncomendas = (consultas: QueryClient): Promise<void> =>
  consultas.invalidateQueries({ queryKey: ['encomendas'], predicate: (q) => q.queryKey[1] !== 'entrada' });

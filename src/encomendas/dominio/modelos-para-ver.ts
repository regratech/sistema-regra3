/**
 * O produto e a receita do Festa salva na janela só de leitura (pedido da dona de 11/11/2026: abrir ao clicar o que a
 * loja ainda não copiou): o que o servidor manda, sem custo, preço de compra, margem nem embalagem do Regra 3.
 */
import type { VideoExterno } from '@/encomendas/dominio/video-externo';

/** Um ingrediente na janela só de leitura: o nome, a quantidade e a unidade (sem preço nem custo). */
export interface IngredienteParaVer {
  nome: string;
  /** `null`: em branco na planilha. */
  quantidade: number | null;
  unidade: string;
  descricao?: string;
}
/** Uma parte (preparo) de uma receita da planilha: os dados de produção, os ingredientes, o modo de preparo e as observações. */
export interface PreparoParaVer {
  nome: string;
  meta: { nome: string; valor: string }[];
  ingredientes: IngredienteParaVer[];
  passos: string[];
  observacoes: string[];
}
export interface ReceitaParaVer {
  id: string;
  titulo: string;
  categoria: string;
  descricao?: string;
  rendimento?: { quantidade: number; unidade: string };
  /** A receita nova (insumos e preparos prontos): os ingredientes e o passo a passo. */
  ingredientes?: IngredienteParaVer[];
  passos?: string[];
  /** A receita da planilha: as partes dela. */
  preparos?: PreparoParaVer[];
}
export interface ProdutoParaVer {
  id: string;
  nome: string;
  categoria: string;
  descricao?: string;
  pesoOuQuantidade?: string;
  servePessoas?: number;
  unidadeDeVenda: string;
  /** O preço de venda da vitrine do Regra 3 (o mesmo da lista de Produtos Festa salva). */
  preco: number | null;
  fotos: { id: string; tipo: string }[];
  videos: { id: string; tipo: string }[];
  videoExterno?: VideoExterno;
  receita?: ReceitaParaVer;
}

// Cópia dos dados da semente das Encomendas (produtos e receitas da planilha), só para os testes de domínio copiados.
import type { Produto, Receita } from '@/encomendas/dominio/produtos';
import produtos from './produtos.json';
import receitas from './receitas.json';

export const PRODUTOS_DA_PLANILHA = produtos as Produto[];
export const RECEITAS = receitas as unknown as Receita[];

import { BookOpen, CalendarHeart, Package } from 'lucide-react';
import type { EventoDosModelosNaTela, ProdutoDosModelos, ReceitaDosModelos } from '@/encomendas/dados/nossos-modelos';
import type { Produto, Receita } from '@/encomendas/dominio/produtos';
import { emFrase } from '@/encomendas/dominio/titulo';

// As regras e os textos de Modelos festa salva que não são componentes (adm/nossos-modelos.tsx, só o ramo da loja,
// adm/modelo-do-festa-salva.tsx e adm/produtos-festasalva.tsx da origem).

export type AbaDosModelos = 'produtos' | 'receitas' | 'eventos';
export const ABAS_DOS_MODELOS: { id: AbaDosModelos; titulo: string; icone: typeof Package }[] = [
  { id: 'produtos', titulo: 'Produtos', icone: Package },
  { id: 'receitas', titulo: 'Receitas', icone: BookOpen },
  { id: 'eventos', titulo: 'Eventos', icone: CalendarHeart },
];

/** O aviso antes de excluir (texto da dona, 05/11/2026). */
export const AVISO_DE_EXCLUIR = 'Excluir os produtos marcados do seu cardápio? As receitas e os insumos que só eles usam também saem.';
/** Quando algum dos marcados tem encomenda em aberto e fica (05/11/2026). */
export const AVISO_DE_ENCOMENDAS_EM_ABERTO = 'Alguns produtos têm encomendas em aberto e continuam no cardápio até serem entregues.';
export const NENHUM_EVENTO = 'Nenhum evento por enquanto.';

/** Um item da lista: o id no Regra 3, o nome (já em frase), a categoria e se a loja já tem. */
export interface ItemDosModelos {
  id: string;
  nome: string;
  categoria: string;
  noBuffet: boolean;
}
export const doProduto = (p: ProdutoDosModelos): ItemDosModelos => ({ id: p.id, nome: emFrase(p.nome), categoria: p.categoria, noBuffet: p.noBuffet });
export const daReceita = (r: ReceitaDosModelos): ItemDosModelos => ({ id: r.id, nome: emFrase(r.titulo), categoria: r.categoria, noBuffet: r.noBuffet });

/** As categorias na ordem em que aparecem na lista, cada uma com os seus itens. */
export function porCategoria<T extends { categoria: string }>(itens: T[]): { categoria: string; itens: T[] }[] {
  const categorias = [...new Set(itens.map((i) => i.categoria))];
  return categorias.map((categoria) => ({ categoria, itens: itens.filter((i) => i.categoria === categoria) }));
}

/** Os produtos do evento, na ordem da lista (os que a lista não tem ficam de fora). */
export function produtosDoEvento(e: EventoDosModelosNaTela, produtos: ProdutoDosModelos[]): ProdutoDosModelos[] {
  const ids = new Set(e.produtos);
  return produtos.filter((p) => ids.has(p.id));
}

/** O produto ou a receita a abrir (`AbrirModelo`). */
export interface ItemParaAbrir {
  item: 'produto' | 'receita';
  /** O id no Regra 3. */
  id: string;
  /** A loja já tem a cópia. */
  noBuffet: boolean;
}

/** A cópia da loja de um produto do Regra 3: pela marca `origemNoRegra3` ou, nas cópias antigas, pelo mesmo id. */
export const copiaDoProduto = <T extends Pick<Produto, 'id' | 'origemNoRegra3' | 'criadoNoAdm'>>(produtos: readonly T[], id: string): T | undefined =>
  produtos.find((p) => p.origemNoRegra3 === id) ?? produtos.find((p) => p.origemNoRegra3 === undefined && !p.criadoNoAdm && p.id === id);
/** A cópia da loja de uma receita do Regra 3: pela marca `origemNoRegra3` ou, nas cópias antigas, pelo mesmo id. */
export const copiaDaReceita = <T extends Pick<Receita, 'id' | 'origemNoRegra3'>>(receitas: readonly T[], id: string): T | undefined =>
  receitas.find((r) => r.origemNoRegra3 === id) ?? receitas.find((r) => r.origemNoRegra3 === undefined && r.id === id);

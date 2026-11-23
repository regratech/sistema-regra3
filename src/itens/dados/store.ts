// Acesso ao banco dos itens comprados (schema `public`, tabelas cad_item e cad_item_fornecedor).
//
// O RLS faz o recorte: o buffet lê a biblioteca da Regra 3 e os próprios itens;
// só o admin escreve na biblioteca. `empresaId` null = biblioteca.
import { db } from '@/integrations/supabase/client';
import type { DadosDoItem, ItemComprado, TipoDeItem } from '@/itens/dominio/itens';

/* eslint-disable @typescript-eslint/no-explicit-any */
// As tabelas cad_* não estão nos tipos gerados; o cast fica contido neste arquivo.
const t = (nome: string) => db().from(nome) as any;

const numeroOuNulo = (v: unknown): number | null => (v == null ? null : Number(v));

/** Linha do banco para o item do app: numeric chega como texto, null continua null. */
export function itemDoBanco(linha: Record<string, unknown>): ItemComprado {
  return {
    ...(linha as unknown as ItemComprado),
    fc: numeroOuNulo(linha.fc),
    preco_embalagem: numeroOuNulo(linha.preco_embalagem),
    quantidade_embalagem: Number(linha.quantidade_embalagem),
  };
}

/** Os itens de um tipo e de UM dono: o buffet (`empresaId`) ou a biblioteca (`null`). */
export async function listarItens(tipo: TipoDeItem, empresaId: string | null): Promise<ItemComprado[]> {
  const PAGINA = 1000;
  const todos: ItemComprado[] = [];
  for (let de = 0; ; de += PAGINA) {
    const base = t('cad_item').select('*').eq('tipo', tipo);
    const q = empresaId ? base.eq('empresa_id', empresaId) : base.is('empresa_id', null);
    // O desempate por id mantém a ordem estável entre as páginas.
    const { data, error } = await q.order('nome').order('id').range(de, de + PAGINA - 1);
    if (error) throw error;
    const linhas = (data ?? []) as Record<string, unknown>[];
    linhas.forEach((l) => todos.push(itemDoBanco(l)));
    if (linhas.length < PAGINA) return todos;
  }
}

/** Grava o item. Versão, origem e datas são do banco: nunca seguem daqui. */
export async function salvarItem(d: DadosDoItem): Promise<ItemComprado> {
  const { id, ...campos } = d;
  const q = id
    ? t('cad_item').update(campos).eq('id', id)
    : t('cad_item').insert(campos);
  const { data, error } = await q.select().single();
  if (error) throw error;
  return itemDoBanco(data);
}

export async function excluirItem(id: string): Promise<void> {
  const { error } = await t('cad_item').delete().eq('id', id);
  if (error) throw error;
}

export interface LigacaoComFornecedor {
  id: string;
  item_id: string;
  fornecedor_id: string;
  preco: number | null;
  unidade: string | null;
  preferencial: boolean;
  atualizado_em: string;
}

/** As ligações de item e fornecedor do buffet. */
export async function listarLigacoes(empresaId: string): Promise<LigacaoComFornecedor[]> {
  const PAGINA = 1000;
  const todas: LigacaoComFornecedor[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await t('cad_item_fornecedor')
      .select('id, item_id, fornecedor_id, preco, unidade, preferencial, atualizado_em')
      .eq('empresa_id', empresaId)
      .order('item_id').order('id')
      .range(de, de + PAGINA - 1);
    if (error) throw error;
    const linhas = (data ?? []) as any[];
    linhas.forEach((l) => todas.push({ ...l, preco: numeroOuNulo(l.preco) }));
    if (linhas.length < PAGINA) return todas;
  }
}

export async function ligarFornecedor(
  l: Omit<LigacaoComFornecedor, 'id' | 'atualizado_em'> & { empresa_id: string; id?: string },
): Promise<void> {
  // Nunca manda `id: undefined`: o banco gera o id.
  const { id, ...campos } = l;
  const { error } = await t('cad_item_fornecedor').insert(id ? { id, ...campos } : campos);
  if (error) throw error;
}

export async function desligarFornecedor(id: string): Promise<void> {
  const { error } = await t('cad_item_fornecedor').delete().eq('id', id);
  if (error) throw error;
}

/**
 * Marca a ligação como preferencial do item. O índice único permite uma só por
 * item, então a marca das outras sai ANTES de a escolhida entrar.
 */
export async function tornarPreferencial(itemId: string, ligacaoId: string): Promise<void> {
  const { error: e1 } = await t('cad_item_fornecedor')
    .update({ preferencial: false }).eq('item_id', itemId).neq('id', ligacaoId);
  if (e1) throw e1;
  const { error: e2 } = await t('cad_item_fornecedor')
    .update({ preferencial: true }).eq('id', ligacaoId);
  if (e2) throw e2;
}

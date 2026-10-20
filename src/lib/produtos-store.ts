// Acesso ao banco do módulo PRODUTOS E PREÇOS (schema `public`, tabelas prod_*).
//
// O RLS faz o recorte: o buffet lê a base da Regra 3 e os próprios produtos, e
// só os próprios preços. O admin lê e escreve tudo. Nenhuma leitura filtra
// `empresa_id` por segurança; quando filtra, é para montar a tela.
import { db, supabase } from '@/integrations/supabase/client';
import type { ItemDaFicha, Preco, Produto, Receita, Referencia, Regiao } from './produtos';

/* eslint-disable @typescript-eslint/no-explicit-any */
// As tabelas prod_* não estão nos tipos gerados (que descrevem o calendário);
// o cast fica contido neste arquivo, como no CRM e no Financeiro.
const t = (nome: string) => db().from(nome) as any;

/** Cria (na primeira vez) e devolve a empresa do usuário logado em Produtos. */
export async function getMinhaEmpresaProdutos(): Promise<string | null> {
  const { data, error } = await (supabase as any).rpc('minha_empresa_produtos');
  if (error) throw error;
  return (data as string | null) ?? null;
}

const comNumeros = (p: any): Produto => ({
  ...p,
  embalagem: Number(p.embalagem),
  fator_correcao: Number(p.fator_correcao),
});

const precoComNumeros = (p: any): Preco => ({
  ...p,
  preco: Number(p.preco),
  embalagem: Number(p.embalagem),
  preco_base: Number(p.preco_base),
});

export async function listarProdutos(): Promise<Produto[]> {
  const { data, error } = await t('prod_produto').select('*').order('nome');
  if (error) throw error;
  return (data ?? []).map(comNumeros);
}

export type ProdutoParaSalvar =
  Pick<Produto, 'nome' | 'categoria' | 'medida' | 'embalagem' | 'fator_correcao' | 'ativo'>
  & Partial<Pick<Produto, 'id' | 'marca' | 'codigo_barras' | 'observacoes'>>
  & { empresa_id: string | null };

export async function salvarProduto(p: ProdutoParaSalvar): Promise<Produto> {
  const { id, ...campos } = p;
  const q = id
    ? t('prod_produto').update(campos).eq('id', id)
    : t('prod_produto').insert(campos);
  const { data, error } = await q.select().single();
  if (error) throw error;
  return comNumeros(data);
}

export async function excluirProduto(id: string): Promise<void> {
  const { error } = await t('prod_produto').delete().eq('id', id);
  if (error) throw error;
}

/** Grava a lista da planilha. `empresaId` null = base da Regra 3 (só o admin). */
export async function importarProdutos(
  empresaId: string | null,
  linhas: Record<string, unknown>[],
): Promise<void> {
  if (linhas.length === 0) return;
  const { error } = await t('prod_produto').insert(linhas.map((l) => ({
    // A planilha pode vir sem as colunas opcionais: valem os padrões da tela.
    medida: 'g', embalagem: 1000, fator_correcao: 1,
    ...Object.fromEntries(Object.entries(l).filter(([, v]) => v !== null && v !== undefined)),
    empresa_id: empresaId,
  })));
  if (error) throw error;
}

/**
 * Os preços de UM dono: o buffet (`empresaId`) ou a Regra 3 (`null`). O RLS já
 * devolve ao buffet só os dele; o filtro é para o admin, que enxerga todos.
 */
export async function listarPrecos(empresaId: string | null): Promise<Preco[]> {
  const base = t('prod_preco').select('*');
  const q = empresaId ? base.eq('empresa_id', empresaId) : base.is('empresa_id', null);
  const { data, error } = await q.order('data', { ascending: false }).order('criado_em', { ascending: false });
  if (error) throw error;
  return (data ?? []).map(precoComNumeros);
}

export interface PrecoParaSalvar {
  produto_id: string;
  empresa_id: string | null;
  preco: number;
  embalagem: number;
  data: string;
  /** Os dois vazios = preço geral da Regra 3 (o banco só aceita do admin). */
  cidade: string | null;
  uf: string | null;
  mercado?: string | null;
}

export async function registrarPreco(p: PrecoParaSalvar): Promise<Preco> {
  const { data, error } = await t('prod_preco')
    .insert({
      ...p, cidade: p.cidade?.trim() || null, uf: p.uf || null,
      mercado: p.mercado?.trim() || null, origem: 'manual',
    })
    .select().single();
  if (error) throw error;
  return precoComNumeros(data);
}

export async function excluirPreco(id: string): Promise<void> {
  const { error } = await t('prod_preco').delete().eq('id', id);
  if (error) throw error;
}

/** A mediana de cada produto da base na cidade, no estado e no geral. */
export async function listarReferencias(regiao: Regiao | null): Promise<Referencia[]> {
  const { data, error } = await (supabase as any).rpc('prod_referencias', {
    p_uf: regiao?.uf || null, p_cidade: regiao?.cidade || null,
  });
  if (error) throw error;
  return ((data ?? []) as any[]).map((r) => ({
    produto_id: r.produto_id,
    cidade_preco: r.cidade_preco == null ? null : Number(r.cidade_preco),
    cidade_n: Number(r.cidade_n ?? 0),
    uf_preco: r.uf_preco == null ? null : Number(r.uf_preco),
    uf_n: Number(r.uf_n ?? 0),
    geral_preco: r.geral_preco == null ? null : Number(r.geral_preco),
    geral_n: Number(r.geral_n ?? 0),
    cidade_estimado: !!r.cidade_estimado,
    uf_estimado: !!r.uf_estimado,
    geral_estimado: !!r.geral_estimado,
  }));
}

export async function getRegiao(empresaId: string): Promise<Regiao | null> {
  const { data, error } = await t('prod_config').select('cidade, uf').eq('empresa_id', empresaId).maybeSingle();
  if (error) throw error;
  return data?.cidade && data?.uf ? { cidade: data.cidade, uf: data.uf } : null;
}

export async function salvarRegiao(empresaId: string, regiao: Regiao): Promise<void> {
  const { error } = await t('prod_config')
    .upsert({ empresa_id: empresaId, cidade: regiao.cidade.trim(), uf: regiao.uf }, { onConflict: 'empresa_id' });
  if (error) throw error;
}

// ══ Receitas ═══════════════════════════════════════════════════════════════

const receitaComNumeros = (r: any): Receita => ({
  ...r,
  porcao: r.porcao == null ? null : Number(r.porcao),
  fator_correcao: Number(r.fator_correcao),
  rendimento: Number(r.rendimento),
  custo_medio: r.custo_medio == null ? null : Number(r.custo_medio),
  ficha_estimada: !!r.ficha_estimada,
});

export async function listarReceitas(): Promise<Receita[]> {
  const { data, error } = await t('prod_receita').select('*').order('nome');
  if (error) throw error;
  return (data ?? []).map(receitaComNumeros);
}

export type ReceitaParaSalvar =
  Omit<Receita, 'id' | 'criado_em' | 'atualizado_em'> & { id?: string };

export type ItemParaSalvar = Pick<ItemDaFicha, 'produto_id' | 'quantidade'>;

/**
 * Grava a receita e a ficha técnica de uma vez (o banco recusa receita sem
 * produto). Devolve o id da receita.
 */
export async function salvarReceita(r: ReceitaParaSalvar, itens: ItemParaSalvar[]): Promise<string> {
  const { data, error } = await (supabase as any).rpc('prod_salvar_receita', { p_receita: r, p_itens: itens });
  if (error) throw error;
  return data as string;
}

/**
 * As fichas de todas as receitas que quem está olhando enxerga. O banco
 * devolve no máximo mil linhas por pedido e a base passa disso, então a
 * leitura vai em páginas até acabar.
 */
export async function listarItensDasFichas(): Promise<ItemDaFicha[]> {
  const PAGINA = 1000;
  const todos: ItemDaFicha[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await t('prod_receita_item')
      .select('receita_id, produto_id, quantidade, ordem')
      .order('receita_id').order('ordem').order('produto_id')
      .range(de, de + PAGINA - 1);
    if (error) throw error;
    const linhas = (data ?? []) as any[];
    linhas.forEach((i) => todos.push({ ...i, quantidade: Number(i.quantidade) }));
    if (linhas.length < PAGINA) return todos;
  }
}

export async function excluirReceita(id: string): Promise<void> {
  const { error } = await t('prod_receita').delete().eq('id', id);
  if (error) throw error;
}

/** Nome de cada buffet, para a coluna "Origem" do admin. */
export async function nomesDosBuffets(): Promise<Record<string, string>> {
  const { data, error } = await db().rpc('crm_buffets');
  if (error) throw error;
  return Object.fromEntries(
    ((data ?? []) as Array<{ empresa_id: string; nome: string }>).map((b) => [b.empresa_id, b.nome]),
  );
}

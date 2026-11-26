// Itens comprados (24/11/2026): alimentos, bebidas e suprimentos que o buffet compra.
//
// Domínio puro, sem banco e sem tela. O preço guardado é o da EMBALAGEM; o que
// as contas e a tela usam é o preço por unidade do item (R$/kg, R$/L, R$/und).
import { brl } from '@/lib/financeiro';
import { CATEGORIAS_PRODUTO } from '@/lib/produtos';
import type { Unidade } from '@/encomendas/dominio/insumos';

export type TipoDeItem = 'alimento' | 'bebida' | 'suprimento';

export interface ItemComprado {
  id: string;
  empresa_id: string | null; // null = item da biblioteca (não é do buffet)
  tipo: TipoDeItem;
  codigo: string | null;
  nome: string;
  categoria: string;
  subcategoria: string | null;
  unidade: Unidade;
  fc: number | null; // null = sem FC (suprimento é sempre null)
  tipo_embalagem: string | null;
  preco_embalagem: number | null; // null = sem preço
  quantidade_embalagem: number; // > 0, na unidade do item
  preco_base_fonte: string | null; // fonte e data preenchidas = preço de base
  preco_base_data: string | null;
  marca: string | null;
  codigo_barras: string | null;
  observacoes: string | null;
  ativo: boolean;
  versao: number;
  origem_id: string | null;
  origem_versao: number | null;
  criado_em: string;
  atualizado_em: string;
}

export const CATEGORIAS_BEBIDA = ['Bebidas sem álcool', 'Bebidas com álcool'] as const;

/** As categorias de produto que não são bebida. */
export const CATEGORIAS_ALIMENTO: readonly string[] = CATEGORIAS_PRODUTO.filter(
  (c) => !(CATEGORIAS_BEBIDA as readonly string[]).includes(c),
);

export const SUBCATEGORIAS_SUPRIMENTO = ['Descartáveis', 'Escritório', 'Higiene', 'Limpeza'] as const;

export function categoriasDoTipo(tipo: TipoDeItem): readonly string[] {
  if (tipo === 'bebida') return CATEGORIAS_BEBIDA;
  if (tipo === 'suprimento') return SUBCATEGORIAS_SUPRIMENTO;
  return CATEGORIAS_ALIMENTO;
}

export function tipoPelaCategoria(categoria: string): 'alimento' | 'bebida' {
  return (CATEGORIAS_BEBIDA as readonly string[]).includes(categoria) ? 'bebida' : 'alimento';
}

const ehPositivo = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

/** Preço por unidade do item; null quando falta preço ou a quantidade não é positiva. */
export function precoPorUnidade(i: Pick<ItemComprado, 'preco_embalagem' | 'quantidade_embalagem'>): number | null {
  if (i.preco_embalagem == null || !Number.isFinite(i.preco_embalagem)) return null;
  if (!ehPositivo(i.quantidade_embalagem)) return null;
  return i.preco_embalagem / i.quantidade_embalagem;
}

export type SituacaoDoPreco = 'sem' | 'base' | 'proprio';

export function situacaoDoPreco(
  i: Pick<ItemComprado, 'preco_embalagem' | 'quantidade_embalagem' | 'preco_base_fonte'>,
): SituacaoDoPreco {
  if (precoPorUnidade(i) == null) return 'sem';
  return i.preco_base_fonte ? 'base' : 'proprio';
}

const numeroPtBr = (n: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 }).format(n);

export function rotuloDoPreco(i: ItemComprado): { principal: string; detalhe: string | null } {
  const porUnidade = precoPorUnidade(i);
  if (porUnidade == null) return { principal: 'sem preço', detalhe: null };
  // O Intl põe um espaço sem quebra depois do R$; na tela e nos testes vale o espaço comum.
  const principal = `${brl(porUnidade).replace(/\u00a0/g, ' ')}/${i.unidade}`;
  if (i.preco_base_fonte) return { principal, detalhe: 'preço de base' };
  const quantidade = `${numeroPtBr(i.quantidade_embalagem)} ${i.unidade}`;
  return { principal, detalhe: `${i.tipo_embalagem ?? 'embalagem'} de ${quantidade}` };
}

/** Sem acento, minúscula e com um espaço só entre as palavras. */
export function chaveDeBusca(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export interface FiltroDeItens {
  busca: string;
  categorias: string[];
  precos: SituacaoDoPreco[];
}

/** Lista vazia de categorias ou de preços não filtra. */
export function filtrarItens(itens: readonly ItemComprado[], f: FiltroDeItens): ItemComprado[] {
  const busca = chaveDeBusca(f.busca);
  return itens.filter((i) => {
    if (busca && !chaveDeBusca(`${i.nome} ${i.codigo ?? ''}`).includes(busca)) return false;
    if (f.categorias.length > 0 && !f.categorias.includes(i.categoria)) return false;
    if (f.precos.length > 0 && !f.precos.includes(situacaoDoPreco(i))) return false;
    return true;
  });
}

const comparar = (a: string, b: string) => a.localeCompare(b, 'pt-BR');

export function agruparPorCategoria(itens: readonly ItemComprado[]): { categoria: string; itens: ItemComprado[] }[] {
  const grupos = new Map<string, ItemComprado[]>();
  for (const i of itens) {
    const categoria = i.categoria.trim() || 'Sem categoria';
    const lista = grupos.get(categoria);
    if (lista) lista.push(i);
    else grupos.set(categoria, [i]);
  }
  return [...grupos.entries()]
    .sort(([a], [b]) => comparar(a, b))
    .map(([categoria, lista]) => ({ categoria, itens: lista.sort((a, b) => comparar(a.nome, b.nome)) }));
}

export type DadosDoItem = Omit<ItemComprado, 'id' | 'versao' | 'origem_id' | 'origem_versao' | 'criado_em' | 'atualizado_em'> & { id?: string };

/** Lista de mensagens para mostrar ao usuário; vazia = pode gravar. */
export function validarItem(d: Partial<DadosDoItem>): string[] {
  const erros: string[] = [];
  if (!d.nome || !d.nome.trim()) erros.push('Informe o nome.'); // TEXTO NOVO
  if (d.quantidade_embalagem !== undefined && !ehPositivo(d.quantidade_embalagem)) {
    erros.push('A quantidade na embalagem precisa ser maior que zero.'); // TEXTO NOVO
  }
  if (d.preco_embalagem != null && !ehPositivo(d.preco_embalagem)) {
    erros.push('O preço precisa ser maior que zero.'); // TEXTO NOVO
  }
  if (d.tipo === 'suprimento' && d.fc != null) {
    erros.push('Suprimento não tem fator de correção.'); // TEXTO NOVO
  } else if (d.fc != null && !ehPositivo(d.fc)) {
    erros.push('O fator de correção precisa ser maior que zero.'); // TEXTO NOVO
  }
  return erros;
}

/** Lê o que o usuário digitou: "1,35" vira 1.35, "R$ 1.234,50" vira 1234.5; o que não for número, null. */
export function lerNumero(texto: string): number | null {
  let t = texto.replace(/R\$/gi, '').replace(/\s/g, '');
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  // Ponto de milhar só quando a parte inteira não começa em zero: "0.250" é 0,25, nunca 250.
  else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

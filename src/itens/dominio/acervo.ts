// Acervo de materiais (27/11/2026): pratos, copos, bandejas e outros itens de locação.
//
// Domínio puro, sem banco e sem tela. O preço guardado é o de COMPRA; o preço de
// locação é calculado: compra × fator de locação (%).
import { brl } from '@/lib/financeiro';
import { chaveDeBusca } from '@/itens/dominio/itens';

export const SUBCATEGORIAS_ACERVO = [
  'Bandejas e Salvinhas',
  'Buffet e Ilha - Itens Quentes',
  'Buffet e Ilha - Itens Frios',
  'Copos e Taças',
  'Equipamentos',
  'Material Bebidas',
  'Miniaturas e Finger Food',
  'Pratos e xícaras',
  'Talheres',
  'Tecidos e Sousplat',
  'Utensílios de Cozinha',
] as const;

/** Fator de locação (%) que o formulário do Meu Buffet sugere. */
export const FATOR_DE_LOCACAO_PADRAO = 15;

export const SEM_SUBCATEGORIA = 'Sem subcategoria';

export interface ItemDeAcervo {
  id: string;
  empresa_id: string | null; // null = item da biblioteca (não é do buffet)
  nome: string;
  subcategoria: string; // subcategoria livre também é aceita ("Outra…")
  preco_compra: number | null; // null = sem preço
  fator_locacao_pct: number; // > 0
  cor: string | null;
  material: string | null;
  medidas: string | null;
  diametro_cm: number | null;
  volume_l: number | null;
  quantidade: number | null; // quantas unidades o buffet tem (informativo)
  foto_caminho: string | null; // caminho no bucket acervo-fotos; null = sem foto
  preco_base_fonte: string | null;
  preco_base_data: string | null;
  observacoes: string | null;
  ativo: boolean;
  versao: number;
  origem_id: string | null;
  origem_versao: number | null;
  criado_em: string;
  atualizado_em: string;
}

const ehPositivo = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

/** Compra × fator / 100, com 2 casas; null quando falta preço (nunca 0) ou o fator não é positivo. */
export function precoDeLocacao(i: Pick<ItemDeAcervo, 'preco_compra' | 'fator_locacao_pct'>): number | null {
  if (!ehPositivo(i.preco_compra) || !ehPositivo(i.fator_locacao_pct)) return null;
  // Preço e fator pequenos arredondariam para 0: o mínimo é R$ 0,01 ("R$ 0,00" seria enganoso).
  return Math.max(0.01, Math.round(((i.preco_compra * i.fator_locacao_pct) / 100) * 100) / 100);
}

/** O Intl põe um espaço sem quebra depois do R$; na tela vale o espaço comum. */
const ESPACO_FIXO = String.fromCharCode(160);

/** "R$ 79,19", com o espaço comum. */
export const reais = (n: number) => brl(n).split(ESPACO_FIXO).join(' ');

/** "12%", "12,5%". */
export const rotuloDoFator = (pct: number) => `${pct.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;

/** "40 un."; sem quantidade, o traço. */
export const rotuloDaQuantidade = (q: number | null) => (q == null ? '—' : `${q.toLocaleString('pt-BR')} un.`); // TEXTO NOVO

export interface FiltroDoAcervo {
  busca: string;
  subcategorias: string[]; // vazio = todas
  semPreco: boolean;
  semFoto: boolean;
}

export function filtrarAcervo(itens: readonly ItemDeAcervo[], f: FiltroDoAcervo): ItemDeAcervo[] {
  const busca = chaveDeBusca(f.busca);
  return itens.filter((i) => {
    if (busca && !chaveDeBusca(`${i.nome} ${i.medidas ?? ''}`).includes(busca)) return false;
    if (f.subcategorias.length > 0 && !f.subcategorias.includes(i.subcategoria)) return false;
    if (f.semPreco && i.preco_compra != null) return false;
    if (f.semFoto && i.foto_caminho != null) return false;
    return true;
  });
}

const comparar = (a: string, b: string) => a.localeCompare(b, 'pt-BR');

/** Grupos na ordem de SUBCATEGORIAS_ACERVO, depois as livres em ordem alfabética; itens por nome. */
export function agruparAcervo(itens: readonly ItemDeAcervo[]): { subcategoria: string; itens: ItemDeAcervo[] }[] {
  const grupos = new Map<string, ItemDeAcervo[]>();
  for (const i of itens) {
    const chave = i.subcategoria.trim() || SEM_SUBCATEGORIA;
    const lista = grupos.get(chave);
    if (lista) lista.push(i);
    else grupos.set(chave, [i]);
  }
  const conhecidas = SUBCATEGORIAS_ACERVO as readonly string[];
  const livres = [...grupos.keys()].filter((c) => !conhecidas.includes(c)).sort(comparar);
  // "Sem subcategoria" fica por último, depois das livres.
  const ordem = [...conhecidas.filter((c) => grupos.has(c)), ...livres.filter((c) => c !== SEM_SUBCATEGORIA)];
  if (grupos.has(SEM_SUBCATEGORIA)) ordem.push(SEM_SUBCATEGORIA);
  return ordem.map((subcategoria) => ({
    subcategoria,
    itens: [...(grupos.get(subcategoria) as ItemDeAcervo[])].sort((a, b) => comparar(a.nome, b.nome)),
  }));
}

export type DadosDoAcervo = Omit<
  ItemDeAcervo,
  'id' | 'versao' | 'origem_id' | 'origem_versao' | 'criado_em' | 'atualizado_em'
> & { id?: string };

/** Lista de mensagens; vazia = pode salvar. */
export function validarAcervo(d: Partial<DadosDoAcervo>): string[] {
  const erros: string[] = [];
  if (!d.nome?.trim()) erros.push('Informe o nome.'); // TEXTO NOVO
  if (!d.subcategoria?.trim()) erros.push('Escolha a subcategoria.'); // TEXTO NOVO
  if (!ehPositivo(d.fator_locacao_pct)) erros.push('O fator de locação precisa ser maior que zero.'); // TEXTO NOVO
  // Preço vazio (null/undefined) é permitido; o que vier precisa ser positivo e finito.
  if (d.preco_compra != null && !ehPositivo(d.preco_compra)) erros.push('O preço precisa ser maior que zero.'); // TEXTO NOVO
  // "Negativa" só para um número negativo de verdade; letras (NaN) e 2,5 caem no "inteiro" (a coluna é integer).
  if (d.quantidade != null && Number.isFinite(d.quantidade) && d.quantidade < 0) {
    erros.push('A quantidade não pode ser negativa.'); // TEXTO NOVO
  } else if (d.quantidade != null && !Number.isInteger(d.quantidade)) {
    erros.push('A quantidade precisa ser um número inteiro.'); // TEXTO NOVO
  } else if (d.quantidade != null && d.quantidade > 1_000_000) {
    erros.push('A quantidade pode ir até 1.000.000.'); // TEXTO NOVO
  }
  // Diâmetro e volume vazios valem; o que vier segue o check do banco (> 0).
  if (d.diametro_cm != null && !ehPositivo(d.diametro_cm)) erros.push('O diâmetro precisa ser maior que zero.'); // TEXTO NOVO
  if (d.volume_l != null && !ehPositivo(d.volume_l)) erros.push('O volume precisa ser maior que zero.'); // TEXTO NOVO
  return erros;
}

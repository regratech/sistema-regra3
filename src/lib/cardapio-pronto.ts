// As contas dos cardápios prontos (pedido da dona, 19/10/2026: o buffet grava
// um cardápio com o nome que quiser, "premium", "pro", e o orçamento novo já
// traz os pratos). Fica fora da tela para o orçamento e a janela de gerenciar
// falarem a mesma língua, e para dar para testar sem a tela.
import { semAcento } from './robo';
import type { ItemDoOrcamento } from './precificacao';
import type { PratoDoCardapioPronto } from './precificacao-store';

/**
 * Com que documento a proposta sai quando o cardápio é usado. Pedido da dona,
 * 19/10/2026, na janela dos cardápios prontos: "escolher o modelo de layout
 * que ele vai usar ou se vai usar o resumido". Um dos modelos (o id do
 * registro de modelos) ou o resumo do evento. Migração 20261019130000.
 */
export type LayoutDoCardapio = 'modelo-carta' | 'modelo-01' | 'modelo-02' | 'modelo-03' | 'resumo';
export const LAYOUTS_DO_CARDAPIO: readonly LayoutDoCardapio[] = ['modelo-carta', 'modelo-01', 'modelo-02', 'modelo-03', 'resumo'];

/** O layout lido do banco: o que não for um dos conhecidos (ou a coluna que ainda não existe) é "sem preferência". */
export const layoutDoCardapio = (v: unknown): LayoutDoCardapio | null =>
  (typeof v === 'string' && (LAYOUTS_DO_CARDAPIO as readonly string[]).includes(v) ? (v as LayoutDoCardapio) : null);

/** O layout que a proposta usa agora, para o "Salvar este cardápio como novo" já vir com ele. */
export const layoutDaProposta = (v: { documento?: string; modelo_id: string | null } | null | undefined): LayoutDoCardapio | null =>
  (!v ? null : v.documento === 'resumo' ? 'resumo' : layoutDoCardapio(v.modelo_id));

/** A chave do react-query da lista do buffet (o orçamento e a janela usam a mesma). */
export const chaveDosCardapios = (empresaId: string) => ['prec', 'cardapios-prontos', empresaId] as const;

/** O nome como o banco compara: sem diferença de maiúsculas e espaços nas pontas (e sem acento, por folga). */
export const chaveDoCardapio = (nome: string) => semAcento(nome.trim()).toLowerCase();

export const contarPratos = (n: number) => (n === 1 ? '1 prato' : `${n} pratos`);

/** "Cardápio Premium" para "Premium"; quem já chamou de "Cardápio premium" não ganha "Cardápio Cardápio". */
export const rotuloDoCardapio = (nome: string) =>
  (chaveDoCardapio(nome).startsWith('cardapio') ? nome.trim() : `Cardápio ${nome.trim()}`);

/** As partes do cardápio, na ordem em que aparecem: "Risotos, Saladas e mais 2". */
export function resumoDasCategorias(itens: { categoria: string }[], ate = 3): string {
  const vistas: string[] = [];
  itens.forEach((i) => { const c = i.categoria.trim(); if (c && !vistas.includes(c)) vistas.push(c); });
  if (vistas.length === 0) return '';
  if (vistas.length > ate) return `${vistas.slice(0, ate).join(', ')} e mais ${vistas.length - ate}`;
  if (vistas.length === 1) return vistas[0];
  return `${vistas.slice(0, -1).join(', ')} e ${vistas[vistas.length - 1]}`;
}

/** O que o cardápio guarda de cada prato do orçamento (o custo fica de fora). */
export const pratosDoOrcamento = (itens: ItemDoOrcamento[]): PratoDoCardapioPronto[] =>
  itens.map(({ receita_id, nome, categoria, medida, porcao, fator_correcao }) => ({
    receita_id, nome, categoria, medida, porcao, fator_correcao,
  }));

/**
 * Os pratos do cardápio pronto como pratos do orçamento, com o custo de HOJE
 * (o cardápio não guarda custo). O prato cuja receita saiu da lista (apagada,
 * inativa ou de outro buffet) vem do mesmo jeito, com nome, parte e porção,
 * mas sem custo; `semReceita` conta quantos.
 */
export function pratosComCustoDeHoje(
  pratos: PratoDoCardapioPronto[],
  disponiveis: Set<string>,
  custoDeHoje: Map<string, number | null>,
): { itens: ItemDoOrcamento[]; semReceita: number } {
  let semReceita = 0;
  const itens = pratos.map((p) => {
    const viva = !!p.receita_id && disponiveis.has(p.receita_id);
    if (!viva) semReceita += 1;
    return { ...p, custo_unidade: viva ? custoDeHoje.get(p.receita_id!) ?? null : null };
  });
  return { itens, semReceita };
}

/** A identidade do prato para não repetir: a receita ou, sem ela, o nome. */
const idDoPrato = (i: { receita_id: string | null; nome: string }) =>
  (i.receita_id ? `r:${i.receita_id}` : `n:${chaveDoCardapio(i.nome)}`);

/** "Juntar aos pratos": dos novos, só os que o orçamento ainda não tem (pela receita; sem ela, pelo nome). */
export function queEntram<T extends { receita_id: string | null; nome: string }>(
  atuais: { receita_id: string | null; nome: string }[], novos: T[],
): T[] {
  const ja = new Set(atuais.map(idDoPrato));
  return novos.filter((n) => {
    const k = idDoPrato(n);
    if (ja.has(k)) return false;
    ja.add(k);
    return true;
  });
}

import type { IndiceCatalogo } from '@/cardapios/nucleo/catalogo';
import { criarCardapio } from '@/cardapios/nucleo/criar-cardapio';
import { indiceGravado } from '@/cardapios/testes/catalogo-gravado';
import type { AjustesItem, Cardapio, SecaoCardapio } from '@/cardapios/nucleo/modelo';

let indice: Promise<IndiceCatalogo> | undefined;

/** Catálogo gerado das planilhas reais (uma vez por arquivo de teste). */
// MUDANÇA NO REGRA+: usa o catálogo gravado, não reimporta as planilhas
export function indiceReal(): Promise<IndiceCatalogo> {
  indice ??= Promise.resolve(indiceGravado());
  return indice;
}

/** Cardápio com as regras da planilha e uma parte por bloco (na ordem dos blocos) com os produtos pedidos. */
export function cardapioComProdutos(
  indice: IndiceCatalogo,
  produtosIds: readonly string[],
  opcoes: { convidados?: number; ajustes?: Record<string, AjustesItem> } = {},
): Cardapio {
  const faltando = produtosIds.filter((id) => !indice.produtos.has(id));
  if (faltando.length > 0) throw new Error(`produtos inexistentes: ${faltando.join(', ')}`);
  const escolhidos = new Set(produtosIds);
  const secoes: SecaoCardapio[] = [];
  for (const bloco of indice.catalogo.blocos) {
    const itens = indice.catalogo.produtos
      .filter((p) => p.blocoId === bloco.id && escolhidos.has(p.id))
      .map((p) => ({ id: `i-${p.id}`, produtoId: p.id, ajustes: opcoes.ajustes?.[p.id] ?? {} }));
    if (itens.length > 0) {
      secoes.push({ id: `s-${bloco.id}`, origem: { tipo: 'bloco', blocoId: bloco.id }, titulo: bloco.nome, adicional: false, itens });
    }
  }
  const base = criarCardapio(
    { id: 'teste', nome: 'Exemplo da planilha', agora: '2026-09-16T12:00:00.000Z', convidados: opcoes.convidados ?? 100 },
    indice.catalogo.regras,
  );
  return { ...base, secoes };
}

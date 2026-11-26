/**
 * Itens da equipe (Banco de itens, design de 21/09/2026, Parte 2): a biblioteca guardada em dados/itens.json e o item
 * como uma ideia do Guia sem produto, para entrar no cardápio com a ficha digitada.
 */
import { z } from 'zod';
import type { IndiceCatalogo } from './catalogo';
import { itemProprioSchema, type Ideia, type ItemProprio } from './modelo';

/** Biblioteca de itens: os itens cadastrados pela equipe (nome e categoria). */
export const bibliotecaDeItensSchema = z.object({
  itens: z.array(itemProprioSchema),
});
export type BibliotecaDeItens = z.infer<typeof bibliotecaDeItensSchema>;

/** Biblioteca de quem ainda não cadastrou nenhum item. */
export const BIBLIOTECA_DE_ITENS_VAZIA: BibliotecaDeItens = { itens: [] };

/**
 * Problemas da biblioteca contra a base: ids de item sem repetição e a categoria de cada item existe. Um item já
 * `guardada` com a mesma categoria passa, mesmo que ela tenha saído da base numa importação nova: assim ele não
 * impede mudar os outros itens.
 */
export function conferirBibliotecaDeItens(
  biblioteca: BibliotecaDeItens,
  indice: IndiceCatalogo,
  guardada: BibliotecaDeItens = BIBLIOTECA_DE_ITENS_VAZIA,
): string[] {
  const problemas: string[] = [];
  const vistos = new Set<string>();
  const categoriasGuardadas = new Map(guardada.itens.map((item) => [item.id, item.blocoId]));
  for (const item of biblioteca.itens) {
    if (vistos.has(item.id)) {
      problemas.push(`item ${item.id} repetido`);
      continue;
    }
    vistos.add(item.id);
    if (!indice.blocos.has(item.blocoId) && categoriasGuardadas.get(item.id) !== item.blocoId) {
      problemas.push(`${item.nome}: categoria ${item.blocoId} não encontrada na base`);
    }
  }
  return problemas;
}

/**
 * O item da equipe como uma ideia do Guia sem produto (ele entra no cardápio como elas): a medida é a do cadastro;
 * sem ela, a ficha começa em mL nas bebidas e em g no resto, como no Guia.
 */
export function itemComoIdeia(item: ItemProprio, indice: IndiceCatalogo): Ideia {
  const bloco = indice.blocos.get(item.blocoId);
  return {
    id: item.id,
    nome: item.nome,
    secao: '',
    categoria: bloco?.nome ?? '',
    lista: '',
    medida: item.medida ?? (bloco?.tipoCusto === 'bebidas' ? 'ML' : 'G'),
    origem: { arquivo: 'itens.json', nota: 'item da equipe' },
  };
}

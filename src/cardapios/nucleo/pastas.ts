/**
 * Pastas de Meus cardápios (design de 21/09/2026, Parte 3): um nível só; cada pasta guarda o nome e os ids dos seus
 * cardápios, em dados/pastas.json. Mover um cardápio não muda o arquivo dele.
 */
import { z } from 'zod';

export const pastaSchema = z.object({
  id: z.string().min(1),
  nome: z.string().min(1),
  /** Os cardápios da pasta. Um cardápio arquivado some da lista da tela, mesmo com o id aqui. */
  cardapiosIds: z.array(z.string().min(1)),
});
export type Pasta = z.infer<typeof pastaSchema>;

export const bibliotecaDePastasSchema = z.object({
  pastas: z.array(pastaSchema),
});
export type BibliotecaDePastas = z.infer<typeof bibliotecaDePastasSchema>;

/** Biblioteca de quem ainda não criou nenhuma pasta. */
export const BIBLIOTECA_DE_PASTAS_VAZIA: BibliotecaDePastas = { pastas: [] };

/** Problemas da biblioteca: ids de pasta sem repetição e cada cardápio numa pasta só. */
export function conferirPastas(biblioteca: BibliotecaDePastas): string[] {
  const problemas: string[] = [];
  const pastas = new Set<string>();
  const cardapios = new Set<string>();
  for (const pasta of biblioteca.pastas) {
    if (pastas.has(pasta.id)) {
      problemas.push(`pasta ${pasta.id} repetida`);
      continue;
    }
    pastas.add(pasta.id);
    for (const id of pasta.cardapiosIds) {
      if (cardapios.has(id)) problemas.push(`o cardápio ${id} está em mais de uma pasta`);
      cardapios.add(id);
    }
  }
  return problemas;
}

/** A biblioteca com o cardápio na pasta pedida (no fim dela) ou fora das pastas (null). */
export function moverCardapio(biblioteca: BibliotecaDePastas, cardapioId: string, pastaId: string | null): BibliotecaDePastas {
  return {
    pastas: biblioteca.pastas.map((pasta) => {
      const outros = pasta.cardapiosIds.filter((id) => id !== cardapioId);
      return { ...pasta, cardapiosIds: pasta.id === pastaId ? [...outros, cardapioId] : outros };
    }),
  };
}

/** A pasta em que o cardápio está (null = fora das pastas). */
export const pastaDoCardapio = (biblioteca: BibliotecaDePastas, cardapioId: string): Pasta | null =>
  biblioteca.pastas.find((pasta) => pasta.cardapiosIds.includes(cardapioId)) ?? null;

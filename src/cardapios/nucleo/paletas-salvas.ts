/**
 * Conjuntos de cores salvos pela equipe (pedido de 28/09/2026): fundo, texto e destaque com um nome, como as paletas
 * do app, guardados em dados/paletas.json. Valem para todos os cardápios, propostas e modelos.
 */
import { z } from 'zod';

const cor = z.string().regex(/^#[0-9a-f]{6}$/, 'precisa ser uma cor como #a87a2a');

export const paletaSalvaSchema = z.object({
  id: z.string().min(1),
  nome: z.string().trim().min(1),
  fundo: cor,
  texto: cor,
  destaque: cor,
});
export type PaletaSalva = z.infer<typeof paletaSalvaSchema>;

export const bibliotecaDePaletasSchema = z.object({
  paletas: z.array(paletaSalvaSchema),
});
export type BibliotecaDePaletas = z.infer<typeof bibliotecaDePaletasSchema>;

/** Biblioteca de quem ainda não salvou nenhum conjunto de cores. */
export const BIBLIOTECA_DE_PALETAS_VAZIA: BibliotecaDePaletas = { paletas: [] };

const igual = (a: string, b: string) => a.trim().toLocaleLowerCase('pt-BR') === b.trim().toLocaleLowerCase('pt-BR');

/** Problemas da biblioteca: ids e nomes sem repetição (o nome também não pode ser o de uma paleta do app). */
export function conferirPaletas(biblioteca: BibliotecaDePaletas, nomesDoApp: readonly string[] = []): string[] {
  const problemas: string[] = [];
  const ids = new Set<string>();
  const nomes: string[] = [...nomesDoApp];
  for (const paleta of biblioteca.paletas) {
    if (ids.has(paleta.id)) problemas.push(`conjunto de cores ${paleta.id} repetido`);
    ids.add(paleta.id);
    if (nomes.some((nome) => igual(nome, paleta.nome))) problemas.push(`já existe um conjunto de cores chamado ${paleta.nome.trim()}`);
    nomes.push(paleta.nome);
  }
  return problemas;
}

/** A biblioteca com o conjunto novo no fim. */
export const adicionarPaleta = (biblioteca: BibliotecaDePaletas, paleta: PaletaSalva): BibliotecaDePaletas => ({
  paletas: [...biblioteca.paletas, { ...paleta, nome: paleta.nome.trim() }],
});

/** A biblioteca sem o conjunto pedido. As propostas que já usam as cores dele não mudam. */
export const excluirPaleta = (biblioteca: BibliotecaDePaletas, id: string): BibliotecaDePaletas => ({
  paletas: biblioteca.paletas.filter((paleta) => paleta.id !== id),
});

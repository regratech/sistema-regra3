import { modelo01 } from './modelo-01';
import { modelo02 } from './modelo-02';
import { modelo03 } from './modelo-03';
import { modeloCarta } from './modelo-carta';
import type { ModeloDeProposta } from './tipos';

/**
 * Modelos de proposta (seção 9), na ordem da galeria: novo modelo = nova pasta + uma linha aqui. O Modelo 01 é a
 * carta (do Word, 22/09/2026); os de antes ficaram com os ids (os cardápios gravados apontam para eles) e passaram
 * a se chamar Modelo 02, 03 e 04.
 */
export const MODELOS: readonly ModeloDeProposta[] = [modeloCarta, modelo01, modelo02, modelo03];

export function modeloPorId(id: string | null | undefined): ModeloDeProposta | null {
  return MODELOS.find((modelo) => modelo.manifesto.id === id) ?? null;
}

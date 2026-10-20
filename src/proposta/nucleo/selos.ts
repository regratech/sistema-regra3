import { z } from 'zod';

/**
 * Selos de um item do cardápio (os ícones ao lado do nome nos modelos).
 *
 * Trazido do gerador de cardápios em 16/10/2026 (src/core/modelo.ts): só o `seloSchema` e o tipo `Selo`; o resto
 * do modelo do cardápio do gerador não veio.
 */
export const seloSchema = z.enum(['veggie', 'semGluten', 'zeroLactose', 'favorito']);
export type Selo = z.infer<typeof seloSchema>;

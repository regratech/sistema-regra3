/**
 * Trazido do gerador de cardápios em 16/10/2026 (src/core/textos.ts): só o `slug`, que as descrições dos modelos usam.
 */

/** Identificador sem acentos, em minúsculas, com hífens: "Bebidas s/ álcool" → "bebidas-s-alcool". */
export function slug(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Troca sequências de espaços (quebras de linha e espaço não separável incluídos) por um espaço e apara as pontas. */
export function normalizarEspacos(texto: string): string {
  return texto.replace(/\s+/g, ' ').trim();
}

/** Identificador sem acentos, em minúsculas, com hífens: "Bebidas s/ álcool" → "bebidas-s-alcool". */
export function slug(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Separa "Nome (descrição)": o último par de parênteses, no fim do texto, vira a descrição.
 * Parênteses dentro desse par não são divididos (o nome fica inteiro).
 */
export function dividirNome(texto: string): { nome: string; descricao: string } {
  const limpo = normalizarEspacos(texto);
  const partes = /^(.+?)\s*\(([^()]*)\)$/.exec(limpo);
  if (!partes) return { nome: limpo, descricao: '' };
  return { nome: partes[1], descricao: normalizarEspacos(partes[2]) };
}

/** "SANDUÍCHES / FRIOS" → "Sanduíches / frios". */
export function capitalizarFrase(texto: string): string {
  const minusculo = normalizarEspacos(texto).toLocaleLowerCase('pt-BR');
  return minusculo.charAt(0).toLocaleUpperCase('pt-BR') + minusculo.slice(1);
}

/**
 * Escrita brasileira (pedido da dona de 26/10/2026): a primeira letra maiúscula e as outras minúsculas, no texto
 * inteiro ("Lascas de Parmesão com mel" → "Lascas de parmesão com mel"). Ficam em maiúsculas só os numerais romanos
 * curtos ("Crepe II") e uma letra sozinha que já era maiúscula ("Camarão cinza M limpo": o M é o tamanho).
 */
export function fraseBrasileira(texto: string): string {
  const original = normalizarEspacos(texto);
  const base = original.toLocaleLowerCase('pt-BR');
  if (base === '') return '';
  const palavrasOriginais = original.split(' ');
  // Num texto todo em maiúsculas ("LOUÇAS E MATERIAIS") a letra sozinha é só uma palavra: não fica; e as palavras de
  // uma letra do português ("e", "a", "o", "à", "é") nunca ficam
  const tinhaMinusculas = /\p{Ll}/u.test(original);
  const letraSozinhaMaiuscula = (i: number) => tinhaMinusculas && /^[^EAOÀÉ]$/u.test(palavrasOriginais[i] ?? '') && /^\p{Lu}$/u.test(palavrasOriginais[i] ?? '');
  return (base.charAt(0).toLocaleUpperCase('pt-BR') + base.slice(1))
    .split(' ')
    .map((palavra, i) => (/^(i|ii|iii|iv)$/.test(palavra) || (palavra.length === 1 && letraSozinhaMaiuscula(i)) ? palavra.toUpperCase() : palavra))
    .join(' ');
}

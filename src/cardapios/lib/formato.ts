const formatadores = new Map<number, Intl.NumberFormat>();

/** Número em pt-BR com exatamente `casas` casas decimais ("61,17"; "1.000,00"). */
export function formatarDecimal(valor: number, casas = 2): string {
  let formatador = formatadores.get(casas);
  if (!formatador) {
    formatador = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
    formatadores.set(casas, formatador);
  }
  return formatador.format(valor);
}

/** "1 convidado", "2 convidados". */
export const plural = (quantidade: number, um: string, varios: string): string =>
  `${quantidade.toLocaleString('pt-BR')} ${quantidade === 1 ? um : varios}`;

/** "a", "a e b", "a, b e c". */
export function juntarLista(itens: readonly string[]): string {
  if (itens.length <= 1) return itens.join('');
  return `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`;
}

/** Só a primeira letra em maiúscula; o resto fica como está ("molho da massa" → "Molho da massa"). */
export const primeiraMaiuscula = (texto: string): string => texto.charAt(0).toLocaleUpperCase('pt-BR') + texto.slice(1);

/** Texto para busca: sem acentos e em minúsculas. */
export const paraBusca = (texto: string): string =>
  texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLocaleLowerCase('pt-BR');

/** Itens cujo texto contém todas as palavras digitadas (sem diferenciar acentos e maiúsculas). */
export function filtrarPorTexto<T>(lista: readonly T[], termo: string, texto: (item: T) => string): T[] {
  const palavras = paraBusca(termo).split(/\s+/).filter(Boolean);
  if (palavras.length === 0) return [...lista];
  return lista.filter((item) => {
    const alvo = paraBusca(texto(item));
    return palavras.every((palavra) => alvo.includes(palavra));
  });
}

/** Data e hora curtas em pt-BR ("17/09/2026 10:30"). */
export function formatarDataHora(iso: string): string {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return '';
  return data.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/**
 * Telefone com DDD, só com os números digitados (até 11), no formato "(11) 99999-9999" (ou "(11) 9999-9999", com 10).
 * Letras e outros caracteres saem; o que passa do tamanho é cortado.
 */
export function formatarTelefone(texto: string): string {
  const numeros = texto.replace(/\D/g, '').slice(0, 11);
  if (numeros.length === 0) return '';
  if (numeros.length <= 2) return `(${numeros}`;
  const ddd = numeros.slice(0, 2);
  const resto = numeros.slice(2);
  if (resto.length <= 4) return `(${ddd}) ${resto}`;
  const corte = resto.length === 9 ? 5 : 4;
  return `(${ddd}) ${resto.slice(0, corte)}-${resto.slice(corte)}`;
}

/** Por que o texto não serve como e-mail (null = serve, ou está vazio): precisa ter nome, "@" e domínio, sem espaços. */
export function emailInvalido(texto: string): string | null {
  const email = texto.trim();
  if (email === '') return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? null : 'Digite um e-mail válido, como nome@email.com';
}

/** Horário digitado só com números ("1234"), já no formato "12:34"; letras saem e o que passa de 4 números é cortado. */
export function formatarHorario(texto: string): string {
  const numeros = texto.replace(/\D/g, '').slice(0, 4);
  return numeros.length <= 2 ? numeros : `${numeros.slice(0, 2)}:${numeros.slice(2)}`;
}

/** Por que o texto não serve como horário (null = serve, ou está vazio): de 00:00 a 23:59. */
export function horarioInvalido(texto: string): string | null {
  const horario = texto.trim();
  if (horario === '') return null;
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(horario) ? null : 'Digite um horário válido, como 19:30';
}

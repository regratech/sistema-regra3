// Comparação de texto para BUSCA.
//
// Ninguém digita acento na barra de busca — e nem deveria precisar. Procurar
// "pascoa" tem que achar "Páscoa", "sao paulo" tem que achar "São Paulo".
// Antes cada tela resolvia (ou não) isso do seu jeito: metade normalizava,
// metade comparava só em minúsculas, e a diferença só aparecia no dia em que
// o cliente tinha cedilha no nome.

/** Minúsculas e sem acento — a forma em que dois textos se comparam. */
export const chaveBusca = (s: string | null | undefined) =>
  (s ?? '')
    .toLocaleLowerCase('pt-BR')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '');

/** `alvo` contém `termo`, ignorando acento e caixa. Termo vazio casa com tudo. */
export const combina = (alvo: string | null | undefined, termo: string) => {
  const t = chaveBusca(termo).trim();
  return !t || chaveBusca(alvo).includes(t);
};

/** Alguma das partes contém o termo. Usado onde a busca varre vários campos. */
export const combinaAlgum = (partes: (string | null | undefined)[], termo: string) => {
  const t = chaveBusca(termo).trim();
  return !t || partes.some((p) => chaveBusca(p).includes(t));
};

/** Filtro do `cmdk` (Command) sem acento — o padrão dele é sensível. */
export const filtroCmdk = (valor: string, busca: string) => (combina(valor, busca) ? 1 : 0);

// O código de um registro (cliente, negócio, orçamento): 5 dígitos sorteados
// pelo banco (10000 a 99999, sem repetir no buffet; 20261014250000). A tela
// mostra "#48213" e a busca acha com e sem o "#".
export const rotuloDoCodigo = (codigo: number | null | undefined): string =>
  (codigo != null && codigo > 0 ? `#${codigo}` : '');

export const textoDoCodigo = (codigo: number | null | undefined): string =>
  (codigo != null && codigo > 0 ? `#${codigo} ${codigo}` : '');

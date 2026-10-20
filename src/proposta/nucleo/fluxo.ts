// Trazido do gerador de cardápios em 16/10/2026 (src/core/proposta/fluxo.ts), sem mudanças.
/**
 * Quebra de página de um fluxo contínuo (o Modelo 01, feito do Word): blocos de altura conhecida correm um embaixo
 * do outro e passam para a página seguinte quando não cabem. Um bloco "junto com o próximo" (um título) nunca
 * termina uma página: vai com o bloco seguinte. Um bloco (ou um título com o seu seguinte) maior que a página
 * fica numa página só, sem quebrar por dentro.
 */
export interface BlocoDoFluxo<T> {
  conteudo: T;
  /** Altura do bloco (mm), com o espaço que ele deixa depois. */
  altura: number;
  /** Nunca termina uma página: passa para a seguinte junto com o bloco depois dele. */
  juntoComProximo?: boolean;
}

/** As páginas (listas de blocos) de um fluxo numa página com `capacidade` mm de altura útil. */
export function paginarFluxo<T>(blocos: readonly BlocoDoFluxo<T>[], capacidade: number): BlocoDoFluxo<T>[][] {
  // Unidades que não se separam: cada bloco "junto com o próximo" gruda no seguinte.
  const unidades: BlocoDoFluxo<T>[][] = [];
  let atual: BlocoDoFluxo<T>[] = [];
  for (const bloco of blocos) {
    atual.push(bloco);
    if (!bloco.juntoComProximo) {
      unidades.push(atual);
      atual = [];
    }
  }
  if (atual.length > 0) unidades.push(atual);

  const paginas: BlocoDoFluxo<T>[][] = [];
  let pagina: BlocoDoFluxo<T>[] = [];
  let ocupado = 0;
  for (const unidade of unidades) {
    const altura = unidade.reduce((soma, bloco) => soma + bloco.altura, 0);
    if (pagina.length > 0 && ocupado + altura > capacidade) {
      paginas.push(pagina);
      pagina = [];
      ocupado = 0;
    }
    pagina.push(...unidade);
    ocupado += altura;
  }
  if (pagina.length > 0) paginas.push(pagina);
  return paginas;
}

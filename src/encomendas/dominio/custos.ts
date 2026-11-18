import type { BlocoDaReceita, Produto, Receita } from './produtos';

export type TabelaDePrecos = Record<string, number>; // nome normalizado → preço/kg (ou L, ou unidade)

export function normalizarNome(nome: string): string {
  return nome.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Linha contada por unidade (ex.: "und"): na planilha o custo é quantidade × preço, sem ÷ 1000. */
export function porUnidade(unidade: string): boolean {
  return ['und', 'un', 'unidade'].includes(normalizarNome(unidade));
}

export interface LinhaCalculada {
  nome: string;
  qtdLiquida: number | null; // null = em branco na planilha
  unidade: string;
  fc: number;
  qtdBruta: number;
  precoKg: number;
  custo: number;
  preparo: number | null;
}

export interface PreparoCalculado {
  nome: string;
  linhas: LinhaCalculada[];
  total: number;
  peso: number;
  custoPorKg: number;
}

export function pesoDoPreparo(b: BlocoDaReceita): number {
  const linha = b.resumo.find((l) => typeof l[1] === 'number');
  return linha ? (linha[1] as number) : b.ingredientes.reduce((s, i) => s + (i[1] ?? 0), 0);
}

/** A linha usa outro preparo da receita (e não forma ciclo com o caminho em curso)? */
function preparoLigado(r: Receita, i: number, j: number, caminho: Set<number>): number | null {
  const alvo = r.blocos[i].ligacoes?.[j] ?? null;
  return alvo !== null && alvo !== i && r.blocos[alvo] !== undefined && !caminho.has(alvo) ? alvo : null;
}

export function calcularReceita(r: Receita, precos: TabelaDePrecos): PreparoCalculado[] {
  const feitos = new Map<number, PreparoCalculado>();

  const calcular = (i: number, emCurso: Set<number>): PreparoCalculado => {
    const pronto = feitos.get(i);
    if (pronto) return pronto;
    const b = r.blocos[i];
    const caminho = new Set(emCurso).add(i);
    const linhas = b.ingredientes.map((l, j): LinhaCalculada => {
      const alvo = preparoLigado(r, i, j, caminho);
      const precoKg = alvo !== null ? calcular(alvo, caminho).custoPorKg : (precos[normalizarNome(l[0])] ?? l[5]);
      const qtdBruta = l[4] ?? 0;
      // Como na planilha: custo digitado fica; por unidade é quantidade × preço; o resto é g (ou ml) × preço/kg ÷ 1000.
      const custo = b.custoDigitado?.[j] ? l[6] : porUnidade(l[2]) ? qtdBruta * precoKg : (qtdBruta * precoKg) / 1000;
      return { nome: l[0], qtdLiquida: l[1] ?? null, unidade: l[2], fc: l[3], qtdBruta, precoKg, custo, preparo: alvo };
    });
    const total = linhas.reduce((s, l) => s + l.custo, 0);
    const peso = pesoDoPreparo(b);
    const calculado = { nome: b.nome, linhas, total, peso, custoPorKg: peso ? (total / peso) * 1000 : 0 };
    // Só guarda quando não há ciclo em curso, para o resultado não depender da ordem de cálculo.
    if (emCurso.size === 0) feitos.set(i, calculado);
    return calculado;
  };

  return r.blocos.map((_, i) => calcular(i, new Set()));
}

export type OrigemDoCusto = 'planilha' | 'receita';

/**
 * De onde vem o custo do produto (decisão da dona em 07/10/2026): começa igual à planilha (coluna K) e passa a vir da receita
 * assim que um ingrediente usado pela receita (as linhas sem ligação dos preparos alcançados a partir do principal) tem preço editado.
 */
export function origemDoCusto(p: Produto, r: Receita | undefined, precos: TabelaDePrecos): OrigemDoCusto {
  if (!r || !r.blocos.length || !(p.pesoReceita > 0)) return 'planilha';
  const vistos = new Set<number>();
  const pendentes = [0];
  while (pendentes.length) {
    const i = pendentes.pop()!;
    if (vistos.has(i)) continue;
    vistos.add(i);
    for (const [j, l] of r.blocos[i].ingredientes.entries()) {
      const alvo = preparoLigado(r, i, j, new Set([i]));
      if (alvo !== null) pendentes.push(alvo);
      else if (precos[normalizarNome(l[0])] !== undefined) return 'receita';
    }
  }
  return 'planilha';
}

export function custoDoProduto(p: Produto, r: Receita | undefined, precos: TabelaDePrecos): number {
  if (r && origemDoCusto(p, r, precos) === 'receita') return (calcularReceita(r, precos)[0].custoPorKg * p.pesoReceita) / 1000;
  return p.custo;
}

/** Preço (por kg, ou por unidade) que dá este custo para a quantidade bruta da linha. */
export function precoPeloCusto(custo: number, qtdBruta: number, unidade = 'g'): number {
  if (!qtdBruta) return 0;
  return porUnidade(unidade) ? custo / qtdBruta : (custo / qtdBruta) * 1000;
}

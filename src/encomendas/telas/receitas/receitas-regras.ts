import { BookOpen, Copy } from 'lucide-react';
import { calcularReceita, type TabelaDePrecos } from '@/encomendas/dominio/custos';
import { formatarReais } from '@/encomendas/dominio/dinheiro';
import { calcularFicha, ehReceitaNova, type Cadastro } from '@/encomendas/dominio/fichas';
import type { Receita } from '@/encomendas/dominio/produtos';

// As regras e os textos da lista de Receitas que não são componentes (adm/receitas.tsx da origem).

export { semAcento } from '../embalagens/embalagens-regras';

/** O endereço das receitas no Regra+ (a lista e, depois dele, `/nova` e `/:id`). */
export const CAMINHO_DAS_RECEITAS = '/encomendas/receitas';

/** "Importar planilha" ainda é a tela do sistema de sempre (a tarefa 8 a traz para cá): abre em outra aba. */
export const ENDERECO_DA_IMPORTACAO_DE_RECEITAS = 'https://menu.festasalva.com.br/adm/receitas';

/** As receitas novas salvas antes de 21/10/2026 podem estar sem categoria: ficam juntas neste grupo. */
export const SEM_CATEGORIA = 'Sem categoria';

export type AbaDasReceitas = 'minhas-receitas' | 'do-regra3';
export const ABAS_DAS_RECEITAS: { id: AbaDasReceitas; titulo: string; icone: typeof BookOpen }[] = [
  { id: 'minhas-receitas', titulo: 'Minhas receitas', icone: BookOpen },
  { id: 'do-regra3', titulo: 'Receitas Festa salva', icone: Copy },
];

/** A receita está na aba? "Receitas Festa salva" são as copiadas do Regra 3 (`origemNoRegra3`); no próprio Regra 3, todas são dele. */
export const estaNaAbaDasReceitas = (r: Receita, aba: AbaDasReceitas, ehRegra3: boolean): boolean => (!ehRegra3 && !!r.origemNoRegra3) === (aba === 'do-regra3');

/** Os nomes dos ingredientes de uma receita (da planilha: as linhas dos preparos; nova: os insumos e preparos prontos). */
export function ingredientesDe(r: Receita, cadastro: Cadastro): string[] {
  if (ehReceitaNova(r)) return calcularFicha(r, cadastro).componentes.map((c) => c.nome);
  return r.blocos.flatMap((b) => b.ingredientes.map((i) => i[0]));
}

/** "R$ 12,3456/kg": o custo de uma unidade do rendimento. */
export function reaisPorUnidade(valor: number, unidade: string): string {
  const reais = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(valor);
  return `${reais}/${unidade}`;
}

/** O que a linha da lista mostra: quantos preparos (ou ingredientes), o custo total e o custo por kg (ou por unidade do rendimento). */
export function resumoDaReceita(r: Receita, precos: TabelaDePrecos, cadastro: Cadastro): { detalhe: string; total: number | null; porUnidade: string | null } {
  if (ehReceitaNova(r)) {
    const ficha = calcularFicha(r, cadastro);
    const n = ficha.componentes.length;
    return {
      detalhe: `${n} ${n === 1 ? 'ingrediente' : 'ingredientes'}`,
      total: ficha.total,
      porUnidade: ficha.custoPorRendimento !== null && ficha.rendimento ? reaisPorUnidade(ficha.custoPorRendimento, ficha.rendimento.unidade) : null,
    };
  }
  const principal = calcularReceita(r, precos)[0];
  return {
    detalhe: `${r.blocos.length} ${r.blocos.length === 1 ? 'preparo' : 'preparos'}`,
    total: principal?.total ?? 0,
    porUnidade: principal && principal.custoPorKg > 0 ? `${formatarReais(principal.custoPorKg)}/kg` : null,
  };
}

/** As escalas da página da receita (só a vista: não mudam nada guardado). */
export const ESCALAS = [
  { valor: 0.5, rotulo: '½×' },
  { valor: 1, rotulo: '1×' },
  { valor: 2, rotulo: '2×' },
  { valor: 3, rotulo: '3×' },
];

/** Os dados do bloco que a página mostra como etiquetas. */
export const META_DO_PREPARO = ['Produção', 'Validade', 'Descongelamento', 'Regeneração'];

/** Preparos com até tantos ingredientes não se partem na impressão. */
export const PREPARO_PEQUENO = 8;

/** A quantidade da receita: até duas casas, no padrão do Brasil. */
export const numeroDaReceita = (n: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(n);

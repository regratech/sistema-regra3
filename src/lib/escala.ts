// A conta da equipe do evento: a diária de cada pessoa vezes os dias.
//
// Mora aqui, fora do EquipeDoNegocio, porque o Staff dos custos do negócio
// (aba Interno) segue esse mesmo total desde 29/09/2026 (pedido do dono), e ele
// precisa da conta mesmo com a seção da equipe fechada.
import type { PessoaEquipe } from './crm';

/** Uma pessoa na equipe do evento. `diaria` nula é "a do cadastro". */
export type PessoaNoEvento = { pessoaId: string; dias: number; diaria: number | null };

/** A diária do cadastro. Zero é "não informado", como no EquipeForm. */
export const diariaDoCadastro = (p: PessoaEquipe | undefined): number | null =>
  p?.diaria ? Number(p.diaria) : null;

/** A diária que vale no evento: a trocada aqui, senão a do cadastro. */
export const diariaQueVale = (item: PessoaNoEvento, p: PessoaEquipe | undefined): number | null =>
  item.diaria ? Number(item.diaria) : diariaDoCadastro(p);

/**
 * O total da equipe: a soma da diária que vale vezes os dias de cada um.
 * Quem não tem diária nem no cadastro nem no evento entra como zero.
 */
export function totalDaEscala(
  escala: PessoaNoEvento[],
  pessoa: (id: string) => PessoaEquipe | undefined,
): number {
  // Em centavos: 180.1 + 0.2 não dá 180.3 em ponto flutuante.
  const centavos = escala.reduce((t, item) => {
    const diaria = diariaQueVale(item, pessoa(item.pessoaId));
    return t + (diaria == null ? 0 : Math.round(diaria * 100) * item.dias);
  }, 0);
  return centavos / 100;
}

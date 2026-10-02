// Quem pode ser ESCOLHIDO como responsável (ou coordenação) de um negócio ou
// de um cliente.
//
// Quem sai de Minha equipe e ainda tem algo apontando para ele (um negócio, um
// cliente, o histórico) continua em public.usuario como INATIVO, só para os
// registros antigos mostrarem o nome (migração 20260929150000). Ele não é
// oferecido para escolher de novo. Mas o registro que JÁ era dele continua
// mostrando o nome, com "(fora da equipe)" e a opção desligada: sem isso o
// campo mostraria "Sem responsável" num negócio que tem responsável.
//
// Antes da migração a coluna não existe e `ativo` não vem: todo mundo conta
// como ativo.
import type { OpcaoSelecao } from '@/components/Selecao';

export interface PessoaParaEscolher {
  id: string;
  nome: string;
  tem_login: boolean;
  ativo?: boolean;
}

export const estaNaEquipe = (p: { ativo?: boolean | null }) => p.ativo !== false;

/**
 * As opções do campo: as pessoas ativas (sem login, com "(sem acesso)") e,
 * depois, quem está em `escolhidos` mas saiu da equipe.
 */
export function opcoesDeResponsavel(
  pessoas: PessoaParaEscolher[] | undefined,
  escolhidos: Array<string | null | undefined> = [],
): OpcaoSelecao[] {
  const lista = pessoas ?? [];
  const opcoes: OpcaoSelecao[] = lista
    .filter(estaNaEquipe)
    .map((u) => ({ value: u.id, label: u.tem_login ? u.nome : `${u.nome} (sem acesso)` }));
  for (const id of new Set(escolhidos.filter((x): x is string => !!x))) {
    if (opcoes.some((o) => o.value === id)) continue;
    const fora = lista.find((u) => u.id === id);
    // Só quem a lista conhece: um id que ela não traz (a lista ainda
    // carregando, outro buffet) fica como estava, sem palpite de nome.
    if (fora) opcoes.push({ value: id, label: `${fora.nome} (fora da equipe)`, disabled: true });
  }
  return opcoes;
}

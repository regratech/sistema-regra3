// A ordem de uma tabela de tela (cadastros, CRM, financeiro, admin), guardada
// no banco.
//
// Pedido do dono (06/10/2026): o admin escolhe a ordem e ela vale para todos,
// mas quem já escolheu a própria continua com a dele. Por isso o mesmo clique
// faz coisas diferentes:
//   admin    grava o PADRÃO (vale para todo mundo que não mexeu). Ele vê o
//            padrão; não tem preferência própria.
//   usuário  grava a DELE, e a tela passa a mostrar "Voltar à ordem padrão".
//
// A tela responde na hora (o cache é atualizado antes da gravação); se o
// banco recusar, a ordem anterior volta e um toast avisa. A ordem continua
// viva: quem usa o hook ordena a lista a cada render com `ordem`.
import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { alternarOrdem, type Ordem } from '@/components/ThOrd';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { FALTA_ATUALIZAR_O_BANCO } from '@/lib/ordem-propria';
import {
  lerOrdensDaTabela, limparOrdemTabela, resolverOrdem, salvarOrdemTabela,
  type OrdemSalva, type OrdensDaTabela, type OrigemDaOrdem,
} from '@/lib/ordem-tabelas';

const NENHUMA: OrdensDaTabela = { minha: null, padrao: null };

/**
 * O banco sem a migração não guarda nada, mas a tela não pode deixar de
 * ordenar por isso: a ordem fica só nesta sessão, como era antes, e sem toast
 * a cada clique.
 */
const bancoSemAOrdenacao = (e: unknown) => (e as Error | null)?.message === FALTA_ATUALIZAR_O_BANCO;

export interface OrdemDaTabela<C extends string> {
  ordem: Ordem<C>;
  /** Clique no cabeçalho: mesma coluna inverte, outra coluna começa crescente. */
  ordenar: (campo: C) => void;
  /** O usuário tem a ordem dele guardada (mostra o "Voltar à ordem padrão"). */
  personalizada: boolean;
  voltarAoPadrao: () => void;
  origem: OrigemDaOrdem;
}

/**
 * @param tabela  chave da tabela no banco ("crm.clientes", "fin.faturamentos").
 * @param sistema a ordem que a tela usava antes disto: vale quando ninguém escolheu.
 * @param opcoes.validas as colunas que quem está vendo tem na tela. Ordem
 *   guardada fora delas é pulada (ex.: a coluna "Buffet", que só o admin vê).
 */
export function useOrdemTabela<C extends string>(
  tabela: string,
  sistema: Ordem<C>,
  opcoes?: { validas?: readonly C[] },
): OrdemDaTabela<C> {
  const qc = useQueryClient();
  const { isAdmin } = useIsAdmin();
  const chave = useMemo(() => ['ordem-tabela', tabela] as const, [tabela]);

  const { data } = useQuery({
    queryKey: chave,
    queryFn: () => lerOrdensDaTabela(tabela),
    staleTime: 5 * 60_000,
  });
  const salvas = data ?? NENHUMA;

  // O admin vê o padrão: uma linha "minha" que ele tenha de antes de virar
  // admin não pode esconder dele o que todo mundo está vendo.
  const { ordem, origem } = resolverOrdem<C>({
    minha: isAdmin ? null : salvas.minha,
    padrao: salvas.padrao,
    sistema,
    validas: opcoes?.validas,
  });

  /**
   * Troca o que está no cache e devolve como desfazer. Desfaz só se ninguém
   * mexeu depois: com dois cliques seguidos, a falha do primeiro não pode
   * apagar o segundo; aí a verdade vem do banco.
   */
  const trocarNoCache = useCallback((novo: OrdensDaTabela) => {
    const anterior = qc.getQueryData<OrdensDaTabela>(chave);
    void qc.cancelQueries({ queryKey: chave });
    qc.setQueryData<OrdensDaTabela>(chave, novo);
    return () => {
      if (qc.getQueryData<OrdensDaTabela>(chave) === novo) {
        qc.setQueryData<OrdensDaTabela>(chave, anterior ?? NENHUMA);
      } else {
        void qc.invalidateQueries({ queryKey: chave });
      }
    };
  }, [qc, chave]);

  const ordenar = useCallback((campo: C) => {
    const nova = alternarOrdem(ordem, campo);
    const salva: OrdemSalva = { coluna: nova.campo, asc: nova.asc };
    const atual = qc.getQueryData<OrdensDaTabela>(chave) ?? NENHUMA;
    const desfazer = trocarNoCache(isAdmin ? { ...atual, padrao: salva } : { ...atual, minha: salva });
    salvarOrdemTabela(tabela, salva.coluna, salva.asc, isAdmin).catch((e) => {
      if (bancoSemAOrdenacao(e)) return;
      desfazer();
      toast.error('Não foi possível salvar a ordem da tabela.');
    });
  }, [ordem, isAdmin, tabela, trocarNoCache, qc, chave]);

  const voltarAoPadrao = useCallback(() => {
    const atual = qc.getQueryData<OrdensDaTabela>(chave) ?? NENHUMA;
    // O admin não tem ordem própria: não há o que apagar.
    if (isAdmin || !atual.minha) return;
    const desfazer = trocarNoCache({ ...atual, minha: null });
    limparOrdemTabela(tabela).catch((e) => {
      if (bancoSemAOrdenacao(e)) return;
      desfazer();
      toast.error('Não foi possível voltar à ordem padrão.');
    });
  }, [isAdmin, tabela, trocarNoCache, qc, chave]);

  return {
    ordem,
    ordenar,
    personalizada: !isAdmin && !!salvas.minha,
    voltarAoPadrao,
    origem,
  };
}

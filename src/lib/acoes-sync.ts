// Quando uma ação muda, TODAS as telas que a mostram têm de concordar.
//
// A mesma ação aparece em muitos lugares: o checklist do evento, as três
// visões de Próximas Ações (quadro, lista e calendário), a barra de andamento
// da lista de campanhas, o semáforo de carga do responsável. Cada uma dessas
// telas tem a sua consulta, com o seu cache.
//
// O QUE ESTAVA ERRADO: cada handler decidia sozinho o que derrubar, e cada um
// derrubava um conjunto diferente — quase sempre só a chave da própria tela.
// Mudar o status pelo evento não avisava a Próximas Ações, e arrastar no quadro
// não avisava o evento. Como o cache dura 60s e o app não refaz consulta ao
// voltar para a aba, a outra tela mostrava o valor velho até alguém recarregar.
//
// A REGRA, agora num lugar só: todo handler que grava ação chama o helper do
// seu mundo. Sempre por PREFIXO de chave, porque quem edita de um lado não sabe
// o escopo do outro (a chave de Próximas Ações termina em admin/dono/'self', a
// do evento termina no id do evento).
//
// `refetchType: 'none'` nas chaves de LISTA é o detalhe que faz isso funcionar
// sem efeito colateral: elas ficam marcadas como velhas, mas nada é refeito
// agora. Duas razões:
//   1. A tela aberta já se corrigiu sozinha, pelo update otimista — refazer
//      traria o mesmo dado de volta só para piscar.
//   2. As duas telas de detalhe copiam o resultado da consulta para estado
//      local. Um refetch no meio da digitação joga fora o que a pessoa está
//      escrevendo — foi assim que a nota sumia enquanto se digitava.
// Como toda troca de tela é uma montagem nova, marcar velho basta: a tela irmã
// busca sozinha no instante em que é aberta.
//
// As chaves DERIVADAS (andamento, carga) podem refazer na hora: são números de
// leitura, ninguém digita em cima delas.
import type { QueryClient } from '@tanstack/react-query';

/**
 * `refazerAgora` inverte a escolha acima, e existe por um motivo só: o aviso do
 * Realtime.
 *
 * Marcar como velho basta para quem ABRE a tela depois — mas não para quem já
 * está com ela aberta, que é exatamente o caso do aviso vindo de outra aba ou
 * de outro usuário. Nesse caminho as listas precisam buscar de verdade. Só as
 * MONTADAS ('active'): as demais continuam apenas marcadas e buscam sozinhas
 * quando forem abertas.
 *
 * Quem usa isto é o ouvinte em use-acoes-ao-vivo, e ele só chama com a pessoa
 * parada de digitar — ver `digitandoAgora` em src/lib/acoes-ao-vivo.ts.
 */
type ComoRefazer = { responsavelMudou?: boolean; refazerAgora?: boolean };

/** Depois de gravar uma ação de CAMPANHA (calendario.actions). */
export function invalidarAcoesDeCampanha(qc: QueryClient, opts: ComoRefazer = {}) {
  // Listas: marca como velho, sem refazer agora (salvo aviso do Realtime).
  const listas = opts.refazerAgora ? 'active' : 'none';
  qc.invalidateQueries({ queryKey: ['proximas-acoes'], refetchType: listas });
  qc.invalidateQueries({ queryKey: ['evento'], refetchType: listas });
  // Derivadas: podem buscar já.
  qc.invalidateQueries({ queryKey: ['eventos-progresso'] });
  qc.invalidateQueries({ queryKey: ['workload'] });
  // O filtro "minhas campanhas" do membro sai do nome do responsável.
  if (opts.responsavelMudou) qc.invalidateQueries({ queryKey: ['my-event-ids'] });
}

/**
 * Depois de gravar uma ação de OPERAÇÃO (calendario.operacao_acoes).
 *
 * As duas chaves são necessárias: o React Query compara a chave item a item,
 * então `['operacao-acoes']` NÃO alcança `['operacao-acoes-todas']`. A segunda
 * serve três telas de uma vez (Próximas Ações das operações, o andamento em
 * /operacoes e o Financeiro).
 */
export function invalidarAcoesDeOperacao(qc: QueryClient, opts: ComoRefazer = {}) {
  const listas = opts.refazerAgora ? 'active' : 'none';
  qc.invalidateQueries({ queryKey: ['operacao-acoes'], refetchType: listas });
  qc.invalidateQueries({ queryKey: ['operacao-acoes-todas'], refetchType: listas });
}

import { formatarDataCurta, NOME_DO_TIPO } from '@/encomendas/dominio/agenda';
import type { EtapaDaComanda, ItemDaComanda, SituacaoDaEtapa } from '@/encomendas/dominio/comandas';
import type { ComandaDaCozinha, TarefaNoQuadro } from '@/encomendas/dominio/cozinha';
import { emFrase } from '@/encomendas/dominio/titulo';

// Os textos e as regras das telas da Cozinha que não são componentes (os da origem estão em cozinha/comandas.tsx e
// cozinha/janelas-da-etapa.tsx).

export const MENSAGEM_PREPARO_DESCONTADO = 'Este preparo foi descontado dos preparos prontos.';

/** Os nomes de uma etapa (para as mensagens não mexerem neles). */
export function nomesDaEtapa(item: Pick<ItemDaComanda, 'nome'>, etapas: readonly EtapaDaComanda<TarefaNoQuadro>[]): string[] {
  return [item.nome, ...etapas.flatMap((e) => [e.nome, ...(e.conferencia?.linhas ?? []).map((l) => l.nome), ...(e.prontoNoEstoque ? [e.prontoNoEstoque.nome] : [])])];
}

export type SituacaoDaComanda = 'A Fazer' | 'Em Andamento' | 'Pronta' | 'Pedido Cancelado';
export function situacaoDaComanda(c: ComandaDaCozinha): SituacaoDaComanda {
  if (c.situacao === 'cancelado') return 'Pedido Cancelado';
  if (c.pronta) return 'Pronta';
  return c.itens.some((i) => i.situacao !== 'A Fazer') ? 'Em Andamento' : 'A Fazer';
}

/** "Retirada · Qui, 24/12 · 10:00": como e quando o pedido sai. */
export const quandoSaiDaComanda = (c: Pick<ComandaDaCozinha, 'tipo' | 'data' | 'horario'>) =>
  emFrase([c.tipo && NOME_DO_TIPO[c.tipo], c.data && formatarDataCurta(c.data), c.horario].filter(Boolean).join(' · '));

/** As etapas que contam (as que não precisam ser feitas ficam de fora) e quantas já estão prontas. */
export function progresso(c: ComandaDaCozinha): { prontas: number; total: number } {
  const etapas = c.itens.flatMap((i) => i.etapas).filter((e) => e.situacao !== 'Não Precisa');
  return { prontas: etapas.filter((e) => e.situacao === 'Pronta' || e.situacao === 'Pronto no Estoque').length, total: etapas.length };
}

export const etapaPronta = (situacao: SituacaoDaEtapa) => situacao === 'Pronta' || situacao === 'Pronto no Estoque';

/** O que a janela de concluir mostra e conta: quanto da etapa está em andamento, na unidade da etapa. */
export const emAndamento = (e: EtapaDaComanda<TarefaNoQuadro>) => e.tarefas.filter((t) => t.estado === 'Em Andamento').reduce((s, t) => s + t.quantidade, 0);

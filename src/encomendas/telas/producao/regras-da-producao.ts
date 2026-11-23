import { ErroDasEncomendas } from '@/encomendas/dados/api';
import { NOME_DO_TIPO, formatarDataCurta } from '@/encomendas/dominio/agenda';
import type { TarefaNoQuadro } from '@/encomendas/dominio/cozinha';
import { porUnidade } from '@/encomendas/dominio/custos';
import { numeroBR } from '@/encomendas/dominio/dinheiro';
import { numeroDoPedido } from '@/encomendas/dominio/pedidos';
import { emFrase } from '@/encomendas/dominio/titulo';
import { SOBRETITULO } from '../pedido/estilos';

// Os textos e as regras das telas de produção que não são componentes (os componentes ficam em tarefas-comum.tsx).

/** As células das tabelas simples da produção (Ordem de produção, Lista de compras). */
export const TABELA = {
  tabela: 'w-full text-sm',
  cabeca: `${SOBRETITULO} border-b border-border/80 pb-2 text-left`,
  celula: 'border-b border-border/50 py-2.5 align-baseline',
  numero: 'whitespace-nowrap text-right tabular-nums',
  rodape: 'pt-3 font-semibold',
};

export const quantidadeDoIngrediente = (q: number, unidade: string) => `${numeroBR(q, porUnidade(unidade) ? 2 : 1)} ${unidade}`;

/** "233,3 g" ou "2 und". */
export const quantidadeDaEtapa = (quantidade: number, unidade: string) => `${numeroBR(quantidade, unidade === 'g' || unidade === 'ml' ? 1 : 3)} ${unidade}`;
export const rotuloDasUnidades = (n: number) => `${n} ${n === 1 ? 'unidade' : 'unidades'}`;
export const rotuloDoPedido = (numero: number) => `Pedido ${numeroDoPedido(numero)}`;

/** "Pedido #5400 · Retirada · qui, 24/12": o que a cozinha precisa saber do pedido, sem cliente nem valores. */
export function resumoDoPedido(p: TarefaNoQuadro['pedido']): string {
  return [rotuloDoPedido(p.numero), p.tipo && NOME_DO_TIPO[p.tipo], p.data && formatarDataCurta(p.data), p.horario].filter(Boolean).join(' · ');
}

const AVISO_DO_PEDIDO: Record<Exclude<TarefaNoQuadro['pedido']['situacao'], 'em-producao'>, string> = {
  cancelado: 'Pedido cancelado',
  lixeira: 'O pedido está na lixeira.',
  entregue: 'O pedido já foi entregue.',
  'pagamento-nao-confirmado': 'O pagamento do pedido não está confirmado.',
  apagado: 'O pedido foi apagado.',
};
/** O aviso de que o pedido da tarefa saiu da produção (a tarefa não muda sozinha: quem decide é o responsável). */
export const avisoDoPedido = (p: TarefaNoQuadro['pedido']): string | null => (p.situacao === 'em-producao' ? null : AVISO_DO_PEDIDO[p.situacao]);

/** A tarefa em curso de um pedido cancelado: não é liberada nem iniciada até o pedido ser reaberto. */
export const paradaPeloCancelamento = (t: Pick<TarefaNoQuadro, 'estado' | 'pedido'>): boolean => t.pedido.situacao === 'cancelado' && t.estado !== 'Concluída' && t.estado !== 'Cancelada';

/** A mensagem de uma regra recusada, escrita como as telas; os nomes digitados (`preservar`) ficam como são. */
export function mensagemDaRegra(erro: unknown, padrao: string, preservar: readonly string[] = []): string {
  // o servidor devolve a regra recusada como 400, 401, 403, 404 ou 409 (os mesmos da parte 2, motivoDaFalha); falha de rede e 5xx ficam com a mensagem padrão; o 401 traz "a sessão terminou"
  return erro instanceof ErroDasEncomendas && [400, 401, 403, 404, 409].includes(erro.status) ? emFrase(erro.message, preservar) : padrao;
}

/** Os nomes (de insumos, preparos e etapas) de uma tarefa, para as mensagens não mexerem neles. */
export function nomesDaTarefa(t: Pick<TarefaNoQuadro, 'etapa' | 'produtoNome' | 'conferencia' | 'baixa'>): string[] {
  return [t.etapa, t.produtoNome, ...(t.conferencia?.linhas ?? []).map((l) => l.nome), ...(t.baixa?.linhas ?? []).map((l) => l.nome)];
}

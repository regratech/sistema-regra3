// Os tipos e as mensagens da cozinha, copiados literalmente de dados/repositorios-cozinha.ts das Encomendas
// (as telas do Regra+ só precisam dos tipos e das mensagens; o repositório fica no servidor).
import type { ItemDaComanda } from '@/encomendas/dominio/comandas';
import type { SituacaoDaEntrega } from '@/encomendas/dominio/pedidos';
import type { HorarioParaReceber } from '@/encomendas/dominio/recebimento';
import type { ConferenciaDaTarefa, MembroDaCozinha, TarefaDeProducao } from '@/encomendas/dominio/tarefas';
import type { Unidade } from '@/encomendas/dominio/insumos';

/** Onde o pedido da tarefa está agora. Fora de `em-producao`, a tela avisa (a tarefa não some nem muda sozinha). */
export type SituacaoDoPedidoDaTarefa = 'em-producao' | 'cancelado' | 'lixeira' | 'entregue' | 'pagamento-nao-confirmado' | 'apagado';

/**
 * A tarefa como as telas (Produção e Cozinha) a leem. Do pedido vem só o que a cozinha precisa: o número, como e quando
 * ele sai e as observações do cliente sobre o preparo. Nada de cliente, endereço, preço ou custo.
 */
export interface TarefaNoQuadro extends TarefaDeProducao {
  pedido: { numero: number; situacao: SituacaoDoPedidoDaTarefa; tipo?: 'entrega' | 'retirada'; data?: string; horario?: string; observacoes?: string };
  responsavel?: Pick<MembroDaCozinha, 'id' | 'nome' | 'funcao'>;
  /** O que a tarefa vai usar e o estoque de agora (só enquanto a baixa não foi feita: Planejada e Liberada). */
  conferencia?: ConferenciaDaTarefa;
  /** O Preparo Pronto que guarda o que esta etapa produz, quando há um cadastrado. */
  preparoDaEtapa?: { id: string; nome: string; unidade: Unidade };
}

/**
 * A comanda da cozinha (pedido da dona de 14/10/2026): o pedido inteiro, como a cozinha precisa dele. Do cliente, só o
 * primeiro nome; nada de endereço, telefone, preço, custo ou pagamento. Cada produto vem com as etapas da receita, o
 * que já está pronto no estoque e o que dá para fazer agora (`itensDaComanda`).
 */
export interface ComandaDaCozinha {
  pedidoId: string;
  numero: number;
  /** Só o primeiro nome do cliente. */
  cliente: string;
  situacao: SituacaoDoPedidoDaTarefa;
  situacaoDaEntrega: SituacaoDaEntrega;
  tipo?: 'entrega' | 'retirada';
  data?: string;
  horario?: string;
  /** A preferência de horário que o cliente informou (não é um horário confirmado). */
  horarioParaReceber?: HorarioParaReceber;
  /** Na retirada (16/10/2026): o dia e o horário escolhidos, já escritos ("Quinta-Feira, 24/12 às 10:30" ou a combinar). */
  horarioDaRetirada?: string;
  observacoes?: string;
  itens: ItemDaComanda<TarefaNoQuadro>[];
  /** Todos os produtos prontos na cozinha (a montagem concluída em todas as unidades). */
  pronta: boolean;
  /** O pedido de teste da administradora da plataforma (12/11/2026): a marca "Teste" na comanda. */
  teste?: true;
}

/** Quem está fazendo, quando a tela sabe (o nome da conta da cozinha que entrou); senão vale o responsável da tarefa. */
export interface DadosDaEtapa {
  pedidoId: string;
  produtoId: string;
  bloco: number;
  responsavel?: string;
}

export const MENSAGEM_TAREFA_DE_PEDIDO_CANCELADO = 'O pedido desta tarefa está cancelado.';
export const MENSAGEM_ETAPA_DO_ESTOQUE = 'Esta etapa vem pronta do estoque: não precisa ser feita.';
export const MENSAGEM_ETAPA_NAO_COMECOU = 'Esta etapa ainda não começou.';
export const MENSAGEM_COMANDA_INCOMPLETA = 'A comanda não ficou pronta. Ainda falta:';
export const MENSAGEM_ETAPA_PRONTA_SEM_RESPONSAVEL = 'Esta etapa já está pronta: o responsável não muda mais.';
export const MENSAGEM_ETAPA_SEM_FAZER = 'Esta etapa não precisa ser feita: não tem responsável.';
/** A pessoa da equipe que responde pela etapa, como as telas a mostram. */
export type ResponsavelDaEtapa = Pick<MembroDaCozinha, 'id' | 'nome' | 'funcao'>;

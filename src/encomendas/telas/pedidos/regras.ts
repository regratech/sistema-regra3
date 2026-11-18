// As regras e os textos da lista de pedidos que não são componentes (ficam aqui para os componentes serem só componentes).
import { ErroDasEncomendas } from '@/encomendas/dados/api';
import { chamarRepositorio } from '@/encomendas/dados/repositorio';
import type { TipoDeEntrega } from '@/encomendas/dominio/agenda';
import {
  ETAPA_EM_TRANSPORTE_OU_RETIRADA,
  ETAPA_PRONTO_PARA_RETIRADA,
  MENSAGEM_PEDIDO_NA_LIXEIRA,
  cancelarPedido,
  ehRetirada,
  type Pedido,
  type SituacaoDaEntrega,
} from '@/encomendas/dominio/pedidos';
import { emFrase } from '@/encomendas/dominio/titulo';

/** Pedidos antigos (de antes da retirada no local) não guardam a modalidade: eram todos de entrega. */
export const modalidadeDoPedido = (p: Pedido): TipoDeEntrega => p.entrega?.tipo ?? 'entrega';

/** As colunas da lista no computador (a mesma grade no cabeçalho e em cada linha). */
export const COLUNAS = 'lg:grid-cols-[auto_4.5rem_minmax(0,1.5fr)_minmax(0,1.1fr)_6.5rem_minmax(0,11.5rem)_minmax(0,8.5rem)_auto]';

/** O endereço do pedido na aba Encomendas do Regra+. */
export const enderecoDoPedido = (id: string) => `/encomendas/pedidos/${id}`;

/**
 * O nome de uma etapa da entrega numa lista que vale para vários pedidos (filtro, mudança em lote): "Em transporte" é
 * "Pronto para retirada" na retirada (16/10/2026); com entregas e retiradas juntas, os dois nomes.
 */
export function etapaParaVarios(s: SituacaoDaEntrega, lista: readonly Pedido[]): string {
  const retiradas = lista.filter(ehRetirada).length;
  if (s !== 'Em transporte' || retiradas === 0) return emFrase(s);
  return retiradas === lista.length ? ETAPA_PRONTO_PARA_RETIRADA : ETAPA_EM_TRANSPORTE_OU_RETIRADA;
}

/** As ações em lote que não são troca de situação (essas ficam na janela da mudança em lote). */
export type AcaoEmLote = 'cancelar' | 'reabrir' | 'lixeira' | 'restaurar' | 'apagar';

interface DadosDaAcao {
  /** O nome do botão na barra e o título da janela. */
  nome: string;
  /** O que a janela explica antes de confirmar. */
  explicacao: string;
  /** O botão que confirma. */
  confirmar: string;
  /** Como cada pedido feito aparece no resultado ("Cancelado"). */
  feito: string;
  /** Como a revisão conta os que vão mudar ("Pedido Será Cancelado" / "Pedidos Serão Cancelados"). */
  vai: [string, string];
  destrutiva?: boolean;
  /** Por que o pedido fica de fora (pelas mesmas regras do pedido sozinho); `null` = entra. */
  foraPorque(p: Pedido): string | null;
  executar(p: Pedido, motivo: string): Promise<unknown>;
}

const MENSAGEM_NAO_CANCELADO = 'O pedido não está cancelado.';
const MENSAGEM_JA_CANCELADO = 'O pedido já está cancelado.';
const MENSAGEM_FORA_DA_LIXEIRA = 'O pedido não está na lixeira.';

export const ACOES_EM_LOTE: Record<AcaoEmLote, DadosDaAcao> = {
  cancelar: {
    nome: 'Cancelar pedidos',
    explicacao: 'Os pedidos cancelados saem da produção e das entregas. É possível reabri-los depois.',
    confirmar: 'Cancelar pedidos',
    feito: 'Cancelado',
    vai: ['pedido será cancelado', 'pedidos serão cancelados'],
    destrutiva: true,
    foraPorque: (p) => {
      if (p.cancelamento) return MENSAGEM_JA_CANCELADO;
      try {
        cancelarPedido(p, undefined, new Date().toISOString());
        return null;
      } catch (erro) {
        return erro instanceof Error ? erro.message : String(erro);
      }
    },
    executar: (p, motivo) => chamarRepositorio('pedidos', 'cancelar', p.id, { ...(motivo.trim() && { motivo: motivo.trim() }), por: 'Administrador' }),
  },
  reabrir: {
    nome: 'Reabrir pedidos',
    explicacao: 'O pagamento e a entrega voltam a valer como estavam.',
    confirmar: 'Reabrir pedidos',
    feito: 'Reaberto',
    vai: ['pedido será reaberto', 'pedidos serão reabertos'],
    foraPorque: (p) => (p.excluidoEm ? MENSAGEM_PEDIDO_NA_LIXEIRA : p.cancelamento ? null : MENSAGEM_NAO_CANCELADO),
    executar: (p) => chamarRepositorio('pedidos', 'reabrir', p.id),
  },
  lixeira: {
    nome: 'Mover para a lixeira',
    explicacao: 'É possível restaurá-los pela lixeira.',
    confirmar: 'Mover para a lixeira',
    feito: 'Movido para a lixeira',
    vai: ['pedido vai para a lixeira', 'pedidos vão para a lixeira'],
    foraPorque: (p) => (p.excluidoEm ? MENSAGEM_PEDIDO_NA_LIXEIRA : null),
    executar: (p) => chamarRepositorio('pedidos', 'excluir', p.id),
  },
  restaurar: {
    nome: 'Restaurar',
    explicacao: 'Os pedidos voltam para a lista como estavam.',
    confirmar: 'Restaurar pedidos',
    feito: 'Restaurado',
    vai: ['pedido será restaurado', 'pedidos serão restaurados'],
    foraPorque: (p) => (p.excluidoEm ? null : MENSAGEM_FORA_DA_LIXEIRA),
    executar: (p) => chamarRepositorio('pedidos', 'restaurar', p.id),
  },
  apagar: {
    nome: 'Apagar de vez',
    explicacao: 'Os pedidos e os comprovantes serão apagados. Esta ação não pode ser desfeita.',
    confirmar: 'Apagar de vez',
    feito: 'Apagado',
    vai: ['pedido será apagado para sempre', 'pedidos serão apagados para sempre'],
    destrutiva: true,
    foraPorque: (p) => (p.excluidoEm ? null : MENSAGEM_FORA_DA_LIXEIRA),
    executar: (p) => chamarRepositorio('pedidos', 'apagar', p.id),
  },
};

/**
 * O que a tela mostra quando um pedido do lote não pôde ser gravado. Como na origem, a recusa de regra traz o texto do
 * servidor: 400 (regra de negócio), 403 (sem permissão), 409 (outra pessoa mudou antes), 404 (o pedido não existe mais) e 401 (a sessão terminou; o texto
 * já é o do Regra+). Falha de rede (0), 5xx e o resto viram "Não foi possível salvar.".
 */
export const motivoDaFalha = (erro: unknown, padrao = 'Não foi possível salvar.'): string =>
  erro instanceof ErroDasEncomendas && [400, 401, 403, 404, 409].includes(erro.status) ? erro.message : padrao;

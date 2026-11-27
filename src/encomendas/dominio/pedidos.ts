import type { EntregaDoPedido } from './agenda';
import type { AtribuicaoGuardada, EntregaConfirmada } from './atribuicao';
import type { AvaliacaoDoPedido } from './avaliacoes';
import type { DadosPessoais, Endereco } from './contas';
import type { CupomDoPedido } from './cupons';
import { arredondar } from './dinheiro';
import { valorQueEntraNoTotal, type FreteDoPedido } from './frete';
import type { FormaDePagamentoId } from './pagamentos';
import { precoDoPeso, valorPorPessoa, valorUnitario } from './precificacao';
import { rotuloDoPeso, type Embalagem, type PesoDeVenda, type Produto } from './produtos';
import type { HorarioParaReceber, ResponsavelPeloRecebimento } from './recebimento';
import type { HorarioDaRetirada, ResponsavelPelaRetirada } from './retirada';

export type ModoDeQuantidade = 'unidades' | 'pessoas';

export const SITUACOES_DA_ENTREGA = ['A preparar', 'Em preparação', 'Pronto', 'Em transporte', 'Entregue'] as const;
export type SituacaoDaEntrega = (typeof SITUACOES_DA_ENTREGA)[number];

/** O cliente retira o pedido no buffet: sem entregador, sem veículo e fora da tela do entregador. */
export const ehRetirada = (p: { entrega?: { tipo?: string } }): boolean => p.entrega?.tipo === 'retirada';

/**
 * Na retirada (correção da dona de 16/10/2026), a etapa guardada como "Em transporte" aparece como "Pronto para
 * retirada", para o cliente e para o administrador; o valor guardado não muda (nada de migração). As outras etapas,
 * "Entregue" inclusive, são as mesmas da entrega.
 */
export const ETAPA_PRONTO_PARA_RETIRADA = 'Pronto para retirada';
export const nomeDaEtapaNaRetirada = (situacao: SituacaoDaEntrega, retirada: boolean): string | undefined =>
  retirada && situacao === 'Em transporte' ? ETAPA_PRONTO_PARA_RETIRADA : undefined;
/** Nas listas que juntam entregas e retiradas (filtros, mudança em lote): a etapa com os dois nomes. */
export const ETAPA_EM_TRANSPORTE_OU_RETIRADA = 'Em transporte ou pronto para retirada';

/** A recusa de quem tenta pôr entregador ou veículo num pedido de retirada (por qualquer caminho). */
export const MENSAGEM_RETIRADA_SEM_ENTREGADOR = 'Pedido para retirada não tem entregador nem veículo.';

export const SITUACOES_DO_PAGAMENTO = ['Aguardando pagamento', 'Comprovante enviado', 'Em análise', 'Confirmado'] as const;
export type SituacaoDoPagamento = (typeof SITUACOES_DO_PAGAMENTO)[number];

export interface ItemDoPedido {
  produtoId: string;
  nome: string;
  modo: ModoDeQuantidade;
  quantidade: number;
  precoAplicado: number;
  valor: number;
  /**
   * Só no item do produto "Por peso" (26/11/2026): o peso de cada porção, em gramas. `quantidade` é o número de porções e
   * `precoAplicado` o preço daquele peso. Os itens por unidade (e todos os pedidos de antes) não têm.
   */
  pesoEscolhido?: PesoDeVenda;
}

export interface Comprovante {
  nomeDoArquivo: string;
  tipo: string;
  conteudo: string; // dataURL
  enviadoEm: string;
}

export interface Pedido {
  id: string;
  numero: number;
  contaId: string;
  criadoEm: string;
  itens: ItemDoPedido[];
  subtotal: number;
  total: number;
  formaDePagamento: FormaDePagamentoId;
  situacaoDoPagamento: SituacaoDoPagamento;
  situacaoDaEntrega: SituacaoDaEntrega;
  dados: DadosPessoais;
  /** Só quando o cliente recebe em casa (na retirada no local não há). */
  endereco?: Endereco;
  /** Receber em casa ou retirar, com a data e o horário escolhidos; pedidos antigos não têm. */
  entrega?: EntregaDoPedido;
  /** Preferência de horário para receber (entrega ou retirada); é só preferência, nunca um horário confirmado. Pedidos antigos não têm. */
  horarioParaReceber?: HorarioParaReceber;
  /** Outra pessoa que recebe o pedido; sem o campo, quem recebe é o próprio cliente. */
  responsavelPeloRecebimento?: ResponsavelPeloRecebimento;
  /** Na retirada (16/10/2026): quem vai retirar (o próprio cliente ou outra pessoa). Pedidos antigos não têm. */
  responsavelPelaRetirada?: ResponsavelPelaRetirada;
  /**
   * Na retirada: o dia e o horário escolhidos dentro do Horário de Funcionamento para Retirada. Sem o campo, numa
   * retirada com `responsavelPelaRetirada`: "Combinar o Horário com o Buffet" (o horário ainda não estava configurado).
   */
  horarioDaRetirada?: HorarioDaRetirada;
  comprovante?: Comprovante;
  /**
   * A observação que o cliente escreveu no pagamento ("Alguma informação sobre a encomenda?"), em texto simples, até
   * `MAXIMO_DAS_OBSERVACOES` letras; sem o campo, não escreveu nada. O campo saiu da tela em 07/10/2026 e voltou em
   * 10/11/2026 (pedido da dona): os pedidos antigos que têm o campo continuam com ele.
   */
  observacoes?: string;
  /** Quando o ADM mandou o pedido para a lixeira; sem o campo, o pedido está ativo. */
  excluidoEm?: string;
  /** Veículo que leva o pedido (escolhido ao ir para "Em transporte"); pode apontar para um veículo já removido. */
  veiculoId?: string;
  /** Quem leva a entrega (modalidade e dados dela); pedidos antigos não têm e mostram só o veículo. */
  atribuicao?: AtribuicaoGuardada;
  /** Quando e por quem o entregador marcou o pedido como entregue. */
  entregaConfirmada?: EntregaConfirmada;
  /** O pedido foi cancelado pelo administrador (campo à parte: as situações ficam como estavam). Sem o campo, não está cancelado. */
  cancelamento?: CancelamentoDoPedido;
  /**
   * O frete da entrega, calculado no servidor na hora do pedido (15/10/2026): a distância, o valor, a regra usada e
   * quando; ou "a combinar", com o motivo. Nunca muda depois. Sem o campo: pedido de antes da regra, ou retirada.
   */
  frete?: FreteDoPedido;
  /**
   * O cupom de desconto usado (04/11/2026): o código e o desconto, refeitos no servidor na hora do pedido (o valor da
   * tela não vale). O desconto sai só dos produtos: o total é o subtotal menos o desconto, mais o frete.
   */
  cupom?: CupomDoPedido;
  /** Quando a produção levou o pedido a "Pronto" sozinha, ao concluir a última tarefa dele. */
  prontoPelaProducao?: { em: string };
  /**
   * A avaliação do cliente (12/11/2026): de 1 a 5 estrelas e o comentário, uma vez só, depois de entregue ou retirado;
   * a resposta e o "escondida" são do administrador. Só os métodos de `avaliacoes` mudam o campo (`pedidos.salvar` e
   * `pedidos.criar` nunca). Ver `avaliacoes.ts`.
   */
  avaliacao?: AvaliacaoDoPedido;
  /**
   * Pedido de teste (12/11/2026): feito pela administradora da plataforma na vitrine do Regra 3, sem conta de cliente
   * (só `pedidos.criarDeTeste` marca; nada tira). Fica fora do Relatório e das avaliações; o estoque e a cozinha seguem
   * como num pedido de verdade.
   */
  teste?: true;
}

export type NovoPedido = Omit<Pedido, 'id' | 'numero' | 'criadoEm'>;

/** O tamanho da observação do pedido (10/11/2026). */
export const MAXIMO_DAS_OBSERVACOES = 500;
export const MENSAGEM_OBSERVACAO_LONGA = `A observação pode ter até ${MAXIMO_DAS_OBSERVACOES} letras.`;

/**
 * A observação como fica guardada: texto simples, com as quebras de linha (\n) e sem os caracteres de controle, sem
 * espaços nas pontas; vazia vira `undefined` (o pedido não guarda o campo). O tamanho é conferido em `pedidos.criar`.
 */
export function observacoesLimpas(texto: string): string | undefined {
  // eslint-disable-next-line no-control-regex
  const limpo = texto.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim();
  return limpo || undefined;
}

export const TAMANHO_MAXIMO_DO_COMPROVANTE = 2 * 1024 * 1024;
export const TIPOS_DO_COMPROVANTE = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

export const GRUPOS_DE_PEDIDOS = ['Aguardando pagamento', 'Pagamento feito', 'Em transporte', 'Finalizado'] as const;
export type GrupoDePedidos = (typeof GRUPOS_DE_PEDIDOS)[number];

/** Em que grupo o pedido aparece: a entrega manda; sem entrega em curso, vale o pagamento. */
export function grupoDoPedido(p: Pick<Pedido, 'situacaoDoPagamento' | 'situacaoDaEntrega'>): GrupoDePedidos {
  if (p.situacaoDaEntrega === 'Entregue') return 'Finalizado';
  if (p.situacaoDaEntrega === 'Em transporte') return 'Em transporte';
  return p.situacaoDoPagamento === 'Confirmado' ? 'Pagamento feito' : 'Aguardando pagamento';
}

/** Os pedidos novos começam em 5400 (decisão da dona, etapa 2); os que já existem ficam com o número que têm. */
export const PRIMEIRO_NUMERO_DE_PEDIDO = 5400;

/**
 * O número do próximo pedido a partir do último já usado (contador ou maior número guardado): nunca abaixo do `piso`
 * (5400, o do Regra 3, quando não é dito outro).
 */
export function proximoNumeroDoPedido(ultimoUsado: number, piso: number = PRIMEIRO_NUMERO_DE_PEDIDO): number {
  return Math.max(ultimoUsado + 1, piso);
}

export function numeroDoPedido(n: number): string {
  return `#${String(n).padStart(4, '0')}`;
}

/**
 * O item do pedido. Com `pesoEscolhido` (produto "Por peso"): `quantidade` porções daquele peso, ao preço do peso
 * (`precoDoPeso`), sempre no modo 'unidades'. Sem ele, como sempre. Quem confere se o produto oferece o peso é o servidor.
 */
export function montarItem(p: Produto, e: Embalagem | undefined, modo: ModoDeQuantidade, quantidade: number, pesoEscolhido?: PesoDeVenda): ItemDoPedido {
  if (pesoEscolhido !== undefined) {
    const precoAplicado = precoDoPeso(p, e, pesoEscolhido);
    return { produtoId: p.id, nome: p.nome, modo: 'unidades', quantidade, pesoEscolhido, precoAplicado, valor: arredondar(precoAplicado * quantidade) };
  }
  const precoAplicado = arredondar(modo === 'unidades' ? valorUnitario(p, e) : valorPorPessoa(p, e));
  return { produtoId: p.id, nome: p.nome, modo, quantidade, precoAplicado, valor: arredondar(precoAplicado * quantidade) };
}

/**
 * O subtotal dos itens e o total: o subtotal menos o desconto do cupom (só nos produtos) mais o frete calculado (o frete
 * "a combinar" não entra).
 */
export function totais(itens: ItemDoPedido[], frete?: FreteDoPedido, desconto = 0): { subtotal: number; total: number } {
  const subtotal = arredondar(itens.reduce((soma, i) => soma + i.valor, 0));
  return { subtotal, total: arredondar(subtotal - desconto + valorQueEntraNoTotal(frete)) };
}

/** "2 unidades", "30 pessoas" e, no item por peso, "2 × 1 kg". */
export function rotuloDaQuantidade(item: Pick<ItemDoPedido, 'quantidade'> & Partial<Pick<ItemDoPedido, 'modo' | 'pesoEscolhido'>>): string {
  if (item.pesoEscolhido && item.modo !== 'pessoas') return `${item.quantidade} × ${rotuloDoPeso(item.pesoEscolhido)}`;
  if (item.modo === 'pessoas') return `${item.quantidade} pessoas`;
  return `${item.quantidade} ${item.quantidade === 1 ? 'unidade' : 'unidades'}`;
}

export function comComprovante(pedido: Pedido, c: Comprovante): Pedido {
  if (pedido.cancelamento) throw new Error(MENSAGEM_PEDIDO_CANCELADO);
  if (pedido.situacaoDoPagamento !== 'Aguardando pagamento' && pedido.situacaoDoPagamento !== 'Comprovante enviado') {
    throw new Error(
      pedido.situacaoDoPagamento === 'Confirmado' ? 'O pagamento deste pedido já foi confirmado.' : 'O pagamento já está em análise.',
    );
  }
  return { ...pedido, comprovante: c, situacaoDoPagamento: 'Comprovante enviado' };
}

/** Mensagem curta quando o pedido tenta sair de "A preparar" antes do pagamento confirmado. */
export const MENSAGEM_AGUARDANDO_CONFIRMACAO = 'Aguardando confirmação do pagamento.';
/** O pedido por PIX só nasce com o comprovante (decisão da dona de 07/10/2026). */
export const MENSAGEM_PIX_SEM_COMPROVANTE = 'Anexe o comprovante do PIX para confirmar.';

/** O preparo só começa com o pagamento confirmado: antes disso o pedido não sai de "A preparar". */
export function podeMudarEntrega(p: Pick<Pedido, 'situacaoDoPagamento' | 'situacaoDaEntrega'>, nova: SituacaoDaEntrega): boolean {
  return p.situacaoDaEntrega !== 'A preparar' || nova === 'A preparar' || p.situacaoDoPagamento === 'Confirmado';
}

/** Troca a situação do pagamento; ao confirmar, um pedido ainda "A preparar" vai para "Em preparação". */
export function comPagamento(p: Pedido, situacao: SituacaoDoPagamento): Pedido {
  const comecaPreparo = situacao === 'Confirmado' && p.situacaoDaEntrega === 'A preparar';
  return { ...p, situacaoDoPagamento: situacao, ...(comecaPreparo && { situacaoDaEntrega: 'Em preparação' as const }) };
}

/** Como o cliente lê o pagamento: em análise (com ou sem comprovante) ou confirmado, já em preparo. */
export function rotuloDoPagamentoAoCliente(s: SituacaoDoPagamento): string {
  if (s === 'Confirmado') return 'Pagamento confirmado, em preparo';
  if (s === 'Aguardando pagamento') return 'Aguardando pagamento';
  return 'Pagamento em análise';
}

/** A situação que uma mudança em lote troca: só uma por vez. */
export type CampoDeSituacao = 'situacaoDoPagamento' | 'situacaoDaEntrega';

/** Vários pedidos, um campo e o valor novo dele. */
export interface MudancaEmLote {
  ids: string[];
  campo: CampoDeSituacao;
  valor: SituacaoDoPagamento | SituacaoDaEntrega;
}

/** O que aconteceu com cada pedido do lote: alterado (de, para) ou não alterado, com o motivo. */
export interface ResultadoDaMudanca {
  id: string;
  numero?: number;
  cliente?: string;
  alterado: boolean;
  motivo?: string;
  de?: string;
  para?: string;
  /** Ao confirmar o pagamento de um pedido "A preparar", a entrega passa junto para esta situação (a mesma regra da troca de um pedido só). */
  entregaTambem?: SituacaoDaEntrega;
}

export const MENSAGEM_PEDIDO_NAO_ENCONTRADO = 'Pedido não encontrado.';
export const MENSAGEM_PEDIDO_NA_LIXEIRA = 'O pedido está na lixeira.';
export const MENSAGEM_JA_NESSA_SITUACAO = 'O pedido já está nessa situação.';

export function situacaoValida(campo: unknown, valor: unknown): boolean {
  if (campo === 'situacaoDoPagamento') return (SITUACOES_DO_PAGAMENTO as readonly unknown[]).includes(valor);
  if (campo === 'situacaoDaEntrega') return (SITUACOES_DA_ENTREGA as readonly unknown[]).includes(valor);
  return false;
}

/**
 * Troca uma situação de um pedido pelas MESMAS regras da troca de um pedido só: o pagamento passa por `comPagamento`
 * (confirmar leva "A preparar" para "Em preparação") e a entrega por `podeMudarEntrega` (não sai de "A preparar" antes
 * do pagamento confirmado). Quando a regra não deixa, o pedido volta como estava, com o motivo. Só o campo escolhido
 * muda (mais a entrega, na confirmação do pagamento).
 */
export function mudarSituacao(p: Pedido, campo: CampoDeSituacao, valor: SituacaoDoPagamento | SituacaoDaEntrega): { pedido: Pedido; resultado: ResultadoDaMudanca } {
  const base = { id: p.id, numero: p.numero, cliente: p.dados?.nomeCompleto, de: p[campo], para: valor };
  const recusa = (motivo: string) => ({ pedido: p, resultado: { ...base, alterado: false, motivo } });
  if (p.excluidoEm) return recusa(MENSAGEM_PEDIDO_NA_LIXEIRA);
  if (p.cancelamento) return recusa(MENSAGEM_PEDIDO_CANCELADO);
  if (p[campo] === valor) return recusa(MENSAGEM_JA_NESSA_SITUACAO);
  if (campo === 'situacaoDoPagamento') {
    const pedido = comPagamento(p, valor as SituacaoDoPagamento);
    const andou = pedido.situacaoDaEntrega !== p.situacaoDaEntrega;
    return { pedido, resultado: { ...base, alterado: true, ...(andou && { entregaTambem: pedido.situacaoDaEntrega }) } };
  }
  if (!podeMudarEntrega(p, valor as SituacaoDaEntrega)) return recusa(MENSAGEM_AGUARDANDO_CONFIRMACAO);
  return { pedido: { ...p, situacaoDaEntrega: valor as SituacaoDaEntrega }, resultado: { ...base, alterado: true } };
}

/**
 * O cancelamento do pedido (decisão da dona de 13/10/2026). É um campo à parte: as situações do pagamento e da entrega
 * ficam como estavam, e é por isso que reabrir devolve o pedido exatamente ao ponto em que parou. Diferente da Lixeira
 * (`excluidoEm`), que continua como é. Pedidos antigos não têm o campo e estão ativos.
 */
export interface CancelamentoDoPedido {
  em: string;
  motivo?: string;
  /** Quem cancelou, quando a sessão tem um nome. */
  por?: string;
}
export const MAXIMO_DO_MOTIVO_DO_CANCELAMENTO = 300;
export const MENSAGEM_PEDIDO_CANCELADO = 'O pedido está cancelado.';
export const MENSAGEM_PEDIDO_JA_ENTREGUE = 'O pedido já foi entregue.';

export const estaCancelado = (p: Pick<Pedido, 'cancelamento'>): boolean => !!p.cancelamento;

/** O pedido conta como ativo nas listas de trabalho (entregas, produção, avisos): fora da lixeira e não cancelado. */
export const estaAtivo = (p: Pick<Pedido, 'cancelamento' | 'excluidoEm'>): boolean => !p.excluidoEm && !p.cancelamento;

const textoCurto = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, MAXIMO_DO_MOTIVO_DO_CANCELAMENTO).trim() : '');

/**
 * Cancela: guarda quando, o motivo (opcional) e quem (opcional). As situações não mudam. Repetir num pedido já
 * cancelado devolve o pedido como está (o primeiro cancelamento fica). Recusa o pedido na lixeira e o já entregue.
 */
export function cancelarPedido(p: Pedido, dados: { motivo?: unknown; por?: unknown } | undefined, agora: string): Pedido {
  if (p.cancelamento) return p;
  if (p.excluidoEm) throw new Error(MENSAGEM_PEDIDO_NA_LIXEIRA);
  if (p.situacaoDaEntrega === 'Entregue') throw new Error(MENSAGEM_PEDIDO_JA_ENTREGUE);
  const motivo = textoCurto(dados?.motivo);
  const por = textoCurto(dados?.por);
  return { ...p, cancelamento: { em: agora, ...(motivo && { motivo }), ...(por && { por }) } };
}

/** Reabre: tira o cancelamento; o pagamento e a entrega voltam a valer como estavam. Repetir não muda nada. */
export function reabrirPedido(p: Pedido): Pedido {
  if (!p.cancelamento) return p;
  const { cancelamento: _fora, ...ativo } = p;
  return ativo;
}

/**
 * Todas as tarefas de produção do pedido foram concluídas: o pedido passa a "Pronto" sozinho, pelas regras de sempre
 * (`mudarSituacao`). Só anda o pedido ativo, com o pagamento confirmado, que está "A preparar" ou "Em preparação";
 * quem já está em "Pronto", "Em transporte" ou "Entregue" não volta. Devolve `null` quando não há o que mudar.
 */
export function prontoPelaProducao(p: Pedido, agora: string): Pedido | null {
  if (!estaAtivo(p) || p.situacaoDoPagamento !== 'Confirmado') return null;
  if (p.situacaoDaEntrega !== 'A preparar' && p.situacaoDaEntrega !== 'Em preparação') return null;
  const { pedido, resultado } = mudarSituacao(p, 'situacaoDaEntrega', 'Pronto');
  return resultado.alterado ? { ...pedido, prontoPelaProducao: { em: agora } } : null;
}

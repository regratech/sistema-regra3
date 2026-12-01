import type { Preparo } from '@/encomendas/dominio/estoque';
import { converter, mesmaGrandeza } from '@/encomendas/dominio/insumos';
import { rotuloDaQuantidade, type Pedido } from '@/encomendas/dominio/pedidos';
import type { Produto, Receita } from '@/encomendas/dominio/produtos';
import {
  etapasDoProduto,
  etapasUsadasPor,
  preparoDaEtapa,
  tarefaAberta,
  unidadesDoItem,
  type ConferenciaDaTarefa,
  type LinhaDaBaixa,
  type MotivoSemConta,
  type TarefaDeProducao,
} from '@/encomendas/dominio/tarefas';

/**
 * A comanda da cozinha (pedido da dona de 14/10/2026). O pedido com pagamento confirmado chega INTEIRO à cozinha, sem
 * ninguém precisar escolher etapas ou liberar nada: a Ordem de Produção não divide mais o pedido. É a cozinha que decide
 * o que fazer e quando: cada produto mostra as etapas da receita (os preparos da planilha), na ordem em que são feitas,
 * o que já está pronto no estoque (Preparos Prontos) e o que falta. Começar uma etapa cria a tarefa dela (com todas as
 * unidades do pedido) e baixa o estoque uma vez só, pelas regras de sempre (`repositorios-cozinha.ts`).
 *
 * Situações de uma etapa:
 * - A Fazer: ninguém começou, e o que ela usa já está pronto.
 * - Aguardando: ninguém começou, e falta terminar uma etapa que ela usa (a massa antes da montagem).
 * - Em Andamento: começou (o estoque já foi baixado).
 * - Pronta: concluída em todas as unidades do pedido.
 * - Pronto no Estoque: há Preparo Pronto que cobre a etapa; ele é consumido quando a etapa seguinte começar (ou já foi).
 * - Não Precisa: a etapa de cima vem pronta do estoque, então esta não é feita.
 */
export type SituacaoDaEtapa = 'A Fazer' | 'Aguardando' | 'Em Andamento' | 'Pronta' | 'Pronto no Estoque' | 'Não Precisa';
export type SituacaoDoItem = 'A Fazer' | 'Em Andamento' | 'Pronto';

/** Folga das contas com quantidades quebradas. */
const FOLGA = 1e-9;

export interface ProntoNoEstoque {
  preparoId: string;
  nome: string;
  /** Quanto a etapa pede, na unidade do preparo. */
  necessario: number;
  /** O saldo de agora em Preparos Prontos, na unidade do preparo. */
  saldo: number;
  unidade: string;
  /** A etapa seguinte já começou e descontou o preparo dos Preparos Prontos. */
  consumido: boolean;
}

export interface EtapaDaComanda<T extends TarefaDeProducao = TarefaDeProducao> {
  bloco: number;
  nome: string;
  /** A montagem do produto (a última etapa). */
  principal: boolean;
  /** Quanto UMA unidade do produto pede desta etapa, e quanto o pedido inteiro pede, em `unidade`. */
  quantidadePorUnidade: number;
  quantidade: number;
  unidade: string;
  situacao: SituacaoDaEtapa;
  /** Os nomes das etapas que precisam terminar antes desta começar (só em Aguardando). */
  aguardando: string[];
  /** As unidades do pedido que ainda não estão em tarefa nenhuma desta etapa. */
  restantes: number;
  /** As tarefas desta etapa (as canceladas também, para o histórico), a mais antiga primeiro. */
  tarefas: T[];
  prontoNoEstoque?: ProntoNoEstoque;
  /** O Preparo Pronto que guarda o que esta etapa produz (ao concluir, o que foi feito entra nele). */
  preparoDaEtapa?: { id: string; nome: string; unidade: string };
  /** O que esta etapa já descontou dos Preparos Prontos ao começar. */
  preparosDescontados: LinhaDaBaixa[];
  /** O que a etapa vai usar e o estoque de agora, para começar (só quando dá para começar). */
  conferencia?: ConferenciaDaTarefa;
  podeComecar: boolean;
  podeConcluir: boolean;
  /**
   * Quem da equipe da cozinha responde pela etapa (15/10/2026), quando alguém foi escolhido: preenchido pelos
   * repositórios (`comandas`). Escolher não começa, não conclui e não muda nenhuma outra etapa.
   */
  responsavel?: { id: string; nome: string; funcao: string };
}

export interface ItemDaComanda<T extends TarefaDeProducao = TarefaDeProducao> {
  produtoId: string;
  nome: string;
  unidades: number;
  /** Pedido antigo por pessoa: fica fora da cozinha (REGRA PENDENTE). */
  pessoas: number;
  semConta?: MotivoSemConta;
  /**
   * O que o cliente pediu, no item por peso (revisão final de 27/11/2026): "2 × 1 kg", cada peso do pedido. A cozinha
   * conta em unidades de produção (500 g) e mostra isto ao lado. Ausente no item por unidade.
   */
  pesosDoPedido?: string[];
  situacao: SituacaoDoItem;
  /** As etapas na ordem em que são feitas: as que vêm antes primeiro, a montagem por último. */
  etapas: EtapaDaComanda<T>[];
}

type ProdutoDaComanda = Pick<Produto, 'id' | 'nome' | 'pesoReceita' | 'receitaId'> & Partial<Pick<Produto, 'pesoUnitario' | 'vendaPorPeso'>>;
type PreparoDaComanda = Pick<Preparo, 'id' | 'nome' | 'unidade' | 'saldo' | 'receitaId' | 'blocoDaReceita' | 'ativo'>;

/** O que a comanda pergunta ao estoque para mostrar o que a etapa vai usar (a conferência da tarefa, sem gravar nada). */
export type Conferir = (dados: Pick<TarefaDeProducao, 'receitaId' | 'bloco' | 'quantidade' | 'semConta'>) => ConferenciaDaTarefa;

const unidadesEm = (tarefas: readonly TarefaDeProducao[], estado?: TarefaDeProducao['estado']) =>
  tarefas.filter((t) => t.estado !== 'Cancelada' && (estado === undefined || t.estado === estado)).reduce((s, t) => s + t.unidades, 0);

/**
 * Os produtos de um pedido como a cozinha os faz: cada um com as etapas, a situação de cada etapa e o que dá para
 * fazer agora. `conferir` (opcional) traz o que cada etapa que pode começar vai usar do estoque.
 */
export function itensDaComanda<T extends TarefaDeProducao>(
  pedido: Pick<Pedido, 'id' | 'itens' | 'cancelamento'>,
  produtos: readonly ProdutoDaComanda[],
  receitas: readonly Receita[],
  preparos: readonly PreparoDaComanda[],
  tarefas: readonly T[],
  conferir?: Conferir,
): ItemDaComanda<T>[] {
  const ids = [...new Set(pedido.itens.map((i) => i.produtoId))];
  return ids.map((produtoId): ItemDaComanda<T> => {
    const doItem = pedido.itens.filter((i) => i.produtoId === produtoId);
    const produto = produtos.find((p) => p.id === produtoId);
    const nome = produto?.nome ?? doItem[0].nome;
    const unidades = unidadesDoItem(pedido, produtoId, produto, produto ? receitas.find((r) => r.id === produto.receitaId) : undefined);
    const pessoas = doItem.filter((i) => i.modo === 'pessoas').reduce((s, i) => s + i.quantidade, 0);
    const receita = produto ? receitas.find((r) => r.id === produto.receitaId) : undefined;
    const { etapas, semConta } = etapasDoProduto(produto ?? { nome, pesoReceita: 0 }, receita);
    const tarefasDoItem = tarefas.filter((t) => t.pedidoId === pedido.id && t.produtoId === produtoId);
    const porPeso = doItem.filter((i) => i.pesoEscolhido !== undefined && i.modo !== 'pessoas').map(rotuloDaQuantidade);
    const pesos = porPeso.length > 0 ? { pesosDoPedido: porPeso } : {};
    if (!(unidades > 0)) return { produtoId, nome, unidades, pessoas, ...(semConta ? { semConta } : {}), ...pesos, situacao: 'A Fazer', etapas: [] };

    const blocos = new Set(etapas.map((e) => e.bloco));
    const filhos = (bloco: number) => (receita && !semConta ? etapasUsadasPor(receita, bloco).filter((b) => blocos.has(b)) : []);
    const tarefasDe = (bloco: number) => tarefasDoItem.filter((t) => t.bloco === bloco);

    // 1ª passada, de cima (montagem) para baixo: a etapa é necessária? veio do estoque? já foi consumida pela de cima?
    const necessaria = new Map<number, boolean>();
    const consumida = new Map<number, boolean>();
    const situacaoBase = new Map<number, SituacaoDaEtapa>();
    const prontos = new Map<number, ProntoNoEstoque>();
    const visitar = (bloco: number, precisa: boolean, consumidaPeloPai: boolean, caminho: Set<number>) => {
      necessaria.set(bloco, (necessaria.get(bloco) ?? false) || precisa);
      consumida.set(bloco, (consumida.get(bloco) ?? false) || consumidaPeloPai);
      const etapa = etapas.find((e) => e.bloco === bloco)!;
      const dela = tarefasDe(bloco);
      const preparo = !semConta && !etapa.principal ? preparoDaEtapa(preparos, receita?.id, bloco) : undefined;
      let situacao: SituacaoDaEtapa;
      if (unidadesEm(dela) > 0) {
        situacao = unidadesEm(dela, 'Concluída') >= unidades ? 'Pronta' : dela.some((t) => t.estado === 'Em Andamento') ? 'Em Andamento' : 'A Fazer';
      } else if (preparo && consumida.get(bloco)) situacao = 'Pronto no Estoque';
      else if (!necessaria.get(bloco)) situacao = 'Não Precisa';
      else situacao = preparo && cobre(preparo, unidades * etapa.quantidadePorUnidade, etapa.unidade) ? 'Pronto no Estoque' : 'A Fazer';
      if (preparo && situacao === 'Pronto no Estoque') prontos.set(bloco, prontoNoEstoque(preparo, unidades * etapa.quantidadePorUnidade, etapa.unidade, !!consumida.get(bloco)));
      situacaoBase.set(bloco, situacao);
      // as de baixo só são feitas quando esta ainda vai ser feita aqui
      const desceNecessaria = situacao === 'A Fazer';
      for (const filho of filhos(bloco)) {
        if (caminho.has(filho)) continue;
        const preparoDoFilho = preparoDaEtapa(preparos, receita?.id, filho);
        const consumiu = !!preparoDoFilho && dela.some((t) => (t.baixa?.linhas ?? []).some((l) => l.alvo === 'preparo' && l.alvoId === preparoDoFilho.id && l.baixado > FOLGA));
        visitar(filho, desceNecessaria, consumiu, new Set(caminho).add(filho));
      }
    };
    const principal = etapas.find((e) => e.principal) ?? etapas[0];
    visitar(principal.bloco, true, false, new Set([principal.bloco]));

    // 2ª passada: "A Fazer" que ainda espera uma etapa de baixo vira "Aguardando"
    const satisfeita = (b: number) => ['Pronta', 'Pronto no Estoque', 'Não Precisa'].includes(situacaoBase.get(b) ?? 'Não Precisa');
    const ordem = ordemDeFazer(principal.bloco, filhos);
    const etapasDaComanda = ordem.map((bloco): EtapaDaComanda<T> => {
      const e = etapas.find((x) => x.bloco === bloco)!;
      const dela = tarefasDe(bloco);
      const base = situacaoBase.get(bloco) ?? 'Não Precisa';
      const faltando = filhos(bloco).filter((f) => !satisfeita(f));
      const situacao: SituacaoDaEtapa = base === 'A Fazer' && faltando.length ? 'Aguardando' : base;
      const restantes = Math.max(0, unidades - unidadesEm(dela));
      const pendentes = dela.filter((t) => t.estado === 'Planejada' || t.estado === 'Liberada');
      const cancelado = !!pedido.cancelamento;
      const podeComecar = !cancelado && situacao === 'A Fazer' && (restantes > 0 || pendentes.length > 0);
      const preparo = !semConta ? preparoDaEtapa(preparos, receita?.id, bloco) : undefined;
      const unidadesParaComecar = restantes + pendentes.reduce((s, t) => s + t.unidades, 0);
      return {
        bloco,
        nome: e.nome,
        principal: e.principal,
        quantidadePorUnidade: e.quantidadePorUnidade,
        quantidade: unidades * e.quantidadePorUnidade,
        unidade: e.unidade,
        situacao,
        aguardando: situacao === 'Aguardando' ? faltando.map((f) => etapas.find((x) => x.bloco === f)!.nome) : [],
        restantes,
        tarefas: dela,
        ...(prontos.has(bloco) ? { prontoNoEstoque: prontos.get(bloco) } : {}),
        ...(preparo ? { preparoDaEtapa: { id: preparo.id, nome: preparo.nome, unidade: preparo.unidade } } : {}),
        preparosDescontados: dela.flatMap((t) => (t.baixa?.linhas ?? []).filter((l) => l.alvo === 'preparo' && l.baixado > FOLGA)),
        ...(podeComecar && conferir
          ? { conferencia: conferir({ ...(receita && !semConta ? { receitaId: receita.id } : {}), bloco, quantidade: unidadesParaComecar * e.quantidadePorUnidade, ...(semConta ? { semConta } : {}) }) }
          : {}),
        podeComecar,
        podeConcluir: dela.some((t) => t.estado === 'Em Andamento'),
      };
    });
    const montagem = etapasDaComanda.find((e) => e.principal);
    const situacao: SituacaoDoItem = montagem?.situacao === 'Pronta' ? 'Pronto' : tarefasDoItem.some((t) => t.estado !== 'Cancelada') ? 'Em Andamento' : 'A Fazer';
    return { produtoId, nome, unidades, pessoas, ...(semConta ? { semConta } : {}), ...pesos, situacao, etapas: etapasDaComanda };
  });
}

/** O Preparo Pronto tem saldo para a etapa inteira (na mesma medida)? */
function cobre(preparo: PreparoDaComanda, quantidade: number, unidade: string): boolean {
  if (!mesmaGrandeza(unidade, preparo.unidade)) return false;
  return preparo.saldo + FOLGA >= converter(quantidade, unidade, preparo.unidade);
}

function prontoNoEstoque(preparo: PreparoDaComanda, quantidade: number, unidade: string, consumido: boolean): ProntoNoEstoque {
  const necessario = mesmaGrandeza(unidade, preparo.unidade) ? converter(quantidade, unidade, preparo.unidade) : quantidade;
  return { preparoId: preparo.id, nome: preparo.nome, necessario, saldo: preparo.saldo, unidade: mesmaGrandeza(unidade, preparo.unidade) ? preparo.unidade : unidade, consumido };
}

/** A ordem de fazer: primeiro as etapas de baixo (a massa), por último a montagem (cada uma uma vez só). */
function ordemDeFazer(principal: number, filhos: (b: number) => number[]): number[] {
  const ordem: number[] = [];
  const visitar = (b: number, caminho: Set<number>) => {
    for (const f of filhos(b)) if (!caminho.has(f)) visitar(f, new Set(caminho).add(f));
    if (!ordem.includes(b)) ordem.push(b);
  };
  visitar(principal, new Set([principal]));
  return ordem;
}

/** O produto da lista e a receita dele (a unidade de produção depende dos dois). */
function produtoEReceita<P extends Pick<Produto, 'id'> & Partial<Pick<Produto, 'receitaId'>>>(id: string, produtos: readonly P[], receitas: readonly Receita[]): [P | undefined, Receita | undefined] {
  const produto = produtos.find((p) => p.id === id);
  return [produto, produto?.receitaId ? receitas.find((r) => r.id === produto.receitaId) : undefined];
}

/**
 * O pedido está pronto na cozinha: cada produto pedido por unidade tem a montagem concluída em todas as unidades e
 * nenhuma tarefa do pedido está em curso. Substitui a regra de 13/10/2026 ("todas as tarefas concluídas"), que deixava
 * o pedido pronto ao concluir só a primeira etapa quando a cozinha ainda não tinha começado as outras. `produtos` e
 * `receitas` dão a unidade de produção (2 × 1 kg de um produto vendido por peso são 4 unidades de 500 g a concluir).
 */
export function pedidoProntoNaCozinha(
  pedido: Pick<Pedido, 'id' | 'itens'>,
  tarefas: readonly Pick<TarefaDeProducao, 'pedidoId' | 'produtoId' | 'bloco' | 'estado' | 'unidades'>[],
  produtos: readonly (Pick<Produto, 'id'> & Partial<Pick<Produto, 'receitaId' | 'pesoReceita' | 'pesoUnitario' | 'vendaPorPeso'>>)[] = [],
  receitas: readonly Receita[] = [],
): boolean {
  const ids = [...new Set(pedido.itens.filter((i) => i.modo === 'unidades' && i.quantidade > 0).map((i) => i.produtoId))];
  if (!ids.length) return false;
  const doPedido = tarefas.filter((t) => t.pedidoId === pedido.id);
  if (doPedido.some(tarefaAberta)) return false;
  return ids.every(
    (id) =>
      doPedido.filter((t) => t.produtoId === id && t.bloco === 0 && t.estado === 'Concluída').reduce((s, t) => s + t.unidades, 0) >=
      unidadesDoItem(pedido, id, ...produtoEReceita(id, produtos, receitas)),
  );
}

/** Uma etapa que ainda falta para a comanda ficar pronta. */
export interface PendenciaDaComanda {
  produto: string;
  etapa: string;
  situacao: SituacaoDaEtapa;
  /** Os nomes das etapas que precisam terminar antes (só em Aguardando). */
  aguardando: string[];
}

/**
 * O que ainda falta para a comanda ficar pronta ("Concluir Comanda", 15/10/2026): as etapas A Fazer, Aguardando ou Em
 * Andamento dos produtos pedidos por unidade, na ordem de fazer. Vazio quando não falta nada.
 */
export function pendenciasDaComanda(itens: readonly Pick<ItemDaComanda, 'nome' | 'unidades' | 'etapas'>[]): PendenciaDaComanda[] {
  return itens
    .filter((i) => i.unidades > 0)
    .flatMap((i) =>
      i.etapas
        .filter((e) => e.situacao === 'A Fazer' || e.situacao === 'Aguardando' || e.situacao === 'Em Andamento')
        .map((e) => ({ produto: i.nome, etapa: e.nome, situacao: e.situacao, aguardando: e.aguardando })),
    );
}

/** O que o cliente pediu, ao lado da contagem do item por peso: " (2 × 1 kg)"; no item por unidade, nada. */
export const pesosDoPedidoNaComanda = (item: Pick<ItemDaComanda, 'pesosDoPedido'>): string =>
  item.pesosDoPedido?.length ? ` (${item.pesosDoPedido.join(', ')})` : ''; // TEXTO NOVO

/** "Ana Souza" → "Ana": a cozinha vê só o primeiro nome do cliente. */
export const primeiroNome = (nomeCompleto: string | undefined): string => (nomeCompleto ?? '').trim().split(/\s+/)[0] ?? '';

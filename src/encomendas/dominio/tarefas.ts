import { normalizarNome, pesoDoPreparo } from './custos';
import { ErroDeAcesso } from './erros';
import type { Preparo } from './estoque';
import { ehReceitaNova, necessidadesDaReceita, type Cadastro } from './fichas';
import { converter, ehUnidade, insumoPeloNome, lerUnidade, mesmaGrandeza, type Unidade } from './insumos';
import type { Pedido } from './pedidos';
import { entraNaProducao } from './producao';
import type { Produto, Receita } from './produtos';
import { gramasPorUnidadeDeProducao, unidadesEquivalentes, type DadosDaUnidadeDeProducao } from './unidade-de-producao';

/**
 * Tarefas de produção (etapa 2). Cada tarefa é de UM pedido, de um produto dele e de uma etapa da receita (um preparo
 * da planilha: massa, recheio…), com a quantidade escolhida. Tarefas de pedidos diferentes nunca se juntam: as visões
 * por preparo só agrupam na tela, e cada tarefa continua com o seu pedido.
 *
 * Estados: Planejada (escolhida na Produção, a cozinha ainda não faz) → Liberada (a cozinha pode começar) → Em
 * Andamento (a cozinha começou: é AQUI que o estoque é baixado, uma vez só) → Concluída. Cancelada pode vir de
 * Planejada, Liberada ou Em Andamento; cancelar depois da baixa pede a devolução informada por quem cancela.
 * Liberada pode voltar a Planejada (ainda não houve baixa). Concluída e Cancelada não mudam mais.
 * Não foi preciso criar o estado "Precisa De Correção".
 */
export const ESTADOS_DA_TAREFA = ['Planejada', 'Liberada', 'Em Andamento', 'Concluída', 'Cancelada'] as const;
export type EstadoDaTarefa = (typeof ESTADOS_DA_TAREFA)[number];

const TRANSICOES: Record<EstadoDaTarefa, readonly EstadoDaTarefa[]> = {
  Planejada: ['Liberada', 'Cancelada'],
  Liberada: ['Em Andamento', 'Planejada', 'Cancelada'],
  'Em Andamento': ['Concluída', 'Cancelada'],
  Concluída: [],
  Cancelada: [],
};

export const podeMudarEstado = (de: EstadoDaTarefa, para: EstadoDaTarefa): boolean => TRANSICOES[de]?.includes(para) ?? false;
export const proximosEstados = (de: EstadoDaTarefa): readonly EstadoDaTarefa[] => TRANSICOES[de] ?? [];
/** Tarefa ainda em curso (conta nas unidades já escolhidas do pedido e aparece como trabalho a fazer). */
export const tarefaAberta = (t: Pick<TarefaDeProducao, 'estado'>) => t.estado !== 'Concluída' && t.estado !== 'Cancelada';

/**
 * O pedido está pronto pela produção: tem pelo menos uma tarefa concluída e nenhuma em curso (as canceladas não contam).
 * Decisão da dona de 13/10/2026.
 */
export const todasConcluidas = (doPedido: readonly Pick<TarefaDeProducao, 'estado'>[]): boolean =>
  doPedido.some((t) => t.estado === 'Concluída') && !doPedido.some(tarefaAberta);

export function exigirTransicao(de: EstadoDaTarefa, para: EstadoDaTarefa): void {
  if (!podeMudarEstado(de, para)) throw new ErroDeAcesso(`A tarefa está ${de.toLocaleLowerCase('pt-BR')}: não pode passar para ${para.toLocaleLowerCase('pt-BR')}.`);
}

/** Folga das contas com quantidades quebradas. */
const FOLGA = 1e-9;

/** Uma etapa da receita de um produto: um preparo (bloco) da planilha alcançado a partir do preparo principal. */
export interface EtapaDoProduto {
  /** Índice do preparo na receita. */
  bloco: number;
  nome: string;
  /** O preparo principal (a montagem do produto). */
  principal: boolean;
  /** Quanto desta etapa UMA unidade do produto pede, em `unidade`. */
  quantidadePorUnidade: number;
  unidade: string;
}

/**
 * Por que o produto não tem etapas com conta de estoque. `receita-nova` é das tarefas antigas, de antes da regra do
 * peso (14/10/2026): elas continuam sem baixa.
 */
export type MotivoSemConta = 'sem-receita' | 'receita-nova' | 'receita-nova-sem-peso' | 'receita-nova-sem-rendimento';

export const MENSAGEM_SEM_CONTA: Record<MotivoSemConta, string> = {
  'sem-receita': 'Produto sem receita da planilha: a tarefa não baixa o estoque.',
  'receita-nova': 'Receita nova sem proporção por unidade do produto: a tarefa não baixa o estoque.',
  'receita-nova-sem-peso': 'Receita nova: falta o peso de 1 unidade do produto (g) para saber quanto da receita cada unidade usa. A tarefa não baixa o estoque.',
  'receita-nova-sem-rendimento':
    'Receita nova sem rendimento em peso (g ou kg): não é possível calcular quanto da receita cada unidade do produto usa. A tarefa não baixa o estoque.',
};

/** O rendimento de uma receita nova em gramas; `null` quando não é peso (ml, L, und) ou não é maior que zero. */
export function rendimentoEmGramas(receita: Pick<Receita, 'rendimento'>): number | null {
  const r = receita.rendimento;
  if (!r || !(r.quantidade > 0) || !mesmaGrandeza(r.unidade, 'g')) return null;
  return converter(r.quantidade, r.unidade, 'g');
}

export interface EtapasDoProduto {
  etapas: EtapaDoProduto[];
  /** Quando existe, há uma etapa só (o produto inteiro), sem baixa de estoque. */
  semConta?: MotivoSemConta;
}

/** A linha `j` do preparo `i` usa outro preparo da mesma receita? Devolve o índice dele. */
function preparoDaLinha(r: Receita, i: number, j: number): number | null {
  const alvo = r.blocos[i].ligacoes?.[j] ?? null;
  return alvo !== null && alvo !== i && r.blocos[alvo] !== undefined ? alvo : null;
}

/** Os outros preparos da receita que o preparo `bloco` usa diretamente (as etapas que vêm antes dele), sem repetir. */
export function etapasUsadasPor(r: Receita, bloco: number): number[] {
  const b = r.blocos[bloco];
  if (!b) return [];
  return [...new Set(b.ingredientes.map((_, j) => preparoDaLinha(r, bloco, j)).filter((x): x is number => x !== null))];
}

/**
 * As etapas de um produto, com quanto de cada uma (em gramas, como a planilha) uma unidade pede: a mesma conta da
 * Produção (`ingredientesParaComprar`): o preparo principal pesa `pesoReceita` e cada preparo ligado recebe a parte dele.
 * Produto sem receita da planilha fica com uma etapa só, o produto inteiro, sem baixa de estoque.
 *
 * Receita nova (regra da dona de 14/10/2026): uma etapa só, o produto inteiro, medida em gramas pelo peso de 1 unidade
 * do produto (`pesoUnitario`). Uma unidade usa (peso ÷ rendimento) da receita: a torta de 500 g de uma receita que
 * rende 2 kg usa 1/4 de cada componente (ver `conferirTarefa`). Sem o peso do produto, ou com o rendimento em outra
 * medida (ml, L, und), fica sem baixa e o aviso diz o que falta.
 */
export function etapasDoProduto(produto: Pick<Produto, 'nome' | 'pesoReceita'> & Partial<Pick<Produto, 'pesoUnitario' | 'vendaPorPeso'>>, receita: Receita | undefined): EtapasDoProduto {
  const inteiro = (semConta: MotivoSemConta): EtapasDoProduto => ({
    etapas: [{ bloco: 0, nome: produto.nome, principal: true, quantidadePorUnidade: 1, unidade: 'und' }],
    semConta,
  });
  if (!receita) return inteiro('sem-receita');
  // as gramas de 1 unidade de produção (o produto vendido por peso: 500 g; `gramasPorUnidadeDeProducao`)
  const gramas = gramasPorUnidadeDeProducao(produto, receita);
  if (ehReceitaNova(receita)) {
    if (!(gramas > 0)) return inteiro('receita-nova-sem-peso');
    if (rendimentoEmGramas(receita) === null) return inteiro('receita-nova-sem-rendimento');
    return { etapas: [{ bloco: 0, nome: produto.nome, principal: true, quantidadePorUnidade: gramas, unidade: 'g' }] };
  }
  const peso = receita.blocos.length ? pesoDoPreparo(receita.blocos[0]) : 0;
  if (!(peso > 0) || !(gramas > 0)) return inteiro('sem-receita');

  const quantidades = new Map<number, number>();
  const descer = (i: number, gramas: number, caminho: Set<number>) => {
    quantidades.set(i, (quantidades.get(i) ?? 0) + gramas);
    const b = receita.blocos[i];
    const pesoDoBloco = pesoDoPreparo(b);
    if (!(pesoDoBloco > 0)) return;
    b.ingredientes.forEach((l, j) => {
      const alvo = preparoDaLinha(receita, i, j);
      if (alvo === null || caminho.has(alvo)) return;
      descer(alvo, (gramas / pesoDoBloco) * (l[4] ?? 0), new Set(caminho).add(alvo));
    });
  };
  descer(0, gramas, new Set([0]));
  const etapas = [...quantidades.entries()]
    .sort(([a], [b]) => a - b)
    .map(([bloco, quantidadePorUnidade]) => ({ bloco, nome: receita.blocos[bloco].nome, principal: bloco === 0, quantidadePorUnidade, unidade: 'g' }));
  return { etapas };
}

/** O que uma etapa usa diretamente: um insumo, ou outro preparo da receita (que é outra etapa, com a tarefa dela). */
export interface LinhaDaEtapa {
  tipo: 'insumo' | 'interno';
  nome: string;
  quantidade: number;
  unidade: string;
  /** Na linha `interno`: o preparo da receita que ela usa. */
  bloco?: number;
}

/**
 * As linhas diretas do preparo `bloco` para produzir `gramas` dele (quantidade bruta × gramas ÷ peso do preparo). As
 * linhas ligadas a outro preparo NÃO descem: o outro preparo é outra etapa, e é a tarefa dele que usa os insumos dele.
 */
export function linhasDaEtapa(receita: Receita, bloco: number, gramas: number): LinhaDaEtapa[] {
  const b = receita.blocos[bloco];
  const peso = b ? pesoDoPreparo(b) : 0;
  if (!b || !(peso > 0)) return [];
  const fator = gramas / peso;
  return b.ingredientes.map((l, j): LinhaDaEtapa => {
    const alvo = preparoDaLinha(receita, bloco, j);
    const quantidade = (l[4] ?? 0) * fator;
    return alvo === null ? { tipo: 'insumo', nome: l[0], quantidade, unidade: l[2] } : { tipo: 'interno', nome: receita.blocos[alvo].nome, quantidade, unidade: 'g', bloco: alvo };
  });
}

/**
 * O preparo pronto (estoque de Preparos Prontos) que guarda o que esta etapa produz, quando a dona cadastrou um. O
 * preparo desativado não conta: a cozinha não o consome nem registra nele.
 */
export function preparoDaEtapa<T extends Pick<Preparo, 'receitaId' | 'blocoDaReceita' | 'ativo'>>(preparos: readonly T[], receitaId: string | undefined, bloco: number): T | undefined {
  if (!receitaId) return undefined;
  return preparos.find((p) => p.ativo !== false && p.receitaId === receitaId && (p.blocoDaReceita ?? 0) === bloco);
}

/** O que aconteceu com a tarefa, em ordem (o histórico que a tela mostra). */
export interface EventoDaTarefa {
  em: string;
  acao: 'Criada' | 'Liberada' | 'Voltou a Planejada' | 'Atribuída' | 'Sem Responsável' | 'Iniciada' | 'Concluída' | 'Cancelada';
  responsavel?: string;
  /** Texto fixo do sistema (o que aconteceu com o estoque). */
  detalhe?: string;
  /** O que a pessoa escreveu (o motivo do cancelamento). */
  motivo?: string;
}

/** Uma linha da baixa do estoque feita ao iniciar a tarefa: o necessário, o que saiu e o que faltou. */
export interface LinhaDaBaixa {
  alvo: 'insumo' | 'preparo';
  alvoId: string | null;
  nome: string;
  necessario: number;
  baixado: number;
  faltou: number;
  unidade: string;
  /** Não pôde ser baixada: sem cadastro ou unidade de outra medida. */
  problema?: string;
  /** Preparo da receita sem Preparo Pronto cadastrado: é feito na tarefa da etapa dele, nada a baixar aqui. */
  semEstoque?: boolean;
}

export type DecisaoNaFalta = 'recusar' | 'baixar-o-que-existe';

export interface BaixaDaTarefa {
  em: string;
  /** `completa`: tudo o que era necessário saiu. `baixar-o-que-existe`: o responsável mandou seguir com o que havia. */
  decisao: 'completa' | 'baixar-o-que-existe';
  linhas: LinhaDaBaixa[];
}

/** O que o responsável disse que volta ao estoque ao cancelar uma tarefa já baixada. */
export interface Devolucao {
  alvo: 'insumo' | 'preparo';
  alvoId: string;
  quantidade: number;
  unidade?: string;
}

export interface TarefaDeProducao {
  id: string;
  pedidoId: string;
  /** Retrato do número do pedido (a tarefa continua identificável mesmo sem o pedido). */
  pedidoNumero: number;
  produtoId: string;
  produtoNome: string;
  receitaId?: string;
  bloco: number;
  /** Nome da etapa (do preparo da receita) na hora em que a tarefa nasceu. */
  etapa: string;
  principal: boolean;
  /** De quantas unidades do produto DESTE pedido a tarefa cuida. */
  unidades: number;
  /** Quanto produzir da etapa, em `unidade` (unidades × o que uma unidade pede). */
  quantidade: number;
  unidade: string;
  /** A tarefa não baixa o estoque (produto sem receita da planilha ou com receita nova). */
  semConta?: MotivoSemConta;
  estado: EstadoDaTarefa;
  /** Quem da equipe da cozinha está encarregado. */
  responsavelId?: string;
  criadaEm: string;
  baixa?: BaixaDaTarefa;
  devolucao?: { em: string; responsavel: string; motivo?: string; linhas: (Required<Devolucao> & { nome: string })[] };
  /** O que entrou em Preparos Prontos ao concluir (uma vez só). */
  producaoRegistrada?: { em: string; preparoId: string; nome: string; quantidade: number; unidade: string };
  historico: EventoDaTarefa[];
}

/**
 * Quantas unidades de produção do produto o pedido tem (só as pedidas por unidade; REGRA PENDENTE: pedidos antigos por
 * pessoa). O item por peso vale `quantidade × pesoEscolhido ÷ 500` (`unidadesEquivalentes`); o item sem peso (todos os
 * pedidos de antes), a quantidade, como sempre, ou a escala antiga se o produto passou a ser vendido por peso. A
 * `receita` diz se a escala antiga é a da receita nova (`pesoUnitario`) ou a da planilha (`pesoReceita`).
 */
export function unidadesDoItem(pedido: Pick<Pedido, 'itens'>, produtoId: string, produto?: DadosDaUnidadeDeProducao, receita?: Pick<Receita, 'componentes'>): number {
  return pedido.itens.filter((i) => i.produtoId === produtoId).reduce((s, i) => s + unidadesEquivalentes(i, produto, receita), 0);
}

/** Quantas unidades de uma etapa (de um produto de um pedido) já estão em tarefas não canceladas. */
export function unidadesEmTarefas(tarefas: readonly TarefaDeProducao[], pedidoId: string, produtoId: string, bloco: number): number {
  return tarefas.filter((t) => t.pedidoId === pedidoId && t.produtoId === produtoId && t.bloco === bloco && t.estado !== 'Cancelada').reduce((s, t) => s + t.unidades, 0);
}

export interface EtapaEscolhida {
  bloco: number;
  unidades: number;
}

export const MENSAGEM_PEDIDO_FORA_DA_PRODUCAO = 'Só entram na produção os pedidos com pagamento confirmado, fora da lixeira e ainda não entregues.';

/**
 * As tarefas novas de um produto de um pedido: uma por etapa escolhida, com as unidades escolhidas (dá para escolher só
 * parte: de três tortas, três massas hoje e dois recheios). Recusa pedido fora da produção, etapa que não é do produto,
 * unidades que não são um número inteiro maior que zero e mais unidades do que o pedido ainda tem por escolher.
 */
export function novasTarefas(
  pedido: Pedido,
  produto: Pick<Produto, 'id' | 'nome' | 'pesoReceita' | 'receitaId'> & Partial<Pick<Produto, 'pesoUnitario' | 'vendaPorPeso'>>,
  receita: Receita | undefined,
  existentes: readonly TarefaDeProducao[],
  escolhidas: readonly EtapaEscolhida[],
  retrato: { agora: string; id(): string; liberar?: boolean },
): TarefaDeProducao[] {
  if (!entraNaProducao(pedido)) throw new ErroDeAcesso(MENSAGEM_PEDIDO_FORA_DA_PRODUCAO);
  const pedidas = unidadesDoItem(pedido, produto.id, produto, receita);
  if (!(pedidas > 0)) throw new ErroDeAcesso('Este pedido não tem unidades deste produto.');
  if (!Array.isArray(escolhidas) || !escolhidas.length) throw new ErroDeAcesso('Escolha pelo menos uma etapa.');
  const { etapas, semConta } = etapasDoProduto(produto, receita);
  const vistos = new Set<number>();
  return escolhidas.map((e): TarefaDeProducao => {
    const etapa = etapas.find((x) => x.bloco === e?.bloco);
    if (!etapa || vistos.has(etapa.bloco)) throw new ErroDeAcesso('Etapa inválida para este produto.');
    vistos.add(etapa.bloco);
    if (!(Number.isInteger(e.unidades) && e.unidades > 0)) throw new ErroDeAcesso('A quantidade de cada etapa precisa ser um número inteiro maior que zero.');
    const restantes = pedidas - unidadesEmTarefas(existentes, pedido.id, produto.id, etapa.bloco);
    if (e.unidades > restantes)
      throw new ErroDeAcesso(`${etapa.nome}: o pedido só tem ${restantes} ${restantes === 1 ? 'unidade' : 'unidades'} sem tarefa.`);
    const historico: EventoDaTarefa[] = [{ em: retrato.agora, acao: 'Criada' }, ...(retrato.liberar ? [{ em: retrato.agora, acao: 'Liberada' as const }] : [])];
    return {
      id: retrato.id(),
      pedidoId: pedido.id,
      pedidoNumero: pedido.numero,
      produtoId: produto.id,
      produtoNome: produto.nome,
      ...(receita && !semConta ? { receitaId: receita.id } : {}),
      bloco: etapa.bloco,
      etapa: etapa.nome,
      principal: etapa.principal,
      unidades: e.unidades,
      quantidade: e.unidades * etapa.quantidadePorUnidade,
      unidade: etapa.unidade,
      ...(semConta ? { semConta } : {}),
      estado: retrato.liberar ? 'Liberada' : 'Planejada',
      criadaEm: retrato.agora,
      historico,
    };
  });
}

/** Uma linha do que a tarefa vai usar, comparada com o estoque de agora. */
export interface LinhaDaConferencia {
  alvo: 'insumo' | 'preparo';
  alvoId: string | null;
  nome: string;
  necessario: number;
  /** A unidade do cadastro quando dá para converter; senão, a da receita. */
  unidade: string;
  /** Saldo em estoque em `unidade`; `null` sem cadastro, com unidade de outra medida ou sem estoque próprio. */
  saldo: number | null;
  falta: number;
  problema?: string;
  semEstoque?: boolean;
}

export interface ConferenciaDaTarefa {
  linhas: LinhaDaConferencia[];
  /** Por que não há o que baixar (tarefa sem conta, receita que não existe mais). */
  aviso?: string;
}

type DadosDaConferencia = Pick<TarefaDeProducao, 'receitaId' | 'bloco' | 'quantidade' | 'semConta'>;

/**
 * O que a tarefa usa e o que há no estoque. Insumo: pelo nome (sem acento nem maiúsculas), na unidade do cadastro;
 * unidade de outra medida ou insumo sem cadastro vira `problema` (nunca um palpite). Linha que usa outro preparo da
 * receita: se existe um Preparo Pronto dele, é ESSE estoque que a tarefa usa (os insumos dele não entram de novo); se
 * não existe, a linha fica só informada (`semEstoque`): quem usa os insumos dele é a tarefa da etapa dele.
 * `jaBaixado`: o que esta mesma tarefa já tirou do estoque (chave `alvo|alvoId` → quantidade na unidade do cadastro),
 * devolvido à conta para uma repetição nunca enxergar falta no que ela mesma baixou.
 */
export function conferirTarefa(tarefa: DadosDaConferencia, cadastro: Cadastro, jaBaixado: Readonly<Record<string, number>> = {}): ConferenciaDaTarefa {
  if (tarefa.semConta) return { linhas: [], aviso: MENSAGEM_SEM_CONTA[tarefa.semConta] };
  const receita = cadastro.receitas.find((r) => r.id === tarefa.receitaId);
  const SEM_RECEITA = { linhas: [], aviso: 'A receita desta tarefa não existe mais: nada é baixado do estoque.' };
  if (!receita) return SEM_RECEITA;

  const soma = new Map<string, LinhaDaConferencia>();
  const somar = (l: LinhaDaConferencia) => {
    const chave = `${l.alvo}|${l.alvoId ?? normalizarNome(l.nome)}|${l.unidade}`;
    const atual = soma.get(chave);
    if (atual) atual.necessario += l.necessario;
    else soma.set(chave, l);
  };
  if (ehReceitaNova(receita)) {
    // a tarefa mede o produto em gramas: usa (gramas ÷ rendimento) da receita, com o FC dos insumos
    const rende = rendimentoEmGramas(receita);
    if (rende === null) return { linhas: [], aviso: MENSAGEM_SEM_CONTA['receita-nova-sem-rendimento'] };
    for (const n of necessidadesDaReceita(receita, cadastro, tarefa.quantidade / rende)) {
      const item = n.tipo === 'insumo' ? cadastro.insumos.find((i) => i.id === n.id) : cadastro.preparos.find((p) => p.id === n.id);
      if (!item) {
        const problema = `${n.nome}: ${n.tipo === 'insumo' ? 'insumo' : 'preparo pronto'} sem cadastro.`;
        somar({ alvo: n.tipo, alvoId: null, nome: n.nome, necessario: n.quantidade, unidade: n.unidade, saldo: null, falta: n.quantidade, problema });
      } else somar(comEstoque(n.tipo, item, n.quantidade, n.unidade));
    }
    return { linhas: comSaldo([...soma.values()], jaBaixado) };
  }
  if (!receita.blocos[tarefa.bloco]) return SEM_RECEITA;
  for (const l of linhasDaEtapa(receita, tarefa.bloco, tarefa.quantidade)) {
    if (l.tipo === 'interno') {
      const preparo = preparoDaEtapa(cadastro.preparos, receita.id, l.bloco!);
      if (!preparo) somar({ alvo: 'preparo', alvoId: null, nome: l.nome, necessario: l.quantidade, unidade: l.unidade, saldo: null, falta: 0, semEstoque: true });
      else somar(comEstoque('preparo', preparo, l.quantidade, l.unidade));
      continue;
    }
    const insumo = insumoPeloNome(cadastro.insumos, l.nome);
    if (!insumo)
      somar({ alvo: 'insumo', alvoId: null, nome: l.nome, necessario: l.quantidade, unidade: l.unidade, saldo: null, falta: l.quantidade, problema: `${l.nome}: insumo sem cadastro.` });
    else somar(comEstoque('insumo', insumo, l.quantidade, l.unidade));
  }
  return { linhas: comSaldo([...soma.values()], jaBaixado) };
}

/** A falta de cada linha, com o que a própria tarefa já baixou devolvido ao saldo (a repetição não enxerga falta nisso). */
function comSaldo(linhas: LinhaDaConferencia[], jaBaixado: Readonly<Record<string, number>>): LinhaDaConferencia[] {
  return linhas.map((l) => {
    if (l.saldo === null) return l.problema ? { ...l, falta: l.necessario } : l;
    const saldo = l.saldo + (jaBaixado[`${l.alvo}|${l.alvoId}`] ?? 0);
    const falta = l.necessario - saldo;
    return { ...l, saldo, falta: falta > FOLGA ? falta : 0 };
  });
}

function comEstoque(alvo: 'insumo' | 'preparo', item: { id: string; nome: string; unidade: Unidade; saldo: number }, quantidade: number, unidade: string): LinhaDaConferencia {
  const lida = ehUnidade(unidade) ? unidade : lerUnidade(unidade);
  if (!lida || !mesmaGrandeza(lida, item.unidade))
    return {
      alvo,
      alvoId: item.id,
      nome: item.nome,
      necessario: quantidade,
      unidade,
      saldo: null,
      falta: quantidade,
      problema: `${item.nome}: a unidade ${unidade} da receita não combina com a do cadastro (${item.unidade}).`,
    };
  return { alvo, alvoId: item.id, nome: item.nome, necessario: converter(quantidade, lida, item.unidade), unidade: item.unidade, saldo: item.saldo, falta: 0 };
}

/** A conferência tem algo que impede a baixa completa (falta de saldo, insumo sem cadastro ou unidade incompatível)? */
export const temFalta = (c: ConferenciaDaTarefa): boolean => c.linhas.some((l) => l.falta > FOLGA || l.problema !== undefined);

/** As linhas em falta de Preparos Prontos: o que a pessoa pode planejar produzir. */
export const preparosEmFalta = (c: ConferenciaDaTarefa): LinhaDaConferencia[] => c.linhas.filter((l) => l.alvo === 'preparo' && !l.semEstoque && l.falta > FOLGA);

const numero = (n: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 }).format(n);

/** "Farinha de trigo (faltam 200 g)". */
export function textoDaFalta(l: Pick<LinhaDaConferencia, 'nome' | 'falta' | 'unidade' | 'problema'>): string {
  return l.problema ?? `${l.nome} (faltam ${numero(l.falta)} ${l.unidade})`;
}

export const MENSAGEM_FALTA_NO_ESTOQUE = 'Saldo insuficiente para começar a tarefa';

/**
 * O que sai do estoque ao iniciar a tarefa. Com falta (ou linha com problema), só segue se o responsável decidiu
 * `baixar-o-que-existe`: sai o que há (nunca saldo negativo) e a falta fica escrita na tarefa. Sem a decisão, recusa
 * com a lista do que falta e nada muda.
 */
export function planoDaBaixa(conferencia: ConferenciaDaTarefa, seFaltar: DecisaoNaFalta = 'recusar'): { decisao: BaixaDaTarefa['decisao']; linhas: LinhaDaBaixa[] } {
  const comFalta = temFalta(conferencia);
  if (comFalta && seFaltar !== 'baixar-o-que-existe')
    throw new ErroDeAcesso(`${MENSAGEM_FALTA_NO_ESTOQUE}: ${conferencia.linhas.filter((l) => l.falta > FOLGA || l.problema).map(textoDaFalta).join('; ')}.`);
  const linhas = conferencia.linhas.map((l): LinhaDaBaixa => {
    const pode = !l.problema && !l.semEstoque && l.alvoId !== null && l.saldo !== null;
    const baixado = pode ? Math.max(0, Math.min(l.necessario, l.saldo!)) : 0;
    return {
      alvo: l.alvo,
      alvoId: l.alvoId,
      nome: l.nome,
      necessario: l.necessario,
      baixado,
      faltou: l.semEstoque ? 0 : Math.max(0, l.necessario - baixado),
      unidade: l.unidade,
      ...(l.problema ? { problema: l.problema } : {}),
      ...(l.semEstoque ? { semEstoque: true } : {}),
    };
  });
  return { decisao: comFalta ? 'baixar-o-que-existe' : 'completa', linhas };
}

/** As linhas da baixa que tiraram alguma coisa do estoque (as que o cancelamento precisa explicar). */
export const linhasBaixadas = (t: Pick<TarefaDeProducao, 'baixa'>): LinhaDaBaixa[] => (t.baixa?.linhas ?? []).filter((l) => l.baixado > FOLGA && l.alvoId !== null);

export const MENSAGEM_DEVOLUCAO_OBRIGATORIA = 'Informe quanto volta ao estoque de cada item baixado (pode ser zero).';
export const MENSAGEM_RESPONSAVEL_DO_CANCELAMENTO = 'Informe o nome de quem está cancelando a tarefa.';

/**
 * Confere a devolução de um cancelamento depois da baixa: nada volta sozinho. Quem cancela diz, item por item, quanto
 * volta (zero vale: foi usado ou perdido), nunca mais do que saiu. Devolve as devoluções na unidade da baixa.
 */
export function validarDevolucoes(tarefa: Pick<TarefaDeProducao, 'baixa'>, devolucoes: readonly Devolucao[] | undefined): (Required<Devolucao> & { nome: string })[] {
  const baixadas = linhasBaixadas(tarefa);
  if (!baixadas.length) return [];
  if (!Array.isArray(devolucoes)) throw new ErroDeAcesso(MENSAGEM_DEVOLUCAO_OBRIGATORIA);
  if (devolucoes.some((d) => !baixadas.some((l) => l.alvo === d?.alvo && l.alvoId === d?.alvoId))) throw new ErroDeAcesso('Devolução de um item que esta tarefa não baixou.');
  return baixadas.map((l) => {
    const d = devolucoes.find((x) => x.alvo === l.alvo && x.alvoId === l.alvoId);
    if (!d || !(typeof d.quantidade === 'number' && Number.isFinite(d.quantidade) && d.quantidade >= 0)) throw new ErroDeAcesso(MENSAGEM_DEVOLUCAO_OBRIGATORIA);
    const quantidade = converter(d.quantidade, d.unidade ?? l.unidade, l.unidade);
    if (quantidade > l.baixado + FOLGA) throw new ErroDeAcesso(`${l.nome}: não pode voltar mais do que saiu (${numero(l.baixado)} ${l.unidade}).`);
    return { alvo: l.alvo, alvoId: l.alvoId!, nome: l.nome, quantidade, unidade: l.unidade };
  });
}

/** As chaves das operações de estoque de uma tarefa: a mesma chave nunca lança duas vezes. */
export const origemDaTarefa = (tarefaId: string) => `tarefa:${tarefaId}`;
export const chaveDoConsumo = (tarefaId: string, alvo: string, alvoId: string) => `tarefa:${tarefaId}:consumo:${alvo}:${alvoId}`;
export const chaveDaDevolucao = (tarefaId: string, alvo: string, alvoId: string) => `tarefa:${tarefaId}:devolucao:${alvo}:${alvoId}`;
export const chaveDaProducao = (tarefaId: string) => `tarefa:${tarefaId}:producao`;

/** Uma etapa de um produto de um pedido: quantas unidades o pedido tem, quantas já estão em tarefas e quantas restam. */
export interface EtapaDaComposicao extends EtapaDoProduto {
  emTarefas: number;
  restantes: number;
}

export interface ItemDaComposicao<T extends TarefaDeProducao = TarefaDeProducao> {
  produtoId: string;
  nome: string;
  /** Unidades pedidas (por unidade). */
  unidades: number;
  /** Pedido antigo por pessoa: fica fora das tarefas (REGRA PENDENTE). */
  pessoas: number;
  etapas: EtapaDaComposicao[];
  semConta?: MotivoSemConta;
  tarefas: T[];
}

/**
 * A composição de produção de UM pedido: cada produto dele com as etapas da receita, as unidades já postas em tarefas e
 * as que restam por escolher, e as tarefas (todas, as canceladas também) daquele produto naquele pedido.
 */
export function composicaoDoPedido<T extends TarefaDeProducao>(
  pedido: Pick<Pedido, 'id' | 'itens'>,
  produtos: readonly (Pick<Produto, 'id' | 'nome' | 'pesoReceita' | 'receitaId'> & Partial<Pick<Produto, 'pesoUnitario' | 'vendaPorPeso'>>)[],
  receitas: readonly Receita[],
  tarefas: readonly T[],
): ItemDaComposicao<T>[] {
  const ids = [...new Set(pedido.itens.map((i) => i.produtoId))];
  return ids.map((produtoId) => {
    const itens = pedido.itens.filter((i) => i.produtoId === produtoId);
    const produto = produtos.find((p) => p.id === produtoId);
    const unidades = unidadesDoItem(pedido, produtoId, produto, produto ? receitas.find((r) => r.id === produto.receitaId) : undefined);
    const doProduto = tarefas.filter((t) => t.pedidoId === pedido.id && t.produtoId === produtoId);
    const { etapas, semConta } = produto ? etapasDoProduto(produto, receitas.find((r) => r.id === produto.receitaId)) : etapasDoProduto({ nome: itens[0].nome, pesoReceita: 0 }, undefined);
    return {
      produtoId,
      nome: produto?.nome ?? itens[0].nome,
      unidades,
      pessoas: itens.filter((i) => i.modo === 'pessoas').reduce((s, i) => s + i.quantidade, 0),
      etapas: etapas.map((e) => {
        const emTarefas = unidadesEmTarefas(doProduto, pedido.id, produtoId, e.bloco);
        return { ...e, emTarefas, restantes: Math.max(0, unidades - emTarefas) };
      }),
      ...(semConta ? { semConta } : {}),
      tarefas: doProduto,
    };
  });
}

export interface GrupoPorPedido<T> {
  pedidoId: string;
  numero: number;
  tarefas: T[];
}

/** As tarefas agrupadas por pedido (em ordem de número). */
export function tarefasPorPedido<T extends TarefaDeProducao>(tarefas: readonly T[]): GrupoPorPedido<T>[] {
  const grupos = new Map<string, GrupoPorPedido<T>>();
  for (const t of tarefas) {
    const g = grupos.get(t.pedidoId) ?? { pedidoId: t.pedidoId, numero: t.pedidoNumero, tarefas: [] };
    g.tarefas.push(t);
    grupos.set(t.pedidoId, g);
  }
  return [...grupos.values()].sort((a, b) => a.numero - b.numero);
}

export interface GrupoPorPreparo<T> {
  chave: string;
  etapa: string;
  /** A soma do que as tarefas do grupo pedem, na mesma unidade. */
  quantidade: number;
  unidade: string;
  /** Os números dos pedidos que o grupo atende, sem repetir. */
  pedidos: number[];
  tarefas: T[];
}

/**
 * As tarefas agrupadas por preparo (o nome da etapa, sem acento nem maiúsculas, e a unidade): a equipe faz a massa de
 * vários pedidos de uma vez, e cada tarefa continua sendo do seu pedido, com a sua quantidade. Em ordem de nome.
 */
export function tarefasPorPreparo<T extends TarefaDeProducao>(tarefas: readonly T[]): GrupoPorPreparo<T>[] {
  const grupos = new Map<string, GrupoPorPreparo<T>>();
  for (const t of tarefas) {
    const chave = `${normalizarNome(t.etapa)}|${t.unidade}`;
    const g = grupos.get(chave) ?? { chave, etapa: t.etapa, quantidade: 0, unidade: t.unidade, pedidos: [], tarefas: [] };
    g.quantidade += t.quantidade;
    if (!g.pedidos.includes(t.pedidoNumero)) g.pedidos.push(t.pedidoNumero);
    g.tarefas.push(t);
    grupos.set(chave, g);
  }
  return [...grupos.values()]
    .map((g) => ({ ...g, pedidos: [...g.pedidos].sort((a, b) => a - b), tarefas: [...g.tarefas].sort((a, b) => a.pedidoNumero - b.pedidoNumero) }))
    .sort((a, b) => a.etapa.localeCompare(b.etapa, 'pt-BR'));
}

/** Uma pessoa da equipe da cozinha. Sem custo, salário nem acesso: só o nome e a função. */
export interface MembroDaCozinha {
  id: string;
  nome: string;
  funcao: string;
  /** Fora da equipe (não recebe tarefa nova); as tarefas antigas continuam mostrando o nome. */
  ativo: boolean;
}
export type DadosDoMembro = Pick<MembroDaCozinha, 'nome' | 'funcao'> & { id?: string; ativo?: boolean };

/** Os erros do cadastro da equipe (vazio = pode salvar). */
export function validarMembro(dados: Partial<DadosDoMembro>): string[] {
  const erros: string[] = [];
  if (!(dados.nome ?? '').trim()) erros.push('Informe o nome.');
  if (!(dados.funcao ?? '').trim()) erros.push('Informe a função.');
  return erros;
}

/** As tarefas em curso de uma pessoa da equipe. */
export const tarefasDoMembro = <T extends TarefaDeProducao>(tarefas: readonly T[], membroId: string): T[] => tarefas.filter((t) => t.responsavelId === membroId && tarefaAberta(t));

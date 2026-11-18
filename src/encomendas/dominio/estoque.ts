import { normalizarNome } from './custos';
import { ErroDeAcesso } from './erros';
import { converter, ehUnidade, type Unidade } from './insumos';

/** O que tem saldo em estoque: um insumo ou um preparo pronto (estoques separados). */
export const ALVOS = ['insumo', 'preparo'] as const;
export type AlvoDoEstoque = (typeof ALVOS)[number];

export const TIPOS_DE_MOVIMENTACAO = ['compra', 'producao', 'consumo', 'perda', 'ajuste'] as const;
export type TipoDeMovimentacao = (typeof TIPOS_DE_MOVIMENTACAO)[number];
export type Sentido = 'entrada' | 'saida';

/** Compra e produção entram; consumo e perda saem; o ajuste diz o sentido. */
const SENTIDO_DO_TIPO: Record<TipoDeMovimentacao, Sentido | null> = { compra: 'entrada', producao: 'entrada', consumo: 'saida', perda: 'saida', ajuste: null };
/** Ajuste e perda só com o nome de quem fez. */
const EXIGE_RESPONSAVEL: readonly TipoDeMovimentacao[] = ['ajuste', 'perda'];

/**
 * Uma movimentação do estoque. O saldo nunca muda sem uma: ele é sempre o `saldoDepois` da última (ou a soma de todas).
 */
export interface Movimentacao {
  id: string;
  alvo: AlvoDoEstoque;
  alvoId: string;
  tipo: TipoDeMovimentacao;
  /** Com sinal: positiva entra, negativa sai. Na `unidade` da movimentação. */
  quantidade: number;
  unidade: Unidade;
  /** Data e hora ISO. */
  data: string;
  /** De onde veio, em texto identificável: `manual`, `compra:<chave do item>`, `receita:<id>`… */
  origem: string;
  /** A mesma chave nunca lança duas vezes: repetir a operação devolve a movimentação já feita. */
  chaveDaOperacao: string;
  responsavel: string;
  /**
   * Por que a perda ou o ajuste foi lançado (16/10/2026): na perda, um de `MOTIVOS_DA_PERDA` (com o texto da pessoa, se
   * houver); no ajuste, o que a pessoa escreveu. Movimentações antigas e automáticas não têm.
   */
  motivo?: string;
  /** Retrato do custo no momento, em R$ por `unidadeDoSaldo`. */
  custoUnitario: number;
  /** Saldo depois da movimentação, em `unidadeDoSaldo`. */
  saldoDepois: number;
  /** A unidade do insumo/preparo na hora (a do saldo e do custo). */
  unidadeDoSaldo: Unidade;
  observacao?: string;
}

/** O que a tela manda para lançar: a quantidade é sempre positiva; o sentido vem do tipo (o ajuste informa o seu). */
export interface NovaMovimentacao {
  alvo: AlvoDoEstoque;
  alvoId: string;
  tipo: TipoDeMovimentacao;
  quantidade: number;
  /** Sem unidade, vale a do insumo/preparo. */
  unidade?: Unidade;
  /** Só para `ajuste` com a quantidade da diferença (as devoluções da cozinha). */
  sentido?: Sentido;
  /**
   * Só para `ajuste`: a quantidade FINAL contada no estoque, em `unidade` (16/10/2026). Quem lança compara com o saldo
   * de agora e lança a diferença (a `quantidade` não vale). É assim que a tela lança o ajuste: o saldo pode ter mudado
   * entre abrir a janela e confirmar, e o que fica é sempre o contado.
   */
  saldoContado?: number;
  /** Obrigatório na perda e no ajuste lançados à mão (ver `motivo` em `Movimentacao`). */
  motivo?: string;
  origem?: string;
  chaveDaOperacao: string;
  responsavel?: string;
  /** R$ por unidade do insumo/preparo; sem ele, o servidor tira o retrato do custo atual. */
  custoUnitario?: number;
  observacao?: string;
}

export const ORIGEM_MANUAL_DO_ESTOQUE = 'manual';
export const MENSAGEM_SALDO_INSUFICIENTE = 'Saldo insuficiente: a saída é maior que o saldo em estoque.';
export const MENSAGEM_SEM_RESPONSAVEL = 'Informe o nome de quem está fazendo o ajuste ou a perda.';
export const MENSAGEM_SEM_MOTIVO_DA_PERDA = 'Informe o motivo da perda.';
export const MENSAGEM_SEM_MOTIVO_DO_AJUSTE = 'Informe o motivo do ajuste.';
export const MENSAGEM_CONTADO_IGUAL = 'O saldo contado é igual ao saldo atual.';
/** Os motivos de uma perda (pedido da dona de 16/10/2026). "Outro Motivo" pede o texto. */
export const MOTIVOS_DA_PERDA = ['Descarte', 'Vencimento', 'Deterioração', 'Outro Motivo'] as const;
export const OUTRO_MOTIVO = 'Outro Motivo';

/**
 * O motivo da perda como fica guardado: o escolhido e, se houver, o texto da pessoa ("Vencimento: lote de 10/10").
 * Em "Outro Motivo", só o texto vale (sem ele, fica vazio e a regra recusa).
 */
export function motivoDaPerda(escolhido: string, texto: string): string {
  const livre = texto.trim();
  if (!escolhido || escolhido === OUTRO_MOTIVO) return livre;
  return livre ? `${escolhido}: ${livre}` : escolhido;
}

/**
 * A perda maior que o saldo é recusada (não existe saldo negativo, e não há regra que deixe passar): a mensagem diz
 * quanto há, para a pessoa conferir.
 */
export const mensagemDaPerdaMaior = (atual: SaldoDoAlvo) =>
  `A perda é maior que o saldo em estoque (${String(Math.round(atual.saldo * 1000) / 1000).replace('.', ',')} ${atual.unidade}). Se a contagem está diferente, use o ajuste.`;

/** Folga das contas com quantidades quebradas (uma saída do saldo inteiro convertido zera, não fica -0,0000001). */
const FOLGA = 1e-9;

export interface SaldoDoAlvo {
  saldo: number;
  unidade: Unidade;
  /** Quando foi a última movimentação; sem ela, o saldo nunca foi informado. */
  ultimaMovimentacaoEm?: string;
}

/**
 * Lança uma movimentação sobre o saldo atual. Devolve a movimentação e o saldo novo; se a `chaveDaOperacao` já foi
 * lançada, devolve a movimentação antiga com `repetida` (nada muda). Recusa: quantidade que não é positiva, unidade de
 * outra grandeza, ajuste sem sentido, ajuste/perda sem responsável e saída maior que o saldo (não existe saldo negativo).
 * Exceção (Inventário, 03/11/2026): a contagem igual ao saldo de um alvo que NUNCA teve movimentação é lançada com
 * quantidade 0, para o saldo passar a ser informado ("0 = não tem" entra na lista de compras); o saldo não muda.
 */
export function aplicarMovimentacao(
  atual: SaldoDoAlvo,
  historico: readonly Movimentacao[],
  nova: NovaMovimentacao,
  retrato: { id: string; data: string; custoUnitario: number },
): { movimentacao: Movimentacao; saldo: number; repetida: boolean } {
  const chave = (nova.chaveDaOperacao ?? '').trim();
  if (!chave) throw new ErroDeAcesso('A movimentação precisa da chave da operação.');
  const antiga = historico.find((m) => m.chaveDaOperacao === chave);
  if (antiga) return { movimentacao: antiga, saldo: atual.saldo, repetida: true };

  if (!(ALVOS as readonly string[]).includes(nova.alvo)) throw new ErroDeAcesso('Movimentação inválida.');
  if (!(TIPOS_DE_MOVIMENTACAO as readonly string[]).includes(nova.tipo)) throw new ErroDeAcesso('Tipo de movimentação inválido.');
  const unidade = nova.unidade ?? atual.unidade;
  if (!ehUnidade(unidade)) throw new ErroDeAcesso('Informe a unidade (g, kg, ml, L ou und).');
  // ajuste pela contagem: a diferença entre o contado e o saldo de agora vira a quantidade e o sentido
  let quantidade = nova.quantidade;
  let sentidoDoAjuste = nova.sentido;
  if (nova.tipo === 'ajuste' && nova.saldoContado !== undefined) {
    if (!(typeof nova.saldoContado === 'number' && Number.isFinite(nova.saldoContado) && nova.saldoContado >= 0)) throw new ErroDeAcesso('Informe o saldo contado (zero ou mais).');
    const diferenca = ajusteParaSaldo(atual.saldo, converter(nova.saldoContado, unidade, atual.unidade));
    if (!diferenca && atual.ultimaMovimentacaoEm !== undefined) throw new ErroDeAcesso(MENSAGEM_CONTADO_IGUAL);
    quantidade = diferenca ? converter(diferenca.quantidade, atual.unidade, unidade) : 0;
    sentidoDoAjuste = diferenca ? diferenca.sentido : 'entrada';
  }
  const primeiraContagemIgual = nova.tipo === 'ajuste' && nova.saldoContado !== undefined && quantidade === 0;
  if (!(typeof quantidade === 'number' && Number.isFinite(quantidade) && (quantidade > 0 || primeiraContagemIgual))) throw new ErroDeAcesso('A quantidade precisa ser maior que zero.');
  const sentido = SENTIDO_DO_TIPO[nova.tipo] ?? sentidoDoAjuste;
  if (sentido !== 'entrada' && sentido !== 'saida') throw new ErroDeAcesso('Informe se o ajuste é uma entrada ou uma saída.');
  const responsavel = (nova.responsavel ?? '').trim();
  if (EXIGE_RESPONSAVEL.includes(nova.tipo) && !responsavel) throw new ErroDeAcesso(MENSAGEM_SEM_RESPONSAVEL);
  // a perda e o ajuste feitos à mão dizem o porquê (as devoluções e baixas automáticas têm a origem delas)
  const motivo = (nova.motivo ?? '').trim();
  const origem = (nova.origem ?? '').trim() || ORIGEM_MANUAL_DO_ESTOQUE;
  if (origem === ORIGEM_MANUAL_DO_ESTOQUE && nova.tipo === 'perda' && !motivo) throw new ErroDeAcesso(MENSAGEM_SEM_MOTIVO_DA_PERDA);
  if (origem === ORIGEM_MANUAL_DO_ESTOQUE && nova.tipo === 'ajuste' && !motivo) throw new ErroDeAcesso(MENSAGEM_SEM_MOTIVO_DO_AJUSTE);
  if (nova.custoUnitario !== undefined && !(Number.isFinite(nova.custoUnitario) && nova.custoUnitario >= 0)) throw new ErroDeAcesso('O custo não pode ser negativo.');

  const noSaldo = converter(quantidade, unidade, atual.unidade); // outra grandeza: ErroDeUnidade
  let saldo = sentido === 'entrada' ? atual.saldo + noSaldo : atual.saldo - noSaldo;
  if (saldo < -FOLGA) throw new ErroDeAcesso(nova.tipo === 'perda' ? mensagemDaPerdaMaior(atual) : MENSAGEM_SALDO_INSUFICIENTE);
  if (Math.abs(saldo) < FOLGA) saldo = 0;

  const observacao = nova.observacao?.trim();
  const movimentacao: Movimentacao = {
    id: retrato.id,
    alvo: nova.alvo,
    alvoId: nova.alvoId,
    tipo: nova.tipo,
    quantidade: sentido === 'entrada' ? quantidade : -quantidade,
    unidade,
    data: retrato.data,
    origem,
    chaveDaOperacao: chave,
    responsavel,
    custoUnitario: nova.custoUnitario ?? retrato.custoUnitario,
    saldoDepois: saldo,
    unidadeDoSaldo: atual.unidade,
    ...(motivo ? { motivo } : {}),
    ...(observacao ? { observacao } : {}),
  };
  return { movimentacao, saldo, repetida: false };
}

/** O ajuste que leva o saldo atual ao saldo contado (contagem do estoque); `null` quando já está igual. */
export function ajusteParaSaldo(saldoAtual: number, saldoContado: number): { sentido: Sentido; quantidade: number } | null {
  const diferenca = saldoContado - saldoAtual;
  if (Math.abs(diferenca) < FOLGA) return null;
  return { sentido: diferenca > 0 ? 'entrada' : 'saida', quantidade: Math.abs(diferenca) };
}

export type PreviaDoSaldo = { novo: number; diferenca: number } | { erro: string };

/**
 * O que um lançamento vai fazer com o saldo, para a tela mostrar antes de confirmar ("Saldo Atual 2 kg → Novo Saldo
 * 5 kg"): o saldo novo e a diferença, na unidade do saldo. `quantidade` é a digitada (no ajuste, o saldo contado), em
 * `unidade`; `null` (campo vazio) não tem prévia. As recusas são as mesmas de `aplicarMovimentacao`, ditas antes.
 */
export function previaDoSaldo(atual: SaldoDoAlvo, tipo: TipoDeMovimentacao, quantidade: number | null, unidade: Unidade): PreviaDoSaldo | null {
  if (quantidade === null || !Number.isFinite(quantidade)) return null;
  let noSaldo: number;
  try {
    noSaldo = converter(quantidade, unidade, atual.unidade);
  } catch (erro) {
    return { erro: erro instanceof Error ? erro.message : String(erro) };
  }
  if (tipo === 'ajuste') {
    if (quantidade < 0) return { erro: 'Informe o saldo contado.' };
    if (Math.abs(noSaldo - atual.saldo) < FOLGA) return { erro: MENSAGEM_CONTADO_IGUAL };
    return { novo: noSaldo, diferenca: noSaldo - atual.saldo };
  }
  if (!(quantidade > 0)) return { erro: 'A quantidade precisa ser maior que zero.' };
  const diferenca = SENTIDO_DO_TIPO[tipo] === 'saida' ? -noSaldo : noSaldo;
  const novo = atual.saldo + diferenca;
  if (novo < -FOLGA) return { erro: tipo === 'perda' ? mensagemDaPerdaMaior(atual) : MENSAGEM_SALDO_INSUFICIENTE };
  return { novo: Math.abs(novo) < FOLGA ? 0 : novo, diferenca };
}

/** As movimentações de um insumo/preparo, da mais antiga para a mais nova (a ordem em que foram lançadas). */
export const movimentacoesDoAlvo = (todas: readonly Movimentacao[], alvo: AlvoDoEstoque, alvoId: string) => todas.filter((m) => m.alvo === alvo && m.alvoId === alvoId);

/** O saldo refeito só pelas movimentações (soma de todas, em `unidade`): tem de bater com o saldo guardado. */
export function saldoPelasMovimentacoes(todas: readonly Movimentacao[], alvo: AlvoDoEstoque, alvoId: string, unidade: Unidade): number {
  return movimentacoesDoAlvo(todas, alvo, alvoId).reduce((s, m) => s + converter(m.quantidade, m.unidade, unidade), 0);
}

/**
 * Preparo pronto: o que já foi produzido e está guardado (ex.: massa, creme), com estoque separado do dos insumos.
 * Não é a receita: a receita diz como fazer; o preparo pronto é o que existe na geladeira.
 */
export interface Preparo {
  id: string;
  nome: string;
  unidade: Unidade;
  /** A receita que o produz (opcional) e, nas receitas da planilha, qual preparo (bloco) dela. */
  receitaId?: string;
  blocoDaReceita?: number;
  /** R$ por `unidade`, registrado pela dona. O custo em uso (o da receita ligada, quando dá para calcular) vem em `PreparoComCusto`. */
  custoUnitario: number;
  validade?: string;
  /** O formato de armazenamento ("saco", "pote na geladeira"); a tela chama de "Formato de Armazenamento". */
  armazenamento?: string;
  /** Saldo na unidade do preparo. Só muda por movimentação. */
  saldo: number;
  /** Campo antigo (16/10/2026, o "Precisa produzir"): saiu em 04/11/2026 a pedido da dona; fica só nos dados antigos. */
  estoqueMinimo?: number;
  /**
   * O custo REAL do que está guardado, em R$ por `unidade` (16/10/2026): a média ponderada de cada produção (custo dos
   * insumos baixados ÷ quantidade que de fato saiu). É o custo usado quando o preparo é consumido. Sem produção
   * registrada, vale o custo da receita ou o registrado.
   */
  custoReal?: number;
  ultimaMovimentacaoEm?: string;
  /**
   * `false`: desativado (o preparo tem histórico ou é usado por uma receita, então não pode ser excluído). Fica na
   * lista como Inativo, não aparece para receitas novas e a cozinha não o usa nem o registra. Sem o campo, está ativo.
   */
  ativo?: boolean;
}

export type DadosDoPreparo = Omit<Preparo, 'id' | 'saldo' | 'ultimaMovimentacaoEm' | 'custoUnitario' | 'ativo' | 'custoReal'> & { id?: string; custoUnitario?: number };

/**
 * O preparo como as telas o leem: com o custo em uso (R$ por `unidade`), se ele veio da receita ou do registrado e
 * por que ele não pode ser excluído (`usos`; vazio = pode).
 */
export type PreparoComCusto = Preparo & {
  custoAtual: number;
  custoCalculado: boolean;
  usos: string[];
  /** De onde vem o custo em uso: das produções registradas (real), da receita ligada ou o registrado no cadastro. */
  origemDoCusto?: 'producao' | 'receita' | 'registrado';
  /** Quanto a receita do preparo rende feita uma vez, na unidade do preparo; `null` sem receita ou sem rendimento. */
  rendimento?: { quantidade: number; unidade: Unidade } | null;
  /** As receitas e os produtos que usam o preparo. */
  usadoEm?: string[];
  /** O que os pedidos em produção ainda vão consumir dele, na unidade do preparo. */
  demanda?: number;
  /** O histórico somado: quanto foi produzido, consumido e perdido (na unidade do preparo). */
  resumo?: { produzido: number; consumido: number; perdido: number };
};

export const preparoAtivo = (p: Pick<Preparo, 'ativo'>): boolean => p.ativo !== false;

export const MENSAGEM_PREPARO_EM_USO = 'Este preparo não pode ser excluído: ele tem histórico ou é usado por uma receita. Você pode desativá-lo.';

/**
 * Por que o preparo não pode ser excluído (vazio = pode): ele tem movimentações (histórico, saldo) ou alguma receita
 * nova o usa como ingrediente. Excluir só o que nunca foi usado é o mais seguro: o histórico nunca fica sem dono.
 */
export function usosDoPreparo(
  preparo: Pick<Preparo, 'id' | 'saldo'>,
  receitas: readonly { titulo: string; componentes?: readonly { tipo: string; id: string }[] }[],
  movimentacoes: readonly Pick<Movimentacao, 'alvo' | 'alvoId'>[],
): string[] {
  const usos: string[] = [];
  if (movimentacoes.some((m) => m.alvo === 'preparo' && m.alvoId === preparo.id) || Math.abs(preparo.saldo) > FOLGA) usos.push('Tem histórico de movimentações.');
  for (const r of receitas) if ((r.componentes ?? []).some((c) => c.tipo === 'preparo' && c.id === preparo.id)) usos.push(`Usado na receita ${r.titulo}.`);
  return usos;
}

/** Os erros do cadastro do preparo pronto (vazio = pode salvar). */
/** O preparo pronto independente (sem receita) precisa de um nome que diga o que ele é. */
export const MENSAGEM_NOME_DO_INDEPENDENTE = 'Sem receita, dê ao preparo um nome claro, que diga o que ele é (pelo menos 3 letras).';

export function validarPreparo(dados: Partial<DadosDoPreparo>, existentes: readonly Pick<Preparo, 'id' | 'nome'>[] = []): string[] {
  const erros: string[] = [];
  const nome = (dados.nome ?? '').trim();
  if (!nome) erros.push('Informe o nome.');
  // o preparo sem receita é reconhecido só pelo nome: ele precisa dizer o que é (pedido da dona de 14/10/2026)
  else if (!dados.receitaId && (nome.match(/\p{L}/gu) ?? []).length < 3) erros.push(MENSAGEM_NOME_DO_INDEPENDENTE);
  else if (existentes.some((e) => e.id !== dados.id && normalizarNome(e.nome) === normalizarNome(nome))) erros.push('Já existe um preparo pronto com esse nome.');
  if (!ehUnidade(dados.unidade)) erros.push('Informe a unidade (g, kg, ml, L ou und).');
  if (dados.custoUnitario !== undefined && !(typeof dados.custoUnitario === 'number' && Number.isFinite(dados.custoUnitario) && dados.custoUnitario >= 0))
    erros.push('O custo não pode ser negativo.');
  if (dados.blocoDaReceita !== undefined && !(Number.isInteger(dados.blocoDaReceita) && dados.blocoDaReceita >= 0)) erros.push('Preparo da receita inválido.');
  if (dados.estoqueMinimo !== undefined && !(typeof dados.estoqueMinimo === 'number' && Number.isFinite(dados.estoqueMinimo) && dados.estoqueMinimo >= 0))
    erros.push('O estoque mínimo não pode ser negativo.');
  return erros;
}

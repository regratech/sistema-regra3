import { normalizarNome, pesoDoPreparo } from './custos';
import { ErroDeAcesso } from './erros';
import type { Movimentacao, Preparo } from './estoque';
import { custoDoPreparo, ehReceitaNova, necessidadesDaReceita, type Cadastro } from './fichas';
import { converter, custoProporcional, ehUnidade, insumoPeloNome, lerUnidade, mesmaGrandeza, situacaoDoPreco, type Unidade } from './insumos';
import type { Pedido } from './pedidos';
import { entraNaProducao } from './producao';
import type { Produto, Receita } from './produtos';
import { etapasUsadasPor, preparoDaEtapa, rendimentoEmGramas, unidadesDoItem, type TarefaDeProducao } from './tarefas';
import { gramasPorUnidadeDeProducao } from './unidade-de-producao';

/**
 * Preparos Prontos como preparações intermediárias (pedido da dona de 16/10/2026). Não é um segundo estoque: o preparo
 * continua sendo um item com saldo próprio (`Preparo`), com a receita dele (`receitaId`: uma receita nova, com insumos e
 * outros preparos, ou um preparo — bloco — de uma receita da planilha). As regras:
 *
 *  - "Produzir" registra a quantidade QUE DE FATO SAIU e baixa os insumos da receita feita (as vezes da receita que a
 *    pessoa fez), uma vez só por operação. O planejado (vezes × rendimento) pode ser diferente do produzido.
 *  - o produzido vira saldo do preparo; nada fica disponível antes de produzido.
 *  - o custo de 1 unidade do preparo é o custo dos insumos baixados ÷ a quantidade produzida (média ponderada com o que
 *    já estava guardado, em `custoReal`): o rendimento menor encarece cada unidade. Quem consome o preparo paga esse
 *    custo, e os insumos dele nunca entram de novo (nem no custo, nem no estoque).
 *  - receitas e produtos que usam o preparo o consomem do saldo dele quando a cozinha produz (a baixa de sempre da
 *    cozinha, `conferirTarefa`, já usa o preparo no lugar dos insumos dele).
 */

/** Folga das contas com quantidades quebradas. */
const FOLGA = 1e-9;

/** Uma linha do que se precisa: um insumo ou um preparo pronto, numa unidade (a do cadastro quando dá para converter). */
export interface Necessidade {
  tipo: 'insumo' | 'preparo';
  /** Id no cadastro; `null` quando o ingrediente da receita não está cadastrado. */
  id: string | null;
  nome: string;
  quantidade: number;
  unidade: string;
}

/** A receita que produz o preparo (a ligada a ele), se ainda existe. */
export const receitaDoPreparo = (p: Pick<Preparo, 'receitaId'>, receitas: readonly Receita[]): Receita | undefined =>
  p.receitaId ? receitas.find((r) => r.id === p.receitaId) : undefined;

/**
 * Quanto a receita do preparo rende feita uma vez, na unidade do preparo: receita nova, o Rendimento Total; preparo de
 * receita da planilha, o peso dele (gramas). `null` sem receita, sem rendimento ou com rendimento em outra medida.
 */
export function rendimentoDoPreparo(p: Pick<Preparo, 'receitaId' | 'blocoDaReceita' | 'unidade'>, receitas: readonly Receita[]): { quantidade: number; unidade: Unidade } | null {
  const receita = receitaDoPreparo(p, receitas);
  if (!receita) return null;
  if (ehReceitaNova(receita)) {
    const r = receita.rendimento;
    if (!r || !(r.quantidade > 0) || !mesmaGrandeza(r.unidade, p.unidade)) return null;
    return { quantidade: converter(r.quantidade, r.unidade, p.unidade), unidade: p.unidade };
  }
  const bloco = receita.blocos[p.blocoDaReceita ?? 0];
  const peso = bloco ? pesoDoPreparo(bloco) : 0;
  if (!(peso > 0) || !mesmaGrandeza('g', p.unidade)) return null;
  return { quantidade: converter(peso, 'g', p.unidade), unidade: p.unidade };
}

/**
 * As linhas de um preparo (bloco) de uma receita da planilha para fazer `gramas` dele, descendo pelos preparos
 * ligados: o preparo ligado que tem Preparo Pronto cadastrado (e ativo) entra como ESSE preparo (os insumos dele não
 * entram de novo); o que não tem desce até os insumos. A quantidade é a bruta da planilha, como na produção.
 */
function descerBloco(r: Receita, i: number, gramas: number, cadastro: Cadastro, somar: (n: Necessidade) => void, caminho: ReadonlySet<number>) {
  const b = r.blocos[i];
  const peso = b ? pesoDoPreparo(b) : 0;
  if (!b || !(peso > 0)) return;
  const fator = gramas / peso;
  b.ingredientes.forEach((l, j) => {
    const quantidade = (l[4] ?? 0) * fator;
    const alvo = b.ligacoes?.[j] ?? null;
    if (alvo !== null && alvo !== i && r.blocos[alvo] && !caminho.has(alvo)) {
      const preparo = preparoDaEtapa(cadastro.preparos, r.id, alvo);
      if (preparo) somar({ tipo: 'preparo', id: preparo.id, nome: preparo.nome, quantidade, unidade: 'g' });
      else descerBloco(r, alvo, quantidade, cadastro, somar, new Set(caminho).add(alvo));
      return;
    }
    const insumo = insumoPeloNome(cadastro.insumos, l[0]);
    somar({ tipo: 'insumo', id: insumo?.id ?? null, nome: insumo?.nome ?? l[0], quantidade, unidade: lerUnidade(l[2]) ?? l[2] });
  });
}

/** Soma as linhas por item e unidade (a ordem é a da primeira vez que cada item aparece). */
function somador() {
  const soma = new Map<string, Necessidade>();
  return {
    somar(n: Necessidade) {
      if (!(n.quantidade > 0)) return;
      const chave = `${n.tipo}|${n.id ?? normalizarNome(n.nome)}|${n.unidade}`;
      const atual = soma.get(chave);
      if (atual) atual.quantidade += n.quantidade;
      else soma.set(chave, { ...n });
    },
    linhas: () => [...soma.values()],
  };
}

/**
 * O que produzir o preparo pede, para fazer a receita dele `vezes` vezes (1 = a receita inteira, como está escrita).
 * Receita nova: os componentes (insumos com o FC, outros preparos como preparos). Receita da planilha: as linhas do
 * preparo dele, descendo pelos preparos ligados sem Preparo Pronto. Sem receita: nada (o preparo é independente).
 */
export function necessidadesParaProduzir(p: Pick<Preparo, 'receitaId' | 'blocoDaReceita'>, cadastro: Cadastro, vezes: number): Necessidade[] {
  const receita = receitaDoPreparo(p, cadastro.receitas);
  if (!receita || !(vezes > 0)) return [];
  if (ehReceitaNova(receita)) return necessidadesDaReceita(receita, cadastro, vezes);
  const bloco = p.blocoDaReceita ?? 0;
  const b = receita.blocos[bloco];
  if (!b) return [];
  const s = somador();
  descerBloco(receita, bloco, vezes * pesoDoPreparo(b), cadastro, s.somar, new Set([bloco]));
  return s.linhas();
}

/**
 * O que `unidades` de um produto pedem, parando nos Preparos Prontos (o preparo entra como preparo, não pelos insumos
 * dele). Receita da planilha: a receita escalada pelo Peso da Receita do produto (a conta da produção). Receita nova: o
 * peso de 1 unidade do produto ÷ o Rendimento Total (a conta da cozinha). Produto vendido por peso: 500 g por unidade
 * (26/11/2026). Sem conta, `aviso` diz o que falta.
 */
export function necessidadesDoProduto(
  produto: Pick<Produto, 'nome' | 'receitaId' | 'pesoReceita'> & Partial<Pick<Produto, 'pesoUnitario' | 'vendaPorPeso'>>,
  unidades: number,
  cadastro: Cadastro,
): { linhas: Necessidade[]; aviso?: string } {
  const receita = produto.receitaId ? cadastro.receitas.find((r) => r.id === produto.receitaId) : undefined;
  if (!receita) return { linhas: [], aviso: 'Produto sem receita: os ingredientes não entram na conta.' };
  if (!(unidades > 0)) return { linhas: [] };
  // as gramas de 1 unidade de produção (o produto vendido por peso: 500 g; `gramasPorUnidadeDeProducao`)
  const porUnidade = gramasPorUnidadeDeProducao(produto, receita);
  if (ehReceitaNova(receita)) {
    if (!(porUnidade > 0)) return { linhas: [], aviso: 'Receita nova: falta o peso de 1 unidade do produto (g) para saber quanto da receita cada unidade usa.' };
    const rende = rendimentoEmGramas(receita);
    if (rende === null) return { linhas: [], aviso: 'Receita nova sem rendimento em peso (g ou kg): não é possível calcular quanto da receita cada unidade usa.' };
    return { linhas: necessidadesDaReceita(receita, cadastro, (unidades * porUnidade) / rende) };
  }
  const peso = receita.blocos.length ? pesoDoPreparo(receita.blocos[0]) : 0;
  if (!(peso > 0) || !(porUnidade > 0)) return { linhas: [], aviso: 'Produto sem o peso da receita: os ingredientes não entram na conta.' };
  const gramas = unidades * porUnidade;
  const pronto = preparoDaEtapa(cadastro.preparos, receita.id, 0);
  if (pronto) return { linhas: [{ tipo: 'preparo', id: pronto.id, nome: pronto.nome, quantidade: gramas, unidade: 'g' }] };
  const s = somador();
  descerBloco(receita, 0, gramas, cadastro, s.somar, new Set([0]));
  return { linhas: s.linhas() };
}

/** Uma linha comparada com o estoque, na unidade do cadastro quando dá para converter. */
export interface LinhaComEstoque extends Necessidade {
  /** Saldo em `unidade`; `null` sem cadastro ou com unidade de outra medida. */
  saldo: number | null;
  /** Necessário − saldo (nunca negativo). Sem saldo conhecido, falta tudo. */
  falta: number;
  /** Sem cadastro, ou a unidade da receita não combina com a do cadastro. */
  problema?: string;
}

/** A linha na unidade do cadastro (soma g com kg); unidade de outra medida ou item sem cadastro vira `problema`. */
export function comEstoque(n: Necessidade, cadastro: Cadastro): LinhaComEstoque {
  const item = n.id === null ? undefined : n.tipo === 'insumo' ? cadastro.insumos.find((i) => i.id === n.id) : cadastro.preparos.find((p) => p.id === n.id);
  if (!item) return { ...n, saldo: null, falta: n.quantidade, problema: `${n.nome}: ${n.tipo === 'insumo' ? 'insumo' : 'preparo pronto'} sem cadastro.` };
  const lida = ehUnidade(n.unidade) ? n.unidade : lerUnidade(n.unidade);
  if (!lida || !mesmaGrandeza(lida, item.unidade))
    return { ...n, saldo: null, falta: n.quantidade, problema: `${item.nome}: a unidade ${n.unidade} da receita não combina com a do cadastro (${item.unidade}).` };
  const quantidade = converter(n.quantidade, lida, item.unidade);
  const falta = quantidade - item.saldo;
  return { ...n, nome: item.nome, quantidade, unidade: item.unidade, saldo: item.saldo, falta: falta > FOLGA ? falta : 0 };
}

/** Junta as linhas do mesmo item já na unidade do cadastro (100 g + 0,2 kg de farinha = 0,3 kg). */
export function consolidar(linhas: readonly Necessidade[], cadastro: Cadastro): LinhaComEstoque[] {
  const soma = new Map<string, Necessidade>();
  for (const n of linhas) {
    const c = comEstoque(n, cadastro);
    const unidade = c.problema ? n.unidade : c.unidade;
    const chave = `${n.tipo}|${n.id ?? normalizarNome(n.nome)}|${unidade}`;
    const atual = soma.get(chave);
    if (atual) atual.quantidade += c.problema ? n.quantidade : c.quantidade;
    else soma.set(chave, c.problema ? { ...n } : { tipo: n.tipo, id: n.id, nome: c.nome, quantidade: c.quantidade, unidade: c.unidade });
  }
  return [...soma.values()].map((n) => comEstoque(n, cadastro));
}

/** O custo de uma lista de necessidades pelo preço de agora; `semPreco`: os insumos sem preço (o custo sai incompleto). */
export function custoDasNecessidades(linhas: readonly Necessidade[], cadastro: Cadastro): { total: number; semPreco: string[] } {
  let total = 0;
  const semPreco: string[] = [];
  for (const n of linhas) {
    if (n.id === null) {
      semPreco.push(n.nome);
      continue;
    }
    if (n.tipo === 'insumo') {
      const insumo = cadastro.insumos.find((i) => i.id === n.id);
      if (!insumo || !mesmaGrandeza(n.unidade, insumo.unidade) || situacaoDoPreco(insumo) === 'sem') {
        semPreco.push(n.nome);
        continue;
      }
      total += custoProporcional(insumo, n.quantidade, n.unidade);
    } else {
      const preparo = cadastro.preparos.find((p) => p.id === n.id);
      if (!preparo || !mesmaGrandeza(n.unidade, preparo.unidade)) {
        semPreco.push(n.nome);
        continue;
      }
      total += custoDoPreparo(preparo, cadastro).custoUnitario * converter(n.quantidade, n.unidade, preparo.unidade);
    }
  }
  return { total, semPreco };
}

/** O que a tela manda para produzir um preparo. */
export interface DadosDaProducao {
  preparoId: string;
  /** Quantas vezes a receita do preparo foi feita (1 = a receita inteira; 0,5 = meia). Sem receita, não vale. */
  vezes?: number;
  /** O que de fato saiu, em `unidade` (sem ela, a do preparo). */
  quantidadeProduzida: number;
  unidade?: Unidade;
  /** A mesma chave nunca produz duas vezes (clicar duas vezes, tentar de novo depois de uma falha). */
  chaveDaOperacao: string;
  responsavel?: string;
  observacao?: string;
}

/** A produção conferida, pronta para lançar: o que baixa, o que entra e o custo real de 1 unidade. */
export interface PlanoDaProducao {
  preparo: Pick<Preparo, 'id' | 'nome' | 'unidade'>;
  vezes: number;
  /** O rendimento da receita × vezes, na unidade do preparo (`null` sem receita/rendimento). */
  planejado: number | null;
  /** O que entra no saldo, na unidade do preparo. */
  produzido: number;
  /** As baixas, uma por insumo/preparo, já na unidade do cadastro. */
  baixas: LinhaComEstoque[];
  custoTotal: number;
  /** R$ por unidade do preparo; `null` quando algum insumo está sem preço (fica o custo de antes). */
  custoUnitario: number | null;
  semPreco: string[];
}

export const MENSAGEM_PREPARO_SEM_RENDIMENTO =
  'A receita deste preparo não tem rendimento na mesma medida dele: informe o rendimento da receita (ou mude a unidade do preparo) para produzir.';

/**
 * Confere uma produção antes de lançar. Recusa (sem mudar nada): preparo inativo, quantidade produzida que não é maior
 * que zero, unidade de outra medida, vezes que não é maior que zero, receita sem rendimento na medida do preparo, item
 * sem cadastro ou com unidade que não combina e FALTA no estoque (a mensagem diz o que falta: nunca baixa mais que o
 * saldo). Sem receita, nada é baixado e o custo é o registrado.
 */
export function planejarProducao(dados: DadosDaProducao, cadastro: Cadastro): PlanoDaProducao {
  const preparo = cadastro.preparos.find((p) => p.id === dados?.preparoId);
  if (!preparo) throw new ErroDeAcesso('Preparo pronto não encontrado.');
  if (preparo.ativo === false) throw new ErroDeAcesso('Este preparo está desativado: reative-o para produzir.');
  const unidade = dados.unidade ?? preparo.unidade;
  if (!ehUnidade(unidade)) throw new ErroDeAcesso('Informe a unidade (g, kg, ml, L ou und).');
  if (!mesmaGrandeza(unidade, preparo.unidade)) throw new ErroDeAcesso(`A unidade ${unidade} não combina com a do preparo (${preparo.unidade}).`);
  if (!(typeof dados.quantidadeProduzida === 'number' && Number.isFinite(dados.quantidadeProduzida) && dados.quantidadeProduzida > 0))
    throw new ErroDeAcesso('Informe a quantidade que de fato foi produzida (maior que zero).');
  const produzido = converter(dados.quantidadeProduzida, unidade, preparo.unidade);
  const receita = receitaDoPreparo(preparo, cadastro.receitas);
  if (!receita) {
    const custo = custoDoPreparo(preparo, cadastro).custoUnitario;
    return { preparo, vezes: 0, planejado: null, produzido, baixas: [], custoTotal: custo * produzido, custoUnitario: null, semPreco: [] };
  }
  const vezes = dados.vezes ?? 1;
  if (!(typeof vezes === 'number' && Number.isFinite(vezes) && vezes > 0)) throw new ErroDeAcesso('Informe quantas vezes a receita foi feita (maior que zero).');
  const rendimento = rendimentoDoPreparo(preparo, cadastro.receitas);
  if (!rendimento) throw new ErroDeAcesso(MENSAGEM_PREPARO_SEM_RENDIMENTO);
  const baixas = consolidar(necessidadesParaProduzir(preparo, cadastro, vezes), cadastro);
  const problemas = baixas.filter((b) => b.problema).map((b) => b.problema!);
  if (problemas.length) throw new ErroDeAcesso(`Não é possível produzir: ${problemas.join(' ')}`);
  const faltas = baixas.filter((b) => b.falta > FOLGA);
  if (faltas.length)
    throw new ErroDeAcesso(
      `Falta no estoque para produzir: ${faltas.map((f) => `${f.nome} (precisa ${numero(f.quantidade)} ${f.unidade}, tem ${numero(f.saldo ?? 0)} ${f.unidade})`).join('; ')}. Registre a entrada ou corrija o saldo antes.`,
    );
  const { total, semPreco } = custoDasNecessidades(baixas, cadastro);
  return {
    preparo,
    vezes,
    planejado: rendimento.quantidade * vezes,
    produzido,
    baixas,
    custoTotal: total,
    custoUnitario: semPreco.length ? null : total / produzido,
    semPreco,
  };
}

const numero = (n: number) => String(Math.round(n * 1000) / 1000).replace('.', ',');

/** As chaves das movimentações de uma produção: uma por baixa e a da entrada (repetir nunca lança de novo). */
export const chaveDaBaixaDaProducao = (chave: string, alvo: 'insumo' | 'preparo', id: string) => `${chave}|baixa|${alvo}|${id}`;
export const origemDaProducaoDoPreparo = (preparoId: string) => `producao-do-preparo:${preparoId}`;

/**
 * O custo médio do que fica guardado depois de uma entrada de produção: (saldo antes × custo antes + produzido × custo
 * da produção) ÷ (saldo antes + produzido). Sem saldo antes, é o custo da produção.
 */
export function custoMedio(saldoAntes: number, custoAntes: number, produzido: number, custoDaProducao: number): number {
  const total = Math.max(0, saldoAntes) + produzido;
  if (!(total > 0)) return custoDaProducao;
  return (Math.max(0, saldoAntes) * custoAntes + produzido * custoDaProducao) / total;
}

/** O histórico somado de um preparo, na unidade dele: produzido, consumido (cozinha) e perdido. */
export function resumoDoPreparo(preparo: Pick<Preparo, 'id' | 'unidade'>, movimentacoes: readonly Movimentacao[]): { produzido: number; consumido: number; perdido: number } {
  const resumo = { produzido: 0, consumido: 0, perdido: 0 };
  for (const m of movimentacoes) {
    if (m.alvo !== 'preparo' || m.alvoId !== preparo.id || !mesmaGrandeza(m.unidade, preparo.unidade)) continue;
    const q = Math.abs(converter(m.quantidade, m.unidade, preparo.unidade));
    if (m.tipo === 'producao') resumo.produzido += q;
    else if (m.tipo === 'consumo') resumo.consumido += q;
    else if (m.tipo === 'perda') resumo.perdido += q;
  }
  return resumo;
}

/** As receitas e os produtos que usam o preparo ("Receita: Torta de Maçã", "Produto: Torta de Maçã 20 cm"). */
export function ondeOPreparoEUsado(preparo: Pick<Preparo, 'id' | 'receitaId' | 'blocoDaReceita'>, receitas: readonly Receita[], produtos: readonly Pick<Produto, 'nome' | 'receitaId'>[]): string[] {
  const usam = new Set<string>();
  for (const r of receitas) if ((r.componentes ?? []).some((c) => c.tipo === 'preparo' && c.id === preparo.id)) usam.add(r.id);
  // o preparo de uma receita da planilha (um bloco que não é o principal) é usado pela própria receita
  const daPlanilha = receitaDoPreparo(preparo, receitas);
  if (daPlanilha && !ehReceitaNova(daPlanilha) && (preparo.blocoDaReceita ?? 0) > 0) usam.add(daPlanilha.id);
  const nomes: string[] = [];
  for (const id of usam) nomes.push(`Receita: ${receitas.find((r) => r.id === id)!.titulo}`);
  // os produtos dessas receitas e, no preparo principal de uma receita da planilha, os produtos dela
  const principal = daPlanilha && !ehReceitaNova(daPlanilha) && (preparo.blocoDaReceita ?? 0) === 0 ? daPlanilha.id : undefined;
  for (const p of produtos) if (p.receitaId && (usam.has(p.receitaId) || p.receitaId === principal)) nomes.push(`Produto: ${p.nome}`);
  return nomes;
}

/**
 * O que os pedidos em produção ainda vão consumir de cada preparo (id → quantidade na unidade do preparo). Conta as
 * unidades de cada produto dos pedidos com pagamento confirmado, fora da lixeira, não cancelados e não entregues, menos
 * as que a cozinha já começou na etapa que usa o preparo (essas já baixaram o estoque).
 */
export function demandaDosPreparos(
  pedidos: readonly Pedido[],
  produtos: readonly (Pick<Produto, 'id' | 'nome' | 'receitaId' | 'pesoReceita'> & Partial<Pick<Produto, 'pesoUnitario' | 'vendaPorPeso'>>)[],
  cadastro: Cadastro,
  tarefas: readonly Pick<TarefaDeProducao, 'pedidoId' | 'produtoId' | 'bloco' | 'unidades' | 'estado'>[],
): Record<string, number> {
  const demanda: Record<string, number> = {};
  for (const pedido of pedidos) {
    if (!entraNaProducao(pedido)) continue;
    for (const produtoId of new Set(pedido.itens.map((i) => i.produtoId))) {
      const produto = produtos.find((p) => p.id === produtoId);
      const unidades = unidadesDoItem(pedido, produtoId, produto, produto ? cadastro.receitas.find((r) => r.id === produto.receitaId) : undefined);
      if (!produto || !(unidades > 0)) continue;
      const receita = cadastro.receitas.find((r) => r.id === produto.receitaId);
      for (const n of necessidadesDoProduto(produto, 1, cadastro).linhas) {
        if (n.tipo !== 'preparo' || n.id === null) continue;
        const preparo = cadastro.preparos.find((p) => p.id === n.id);
        if (!preparo || !mesmaGrandeza(n.unidade, preparo.unidade)) continue;
        // a etapa que consome: na receita da planilha, a que usa o bloco do preparo; senão, a principal
        const bloco = receita && !ehReceitaNova(receita) && preparo.receitaId === receita.id ? etapaQueUsa(receita, preparo.blocoDaReceita ?? 0) : 0;
        const comecadas = tarefas
          .filter((t) => t.pedidoId === pedido.id && t.produtoId === produtoId && t.bloco === bloco && (t.estado === 'Em Andamento' || t.estado === 'Concluída'))
          .reduce((s, t) => s + t.unidades, 0);
        const pendentes = Math.max(0, unidades - comecadas);
        demanda[preparo.id] = (demanda[preparo.id] ?? 0) + converter(n.quantidade, n.unidade, preparo.unidade) * pendentes;
      }
    }
  }
  return demanda;
}

/** O preparo (bloco) da receita da planilha que usa diretamente o bloco `b` (o principal usa a si mesmo). */
function etapaQueUsa(r: Receita, b: number): number {
  if (b === 0) return 0;
  const pai = r.blocos.findIndex((_, k) => k !== b && etapasUsadasPor(r, k).includes(b));
  return pai >= 0 ? pai : 0;
}


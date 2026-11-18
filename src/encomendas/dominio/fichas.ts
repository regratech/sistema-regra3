import { calcularReceita, pesoDoPreparo } from './custos';
import type { Preparo } from './estoque';
import { chaveDoInsumo, converter, custoProporcional, ehUnidade, grandezaDe, insumoPeloNome, lerUnidade, mesmaGrandeza, tabelaDePrecosDosInsumos, temFC, type Insumo, type Unidade } from './insumos';
import { passosLimpos, separarPassos, temPassosJuntos, validarPassos } from './passos';
import { numeroDoPedido } from './pedidos';
import type { ComponenteDaReceita, Produto, Receita, Rendimento } from './produtos';
import type { TarefaDeProducao } from './tarefas';

/** O cadastro de que as contas das receitas novas e dos preparos prontos precisam. */
export interface Cadastro {
  insumos: readonly Insumo[];
  preparos: readonly Preparo[];
  receitas: readonly Receita[];
}

/** Receita nova (criada pela dona, com insumos e preparos prontos) e não uma das receitas da planilha. */
export const ehReceitaNova = (r: Pick<Receita, 'componentes'>): r is Receita & { componentes: ComponenteDaReceita[] } => Array.isArray(r.componentes);

export interface ComponenteCalculado extends ComponenteDaReceita {
  nome: string;
  /** R$ por 1 `unidade` do componente; `null` quando não dá para calcular (ver `erro`). */
  custoUnitario: number | null;
  custo: number | null;
  /** Insumo sem Fator De Correção no cadastro ("Sem FC"): o custo e a quantidade a comprar saem com fator 1. */
  semFC?: boolean;
  /** Por que não deu para calcular: insumo/preparo que não existe mais, ou unidade de outra grandeza. */
  erro?: string;
}

/**
 * O fator de correção de um insumo nas receitas novas (decisão da dona em 13/10/2026): a quantidade escrita na receita
 * é a LÍQUIDA (limpa, pronta para usar); o custo é pelo Custo Líquido (Preço De Compra × FC) e o que sai do estoque ou
 * vai para as compras é a quantidade × FC. Só o insumo sem FC no cadastro ("Sem FC") usa fator 1.
 */
export const fatorDeCorrecao = (insumo: Pick<Insumo, 'fc'> | undefined): number => (insumo && temFC(insumo) ? insumo.fc : 1);

export interface FichaCalculada {
  componentes: ComponenteCalculado[];
  /** Soma dos componentes; `null` quando algum tem erro (unidade incompatível não entra na soma: é erro). */
  total: number | null;
  rendimento?: Rendimento;
  /** Custo por 1 unidade do rendimento; `null` sem rendimento ou sem total. */
  custoPorRendimento: number | null;
  erros: string[];
}

const MENSAGEM_UNIDADE = (nome: string, usada: string, cadastro: string) => `${nome}: a unidade ${usada} não combina com a do cadastro (${cadastro}).`;

/**
 * A linha está em "und" e o insumo é comprado por peso ou volume ("3 tomates", tomate por kg): o custo e a quantidade
 * a comprar precisam do peso (g) ou do volume (ml) de 1 unidade, informado uma vez na linha (pedido de 14/10/2026).
 */
export const pedePesoDaUnidade = (c: Pick<ComponenteDaReceita, 'unidade'>, insumo: Pick<Insumo, 'unidade'>): boolean =>
  c.unidade === 'und' && ehUnidade(insumo.unidade) && grandezaDe(insumo.unidade) !== 'unidade';
/** "g" para o insumo por peso, "ml" para o por volume: a medida em que o peso de 1 unidade é pedido. */
export const medidaDoPesoDaUnidade = (insumo: Pick<Insumo, 'unidade'>): 'g' | 'ml' => (grandezaDe(insumo.unidade) === 'volume' ? 'ml' : 'g');
export const mensagemDoPesoDaUnidade = (insumo: Pick<Insumo, 'nome' | 'unidade'>) =>
  medidaDoPesoDaUnidade(insumo) === 'ml' ? `${insumo.nome}: informe o volume de 1 unidade (ml).` : `${insumo.nome}: informe o peso de 1 unidade (g).`;

/** A quantidade da linha numa unidade que o insumo entende (em "und" com o peso: unidades × peso); `null` se não dá. */
function medidaNoInsumo(c: Pick<ComponenteDaReceita, 'quantidade' | 'unidade' | 'pesoDaUnidade'>, insumo: Pick<Insumo, 'unidade'>): { quantidade: number; unidade: string } | null {
  if (mesmaGrandeza(c.unidade, insumo.unidade)) return { quantidade: c.quantidade, unidade: c.unidade };
  if (pedePesoDaUnidade(c, insumo) && c.pesoDaUnidade! > 0) return { quantidade: c.quantidade * c.pesoDaUnidade!, unidade: medidaDoPesoDaUnidade(insumo) };
  return null;
}

/**
 * O custo de um preparo pronto, em R$ por `unidade` dele: calculado da receita ligada quando dá (receita nova: custo
 * por rendimento; receita da planilha: custo por kg do preparo indicado), senão o custo registrado no cadastro.
 */
export function custoDoPreparo(
  p: Preparo,
  cadastro: Cadastro,
  emCurso: ReadonlySet<string> = new Set(),
): { custoUnitario: number; calculado: boolean; origem: 'producao' | 'receita' | 'registrado' } {
  // o custo real do que está guardado (média das produções registradas) vale antes da conta da receita (16/10/2026):
  // quem consome paga o que o preparo de fato custou, com o rendimento que de fato saiu
  if (typeof p.custoReal === 'number' && Number.isFinite(p.custoReal) && p.custoReal >= 0) return { custoUnitario: p.custoReal, calculado: true, origem: 'producao' };
  const registrado = { custoUnitario: p.custoUnitario ?? 0, calculado: false, origem: 'registrado' as const };
  const receita = p.receitaId ? cadastro.receitas.find((r) => r.id === p.receitaId) : undefined;
  if (!receita || emCurso.has(p.id)) return registrado;
  if (ehReceitaNova(receita)) {
    const ficha = calcularFicha(receita, cadastro, new Set(emCurso).add(p.id));
    if (ficha.total === null || !ficha.rendimento || !mesmaGrandeza(ficha.rendimento.unidade, p.unidade)) return registrado;
    const rende = converter(ficha.rendimento.quantidade, ficha.rendimento.unidade, p.unidade);
    return rende > 0 ? { custoUnitario: ficha.total / rende, calculado: true, origem: 'receita' } : registrado;
  }
  // receita da planilha: o preparo indicado (ou o principal), que a planilha mede em gramas
  const calculado = calcularReceita(receita, tabelaDePrecosDosInsumos(cadastro.insumos))[p.blocoDaReceita ?? 0];
  if (!calculado || !(calculado.peso > 0) || !mesmaGrandeza(p.unidade, 'kg')) return registrado;
  return { custoUnitario: calculado.custoPorKg * converter(1, p.unidade, 'kg'), calculado: true, origem: 'receita' };
}

/**
 * A ficha técnica de uma receita nova: custo de cada componente (dos insumos e dos preparos prontos, pelo preço de
 * agora), total e custo por unidade do rendimento. Unidade de outra grandeza é erro do componente e o total fica `null`.
 */
export function calcularFicha(r: Receita, cadastro: Cadastro, emCurso: ReadonlySet<string> = new Set()): FichaCalculada {
  const componentes = (r.componentes ?? []).map((c): ComponenteCalculado => {
    const falha = (nome: string, erro: string): ComponenteCalculado => ({ ...c, nome, custoUnitario: null, custo: null, erro });
    if (c.tipo === 'insumo') {
      const insumo = cadastro.insumos.find((i) => i.id === c.id);
      if (!insumo) return falha(c.id, 'Insumo não encontrado no cadastro.');
      if (pedePesoDaUnidade(c, insumo) && !(c.pesoDaUnidade! > 0)) return falha(insumo.nome, mensagemDoPesoDaUnidade(insumo));
      const umaUnidade = medidaNoInsumo({ ...c, quantidade: 1 }, insumo);
      const medida = medidaNoInsumo(c, insumo);
      if (!umaUnidade || !medida) return falha(insumo.nome, MENSAGEM_UNIDADE(insumo.nome, c.unidade, insumo.unidade));
      // Custo Líquido: Preço De Compra × FC (1 kg a R$ 6,33 com FC 1,24 custa R$ 7,85 na receita)
      const fc = fatorDeCorrecao(insumo);
      return {
        ...c,
        nome: insumo.nome,
        custoUnitario: custoProporcional(insumo, umaUnidade.quantidade, umaUnidade.unidade) * fc,
        custo: custoProporcional(insumo, medida.quantidade, medida.unidade) * fc,
        ...(temFC(insumo) ? {} : { semFC: true }),
      };
    }
    const preparo = cadastro.preparos.find((p) => p.id === c.id);
    if (!preparo) return falha(c.id, 'Preparo pronto não encontrado no cadastro.');
    if (!mesmaGrandeza(c.unidade, preparo.unidade)) return falha(preparo.nome, MENSAGEM_UNIDADE(preparo.nome, c.unidade, preparo.unidade));
    if (emCurso.has(preparo.id)) return falha(preparo.nome, `${preparo.nome}: a receita deste preparo usa ele mesmo.`);
    const porUnidade = custoDoPreparo(preparo, cadastro, emCurso).custoUnitario * converter(1, c.unidade, preparo.unidade);
    return { ...c, nome: preparo.nome, custoUnitario: porUnidade, custo: porUnidade * c.quantidade };
  });
  const erros = componentes.flatMap((c) => (c.erro ? [c.erro] : []));
  const total = erros.length ? null : componentes.reduce((s, c) => s + (c.custo ?? 0), 0);
  const rendimento = r.rendimento;
  const custoPorRendimento = total !== null && rendimento && rendimento.quantidade > 0 ? total / rendimento.quantidade : null;
  return { componentes, total, rendimento, custoPorRendimento, erros };
}

/** Os erros de uma receita nova (vazio = pode salvar). */
export function validarReceita(r: Partial<Receita>, cadastro: Cadastro): string[] {
  const erros: string[] = [];
  if (!(r.titulo ?? '').trim()) erros.push('Informe o nome da receita.');
  const componentes = r.componentes ?? [];
  if (!componentes.length) erros.push('Escolha pelo menos um insumo ou preparo pronto.');
  for (const c of componentes) {
    if (c.tipo !== 'insumo' && c.tipo !== 'preparo') erros.push('Componente inválido.');
    else if (!ehUnidade(c.unidade)) erros.push('Informe a unidade de cada componente (g, kg, ml, L ou und).');
    else if (!(typeof c.quantidade === 'number' && Number.isFinite(c.quantidade) && c.quantidade > 0)) erros.push('A quantidade de cada componente precisa ser maior que zero.');
    else if (c.pesoDaUnidade !== undefined && !(typeof c.pesoDaUnidade === 'number' && Number.isFinite(c.pesoDaUnidade) && c.pesoDaUnidade > 0))
      erros.push('O peso de 1 unidade precisa ser maior que zero.');
    // o preparo produzido por esta receita não pode ser ingrediente dela
    else if (c.tipo === 'preparo' && r.id !== undefined && cadastro.preparos.find((p) => p.id === c.id)?.receitaId === r.id)
      erros.push('A receita não pode usar o preparo pronto que ela mesma produz.');
  }
  if (!r.rendimento) erros.push('Informe o rendimento.');
  else {
    if (!ehUnidade(r.rendimento.unidade)) erros.push('Informe a unidade do rendimento (g, kg, ml, L ou und).');
    if (!(typeof r.rendimento.quantidade === 'number' && Number.isFinite(r.rendimento.quantidade) && r.rendimento.quantidade > 0)) erros.push('O rendimento precisa ser maior que zero.');
  }
  if (r.passos !== undefined) erros.push(...validarPassos(r.passos));
  if (!erros.length) erros.push(...calcularFicha(r as Receita, cadastro).erros);
  return [...new Set(erros)];
}

/** A receita com o passo a passo como fica guardado (`passosLimpos`); sem nenhum passo, o campo sai. */
export function comPassosLimpos<T extends Pick<Receita, 'passos'>>(r: T): T {
  const { passos, ...resto } = r;
  const limpos = Array.isArray(passos) ? passosLimpos(passos) : [];
  return (limpos.length ? { ...resto, passos: limpos } : resto) as T;
}

/**
 * A receita com os passos juntos num só já separados, um por passo (14/11/2026): os de cada preparo da planilha e os da
 * receita nova. Os passos sem passos juntos (e a receita sem nenhum) ficam exatamente como estavam.
 */
export function comPassosSeparados<T extends Pick<Receita, 'blocos' | 'passos'>>(r: T): T {
  const juntosNosPreparos = (r.blocos ?? []).some((b) => temPassosJuntos(b.passos ?? []));
  const juntosNaReceita = !!r.passos && temPassosJuntos(r.passos);
  if (!juntosNosPreparos && !juntosNaReceita) return r;
  return {
    ...r,
    ...(juntosNosPreparos && { blocos: r.blocos.map((b) => (temPassosJuntos(b.passos ?? []) ? { ...b, passos: separarPassos(b.passos) } : b)) }),
    ...(juntosNaReceita && { passos: separarPassos(r.passos!) }),
  };
}

/** A receita nova nasce com a categoria (pedido da dona de 21/10/2026); as salvas antes sem ela seguem abrindo e salvando. */
export const MENSAGEM_ESCOLHA_A_CATEGORIA = 'Escolha a categoria.';
export const validarCategoriaDaReceita = (categoria: unknown): string[] => (typeof categoria === 'string' && categoria.trim() ? [] : [MENSAGEM_ESCOLHA_A_CATEGORIA]);

/** O que pode estar ligado a uma receita: os produtos, os preparos prontos e as tarefas da cozinha. */
export interface LigacoesDaReceita {
  produtos: readonly Pick<Produto, 'nome' | 'receitaId'>[];
  preparos: readonly Pick<Preparo, 'nome' | 'receitaId'>[];
  tarefas?: readonly Pick<TarefaDeProducao, 'receitaId' | 'estado' | 'pedidoNumero'>[];
}

/**
 * Onde a receita é usada (vazio = pode ser excluída, pedido da dona de 21/10/2026): os produtos e os preparos prontos
 * ligados a ela e as tarefas da cozinha ainda abertas que a usam. Uma receita não usa outra direto (os componentes são
 * insumos e preparos prontos; o preparo pronto feito por esta receita já entra aqui).
 */
export function usosDaReceita(receitaId: string, ligacoes: LigacoesDaReceita): string[] {
  const usos = [
    ...ligacoes.produtos.filter((p) => p.receitaId === receitaId).map((p) => `${p.nome} (produto)`),
    ...ligacoes.preparos.filter((p) => p.receitaId === receitaId).map((p) => `${p.nome} (preparo pronto)`),
    ...(ligacoes.tarefas ?? [])
      .filter((t) => t.receitaId === receitaId && t.estado !== 'Concluída' && t.estado !== 'Cancelada')
      .map((t) => `pedido ${numeroDoPedido(t.pedidoNumero)} (tarefa da cozinha)`),
  ];
  return [...new Set(usos)];
}

/** "Esta receita não pode ser excluída: está ligada a Torta de limão (produto) e Creme (preparo pronto)." */
export function mensagemDaReceitaEmUso(usos: readonly string[]): string {
  const lista = usos.length > 1 ? `${usos.slice(0, -1).join(', ')} e ${usos[usos.length - 1]}` : (usos[0] ?? '');
  return `Esta receita não pode ser excluída: está ligada a ${lista}.`;
}

/** O que uma receita pede de um insumo ou preparo pronto. */
export interface NecessidadeDaReceita {
  tipo: 'insumo' | 'preparo';
  /** Id no cadastro; `null` quando o ingrediente da receita não está em cadastro nenhum. */
  id: string | null;
  nome: string;
  quantidade: number;
  unidade: string;
}

/**
 * O que a receita pede, para fazer `fator` vezes o que está escrito. Receita nova: os componentes. Receita da planilha:
 * as linhas do preparo principal, descendo pelos preparos ligados (a mesma conta da produção), cada uma com o insumo de
 * mesmo nome. Soma por item e unidade.
 */
export function necessidadesDaReceita(r: Receita, cadastro: Cadastro, fator = 1): NecessidadeDaReceita[] {
  const soma = new Map<string, NecessidadeDaReceita>();
  const somar = (n: NecessidadeDaReceita) => {
    const chave = `${n.tipo}|${n.id ?? chaveDoInsumo(n.nome)}|${n.unidade}`;
    const atual = soma.get(chave);
    if (atual) atual.quantidade += n.quantidade;
    else soma.set(chave, { ...n });
  };

  if (ehReceitaNova(r)) {
    for (const c of r.componentes) {
      const insumo = c.tipo === 'insumo' ? cadastro.insumos.find((i) => i.id === c.id) : undefined;
      const nome = (c.tipo === 'insumo' ? insumo?.nome : cadastro.preparos.find((p) => p.id === c.id)?.nome) ?? c.id;
      // em "und" com o peso de 1 unidade (tomate por kg), sai o peso: unidades × peso
      const medida = insumo ? (medidaNoInsumo(c, insumo) ?? c) : c;
      // a receita escreve a quantidade líquida; do estoque (e das compras) sai a bruta: × FC do insumo
      somar({ tipo: c.tipo, id: c.id, nome, quantidade: medida.quantidade * fator * fatorDeCorrecao(insumo), unidade: medida.unidade });
    }
    return [...soma.values()];
  }

  const descer = (i: number, f: number, caminho: Set<number>) => {
    const b = r.blocos[i];
    b.ingredientes.forEach((l, j) => {
      const qtdBruta = l[4] ?? 0;
      const alvo = b.ligacoes?.[j] ?? null;
      if (alvo !== null && alvo !== i && r.blocos[alvo] && !caminho.has(alvo)) {
        const peso = pesoDoPreparo(r.blocos[alvo]);
        if (peso > 0) descer(alvo, (f * qtdBruta) / peso, new Set(caminho).add(alvo));
        return;
      }
      const insumo = insumoPeloNome(cadastro.insumos, l[0]);
      somar({ tipo: 'insumo', id: insumo?.id ?? null, nome: insumo?.nome ?? l[0], quantidade: qtdBruta * f, unidade: lerUnidade(l[2]) ?? l[2] });
    });
  };
  if (r.blocos.length) descer(0, fator, new Set([0]));
  return [...soma.values()];
}

export interface FaltaDaReceita extends NecessidadeDaReceita {
  /** Saldo em estoque, na mesma `unidade`; `null` quando não há cadastro ou a unidade é de outra grandeza. */
  saldo: number | null;
  /** Quanto falta (necessário − saldo, nunca negativo). Sem saldo conhecido, falta tudo. */
  falta: number;
  /** A unidade da receita não combina com a do cadastro: o saldo não pôde ser comparado. */
  erro?: string;
}

/**
 * Para cada item que a receita pede: o saldo em estoque e quanto falta. Tudo na unidade do cadastro quando dá para
 * converter (soma g com kg); quando não dá, a linha fica na unidade da receita, com `erro`.
 */
export function faltasDaReceita(r: Receita, cadastro: Cadastro, fator = 1): FaltaDaReceita[] {
  const soma = new Map<string, FaltaDaReceita>();
  for (const n of necessidadesDaReceita(r, cadastro, fator)) {
    const alvo: { nome: string; unidade: Unidade; saldo: number } | undefined =
      n.id === null ? undefined : n.tipo === 'insumo' ? cadastro.insumos.find((i) => i.id === n.id) : cadastro.preparos.find((p) => p.id === n.id);
    const combina = alvo !== undefined && mesmaGrandeza(n.unidade, alvo.unidade);
    const unidade = combina ? alvo.unidade : n.unidade;
    const quantidade = combina ? converter(n.quantidade, n.unidade, alvo.unidade) : n.quantidade;
    const chave = `${n.tipo}|${n.id ?? chaveDoInsumo(n.nome)}|${unidade}`;
    const atual = soma.get(chave);
    if (atual) atual.quantidade += quantidade;
    else
      soma.set(chave, {
        ...n,
        unidade,
        quantidade,
        saldo: combina ? alvo.saldo : null,
        falta: 0,
        ...(alvo && !combina ? { erro: MENSAGEM_UNIDADE(alvo.nome, n.unidade, alvo.unidade) } : {}),
      });
  }
  return [...soma.values()].map((f) => ({ ...f, falta: Math.max(0, f.quantidade - (f.saldo ?? 0)) }));
}

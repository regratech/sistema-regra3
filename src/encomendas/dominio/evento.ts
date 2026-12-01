import { adicionarNaLista, definirQuantidade, tirarOrigem, type ItemDaLista, type OrigemDaCompra } from './compras';
import { normalizarNome } from './custos';
import type { Cadastro } from './fichas';
import { consolidar, necessidadesDoProduto, necessidadesParaProduzir, receitaDoPreparo, rendimentoDoPreparo, type LinhaComEstoque, type Necessidade } from './preparos';
import { vendidoPorPeso, type Produto, type Receita } from './produtos';
import { GRAMAS_DA_UNIDADE_POR_PESO } from './unidade-de-producao';

/**
 * Planejar Evento (pedido da dona de 16/10/2026): o PAX deixa de ser "1 unidade por pessoa". A pessoa informa quantos
 * convidados e os produtos; cada produto tem um consumo por pessoa (em g, ml ou und) ou quantas pessoas uma unidade
 * serve. O sistema calcula as unidades de cada produto (arredondando para cima só no fim), desce pelas fichas técnicas
 * até os insumos (os Preparos Prontos entram como preparos; só o que falta deles é desmontado nos insumos), junta os
 * insumos repetidos entre os produtos, compara com o estoque e mostra o que comprar. Planejar NUNCA baixa o estoque.
 */

/** O consumo de um produto por convidado. */
export type ConsumoPorPessoa = { tipo: 'quantidade'; quantidade: number; unidade: 'g' | 'ml' | 'und' } | { tipo: 'pessoas-por-unidade'; pessoas: number };
export const UNIDADES_DO_CONSUMO = ['g', 'ml', 'und'] as const;

/** De onde veio o consumo sugerido (a tela mostra, para a pessoa conferir). */
export interface ConsumoSugerido {
  consumo: ConsumoPorPessoa;
  origem: string;
}

/** O consumo é válido (número maior que zero, unidade conhecida)? */
export function consumoValido(c: unknown): c is ConsumoPorPessoa {
  const x = c as Partial<Record<string, unknown>> | null | undefined;
  if (!x || typeof x !== 'object') return false;
  if (x.tipo === 'pessoas-por-unidade') return typeof x.pessoas === 'number' && Number.isFinite(x.pessoas) && x.pessoas > 0;
  return x.tipo === 'quantidade' && typeof x.quantidade === 'number' && Number.isFinite(x.quantidade) && x.quantidade > 0 && (UNIDADES_DO_CONSUMO as readonly unknown[]).includes(x.unidade);
}

/**
 * O peso de 1 unidade do produto, em gramas: nos produtos da planilha, o Peso da Receita (coluna I, o produto inteiro);
 * nos produtos novos com receita nova, o peso de 1 unidade (o mesmo que a cozinha usa); no produto vendido por peso,
 * a unidade de produção de 500 g (`GRAMAS_DA_UNIDADE_POR_PESO`, a mesma de `necessidadesDoProduto`). `null` quando não há.
 */
export function pesoDaUnidade(p: Pick<Produto, 'pesoReceita' | 'pesoUnitario' | 'criadoNoAdm'> & Partial<Pick<Produto, 'vendaPorPeso'>>): number | null {
  if (vendidoPorPeso(p)) return GRAMAS_DA_UNIDADE_POR_PESO;
  if (!p.criadoNoAdm) return p.pesoReceita > 0 ? p.pesoReceita : null;
  return p.pesoUnitario > 0 ? p.pesoUnitario : null;
}

/** Os gramas por pessoa do resumo da planilha da receita (linha "Custo por Pessoa"), do preparo principal. */
function gramasPorPessoaDaFicha(r: Receita | undefined): number | null {
  const linha = r?.blocos[0]?.resumo.find((l) => typeof l[0] === 'string' && /pessoa/i.test(l[0]) && typeof l[1] === 'number');
  return linha && (linha[1] as number) > 0 ? (linha[1] as number) : null;
}

/**
 * O consumo por pessoa que vale para o produto, sem inventar: (1) o que a dona informou no produto (`consumoPorPessoa`);
 * (2) "Serve Pessoas" do cadastro (pessoas por unidade); (3) nos produtos da planilha, o Peso Unitário da planilha de
 * produtos (coluna F, gramas por pessoa: a mesma conta do "Rendimento em Pessoas"); (4) os gramas por pessoa do resumo
 * da ficha da receita, quando o peso de 1 unidade do produto é conhecido. Sem nenhum: `null` (a pessoa precisa preencher).
 */
export function consumoSugerido(p: Produto, receitas: readonly Receita[]): ConsumoSugerido | null {
  if (consumoValido(p.consumoPorPessoa)) return { consumo: p.consumoPorPessoa, origem: 'Cadastro do produto' };
  if (typeof p.servePessoas === 'number' && p.servePessoas > 0) return { consumo: { tipo: 'pessoas-por-unidade', pessoas: p.servePessoas }, origem: 'Serve pessoas, do cadastro do produto' };
  if (!p.criadoNoAdm && p.pesoUnitario > 0 && p.pesoReceita > 0) return { consumo: { tipo: 'quantidade', quantidade: p.pesoUnitario, unidade: 'g' }, origem: 'Planilha de produtos (peso unitário por pessoa)' };
  const daFicha = gramasPorPessoaDaFicha(receitas.find((r) => r.id === p.receitaId));
  if (daFicha !== null && pesoDaUnidade(p) !== null) return { consumo: { tipo: 'quantidade', quantidade: daFicha, unidade: 'g' }, origem: 'Ficha da receita (gramas por pessoa)' };
  return null;
}

/** "70 g por Pessoa" ou "1 Unidade Serve 8 Pessoas". */
export function textoDoConsumo(c: ConsumoPorPessoa): string {
  const n = (x: number) => String(Math.round(x * 1000) / 1000).replace('.', ',');
  return c.tipo === 'pessoas-por-unidade' ? `1 unidade serve ${n(c.pessoas)} ${c.pessoas === 1 ? 'pessoa' : 'pessoas'}` : `${n(c.quantidade)} ${c.unidade} por pessoa`;
}

/**
 * Quantas unidades do produto para `convidados`: a conta exata e as unidades inteiras (para cima, só aqui no fim).
 * Pessoas por unidade: convidados ÷ pessoas. Por quantidade em und: convidados × quantidade. Em g ou ml: o total ÷ o
 * peso de 1 unidade do produto (em ml, só com produto medido em ml; hoje os produtos são medidos em gramas).
 */
export function unidadesParaConvidados(convidados: number, consumo: ConsumoPorPessoa, produto: Pick<Produto, 'pesoReceita' | 'pesoUnitario' | 'criadoNoAdm'> & Partial<Pick<Produto, 'vendaPorPeso'>>): { exato: number; unidades: number } | { erro: string } {
  let exato: number;
  if (consumo.tipo === 'pessoas-por-unidade') exato = convidados / consumo.pessoas;
  else if (consumo.unidade === 'und') exato = convidados * consumo.quantidade;
  else {
    if (consumo.unidade === 'ml') return { erro: 'O produto é medido em gramas: informe o consumo em g ou em pessoas por unidade.' };
    const peso = pesoDaUnidade(produto);
    if (peso === null) return { erro: 'Falta o peso de 1 unidade do produto: informe o consumo em pessoas por unidade.' };
    exato = (convidados * consumo.quantidade) / peso;
  }
  // folga das contas quebradas: 2,0000000001 unidades são 2
  return { exato, unidades: Math.ceil(exato - 1e-9) };
}

/** Um produto escolhido no plano: o consumo (vazio = o sugerido) e as unidades editadas à mão (vazio = as calculadas). */
export interface ItemDoPlanoDeEvento {
  produtoId: string;
  consumo?: ConsumoPorPessoa;
  unidades?: number;
}

/**
 * O plano de um evento guardado pela antiga tela Planejar Evento (coleção `encomendas:planos-de-evento`). A tela saiu em
 * 16/10/2026 (o evento é planejado pelo PAX da lista de Produtos): os planos guardados só são lidos, para dar nome às
 * compras antigas "Evento: <nome>" da Lista de Compras.
 */
export interface PlanoDeEvento {
  id: string;
  nome: string;
  /** AAAA-MM-DD, opcional. */
  data?: string;
  convidados: number;
  itens: ItemDoPlanoDeEvento[];
  /** Quantidade a comprar editada à mão, por insumo (chave `chaveDaCompra`), na unidade da linha. */
  compras?: Record<string, number>;
  criadoEm: string;
  atualizadoEm: string;
  /** Quando a lista de compras foi gerada pela última vez a partir deste plano. */
  listaGeradaEm?: string;
}

/** Uma linha de produto do plano calculado. */
export interface ProdutoDoPlano {
  produtoId: string;
  nome: string;
  /** O consumo que valeu (o do plano ou o sugerido); `null`: falta informar. */
  consumo: ConsumoPorPessoa | null;
  origemDoConsumo?: string;
  /** A conta exata (sem arredondar) e as unidades que valem (as editadas ou as calculadas, para cima). */
  exato: number | null;
  unidades: number;
  editado: boolean;
  /** O que impede a conta (falta o consumo, falta o peso, produto sem receita…). */
  aviso?: string;
}

/** Uma linha do que comprar (insumo) ou produzir (preparo). */
export interface LinhaDoPlano extends LinhaComEstoque {
  /** A chave da linha (para a quantidade a comprar editada). */
  chave: string;
  /** Insumo: o que comprar (a falta, arredondada para cima, ou a editada). Preparo: o que produzir. */
  comprar: number;
  editado?: boolean;
  /** Preparo: sem receita (ou sem rendimento) a falta não pôde ser desmontada nos insumos. */
  semReceita?: boolean;
}

export interface PlanoCalculado {
  produtos: ProdutoDoPlano[];
  insumos: LinhaDoPlano[];
  preparos: LinhaDoPlano[];
  avisos: string[];
}

export const chaveDaCompra = (l: Pick<Necessidade, 'tipo' | 'id' | 'nome' | 'unidade'>) => `${l.tipo}|${l.id ?? normalizarNome(l.nome)}|${l.unidade}`;

/**
 * Arredonda a quantidade a comprar para cima, sem nunca tirar nada: g, ml e und em números inteiros; kg e L em três
 * casas (o grama ou o mililitro).
 */
export function paraCima(quantidade: number, unidade: string): number {
  if (!(quantidade > 0)) return 0;
  const casas = unidade === 'kg' || unidade === 'L' ? 1000 : 1;
  return Math.ceil(quantidade * casas - 1e-6) / casas;
}

/**
 * O plano calculado: as unidades de cada produto, os insumos e os preparos que elas pedem, o estoque de agora e o que
 * comprar. Os preparos que faltam são desmontados nos insumos deles só na parte que falta (os que já estão prontos não
 * contam os insumos de novo), quantas vezes for preciso (preparo dentro de preparo), sem nunca baixar o estoque.
 */
export function calcularPlanoDeEvento(plano: Pick<PlanoDeEvento, 'convidados' | 'itens' | 'compras'>, produtos: readonly Produto[], cadastro: Cadastro): PlanoCalculado {
  const avisos: string[] = [];
  const necessidades: Necessidade[] = [];
  const linhasDosProdutos = plano.itens.map((item): ProdutoDoPlano => {
    const produto = produtos.find((p) => p.id === item.produtoId);
    if (!produto) return { produtoId: item.produtoId, nome: item.produtoId, consumo: null, exato: null, unidades: 0, editado: false, aviso: 'Produto não encontrado.' };
    const sugerido = item.consumo ? { consumo: item.consumo, origem: 'Informado no plano' } : consumoSugerido(produto, cadastro.receitas);
    const conta = sugerido ? unidadesParaConvidados(plano.convidados, sugerido.consumo, produto) : null;
    const editado = item.unidades !== undefined;
    const unidades = editado ? item.unidades! : conta && 'unidades' in conta ? conta.unidades : 0;
    const linha: ProdutoDoPlano = {
      produtoId: produto.id,
      nome: produto.nome,
      consumo: sugerido?.consumo ?? null,
      ...(sugerido ? { origemDoConsumo: sugerido.origem } : {}),
      exato: conta && 'exato' in conta ? conta.exato : null,
      unidades,
      editado,
    };
    if (!sugerido && !editado) linha.aviso = 'Sem consumo por pessoa: informe quanto cada pessoa come (ou quantas pessoas uma unidade serve).';
    else if (conta && 'erro' in conta && !editado) linha.aviso = conta.erro;
    if (unidades > 0) {
      const { linhas, aviso } = necessidadesDoProduto(produto, unidades, cadastro);
      if (aviso) linha.aviso = aviso;
      necessidades.push(...linhas);
    }
    return linha;
  });

  // os preparos que faltam são desmontados nos insumos deles, só na parte que falta (preparo dentro de preparo também)
  let consolidadas = consolidar(necessidades, cadastro);
  const desmontado = new Map<string, number>();
  const semReceita = new Set<string>();
  for (let volta = 0; volta < 20; volta++) {
    let mudou = false;
    for (const l of consolidadas) {
      if (l.tipo !== 'preparo' || l.id === null || l.problema) continue;
      const delta = l.falta - (desmontado.get(l.id) ?? 0);
      if (!(delta > 1e-9)) continue;
      desmontado.set(l.id, l.falta);
      const preparo = cadastro.preparos.find((p) => p.id === l.id)!;
      const rende = rendimentoDoPreparo(preparo, cadastro.receitas);
      if (!receitaDoPreparo(preparo, cadastro.receitas) || !rende) {
        semReceita.add(preparo.id);
        continue;
      }
      necessidades.push(...necessidadesParaProduzir(preparo, cadastro, delta / rende.quantidade));
      mudou = true;
    }
    if (!mudou) break;
    consolidadas = consolidar(necessidades, cadastro);
  }

  const editadas = plano.compras ?? {};
  const comCompra = (l: LinhaComEstoque): LinhaDoPlano => {
    const chave = chaveDaCompra(l);
    const sugerida = l.tipo === 'insumo' ? paraCima(l.falta, l.unidade) : l.falta;
    const editado = l.tipo === 'insumo' && Object.prototype.hasOwnProperty.call(editadas, chave);
    return { ...l, chave, comprar: editado ? editadas[chave] : sugerida, ...(editado ? { editado: true } : {}), ...(l.tipo === 'preparo' && l.id && semReceita.has(l.id) ? { semReceita: true } : {}) };
  };
  const insumos = consolidadas.filter((l) => l.tipo === 'insumo').map(comCompra);
  const preparos = consolidadas.filter((l) => l.tipo === 'preparo').map(comCompra);
  for (const p of preparos) if (p.semReceita && p.falta > 0) avisos.push(`${p.nome}: sem receita com rendimento, os insumos do que falta produzir não entram na lista.`);
  for (const l of [...insumos, ...preparos]) if (l.problema) avisos.push(l.problema);
  return { produtos: linhasDosProdutos, insumos, preparos, avisos: [...new Set(avisos)] };
}

/** O que vai para a lista de compras: os insumos com quantidade a comprar maior que zero. */
export const comprasDoPlano = (c: PlanoCalculado): { nome: string; unidade: string; quantidade: number }[] =>
  c.insumos.filter((l) => l.comprar > 0).map((l) => ({ nome: l.nome, unidade: l.unidade, quantidade: l.comprar }));

/**
 * A lista de compras com o que o evento pede, pela origem dele (`evento:<id>`), sem duplicar: a linha nova entra; a que
 * já estava fica com a quantidade de agora (nunca menor que o já comprado); a que saiu do plano deixa de pedir (o já
 * comprado fica). Gerar de novo com o mesmo plano não muda nada.
 */
export function listaComOEvento(lista: readonly ItemDaLista[], linhas: readonly { nome: string; unidade: string; quantidade: number }[], origem: OrigemDaCompra): ItemDaLista[] {
  let nova: ItemDaLista[] = [...lista];
  const ficam = new Set<string>();
  for (const l of linhas) {
    if (!(l.quantidade > 0)) continue;
    const chave = normalizarNome(l.nome);
    ficam.add(`${chave}|${normalizarNome(l.unidade)}`);
    const parte = nova.find((i) => i.chave === chave)?.partes.find((p) => p.origem === origem && normalizarNome(p.unidade) === normalizarNome(l.unidade));
    if (!parte) nova = adicionarNaLista(nova, l, origem);
    else if (Math.abs(parte.quantidade - l.quantidade) > 1e-9) nova = definirQuantidade(nova, chave, origem, parte.unidade, Math.max(l.quantidade, parte.comprada ?? 0));
  }
  const sairam = nova.flatMap((i) => i.partes.filter((p) => p.origem === origem && !ficam.has(`${i.chave}|${normalizarNome(p.unidade)}`)).map((p) => ({ chave: i.chave, unidade: p.unidade })));
  for (const s of sairam) nova = tirarOrigem(nova, s.chave, origem, s.unidade);
  return nova;
}

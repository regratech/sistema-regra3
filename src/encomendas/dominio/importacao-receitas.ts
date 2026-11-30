/**
 * A aba Receitas da planilha padrão (uma linha por ingrediente) e a aba Passo a passo. Cada receita vira uma receita
 * NOVA, como a do formulário (insumos e preparos prontos, rendimento, categoria e passos), conferida pelas mesmas regras
 * (`validarReceita`). Ingrediente que não está em Insumos nem em Preparos prontos recusa a receita com a lista dos que
 * faltam (nenhum insumo é criado sozinho). A receita nova de mesmo nome é atualizada (os ingredientes, o rendimento, a
 * categoria e, se a planilha trouxer, os passos são trocados); a receita da planilha original nunca muda por aqui.
 */
import { preparoAtivo, type Preparo } from '@/encomendas/dominio/estoque';
import { comPassosLimpos, ehReceitaNova, validarCategoriaDaReceita, validarReceita, type Cadastro } from '@/encomendas/dominio/fichas';
import {
  celulaVazia,
  chaveDeComparacao,
  errosDasCelulas,
  indicePorChave,
  lerNumeroDaCelula,
  linhasQueValem,
  numeroDaPrevia,
  textoDaCelula,
  type LinhaBruta,
  type LinhaDaPrevia,
  type Mudanca,
  type Previa,
} from '@/encomendas/dominio/importacao';
import { criarId, insumoAtivo, lerUnidade, type Insumo } from '@/encomendas/dominio/insumos';
import type { ComponenteDaReceita, Receita } from '@/encomendas/dominio/produtos';


export const MENSAGEM_RECEITA_DA_PLANILHA = 'Receita da planilha original: altere pela tela.';
export const MENSAGEM_INGREDIENTE_REPETIDO = 'Ingrediente repetido nesta receita';

export type PlanoDaReceita = { acao: 'criar' | 'atualizar'; receita: Receita };

/**
 * A categoria escrita de qualquer jeito, como está na lista do buffet (`categorias`, 04/11/2026); `null` quando não é
 * uma delas. `guardada`: a que o item que já existe tem gravada, aceita mesmo fora da lista (dado antigo).
 */
export function lerCategoriaDoProduto(texto: string, categorias: readonly string[], guardada?: string) {
  const chave = chaveDeComparacao(texto);
  return [...categorias, ...(guardada ? [guardada] : [])].find((c) => chaveDeComparacao(c) === chave) ?? null;
}

/** A recusa da categoria escrita que não está na lista do buffet (o texto de sempre, com as categorias dele). */
export const mensagemDaCategoriaInvalida = (escrita: string, categorias: readonly string[]) => `Categoria inválida: ${escrita} (use ${categorias.join(', ')}).`;

/** O ingrediente pelo nome: um insumo ativo (pelo nome ou pelos antigos) ou, senão, um preparo pronto ativo. */
function achadorDeIngredientes(cadastro: Cadastro) {
  const insumos = indicePorChave(cadastro.insumos, (i: Insumo) => [i.nome, ...(i.outrosNomes ?? [])].map(chaveDeComparacao));
  const preparos = indicePorChave(cadastro.preparos, (p: Preparo) => [chaveDeComparacao(p.nome)]);
  return (nome: string): { tipo: 'insumo' | 'preparo'; id: string; nome: string } | { desativado: true } | null => {
    const chave = chaveDeComparacao(nome);
    const insumo = insumos(chave).find(insumoAtivo);
    if (insumo) return { tipo: 'insumo', id: insumo.id, nome: insumo.nome };
    const preparo = preparos(chave).find(preparoAtivo);
    if (preparo) return { tipo: 'preparo', id: preparo.id, nome: preparo.nome };
    if (insumos(chave).length || preparos(chave).length) return { desativado: true };
    return null;
  };
}

const nomeDoComponente = (c: ComponenteDaReceita, cadastro: Cadastro) =>
  (c.tipo === 'insumo' ? cadastro.insumos.find((i) => i.id === c.id)?.nome : cadastro.preparos.find((p) => p.id === c.id)?.nome) ?? c.id;
const textoDosIngredientes = (r: Pick<Receita, 'componentes'>, cadastro: Cadastro) =>
  (r.componentes ?? []).map((c) => `${nomeDoComponente(c, cadastro)} ${numeroDaPrevia(c.quantidade)} ${c.unidade}`).join(', ');
const textoDoRendimento = (r: Pick<Receita, 'rendimento'>) => (r.rendimento ? `${numeroDaPrevia(r.rendimento.quantidade)} ${r.rendimento.unidade}` : '');
const textoDosPassos = (r: Pick<Receita, 'passos'>) => {
  const n = r.passos?.length ?? 0;
  return n ? `${n} ${n === 1 ? 'passo' : 'passos'}` : 'Sem passos';
};

/** O que muda numa receita (ou, na nova, o que ela terá). */
function mudancasDaReceita(antes: Receita | undefined, depois: Receita, cadastro: Cadastro): Mudanca[] {
  const campos: [string, (r: Receita) => string][] = [
    ['Categoria', (r) => r.categoria],
    ['Rendimento', textoDoRendimento],
    ['Ingredientes', (r) => textoDosIngredientes(r, cadastro)],
    ['Passo a passo', textoDosPassos],
  ];
  return campos.map(([campo, ler]) => ({ campo, antes: antes ? ler(antes) : '', depois: ler(depois) })).filter((m) => m.antes !== m.depois);
}

/** Os passos da aba Passo a passo, por receita (chave de comparação do nome), na ordem; e os erros de cada linha. */
function passosDaPlanilha(brutas: unknown): { porReceita: Map<string, { textos: string[]; linhas: number[] }>; erros: LinhaDaPrevia<PlanoDaReceita>[]; ignoradas: number; erro?: string } {
  const { linhas, ignoradas, erro } = linhasQueValem('passos', brutas ?? []);
  const porReceita = new Map<string, { passos: { ordem: number; texto: string; linha: number }[] }>();
  const erros: LinhaDaPrevia<PlanoDaReceita>[] = [];
  const vistos = new Map<string, number>();
  for (const l of linhas) {
    const nome = textoDaCelula(l.celulas.receita);
    const falhas = errosDasCelulas('passos', l);
    const ordem = celulaVazia(l.celulas.ordem) ? undefined : lerNumeroDaCelula(l.celulas.ordem);
    if (ordem === null || (ordem !== undefined && !(Number.isInteger(ordem) && ordem > 0))) falhas.push('A ordem precisa ser um número inteiro maior que zero.');
    const chave = `${chaveDeComparacao(nome)}|${ordem}`;
    if (nome && ordem && vistos.has(chave)) falhas.splice(0, falhas.length, `Ordem repetida nesta receita (linha ${vistos.get(chave)}).`);
    else if (nome && ordem) vistos.set(chave, l.linha);
    if (falhas.length) {
      erros.push({ linhas: [l.linha], nome: `${nome || 'Passo a passo'} (passo a passo)`, situacao: 'erro', mudancas: [], avisos: [], erros: falhas });
      continue;
    }
    const da = porReceita.get(chaveDeComparacao(nome)) ?? { passos: [] };
    da.passos.push({ ordem: ordem!, texto: textoDaCelula(l.celulas.texto), linha: l.linha });
    porReceita.set(chaveDeComparacao(nome), da);
  }
  const ordenados = new Map([...porReceita].map(([k, v]) => {
    const passos = [...v.passos].sort((a, b) => a.ordem - b.ordem);
    return [k, { textos: passos.map((p) => p.texto), linhas: passos.map((p) => p.linha) }] as const;
  }));
  return { porReceita: ordenados, erros, ignoradas, erro };
}

/**
 * A prévia das abas Receitas e Passo a passo sobre o cadastro de agora. As linhas de uma receita (pelo nome, sem olhar
 * acentos e maiúsculas) viram um item só. Categoria, rendimento e unidade do rendimento valem da primeira linha que os
 * traz; uma linha com outro valor é erro da receita. A categoria tem de ser uma da lista do buffet (`categorias`,
 * 04/11/2026) ou a que a receita que já existe tem gravada.
 */
export function previaDasReceitas(brutas: unknown, brutasDosPassos: unknown, cadastro: Cadastro, categorias: readonly string[]): Previa<PlanoDaReceita> {
  const { linhas, ignoradas, erro } = linhasQueValem('receitas', brutas);
  const passos = passosDaPlanilha(brutasDosPassos);
  if (erro || passos.erro) return { tipo: 'receitas', itens: [], ignoradas: ignoradas + passos.ignoradas, erro: erro ?? passos.erro };

  // as linhas de cada receita, na ordem em que aparecem
  const grupos = new Map<string, LinhaBruta[]>();
  const semNome: LinhaDaPrevia<PlanoDaReceita>[] = [];
  for (const l of linhas) {
    const chave = chaveDeComparacao(textoDaCelula(l.celulas.receita));
    if (!chave) {
      semNome.push({ linhas: [l.linha], nome: 'Receita', situacao: 'erro', mudancas: [], avisos: [], erros: ['Receita em branco.'] });
      continue;
    }
    grupos.set(chave, [...(grupos.get(chave) ?? []), l]);
  }

  const idsUsados = cadastro.receitas.map((r) => r.id);
  const acharIngrediente = achadorDeIngredientes(cadastro);
  const itens: LinhaDaPrevia<PlanoDaReceita>[] = [...grupos].map(([chave, doGrupo]) => {
    const nome = textoDaCelula(doGrupo[0].celulas.receita);
    const daPlanilha = passos.porReceita.get(chave);
    const item: LinhaDaPrevia<PlanoDaReceita> = { linhas: [...doGrupo.map((l) => l.linha), ...(daPlanilha?.linhas ?? [])], nome, situacao: 'erro', mudancas: [], avisos: [], erros: [] };
    const erros = new Set<string>();
    // a receita de mesmo nome: a nova é atualizada; a da planilha original, nunca
    const existentes = cadastro.receitas.filter((r) => chaveDeComparacao(r.titulo) === chave);
    const atual = existentes.find(ehReceitaNova);

    // o que vale para a receita inteira: a primeira linha que traz; outra linha com outro valor é erro
    const daReceita = (id: string, titulo: string) => {
      const preenchidas = doGrupo.filter((l) => !celulaVazia(l.celulas[id]));
      if (!preenchidas.length) erros.add(`${titulo} em branco.`);
      const valores = new Set(preenchidas.map((l) => chaveDeComparacao(textoDaCelula(l.celulas[id]))));
      if (valores.size > 1) erros.add(`${titulo} diferente entre as linhas da receita.`);
      return preenchidas[0]?.celulas[id] ?? null;
    };
    const categoriaEscrita = textoDaCelula(daReceita('categoria', 'Categoria'));
    const categoria = categoriaEscrita ? lerCategoriaDoProduto(categoriaEscrita, categorias, atual?.categoria) : null;
    if (categoriaEscrita && !categoria) erros.add(mensagemDaCategoriaInvalida(categoriaEscrita, categorias));
    const rendimentoEscrito = daReceita('rendimento', 'Rendimento');
    const rendimento = celulaVazia(rendimentoEscrito) ? undefined : lerNumeroDaCelula(rendimentoEscrito);
    if (rendimento === null || (rendimento !== undefined && !(rendimento > 0))) erros.add('O rendimento precisa ser maior que zero.');
    const unidadeEscrita = textoDaCelula(daReceita('unidadeDoRendimento', 'Unidade do rendimento'));
    const unidadeDoRendimento = unidadeEscrita ? lerUnidade(unidadeEscrita) : null;
    if (unidadeEscrita && !unidadeDoRendimento) erros.add(`Unidade inválida: ${unidadeEscrita} (use g, kg, ml, L ou und).`);

    // os ingredientes, linha a linha
    const componentes: ComponenteDaReceita[] = [];
    const faltando: string[] = [];
    const desativados: string[] = [];
    const vistos = new Map<string, number>();
    for (const l of doGrupo) {
      for (const e of errosDasCelulas('receitas', l, ['ingrediente', 'quantidade', 'unidade'])) erros.add(`Linha ${l.linha}: ${e}`);
      const ingrediente = textoDaCelula(l.celulas.ingrediente);
      const quantidade = celulaVazia(l.celulas.quantidade) ? undefined : lerNumeroDaCelula(l.celulas.quantidade);
      if (quantidade === null || (quantidade !== undefined && !(quantidade > 0))) erros.add(`Linha ${l.linha}: a quantidade precisa ser maior que zero.`);
      const unidadeTexto = textoDaCelula(l.celulas.unidade);
      const unidade = unidadeTexto ? lerUnidade(unidadeTexto) : null;
      if (unidadeTexto && !unidade) erros.add(`Linha ${l.linha}: unidade inválida: ${unidadeTexto} (use g, kg, ml, L ou und).`);
      if (!ingrediente) continue;
      const chaveDoIngrediente = chaveDeComparacao(ingrediente);
      if (vistos.has(chaveDoIngrediente)) {
        erros.add(`${MENSAGEM_INGREDIENTE_REPETIDO}: ${ingrediente} (linhas ${vistos.get(chaveDoIngrediente)} e ${l.linha}).`);
        continue;
      }
      vistos.set(chaveDoIngrediente, l.linha);
      const achado = acharIngrediente(ingrediente);
      if (!achado) faltando.push(ingrediente);
      else if ('desativado' in achado) desativados.push(ingrediente);
      else if (quantidade && unidade) componentes.push({ tipo: achado.tipo, id: achado.id, quantidade, unidade });
    }
    if (faltando.length) erros.add(`${faltando.length === 1 ? 'Ingrediente não encontrado' : 'Ingredientes não encontrados'}: ${faltando.join(', ')}.`);
    if (desativados.length) erros.add(`${desativados.length === 1 ? 'Ingrediente desativado' : 'Ingredientes desativados'}: ${desativados.join(', ')}.`);

    if (!atual && existentes.length) return { ...item, erros: [MENSAGEM_RECEITA_DA_PLANILHA] };
    if (erros.size) return { ...item, erros: [...erros] };

    const passosNovos = daPlanilha?.textos;
    const base: Receita = atual ?? { id: criarId(nome, idsUsados, 'receita'), titulo: nome, categoria: '', blocos: [] };
    const receita: Receita = comPassosLimpos({
      ...base,
      categoria: categoria!,
      componentes,
      rendimento: { quantidade: rendimento!, unidade: unidadeDoRendimento! },
      // sem linhas no Passo a passo, os passos que a receita já tem ficam
      ...(passosNovos ? { passos: passosNovos } : {}),
    });
    const falhas = [...validarCategoriaDaReceita(receita.categoria), ...validarReceita(receita, cadastro)];
    if (falhas.length) return { ...item, erros: falhas };
    const mudancas = mudancasDaReceita(atual, receita, cadastro);
    if (atual && !mudancas.length) return { ...item, situacao: 'igual' };
    if (!atual) idsUsados.push(receita.id);
    return { ...item, situacao: atual ? 'atualizar' : 'novo', mudancas, plano: { acao: atual ? 'atualizar' : 'criar', receita } };
  });

  // passos de uma receita que não está na aba Receitas
  const semReceita = [...passos.porReceita]
    .filter(([chave]) => !grupos.has(chave))
    .map(([, p]): LinhaDaPrevia<PlanoDaReceita> => ({ linhas: p.linhas, nome: 'Passo a passo', situacao: 'erro', mudancas: [], avisos: [], erros: ['A receita deste passo a passo não está na aba "Receitas".'] }));
  return { tipo: 'receitas', itens: [...itens, ...semNome, ...passos.erros, ...semReceita], ignoradas: ignoradas + passos.ignoradas };
}

/** As receitas com a prévia aplicada: as atualizadas no lugar, as novas no fim (o id não repete o de outra). */
export function receitasComAPrevia(receitas: readonly Receita[], previa: Previa<PlanoDaReceita>): Receita[] {
  const lista = [...receitas];
  for (const { plano } of previa.itens) {
    if (!plano) continue;
    const i = lista.findIndex((r) => r.id === plano.receita.id);
    if (plano.acao === 'atualizar' && i >= 0) lista[i] = plano.receita;
    else lista.push(i >= 0 ? { ...plano.receita, id: criarId(plano.receita.titulo, lista.map((r) => r.id), 'receita') } : plano.receita);
  }
  return lista;
}


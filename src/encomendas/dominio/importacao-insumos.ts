/**
 * A aba Insumos da planilha padrão: cada linha cria um insumo novo ou atualiza um que já existe (pelo Código, se
 * preenchido; senão pela Descrição, sem olhar acentos, maiúsculas e espaços). No que já existe, só as células
 * preenchidas mudam (célula vazia = fica como está). Preço novo é preço da dona (`precoDefinido`), como na tela, e a
 * prévia avisa quantas receitas e produtos mudam de custo. A unidade só muda de medida sem movimentações no estoque.
 * A descrição e a categoria entram no padrão de escrita da dona (`noPadraoDeEscrita`: só muda maiúscula/minúscula).
 */
import { chaveDoInsumo, chavesDoInsumo, dadosComUnidade, lerUnidade, MENSAGEM_UNIDADE_COM_MOVIMENTACAO, mesmaGrandeza, novoInsumo, precoPorUnidade, atualizarInsumo, validarInsumo, type DadosDoInsumo, type Insumo } from '@/encomendas/dominio/insumos';
import {
  celulaVazia,
  chaveDeComparacao,
  errosDasCelulas,
  indicePorChave,
  numeroOpcional,
  linhasQueValem,
  mensagemDeRepetido,
  numeroDaPrevia,
  reaisDaPrevia,
  textoDaCelula,
  type LinhaDaPrevia,
  type Mudanca,
  type Previa,
} from '@/encomendas/dominio/importacao';
import { noPadraoDeEscrita } from '@/encomendas/dominio/padrao-de-escrita';
import type { Produto, Receita } from '@/encomendas/dominio/produtos';

export interface EstadoDosInsumos {
  insumos: readonly Insumo[];
  receitas: readonly Pick<Receita, 'id' | 'titulo' | 'blocos' | 'componentes'>[];
  produtos: readonly Pick<Produto, 'receitaId'>[];
}

export type PlanoDoInsumo = { acao: 'criar'; dados: DadosDoInsumo } | { acao: 'atualizar'; insumo: Insumo };

const UNIDADE_INVALIDA = (t: string) => `Unidade inválida: ${t} (use g, kg, ml, L ou und).`;

/** Todos os nomes do insumo (o de hoje e os antigos) na chave de comparação. */
const chavesDeComparacao = (i: Pick<Insumo, 'nome' | 'outrosNomes'>) => new Set([i.nome, ...(i.outrosNomes ?? [])].map(chaveDeComparacao));

/** As receitas (nova, pelo id; da planilha, pelo nome) e os produtos ligados a elas que usam o insumo. */
export function quemUsaOInsumo(insumo: Pick<Insumo, 'id' | 'nome' | 'outrosNomes'>, estado: Pick<EstadoDosInsumos, 'receitas' | 'produtos'>): { receitas: number; produtos: number } {
  const chaves = new Set(chavesDoInsumo(insumo));
  const receitas = estado.receitas.filter(
    (r) =>
      (r.componentes ?? []).some((c) => c.tipo === 'insumo' && c.id === insumo.id) ||
      r.blocos.some((b, bi) =>
        b.ingredientes.some((l, j) => {
          const alvo = b.ligacoes?.[j] ?? null;
          if (alvo !== null && alvo !== bi) return false; // a linha usa outro preparo da receita
          return chaves.has(chaveDoInsumo(l[0]));
        }),
      ),
  );
  const ids = new Set(receitas.map((r) => r.id));
  return { receitas: receitas.length, produtos: estado.produtos.filter((p) => p.receitaId && ids.has(p.receitaId)).length };
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

const precoDoInsumo = (i: Insumo) => (i.semPreco ? 'Sem preço' : `${reaisDaPrevia(precoPorUnidade(i))} / ${i.unidade}`);

/** O que muda entre o insumo de agora e o que fica (só os campos da planilha). */
function mudancasDoInsumo(antes: Insumo | undefined, depois: Insumo): Mudanca[] {
  const campos: [string, (i: Insumo) => string][] = [
    ['Código', (i) => i.codigo ?? ''],
    ['Descrição', (i) => i.nome],
    ['Categoria', (i) => i.categoria],
    ['Unidade', (i) => i.unidade],
    ['Preço de compra', precoDoInsumo],
    ['Fator de correção', (i) => (i.fc === undefined ? '' : numeroDaPrevia(i.fc))],
    ['Estoque mínimo', (i) => (i.estoqueMinimo === undefined ? '' : `${numeroDaPrevia(i.estoqueMinimo)} ${i.unidade}`)],
  ];
  return campos.map(([campo, ler]) => ({ campo, antes: antes ? ler(antes) : '', depois: ler(depois) })).filter((m) => m.antes !== m.depois && !(antes === undefined && (m.depois === '' || m.campo === 'Descrição')));
}

/**
 * A prévia da aba Insumos sobre o cadastro de agora: cada linha é "novo", "atualizar", "igual" (nada muda) ou "erro"
 * (com o motivo). O mesmo insumo duas vezes na planilha: a segunda linha é erro. O plano de cada linha é o que gravar.
 */
export function previaDosInsumos(brutas: unknown, estado: EstadoDosInsumos): Previa<PlanoDoInsumo> {
  const { linhas, ignoradas, erro } = linhasQueValem('insumos', brutas);
  if (erro) return { tipo: 'insumos', itens: [], ignoradas, erro };
  const vistos = new Map<string, number>();
  const pelosNomes = indicePorChave(estado.insumos, (i) => [...chavesDeComparacao(i)]);
  const pelosCodigos = indicePorChave(estado.insumos, (i) => (i.codigo ? [chaveDeComparacao(i.codigo)] : []));
  // os criados por linhas anteriores, pelo nome (para recusar nome repetido)
  const novos = new Map<string, Insumo[]>();
  // quem pode ter o mesmo nome: só os da mesma chave (as regras do cadastro olham a lista inteira, devagar demais aqui)
  const mesmoNome = (nome: string) => [...pelosNomes(chaveDeComparacao(nome)), ...(novos.get(chaveDeComparacao(nome)) ?? [])];
  const itens = linhas.map((l): LinhaDaPrevia<PlanoDoInsumo> => {
    const c = l.celulas;
    const codigo = textoDaCelula(c.codigo);
    const nome = noPadraoDeEscrita(textoDaCelula(c.descricao));
    const item: LinhaDaPrevia<PlanoDoInsumo> = { linhas: [l.linha], nome: nome || codigo, situacao: 'erro', mudancas: [], avisos: [], erros: errosDasCelulas('insumos', l, []) };
    if (!nome && !codigo) item.erros.push('Descrição em branco.');

    // as células preenchidas, conferidas
    const unidade = celulaVazia(c.unidade) ? undefined : lerUnidade(textoDaCelula(c.unidade));
    if (unidade === null) item.erros.push(UNIDADE_INVALIDA(textoDaCelula(c.unidade)));
    const lido = numeroOpcional(c.preco, () => true);
    if (lido.invalido) item.erros.push(`Preço inválido: ${textoDaCelula(c.preco)}.`);
    else if (lido.valor !== undefined && !(lido.valor > 0)) item.erros.push('O preço de compra precisa ser maior que zero.');
    const preco = lido.valor;
    const lidoFc = numeroOpcional(c.fc, (n) => n > 0);
    if (lidoFc.invalido) item.erros.push('O fator de correção precisa ser maior que zero.');
    const fc = lidoFc.valor;
    const lidoMinimo = numeroOpcional(c.estoqueMinimo, (n) => n >= 0);
    if (lidoMinimo.invalido) item.erros.push('O estoque mínimo não pode ser negativo.');
    const minimo = lidoMinimo.valor;
    const categoria = noPadraoDeEscrita(textoDaCelula(c.categoria));

    // quem é: pelo código (se só um insumo tem) e, senão, pela descrição
    const chaveDoNome = chaveDeComparacao(nome);
    const porCodigo = codigo ? pelosCodigos(chaveDeComparacao(codigo)) : [];
    const porNome = chaveDoNome ? pelosNomes(chaveDoNome) : [];
    let alvo: Insumo | undefined;
    if (porCodigo.length === 1) alvo = porCodigo[0];
    else if (porCodigo.length > 1) {
      alvo = porCodigo.find((i) => porNome.includes(i));
      if (!alvo) item.erros.push(`Código usado por mais de um insumo: ${codigo}. Escreva a descrição igual à do cadastro.`);
    } else {
      alvo = porNome[0];
      if (alvo?.codigo && codigo && chaveDeComparacao(alvo.codigo) !== chaveDeComparacao(codigo)) item.erros.push(`O código não confere com o do cadastro (${alvo.codigo}).`);
    }
    if (alvo) item.nome = alvo.nome;

    // o mesmo insumo duas vezes na planilha: a segunda linha é recusada
    const chaves = alvo ? [`id:${alvo.id}`] : [chaveDoNome && `nome:${chaveDoNome}`, codigo && `codigo:${chaveDeComparacao(codigo)}`].filter(Boolean);
    const repetido = chaves.map((k) => vistos.get(k)).find((n) => n !== undefined);
    for (const k of chaves) if (!vistos.has(k)) vistos.set(k, l.linha);
    if (repetido !== undefined) return { ...item, erros: [mensagemDeRepetido(repetido)] };
    if (item.erros.length) return item;

    if (!alvo) {
      // novo: tudo o que é obrigatório
      item.erros.push(...errosDasCelulas('insumos', l, ['descricao', 'categoria', 'unidade', 'preco']));
      if (item.erros.length) return item;
      const dados: DadosDoInsumo = {
        nome,
        categoria,
        unidade: unidade!,
        precoPorEmbalagem: preco!,
        quantidadeNaEmbalagem: 1,
        alertaQuando: 'atingir',
        ...(codigo && { codigo }),
        ...(fc !== undefined && { fc }),
        ...(minimo !== undefined && { estoqueMinimo: minimo }),
      };
      const erros = validarInsumo(dados, mesmoNome(nome));
      if (erros.length) return { ...item, erros };
      const insumo = novoInsumo(dados, []);
      novos.set(chaveDoNome, [...(novos.get(chaveDoNome) ?? []), insumo]);
      return { ...item, situacao: 'novo', mudancas: mudancasDoInsumo(undefined, insumo), plano: { acao: 'criar', dados } };
    }

    // já existe: só o que veio preenchido muda
    if (unidade && !mesmaGrandeza(unidade, alvo.unidade) && alvo.ultimaMovimentacaoEm !== undefined) return { ...item, erros: [MENSAGEM_UNIDADE_COM_MOVIMENTACAO] };
    let dados: DadosDoInsumo = unidade && unidade !== alvo.unidade ? dadosComUnidade(alvo, unidade) : { ...alvo };
    // o preço de agora na unidade que fica (dentro da mesma medida, `dadosComUnidade` já o converteu)
    const precoAgora = alvo.semPreco ? null : precoPorUnidade(dados);
    const mudouOPreco = preco !== undefined && (precoAgora === null || Math.abs(precoAgora - preco) > 1e-9);
    if (mudouOPreco) dados = { ...dados, precoPorEmbalagem: preco, quantidadeNaEmbalagem: 1, precoDefinido: true };
    // o nome só muda quando o código achou o insumo e a descrição é outra (escrever o mesmo nome de outro jeito não renomeia)
    if (nome && !chavesDeComparacao(alvo).has(chaveDeComparacao(nome))) dados.nome = nome;
    if (categoria) dados.categoria = categoria;
    if (minimo !== undefined) dados.estoqueMinimo = minimo;
    const erros = validarInsumo(dados, mesmoNome(dados.nome));
    if (erros.length) return { ...item, erros };
    let insumo: Insumo;
    try {
      insumo = atualizarInsumo(alvo, dados);
    } catch (e) {
      return { ...item, erros: [e instanceof Error ? e.message : String(e)] };
    }
    // o código e o FC vêm da planilha: a importação é o único jeito de trocá-los (o código só entra se faltava)
    if (fc !== undefined) insumo = { ...insumo, fc };
    if (codigo && !alvo.codigo) insumo = { ...insumo, codigo };
    const mudancas = mudancasDoInsumo(alvo, insumo);
    if (!mudancas.length) return { ...item, situacao: 'igual' };
    if (mudouOPreco) {
      const usos = quemUsaOInsumo(alvo, estado);
      if (usos.receitas) item.avisos.push(`O preço novo muda o custo de ${plural(usos.receitas, 'receita', 'receitas')} e ${plural(usos.produtos, 'produto', 'produtos')} que usam este insumo.`);
    }
    return { ...item, situacao: 'atualizar', mudancas, plano: { acao: 'atualizar', insumo } };
  });
  return { tipo: 'insumos', itens, ignoradas };
}

/**
 * O cadastro com a prévia aplicada: os atualizados no lugar e os novos no fim (o id sai do nome, sem repetir). Devolve
 * também os insumos que mudaram (para refazer os alertas da lista de compras).
 */
export function insumosComAPrevia(insumos: readonly Insumo[], previa: Previa<PlanoDoInsumo>): { insumos: Insumo[]; alterados: Insumo[] } {
  const lista = [...insumos];
  const alterados: Insumo[] = [];
  for (const { plano } of previa.itens) {
    if (!plano) continue;
    if (plano.acao === 'atualizar') {
      const i = lista.findIndex((x) => x.id === plano.insumo.id);
      if (i >= 0) lista[i] = plano.insumo;
      alterados.push(plano.insumo);
    } else {
      const novo = novoInsumo(plano.dados, lista.map((x) => x.id));
      lista.push(novo);
      alterados.push(novo);
    }
  }
  return { insumos: lista, alterados };
}

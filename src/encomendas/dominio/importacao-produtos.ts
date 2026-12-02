/**
 * A aba Produtos da planilha padrão. Pelo nome (sem olhar acentos, maiúsculas e espaços): o produto que já existe é
 * atualizado, nunca duplicado; o novo nasce como o "Novo produto" da tela (`novoProduto`, cadastrado no ADM), vendido pelo
 * Preço de venda informado. Nos que já existem mudam a descrição, o peso ou quantidade, quantas pessoas serve, como é
 * vendido, a disponibilidade e a categoria; o preço só no produto de preço informado (o de preço calculado pela planilha
 * fica com a conta dele). As fotos não entram pela planilha.
 */
import { errosDoProduto, novoProduto, type DadosDoProdutoNovo } from '@/encomendas/dominio/cadastro-de-produto';
import {
  celulaVazia,
  chaveDeComparacao,
  errosDasCelulas,
  indicePorChave,
  numeroOpcional,
  linhasQueValem,
  mensagemDeRepetido,
  reaisDaPrevia,
  textoDaCelula,
  type LinhaDaPrevia,
  type Mudanca,
  type Previa,
} from '@/encomendas/dominio/importacao';
import { lerCategoriaDoProduto, mensagemDaCategoriaInvalida } from '@/encomendas/dominio/importacao-receitas';
import { criarId } from '@/encomendas/dominio/insumos';
import { comDisponibilidade, DISPONIBILIDADES, disponibilidadeDe, modoDePrecoDe, type Disponibilidade, type Produto, type Receita } from '@/encomendas/dominio/produtos';

export const MENSAGEM_PRECO_CALCULADO = 'Preço calculado pela planilha: coluna ignorada.';
export const MENSAGEM_RECEITA_DO_EXISTENTE = 'Receita: altere pela tela (a coluna só vale para produtos novos).';

export interface EstadoDosProdutos {
  produtos: readonly Produto[];
  receitas: readonly Pick<Receita, 'id' | 'titulo'>[];
  /** As categorias da vitrine do buffet (04/11/2026). */
  categorias: readonly string[];
}

export type PlanoDoProduto = { acao: 'criar' | 'atualizar'; produto: Produto };

/** A disponibilidade escrita como na tela ("À venda", "Esgotado visível", "Fora da vitrine"); `null` quando não é uma delas. */
export function lerDisponibilidade(texto: string): Disponibilidade | null {
  const chave = chaveDeComparacao(texto);
  return DISPONIBILIDADES.find((d) => chaveDeComparacao(d.nome) === chave || d.id === chave)?.id ?? null;
}

const nomeDaDisponibilidade = (d: Disponibilidade) => DISPONIBILIDADES.find((x) => x.id === d)?.nome ?? d;

function mudancasDoProduto(antes: Produto | undefined, depois: Produto, receitas: EstadoDosProdutos['receitas']): Mudanca[] {
  const campos: [string, (p: Produto) => string][] = [
    ['Categoria', (p) => p.categoria],
    ['Descrição', (p) => p.descricao ?? ''],
    ['Preço de venda', (p) => (modoDePrecoDe(p) === 'informado' && typeof p.precoInformado === 'number' ? reaisDaPrevia(p.precoInformado) : '')],
    ['Peso ou quantidade', (p) => p.pesoOuQuantidade ?? ''],
    ['Serve quantas pessoas', (p) => (p.servePessoas === undefined ? '' : String(p.servePessoas))],
    ['Vendido por', (p) => p.unidadeDeVenda ?? ''],
    ['Disponibilidade', (p) => nomeDaDisponibilidade(disponibilidadeDe(p))],
    ['Receita', (p) => (p.receitaId ? (receitas.find((r) => r.id === p.receitaId)?.titulo ?? p.receitaId) : '')],
  ];
  return campos.map(([campo, ler]) => ({ campo, antes: antes ? ler(antes) : '', depois: ler(depois) })).filter((m) => m.antes !== m.depois && !(antes === undefined && m.depois === ''));
}

/** A prévia da aba Produtos sobre os produtos de agora. O mesmo nome duas vezes na planilha: a segunda linha é erro. */
export function previaDosProdutos(brutas: unknown, estado: EstadoDosProdutos): Previa<PlanoDoProduto> {
  const { linhas, ignoradas, erro } = linhasQueValem('produtos', brutas);
  if (erro) return { tipo: 'produtos', itens: [], ignoradas, erro };
  const vistos = new Map<string, number>();
  const idsUsados = estado.produtos.map((p) => p.id);
  const pelosNomes = indicePorChave(estado.produtos, (p) => [chaveDeComparacao(p.nome)]);
  const receitasPeloNome = indicePorChave(estado.receitas, (r) => [chaveDeComparacao(r.titulo)]);
  const itens = linhas.map((l): LinhaDaPrevia<PlanoDoProduto> => {
    const c = l.celulas;
    const nome = textoDaCelula(c.nome);
    const item: LinhaDaPrevia<PlanoDoProduto> = { linhas: [l.linha], nome: nome || 'Produto', situacao: 'erro', mudancas: [], avisos: [], erros: errosDasCelulas('produtos', l, ['nome']) };
    const chave = chaveDeComparacao(nome);
    if (chave && vistos.has(chave)) return { ...item, erros: [mensagemDeRepetido(vistos.get(chave)!)] };
    if (chave) vistos.set(chave, l.linha);
    const atual = chave ? pelosNomes(chave)[0] : undefined;
    if (!atual) item.erros.push(...errosDasCelulas('produtos', l, ['categoria']));

    const categoriaEscrita = textoDaCelula(c.categoria);
    const categoria = categoriaEscrita ? lerCategoriaDoProduto(categoriaEscrita, estado.categorias, atual?.categoria) : undefined;
    if (categoria === null) item.erros.push(mensagemDaCategoriaInvalida(categoriaEscrita, estado.categorias));
    const lido = numeroOpcional(c.preco, (n) => n > 0);
    if (lido.invalido) item.erros.push('Informe o preço de venda, maior que zero.');
    const preco = lido.valor;
    const lidas = numeroOpcional(c.servePessoas, (n) => Number.isInteger(n) && n > 0);
    if (lidas.invalido) item.erros.push('O número de pessoas que o produto serve deve ser inteiro e maior que zero.');
    const servePessoas = lidas.valor;
    const disponibilidadeEscrita = textoDaCelula(c.disponibilidade);
    const disponibilidade = disponibilidadeEscrita ? lerDisponibilidade(disponibilidadeEscrita) : undefined;
    if (disponibilidade === null) item.erros.push(`Disponibilidade inválida: ${disponibilidadeEscrita} (use ${DISPONIBILIDADES.map((d) => d.nome).join(', ')}).`);
    const receitaEscrita = textoDaCelula(c.receita);
    const receita = receitaEscrita ? receitasPeloNome(chaveDeComparacao(receitaEscrita))[0] : undefined;
    if (receitaEscrita && !receita && !atual) item.erros.push(`Receita não encontrada: ${receitaEscrita}.`);
    const descricao = textoDaCelula(c.descricao);
    const pesoOuQuantidade = textoDaCelula(c.pesoOuQuantidade);
    const unidadeDeVenda = textoDaCelula(c.vendidoPor);
    if (item.erros.length) return item;

    if (!atual) {
      const dados: DadosDoProdutoNovo = {
        nome,
        categoria: categoria!,
        disponibilidade: disponibilidade ?? 'a-venda',
        embalagemId: '',
        modoDePreco: 'informado',
        ...(preco !== undefined && { precoInformado: preco }),
        ...(descricao && { descricao }),
        ...(pesoOuQuantidade && { pesoOuQuantidade }),
        ...(servePessoas !== undefined && { servePessoas }),
        ...(unidadeDeVenda && { unidadeDeVenda }),
        ...(receita && { receitaId: receita.id }),
      };
      const produto = novoProduto(dados, idsUsados);
      const erros = errosDoProduto(produto, estado.categorias);
      if (erros.length) return { ...item, erros };
      idsUsados.push(produto.id);
      return { ...item, situacao: 'novo', mudancas: mudancasDoProduto(undefined, produto, estado.receitas), plano: { acao: 'criar', produto } };
    }

    // já existe: só o que veio preenchido muda
    item.nome = atual.nome;
    let produto: Produto = { ...atual };
    if (categoria) produto.categoria = categoria;
    if (descricao) produto.descricao = descricao;
    if (pesoOuQuantidade) produto.pesoOuQuantidade = pesoOuQuantidade;
    if (servePessoas !== undefined) produto.servePessoas = servePessoas;
    if (unidadeDeVenda) produto.unidadeDeVenda = unidadeDeVenda;
    if (disponibilidade && disponibilidade !== disponibilidadeDe(atual)) produto = comDisponibilidade(produto, disponibilidade);
    if (preco !== undefined) {
      if (modoDePrecoDe(atual) === 'informado') produto.precoInformado = preco;
      else item.avisos.push(MENSAGEM_PRECO_CALCULADO);
    }
    if (receitaEscrita && chaveDeComparacao(receitaEscrita) !== chaveDeComparacao(estado.receitas.find((r) => r.id === atual.receitaId)?.titulo ?? '')) item.avisos.push(MENSAGEM_RECEITA_DO_EXISTENTE);
    // o produto que já existe mantém a categoria guardada, mesmo fora da lista do buffet (dado antigo, 04/11/2026)
    const erros = errosDoProduto(produto, estado.categorias, atual.categoria);
    if (erros.length) return { ...item, erros };
    const mudancas = mudancasDoProduto(atual, produto, estado.receitas);
    if (!mudancas.length) return { ...item, situacao: 'igual' };
    return { ...item, situacao: 'atualizar', mudancas, plano: { acao: 'atualizar', produto } };
  });
  return { tipo: 'produtos', itens, ignoradas };
}

/** Os produtos com a prévia aplicada: os atualizados no lugar e os novos no fim (o id não repete o de outro). */
export function produtosComAPrevia(produtos: readonly Produto[], previa: Previa<PlanoDoProduto>): { produtos: Produto[]; alterados: Produto[] } {
  const lista = [...produtos];
  const alterados: Produto[] = [];
  for (const { plano } of previa.itens) {
    if (!plano) continue;
    const i = lista.findIndex((p) => p.id === plano.produto.id);
    const produto = plano.acao === 'criar' && i >= 0 ? { ...plano.produto, id: criarId(plano.produto.nome, lista.map((p) => p.id), 'produto') } : plano.produto;
    if (plano.acao === 'atualizar' && i >= 0) lista[i] = produto;
    else lista.push(produto);
    alterados.push(produto);
  }
  return { produtos: lista, alterados };
}

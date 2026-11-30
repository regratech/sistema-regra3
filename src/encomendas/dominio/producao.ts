import { normalizarNome, pesoDoPreparo, porUnidade, type TabelaDePrecos } from './custos';
import { rotuloDaQuantidade, type ItemDoPedido, type Pedido } from './pedidos';
import type { Produto, Receita } from './produtos';
import { gramasPorUnidadeDeProducao, unidadesEquivalentes } from './unidade-de-producao';

type ProdutoDaConta = Pick<Produto, 'id'> & Partial<Pick<Produto, 'receitaId' | 'pesoReceita' | 'pesoUnitario' | 'vendaPorPeso'>>;

/** As unidades de produção que o item vale (o item por peso, em unidades de 500 g; `unidadesEquivalentes`). */
function unidadesDe(i: ItemDoPedido, produtos: readonly ProdutoDaConta[], receitas: readonly Receita[]): number {
  const produto = produtos.find((p) => p.id === i.produtoId);
  return unidadesEquivalentes(i, produto, produto?.receitaId ? receitas.find((r) => r.id === produto.receitaId) : undefined);
}

/** Um produto na lista de produção. */
export interface ProdutoDaProducao {
  produtoId: string;
  nome: string;
  unidades: number;
  pessoas: number;
  /** Em quantos pedidos aparece. */
  pedidos: number;
}

/** O pedido entra na produção: pagamento confirmado, fora da lixeira, não cancelado e ainda não entregue (a mesma regra da soma e das tarefas). */
export const entraNaProducao = (p: Pick<Pedido, 'excluidoEm' | 'cancelamento' | 'situacaoDaEntrega' | 'situacaoDoPagamento'>): boolean =>
  !p.excluidoEm && !p.cancelamento && p.situacaoDaEntrega !== 'Entregue' && p.situacaoDoPagamento === 'Confirmado';

/**
 * Soma, por produto, o que ainda está para produzir: os pedidos com pagamento confirmado, fora da lixeira e ainda não
 * entregues, sem data (decisões de 07/10/2026: o preparo só começa com o pagamento confirmado). Em ordem de nome.
 * `produtos` e `receitas` dão a unidade de produção (o item por peso soma unidades de 500 g).
 */
export function produtosDaProducao(pedidos: readonly Pedido[], produtos: readonly ProdutoDaConta[] = [], receitas: readonly Receita[] = []): ProdutoDaProducao[] {
  const porProduto = new Map<string, ProdutoDaProducao>();
  for (const p of pedidos) {
    if (!entraNaProducao(p)) continue;
    const contados = new Set<string>();
    for (const i of p.itens) {
      const linha = porProduto.get(i.produtoId) ?? { produtoId: i.produtoId, nome: i.nome, unidades: 0, pessoas: 0, pedidos: 0 };
      if (i.modo === 'pessoas') linha.pessoas += i.quantidade;
      else linha.unidades += unidadesDe(i, produtos, receitas);
      if (!contados.has(i.produtoId)) linha.pedidos += 1;
      contados.add(i.produtoId);
      porProduto.set(i.produtoId, linha);
    }
  }
  return [...porProduto.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

/**
 * Quantas unidades (receitas do produto) produzir: só as pedidas por unidade.
 * REGRA PENDENTE: como converter pedidos antigos por pessoa em produção; até lá ficam fora da lista de compras.
 */
export function unidadesParaProducao(l: Pick<ProdutoDaProducao, 'unidades'>): number {
  return l.unidades;
}

export interface IngredienteParaComprar {
  nome: string;
  /** Quantidade bruta (g, ml ou unidades, conforme a unidade). */
  quantidade: number;
  unidade: string;
  /** Custo estimado pela tabela de preços atual. */
  custo: number;
}

export interface ListaDeCompras {
  linhas: IngredienteParaComprar[];
  total: number;
  /** Nomes dos produtos pedidos que não têm receita (não entram na lista). */
  semReceita: string[];
}

/**
 * Os ingredientes a comprar para produzir `unidadesPorProduto` (id do produto → unidades): cada receita escalada por
 * unidades × peso da receita do produto ÷ peso do preparo principal, descendo pelos preparos ligados (a quantidade bruta
 * da linha ligada vira uma parte daquele preparo). Soma pelo nome (sem acento/maiúscula) e unidade; em ordem de nome.
 */
export function ingredientesParaComprar(
  unidadesPorProduto: Record<string, number>,
  produtos: readonly Produto[],
  receitas: readonly Receita[],
  precos: TabelaDePrecos,
): ListaDeCompras {
  const soma = new Map<string, IngredienteParaComprar>();
  const semReceita: string[] = [];

  const descer = (r: Receita, i: number, fator: number, caminho: Set<number>) => {
    const b = r.blocos[i];
    b.ingredientes.forEach((l, j) => {
      const qtdBruta = l[4] ?? 0;
      const alvo = b.ligacoes?.[j] ?? null;
      // mesma regra de ligação do cálculo da receita: outro preparo existente, sem formar ciclo
      if (alvo !== null && alvo !== i && r.blocos[alvo] && !caminho.has(alvo)) {
        const peso = pesoDoPreparo(r.blocos[alvo]);
        if (peso > 0) descer(r, alvo, (fator * qtdBruta) / peso, new Set(caminho).add(alvo));
        return;
      }
      const quantidade = qtdBruta * fator;
      const preco = precos[normalizarNome(l[0])] ?? l[5];
      // como na planilha: custo digitado fica (escalado); por unidade é quantidade × preço; o resto é g × preço/kg ÷ 1000
      const custo = b.custoDigitado?.[j] ? l[6] * fator : porUnidade(l[2]) ? quantidade * preco : (quantidade * preco) / 1000;
      const chave = `${normalizarNome(l[0])}|${normalizarNome(l[2])}`;
      const atual = soma.get(chave);
      if (atual) {
        atual.quantidade += quantidade;
        atual.custo += custo;
      } else soma.set(chave, { nome: l[0], quantidade, unidade: l[2], custo });
    });
  };

  for (const [produtoId, unidades] of Object.entries(unidadesPorProduto)) {
    if (!(unidades > 0)) continue;
    const produto = produtos.find((p) => p.id === produtoId);
    if (!produto) continue;
    const receita = receitas.find((r) => r.id === produto.receitaId);
    const peso = receita?.blocos.length ? pesoDoPreparo(receita.blocos[0]) : 0;
    // as gramas de 1 unidade de produção (o produto vendido por peso: 500 g; `gramasPorUnidadeDeProducao`)
    const gramas = receita ? gramasPorUnidadeDeProducao(produto, receita) : 0;
    if (!receita || !(peso > 0) || !(gramas > 0)) {
      semReceita.push(produto.nome);
      continue;
    }
    descer(receita, 0, (unidades * gramas) / peso, new Set([0]));
  }

  const linhas = [...soma.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return { linhas, total: linhas.reduce((s, l) => s + l.custo, 0), semReceita };
}

/** Um produto da produção com os ingredientes necessários para as unidades pedidas dele. */
export interface ProdutoComIngredientes extends ProdutoDaProducao {
  ingredientes: ListaDeCompras;
}

/** Para cada produto da produção, os ingredientes só dele (`ingredientesParaComprar` com as unidades daquele produto). */
export function ingredientesPorProduto(
  producao: readonly ProdutoDaProducao[],
  produtos: readonly Produto[],
  receitas: readonly Receita[],
  precos: TabelaDePrecos,
): ProdutoComIngredientes[] {
  return producao.map((l) => ({ ...l, ingredientes: ingredientesParaComprar({ [l.produtoId]: unidadesParaProducao(l) }, produtos, receitas, precos) }));
}

/**
 * Os ingredientes de UM pedido (a Ordem de Produção é organizada só por pedido desde 14/10/2026): a mesma conta de
 * `ingredientesParaComprar`, com as unidades pedidas de cada produto daquele pedido.
 * REGRA PENDENTE: pedidos antigos por pessoa ficam fora (como sempre).
 */
export function ingredientesDoPedido(pedido: Pick<Pedido, 'itens'>, produtos: readonly Produto[], receitas: readonly Receita[], precos: TabelaDePrecos): ListaDeCompras {
  const unidades: Record<string, number> = {};
  for (const i of pedido.itens) if (i.modo === 'unidades') unidades[i.produtoId] = (unidades[i.produtoId] ?? 0) + unidadesDe(i, produtos, receitas);
  return ingredientesParaComprar(unidades, produtos, receitas, precos);
}

/** Um produto de UM pedido, com os ingredientes só dele (bloco "Produto: …" da Ordem de Produção). */
export interface ProdutoDoPedido {
  produtoId: string;
  nome: string;
  unidades: number;
  /** Pedido antigo por pessoa (REGRA PENDENTE: fica fora da lista de compras). */
  pessoas: number;
  ingredientes: ListaDeCompras;
}

/**
 * Os produtos de um pedido, cada um com os ingredientes e materiais só dele (15/10/2026: um bloco por produto, sem
 * misturar). A mesma conta de `ingredientesParaComprar`, produto a produto; o mesmo produto em duas linhas do pedido
 * soma num bloco só. Na ordem em que aparecem no pedido. A soma dos blocos é exatamente `ingredientesDoPedido`.
 */
export function produtosDoPedido(pedido: Pick<Pedido, 'itens'>, produtos: readonly Produto[], receitas: readonly Receita[], precos: TabelaDePrecos): ProdutoDoPedido[] {
  const ids = [...new Set(pedido.itens.map((i) => i.produtoId))];
  return ids.map((produtoId) => {
    const doProduto = pedido.itens.filter((i) => i.produtoId === produtoId);
    const unidades = doProduto.filter((i) => i.modo === 'unidades').reduce((s, i) => s + unidadesDe(i, produtos, receitas), 0);
    const pessoas = doProduto.filter((i) => i.modo === 'pessoas').reduce((s, i) => s + i.quantidade, 0);
    const nome = produtos.find((p) => p.id === produtoId)?.nome ?? doProduto[0].nome;
    return { produtoId, nome, unidades, pessoas, ingredientes: ingredientesParaComprar(unidades > 0 ? { [produtoId]: unidades } : {}, produtos, receitas, precos) };
  });
}

/** Um pedido dentro de um item da Ordem de Produção "Por Item": quanto ele pede do produto. */
export interface PedidoDoItem {
  pedidoId: string;
  numero: number;
  unidades: number;
  /** Pedido antigo por pessoa (REGRA PENDENTE: fica fora da lista de compras). */
  pessoas: number;
}

/** Um produto da Ordem de Produção "Por Item": as unidades somadas dos pedidos, quais pedidos e os ingredientes do total. */
export interface ItemDaProducao {
  produtoId: string;
  nome: string;
  unidades: number;
  pessoas: number;
  /** Só nos produtos por peso: cada linha pedida ("2 × 1 kg"), na ordem dos pedidos (a mesma forma da cozinha). */
  pesosDoPedido?: string[];
  /** Na ordem em que os pedidos chegam (a da lista recebida). */
  pedidos: PedidoDoItem[];
  /** A mesma conta de `ingredientesParaComprar`, para o total de unidades (é a soma do que cada pedido pede dele). */
  ingredientes: ListaDeCompras;
}

/**
 * A Ordem de Produção "Por Item" (pedido da dona de 16/10/2026): os pedidos que entram na produção (`entraNaProducao`,
 * a mesma regra do "Por Pedido") agrupados por PRODUTO, somando as unidades de todos os pedidos, com os pedidos de cada
 * um e os ingredientes para o total. A conta é linear nas unidades, então os ingredientes do total são exatamente a
 * soma dos de cada pedido: nada é contado duas vezes. Em ordem de nome.
 */
export function itensDaProducao(pedidos: readonly Pedido[], produtos: readonly Produto[], receitas: readonly Receita[], precos: TabelaDePrecos): ItemDaProducao[] {
  const porProduto = new Map<string, Omit<ItemDaProducao, 'ingredientes'>>();
  for (const p of pedidos) {
    if (!entraNaProducao(p)) continue;
    for (const i of p.itens) {
      const item = porProduto.get(i.produtoId) ?? { produtoId: i.produtoId, nome: produtos.find((x) => x.id === i.produtoId)?.nome ?? i.nome, unidades: 0, pessoas: 0, pedidos: [] };
      let doPedido = item.pedidos.find((x) => x.pedidoId === p.id);
      if (!doPedido) item.pedidos.push((doPedido = { pedidoId: p.id, numero: p.numero, unidades: 0, pessoas: 0 }));
      if (i.modo === 'pessoas') {
        item.pessoas += i.quantidade;
        doPedido.pessoas += i.quantidade;
      } else {
        if (i.pesoEscolhido !== undefined) item.pesosDoPedido = [...(item.pesosDoPedido ?? []), rotuloDaQuantidade(i)];
        const unidades = unidadesDe(i, produtos, receitas);
        item.unidades += unidades;
        doPedido.unidades += unidades;
      }
      porProduto.set(i.produtoId, item);
    }
  }
  return [...porProduto.values()]
    .map((item) => ({ ...item, ingredientes: ingredientesParaComprar(item.unidades > 0 ? { [item.produtoId]: item.unidades } : {}, produtos, receitas, precos) }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

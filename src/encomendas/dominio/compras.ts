import { normalizarNome } from './custos';
import { ErroDeAcesso } from './erros';
import { alertaDoInsumo, chaveDoInsumo, converter, custoProporcional, faltaParaOMinimo, insumoPeloNome, mesmaGrandeza, type Insumo, type MotivoDoAlerta, type Unidade } from './insumos';

/**
 * De onde veio um item da lista de compras: um produto da produção ("produto:bolo", ver `origemDoProduto`). A produção
 * não tem mais data (07/10/2026): as origens antigas "data::produto" viram a do produto e as antigas só da data (ou
 * "sem-data") viram `ORIGEM_GERAL`, que vale para todos os produtos (ver `migrarLista` e `migrarFaltas`).
 */
export type OrigemDaCompra = string;
export const ORIGEM_GERAL = 'geral';
/**
 * Origens novas (13/10/2026), além das dos produtos: `ORIGEM_ESTOQUE` é o alerta automático do estoque (saldo zerado
 * ou no mínimo), `ORIGEM_MANUAL` é o item que a dona acrescentou à mão, e "receita:<id>" é o que falta para uma receita.
 */
export const ORIGEM_ESTOQUE = 'estoque';
export const ORIGEM_MANUAL = 'manual';
/** A diferença que a dona pôs a mais no total de um item ("Ajuste Manual", 15/10/2026; ver `definirTotal`). */
export const ORIGEM_AJUSTE = 'ajuste';
const PREFIXO_DA_RECEITA = 'receita:';
export const origemDaReceita = (receitaId: string): OrigemDaCompra => `${PREFIXO_DA_RECEITA}${receitaId}`;
export const receitaDaOrigem = (origem: OrigemDaCompra): string | null => (origem.startsWith(PREFIXO_DA_RECEITA) ? origem.slice(PREFIXO_DA_RECEITA.length) : null);

/**
 * "pedido:<id>" (14/10/2026): o que falta para UM pedido da Ordem de Produção, que agora é organizada só por pedido.
 * As origens antigas por produto continuam valendo (aparecem como Produção, com o nome do produto).
 */
const PREFIXO_DO_PEDIDO = 'pedido:';
export const origemDoPedido = (pedidoId: string): OrigemDaCompra => `${PREFIXO_DO_PEDIDO}${pedidoId}`;
export const pedidoDaOrigem = (origem: OrigemDaCompra): string | null => (origem.startsWith(PREFIXO_DO_PEDIDO) ? origem.slice(PREFIXO_DO_PEDIDO.length) : null);

/** "evento:<id>" (16/10/2026): o que comprar para um evento planejado (Planejar Evento). Não marca falta na Produção. */
const PREFIXO_DO_EVENTO = 'evento:';
export const origemDoEvento = (planoId: string): OrigemDaCompra => `${PREFIXO_DO_EVENTO}${planoId}`;
export const eventoDaOrigem = (origem: OrigemDaCompra): string | null => (origem.startsWith(PREFIXO_DO_EVENTO) ? origem.slice(PREFIXO_DO_EVENTO.length) : null);

/**
 * "pax:<N>" (16/10/2026): o que comprar para N pessoas, gerado pelo PAX da lista de Produtos (o planejamento do evento
 * pelo PAX). Uma lista de PAX por vez: gerar com outro N troca o que estava pendente da anterior (o comprado fica).
 */
const PREFIXO_DO_PAX = 'pax:';
export const origemDoPax = (pessoas: number): OrigemDaCompra => `${PREFIXO_DO_PAX}${pessoas}`;
export const paxDaOrigem = (origem: OrigemDaCompra): number | null => (origem.startsWith(PREFIXO_DO_PAX) ? Number(origem.slice(PREFIXO_DO_PAX.length)) || null : null);

export type TipoDaOrigem = 'pedido' | 'produto' | 'receita' | 'evento' | 'pax' | 'estoque' | 'manual' | 'ajuste' | 'geral';
export function tipoDaOrigem(origem: OrigemDaCompra): TipoDaOrigem {
  if (origem === ORIGEM_ESTOQUE) return 'estoque';
  if (origem === ORIGEM_MANUAL) return 'manual';
  if (origem === ORIGEM_AJUSTE) return 'ajuste';
  if (origem.startsWith(PREFIXO_DA_RECEITA)) return 'receita';
  if (origem.startsWith(PREFIXO_DO_EVENTO)) return 'evento';
  if (origem.startsWith(PREFIXO_DO_PAX)) return 'pax';
  if (origem.startsWith(PREFIXO_DO_PEDIDO)) return 'pedido';
  return origem.startsWith('produto:') ? 'produto' : 'geral';
}
/** Origem da Produção (um pedido, um produto ou a geral antiga): só estas marcam "Falta" nas linhas da Produção. */
export const origemDaProducao = (origem: OrigemDaCompra) => ['pedido', 'produto', 'geral'].includes(tipoDaOrigem(origem));

const PREFIXO = 'produto:';
const SEPARADOR_ANTIGO = '::';
/** Folga das contas com quantidades quebradas (116,666… g). */
const FOLGA = 1e-3;

/** A origem de um produto na produção. */
export const origemDoProduto = (produtoId: string): OrigemDaCompra => `${PREFIXO}${produtoId}`;

/** O produto de uma origem; `ORIGEM_GERAL` (marca antiga, de todos os produtos) não tem produto. */
export const produtoDaOrigem = (origem: OrigemDaCompra): string | null => (origem.startsWith(PREFIXO) ? origem.slice(PREFIXO.length) : null);

/** Uma origem guardada, antiga ou nova, no formato de hoje: "data::produto" vira a do produto; só a data vira a geral. */
export function migrarOrigem(origem: OrigemDaCompra): OrigemDaCompra {
  if (tipoDaOrigem(origem) !== 'geral') return origem;
  const i = origem.indexOf(SEPARADOR_ANTIGO);
  return i < 0 ? ORIGEM_GERAL : origemDoProduto(origem.slice(i + SEPARADOR_ANTIGO.length));
}

/** O que um produto pediu de um ingrediente, numa unidade, e quanto disso já foi comprado. */
export interface ParteDaCompra {
  origem: OrigemDaCompra;
  unidade: string;
  quantidade: number;
  /** Quanto já foi comprado ("Marcar como comprado"); o que passar disso continua pendente. */
  comprada?: number;
  /** Só na origem do estoque: por que o alerta entrou (saldo zerado, ou no mínimo). */
  motivo?: MotivoDoAlerta;
  /** A dona editou a quantidade: a verificação automática do estoque não a troca mais. */
  editada?: boolean;
  /** Quanto do comprado já teve a entrada registrada no estoque (nunca entra duas vezes). */
  entrada?: number;
}

/** Um ingrediente na lista de compras: único pelo nome normalizado, com a parte de cada produto de origem. */
export interface ItemDaLista {
  chave: string;
  nome: string;
  partes: ParteDaCompra[];
  /** Quantas entradas no estoque já foram registradas a partir deste item (faz a chave de cada operação). */
  entradas?: number;
  /** Como cada parte estava antes do último "Marcar como Comprado" (o "Desfazer" devolve exatamente isso). */
  antesDaCompra?: { origem: OrigemDaCompra; unidade: string; comprada?: number }[];
}

/** Para cada origem, as linhas de ingrediente marcadas como "Falta" (`chaveDoIngrediente`). */
export type FaltasDaProducao = Record<OrigemDaCompra, string[]>;

export type EstadoDoIngrediente = 'Disponível' | 'Falta' | 'Na lista de compras' | 'Comprado';

/** A linha de ingrediente da produção: nome e unidade normalizados (a mesma soma de `ingredientesParaComprar`). */
export const chaveDoIngrediente = (nome: string, unidade: string) => `${normalizarNome(nome)}|${normalizarNome(unidade)}`;
const chaveDoItem = (chaveDaLinha: string) => chaveDaLinha.split('|')[0];
const mesmaParte = (p: ParteDaCompra, origem: OrigemDaCompra, unidade: string) => p.origem === origem && normalizarNome(p.unidade) === normalizarNome(unidade);

/** O que ainda falta comprar de uma parte. */
export const pendenteDaParte = (p: ParteDaCompra) => Math.max(0, p.quantidade - (p.comprada ?? 0));
/**
 * Alerta do estoque sem quantidade (o saldo zerou e não há mínimo, ou está exatamente no mínimo): o item fica na lista
 * com a quantidade a definir pela dona.
 */
const semQuantidade = (p: ParteDaCompra) => p.origem === ORIGEM_ESTOQUE && !(p.quantidade > FOLGA);
export const parteADefinir = (p: ParteDaCompra) => semQuantidade(p) && p.comprada === undefined;
const temPendente = (p: ParteDaCompra) => pendenteDaParte(p) > FOLGA || parteADefinir(p);
const temComprada = (p: ParteDaCompra) => (p.comprada ?? 0) > 0 || (semQuantidade(p) && p.comprada !== undefined);
/** O comprado desta parte já entrou todo no estoque. */
const entradaFeita = (p: ParteDaCompra) => temComprada(p) && p.entrada !== undefined && p.entrada >= (p.comprada ?? 0) - FOLGA;

/** Ainda há o que comprar do item (fica na lista pendente). */
export const itemPendente = (i: ItemDaLista) => i.partes.some(temPendente);
/** Algo do item já foi comprado (fica em "Comprados"). */
export const itemComprado = (i: ItemDaLista) => i.partes.some(temComprada);

/** A necessidade de hoje passa do que a parte já pede (nova necessidade: só a diferença entra como pendente). */
export const pedeMais = (parte: ParteDaCompra, necessidade: number) => necessidade > parte.quantidade + FOLGA;

/** A parte de uma origem para a linha de ingrediente (`chaveDoIngrediente`), se houver. */
export function parteDaLinha(chaveDaLinha: string, origem: OrigemDaCompra, lista: readonly ItemDaLista[]): ParteDaCompra | undefined {
  const [nome, unidade] = chaveDaLinha.split('|');
  return lista.find((i) => i.chave === nome)?.partes.find((p) => p.origem === origem && normalizarNome(p.unidade) === unidade);
}

/**
 * Põe o ingrediente na lista com a sua origem. Já na lista: outra origem soma (nova parte); a mesma origem, na mesma
 * unidade, nunca duplica: só cresce se a quantidade pedida for maior (a diferença fica pendente, mesmo com a parte
 * anterior já comprada).
 */
export function adicionarNaLista(
  lista: readonly ItemDaLista[],
  ingrediente: { nome: string; unidade: string; quantidade: number },
  origem: OrigemDaCompra,
): ItemDaLista[] {
  const chave = normalizarNome(ingrediente.nome);
  const parte: ParteDaCompra = { origem, unidade: ingrediente.unidade, quantidade: ingrediente.quantidade };
  const atual = lista.find((i) => i.chave === chave);
  if (!atual) return [...lista, { chave, nome: ingrediente.nome, partes: [parte] }];
  const existente = atual.partes.find((p) => mesmaParte(p, origem, ingrediente.unidade));
  if (!existente) return lista.map((i) => (i === atual ? { ...i, partes: [...i.partes, parte] } : i));
  if (!pedeMais(existente, ingrediente.quantidade)) return [...lista];
  return lista.map((i) =>
    i === atual ? { ...i, partes: i.partes.map((p) => (p === existente ? { ...p, quantidade: ingrediente.quantidade } : p)) } : i,
  );
}

/** Tira o que está pendente das partes que casam: a parte já comprada fica, só com o comprado; o item sem parte sai. */
function tirarPendentes(lista: readonly ItemDaLista[], chave: string, casa: (p: ParteDaCompra) => boolean): ItemDaLista[] {
  return lista
    .map((i) =>
      i.chave !== chave
        ? i
        : { ...i, partes: i.partes.flatMap((p) => (!casa(p) ? [p] : temComprada(p) ? [{ ...p, quantidade: p.comprada as number }] : [])) },
    )
    .filter((i) => i.partes.length > 0);
}

/**
 * "Não uso" (pedido da dona de 03/11/2026): tira o pendente de tudo o que é automático (pedido, estoque, receita...),
 * deixando o que a dona pôs à mão (`ORIGEM_MANUAL`) e o ajuste dela (`ORIGEM_AJUSTE`); o comprado fica.
 */
export const tirarAutomaticosDoItem = (lista: readonly ItemDaLista[], chave: string): ItemDaLista[] =>
  tirarPendentes(lista, chave, (p) => p.origem !== ORIGEM_MANUAL && p.origem !== ORIGEM_AJUSTE);

/** Tira o pendente de uma origem (só o da unidade, se dada); o que já foi comprado fica. */
export function tirarOrigem(lista: readonly ItemDaLista[], chave: string, origem: OrigemDaCompra, unidade?: string): ItemDaLista[] {
  return tirarPendentes(lista, chave, (p) => p.origem === origem && (unidade === undefined || normalizarNome(p.unidade) === normalizarNome(unidade)));
}

/** Remover da lista: tira o que falta comprar do item, em todas as origens; o que já foi comprado fica. */
export const tirarItem = (lista: readonly ItemDaLista[], chave: string): ItemDaLista[] => tirarPendentes(lista, chave, () => true);

/**
 * "Marcar como comprado": tudo o que o item pede fica comprado (sai da lista pendente). O item guarda como cada parte
 * estava (`antesDaCompra`: o que já tinha sido comprado antes), para o "Desfazer" devolver tudo exatamente igual.
 */
export function marcarComoComprado(lista: readonly ItemDaLista[], chave: string): ItemDaLista[] {
  return lista.map((i) =>
    i.chave !== chave
      ? i
      : {
          ...i,
          antesDaCompra: i.partes.map((p) => ({ origem: p.origem, unidade: p.unidade, ...(p.comprada !== undefined && { comprada: p.comprada }) })),
          partes: i.partes.map((p) => ({ ...p, comprada: p.quantidade })),
        },
  );
}

/**
 * "Desfazer" a compra: o item volta para a lista pendente exatamente como estava antes de "Marcar como Comprado" (a
 * parte que já tinha sido comprada antes, toda ou em parte, continua assim). O que já entrou no estoque continua
 * comprado. Sem a memória de antes (dados de antes de 14/10/2026), a compra sai de todas as partes, como era.
 */
export function desfazerCompra(lista: readonly ItemDaLista[], chave: string): ItemDaLista[] {
  return lista.map((i) => {
    // nada a desfazer (sem compra, ou tudo já entrou no estoque): o item fica como está
    if (i.chave !== chave || !i.partes.some((p) => temComprada(p) && !entradaFeita(p))) return i;
    const { antesDaCompra, ...item } = i;
    const partes = i.partes.map((p) => {
      if (entradaFeita(p)) return p;
      const { comprada: _fora, ...semCompra } = p;
      const antes = antesDaCompra?.find((a) => mesmaParte(p, a.origem, a.unidade));
      return antes?.comprada !== undefined ? { ...semCompra, comprada: antes.comprada } : semCompra;
    });
    return { ...item, partes };
  });
}

/**
 * "Apagar dos Concluídos": o que foi comprado do item sai da lista (a parte toda comprada sai; a comprada só em parte
 * fica só com o que faltava comprar, pendente). O pendente das outras origens fica; o item sem parte sai.
 */
export function apagarComprado(lista: readonly ItemDaLista[], chave: string): ItemDaLista[] {
  return lista
    .map((i) => {
      if (i.chave !== chave) return i;
      const { antesDaCompra: _fora, ...item } = i;
      const partes = i.partes.flatMap((p): ParteDaCompra[] => {
        if (!temComprada(p)) return [p];
        const falta = pendenteDaParte(p);
        if (!(falta > FOLGA)) return [];
        const { comprada: _c, entrada: _e, ...resto } = p;
        return [{ ...resto, quantidade: falta }];
      });
      return { ...item, partes };
    })
    .filter((i) => i.partes.length > 0);
}

/** "Limpar Comprados": apaga dos concluídos tudo o que foi comprado, em todos os itens (ver `apagarComprado`). */
export function limparComprados(lista: readonly ItemDaLista[]): ItemDaLista[] {
  return lista.filter(itemComprado).reduce((l, i) => apagarComprado(l, i.chave), [...lista]);
}

/** As partes que `apagarComprado` tira do item por inteiro (para desmarcar a falta delas na Produção). */
export function partesApagadas(item: ItemDaLista): ParteDaCompra[] {
  return item.partes.filter((p) => temComprada(p) && !(pendenteDaParte(p) > FOLGA));
}

/**
 * Quantidade somada por unidade (na ordem em que as unidades apareceram): o que ainda falta comprar (padrão), o que
 * já foi comprado ou o total pedido.
 */
export function quantidadesDoItem(item: ItemDaLista, qual: 'pendente' | 'comprada' | 'total' = 'pendente'): { unidade: string; quantidade: number }[] {
  const valor = (p: ParteDaCompra) => (qual === 'pendente' ? pendenteDaParte(p) : qual === 'comprada' ? (p.comprada ?? 0) : p.quantidade);
  const soma = new Map<string, { unidade: string; quantidade: number }>();
  for (const p of item.partes) {
    const v = valor(p);
    if (!(v > FOLGA)) continue;
    const k = normalizarNome(p.unidade);
    const atual = soma.get(k);
    if (atual) atual.quantidade += v;
    else soma.set(k, { unidade: p.unidade, quantidade: v });
  }
  return [...soma.values()];
}

/** As origens das partes pendentes do item (ou, com 'comprada', das já compradas), sem repetir. */
export function origensDoItem(item: ItemDaLista, qual: 'pendente' | 'comprada' = 'pendente'): OrigemDaCompra[] {
  return [...new Set(item.partes.filter(qual === 'pendente' ? temPendente : temComprada).map((p) => p.origem))];
}

/** Desmarca a falta de uma linha numa origem. */
export function tirarFalta(faltas: FaltasDaProducao, origem: OrigemDaCompra, chaveDaLinha: string): FaltasDaProducao {
  return limpar({ ...faltas, [origem]: (faltas[origem] ?? []).filter((c) => c !== chaveDaLinha) });
}

/** Marca a falta de uma linha numa origem (sem repetir). */
export function porFalta(faltas: FaltasDaProducao, origem: OrigemDaCompra, chaveDaLinha: string): FaltasDaProducao {
  const atuais = faltas[origem] ?? [];
  return atuais.includes(chaveDaLinha) ? { ...faltas } : { ...faltas, [origem]: [...atuais, chaveDaLinha] };
}

/** Ao remover um item da lista: as linhas dele deixam de estar marcadas em todas as origens. */
export function tirarFaltasDoItem(faltas: FaltasDaProducao, chaveDoItemDaLista: string): FaltasDaProducao {
  return limpar(Object.fromEntries(Object.entries(faltas).map(([origem, chaves]) => [origem, chaves.filter((c) => chaveDoItem(c) !== chaveDoItemDaLista)])));
}

const limpar = (faltas: FaltasDaProducao): FaltasDaProducao => Object.fromEntries(Object.entries(faltas).filter(([, chaves]) => chaves.length > 0));

/**
 * A lista guardada com as origens de hoje. Partes antigas que viram a mesma origem (o mesmo produto em datas
 * diferentes, ou várias datas sem produto) somam numa parte só, com o que já foi comprado; nada se perde.
 */
export function migrarLista(lista: readonly ItemDaLista[]): ItemDaLista[] {
  return lista.map((i) => {
    const partes: ParteDaCompra[] = [];
    for (const p of i.partes) {
      const origem = migrarOrigem(p.origem);
      const igual = partes.find((q) => mesmaParte(q, origem, p.unidade));
      if (!igual) partes.push({ ...p, origem });
      else {
        igual.quantidade += p.quantidade;
        if (p.comprada !== undefined || igual.comprada !== undefined) igual.comprada = (igual.comprada ?? 0) + (p.comprada ?? 0);
      }
    }
    return { ...i, partes };
  });
}

/** As faltas guardadas com as origens de hoje: as marcas antigas juntam-se na origem nova, sem repetir. */
export function migrarFaltas(faltas: FaltasDaProducao): FaltasDaProducao {
  let novas: FaltasDaProducao = {};
  for (const [origem, chaves] of Object.entries(faltas)) for (const c of chaves) novas = porFalta(novas, migrarOrigem(origem), c);
  return novas;
}

/**
 * Disponível (padrão) · Falta (marcada, mas fora da lista) · Na lista de compras (marcada, com algo desta origem a
 * comprar) · Comprado (o que esta origem pediu já foi comprado; não volta sozinho para a lista).
 */
export function estadoDoIngrediente(chaveDaLinha: string, origem: OrigemDaCompra, faltas: FaltasDaProducao, lista: readonly ItemDaLista[]): EstadoDoIngrediente {
  const parte = parteDaLinha(chaveDaLinha, origem, lista);
  if (parte && temComprada(parte) && !temPendente(parte)) return 'Comprado';
  if (!(faltas[origem] ?? []).includes(chaveDaLinha)) return 'Disponível';
  return parte ? 'Na lista de compras' : 'Falta';
}

/**
 * O estado de uma linha de ingrediente dentro de um produto da produção, de qual origem ele vem (a do produto ou, nos
 * dados antigos, a geral, que vale para todos os produtos) e se a linha está marcada como falta nessa origem.
 * Disponível não tem origem.
 */
export function estadoNoProduto(
  chaveDaLinha: string,
  produtoId: string,
  faltas: FaltasDaProducao,
  lista: readonly ItemDaLista[],
): { estado: EstadoDoIngrediente; origem: OrigemDaCompra | null; marcada: boolean } {
  for (const origem of [origemDoProduto(produtoId), ORIGEM_GERAL]) {
    const estado = estadoDoIngrediente(chaveDaLinha, origem, faltas, lista);
    if (estado !== 'Disponível') return { estado, origem, marcada: (faltas[origem] ?? []).includes(chaveDaLinha) };
  }
  return { estado: 'Disponível', origem: null, marcada: false };
}

/**
 * Uma linha de ingrediente na Ordem de Produção "Por Item" (16/10/2026): o produto somado de vários pedidos. A REGRA
 * com a Lista de Compras, para nada entrar duas vezes:
 *  - a Falta marcada "Por Item" entra com a origem do PRODUTO (`origemDoProduto`), e só com a parte dos pedidos que
 *    ainda NÃO mandaram este ingrediente pela origem deles ("Por Pedido"): `aEnviar` = total × unidades desses pedidos ÷
 *    unidades do produto (a conta é linear nas unidades). Ex.: 2 pedidos com 1 torta cada, 300 g de farinha; o pedido 1
 *    já mandou: "Por Item" manda só 150 g;
 *  - já mandada pela origem do produto: o estado é o dela (desmarcar tira só a origem do produto);
 *  - todos os pedidos já mandaram: nada a mandar (`aEnviar` 0); a linha aparece marcada com o estado dos pedidos
 *    (Comprado se todos compraram) e é "Por Pedido" que se desfaz.
 * `quantidade`: a do ingrediente para o total de unidades do produto. Os pedidos sem unidades (antigos por pessoa) não
 * contam.
 */
export function situacaoPorItem(
  chaveDaLinha: string,
  produtoId: string,
  pedidos: readonly { pedidoId: string; unidades: number }[],
  quantidade: number,
  faltas: FaltasDaProducao,
  lista: readonly ItemDaLista[],
): { estado: EstadoDoIngrediente; origem: 'produto' | 'pedidos' | null; aEnviar: number } {
  const doProduto = estadoDoIngrediente(chaveDaLinha, origemDoProduto(produtoId), faltas, lista);
  if (doProduto !== 'Disponível') return { estado: doProduto, origem: 'produto', aEnviar: 0 };
  const comUnidades = pedidos.filter((p) => p.unidades > 0);
  const total = comUnidades.reduce((s, p) => s + p.unidades, 0);
  const estados = comUnidades.map((p) => estadoDoIngrediente(chaveDaLinha, origemDoPedido(p.pedidoId), faltas, lista));
  const semEnvio = comUnidades.filter((_, i) => estados[i] === 'Disponível').reduce((s, p) => s + p.unidades, 0);
  if (total > 0 && semEnvio === 0) {
    const estado = estados.every((e) => e === 'Comprado') ? 'Comprado' : estados.includes('Na lista de compras') ? 'Na lista de compras' : 'Falta';
    return { estado, origem: 'pedidos', aEnviar: 0 };
  }
  return { estado: 'Disponível', origem: null, aEnviar: total > 0 ? (quantidade * semEnvio) / total : 0 };
}

/** Troca uma parte do item (ou tira, com `null`); o item sem parte sai da lista. */
function trocarParte(lista: readonly ItemDaLista[], item: ItemDaLista, parte: ParteDaCompra, nova: ParteDaCompra | null): ItemDaLista[] {
  return lista
    .map((i) => (i !== item ? i : { ...i, partes: i.partes.flatMap((p) => (p !== parte ? [p] : nova ? [nova] : [])) }))
    .filter((i) => i.partes.length > 0);
}

/**
 * A dona acrescenta um item à mão. Como nas outras origens, nunca duplica: o mesmo item na mesma unidade só cresce se a
 * quantidade pedida for maior; o que já foi comprado e entrou no estoque dá lugar a um pedido novo.
 */
export function adicionarManual(lista: readonly ItemDaLista[], item: { nome: string; unidade: string; quantidade: number }): ItemDaLista[] {
  const nome = (item.nome ?? '').replace(/\s+/g, ' ').trim();
  if (!nome) throw new ErroDeAcesso('Informe o nome do item.');
  if (!item.unidade?.trim()) throw new ErroDeAcesso('Informe a unidade.');
  if (!(Number.isFinite(item.quantidade) && item.quantidade > 0)) throw new ErroDeAcesso('A quantidade precisa ser maior que zero.');
  const atual = lista.find((i) => i.chave === normalizarNome(nome));
  const concluida = atual?.partes.find((p) => mesmaParte(p, ORIGEM_MANUAL, item.unidade) && entradaFeita(p));
  const base = atual && concluida ? trocarParte(lista, atual, concluida, null) : lista;
  return adicionarNaLista(base, { ...item, nome }, ORIGEM_MANUAL);
}

/** Casas decimais da divisão proporcional, na unidade em que o total foi digitado (milésimos: o grama de um kg). */
const CASAS_DO_TOTAL = 3;
const limpo = (n: number) => Number(n.toFixed(6));

/**
 * A dona edita o TOTAL que falta comprar do item (15/10/2026), em qualquer unidade da mesma medida das partes:
 * - mais do que as origens pedem: cada origem fica como está e a diferença vira a parte "Ajuste Manual"
 *   (`ORIGEM_AJUSTE`), uma só por item (editar de novo a troca; voltar à soma das origens a tira). Havendo uma parte com a
 *   quantidade a definir (alerta do estoque), é ela que recebe a diferença;
 * - menos: o ajuste sai e as origens diminuem na proporção do que cada uma pede, arredondadas para baixo em milésimos
 *   (nunca abaixo de zero) e a maior fica com o resto, para a soma dar exatamente o total.
 * O que já foi comprado fica: o total é só do que ainda falta. Cada parte continua uma parte da lista ("Marcar como
 * Comprado", "Desfazer" e a entrada no estoque tratam o ajuste como as outras).
 */
export function definirTotal(lista: readonly ItemDaLista[], chave: string, total: number, unidade: string): ItemDaLista[] {
  if (!(Number.isFinite(total) && total > 0)) throw new ErroDeAcesso('A quantidade precisa ser maior que zero.');
  const item = lista.find((i) => i.chave === chave);
  if (!item) throw new ErroDeAcesso('Este item não está mais na lista de compras.');
  const pendentes = item.partes.filter(temPendente);
  const medida = pendentes[0]?.unidade ?? item.partes[0]?.unidade ?? unidade;
  if (!mesmaGrandeza(unidade, medida) || pendentes.some((p) => !mesmaGrandeza(p.unidade, medida))) {
    const mesmas = ['g', 'kg', 'ml', 'L', 'und'].filter((u) => mesmaGrandeza(u, medida));
    throw new ErroDeAcesso(`Use uma unidade da mesma medida do item (${(mesmas.length ? mesmas : [medida]).join(' ou ')}).`);
  }
  const noTotal = (p: ParteDaCompra) => converter(pendenteDaParte(p), p.unidade, unidade);
  const ajuste = item.partes.find((p) => p.origem === ORIGEM_AJUSTE);
  const origens = pendentes.filter((p) => p.origem !== ORIGEM_AJUSTE);
  const soma = origens.reduce((s, p) => s + noTotal(p), 0);
  const novas = new Map<ParteDaCompra, ParteDaCompra | null>();
  // o ajuste fica só com o que já foi comprado dele (ou sai)
  const semAjuste = () => {
    if (ajuste) novas.set(ajuste, temComprada(ajuste) ? { ...ajuste, quantidade: ajuste.comprada as number } : null);
  };

  if (total >= soma - FOLGA) {
    const diferenca = limpo(total - soma);
    const aDefinir = origens.find(parteADefinir);
    if (diferenca <= FOLGA) semAjuste();
    else if (aDefinir) {
      semAjuste();
      novas.set(aDefinir, { ...aDefinir, quantidade: limpo((aDefinir.comprada ?? 0) + converter(diferenca, unidade, aDefinir.unidade)), editada: true });
    } else if (ajuste) novas.set(ajuste, { ...ajuste, quantidade: limpo((ajuste.comprada ?? 0) + converter(diferenca, unidade, ajuste.unidade)) });
    else novas.set(ORIGEM_NOVA, { origem: ORIGEM_AJUSTE, unidade, quantidade: diferenca });
  } else {
    semAjuste();
    const comPedido = origens.filter((p) => noTotal(p) > FOLGA);
    const fator = 10 ** CASAS_DO_TOTAL;
    const partes = comPedido.map((p) => Math.floor(((noTotal(p) * total) / soma) * fator) / fator);
    const maior = comPedido.reduce((m, p, i) => (noTotal(p) > noTotal(comPedido[m]) ? i : m), 0);
    partes[maior] = total - partes.reduce((s, q, i) => (i === maior ? s : s + q), 0);
    comPedido.forEach((p, i) => {
      const quantidade = limpo((p.comprada ?? 0) + converter(Math.max(0, partes[i]), unidade, p.unidade));
      novas.set(p, quantidade > FOLGA || temComprada(p) ? { ...p, quantidade, editada: true } : null);
    });
  }

  const nova = novas.get(ORIGEM_NOVA);
  const partes = [...item.partes.flatMap((p) => (novas.has(p) ? (novas.get(p) ? [novas.get(p)!] : []) : [p])), ...(nova ? [nova] : [])];
  return lista.map((i) => (i === item ? { ...i, partes } : i)).filter((i) => i.partes.length > 0);
}
/** Marca, no mapa das trocas, a parte de ajuste que ainda não existe. */
const ORIGEM_NOVA: ParteDaCompra = { origem: ORIGEM_AJUSTE, unidade: '', quantidade: 0 };

/** Editar a quantidade pedida por uma origem (numa unidade). Nunca fica menor que o que já foi comprado. */
export function definirQuantidade(lista: readonly ItemDaLista[], chave: string, origem: OrigemDaCompra, unidade: string, quantidade: number): ItemDaLista[] {
  if (!(Number.isFinite(quantidade) && quantidade > 0)) throw new ErroDeAcesso('A quantidade precisa ser maior que zero.');
  const item = lista.find((i) => i.chave === chave);
  const parte = item?.partes.find((p) => mesmaParte(p, origem, unidade));
  if (!item || !parte) throw new ErroDeAcesso('Este item não está mais na lista de compras.');
  if (quantidade < (parte.comprada ?? 0) - FOLGA) throw new ErroDeAcesso('A quantidade não pode ser menor que a já comprada.');
  return trocarParte(lista, item, parte, { ...parte, quantidade, editada: true });
}

type InsumoDoAlerta = Pick<Insumo, 'nome' | 'unidade' | 'saldo' | 'estoqueMinimo' | 'alertaQuando' | 'ultimaMovimentacaoEm' | 'naoUso'>;

/**
 * A verificação automática do estoque para um insumo, idempotente: com alerta (saldo zerado, ou no mínimo conforme
 * `alertaQuando`), o item entra na lista pela origem do estoque, uma vez só, com o que falta para o mínimo (rodar de
 * novo só atualiza essa necessidade; a quantidade que a dona editou fica). Sem alerta, o pendente dessa origem sai; o
 * que já foi comprado fica. Depois que o comprado entrou no estoque, um alerta novo começa um pedido novo.
 */
export function verificarInsumoNaLista(lista: readonly ItemDaLista[], insumo: InsumoDoAlerta): ItemDaLista[] {
  const chave = chaveDoInsumo(insumo.nome);
  const motivo = alertaDoInsumo(insumo);
  const item = lista.find((i) => i.chave === chave);
  const parte = item?.partes.find((p) => p.origem === ORIGEM_ESTOQUE);
  if (!motivo) {
    if (!item || !parte || temComprada(parte)) return [...lista];
    return trocarParte(lista, item, parte, null);
  }
  const necessidade = faltaParaOMinimo(insumo);
  const nova: ParteDaCompra = { origem: ORIGEM_ESTOQUE, unidade: insumo.unidade, quantidade: necessidade, motivo };
  if (!item) return [...lista, { chave, nome: insumo.nome, partes: [nova] }];
  if (!parte) return lista.map((i) => (i === item ? { ...i, partes: [...i.partes, nova] } : i));
  if (entradaFeita(parte)) return trocarParte(lista, item, parte, nova);
  if (!temComprada(parte)) return trocarParte(lista, item, parte, parte.editada ? { ...parte, motivo } : nova);
  // comprado, esperando a entrada no estoque: só cresce se a necessidade passar do que foi comprado
  if (parte.editada || !mesmaGrandeza(parte.unidade, insumo.unidade)) return trocarParte(lista, item, parte, { ...parte, motivo });
  const comprada = converter(parte.comprada ?? 0, parte.unidade, insumo.unidade);
  const entrada = parte.entrada === undefined ? {} : { entrada: converter(parte.entrada, parte.unidade, insumo.unidade) };
  return trocarParte(lista, item, parte, { ...parte, ...entrada, unidade: insumo.unidade, comprada, quantidade: Math.max(comprada, necessidade), motivo });
}

/** A verificação de todos os insumos (ver `verificarInsumoNaLista`). */
export function verificarEstoqueNaLista(lista: readonly ItemDaLista[], insumos: readonly InsumoDoAlerta[]): ItemDaLista[] {
  return insumos.reduce<ItemDaLista[]>((l, i) => verificarInsumoNaLista(l, i), [...lista]);
}

/** O que o item tem comprado e ainda sem entrada no estoque, somado por unidade. */
export function aguardandoEntrada(item: ItemDaLista): { unidade: string; quantidade: number }[] {
  const soma = new Map<string, { unidade: string; quantidade: number }>();
  for (const p of item.partes) {
    if (!temComprada(p) || entradaFeita(p)) continue;
    const k = normalizarNome(p.unidade);
    const falta = (p.comprada ?? 0) - (p.entrada ?? 0);
    const atual = soma.get(k);
    if (atual) atual.quantidade += falta;
    else soma.set(k, { unidade: p.unidade, quantidade: falta });
  }
  return [...soma.values()];
}

/** O item tem algo comprado cuja entrada no estoque ainda não foi registrada. */
export const esperaEntrada = (item: ItemDaLista) => item.partes.some((p) => temComprada(p) && !entradaFeita(p));

/** Marca que o comprado do item entrou no estoque (cada compra entra uma vez só). */
export function marcarEntrada(lista: readonly ItemDaLista[], chave: string): ItemDaLista[] {
  return lista.map((i) =>
    i.chave !== chave
      ? i
      : { ...i, entradas: (i.entradas ?? 0) + 1, partes: i.partes.map((p) => (temComprada(p) && !entradaFeita(p) ? { ...p, entrada: p.comprada ?? 0 } : p)) },
  );
}

/** A chave da próxima entrada no estoque deste item: repetir a mesma operação nunca lança duas vezes. */
export const chaveDaEntrada = (item: Pick<ItemDaLista, 'chave' | 'entradas'>) => `compra:${item.chave}:${(item.entradas ?? 0) + 1}`;

/** Um item da lista com o insumo do cadastro, as quantidades somadas na unidade do insumo e cada origem. */
export interface CompraConsolidada {
  chave: string;
  nome: string;
  /** O insumo de mesmo nome no cadastro, se houver. */
  insumoId?: string;
  /** A unidade do insumo; as somas abaixo estão nela. */
  unidade?: Unidade;
  /** Soma do que falta comprar / do já comprado, na unidade do insumo; `null` sem insumo ou com parte de outra grandeza. */
  pendente: number | null;
  comprada: number | null;
  /** Custo estimado do pendente pelo preço do insumo; `null` quando não há a soma. */
  custoEstimado: number | null;
  /** Há alerta do estoque com a quantidade a definir. */
  aDefinir: boolean;
  esperaEntrada: boolean;
  /** Quem pediu: cada origem (produto, receita, estoque, manual), com o que pediu e na unidade em que pediu. */
  origens: (ParteDaCompra & { tipo: TipoDaOrigem; pendente: number })[];
}

/** A lista consolidada por insumo, mantendo quais receitas/produtos (e alertas, e itens manuais) originaram cada item. */
export function consolidarCompras(lista: readonly ItemDaLista[], insumos: readonly Insumo[]): CompraConsolidada[] {
  return lista.map((item) => {
    const insumo = insumoPeloNome(insumos, item.nome);
    const converte = insumo !== undefined && item.partes.every((p) => mesmaGrandeza(p.unidade, insumo.unidade));
    const soma = (valor: (p: ParteDaCompra) => number) => (converte ? item.partes.reduce((s, p) => s + converter(valor(p), p.unidade, insumo.unidade), 0) : null);
    const pendente = soma(pendenteDaParte);
    return {
      chave: item.chave,
      nome: item.nome,
      ...(insumo ? { insumoId: insumo.id, unidade: insumo.unidade } : {}),
      pendente,
      comprada: soma((p) => p.comprada ?? 0),
      custoEstimado: insumo && pendente !== null ? custoProporcional(insumo, pendente) : null,
      aDefinir: item.partes.some(parteADefinir),
      esperaEntrada: esperaEntrada(item),
      origens: item.partes.map((p) => ({ ...p, tipo: tipoDaOrigem(p.origem), pendente: pendenteDaParte(p) })),
    };
  });
}

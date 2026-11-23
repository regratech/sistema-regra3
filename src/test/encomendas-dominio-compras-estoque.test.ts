import { describe, expect, it } from 'vitest';
import {
  adicionarManual,
  adicionarNaLista,
  aguardandoEntrada,
  chaveDaEntrada,
  consolidarCompras,
  definirQuantidade,
  desfazerCompra,
  esperaEntrada,
  itemComprado,
  itemPendente,
  marcarComoComprado,
  marcarEntrada,
  migrarLista,
  migrarOrigem,
  ORIGEM_ESTOQUE,
  ORIGEM_GERAL,
  ORIGEM_MANUAL,
  origemDaProducao,
  origemDaReceita,
  origemDoProduto,
  origensDoItem,
  parteADefinir,
  quantidadesDoItem,
  receitaDaOrigem,
  tipoDaOrigem,
  tirarItem,
  verificarEstoqueNaLista,
  verificarInsumoNaLista,
  type ItemDaLista,
} from '@/encomendas/dominio/compras';
import type { Insumo } from '@/encomendas/dominio/insumos';

const farinha: Insumo = { id: 'farinha', nome: 'Farinha de trigo', categoria: 'Secos', unidade: 'kg', precoPorEmbalagem: 5, quantidadeNaEmbalagem: 1, estoqueMinimo: 2, alertaQuando: 'atingir', precoDefinido: true, saldo: 5 };
const com = (saldo: number, extra: Partial<Insumo> = {}): Insumo => ({ ...farinha, saldo, ...extra });
const parteDoEstoque = (lista: ItemDaLista[]) => lista.find((i) => i.chave === 'farinha de trigo')?.partes.find((p) => p.origem === ORIGEM_ESTOQUE);

describe('origens novas da lista de compras', () => {
  it('estoque, manual e receita têm o seu tipo; as de produto continuam como eram', () => {
    expect([ORIGEM_ESTOQUE, ORIGEM_MANUAL, origemDaReceita('bolo'), origemDoProduto('torta'), ORIGEM_GERAL].map(tipoDaOrigem)).toEqual(['estoque', 'manual', 'receita', 'produto', 'geral']);
    expect(receitaDaOrigem(origemDaReceita('bolo'))).toBe('bolo');
    expect(receitaDaOrigem(origemDoProduto('bolo'))).toBeNull();
    expect([origemDoProduto('torta'), ORIGEM_GERAL, ORIGEM_ESTOQUE, ORIGEM_MANUAL, origemDaReceita('bolo')].map(origemDaProducao)).toEqual([true, true, false, false, false]);
  });
  it('a leitura dos dados antigos não confunde as origens novas com as datas antigas', () => {
    expect([ORIGEM_ESTOQUE, ORIGEM_MANUAL, origemDaReceita('bolo')].map(migrarOrigem)).toEqual([ORIGEM_ESTOQUE, ORIGEM_MANUAL, 'receita:bolo']);
    expect(migrarOrigem('2026-12-24')).toBe(ORIGEM_GERAL);
    expect(migrarOrigem('2026-12-24::torta')).toBe(origemDoProduto('torta'));
    const lista: ItemDaLista[] = [{ chave: 'farinha de trigo', nome: 'Farinha de trigo', partes: [{ origem: ORIGEM_ESTOQUE, unidade: 'kg', quantidade: 2, motivo: 'minimo' }, { origem: ORIGEM_MANUAL, unidade: 'kg', quantidade: 1 }] }];
    expect(migrarLista(lista)).toEqual(lista);
  });
});

describe('alerta automático do estoque', () => {
  it('modo "atingir": entra na lista quando o saldo chega ao mínimo, com o que falta para o mínimo', () => {
    expect(verificarInsumoNaLista([], com(2.5))).toEqual([]);
    const noMinimo = verificarInsumoNaLista([], com(2));
    expect(noMinimo).toEqual([{ chave: 'farinha de trigo', nome: 'Farinha de trigo', partes: [{ origem: ORIGEM_ESTOQUE, unidade: 'kg', quantidade: 0, motivo: 'minimo' }] }]);
    expect(itemPendente(noMinimo[0])).toBe(true); // está na lista, com a quantidade a definir
    expect(parteADefinir(noMinimo[0].partes[0])).toBe(true);
    expect(parteDoEstoque(verificarInsumoNaLista([], com(0.5)))).toMatchObject({ quantidade: 1.5, motivo: 'minimo' });
  });
  it('o modo antigo "abaixo" vale como "atingir": o aviso é sempre "quando restar a quantidade ou menos"', () => {
    expect(parteDoEstoque(verificarInsumoNaLista([], com(2, { alertaQuando: 'abaixo' })))).toMatchObject({ motivo: 'minimo' });
    expect(verificarInsumoNaLista([], com(2.1, { alertaQuando: 'abaixo' }))).toEqual([]);
  });
  it('saldo zerado entra como "zerado"; insumo sem mínimo e nunca movimentado não entra', () => {
    expect(parteDoEstoque(verificarInsumoNaLista([], com(0)))).toMatchObject({ quantidade: 2, motivo: 'zerado' });
    expect(verificarInsumoNaLista([], com(0, { estoqueMinimo: undefined }))).toEqual([]);
    const semMinimo = verificarInsumoNaLista([], com(0, { estoqueMinimo: undefined, ultimaMovimentacaoEm: '2026-10-13T10:00:00.000Z' }));
    expect(parteDoEstoque(semMinimo)).toMatchObject({ quantidade: 0, motivo: 'zerado' });
    expect(itemPendente(semMinimo[0])).toBe(true);
  });
  it('é idempotente: verificar de novo nunca duplica, só atualiza a necessidade', () => {
    const uma = verificarInsumoNaLista([], com(1));
    const duas = verificarInsumoNaLista(uma, com(1));
    expect(duas).toEqual(uma);
    const maisBaixo = verificarInsumoNaLista(duas, com(0.5));
    expect(maisBaixo).toHaveLength(1);
    expect(maisBaixo[0].partes).toEqual([{ origem: ORIGEM_ESTOQUE, unidade: 'kg', quantidade: 1.5, motivo: 'minimo' }]);
    // a necessidade também diminui se o saldo sobe sem sair do alerta
    expect(parteDoEstoque(verificarInsumoNaLista(maisBaixo, com(1.8)))!.quantidade).toBeCloseTo(0.2, 9);
  });
  it('quando o saldo volta ao normal, o alerta sai da lista; as outras origens ficam', () => {
    const lista = adicionarNaLista(verificarInsumoNaLista([], com(1)), { nome: 'Farinha de trigo', unidade: 'g', quantidade: 300 }, origemDoProduto('torta'));
    const normal = verificarInsumoNaLista(lista, com(4));
    expect(normal).toEqual([{ chave: 'farinha de trigo', nome: 'Farinha de trigo', partes: [{ origem: origemDoProduto('torta'), unidade: 'g', quantidade: 300 }] }]);
    expect(verificarInsumoNaLista(verificarInsumoNaLista([], com(1)), com(4))).toEqual([]);
  });
  it('convive com o que a Produção pediu: o item é um só, com cada origem na sua parte', () => {
    const daProducao = adicionarNaLista([], { nome: 'Farinha de Trigo', unidade: 'g', quantidade: 300 }, origemDoProduto('torta'));
    const lista = verificarInsumoNaLista(daProducao, com(1));
    expect(lista).toHaveLength(1);
    expect(origensDoItem(lista[0])).toEqual([origemDoProduto('torta'), ORIGEM_ESTOQUE]);
    expect(quantidadesDoItem(lista[0])).toEqual([{ unidade: 'g', quantidade: 300 }, { unidade: 'kg', quantidade: 1 }]);
  });
  it('a quantidade que a dona editou fica; a verificação não a troca', () => {
    const editada = definirQuantidade(verificarInsumoNaLista([], com(1)), 'farinha de trigo', ORIGEM_ESTOQUE, 'kg', 10);
    expect(parteDoEstoque(verificarInsumoNaLista(editada, com(0.2)))).toMatchObject({ quantidade: 10, editada: true });
    expect(verificarInsumoNaLista(editada, com(4))).toEqual([]); // sem alerta, sai mesmo assim
  });
  it('comprado e ainda sem entrada: não volta a ficar pendente, a não ser que a necessidade cresça', () => {
    const comprada = marcarComoComprado(verificarInsumoNaLista([], com(1)), 'farinha de trigo');
    const igual = verificarInsumoNaLista(comprada, com(1));
    expect(itemPendente(igual[0])).toBe(false);
    expect(itemComprado(igual[0])).toBe(true);
    const cresceu = verificarInsumoNaLista(comprada, com(0.5));
    expect(parteDoEstoque(cresceu)).toMatchObject({ quantidade: 1.5, comprada: 1 });
    expect(quantidadesDoItem(cresceu[0])).toEqual([{ unidade: 'kg', quantidade: 0.5 }]);
  });
  it('depois que a compra entrou no estoque, um alerta novo começa um pedido novo', () => {
    const entrou = marcarEntrada(marcarComoComprado(verificarInsumoNaLista([], com(1)), 'farinha de trigo'), 'farinha de trigo');
    expect(verificarInsumoNaLista(entrou, com(5))).toEqual(entrou); // saldo normal: a compra feita continua lá
    const denovo = verificarInsumoNaLista(entrou, com(1.5));
    expect(denovo[0].partes).toEqual([{ origem: ORIGEM_ESTOQUE, unidade: 'kg', quantidade: 0.5, motivo: 'minimo' }]);
    expect(itemPendente(denovo[0])).toBe(true);
  });
  it('verifica todos os insumos de uma vez', () => {
    const acucar = com(0, { id: 'acucar', nome: 'Açúcar' });
    const lista = verificarEstoqueNaLista([], [com(5), acucar, com(9, { id: 'sal', nome: 'Sal' })]);
    expect(lista.map((i) => i.nome)).toEqual(['Açúcar']);
    expect(verificarEstoqueNaLista(lista, [com(5), acucar])).toEqual(lista);
  });
  it('alerta com a quantidade a definir: marcar como comprado e desfazer funcionam', () => {
    const noMinimo = verificarInsumoNaLista([], com(2));
    const comprado = marcarComoComprado(noMinimo, 'farinha de trigo');
    expect([itemPendente(comprado[0]), itemComprado(comprado[0])]).toEqual([false, true]);
    expect(itemPendente(desfazerCompra(comprado, 'farinha de trigo')[0])).toBe(true);
    expect(tirarItem(noMinimo, 'farinha de trigo')).toEqual([]);
  });
});

describe('itens manuais', () => {
  it('entram com a origem manual e nunca duplicam', () => {
    const uma = adicionarManual([], { nome: '  Papel   toalha ', unidade: 'und', quantidade: 2 });
    expect(uma).toEqual([{ chave: 'papel toalha', nome: 'Papel toalha', partes: [{ origem: ORIGEM_MANUAL, unidade: 'und', quantidade: 2 }] }]);
    expect(adicionarManual(uma, { nome: 'PAPEL TOALHA', unidade: 'und', quantidade: 2 })).toEqual(uma);
    const maior = adicionarManual(uma, { nome: 'Papel toalha', unidade: 'und', quantidade: 5 });
    expect(maior).toHaveLength(1);
    expect(maior[0].partes).toEqual([{ origem: ORIGEM_MANUAL, unidade: 'und', quantidade: 5 }]);
  });
  it('recusa item sem nome, sem unidade ou com quantidade que não é positiva', () => {
    expect(() => adicionarManual([], { nome: ' ', unidade: 'kg', quantidade: 1 })).toThrow('Informe o nome do item.');
    expect(() => adicionarManual([], { nome: 'Sal', unidade: '', quantidade: 1 })).toThrow('Informe a unidade.');
    expect(() => adicionarManual([], { nome: 'Sal', unidade: 'kg', quantidade: 0 })).toThrow('maior que zero');
  });
  it('junta-se ao item que a Produção ou o estoque já pediram, cada um com a sua origem', () => {
    const lista = adicionarManual(verificarInsumoNaLista([], com(1)), { nome: 'Farinha de trigo', unidade: 'kg', quantidade: 3 });
    expect(lista).toHaveLength(1);
    expect(lista[0].partes.map((p) => [p.origem, p.quantidade])).toEqual([[ORIGEM_ESTOQUE, 1], [ORIGEM_MANUAL, 3]]);
  });
});

describe('editar a quantidade', () => {
  const lista = adicionarManual([], { nome: 'Sal', unidade: 'kg', quantidade: 2 });
  it('troca a quantidade daquela origem', () => {
    expect(definirQuantidade(lista, 'sal', ORIGEM_MANUAL, 'kg', 0.5)[0].partes).toEqual([{ origem: ORIGEM_MANUAL, unidade: 'kg', quantidade: 0.5, editada: true }]);
  });
  it('recusa quantidade que não é positiva, item que não está na lista e menos que o já comprado', () => {
    expect(() => definirQuantidade(lista, 'sal', ORIGEM_MANUAL, 'kg', 0)).toThrow('maior que zero');
    expect(() => definirQuantidade(lista, 'acucar', ORIGEM_MANUAL, 'kg', 1)).toThrow('não está mais na lista');
    expect(() => definirQuantidade(marcarComoComprado(lista, 'sal'), 'sal', ORIGEM_MANUAL, 'kg', 1)).toThrow('menor que a já comprada');
  });
});

describe('entrada no estoque a partir do comprado', () => {
  const pedida = adicionarNaLista(adicionarManual([], { nome: 'Farinha de trigo', unidade: 'kg', quantidade: 2 }), { nome: 'Farinha de trigo', unidade: 'g', quantidade: 500 }, origemDoProduto('torta'));
  it('só o que foi comprado espera a entrada, somado por unidade', () => {
    expect(esperaEntrada(pedida[0])).toBe(false);
    const comprada = marcarComoComprado(pedida, 'farinha de trigo');
    expect(esperaEntrada(comprada[0])).toBe(true);
    expect(aguardandoEntrada(comprada[0])).toEqual([{ unidade: 'kg', quantidade: 2 }, { unidade: 'g', quantidade: 500 }]);
  });
  it('depois de registrada, a mesma compra não espera mais nada (não entra duas vezes) e a chave da operação muda', () => {
    const comprada = marcarComoComprado(pedida, 'farinha de trigo');
    expect(chaveDaEntrada(comprada[0])).toBe('compra:farinha de trigo:1');
    const entrou = marcarEntrada(comprada, 'farinha de trigo');
    expect(esperaEntrada(entrou[0])).toBe(false);
    expect(aguardandoEntrada(entrou[0])).toEqual([]);
    expect(itemComprado(entrou[0])).toBe(true);
    expect(chaveDaEntrada(entrou[0])).toBe('compra:farinha de trigo:2');
    // desfazer a compra não desfaz o que já entrou no estoque
    expect(desfazerCompra(entrou, 'farinha de trigo')).toEqual(entrou);
  });
  it('uma compra nova do mesmo item espera a entrada só da diferença', () => {
    const entrou = marcarEntrada(marcarComoComprado(pedida, 'farinha de trigo'), 'farinha de trigo');
    const maisUma = marcarComoComprado(definirQuantidade(entrou, 'farinha de trigo', ORIGEM_MANUAL, 'kg', 5), 'farinha de trigo');
    expect(aguardandoEntrada(maisUma[0])).toEqual([{ unidade: 'kg', quantidade: 3 }]);
    // e um item manual já comprado e guardado dá lugar a um pedido novo
    const novo = adicionarManual(entrou, { nome: 'Farinha de trigo', unidade: 'kg', quantidade: 1 });
    expect(novo[0].partes.find((p) => p.origem === ORIGEM_MANUAL)).toEqual({ origem: ORIGEM_MANUAL, unidade: 'kg', quantidade: 1 });
  });
});

describe('lista consolidada por insumo', () => {
  it('soma tudo na unidade do insumo e mantém quem originou cada parte', () => {
    let lista = adicionarNaLista([], { nome: 'Farinha de trigo', unidade: 'g', quantidade: 500 }, origemDoProduto('torta'));
    lista = adicionarNaLista(lista, { nome: 'Farinha de trigo', unidade: 'g', quantidade: 250 }, origemDaReceita('bolo'));
    lista = verificarInsumoNaLista(lista, com(1)); // falta 1 kg para o mínimo
    lista = adicionarManual(lista, { nome: 'Papel toalha', unidade: 'und', quantidade: 2 });
    const [daFarinha, doPapel] = consolidarCompras(lista, [farinha]);
    expect(daFarinha).toMatchObject({ chave: 'farinha de trigo', insumoId: 'farinha', unidade: 'kg', comprada: 0, aDefinir: false, esperaEntrada: false });
    expect(daFarinha.pendente).toBeCloseTo(1.75, 9);
    expect(daFarinha.custoEstimado).toBeCloseTo(8.75, 9); // R$ 5/kg
    expect(daFarinha.origens.map((o) => [o.tipo, o.origem, o.quantidade, o.unidade])).toEqual([
      ['produto', 'produto:torta', 500, 'g'],
      ['receita', 'receita:bolo', 250, 'g'],
      ['estoque', 'estoque', 1, 'kg'],
    ]);
    // item que não é insumo do cadastro: sem soma nem custo, mas com a origem
    expect(doPapel).toMatchObject({ nome: 'Papel toalha', pendente: null, custoEstimado: null, origens: [{ tipo: 'manual', quantidade: 2 }] });
    expect(doPapel.insumoId).toBeUndefined();
  });
  it('parte em outra grandeza: não soma (fica só por origem)', () => {
    const lista = adicionarNaLista([], { nome: 'Farinha de trigo', unidade: 'ml', quantidade: 100 }, origemDoProduto('torta'));
    expect(consolidarCompras(lista, [farinha])[0]).toMatchObject({ insumoId: 'farinha', pendente: null, custoEstimado: null });
  });
});

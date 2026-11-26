import { describe, expect, it } from 'vitest';
import { CATALOGO_MINI } from '@/cardapios/testes/catalogo-mini';
import { aplicarTodos, contextoDeTeste, erroDe } from '@/cardapios/testes/comandos-apoio';
import { calcularCardapio } from '../calculo/cardapio';
import { indexarCatalogo } from '../catalogo';
import { criarCardapio } from '../criar-cardapio';
import type { Cardapio } from '../modelo';
import type { Comando, ContextoComando } from './tipos';

const indice = indexarCatalogo(CATALOGO_MINI);

function vazio(): Cardapio {
  return criarCardapio({ id: 'c1', nome: 'Teste', agora: '2026-09-16T12:00:00.000Z', convidados: 100 }, CATALOGO_MINI.regras);
}

/** Almoço Tipo 2 com a Salada Caprese (item id-4) e a ideia "Salada caesar" sem produto (item id-5) nas entradas. */
function comEntradas(contexto: ContextoComando): Cardapio {
  return aplicarTodos(
    vazio(),
    [
      { tipo: 'escolherServico', servicoId: 'almoco-jantar' },
      { tipo: 'escolherTipo', tipoId: 'almoco-jantar-tipo-2' },
      { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' },
      { tipo: 'adicionarIdeia', secaoId: 'id-1', ideiaId: 'gm-045-salada-caesar', produtoId: null },
    ],
    contexto,
  );
}

/** Cardápio do zero com a quiche inteira (quantidade fixa, id-3) e o bolo grande (quantidade manual, id-4). */
function doZeroComQuantidadesEspeciais(contexto: ContextoComando): Cardapio {
  return aplicarTodos(
    vazio(),
    [
      { tipo: 'definirSecoesLivres', blocosIds: ['cb-salgados-quentes', 'cb-bolos-e-doces'] },
      { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'cb-33' },
      { tipo: 'adicionarItem', secaoId: 'id-2', produtoId: 'cb-67' },
    ],
    contexto,
  );
}

const itemDoResultado = (cardapio: Cardapio, itemId: string) =>
  calcularCardapio(cardapio, indice)
    .secoes.flatMap((s) => s.itens)
    .find((i) => i.id === itemId)!;

describe('comandos — ajustes do item', () => {
  it('ajusta textos e números do item', () => {
    const ctx = contextoDeTeste(indice);
    const ajustes: Comando[] = [
      { tipo: 'ajustarItem', itemId: 'id-4', campo: 'nome', valor: 'Caprese' },
      { tipo: 'ajustarItem', itemId: 'id-4', campo: 'descricao', valor: '' },
      { tipo: 'ajustarItem', itemId: 'id-4', campo: 'unidade', valor: 'bandeja' },
      { tipo: 'ajustarItem', itemId: 'id-4', campo: 'porPax', valor: 2 },
      { tipo: 'ajustarItem', itemId: 'id-4', campo: 'pesoUnitario', valor: 35 },
      { tipo: 'ajustarItem', itemId: 'id-4', campo: 'fc', valor: 1.1 },
      { tipo: 'ajustarItem', itemId: 'id-4', campo: 'embalagem', valor: 500 },
      { tipo: 'ajustarItem', itemId: 'id-4', campo: 'precoUnitario', valor: 60 },
      { tipo: 'ajustarItem', itemId: 'id-4', campo: 'quantidade', valor: 7 },
    ];
    const c = aplicarTodos(comEntradas(ctx), ajustes, ctx);
    expect(c.secoes[0].itens[0].ajustes).toEqual({
      nome: 'Caprese',
      descricao: '',
      unidade: 'bandeja',
      porPax: 2,
      pesoUnitario: 35,
      fc: 1.1,
      embalagem: 500,
      precoUnitario: 60,
      quantidade: 7,
    });
    expect(itemDoResultado(c, 'id-4')).toMatchObject({ nome: 'Caprese', descricao: '', unidade: 'bandeja', compra: 7, custo: 420 });
  });

  it('recusa valores fora dos limites da seção 11', () => {
    const ctx = contextoDeTeste(indice);
    const c = comEntradas(ctx);
    const erro = (comando: Comando) => erroDe(c, comando, ctx);
    expect(erro({ tipo: 'ajustarItem', itemId: 'id-4', campo: 'nome', valor: ' ' })).toBe('O nome do item não pode ficar vazio');
    expect(erro({ tipo: 'ajustarItem', itemId: 'id-4', campo: 'unidade', valor: '' })).toBe('Informe a unidade');
    expect(erro({ tipo: 'ajustarItem', itemId: 'id-4', campo: 'pesoUnitario', valor: 0 })).toBe('O peso da porção precisa ser maior que zero');
    expect(erro({ tipo: 'ajustarItem', itemId: 'id-4', campo: 'fc', valor: -1 })).toBe('O fator de correção precisa ser maior que zero');
    expect(erro({ tipo: 'ajustarItem', itemId: 'id-4', campo: 'embalagem', valor: 0 })).toBe('A embalagem precisa ser maior que zero');
    expect(erro({ tipo: 'ajustarItem', itemId: 'id-4', campo: 'precoUnitario', valor: -0.01 })).toBe('O preço não pode ficar abaixo de zero');
    expect(erro({ tipo: 'ajustarItem', itemId: 'id-4', campo: 'porPax', valor: -1 })).toBe(
      'A quantidade por pessoa não pode ficar abaixo de zero',
    );
    expect(erro({ tipo: 'ajustarItem', itemId: 'id-4', campo: 'quantidade', valor: Number.NaN })).toBe('A quantidade: número inválido');
    expect(erro({ tipo: 'ajustarItem', itemId: 'nao-existe', campo: 'nome', valor: 'X' })).toBe('Item não encontrado');
    // zero é aceito onde o limite é "≥ 0"
    expect(erro({ tipo: 'ajustarItem', itemId: 'id-4', campo: 'precoUnitario', valor: 0 })).toBeNull();
  });

  it('não usa "por pessoa" em item de quantidade fixa ou manual', () => {
    const ctx = contextoDeTeste(indice);
    const c = doZeroComQuantidadesEspeciais(ctx);
    const mensagem = 'Este item não usa quantidade por pessoa; ajuste a quantidade';
    expect(erroDe(c, { tipo: 'ajustarItem', itemId: 'id-3', campo: 'porPax', valor: 2 }, ctx)).toBe(mensagem);
    expect(erroDe(c, { tipo: 'ajustarItem', itemId: 'id-4', campo: 'porPax', valor: 2 }, ctx)).toBe(mensagem);
    const comBolos = aplicarTodos(c, [{ tipo: 'ajustarItem', itemId: 'id-4', campo: 'quantidade', valor: 10 }], ctx);
    expect(itemDoResultado(comBolos, 'id-4')).toMatchObject({ compra: 10, compraManual: true });
  });

  it('muda a medida só na ficha digitada', () => {
    const ctx = contextoDeTeste(indice);
    const c = comEntradas(ctx);
    const und = aplicarTodos(c, [{ tipo: 'ajustarItem', itemId: 'id-5', campo: 'medida', valor: 'UND' }], ctx);
    expect(itemDoResultado(und, 'id-5')).toMatchObject({ medida: 'UND', compraPor: 'unidade', unidade: 'un' });
    const mensagem = 'Só a ficha digitada muda a medida';
    expect(erroDe(c, { tipo: 'ajustarItem', itemId: 'id-4', campo: 'medida', valor: 'ML' }, ctx)).toBe(mensagem);
    const comReferencia = aplicarTodos(c, [{ tipo: 'definirReferencia', itemId: 'id-5', produtoId: 'aj-144' }], ctx);
    expect(erroDe(comReferencia, { tipo: 'ajustarItem', itemId: 'id-5', campo: 'medida', valor: 'ML' }, ctx)).toBe(mensagem);
    expect(erroDe(c, { tipo: 'ajustarItem', itemId: 'id-5', campo: 'medida', valor: 'KG' as 'G' }, ctx)).toBe('Medida inválida');
  });

  it('total digitado recalcula o preço unitário (R$ 244,68 com 4 kg → R$ 61,17 o kg)', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      comEntradas(ctx),
      [
        { tipo: 'ajustarItem', itemId: 'id-4', campo: 'quantidade', valor: 4 },
        { tipo: 'ajustarTotalItem', itemId: 'id-4', total: 244.68 },
      ],
      ctx,
    );
    expect(c.secoes[0].itens[0].ajustes.precoUnitario).toBeCloseTo(61.17, 10);
    expect(itemDoResultado(c, 'id-4').custo).toBeCloseTo(244.68, 10);
  });

  it('sem quantidade de compra, o total não pode ser digitado', () => {
    const mensagem = 'Informe a quantidade antes do total';
    const doZero = contextoDeTeste(indice);
    expect(erroDe(doZeroComQuantidadesEspeciais(doZero), { tipo: 'ajustarTotalItem', itemId: 'id-4', total: 100 }, doZero)).toBe(mensagem);
    const ctx = contextoDeTeste(indice);
    const c = comEntradas(ctx);
    expect(erroDe(c, { tipo: 'ajustarTotalItem', itemId: 'id-5', total: 100 }, ctx)).toBe(mensagem);
    expect(erroDe(c, { tipo: 'ajustarTotalItem', itemId: 'id-4', total: -1 }, ctx)).toBe('O total não pode ficar abaixo de zero');
  });

  it('volta ao valor automático apagando o ajuste', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      comEntradas(ctx),
      [
        { tipo: 'ajustarItem', itemId: 'id-4', campo: 'quantidade', valor: 4 },
        { tipo: 'ajustarItem', itemId: 'id-4', campo: 'nome', valor: 'Caprese' },
        { tipo: 'restaurarItem', itemId: 'id-4', campo: 'quantidade' },
      ],
      ctx,
    );
    const ajustes = c.secoes[0].itens[0].ajustes;
    expect(ajustes).toEqual({ nome: 'Caprese' });
    expect('quantidade' in ajustes).toBe(false);
    expect(itemDoResultado(c, 'id-4')).toMatchObject({ compra: 3, compraManual: false });
    expect(aplicarTodos(c, [{ tipo: 'restaurarItem', itemId: 'id-4', campo: 'fc' }], ctx).secoes[0].itens[0].ajustes).toEqual({
      nome: 'Caprese',
    });
  });
});

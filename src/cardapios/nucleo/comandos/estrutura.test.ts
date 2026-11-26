import { describe, expect, it } from 'vitest';
import { CATALOGO_MINI } from '@/cardapios/testes/catalogo-mini';
import { AGORA, aplicarTodos, contextoDeTeste, erroDe } from '@/cardapios/testes/comandos-apoio';
import { calcularCardapio } from '../calculo/cardapio';
import { indexarCatalogo } from '../catalogo';
import { criarCardapio } from '../criar-cardapio';
import type { Cardapio, Catalogo, ItemProprio } from '../modelo';
import { aplicarComando } from './aplicar';
import type { ContextoComando } from './tipos';

const indice = indexarCatalogo(CATALOGO_MINI);

function vazio(): Cardapio {
  return criarCardapio({ id: 'c1', nome: 'Teste', agora: '2026-09-16T12:00:00.000Z', convidados: 100 }, CATALOGO_MINI.regras);
}

/** Almoço/Jantar Tipo 2 do catálogo mini: partes id-1 (entrada), id-2 (massa) e id-3 (toppings). */
function almocoTipo2(contexto: ContextoComando): Cardapio {
  return aplicarTodos(
    vazio(),
    [
      { tipo: 'escolherServico', servicoId: 'almoco-jantar' },
      { tipo: 'escolherTipo', tipoId: 'almoco-jantar-tipo-2' },
    ],
    contexto,
  );
}

function comServicos(...extras: Catalogo['servicos']): Catalogo {
  return { ...CATALOGO_MINI, servicos: [...CATALOGO_MINI.servicos, ...extras] };
}

describe('comandos — cardápio, serviço e tipo', () => {
  it('renomeia, define os convidados e muda de etapa, recusando valores inválidos', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      vazio(),
      [
        { tipo: 'renomearCardapio', nome: 'Almoço da empresa' },
        { tipo: 'definirConvidados', convidados: 80 },
        { tipo: 'irParaEtapa', etapa: 3 },
      ],
      ctx,
    );
    expect(c).toMatchObject({ nome: 'Almoço da empresa', convidados: 80, etapa: 3, atualizadoEm: AGORA });
    expect(erroDe(c, { tipo: 'renomearCardapio', nome: '  ' }, ctx)).toBe('Dê um nome ao cardápio');
    expect(erroDe(c, { tipo: 'definirConvidados', convidados: 0 }, ctx)).toBe(
      'Informe o número de convidados (um número inteiro, a partir de 1)',
    );
    expect(erroDe(c, { tipo: 'definirConvidados', convidados: 10.5 }, ctx)).not.toBeNull();
  });

  it('não altera o cardápio recebido', () => {
    const c = almocoTipo2(contextoDeTeste(indice));
    const copia = structuredClone(c);
    aplicarComando(c, { tipo: 'escolherServico', servicoId: null }, contextoDeTeste(indice));
    expect(c).toEqual(copia);
  });

  it('escolhe o serviço e o tipo: uma parte por grupo, na ordem do Tipo (sem ligação no catálogo, o título é o rótulo)', () => {
    const c = almocoTipo2(contextoDeTeste(indice));
    expect(c).toMatchObject({ servicoId: 'almoco-jantar', tipoId: 'almoco-jantar-tipo-2' });
    expect(c.secoes.map((s) => [s.id, s.origem, s.titulo, s.adicional, s.itens])).toEqual([
      ['id-1', { tipo: 'grupo', grupoId: 'entrada' }, '2 entradas', false, []],
      ['id-2', { tipo: 'grupo', grupoId: 'massa' }, '1 massa', false, []],
      ['id-3', { tipo: 'grupo', grupoId: 'toppings' }, '+ toppings (molho de salada, parmesão, farofa)', false, []],
    ]);
  });

  it('recusa serviço sem produtos, serviço inexistente e tipo sem serviço ou de outro serviço', () => {
    const ctx = contextoDeTeste(
      indexarCatalogo(
        comServicos(
          { ...CATALOGO_MINI.servicos[0], id: 'brunch', nome: 'Brunch', disponivel: false, tiposIds: [], blocosComplementares: [] },
          { ...CATALOGO_MINI.servicos[0], id: 'coffee-break', nome: 'Coffee break', tiposIds: [], blocosComplementares: [] },
        ),
      ),
    );
    expect(erroDe(vazio(), { tipo: 'escolherServico', servicoId: 'brunch' }, ctx)).toBe('Brunch ainda não tem produtos na base');
    expect(erroDe(vazio(), { tipo: 'escolherServico', servicoId: 'nao-existe' }, ctx)).toBe('Serviço não encontrado');
    expect(erroDe(vazio(), { tipo: 'escolherTipo', tipoId: 'almoco-jantar-tipo-2' }, ctx)).toBe('Escolha o serviço antes do formato');
    const coffee = aplicarTodos(vazio(), [{ tipo: 'escolherServico', servicoId: 'coffee-break' }], ctx);
    expect(erroDe(coffee, { tipo: 'escolherTipo', tipoId: 'almoco-jantar-tipo-2' }, ctx)).toBe('Este formato não é do serviço escolhido');
  });

  it('trocar de serviço tira o tipo e as partes, com aviso; o mesmo serviço não muda nada', () => {
    const ctx = contextoDeTeste(indice);
    const c = almocoTipo2(ctx);
    const r = aplicarComando(c, { tipo: 'escolherServico', servicoId: null }, ctx);
    expect(r).toEqual({
      ok: true,
      avisos: ['As partes do cardápio anterior foram retiradas'],
      cardapio: { ...c, servicoId: null, tipoId: null, secoes: [] },
    });
    const mesmo = aplicarComando(c, { tipo: 'escolherServico', servicoId: 'almoco-jantar' }, ctx);
    expect(mesmo).toEqual({ ok: true, avisos: [], cardapio: c });
  });

  it('trocar de tipo mantém as partes dos grupos que continuam (itens e nome), avisa sobre as que saem e deixa as extras no fim', () => {
    const tipoX = { ...CATALOGO_MINI.tipos[0], id: 'almoco-jantar-tipo-x', nome: 'Tipo X', grupos: CATALOGO_MINI.tipos[0].grupos.slice(0, 2) };
    const ctx = contextoDeTeste(indexarCatalogo({ ...CATALOGO_MINI, tipos: [...CATALOGO_MINI.tipos, tipoX] }));
    const c = aplicarTodos(
      almocoTipo2(ctx),
      [
        { tipo: 'renomearSecao', secaoId: 'id-1', titulo: 'Saladas' },
        { tipo: 'renomearSecao', secaoId: 'id-3', titulo: 'Toppings' },
        { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' },
        { tipo: 'adicionarItem', secaoId: 'id-3', produtoId: 'aj-188' },
        { tipo: 'adicionarSecao', blocoId: 'aj-sobremesas-volante' },
      ],
      ctx,
    );
    const r = aplicarComando(c, { tipo: 'escolherTipo', tipoId: 'almoco-jantar-tipo-x' }, ctx);
    if (!r.ok) throw new Error(r.erro);
    expect(r.avisos).toEqual(['Toppings não faz parte do Tipo X: 1 item retirado']);
    expect(r.cardapio.tipoId).toBe('almoco-jantar-tipo-x');
    expect(r.cardapio.secoes.map((s) => [s.id, s.titulo, s.itens.length])).toEqual([
      ['id-1', 'Saladas', 1],
      ['id-2', '1 massa', 0],
      ['id-6', 'Sobremesas volante', 0],
    ]);
  });
});

describe('comandos — partes', () => {
  it('adiciona complementos do serviço, move, renomeia e retira partes extras', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      almocoTipo2(ctx),
      [
        { tipo: 'adicionarSecao', blocoId: 'aj-canapes' },
        { tipo: 'adicionarSecao', blocoId: 'aj-bebidas-s-alcool' },
        // As setas trocam a parte de lugar só dentro da página: as bebidas vão para a página dos canapés e sobem
        { tipo: 'definirPaginaDaParte', secaoId: 'id-5', novaPagina: false },
        { tipo: 'moverSecao', secaoId: 'id-5', direcao: 'cima' },
        { tipo: 'renomearSecao', secaoId: 'id-4', titulo: 'Canapés da recepção' },
      ],
      ctx,
    );
    expect(c.secoes.map((s) => [s.id, s.titulo, s.origem])).toEqual([
      ['id-1', '2 entradas', { tipo: 'grupo', grupoId: 'entrada' }],
      ['id-2', '1 massa', { tipo: 'grupo', grupoId: 'massa' }],
      ['id-3', '+ toppings (molho de salada, parmesão, farofa)', { tipo: 'grupo', grupoId: 'toppings' }],
      ['id-5', 'Bebidas s/ álcool', { tipo: 'bloco', blocoId: 'aj-bebidas-s-alcool' }],
      ['id-4', 'Canapés da recepção', { tipo: 'bloco', blocoId: 'aj-canapes' }],
    ]);
    const semBebidas = aplicarTodos(c, [{ tipo: 'removerSecao', secaoId: 'id-5' }], ctx);
    expect(semBebidas.secoes.map((s) => s.id)).toEqual(['id-1', 'id-2', 'id-3', 'id-4']);
    const noTopo = aplicarTodos(c, [{ tipo: 'moverSecao', secaoId: 'id-1', direcao: 'cima' }], ctx);
    expect(noTopo.secoes.map((s) => s.id)).toEqual(['id-1', 'id-2', 'id-3', 'id-5', 'id-4']);
    // Na ponta da página, a parte não passa para a página vizinha
    const naPonta = aplicarTodos(c, [{ tipo: 'moverSecao', secaoId: 'id-5', direcao: 'cima' }], ctx);
    expect(naPonta.secoes.map((s) => s.id)).toEqual(['id-1', 'id-2', 'id-3', 'id-5', 'id-4']);
    // Sozinha na página, a parte não sai do lugar
    const outro = contextoDeTeste(indice);
    const sozinha = aplicarTodos(
      almocoTipo2(outro),
      [
        { tipo: 'adicionarSecao', blocoId: 'aj-canapes' },
        { tipo: 'adicionarSecao', blocoId: 'aj-bebidas-s-alcool' },
        { tipo: 'moverSecao', secaoId: 'id-5', direcao: 'cima' },
      ],
      outro,
    );
    expect(sozinha.secoes.map((s) => s.id)).toEqual(['id-1', 'id-2', 'id-3', 'id-4', 'id-5']);

    expect(erroDe(c, { tipo: 'adicionarSecao', blocoId: 'aj-canapes' }, ctx)).toBe('Canapés já está no cardápio');
    expect(erroDe(c, { tipo: 'adicionarSecao', blocoId: 'aj-massas' }, ctx)).toBe('Massas não é complemento deste serviço');
    expect(erroDe(c, { tipo: 'adicionarSecao', blocoId: 'nao-existe' }, ctx)).toBe('Parte não encontrada na base');
    expect(erroDe(c, { tipo: 'removerSecao', secaoId: 'id-1' }, ctx)).toBe(
      'As partes do formato não podem ser retiradas; troque o formato, se precisar',
    );
    expect(erroDe(c, { tipo: 'renomearSecao', secaoId: 'id-4', titulo: ' ' }, ctx)).toBe('Dê um nome à parte');
    expect(erroDe(c, { tipo: 'moverSecao', secaoId: 'nao-existe', direcao: 'baixo' }, ctx)).toBe('Parte do cardápio não encontrada');
  });

  it('marca como adicional só as partes extras', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      almocoTipo2(ctx),
      [
        { tipo: 'adicionarSecao', blocoId: 'aj-sobremesas-volante' },
        { tipo: 'marcarAdicional', secaoId: 'id-4', adicional: true },
      ],
      ctx,
    );
    expect(c.secoes[3]).toMatchObject({ id: 'id-4', adicional: true });
    expect(aplicarTodos(c, [{ tipo: 'marcarAdicional', secaoId: 'id-4', adicional: false }], ctx).secoes[3].adicional).toBe(false);
    expect(erroDe(c, { tipo: 'marcarAdicional', secaoId: 'id-1', adicional: true }, ctx)).toBe('Só as partes extras podem ser adicionais');
  });

  it('monta o cardápio do zero com partes livres, mantendo itens das partes que continuam', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(vazio(), [{ tipo: 'definirSecoesLivres', blocosIds: ['aj-massas', 'cb-bolos-e-doces'] }], ctx);
    expect(c.secoes.map((s) => [s.id, s.titulo, s.origem])).toEqual([
      ['id-1', 'Massas', { tipo: 'bloco', blocoId: 'aj-massas' }],
      ['id-2', 'Bolos e doces', { tipo: 'bloco', blocoId: 'cb-bolos-e-doces' }],
    ]);
    const comItem = aplicarTodos(
      c,
      [
        { tipo: 'adicionarItem', secaoId: 'id-2', produtoId: 'cb-68' },
        { tipo: 'definirSecoesLivres', blocosIds: ['cb-bolos-e-doces', 'aj-canapes'] },
      ],
      ctx,
    );
    expect(comItem.secoes.map((s) => [s.id, s.itens.length])).toEqual([
      ['id-2', 1],
      ['id-4', 0],
    ]);
    const r = aplicarComando(comItem, { tipo: 'definirSecoesLivres', blocosIds: ['aj-canapes'] }, ctx);
    expect(r.ok && r.avisos).toEqual(['Bolos e doces: 1 item retirado']);
    expect(aplicarTodos(comItem, [{ tipo: 'adicionarSecao', blocoId: 'aj-doces-finos' }], ctx).secoes).toHaveLength(3);

    expect(erroDe(almocoTipo2(ctx), { tipo: 'definirSecoesLivres', blocosIds: [] }, ctx)).toBe(
      'Só o cardápio criado do zero escolhe as partes livremente',
    );
    expect(erroDe(c, { tipo: 'definirSecoesLivres', blocosIds: ['aj-massas', 'aj-massas'] }, ctx)).toBe(
      'A mesma parte foi escolhida duas vezes',
    );
    expect(erroDe(c, { tipo: 'definirSecoesLivres', blocosIds: ['nao-existe'] }, ctx)).toBe('Parte não encontrada na base');
  });
});

describe('comandos — itens', () => {
  it('adiciona só produtos das fontes da parte, sem repetir', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      almocoTipo2(ctx),
      [
        { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' },
        { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-144' },
        { tipo: 'adicionarItem', secaoId: 'id-3', produtoId: 'aj-160' },
        { tipo: 'adicionarItem', secaoId: 'id-3', produtoId: 'aj-188' },
      ],
      ctx,
    );
    expect(c.secoes.map((s) => s.itens)).toEqual([
      [
        { id: 'id-4', produtoId: 'aj-141', ajustes: {} },
        { id: 'id-5', produtoId: 'aj-144', ajustes: {} },
      ],
      [],
      [
        { id: 'id-6', produtoId: 'aj-160', ajustes: {} },
        { id: 'id-7', produtoId: 'aj-188', ajustes: {} },
      ],
    ]);
    expect(erroDe(c, { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-160' }, ctx)).toBe(
      'Molho de aceto balsâmico não faz parte de 2 entradas',
    );
    expect(erroDe(c, { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' }, ctx)).toBe('Salada Caprese já está nesta parte');
    expect(erroDe(c, { tipo: 'adicionarItem', secaoId: 'id-3', produtoId: 'aj-206' }, ctx)).toBe(
      'Penne não faz parte de + toppings (molho de salada, parmesão, farofa)',
    );
    expect(erroDe(c, { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-999' }, ctx)).toBe('Produto não encontrado na base');
  });

  it('substitui (sem os ajustes do anterior), move e remove itens', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      almocoTipo2(ctx),
      [
        { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' },
        { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-144' },
        { tipo: 'adicionarItem', secaoId: 'id-3', produtoId: 'aj-160' },
        { tipo: 'ajustarItem', itemId: 'id-6', campo: 'nome', valor: 'Aceto' },
        { tipo: 'substituirItem', itemId: 'id-6', produtoId: 'aj-188' },
        { tipo: 'moverItem', itemId: 'id-5', direcao: 'cima' },
      ],
      ctx,
    );
    expect(c.secoes[0].itens.map((i) => i.id)).toEqual(['id-5', 'id-4']);
    expect(c.secoes[2].itens).toEqual([{ id: 'id-6', produtoId: 'aj-188', ajustes: {} }]);
    expect(aplicarTodos(c, [{ tipo: 'moverItem', itemId: 'id-5', direcao: 'cima' }], ctx).secoes[0].itens.map((i) => i.id)).toEqual([
      'id-5',
      'id-4',
    ]);
    expect(aplicarTodos(c, [{ tipo: 'removerItem', itemId: 'id-5' }], ctx).secoes[0].itens.map((i) => i.id)).toEqual(['id-4']);
    expect(erroDe(c, { tipo: 'substituirItem', itemId: 'id-4', produtoId: 'aj-144' }, ctx)).toBe('Mix de folhas já está nesta parte');
    expect(erroDe(c, { tipo: 'removerItem', itemId: 'nao-existe' }, ctx)).toBe('Item não encontrado');
  });

  it('adiciona ideias do Guia, com ou sem produto de referência, sem repetir', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      almocoTipo2(ctx),
      [
        { tipo: 'adicionarIdeia', secaoId: 'id-1', ideiaId: 'gm-045-salada-caesar', produtoId: null },
        { tipo: 'adicionarIdeia', secaoId: 'id-3', ideiaId: 'gm-054-farofa-de-banana', produtoId: 'aj-188' },
      ],
      ctx,
    );
    expect(c.secoes[0].itens).toEqual([{ id: 'id-4', produtoId: null, ideiaId: 'gm-045-salada-caesar', ajustes: {} }]);
    expect(c.secoes[2].itens).toEqual([{ id: 'id-5', produtoId: 'aj-188', ideiaId: 'gm-054-farofa-de-banana', ajustes: {} }]);
    expect(erroDe(c, { tipo: 'adicionarIdeia', secaoId: 'id-1', ideiaId: 'gm-045-salada-caesar', produtoId: null }, ctx)).toBe(
      'Salada caesar já está nesta parte',
    );
    expect(erroDe(c, { tipo: 'adicionarIdeia', secaoId: 'id-1', ideiaId: 'gm-999-x', produtoId: null }, ctx)).toBe(
      'Ideia do Guia não encontrada',
    );
    expect(erroDe(c, { tipo: 'adicionarIdeia', secaoId: 'id-2', ideiaId: 'gm-073-torta-de-limao', produtoId: 'aj-999' }, ctx)).toBe(
      'Produto não encontrado na base',
    );
  });

  it('guarda o subgrupo escolhido pela equipe para um item do Guia, se for da parte', () => {
    const ctx = contextoDeTeste(indice);
    const quiche = 'gm-023-mini-quiche-de-palmito';
    const c = aplicarTodos(
      almocoTipo2(ctx),
      [
        { tipo: 'adicionarSecao', blocoId: 'aj-canapes' },
        { tipo: 'adicionarIdeia', secaoId: 'id-4', ideiaId: quiche, produtoId: null, subgrupoId: 'aj-canapes--quentes-fritos' },
        { tipo: 'adicionarItem', secaoId: 'id-4', produtoId: 'aj-77' },
      ],
      ctx,
    );
    expect(c.secoes[3].itens[0]).toEqual({ id: 'id-5', produtoId: null, ideiaId: quiche, subgrupoId: 'aj-canapes--quentes-fritos', ajustes: {} });
    const frios = aplicarTodos(c, [{ tipo: 'definirSubgrupo', itemId: 'id-5', subgrupoId: 'aj-canapes--frios' }], ctx);
    expect(calcularCardapio(frios, indice).secoes[3].escolhas).toEqual([
      { nome: 'Frios', esperado: 4, escolhidos: 2 },
      { nome: 'Quentes fritos', esperado: 2, escolhidos: 0 },
    ]);
    const semEscolha = aplicarTodos(c, [{ tipo: 'definirSubgrupo', itemId: 'id-5', subgrupoId: null }], ctx);
    expect('subgrupoId' in semEscolha.secoes[3].itens[0]).toBe(false);

    expect(erroDe(c, { tipo: 'definirSubgrupo', itemId: 'id-5', subgrupoId: 'aj-bebidas-s-alcool--sucos' }, ctx)).toBe(
      'Este subgrupo não é da parte do item',
    );
    expect(erroDe(c, { tipo: 'definirSubgrupo', itemId: 'id-6', subgrupoId: 'aj-canapes--frios' }, ctx)).toBe(
      'Só itens do Guia ou da equipe recebem subgrupo escolhido',
    );
    const stick = 'gm-013-stick-caprese-mucarela-de-bufala-tomate-cereja-e-folhas-de-m';
    expect(aplicarComando(c, { tipo: 'adicionarIdeia', secaoId: 'id-4', ideiaId: stick, produtoId: null, subgrupoId: 'x' }, ctx)).toEqual({
      ok: false,
      erro: 'Este subgrupo não é da parte do item',
    });
  });

  it('liga e desliga o produto de referência de um item do Guia, mantendo só nome e descrição', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      almocoTipo2(ctx),
      [
        { tipo: 'adicionarIdeia', secaoId: 'id-1', ideiaId: 'gm-045-salada-caesar', produtoId: null },
        { tipo: 'ajustarItem', itemId: 'id-4', campo: 'nome', valor: 'Caesar da casa' },
        { tipo: 'ajustarItem', itemId: 'id-4', campo: 'pesoUnitario', valor: 30 },
        { tipo: 'ajustarItem', itemId: 'id-4', campo: 'precoUnitario', valor: 40 },
        { tipo: 'definirReferencia', itemId: 'id-4', produtoId: 'aj-141' },
      ],
      ctx,
    );
    expect(c.secoes[0].itens[0]).toEqual({ id: 'id-4', produtoId: 'aj-141', ideiaId: 'gm-045-salada-caesar', ajustes: { nome: 'Caesar da casa' } });
    const semReferencia = aplicarTodos(c, [{ tipo: 'definirReferencia', itemId: 'id-4', produtoId: null }], ctx);
    expect(semReferencia.secoes[0].itens[0]).toMatchObject({ produtoId: null, ajustes: { nome: 'Caesar da casa' } });

    const base = aplicarTodos(c, [{ tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-144' }], ctx);
    expect(erroDe(base, { tipo: 'definirReferencia', itemId: 'id-5', produtoId: 'aj-141' }, ctx)).toBe(
      'Só itens do Guia ou da equipe usam produto de referência',
    );
    expect(erroDe(c, { tipo: 'definirReferencia', itemId: 'id-4', produtoId: 'aj-999' }, ctx)).toBe('Produto não encontrado na base');
  });
});

describe('comandos — itens da equipe (Banco de itens)', () => {
  const NHOQUE: ItemProprio = { id: 'item-1', nome: 'Nhoque de batata', blocoId: 'aj-massas' };
  const ESPETINHO: ItemProprio = { id: 'item-2', nome: 'Espetinho de queijo coalho', blocoId: 'aj-canapes' };

  it('adiciona a cópia do item da equipe numa parte da categoria dele, sem repetir', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(almocoTipo2(ctx), [{ tipo: 'adicionarItemProprio', secaoId: 'id-2', item: NHOQUE }], ctx);
    expect(c.secoes[1].itens).toEqual([{ id: 'id-4', produtoId: null, itemProprio: NHOQUE, ajustes: {} }]);
    expect(erroDe(c, { tipo: 'adicionarItemProprio', secaoId: 'id-2', item: NHOQUE }, ctx)).toBe('Nhoque de batata já está nesta parte');
    expect(erroDe(c, { tipo: 'adicionarItemProprio', secaoId: 'id-1', item: NHOQUE }, ctx)).toBe('Nhoque de batata não faz parte de 2 entradas');
    expect(erroDe(c, { tipo: 'adicionarItemProprio', secaoId: 'id-2', item: { ...NHOQUE, id: 'item-9', nome: '' } }, ctx)).toMatch(
      /^Valor inválido: .*itemProprio\.nome: não pode ficar vazio/,
    );
  });

  it('a cópia leva a ficha do cadastro (medida, peso e preço), e o cardápio pode mudar os valores só nele', () => {
    const ctx = contextoDeTeste(indice);
    const comFicha: ItemProprio = { ...NHOQUE, medida: 'G', pesoUnitario: 180, precoUnitario: 40 };
    const c = aplicarTodos(almocoTipo2(ctx), [{ tipo: 'adicionarItemProprio', secaoId: 'id-2', item: comFicha }], ctx);
    expect(c.secoes[1].itens).toEqual([{ id: 'id-4', produtoId: null, itemProprio: comFicha, ajustes: {} }]);

    const doCardapio = aplicarTodos(c, [{ tipo: 'ajustarItem', itemId: 'id-4', campo: 'precoUnitario', valor: 55 }], ctx);
    expect(doCardapio.secoes[1].itens[0]).toMatchObject({ itemProprio: comFicha, ajustes: { precoUnitario: 55 } });
  });

  it('numa parte feita de uma lista de produtos, as categorias são as desses produtos', () => {
    const ctx = contextoDeTeste(indice);
    // Os toppings do Tipo 2 vêm do bloco Molho de salada e da farofa de banana (Guarnição).
    const farofa: ItemProprio = { id: 'item-3', nome: 'Farofa de milho', blocoId: 'aj-guarnicao' };
    const c = aplicarTodos(almocoTipo2(ctx), [{ tipo: 'adicionarItemProprio', secaoId: 'id-3', item: farofa }], ctx);
    expect(c.secoes[2].itens).toEqual([{ id: 'id-4', produtoId: null, itemProprio: farofa, ajustes: {} }]);
  });

  it('usa a ficha com a medida, o subgrupo escolhido e o produto de referência, como os itens do Guia', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      almocoTipo2(ctx),
      [
        { tipo: 'adicionarSecao', blocoId: 'aj-canapes' },
        { tipo: 'adicionarItemProprio', secaoId: 'id-4', item: ESPETINHO },
        { tipo: 'ajustarItem', itemId: 'id-5', campo: 'medida', valor: 'UND' },
        { tipo: 'definirSubgrupo', itemId: 'id-5', subgrupoId: 'aj-canapes--quentes-fritos' },
      ],
      ctx,
    );
    expect(c.secoes[3].itens[0]).toEqual({
      id: 'id-5',
      produtoId: null,
      itemProprio: ESPETINHO,
      subgrupoId: 'aj-canapes--quentes-fritos',
      ajustes: { medida: 'UND' },
    });

    const comReferencia = aplicarTodos(c, [{ tipo: 'definirReferencia', itemId: 'id-5', produtoId: 'aj-92' }], ctx);
    expect(comReferencia.secoes[3].itens[0]).toMatchObject({ produtoId: 'aj-92', itemProprio: ESPETINHO, ajustes: {} });
    // O produto de referência do item da equipe não é o produto escolhido direto: ele ainda pode entrar na parte.
    const comProduto = aplicarTodos(comReferencia, [{ tipo: 'adicionarItem', secaoId: 'id-4', produtoId: 'aj-92' }], ctx);
    expect(comProduto.secoes[3].itens.map((item) => item.produtoId)).toEqual(['aj-92', 'aj-92']);
    const trocado = aplicarTodos(
      comReferencia,
      [
        { tipo: 'adicionarItem', secaoId: 'id-4', produtoId: 'aj-77' },
        { tipo: 'substituirItem', itemId: 'id-7', produtoId: 'aj-92' },
      ],
      ctx,
    );
    expect(trocado.secoes[3].itens.map((item) => item.produtoId)).toEqual(['aj-92', 'aj-92']);
  });
});

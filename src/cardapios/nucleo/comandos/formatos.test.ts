import { describe, expect, it } from 'vitest';
import { CATALOGO_MINI } from '@/cardapios/testes/catalogo-mini';
import { aplicarTodos, contextoDeTeste, erroDe } from '@/cardapios/testes/comandos-apoio';
import { calcularCardapio } from '../calculo/cardapio';
import { indexarCatalogo } from '../catalogo';
import { criarCardapio } from '../criar-cardapio';
import type { Cardapio, FormatoProprio } from '../modelo';
import { aplicarComando } from './aplicar';

const indice = indexarCatalogo(CATALOGO_MINI);

const EXECUTIVO: FormatoProprio = {
  id: 'proprio-1',
  servicoId: 'almoco-jantar',
  nome: 'Almoço executivo',
  partes: [
    { id: 'parte-1', nome: 'Entradas', quantidade: 2, blocosIds: ['aj-saladas-verdes'] },
    { id: 'parte-2', nome: 'Massas', quantidade: 1, blocosIds: ['aj-massas'] },
  ],
};

const vazio = () => criarCardapio({ id: 'c1', nome: 'Casamento', agora: '2026-09-21T12:00:00.000Z', convidados: 100 }, CATALOGO_MINI.regras);
const doAlmoco = () => aplicarTodos(vazio(), [{ tipo: 'escolherServico', servicoId: 'almoco-jantar' }], contextoDeTeste(indice));

describe('escolherFormatoProprio', () => {
  it('monta uma parte por parte do formato, com o nome como a equipe digitou, e guarda uma cópia do formato no cardápio', () => {
    const formato: FormatoProprio = {
      ...EXECUTIVO,
      partes: [
        { ...EXECUTIVO.partes[0], nome: 'Saladas do Chef' },
        { ...EXECUTIVO.partes[1], nome: 'Massa(s) da casa' },
      ],
    };
    const cardapio = aplicarTodos(doAlmoco(), [{ tipo: 'escolherFormatoProprio', formato }], contextoDeTeste(indice));
    expect(cardapio.tipoId).toBe('proprio-1');
    expect(cardapio.formatoProprio).toEqual(formato);
    expect(cardapio.secoes.map((secao) => [secao.titulo, secao.origem])).toEqual([
      ['Saladas do Chef', { tipo: 'grupo', grupoId: 'parte-1' }],
      ['Massa(s) da casa', { tipo: 'grupo', grupoId: 'parte-2' }],
    ]);
  });

  it('recusa sem serviço, formato de outro serviço e bloco que não está na base', () => {
    const ctx = contextoDeTeste(indice);
    expect(erroDe(vazio(), { tipo: 'escolherFormatoProprio', formato: EXECUTIVO }, ctx)).toBe('Escolha o serviço antes do formato');
    expect(erroDe(doAlmoco(), { tipo: 'escolherFormatoProprio', formato: { ...EXECUTIVO, servicoId: 'coffee-break' } }, ctx)).toBe(
      'Este formato não é do serviço escolhido',
    );
    const semBloco = { ...EXECUTIVO, partes: [{ ...EXECUTIVO.partes[0], blocosIds: ['aj-nao-existe'] }] };
    expect(erroDe(doAlmoco(), { tipo: 'escolherFormatoProprio', formato: semBloco }, ctx)).toBe(
      'Almoço executivo: bloco aj-nao-existe não encontrado na base',
    );
  });

  it('só aceita na parte os produtos dos blocos dela', () => {
    const ctx = contextoDeTeste(indice);
    const cardapio = aplicarTodos(doAlmoco(), [{ tipo: 'escolherFormatoProprio', formato: EXECUTIVO }], ctx);
    const entradas = cardapio.secoes[0].id;
    expect(erroDe(cardapio, { tipo: 'adicionarItem', secaoId: entradas, produtoId: 'aj-141' }, ctx)).toBeNull();
    expect(erroDe(cardapio, { tipo: 'adicionarItem', secaoId: entradas, produtoId: 'aj-206' }, ctx)).toBe('Penne não faz parte de Entradas');
  });

  it('a versão nova do formato: as partes que continuam guardam os itens, as que saíram são tiradas com aviso, as novas entram vazias', () => {
    const ctx = contextoDeTeste(indice);
    const antes = aplicarTodos(doAlmoco(), [{ tipo: 'escolherFormatoProprio', formato: EXECUTIVO }], ctx);
    const comItens = aplicarTodos(
      antes,
      [
        { tipo: 'adicionarItem', secaoId: antes.secoes[0].id, produtoId: 'aj-141' },
        { tipo: 'adicionarItem', secaoId: antes.secoes[1].id, produtoId: 'aj-206' },
      ],
      ctx,
    );
    const nova: FormatoProprio = {
      ...EXECUTIVO,
      partes: [EXECUTIVO.partes[0], { id: 'parte-3', nome: 'Sobremesas', quantidade: null, blocosIds: ['aj-sobremesas-volante'] }],
    };
    const resultado = aplicarComando(comItens, { tipo: 'escolherFormatoProprio', formato: nova }, ctx);
    if (!resultado.ok) throw new Error(resultado.erro);
    expect(resultado.avisos).toEqual(['Massas não faz parte do Almoço executivo: 1 item retirado']);
    expect(resultado.cardapio.secoes.map((secao) => [secao.titulo, secao.itens.length])).toEqual([
      ['Entradas', 1],
      ['Sobremesas', 0],
    ]);
    expect(resultado.cardapio.secoes[0].id).toBe(comItens.secoes[0].id);
    expect(resultado.cardapio.formatoProprio).toEqual(nova);
  });

  it('na versão nova, a parte que continua ganha o nome novo; o nome que a equipe deu na Estrutura fica', () => {
    const ctx = contextoDeTeste(indice);
    const antes = aplicarTodos(doAlmoco(), [{ tipo: 'escolherFormatoProprio', formato: EXECUTIVO }], ctx);
    const renomeada = aplicarTodos(antes, [{ tipo: 'renomearSecao', secaoId: antes.secoes[1].id, titulo: 'Massas artesanais' }], ctx);
    const nova: FormatoProprio = {
      ...EXECUTIVO,
      partes: [
        { ...EXECUTIVO.partes[0], nome: 'Entradas Frias' },
        { ...EXECUTIVO.partes[1], nome: 'Massas da casa' },
      ],
    };
    const depois = aplicarTodos(renomeada, [{ tipo: 'escolherFormatoProprio', formato: nova }], ctx);
    expect(depois.secoes.map((secao) => secao.titulo)).toEqual(['Entradas Frias', 'Massas artesanais']);
  });

  it('escolher um tipo da Regra 3 ou outro serviço apaga a cópia', () => {
    const ctx = contextoDeTeste(indice);
    const comFormato = aplicarTodos(doAlmoco(), [{ tipo: 'escolherFormatoProprio', formato: EXECUTIVO }], ctx);
    const comTipo = aplicarTodos(comFormato, [{ tipo: 'escolherTipo', tipoId: 'almoco-jantar-tipo-2' }], ctx);
    expect(comTipo.formatoProprio).toBeNull();
    expect(comTipo.tipoId).toBe('almoco-jantar-tipo-2');
    const doZero = aplicarTodos(comFormato, [{ tipo: 'escolherServico', servicoId: null }], ctx);
    expect(doZero.formatoProprio).toBeNull();
  });

  it('o cálculo usa a quantidade da parte: 1 item numa parte de 2 pede mais um', () => {
    const ctx = contextoDeTeste(indice);
    const cardapio: Cardapio = aplicarTodos(doAlmoco(), [{ tipo: 'escolherFormatoProprio', formato: EXECUTIVO }], ctx);
    const comItem = aplicarTodos(cardapio, [{ tipo: 'adicionarItem', secaoId: cardapio.secoes[0].id, produtoId: 'aj-141' }], ctx);
    const entradas = calcularCardapio(comItem, indice).secoes[0];
    expect(entradas.escolhas).toEqual([expect.objectContaining({ esperado: 2, escolhidos: 1 })]);
    expect(entradas.avisos).toContainEqual(expect.objectContaining({ tipo: 'escolha', esperado: 2, escolhidos: 1 }));
    expect(entradas.avisos).not.toContainEqual(expect.objectContaining({ tipo: 'origemInexistente' }));
  });
});

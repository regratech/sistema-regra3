import { describe, expect, it } from 'vitest';
import { CATALOGO_MINI } from '@/cardapios/testes/catalogo-mini';
import { aplicarTodos, contextoDeTeste, erroDe } from '@/cardapios/testes/comandos-apoio';
import { calcularCardapio } from '../calculo/cardapio';
import { indexarCatalogo } from '../catalogo';
import { criarCardapio } from '../criar-cardapio';
import { formatoComoTipo, parteEhTitulo } from '../formatos';
import { formatoProprioSchema, type Cardapio, type FormatoProprio } from '../modelo';
import { momentosDaProposta, titulosDaEstrutura } from '../proposta/momentos';

const indice = indexarCatalogo(CATALOGO_MINI);

/** Formato só com os títulos principais (design de 28/09/2026). */
const FESTA: FormatoProprio = {
  id: 'proprio-festa',
  servicoId: 'almoco-jantar',
  nome: 'Festa',
  partes: [
    { id: 'titulo-1', nome: 'Coquetel', quantidade: null, blocosIds: [] },
    { id: 'titulo-2', nome: 'Jantar Franco-Americano', quantidade: null, blocosIds: [] },
    { id: 'titulo-3', nome: 'Sobremesa', quantidade: null, blocosIds: [] },
  ],
};

const vazio = () => criarCardapio({ id: 'c1', nome: 'Casamento', agora: '2026-09-28T12:00:00.000Z', convidados: 100 }, CATALOGO_MINI.regras);
const daFesta = (ctx = contextoDeTeste(indice)): Cardapio =>
  aplicarTodos(vazio(), [{ tipo: 'escolherServico', servicoId: 'almoco-jantar' }, { tipo: 'escolherFormatoProprio', formato: FESTA }], ctx);
const titulos = (cardapio: Cardapio) => titulosDaEstrutura(cardapio, indice).map((titulo) => [titulo.titulo, titulo.secoesIds]);

describe('formato só com títulos principais', () => {
  it('o formato aceita partes sem categorias, que são títulos e não viram partes da Estrutura', () => {
    expect(formatoProprioSchema.parse(FESTA)).toEqual(FESTA);
    expect(FESTA.partes.every(parteEhTitulo)).toBe(true);
    expect(formatoComoTipo(FESTA).grupos).toEqual([]);
  });

  it('escolhido, o cardápio ganha os títulos (ainda sem partes), na ordem do formato', () => {
    const cardapio = daFesta();
    expect(cardapio.secoes).toEqual([]);
    expect(titulos(cardapio)).toEqual([
      ['Coquetel', []],
      ['Jantar Franco-Americano', []],
      ['Sobremesa', []],
    ]);
    expect(titulosDaEstrutura(cardapio, indice).every((titulo) => titulo.doFormato)).toBe(true);
    // Título sem partes não vai para a proposta
    expect(momentosDaProposta(cardapio, indice)).toEqual([]);
  });

  it('as categorias entram dentro do título, com a quantidade, e a proposta segue a ordem dos títulos', () => {
    const ctx = contextoDeTeste(indice);
    const cardapio = aplicarTodos(
      daFesta(ctx),
      [
        { tipo: 'adicionarCategoria', momentoId: 'titulo-2', blocoId: 'aj-massas', quantidade: 1 },
        { tipo: 'adicionarCategoria', momentoId: 'titulo-1', blocoId: 'aj-canapes', quantidade: null },
        { tipo: 'adicionarCategoria', momentoId: 'titulo-2', blocoId: 'aj-saladas-verdes', quantidade: 2 },
      ],
      ctx,
    );
    const nomes = new Map(cardapio.secoes.map((secao) => [secao.id, secao.titulo]));
    expect(cardapio.secoes.map((secao) => [secao.titulo, secao.escolher])).toEqual([
      ['Canapés', undefined],
      ['Massas', 1],
      ['Saladas verdes', 2],
    ]);
    expect(titulosDaEstrutura(cardapio, indice).map((titulo) => [titulo.titulo, titulo.secoesIds.map((id) => nomes.get(id))])).toEqual([
      ['Coquetel', ['Canapés']],
      ['Jantar Franco-Americano', ['Massas', 'Saladas verdes']],
      ['Sobremesa', []],
    ]);
    expect(momentosDaProposta(cardapio, indice).map((momento) => momento.titulo)).toEqual(['Coquetel', 'Jantar Franco-Americano']);

    expect(erroDe(cardapio, { tipo: 'adicionarCategoria', momentoId: 'titulo-2', blocoId: 'aj-massas', quantidade: 1 }, ctx)).toBe(
      'Massas já está em Jantar Franco-Americano',
    );
    expect(erroDe(cardapio, { tipo: 'adicionarCategoria', momentoId: 'nao-existe', blocoId: 'aj-massas', quantidade: 1 }, ctx)).toBe('Título não encontrado');
    expect(erroDe(cardapio, { tipo: 'adicionarCategoria', momentoId: 'titulo-3', blocoId: 'aj-massas', quantidade: 0 }, ctx)).toBe(
      'A quantidade de itens precisa ser um número inteiro, a partir de 1',
    );
    // A mesma categoria pode entrar em outro título
    const emDois = aplicarTodos(cardapio, [{ tipo: 'adicionarCategoria', momentoId: 'titulo-3', blocoId: 'aj-massas', quantidade: null }], ctx);
    expect(emDois.secoes.map((secao) => secao.titulo)).toEqual(['Canapés', 'Massas', 'Saladas verdes', 'Massas']);
  });

  it('a quantidade da equipe vale no lugar da regra da base e pode ser mudada ou tirada', () => {
    const ctx = contextoDeTeste(indice);
    const cardapio = aplicarTodos(daFesta(ctx), [{ tipo: 'adicionarCategoria', momentoId: 'titulo-2', blocoId: 'aj-massas', quantidade: 2 }], ctx);
    const escolhas = (c: Cardapio) => calcularCardapio(c, indice).secoes[0].escolhas;
    expect(escolhas(cardapio)).toEqual([{ nome: '', esperado: 2, escolhidos: 0 }]);

    const secaoId = cardapio.secoes[0].id;
    const tres = aplicarTodos(cardapio, [{ tipo: 'definirQuantidadeDaParte', secaoId, quantidade: 3 }], ctx);
    expect(escolhas(tres)).toEqual([{ nome: '', esperado: 3, escolhidos: 0 }]);
    const semNumero = aplicarTodos(tres, [{ tipo: 'definirQuantidadeDaParte', secaoId, quantidade: null }], ctx);
    expect(semNumero.secoes[0]).not.toHaveProperty('escolher');
    expect(erroDe(cardapio, { tipo: 'definirQuantidadeDaParte', secaoId, quantidade: 1.5 }, ctx)).toBe(
      'A quantidade de itens precisa ser um número inteiro, a partir de 1',
    );
  });

  it('tirar a última parte de um título do formato não tira o título; mover partes também não', () => {
    const ctx = contextoDeTeste(indice);
    const cardapio = aplicarTodos(daFesta(ctx), [{ tipo: 'adicionarCategoria', momentoId: 'titulo-1', blocoId: 'aj-canapes', quantidade: null }], ctx);
    const secaoId = cardapio.secoes[0].id;
    const movida = aplicarTodos(cardapio, [{ tipo: 'moverSecaoParaMomento', secaoId, momentoId: 'titulo-3' }], ctx);
    expect(titulos(movida)).toEqual([
      ['Coquetel', []],
      ['Jantar Franco-Americano', []],
      ['Sobremesa', [secaoId]],
    ]);
    const semParte = aplicarTodos(movida, [{ tipo: 'removerSecao', secaoId }], ctx);
    expect(titulos(semParte).map(([titulo]) => titulo)).toEqual(['Coquetel', 'Jantar Franco-Americano', 'Sobremesa']);
  });

  it('o título pode pedir página própria', () => {
    const ctx = contextoDeTeste(indice);
    const cardapio = aplicarTodos(
      daFesta(ctx),
      [
        { tipo: 'adicionarCategoria', momentoId: 'titulo-3', blocoId: 'aj-sobremesas-volante', quantidade: null },
        { tipo: 'definirPaginaPropria', momentoId: 'titulo-3', propria: true },
        { tipo: 'definirPaginaPropria', momentoId: 'titulo-1', propria: true },
      ],
      ctx,
    );
    expect(titulosDaEstrutura(cardapio, indice).map((titulo) => [titulo.titulo, titulo.paginaPropria])).toEqual([
      ['Coquetel', true],
      ['Jantar Franco-Americano', false],
      ['Sobremesa', true],
    ]);
  });

  it('a versão nova de um formato de antes transforma a parte com categorias num título, sem perder os itens', () => {
    const ctx = contextoDeTeste(indice);
    const antigo: FormatoProprio = {
      id: 'proprio-antigo',
      servicoId: 'almoco-jantar',
      nome: 'Teste',
      partes: [{ id: 'parte-1', nome: 'Almoço teste', quantidade: null, blocosIds: ['aj-saladas-verdes', 'aj-massas'] }],
    };
    const comItens = aplicarTodos(
      vazio(),
      [
        { tipo: 'escolherServico', servicoId: 'almoco-jantar' },
        { tipo: 'escolherFormatoProprio', formato: antigo },
      ],
      ctx,
    );
    const daParte = comItens.secoes[0].id;
    const salada = indice.catalogo.produtos.find((produto) => produto.blocoId === 'aj-saladas-verdes');
    const massa = indice.catalogo.produtos.find((produto) => produto.blocoId === 'aj-massas');
    if (!salada || !massa) throw new Error('catálogo mini sem salada ou massa');
    const cheio = aplicarTodos(
      comItens,
      [
        { tipo: 'adicionarItem', secaoId: daParte, produtoId: massa.id },
        { tipo: 'adicionarItem', secaoId: daParte, produtoId: salada.id },
      ],
      ctx,
    );

    const novo: FormatoProprio = { ...antigo, partes: [{ id: 'parte-1', nome: 'Almoço teste', quantidade: null, blocosIds: [] }] };
    const convertido = aplicarTodos(cheio, [{ tipo: 'escolherFormatoProprio', formato: novo }], ctx);
    expect(convertido.secoes.map((secao) => [secao.titulo, secao.origem, secao.itens.map((item) => item.produtoId)])).toEqual([
      ['Saladas verdes', { tipo: 'bloco', blocoId: 'aj-saladas-verdes' }, [salada.id]],
      ['Massas', { tipo: 'bloco', blocoId: 'aj-massas' }, [massa.id]],
    ]);
    expect(titulos(convertido)).toEqual([['Almoço teste', convertido.secoes.map((secao) => secao.id)]]);
    expect(convertido.formatoProprio).toEqual(novo);
  });

  it('na versão nova, a quantidade da parte de antes continua, e os textos do momento dela passam para o título', () => {
    const ctx = contextoDeTeste(indice);
    const antigo: FormatoProprio = {
      id: 'proprio-antigo',
      servicoId: 'almoco-jantar',
      nome: 'Teste',
      partes: [{ id: 'parte-1', nome: 'Entradas', quantidade: 2, blocosIds: ['aj-saladas-verdes'] }],
    };
    const comFormato = aplicarTodos(vazio(), [{ tipo: 'escolherServico', servicoId: 'almoco-jantar' }, { tipo: 'escolherFormatoProprio', formato: antigo }], ctx);
    const momentoId = momentosDaProposta(comFormato, indice)[0].id;
    const comHorario = aplicarTodos(comFormato, [{ tipo: 'definirMomento', momentoId, campo: 'horario', valor: '20h' }], ctx);

    const novo: FormatoProprio = { ...antigo, partes: [{ id: 'parte-1', nome: 'Entradas', quantidade: null, blocosIds: [] }] };
    const convertido = aplicarTodos(comHorario, [{ tipo: 'escolherFormatoProprio', formato: novo }], ctx);
    expect(convertido.secoes.map((secao) => [secao.titulo, secao.escolher])).toEqual([['Saladas verdes', 2]]);
    expect(momentosDaProposta(convertido, indice).map((momento) => [momento.id, momento.horario])).toEqual([['parte-1', '20h']]);
  });

  it('as setas movem a parte dentro do título, e a proposta segue a ordem dos títulos do formato', () => {
    const ctx = contextoDeTeste(indice);
    const cardapio = aplicarTodos(
      daFesta(ctx),
      [
        { tipo: 'adicionarCategoria', momentoId: 'titulo-1', blocoId: 'aj-massas', quantidade: null },
        { tipo: 'adicionarCategoria', momentoId: 'titulo-2', blocoId: 'aj-saladas-verdes', quantidade: null },
        { tipo: 'adicionarCategoria', momentoId: 'titulo-2', blocoId: 'aj-canapes', quantidade: null },
      ],
      ctx,
    );
    const [massas, saladas, canapes] = cardapio.secoes.map((secao) => secao.id);
    // A única parte do título não sai do lugar
    const parada = aplicarTodos(cardapio, [{ tipo: 'moverSecao', secaoId: massas, direcao: 'baixo' }], ctx);
    expect(parada.secoes.map((secao) => secao.id)).toEqual([massas, saladas, canapes]);
    const movida = aplicarTodos(cardapio, [{ tipo: 'moverSecao', secaoId: canapes, direcao: 'cima' }], ctx);
    expect(titulos(movida)).toEqual([
      ['Coquetel', [massas]],
      ['Jantar Franco-Americano', [canapes, saladas]],
      ['Sobremesa', []],
    ]);
    expect(momentosDaProposta(movida, indice).map((momento) => momento.titulo)).toEqual(['Coquetel', 'Jantar Franco-Americano']);
  });

  it('no cardápio do zero, a categoria que está em dois títulos não trava a escolha das partes', () => {
    const ctx = contextoDeTeste(indice);
    const doZero = aplicarTodos(vazio(), [{ tipo: 'definirSecoesLivres', blocosIds: ['aj-massas', 'aj-saladas-verdes'] }], ctx);
    const outroTitulo = titulosDaEstrutura(doZero, indice)[1].id;
    const emDois = aplicarTodos(doZero, [{ tipo: 'adicionarCategoria', momentoId: outroTitulo, blocoId: 'aj-massas', quantidade: null }], ctx);
    expect(emDois.secoes.map((secao) => secao.titulo)).toEqual(['Massas', 'Saladas verdes', 'Massas']);
    const comCanapes = aplicarTodos(emDois, [{ tipo: 'definirSecoesLivres', blocosIds: ['aj-massas', 'aj-saladas-verdes', 'aj-canapes'] }], ctx);
    expect(comCanapes.secoes.map((secao) => secao.titulo).sort()).toEqual(['Canapés', 'Massas', 'Massas', 'Saladas verdes']);
  });
});

describe('em que página a parte fica (definirPaginaDaParte)', () => {
  /** Almoço/Jantar Tipo 2 do catálogo mini: as partes id-1, id-2 e id-3 numa página só. */
  const almoco = (ctx = contextoDeTeste(indice)): Cardapio =>
    aplicarTodos(vazio(), [{ tipo: 'escolherServico', servicoId: 'almoco-jantar' }, { tipo: 'escolherTipo', tipoId: 'almoco-jantar-tipo-2' }], ctx);
  const paginas = (cardapio: Cardapio) =>
    titulosDaEstrutura(cardapio, indice).map((titulo) => [titulo.titulo, titulo.secoesIds, titulo.paginaPropria]);

  it('a parte começa uma página nova, com o nome dela, e as partes de depois vão junto', () => {
    const ctx = contextoDeTeste(indice);
    const cardapio = almoco(ctx);
    expect(paginas(cardapio)).toEqual([['Almoço/Jantar', ['id-1', 'id-2', 'id-3'], false]]);

    const emDuas = aplicarTodos(cardapio, [{ tipo: 'definirPaginaDaParte', secaoId: 'id-2', novaPagina: true }], ctx);
    expect(paginas(emDuas)).toEqual([
      ['Almoço/Jantar', ['id-1'], true],
      [cardapio.secoes[1].titulo, ['id-2', 'id-3'], true],
    ]);
    expect(emDuas.secoes.map((secao) => secao.id)).toEqual(['id-1', 'id-2', 'id-3']);
    expect(momentosDaProposta(emDuas, indice).map((momento) => momento.secoesIds)).toEqual([['id-1'], ['id-2', 'id-3']]);

    // Pedir de novo a página nova para quem já começa a página não muda nada
    const deNovo = aplicarTodos(emDuas, [{ tipo: 'definirPaginaDaParte', secaoId: 'id-2', novaPagina: true }], ctx);
    expect(paginas(deNovo)).toEqual(paginas(emDuas));
  });

  it('de volta à mesma página, a parte (e as que estão com ela) fica na página de antes', () => {
    const ctx = contextoDeTeste(indice);
    const emDuas = aplicarTodos(almoco(ctx), [{ tipo: 'definirPaginaDaParte', secaoId: 'id-2', novaPagina: true }], ctx);
    const emUma = aplicarTodos(emDuas, [{ tipo: 'definirPaginaDaParte', secaoId: 'id-2', novaPagina: false }], ctx);
    expect(paginas(emUma).map(([titulo, secoesIds]) => [titulo, secoesIds])).toEqual([['Almoço/Jantar', ['id-1', 'id-2', 'id-3']]]);
    expect(emUma.secoes.map((secao) => secao.id)).toEqual(['id-1', 'id-2', 'id-3']);

    // A primeira parte do cardápio não tem página de antes
    const primeira = aplicarTodos(emDuas, [{ tipo: 'definirPaginaDaParte', secaoId: 'id-1', novaPagina: false }], ctx);
    expect(paginas(primeira)).toEqual(paginas(emDuas));
  });

  it('a parte adicional não tem página: aparece na página Adicionais', () => {
    const ctx = contextoDeTeste(indice);
    const cardapio = aplicarTodos(
      almoco(ctx),
      [
        { tipo: 'adicionarSecao', blocoId: 'aj-canapes' },
        { tipo: 'marcarAdicional', secaoId: 'id-4', adicional: true },
      ],
      ctx,
    );
    expect(erroDe(cardapio, { tipo: 'definirPaginaDaParte', secaoId: 'id-4', novaPagina: true }, ctx)).toBe(
      'Uma parte adicional aparece na página Adicionais',
    );
    expect(erroDe(cardapio, { tipo: 'definirPaginaDaParte', secaoId: 'nao-existe', novaPagina: true }, ctx)).toBe('Parte do cardápio não encontrada');
  });

  it('a categoria sem título escolhido entra numa página nova, no fim, com o nome dela', () => {
    const ctx = contextoDeTeste(indice);
    const cardapio = aplicarTodos(almoco(ctx), [{ tipo: 'adicionarCategoria', momentoId: null, blocoId: 'aj-canapes', quantidade: 3 }], ctx);
    const nova = cardapio.secoes[3];
    expect(nova).toMatchObject({ titulo: 'Canapés', escolher: 3, origem: { tipo: 'bloco', blocoId: 'aj-canapes' } });
    expect(paginas(cardapio)).toEqual([
      ['Almoço/Jantar', ['id-1', 'id-2', 'id-3'], true],
      ['Canapés', [nova.id], true],
    ]);
    expect(erroDe(cardapio, { tipo: 'adicionarCategoria', momentoId: null, blocoId: 'aj-canapes', quantidade: 0 }, ctx)).toBe(
      'A quantidade de itens precisa ser um número inteiro, a partir de 1',
    );
  });
});

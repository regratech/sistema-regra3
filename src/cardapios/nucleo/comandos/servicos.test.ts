import { describe, expect, it } from 'vitest';
import { indiceGravado } from '@/cardapios/testes/catalogo-gravado';
import { CATALOGO_MINI } from '@/cardapios/testes/catalogo-mini';
import { aplicarTodos, contextoDeTeste, erroDe } from '@/cardapios/testes/comandos-apoio';
import { calcularCardapio } from '../calculo/cardapio';
import { indexarCatalogo } from '../catalogo';
import { criarCardapio } from '../criar-cardapio';
import { tipoDoCardapio } from '../formatos';
import { cardapioSchema, type Cardapio, type FormatoProprio } from '../modelo';
import { momentosDaProposta, titulosDaEstrutura } from '../proposta/momentos';
import { aplicarComando } from './aplicar';
import { prefixoDoServico, secaoDeServico } from './servicos';
import type { Comando, ContextoComando } from './tipos';

const indice = indexarCatalogo(CATALOGO_MINI);

/**
 * Os serviços de um modelo, na ordem do arquivo dele (como a tela manda em `ordem`), cada um com a família de formato
 * (pedido de 01/10/2026). O catálogo mini só tem a família Almoço/Jantar: os três serviços com formato a usam aqui, para
 * os formatos de teste servirem a eles; as Bebidas ficam sem família.
 */
const DO_MODELO = [
  { id: 'servico-coquetel-volante', nome: 'Coquetel volante', familia: 'almoco-jantar' },
  { id: 'servico-jantar', nome: 'Jantar', familia: 'almoco-jantar' },
  { id: 'servico-sobremesa', nome: 'Sobremesa', familia: 'almoco-jantar' },
  { id: 'servico-bebidas', nome: 'Bebidas', familia: null },
] as const;
const ORDEM = DO_MODELO.map((servico) => servico.id);

const usar = (nome: (typeof DO_MODELO)[number]['nome'], ligado = true): Comando => {
  const servico = DO_MODELO.find((um) => um.nome === nome);
  if (!servico) throw new Error(`serviço ${nome} não está no modelo de teste`);
  return { tipo: 'usarServico', servicoId: servico.id, nome: servico.nome, usar: ligado, ordem: ORDEM, familia: servico.familia };
};

const JANTAR_PREMIUM: FormatoProprio = {
  id: 'formato-jantar',
  servicoId: 'almoco-jantar',
  nome: 'Jantar Premium',
  partes: [
    { id: 'parte-1', nome: 'Entradas', quantidade: 2, blocosIds: ['aj-saladas-verdes'] },
    { id: 'parte-2', nome: 'Massas', quantidade: 1, blocosIds: ['aj-massas'] },
  ],
};

const SO_SOBREMESAS: FormatoProprio = {
  id: 'formato-doces',
  servicoId: 'almoco-jantar',
  nome: 'Doces da casa',
  partes: [{ id: 'parte-1', nome: 'Sobremesas', quantidade: 2, blocosIds: ['aj-sobremesas-volante'] }],
};

const formatoDe = (servicoId: string, formato: FormatoProprio): Comando => ({ tipo: 'escolherFormatoDoServico', servicoId, formato });

const vazio = () => criarCardapio({ id: 'c1', nome: 'Casamento', agora: '2026-09-30T12:00:00.000Z', convidados: 100 }, CATALOGO_MINI.regras);

/** Aplica um comando e devolve também os avisos dele. */
function aplicar(cardapio: Cardapio, comando: Comando, contexto: ContextoComando) {
  const resultado = aplicarComando(cardapio, comando, contexto);
  if (!resultado.ok) throw new Error(`${comando.tipo}: ${resultado.erro}`);
  return resultado;
}

const secaoDoGrupo = (cardapio: Cardapio, grupoId: string) => {
  const secao = cardapio.secoes.find((s) => s.origem.tipo === 'grupo' && s.origem.grupoId === grupoId);
  if (!secao) throw new Error(`parte do grupo ${grupoId} não está no cardápio`);
  return secao;
};

const momentoDe = (cardapio: Cardapio, id: string) => cardapio.proposta.momentos.find((momento) => momento.id === id);

/** Jantar com o Jantar Premium: id-1 Entradas e id-2 Massas. */
const comJantar = (contexto: ContextoComando) => aplicarTodos(vazio(), [usar('Jantar'), formatoDe('servico-jantar', JANTAR_PREMIUM)], contexto);

describe('usarServico', () => {
  it('o serviço entra na ordem do modelo (não na dos cliques), sem formato, com a família dele, e ganha o título dele: um momento com o mesmo id, numa página própria', () => {
    const cardapio = aplicarTodos(vazio(), [usar('Sobremesa'), usar('Coquetel volante'), usar('Jantar'), usar('Bebidas')], contextoDeTeste(indice));
    expect(cardapio.servicos).toEqual([
      { id: 'servico-coquetel-volante', nome: 'Coquetel volante', familia: 'almoco-jantar', formatoId: null, formatoNome: '', grupos: [] },
      { id: 'servico-jantar', nome: 'Jantar', familia: 'almoco-jantar', formatoId: null, formatoNome: '', grupos: [] },
      { id: 'servico-sobremesa', nome: 'Sobremesa', familia: 'almoco-jantar', formatoId: null, formatoNome: '', grupos: [] },
      { id: 'servico-bebidas', nome: 'Bebidas', familia: null, formatoId: null, formatoNome: '', grupos: [] },
    ]);
    expect(cardapio.secoes).toEqual([]);
    // Os títulos ficam gravados na ordem em que os serviços foram marcados; quem os mostra põe na ordem dos serviços.
    // Cada serviço é uma página do cardápio (pedido de 02/10/2026: o passo Estrutura saiu)
    expect(cardapio.proposta.momentos.map((momento) => [momento.id, momento.titulo, momento.secoesIds, momento.paginaPropria])).toEqual([
      ['servico-sobremesa', 'Sobremesa', [], true],
      ['servico-coquetel-volante', 'Coquetel volante', [], true],
      ['servico-jantar', 'Jantar', [], true],
      ['servico-bebidas', 'Bebidas', [], true],
    ]);
    expect(cardapioSchema.safeParse(cardapio).success).toBe(true);
    // Nada disso mexe no serviço da base nem no formato único dos cardápios de antes
    expect(cardapio).toMatchObject({ servicoId: null, tipoId: null, formatoProprio: null });
  });

  it('sem a ordem do modelo (ou fora dela), o serviço entra no fim, depois dos que estão na ordem', () => {
    const ctx = contextoDeTeste(indice);
    const semOrdem = aplicarTodos(
      vazio(),
      [
        { tipo: 'usarServico', servicoId: 'servico-b', nome: 'B', usar: true },
        { tipo: 'usarServico', servicoId: 'servico-a', nome: 'A', usar: true },
      ],
      ctx,
    );
    expect(semOrdem.servicos.map((servico) => servico.id)).toEqual(['servico-b', 'servico-a']);
    // O serviço de outro modelo (fora da ordem) fica depois dos do modelo de agora
    const comOutro = aplicarTodos(semOrdem, [usar('Jantar'), usar('Coquetel volante')], ctx);
    expect(comOutro.servicos.map((servico) => servico.id)).toEqual(['servico-coquetel-volante', 'servico-jantar', 'servico-b', 'servico-a']);
  });

  it('usar de novo o serviço já usado não muda nada; o nome é obrigatório; deixar de usar o que não está no cardápio não faz nada', () => {
    const ctx = contextoDeTeste(indice);
    const cardapio = comJantar(ctx);
    const deNovo = aplicar(cardapio, { ...usar('Jantar'), nome: 'Outro nome' } as Comando, ctx);
    expect(deNovo.cardapio.servicos).toEqual(cardapio.servicos);
    expect(deNovo.cardapio.secoes).toEqual(cardapio.secoes);
    expect(deNovo.avisos).toEqual([]);
    expect(erroDe(cardapio, { tipo: 'usarServico', servicoId: 'servico-novo', nome: '  ', usar: true }, ctx)).toBe('Dê um nome ao serviço');
    const semEle = aplicar(cardapio, usar('Bebidas', false), ctx);
    expect(semEle.cardapio.servicos).toEqual(cardapio.servicos);
    expect(semEle.avisos).toEqual([]);
  });

  it('deixar de usar tira as partes do serviço e avisa dos itens retirados; o título fica guardado com os textos e as fotos', () => {
    const ctx = contextoDeTeste(indice);
    const montado = aplicarTodos(
      comJantar(ctx),
      [
        usar('Sobremesa'),
        formatoDe('servico-sobremesa', SO_SOBREMESAS),
        { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' },
        { tipo: 'adicionarItem', secaoId: 'id-2', produtoId: 'aj-206' },
        { tipo: 'adicionarItem', secaoId: 'id-3', produtoId: 'aj-268' },
        { tipo: 'definirMomento', momentoId: 'servico-jantar', campo: 'descricao', valor: 'Servido à francesa' },
        { tipo: 'definirFotoMomento', momentoId: 'servico-jantar', posicao: 0, arquivo: 'jantar.png' },
        { tipo: 'definirPaginaPropria', momentoId: 'servico-jantar', propria: true },
      ],
      ctx,
    );
    expect(montado.secoes.map((secao) => secao.titulo)).toEqual(['Entradas', 'Massas', 'Sobremesas']);

    const { cardapio, avisos } = aplicar(montado, usar('Jantar', false), ctx);
    expect(avisos).toEqual(['Jantar: 2 itens retirados']);
    expect(cardapio.servicos.map((servico) => servico.id)).toEqual(['servico-sobremesa']);
    // Só as partes do Jantar saem; as do outro serviço ficam, com os itens
    expect(cardapio.secoes.map((secao) => [secao.titulo, secao.itens.length])).toEqual([['Sobremesas', 1]]);
    expect(momentoDe(cardapio, 'servico-jantar')).toMatchObject({
      titulo: 'Jantar',
      descricao: 'Servido à francesa',
      fotos: ['jantar.png'],
      paginaPropria: true,
      secoesIds: [],
    });
    // Fora do cardápio, o serviço não aparece na Estrutura nem na proposta
    expect(titulosDaEstrutura(cardapio, indice).map((titulo) => titulo.id)).toEqual(['servico-sobremesa']);
    expect(momentosDaProposta(cardapio, indice).map((momento) => momento.id)).toEqual(['servico-sobremesa']);
    expect(tipoDoCardapio(cardapio, indice)?.grupos.map((grupo) => grupo.id)).toEqual(['servico-sobremesa--parte-1']);
    expect(cardapioSchema.safeParse(cardapio).success).toBe(true);
  });

  it('sem itens nas partes, deixar de usar não avisa', () => {
    const ctx = contextoDeTeste(indice);
    const { cardapio, avisos } = aplicar(comJantar(ctx), usar('Jantar', false), ctx);
    expect(avisos).toEqual([]);
    expect(cardapio.secoes).toEqual([]);
    expect(cardapio.servicos).toEqual([]);
  });

  it('usado de novo, o serviço volta com o título de antes (textos e fotos), sem formato e sem as partes', () => {
    const ctx = contextoDeTeste(indice);
    const montado = aplicarTodos(
      comJantar(ctx),
      [
        { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' },
        { tipo: 'definirMomento', momentoId: 'servico-jantar', campo: 'titulo', valor: 'Jantar de gala' },
        { tipo: 'definirMomento', momentoId: 'servico-jantar', campo: 'descricao', valor: 'Servido à francesa' },
        { tipo: 'definirFotoMomento', momentoId: 'servico-jantar', posicao: 0, arquivo: 'jantar.png' },
        usar('Jantar', false),
        usar('Jantar'),
      ],
      ctx,
    );
    expect(montado.servicos).toEqual([{ id: 'servico-jantar', nome: 'Jantar', familia: 'almoco-jantar', formatoId: null, formatoNome: '', grupos: [] }]);
    expect(montado.secoes).toEqual([]);
    // Um título só, o de antes, de novo numa página própria
    expect(montado.proposta.momentos.filter((momento) => momento.id === 'servico-jantar')).toHaveLength(1);
    expect(momentoDe(montado, 'servico-jantar')?.paginaPropria).toBe(true);
    expect(titulosDaEstrutura(montado, indice).map((titulo) => [titulo.id, titulo.titulo, titulo.descricao, titulo.fotos, titulo.secoesIds])).toEqual([
      ['servico-jantar', 'Jantar de gala', 'Servido à francesa', ['jantar.png'], []],
    ]);
    // Escolhido o formato de novo, as partes voltam vazias, dentro do mesmo título
    const comFormato = aplicarTodos(montado, [formatoDe('servico-jantar', JANTAR_PREMIUM)], ctx);
    expect(comFormato.secoes.map((secao) => [secao.titulo, secao.itens.length])).toEqual([
      ['Entradas', 0],
      ['Massas', 0],
    ]);
    expect(momentoDe(comFormato, 'servico-jantar')).toMatchObject({ titulo: 'Jantar de gala', descricao: 'Servido à francesa', fotos: ['jantar.png'] });
    expect(momentoDe(comFormato, 'servico-jantar')?.secoesIds).toEqual(comFormato.secoes.map((secao) => secao.id));
  });

  it('as categorias acrescentadas à mão no título do serviço saem junto com ele', () => {
    const ctx = contextoDeTeste(indice);
    const montado = aplicarTodos(
      comJantar(ctx),
      [
        { tipo: 'adicionarCategoria', momentoId: 'servico-jantar', blocoId: 'aj-sobremesas-volante', quantidade: 1 },
        { tipo: 'adicionarItem', secaoId: 'id-3', produtoId: 'aj-268' },
      ],
      ctx,
    );
    expect(momentoDe(montado, 'servico-jantar')?.secoesIds).toEqual(['id-1', 'id-2', 'id-3']);
    const { cardapio, avisos } = aplicar(montado, usar('Jantar', false), ctx);
    expect(avisos).toEqual(['Jantar: 1 item retirado']);
    expect(cardapio.secoes).toEqual([]);
  });
});

describe('escolherFormatoDoServico', () => {
  it('as partes do formato viram as partes do título do serviço, com o id do serviço na frente do id do grupo', () => {
    const cardapio = comJantar(contextoDeTeste(indice));
    expect(cardapio.secoes).toEqual([
      { id: 'id-1', origem: { tipo: 'grupo', grupoId: 'servico-jantar--parte-1' }, titulo: 'Entradas', adicional: false, itens: [] },
      { id: 'id-2', origem: { tipo: 'grupo', grupoId: 'servico-jantar--parte-2' }, titulo: 'Massas', adicional: false, itens: [] },
    ]);
    expect(momentoDe(cardapio, 'servico-jantar')?.secoesIds).toEqual(['id-1', 'id-2']);
    expect(cardapio.servicos).toEqual([
      {
        id: 'servico-jantar',
        nome: 'Jantar',
        familia: 'almoco-jantar',
        formatoId: 'formato-jantar',
        formatoNome: 'Jantar Premium',
        grupos: [
          { id: 'servico-jantar--parte-1', rotulo: 'Entradas', quantidade: 2, fontes: [{ tipo: 'bloco', blocoId: 'aj-saladas-verdes' }], faltantes: [] },
          { id: 'servico-jantar--parte-2', rotulo: 'Massas', quantidade: 1, fontes: [{ tipo: 'bloco', blocoId: 'aj-massas' }], faltantes: [] },
        ],
      },
    ]);
    expect(prefixoDoServico('servico-jantar')).toBe('servico-jantar--');
    expect(cardapio.secoes.every((secao) => secaoDeServico(cardapio, secao))).toBe(true);
    // O formato único dos cardápios de antes continua vazio: o formato é do serviço
    expect(cardapio).toMatchObject({ servicoId: null, tipoId: null, formatoProprio: null });
    expect(cardapioSchema.safeParse(cardapio).success).toBe(true);
  });

  it('o cálculo cobra a quantidade de cada parte do formato, e a parte só aceita os produtos das categorias dela', () => {
    const ctx = contextoDeTeste(indice);
    const cardapio = aplicarTodos(comJantar(ctx), [{ tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' }], ctx);
    const [entradas, massas] = calcularCardapio(cardapio, indice).secoes;
    expect(entradas.escolhas).toEqual([expect.objectContaining({ esperado: 2, escolhidos: 1 })]);
    expect(entradas.avisos).toContainEqual(expect.objectContaining({ tipo: 'escolha', esperado: 2, escolhidos: 1 }));
    expect(entradas.avisos).not.toContainEqual(expect.objectContaining({ tipo: 'origemInexistente' }));
    expect(massas.escolhas).toEqual([expect.objectContaining({ esperado: 1, escolhidos: 0 })]);

    expect(erroDe(cardapio, { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-206' }, ctx)).toBe('Penne não faz parte de Entradas');
    const completo = aplicarTodos(
      cardapio,
      [
        { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-144' },
        { tipo: 'adicionarItem', secaoId: 'id-2', produtoId: 'aj-206' },
      ],
      ctx,
    );
    const calculado = calcularCardapio(completo, indice);
    expect(calculado.secoes.map((secao) => secao.escolhas.map((escolha) => [escolha.esperado, escolha.escolhidos]))).toEqual([[[2, 2]], [[1, 1]]]);
    expect(calculado.secoes.flatMap((secao) => secao.avisos.filter((aviso) => aviso.tipo === 'escolha'))).toEqual([]);
  });

  it('o mesmo formato serve a dois serviços: cada um com as partes dele, sem os ids se repetirem, e os itens não se misturam', () => {
    const ctx = contextoDeTeste(indice);
    const cardapio = aplicarTodos(
      vazio(),
      [
        usar('Coquetel volante'),
        usar('Jantar'),
        formatoDe('servico-coquetel-volante', JANTAR_PREMIUM),
        formatoDe('servico-jantar', JANTAR_PREMIUM),
        { tipo: 'adicionarItem', secaoId: 'id-3', produtoId: 'aj-141' },
      ],
      ctx,
    );
    expect(cardapio.secoes.map((secao) => [secao.id, secao.origem.tipo === 'grupo' && secao.origem.grupoId, secao.itens.length])).toEqual([
      ['id-1', 'servico-coquetel-volante--parte-1', 0],
      ['id-2', 'servico-coquetel-volante--parte-2', 0],
      ['id-3', 'servico-jantar--parte-1', 1],
      ['id-4', 'servico-jantar--parte-2', 0],
    ]);
    const grupos = tipoDoCardapio(cardapio, indice)?.grupos.map((grupo) => grupo.id) ?? [];
    expect(grupos).toHaveLength(4);
    expect(new Set(grupos).size).toBe(4);
    expect(cardapio.servicos.map((servico) => [servico.id, servico.formatoId])).toEqual([
      ['servico-coquetel-volante', 'formato-jantar'],
      ['servico-jantar', 'formato-jantar'],
    ]);
    expect(momentoDe(cardapio, 'servico-coquetel-volante')?.secoesIds).toEqual(['id-1', 'id-2']);
    expect(momentoDe(cardapio, 'servico-jantar')?.secoesIds).toEqual(['id-3', 'id-4']);
    // Cada parte conta só os itens dela
    expect(calcularCardapio(cardapio, indice).secoes.map((secao) => secao.escolhas[0]?.escolhidos)).toEqual([0, 0, 1, 0]);
  });

  it('escolher de novo o mesmo formato guarda os itens e os nomes dados às partes, sem avisos', () => {
    const ctx = contextoDeTeste(indice);
    const comItens = aplicarTodos(
      comJantar(ctx),
      [
        { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' },
        { tipo: 'adicionarItem', secaoId: 'id-2', produtoId: 'aj-206' },
        { tipo: 'renomearSecao', secaoId: 'id-2', titulo: 'Massas artesanais' },
      ],
      ctx,
    );
    const { cardapio, avisos } = aplicar(comItens, formatoDe('servico-jantar', JANTAR_PREMIUM), ctx);
    expect(avisos).toEqual([]);
    expect(cardapio.secoes).toEqual(comItens.secoes);
    expect(cardapio.servicos).toEqual(comItens.servicos);
    expect(momentoDe(cardapio, 'servico-jantar')?.secoesIds).toEqual(['id-1', 'id-2']);
  });

  it('a versão nova do formato: as partes que continuam guardam os itens, as que saíram avisam dos itens retirados, as novas entram vazias', () => {
    const ctx = contextoDeTeste(indice);
    const comItens = aplicarTodos(
      comJantar(ctx),
      [
        { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' },
        { tipo: 'adicionarItem', secaoId: 'id-2', produtoId: 'aj-206' },
      ],
      ctx,
    );
    const nova: FormatoProprio = {
      ...JANTAR_PREMIUM,
      partes: [{ ...JANTAR_PREMIUM.partes[0], quantidade: 3 }, { id: 'parte-3', nome: 'Sobremesas', quantidade: null, blocosIds: ['aj-sobremesas-volante'] }],
    };
    const { cardapio, avisos } = aplicar(comItens, formatoDe('servico-jantar', nova), ctx);
    expect(avisos).toEqual(['Massas não faz parte do Jantar Premium: 1 item retirado']);
    expect(cardapio.secoes.map((secao) => [secao.id, secao.titulo, secao.itens.length])).toEqual([
      ['id-1', 'Entradas', 1],
      [expect.any(String), 'Sobremesas', 0],
    ]);
    expect(momentoDe(cardapio, 'servico-jantar')?.secoesIds).toEqual(cardapio.secoes.map((secao) => secao.id));
    expect(cardapio.servicos[0].grupos.map((grupo) => [grupo.id, grupo.quantidade])).toEqual([
      ['servico-jantar--parte-1', 3],
      ['servico-jantar--parte-3', null],
    ]);
    // A quantidade nova já é a cobrada
    expect(calcularCardapio(cardapio, indice).secoes[0].escolhas).toEqual([expect.objectContaining({ esperado: 3, escolhidos: 1 })]);
  });

  it('trocar o formato do serviço por outro avisa dos itens que saem e não mexe nos outros serviços', () => {
    const ctx = contextoDeTeste(indice);
    const montado = aplicarTodos(
      comJantar(ctx),
      [
        usar('Sobremesa'),
        formatoDe('servico-sobremesa', SO_SOBREMESAS),
        { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' },
        { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-144' },
        { tipo: 'adicionarItem', secaoId: 'id-3', produtoId: 'aj-268' },
      ],
      ctx,
    );
    const outro: FormatoProprio = { id: 'formato-leve', servicoId: 'almoco-jantar', nome: 'Jantar leve', partes: [{ id: 'parte-9', nome: 'Guarnições', quantidade: 1, blocosIds: ['aj-guarnicao'] }] };
    const { cardapio, avisos } = aplicar(montado, formatoDe('servico-jantar', outro), ctx);
    expect(avisos).toEqual(['Entradas não faz parte do Jantar leve: 2 itens retirados']);
    // As partes novas ficam no lugar das de antes: antes das do serviço seguinte
    expect(cardapio.secoes.map((secao) => [secao.titulo, secao.itens.length])).toEqual([
      ['Guarnições', 0],
      ['Sobremesas', 1],
    ]);
    expect(cardapio.servicos.map((servico) => [servico.id, servico.formatoId, servico.formatoNome])).toEqual([
      ['servico-jantar', 'formato-leve', 'Jantar leve'],
      ['servico-sobremesa', 'formato-doces', 'Doces da casa'],
    ]);
    expect(momentoDe(cardapio, 'servico-jantar')?.secoesIds).toEqual([cardapio.secoes[0].id]);
    expect(momentoDe(cardapio, 'servico-sobremesa')?.secoesIds).toEqual(['id-3']);
  });

  it('as categorias acrescentadas à mão no título do serviço ficam, depois das partes do formato, com os itens', () => {
    const ctx = contextoDeTeste(indice);
    const montado = aplicarTodos(
      comJantar(ctx),
      [
        { tipo: 'adicionarCategoria', momentoId: 'servico-jantar', blocoId: 'aj-sobremesas-volante', quantidade: 1 },
        { tipo: 'adicionarItem', secaoId: 'id-3', produtoId: 'aj-268' },
      ],
      ctx,
    );
    expect(montado.secoes.map((secao) => [secao.id, secao.titulo, secao.origem.tipo])).toEqual([
      ['id-1', 'Entradas', 'grupo'],
      ['id-2', 'Massas', 'grupo'],
      ['id-3', 'Sobremesas volante', 'bloco'],
    ]);
    const outro: FormatoProprio = { id: 'formato-leve', servicoId: 'almoco-jantar', nome: 'Jantar leve', partes: [{ id: 'parte-9', nome: 'Guarnições', quantidade: 1, blocosIds: ['aj-guarnicao'] }] };
    for (const formato of [JANTAR_PREMIUM, outro]) {
      const { cardapio, avisos } = aplicar(montado, formatoDe('servico-jantar', formato), ctx);
      expect(avisos).toEqual([]);
      const manual = cardapio.secoes.find((secao) => secao.id === 'id-3');
      expect(manual).toMatchObject({ titulo: 'Sobremesas volante', escolher: 1, itens: [expect.objectContaining({ produtoId: 'aj-268' })] });
      expect(momentoDe(cardapio, 'servico-jantar')?.secoesIds.at(-1)).toBe('id-3');
      expect(momentoDe(cardapio, 'servico-jantar')?.secoesIds).toHaveLength(formato.partes.length + 1);
      expect(titulosDaEstrutura(cardapio, indice).map((titulo) => [titulo.id, titulo.secoesIds.length])).toEqual([['servico-jantar', formato.partes.length + 1]]);
    }
  });

  it('as partes do primeiro serviço entram na frente, mesmo quando o serviço de depois recebe o formato primeiro', () => {
    const ctx = contextoDeTeste(indice);
    const cardapio = aplicarTodos(
      vazio(),
      [usar('Sobremesa'), usar('Jantar'), formatoDe('servico-sobremesa', SO_SOBREMESAS), formatoDe('servico-jantar', JANTAR_PREMIUM)],
      ctx,
    );
    expect(cardapio.secoes.map((secao) => secao.titulo)).toEqual(['Entradas', 'Massas', 'Sobremesas']);
    // Um serviço marcado depois, que vem antes na ordem do modelo, também entra na frente
    const comCoquetel = aplicarTodos(cardapio, [usar('Coquetel volante'), formatoDe('servico-coquetel-volante', SO_SOBREMESAS)], ctx);
    expect(comCoquetel.secoes.map((secao) => secao.origem.tipo === 'grupo' && secao.origem.grupoId)).toEqual([
      'servico-coquetel-volante--parte-1',
      'servico-jantar--parte-1',
      'servico-jantar--parte-2',
      'servico-sobremesa--parte-1',
    ]);
  });

  it('as partes de um serviço entram depois das partes dos serviços que vêm antes dele', () => {
    const ctx = contextoDeTeste(indice);
    const cardapio = aplicarTodos(
      vazio(),
      [
        usar('Coquetel volante'),
        usar('Jantar'),
        usar('Sobremesa'),
        formatoDe('servico-coquetel-volante', SO_SOBREMESAS),
        formatoDe('servico-sobremesa', SO_SOBREMESAS),
        formatoDe('servico-jantar', JANTAR_PREMIUM),
      ],
      ctx,
    );
    expect(cardapio.secoes.map((secao) => secao.origem.tipo === 'grupo' && secao.origem.grupoId)).toEqual([
      'servico-coquetel-volante--parte-1',
      'servico-jantar--parte-1',
      'servico-jantar--parte-2',
      'servico-sobremesa--parte-1',
    ]);
  });

  it('na Estrutura e na proposta, os títulos seguem a ordem dos serviços, seja qual for a ordem em que os formatos foram escolhidos', () => {
    const ctx = contextoDeTeste(indice);
    const cardapio = aplicarTodos(
      vazio(),
      [
        usar('Sobremesa'),
        usar('Jantar'),
        usar('Coquetel volante'),
        formatoDe('servico-sobremesa', SO_SOBREMESAS),
        formatoDe('servico-jantar', JANTAR_PREMIUM),
      ],
      ctx,
    );
    expect(titulosDaEstrutura(cardapio, indice).map((titulo) => [titulo.id, titulo.secoesIds.length])).toEqual([
      ['servico-coquetel-volante', 0],
      ['servico-jantar', 2],
      ['servico-sobremesa', 1],
    ]);
    expect(momentosDaProposta(cardapio, indice).map((momento) => momento.id)).toEqual(['servico-jantar', 'servico-sobremesa']);
  });

  it('recusa o serviço que não está no cardápio e o formato com categoria que saiu da base; o cardápio não muda', () => {
    const ctx = contextoDeTeste(indice);
    const cardapio = aplicarTodos(vazio(), [usar('Jantar')], ctx);
    expect(erroDe(cardapio, formatoDe('servico-sobremesa', JANTAR_PREMIUM), ctx)).toBe('Serviço não encontrado neste cardápio');
    const semBloco: FormatoProprio = { ...JANTAR_PREMIUM, partes: [{ ...JANTAR_PREMIUM.partes[0], blocosIds: ['aj-nao-existe'] }] };
    expect(erroDe(cardapio, formatoDe('servico-jantar', semBloco), ctx)).toBe('Jantar Premium: bloco aj-nao-existe não encontrado na base');
    expect(cardapio.servicos[0]).toMatchObject({ formatoId: null, grupos: [] });
  });

  describe('família de formato (pedido de 01/10/2026): o formato só serve ao serviço da família dele', () => {
    const gravado = indiceGravado();
    const base = () => criarCardapio({ id: 'c1', nome: 'Casamento', agora: '2026-09-30T12:00:00.000Z', convidados: 100 }, gravado.catalogo.regras);
    const COFFEE: Comando = { tipo: 'usarServico', servicoId: 'servico-coffee', nome: 'Coffee break da manhã', usar: true, familia: 'coffee-break' };
    const DO_COFFEE: FormatoProprio = {
      id: 'formato-coffee',
      servicoId: 'coffee-break',
      nome: 'Coffee leve',
      partes: [{ id: 'parte-1', nome: 'Salgados', quantidade: 1, blocosIds: ['cb-salgados-quentes'] }],
    };

    it('o formato da equipe de outra família é recusado, com o nome do serviço da base, e o cardápio não muda', () => {
      const ctx = contextoDeTeste(gravado);
      const cardapio = aplicarTodos(base(), [COFFEE], ctx);
      expect(erroDe(cardapio, formatoDe('servico-coffee', JANTAR_PREMIUM), ctx)).toBe('Este formato é de Almoço/Jantar e não serve para Coffee break da manhã');
      expect(cardapio.servicos[0]).toMatchObject({ familia: 'coffee-break', formatoId: null, grupos: [] });
      expect(cardapio.secoes).toEqual([]);
      // O formato da família dele entra
      const comFormato = aplicarTodos(cardapio, [formatoDe('servico-coffee', DO_COFFEE)], ctx);
      expect(comFormato.servicos[0]).toMatchObject({ formatoId: 'formato-coffee', formatoNome: 'Coffee leve' });
      expect(comFormato.secoes.map((secao) => secao.titulo)).toEqual(['Salgados']);
    });

    it('o formato da Regra 3 de outra família também é recusado', () => {
      const ctx = contextoDeTeste(gravado);
      const cardapio = aplicarTodos(base(), [COFFEE, usar('Jantar')], ctx);
      expect(erroDe(cardapio, { tipo: 'escolherTipoDoServico', servicoId: 'servico-coffee', tipoId: 'almoco-jantar-tipo-2' }, ctx)).toBe(
        'Este formato é de Almoço/Jantar e não serve para Coffee break da manhã',
      );
      expect(erroDe(cardapio, { tipo: 'escolherTipoDoServico', servicoId: 'servico-jantar', tipoId: 'coffee-break-tipo-1' }, ctx)).toBe(
        'Este formato é de Coffee break / Welcome coffee e não serve para Jantar',
      );
      // Da família certa, entra
      expect(erroDe(cardapio, { tipo: 'escolherTipoDoServico', servicoId: 'servico-coffee', tipoId: 'coffee-break-tipo-1' }, ctx)).toBeNull();
      expect(erroDe(cardapio, { tipo: 'escolherTipoDoServico', servicoId: 'servico-jantar', tipoId: 'almoco-jantar-tipo-2' }, ctx)).toBeNull();
    });

    it('o serviço sem família (Bebidas) não recebe formato nenhum', () => {
      const ctx = contextoDeTeste(indice);
      const cardapio = aplicarTodos(vazio(), [usar('Bebidas')], ctx);
      expect(cardapio.servicos[0].familia).toBeNull();
      expect(erroDe(cardapio, formatoDe('servico-bebidas', JANTAR_PREMIUM), ctx)).toBe('Este formato é de Almoço/Jantar e não serve para Bebidas');
      expect(erroDe(cardapio, { tipo: 'escolherTipoDoServico', servicoId: 'servico-bebidas', tipoId: 'almoco-jantar-tipo-2' }, ctx)).toBe(
        'Este formato é de Almoço/Jantar e não serve para Bebidas',
      );
      // As categorias dele se acrescentam à mão
      const comCategoria = aplicarTodos(cardapio, [{ tipo: 'adicionarCategoria', momentoId: 'servico-bebidas', blocoId: 'aj-sobremesas-volante', quantidade: 1 }], ctx);
      expect(momentoDe(comCategoria, 'servico-bebidas')?.secoesIds).toHaveLength(1);
    });

    it('a família de um serviço da base que não está no catálogo aparece pelo id na recusa', () => {
      const ctx = contextoDeTeste(indice);
      const cardapio = aplicarTodos(vazio(), [usar('Jantar')], ctx);
      const deOutra: FormatoProprio = { ...JANTAR_PREMIUM, servicoId: 'familia-que-saiu' };
      expect(erroDe(cardapio, formatoDe('servico-jantar', deOutra), ctx)).toBe('Este formato é de familia-que-saiu e não serve para Jantar');
    });

    it('o serviço gravado antes do campo (sem família) é lido sem família e não recebe formato até ganhar uma', () => {
      const ctx = contextoDeTeste(indice);
      const { familia: _familia, ...semFamilia } = aplicarTodos(vazio(), [usar('Jantar')], ctx).servicos[0];
      const lido = cardapioSchema.parse({ ...vazio(), servicos: [semFamilia] });
      expect(lido.servicos[0].familia).toBeNull();
      expect(erroDe(lido, formatoDe('servico-jantar', JANTAR_PREMIUM), ctx)).toBe('Este formato é de Almoço/Jantar e não serve para Jantar');
    });
  });

  describe('cada serviço é uma página do cardápio (pedido de 02/10/2026)', () => {
    it('usar o serviço marca a página própria do título dele, também quando ele volta depois de a página ter sido desmarcada', () => {
      const ctx = contextoDeTeste(indice);
      const usado = aplicarTodos(vazio(), [usar('Jantar')], ctx);
      expect(momentoDe(usado, 'servico-jantar')?.paginaPropria).toBe(true);
      const desmarcado = aplicarTodos(usado, [{ tipo: 'definirPaginaPropria', momentoId: 'servico-jantar', propria: false }], ctx);
      expect(momentoDe(desmarcado, 'servico-jantar')?.paginaPropria).toBe(false);
      // Deixar de usar não mexe no título; usar de novo volta a marcar a página própria
      const semEle = aplicarTodos(desmarcado, [usar('Jantar', false)], ctx);
      expect(momentoDe(semEle, 'servico-jantar')?.paginaPropria).toBe(false);
      const deVolta = aplicarTodos(semEle, [usar('Jantar')], ctx);
      expect(momentoDe(deVolta, 'servico-jantar')?.paginaPropria).toBe(true);
      // Escolher o formato também garante a página própria
      const comFormato = aplicarTodos(desmarcado, [formatoDe('servico-jantar', JANTAR_PREMIUM)], ctx);
      expect(momentoDe(comFormato, 'servico-jantar')?.paginaPropria).toBe(true);
    });
  });

  it('o cardápio guarda a cópia do formato: mudar o formato guardado depois não muda o cardápio', () => {
    const ctx = contextoDeTeste(indice);
    const formato = structuredClone(JANTAR_PREMIUM);
    const cardapio = aplicarTodos(vazio(), [usar('Jantar'), formatoDe('servico-jantar', formato)], ctx);
    formato.nome = 'Outro nome';
    formato.partes[0].quantidade = 9;
    formato.partes[0].blocosIds.push('aj-massas');
    expect(cardapio.servicos[0].formatoNome).toBe('Jantar Premium');
    expect(cardapio.servicos[0].grupos[0]).toMatchObject({ quantidade: 2, fontes: [{ tipo: 'bloco', blocoId: 'aj-saladas-verdes' }] });
  });
});

describe('escolherTipoDoServico', () => {
  it('o formato da Regra 3 vira as partes do serviço, com os títulos e as quantidades do tipo', () => {
    const ctx = contextoDeTeste(indice);
    const cardapio = aplicarTodos(vazio(), [usar('Jantar'), { tipo: 'escolherTipoDoServico', servicoId: 'servico-jantar', tipoId: 'almoco-jantar-tipo-2' }], ctx);
    expect(cardapio.secoes.map((secao) => [secao.titulo, secao.origem])).toEqual([
      ['2 entradas', { tipo: 'grupo', grupoId: 'servico-jantar--entrada' }],
      ['1 massa', { tipo: 'grupo', grupoId: 'servico-jantar--massa' }],
      ['+ toppings (molho de salada, parmesão, farofa)', { tipo: 'grupo', grupoId: 'servico-jantar--toppings' }],
    ]);
    expect(cardapio.servicos[0]).toMatchObject({ formatoId: 'almoco-jantar-tipo-2', formatoNome: 'Tipo 2' });
    expect(cardapio.servicos[0].grupos.map((grupo) => [grupo.id, grupo.quantidade, grupo.faltantes])).toEqual([
      ['servico-jantar--entrada', 2, []],
      ['servico-jantar--massa', 1, []],
      ['servico-jantar--toppings', null, ['parmesão']],
    ]);
    expect(cardapio).toMatchObject({ servicoId: null, tipoId: null });
    expect(momentoDe(cardapio, 'servico-jantar')?.secoesIds).toEqual(['id-1', 'id-2', 'id-3']);
    expect(calcularCardapio(cardapio, indice).secoes[0].escolhas).toEqual([expect.objectContaining({ esperado: 2, escolhidos: 0 })]);
    // A parte aceita o produto da fonte dela (lista de produtos do tipo)
    expect(erroDe(cardapio, { tipo: 'adicionarItem', secaoId: 'id-3', produtoId: 'aj-188' }, ctx)).toBeNull();
  });

  it('recusa o formato que não está na base e o serviço que não está no cardápio', () => {
    const ctx = contextoDeTeste(indice);
    const cardapio = aplicarTodos(vazio(), [usar('Jantar')], ctx);
    expect(erroDe(cardapio, { tipo: 'escolherTipoDoServico', servicoId: 'servico-jantar', tipoId: 'tipo-que-saiu' }, ctx)).toBe('Formato não encontrado');
    expect(erroDe(cardapio, { tipo: 'escolherTipoDoServico', servicoId: 'servico-bebidas', tipoId: 'almoco-jantar-tipo-2' }, ctx)).toBe(
      'Serviço não encontrado neste cardápio',
    );
  });

  it('trocar o formato da equipe por um da Regra 3 (e de volta) avisa dos itens que saem', () => {
    const ctx = contextoDeTeste(indice);
    const comItem = aplicarTodos(comJantar(ctx), [{ tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' }], ctx);
    const doTipo = aplicar(comItem, { tipo: 'escolherTipoDoServico', servicoId: 'servico-jantar', tipoId: 'almoco-jantar-tipo-2' }, ctx);
    expect(doTipo.avisos).toEqual(['Entradas não faz parte do Tipo 2: 1 item retirado']);
    expect(doTipo.cardapio.secoes.map((secao) => secao.itens.length)).toEqual([0, 0, 0]);
    expect(doTipo.cardapio.servicos[0]).toMatchObject({ formatoId: 'almoco-jantar-tipo-2', formatoNome: 'Tipo 2' });
  });

  it('na base gravada, o grupo que deriva de outro (o molho da massa) aponta para o grupo do mesmo serviço, com os títulos da base', () => {
    const gravado = indiceGravado();
    const ctx = contextoDeTeste(gravado);
    const base = criarCardapio({ id: 'c1', nome: 'Casamento', agora: '2026-09-30T12:00:00.000Z', convidados: 100 }, gravado.catalogo.regras);
    const cardapio = aplicarTodos(
      base,
      [usar('Jantar'), usar('Sobremesa'), { tipo: 'escolherTipoDoServico', servicoId: 'servico-jantar', tipoId: 'almoco-jantar-tipo-2' }],
      ctx,
    );
    // Os mesmos títulos que o formato dá ao cardápio de antes (com o serviço da base)
    expect(cardapio.secoes.map((secao) => secao.titulo)).toEqual(['Entradas', 'Acompanhamentos', 'Massa', 'Molho da massa', 'Proteínas', 'Toppings']);
    const grupos = cardapio.servicos[0].grupos;
    expect(grupos.every((grupo) => grupo.id.startsWith('servico-jantar--'))).toBe(true);
    const derivados = grupos.filter((grupo) => grupo.derivadoDe !== undefined);
    expect(derivados.length).toBeGreaterThan(0);
    for (const grupo of derivados) expect(grupos.map((outro) => outro.id)).toContain(grupo.derivadoDe);
    // O cálculo acha o grupo de cada parte: nenhuma fica sem origem
    const calculado = calcularCardapio(cardapio, gravado);
    expect(calculado.secoes.flatMap((secao) => secao.avisos.filter((aviso) => aviso.tipo === 'origemInexistente'))).toEqual([]);
    expect(calculado.secoes[0].escolhas).toEqual([expect.objectContaining({ esperado: 2, escolhidos: 0 })]);
  });
});

describe('os serviços do modelo junto com o formato único dos cardápios de antes', () => {
  /** Cardápio de antes: Almoço/Jantar Tipo 2 (id-1 entrada, id-2 massa, id-3 toppings), com um item. */
  const deAntes = (ctx: ContextoComando) =>
    aplicarTodos(
      vazio(),
      [
        { tipo: 'escolherServico', servicoId: 'almoco-jantar' },
        { tipo: 'escolherTipo', tipoId: 'almoco-jantar-tipo-2' },
        { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' },
      ],
      ctx,
    );

  it('o tipo do cardápio junta os grupos do formato único e os dos serviços', () => {
    const ctx = contextoDeTeste(indice);
    const cardapio = aplicarTodos(deAntes(ctx), [usar('Sobremesa'), formatoDe('servico-sobremesa', SO_SOBREMESAS)], ctx);
    const tipo = tipoDoCardapio(cardapio, indice);
    expect(tipo).toMatchObject({ id: 'almoco-jantar-tipo-2', servicoId: 'almoco-jantar', nome: 'Tipo 2' });
    expect(tipo?.grupos.map((grupo) => grupo.id)).toEqual(['entrada', 'massa', 'toppings', 'servico-sobremesa--parte-1']);
    // O tipo da base não muda
    expect(indice.tipos.get('almoco-jantar-tipo-2')?.grupos).toHaveLength(3);
    // As duas regras valem ao mesmo tempo
    const calculado = calcularCardapio(cardapio, indice);
    expect(cardapio.secoes.map((secao) => secao.id)).toEqual(['id-5', 'id-1', 'id-2', 'id-3']);
    expect(calculado.secoes.map((secao) => secao.escolhas[0] && [secao.escolhas[0].esperado, secao.escolhas[0].escolhidos])).toEqual([
      [2, 0],
      [2, 1],
      [1, 0],
      [1, 0],
    ]);
  });

  it('escolher de novo o formato único (o tipo ou um formato da equipe) não tira as partes dos serviços', () => {
    const ctx = contextoDeTeste(indice);
    const montado = aplicarTodos(
      deAntes(ctx),
      [usar('Sobremesa'), formatoDe('servico-sobremesa', SO_SOBREMESAS), { tipo: 'adicionarItem', secaoId: 'id-5', produtoId: 'aj-268' }],
      ctx,
    );
    // As partes do serviço do modelo ficam na frente das do formato único
    expect(montado.secoes.map((secao) => secao.id)).toEqual(['id-5', 'id-1', 'id-2', 'id-3']);

    const proprio: FormatoProprio = { ...JANTAR_PREMIUM, id: 'proprio-1', nome: 'Almoço executivo' };
    const comProprio = aplicar(montado, { tipo: 'escolherFormatoProprio', formato: proprio }, ctx);
    expect(comProprio.avisos).toEqual(['2 entradas não faz parte do Almoço executivo: 1 item retirado']);
    expect(comProprio.cardapio.secoes.map((secao) => [secao.titulo, secao.itens.length])).toEqual([
      ['Entradas', 0],
      ['Massas', 0],
      ['Sobremesas', 1],
    ]);
    expect(comProprio.cardapio.servicos).toEqual(montado.servicos);
    expect(momentoDe(comProprio.cardapio, 'servico-sobremesa')?.secoesIds).toEqual(['id-5']);

    const deVolta = aplicar(comProprio.cardapio, { tipo: 'escolherTipo', tipoId: 'almoco-jantar-tipo-2' }, ctx);
    expect(deVolta.avisos).toEqual([]);
    expect(deVolta.cardapio.secoes.map((secao) => [secao.titulo, secao.itens.length])).toEqual([
      ['2 entradas', 0],
      ['1 massa', 0],
      ['+ toppings (molho de salada, parmesão, farofa)', 0],
      ['Sobremesas', 1],
    ]);
    expect(tipoDoCardapio(deVolta.cardapio, indice)?.grupos.map((grupo) => grupo.id)).toEqual(['entrada', 'massa', 'toppings', 'servico-sobremesa--parte-1']);
  });

  it('a parte do formato único com o mesmo id de uma parte do serviço não se confunde com ela', () => {
    const ctx = contextoDeTeste(indice);
    // O mesmo formato (as mesmas partes "parte-1" e "parte-2") como formato único e como formato do serviço
    const cardapio = aplicarTodos(
      vazio(),
      [
        { tipo: 'escolherServico', servicoId: 'almoco-jantar' },
        { tipo: 'escolherFormatoProprio', formato: JANTAR_PREMIUM },
        usar('Jantar'),
        formatoDe('servico-jantar', JANTAR_PREMIUM),
        { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' },
      ],
      ctx,
    );
    expect(cardapio.secoes.map((secao) => secao.origem.tipo === 'grupo' && secao.origem.grupoId)).toContain('parte-1');
    expect(cardapio.secoes.map((secao) => secao.origem.tipo === 'grupo' && secao.origem.grupoId)).toContain('servico-jantar--parte-1');
    expect(cardapio.secoes.filter((secao) => secaoDeServico(cardapio, secao)).map((secao) => secao.origem.tipo === 'grupo' && secao.origem.grupoId)).toEqual([
      'servico-jantar--parte-1',
      'servico-jantar--parte-2',
    ]);
    // Deixar de usar o serviço tira só as partes dele
    const { cardapio: semServico, avisos } = aplicar(cardapio, usar('Jantar', false), ctx);
    expect(semServico.secoes.map((secao) => secao.origem.tipo === 'grupo' && secao.origem.grupoId)).toEqual(['parte-1', 'parte-2']);
    // O item estava na parte do formato único (id-1): fica, e nada é avisado
    expect(avisos).toEqual([]);
    expect(semServico.secoes.map((secao) => secao.itens.length)).toEqual([1, 0]);
  });
});

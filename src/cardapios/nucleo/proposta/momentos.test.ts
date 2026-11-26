import { describe, expect, it } from 'vitest';
import { CATALOGO_MINI } from '@/cardapios/testes/catalogo-mini';
import { aplicarTodos, contextoDeTeste } from '@/cardapios/testes/comandos-apoio';
import { indexarCatalogo } from '../catalogo';
import type { ContextoComando } from '../comandos/tipos';
import { criarCardapio } from '../criar-cardapio';
import { momentoSchema, type Cardapio, type FormatoProprio, type Momento } from '../modelo';
import { momentosDaProposta, titulosDaEstrutura } from './momentos';

const indice = indexarCatalogo(CATALOGO_MINI);

function vazio(): Cardapio {
  return criarCardapio({ id: 'c1', nome: 'Teste', agora: '2026-09-16T12:00:00.000Z', convidados: 100 }, CATALOGO_MINI.regras);
}

/**
 * Almoço/Jantar Tipo 2 do catálogo mini (partes id-1 entrada, id-2 massa, id-3 toppings) com as partes extras
 * id-4 Canapés e id-5 Sobremesas volante.
 */
function almocoComExtras(contexto: ContextoComando): Cardapio {
  return aplicarTodos(
    vazio(),
    [
      { tipo: 'escolherServico', servicoId: 'almoco-jantar' },
      { tipo: 'escolherTipo', tipoId: 'almoco-jantar-tipo-2' },
      { tipo: 'adicionarSecao', blocoId: 'aj-canapes' },
      { tipo: 'adicionarSecao', blocoId: 'aj-sobremesas-volante' },
    ],
    contexto,
  );
}

const momentoVazio = (id: string, titulo: string): Momento => ({
  id,
  titulo,
  horario: '',
  chamada: '',
  descricao: '',
  observacao: '',
  secoesIds: [],
  fotos: [],
  legendas: [],
  paginaPropria: false,
});

const resumo = (cardapio: Cardapio) =>
  momentosDaProposta(cardapio, indice).map((m) => ({ id: m.id, titulo: m.titulo, secoesIds: m.secoesIds, automatico: m.automatico }));

describe('momentosDaProposta', () => {
  it('as partes do Tipo formam um momento com o nome do serviço, e cada parte extra forma o seu', () => {
    const c = almocoComExtras(contextoDeTeste(indice));
    expect(resumo(c)).toEqual([
      { id: 'auto-id-1', titulo: 'Almoço/Jantar', secoesIds: ['id-1', 'id-2', 'id-3'], automatico: true },
      { id: 'auto-id-4', titulo: 'Canapés', secoesIds: ['id-4'], automatico: true },
      { id: 'auto-id-5', titulo: 'Sobremesas volante', secoesIds: ['id-5'], automatico: true },
    ]);
  });

  it('as partes marcadas como adicional ficam de fora', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(almocoComExtras(ctx), [{ tipo: 'marcarAdicional', secaoId: 'id-5', adicional: true }], ctx);
    expect(resumo(c).map((m) => m.titulo)).toEqual(['Almoço/Jantar', 'Canapés']);
  });

  it('usa os momentos gravados e deixa automáticas só as partes que não estão em nenhum deles', () => {
    const c = almocoComExtras(contextoDeTeste(indice));
    c.proposta.momentos = [
      {
        ...momentoVazio('m1', 'Jantar'),
        horario: '20h',
        chamada: 'O momento mais esperado',
        descricao: 'Servido à mesa',
        observacao: 'Bebidas à parte.',
        secoesIds: ['id-3', 'id-1', 'id-4'],
        fotos: ['foto.png'],
        legendas: ['Salada da casa'],
        paginaPropria: false,
      },
    ];
    expect(momentosDaProposta(c, indice)).toEqual([
      // as partes seguem a ordem da Estrutura
      {
        id: 'm1',
        titulo: 'Jantar',
        horario: '20h',
        chamada: 'O momento mais esperado',
        descricao: 'Servido à mesa',
        observacao: 'Bebidas à parte.',
        secoesIds: ['id-1', 'id-3', 'id-4'],
        fotos: ['foto.png'],
        legendas: ['Salada da casa'],
        paginaPropria: false,
        automatico: false,
      },
      { ...momentoVazio('auto-id-2', 'Almoço/Jantar'), secoesIds: ['id-2'], automatico: true },
      { ...momentoVazio('auto-id-5', 'Sobremesas volante'), secoesIds: ['id-5'], automatico: true },
    ]);
  });

  it('ignora partes que não existem mais, repetidas ou adicionais, e some com o momento que ficou vazio', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(almocoComExtras(ctx), [{ tipo: 'marcarAdicional', secaoId: 'id-5', adicional: true }], ctx);
    c.proposta.momentos = [
      { ...momentoVazio('m1', 'Coquetel'), secoesIds: ['id-4', 'id-99'] },
      { ...momentoVazio('m2', 'Repetido'), secoesIds: ['id-4', 'id-5'] },
    ];
    expect(resumo(c)).toEqual([
      { id: 'auto-id-1', titulo: 'Almoço/Jantar', secoesIds: ['id-1', 'id-2', 'id-3'], automatico: true },
      { id: 'm1', titulo: 'Coquetel', secoesIds: ['id-4'], automatico: false },
    ]);
  });

  it('a ordem dos momentos acompanha a ordem das partes na Estrutura', () => {
    const ctx = contextoDeTeste(indice);
    const c = almocoComExtras(ctx);
    const porId = new Map(c.secoes.map((secao) => [secao.id, secao]));
    c.secoes = ['id-4', 'id-1', 'id-2', 'id-3', 'id-5'].flatMap((id) => porId.get(id) ?? []);
    expect(resumo(c).map((m) => m.titulo)).toEqual(['Canapés', 'Almoço/Jantar', 'Sobremesas volante']);
  });

  it('as setas não tiram a parte da página dela: sozinha na página, ela não sai do lugar', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      almocoComExtras(ctx),
      [
        { tipo: 'moverSecao', secaoId: 'id-4', direcao: 'cima' },
        { tipo: 'moverSecao', secaoId: 'id-4', direcao: 'baixo' },
      ],
      ctx,
    );
    expect(c.secoes.map((secao) => secao.id)).toEqual(['id-1', 'id-2', 'id-3', 'id-4', 'id-5']);
    expect(resumo(c).map((m) => m.titulo)).toEqual(['Almoço/Jantar', 'Canapés', 'Sobremesas volante']);

    // Dentro da página, a parte troca de lugar com a vizinha
    const trocada = aplicarTodos(c, [{ tipo: 'moverSecao', secaoId: 'id-2', direcao: 'cima' }], ctx);
    expect(trocada.secoes.map((secao) => secao.id)).toEqual(['id-2', 'id-1', 'id-3', 'id-4', 'id-5']);
    // Na ponta da página, a parte não passa para a página seguinte
    const naPonta = aplicarTodos(c, [{ tipo: 'moverSecao', secaoId: 'id-3', direcao: 'baixo' }], ctx);
    expect(naPonta.secoes.map((secao) => secao.id)).toEqual(['id-1', 'id-2', 'id-3', 'id-4', 'id-5']);
  });

  it('um momento gravado antes da frase de destaque, da observação e das legendas continua válido', () => {
    const antigo = { id: 'm1', titulo: 'Jantar', horario: '20h', descricao: 'Servido à mesa', secoesIds: ['id-1'], fotos: ['a.png'] };
    expect(momentoSchema.parse(antigo)).toEqual({ ...antigo, chamada: '', observacao: '', legendas: [], paginaPropria: false });
  });

  it('um momento automático não repete o id de um momento gravado', () => {
    const ctx = contextoDeTeste(indice);
    const c = almocoComExtras(ctx);
    // O momento das Canapés foi gravado (auto-id-4) e depois ficou com outra parte: as Canapés voltaram a ficar livres
    c.proposta.momentos = [{ ...momentoVazio('auto-id-4', 'Entradas'), secoesIds: ['id-1'] }];
    const ids = resumo(c).map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(resumo(c)).toContainEqual({ id: 'auto-id-4-2', titulo: 'Canapés', secoesIds: ['id-4'], automatico: true });

    // Mudar o título do momento das Canapés não mexe no das Entradas
    const depois = aplicarTodos(c, [{ tipo: 'definirMomento', momentoId: 'auto-id-4-2', campo: 'titulo', valor: 'Coquetel' }], ctx);
    expect(resumo(depois).map((m) => m.titulo)).toEqual(['Entradas', 'Almoço/Jantar', 'Coquetel', 'Sobremesas volante']);
  });

  it('no cardápio do zero, cada parte forma um momento', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(vazio(), [{ tipo: 'definirSecoesLivres', blocosIds: ['aj-canapes', 'aj-massas'] }], ctx);
    expect(resumo(c).map((m) => m.titulo)).toEqual(['Canapés', 'Massas']);
  });
});

describe('títulos e momentos com os serviços do modelo (fluxo de 30/09/2026)', () => {
  const ORDEM = ['servico-coquetel-volante', 'servico-jantar', 'servico-sobremesa'];
  // O catálogo mini só tem a família Almoço/Jantar: os serviços do modelo de teste a usam, para receberem os formatos
  const usar = (servicoId: string, nome: string) => ({ tipo: 'usarServico', servicoId, nome, usar: true, ordem: ORDEM, familia: 'almoco-jantar' }) as const;
  const JANTAR: FormatoProprio = {
    id: 'formato-jantar',
    servicoId: 'almoco-jantar',
    nome: 'Jantar Premium',
    partes: [
      { id: 'parte-1', nome: 'Entradas', quantidade: 2, blocosIds: ['aj-saladas-verdes'] },
      { id: 'parte-2', nome: 'Massas', quantidade: 1, blocosIds: ['aj-massas'] },
    ],
  };
  const DOCES: FormatoProprio = {
    id: 'formato-doces',
    servicoId: 'almoco-jantar',
    nome: 'Doces',
    partes: [{ id: 'parte-1', nome: 'Sobremesas', quantidade: 2, blocosIds: ['aj-sobremesas-volante'] }],
  };

  /** Coquetel volante (sem formato), Jantar (id-1 Entradas, id-2 Massas) e Sobremesa (id-3 Sobremesas), marcados fora de ordem. */
  function comServicos(contexto: ContextoComando): Cardapio {
    return aplicarTodos(
      vazio(),
      [
        usar('servico-sobremesa', 'Sobremesa'),
        usar('servico-jantar', 'Jantar'),
        usar('servico-coquetel-volante', 'Coquetel volante'),
        { tipo: 'escolherFormatoDoServico', servicoId: 'servico-jantar', formato: JANTAR },
        { tipo: 'escolherFormatoDoServico', servicoId: 'servico-sobremesa', formato: DOCES },
      ],
      contexto,
    );
  }

  it('na Estrutura, os serviços aparecem na ordem do modelo, mesmo os que ainda não têm partes', () => {
    const c = comServicos(contextoDeTeste(indice));
    expect(titulosDaEstrutura(c, indice).map((t) => ({ id: t.id, titulo: t.titulo, secoesIds: t.secoesIds, doFormato: t.doFormato, automatico: t.automatico }))).toEqual([
      { id: 'servico-coquetel-volante', titulo: 'Coquetel volante', secoesIds: [], doFormato: true, automatico: false },
      { id: 'servico-jantar', titulo: 'Jantar', secoesIds: ['id-1', 'id-2'], doFormato: true, automatico: false },
      { id: 'servico-sobremesa', titulo: 'Sobremesa', secoesIds: ['id-3'], doFormato: true, automatico: false },
    ]);
  });

  it('na proposta, só entram os serviços com partes, na ordem do modelo', () => {
    const c = comServicos(contextoDeTeste(indice));
    expect(resumo(c)).toEqual([
      { id: 'servico-jantar', titulo: 'Jantar', secoesIds: ['id-1', 'id-2'], automatico: false },
      { id: 'servico-sobremesa', titulo: 'Sobremesa', secoesIds: ['id-3'], automatico: false },
    ]);
  });

  it('as partes de antes (o formato único do serviço da base) e as categorias soltas vêm depois dos serviços', () => {
    const ctx = contextoDeTeste(indice);
    // Cardápio de antes (id-1 a id-3 do Tipo 2, id-4 Canapés, id-5 Sobremesas volante) que passou a usar o Jantar do modelo
    const c = aplicarTodos(almocoComExtras(ctx), [usar('servico-jantar', 'Jantar'), { tipo: 'escolherFormatoDoServico', servicoId: 'servico-jantar', formato: JANTAR }], ctx);
    expect(resumo(c).map((m) => [m.id, m.titulo, m.secoesIds.length, m.automatico])).toEqual([
      ['servico-jantar', 'Jantar', 2, false],
      ['auto-id-1', 'Almoço/Jantar', 3, true],
      ['auto-id-4', 'Canapés', 1, true],
      ['auto-id-5', 'Sobremesas volante', 1, true],
    ]);
    expect(titulosDaEstrutura(c, indice).map((t) => [t.id, t.doFormato])).toEqual([
      ['servico-jantar', true],
      ['auto-id-1', false],
      ['auto-id-4', false],
      ['auto-id-5', false],
    ]);
  });

  it('o título do serviço guarda o nome e os textos dados pela equipe; cada serviço começa numa página própria (02/10/2026)', () => {
    const ctx = contextoDeTeste(indice);
    expect(titulosDaEstrutura(comServicos(ctx), indice).map((t) => t.paginaPropria)).toEqual([true, true, true]);
    const c = aplicarTodos(
      comServicos(ctx),
      [
        { tipo: 'definirMomento', momentoId: 'servico-jantar', campo: 'titulo', valor: 'Jantar de gala' },
        { tipo: 'definirMomento', momentoId: 'servico-coquetel-volante', campo: 'descricao', valor: 'Servido no jardim' },
        { tipo: 'definirPaginaPropria', momentoId: 'servico-sobremesa', propria: false },
      ],
      ctx,
    );
    expect(titulosDaEstrutura(c, indice).map((t) => [t.id, t.titulo, t.descricao, t.paginaPropria])).toEqual([
      ['servico-coquetel-volante', 'Coquetel volante', 'Servido no jardim', true],
      ['servico-jantar', 'Jantar de gala', '', true],
      ['servico-sobremesa', 'Sobremesa', '', false],
    ]);
    // Um título por serviço: mexer neles não cria outros
    expect(c.proposta.momentos.map((m) => m.id).sort()).toEqual(['servico-coquetel-volante', 'servico-jantar', 'servico-sobremesa']);
  });

  it('a categoria acrescentada ao serviço e marcada como adicional sai do título dele; o serviço que ficou sem partes continua na Estrutura', () => {
    const ctx = contextoDeTeste(indice);
    const comCategoria = aplicarTodos(comServicos(ctx), [{ tipo: 'adicionarCategoria', momentoId: 'servico-coquetel-volante', blocoId: 'aj-canapes', quantidade: null }], ctx);
    expect(resumo(comCategoria).map((m) => [m.id, m.secoesIds])).toEqual([
      ['servico-coquetel-volante', ['id-4']],
      ['servico-jantar', ['id-1', 'id-2']],
      ['servico-sobremesa', ['id-3']],
    ]);
    const c = aplicarTodos(comCategoria, [{ tipo: 'marcarAdicional', secaoId: 'id-4', adicional: true }], ctx);
    expect(resumo(c).map((m) => m.id)).toEqual(['servico-jantar', 'servico-sobremesa']);
    expect(titulosDaEstrutura(c, indice).map((t) => [t.id, t.secoesIds])).toEqual([
      ['servico-coquetel-volante', []],
      ['servico-jantar', ['id-1', 'id-2']],
      ['servico-sobremesa', ['id-3']],
    ]);
    // As partes do formato do serviço não viram adicional: só as categorias acrescentadas
    expect(() => aplicarTodos(c, [{ tipo: 'marcarAdicional', secaoId: 'id-3', adicional: true }], ctx)).toThrow('Só as partes extras podem ser adicionais');
  });
});

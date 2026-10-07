// A ordem do checklist é decisão de gente — estes testes são o que impede ela
// de voltar a ser decisão da data.
import { describe, it, expect } from 'vitest';
import {
  PASSO_DA_ORDEM,
  escolheuOutraColuna,
  estaNaOrdemDeEntrega,
  estaNoLugarDoPrazo,
  moverItem,
  numerarOrdem,
  ordenarPorColuna,
  podeArrastarAcao,
  posicaoPelaEntrega,
  proximaDirecao,
  proximaOrdemDeBloco,
  proximaOrdemNoBloco,
  sequenciaDoBloco,
  type AcaoOrdenavel,
} from '@/lib/acoes-ordem';
import { campoPreenchido, type ColunaPersonalizada } from '@/lib/colunas-store';

const acao = (p: Partial<AcaoOrdenavel> & { id: string }): AcaoOrdenavel => ({
  what_to_do: '', days_to_delivery: null, delivery_date: null,
  status: 'Pendente', responsible: '', sort_order: null, ...p,
});

const coluna = (p: Partial<ColunaPersonalizada> & { id: string }): ColunaPersonalizada => ({
  label: p.id, tipo: 'texto', opcoes: [], escopo: 'ambos', etapas: [], sort_order: 0,
  active: true, sistema: false, chave: null, suggested_event_id: null,
  operacao_tipo_key: null, pacote_categoria: null, pacote_subcategoria: null,
  evento_id: null, todas_etapas: false, ...p,
});

const nativa = (chave: ColunaPersonalizada['chave']) =>
  coluna({ id: `sys-${chave}`, chave, sistema: true, tipo: 'sistema' });

describe('moverItem', () => {
  it('leva o item para a posição pedida', () => {
    expect(moverItem(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moverItem(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
  });

  it('não mexe na lista original', () => {
    const original = ['a', 'b', 'c'];
    moverItem(original, 0, 2);
    expect(original).toEqual(['a', 'b', 'c']);
  });

  it('devolve a lista intacta quando o índice não existe', () => {
    expect(moverItem(['a', 'b'], -1, 1)).toEqual(['a', 'b']);
    expect(moverItem(['a', 'b'], 0, 9)).toEqual(['a', 'b']);
    expect(moverItem(['a', 'b'], 1, 1)).toEqual(['a', 'b']);
  });
});

describe('numerarOrdem', () => {
  it('numera com folga, para caber gente no meio depois', () => {
    expect(numerarOrdem(['x', 'y'])).toEqual([
      { id: 'x', ordem: PASSO_DA_ORDEM },
      { id: 'y', ordem: PASSO_DA_ORDEM * 2 },
    ]);
  });
});

describe('ação nova entra no fim', () => {
  it('pega o maior número do bloco e soma o passo', () => {
    const bloco = [acao({ id: 'a', sort_order: 10 }), acao({ id: 'b', sort_order: 30 })];
    expect(proximaOrdemNoBloco(bloco)).toBe(40);
  });

  it('bloco vazio começa no primeiro passo', () => {
    expect(proximaOrdemNoBloco([])).toBe(PASSO_DA_ORDEM);
  });

  it('bloco novo vai para o fim da tela, não para o topo', () => {
    const evento = [
      acao({ id: 'a', category_order: 1 }),
      acao({ id: 'b', category_order: 4 }),
    ];
    expect(proximaOrdemDeBloco(evento)).toBe(5);
  });
});

// A régua da ordem de entrega. Até a parte 3 era a pergunta antes de encaixar
// a ação nova (fora de ordem, ela ia para o fim); desde a parte 4 a nova entra
// pelo prazo em qualquer etapa, e a régua serve para conferir o resultado.
describe('estaNaOrdemDeEntrega', () => {
  it('o que vence antes no topo é ordem de entrega, com empate valendo', () => {
    expect(estaNaOrdemDeEntrega([50, 45, 45, 20])).toBe(true);
    expect(estaNaOrdemDeEntrega([30, 0, -5])).toBe(true);
  });

  it('o que vence depois acima do que vence antes não está em ordem', () => {
    expect(estaNaOrdemDeEntrega([45, 45, 50, 20])).toBe(false);
  });

  it('depois do evento (negativo) acima do dia do evento não está em ordem', () => {
    expect(estaNaOrdemDeEntrega([-5, 0])).toBe(false);
  });

  it('sem prazo só no fim', () => {
    expect(estaNaOrdemDeEntrega([40, 10, null, undefined])).toBe(true);
    expect(estaNaOrdemDeEntrega([40, null, 10])).toBe(false);
    expect(estaNaOrdemDeEntrega([null, 40])).toBe(false);
    expect(estaNaOrdemDeEntrega([null, null])).toBe(true);
  });

  it('etapa vazia ou com uma ação só conta como em ordem', () => {
    expect(estaNaOrdemDeEntrega([])).toBe(true);
    expect(estaNaOrdemDeEntrega([7])).toBe(true);
    expect(estaNaOrdemDeEntrega([null])).toBe(true);
  });

  it('número que não é número (NaN) conta como sem prazo', () => {
    expect(estaNaOrdemDeEntrega([10, Number.NaN])).toBe(true);
    expect(estaNaOrdemDeEntrega([Number.NaN, 10])).toBe(false);
  });
});

describe('posicaoPelaEntrega', () => {
  // A etapa Comercial do dono depois da renumeração da migration.
  const comercial = [50, 45, 45, 20];

  it('entra depois de todas que vencem antes', () => {
    expect(posicaoPelaEntrega(comercial, 30)).toBe(3);
    expect(posicaoPelaEntrega(comercial, 48)).toBe(1);
  });

  it('no empate entra depois das que já estavam (a ordem atual manda)', () => {
    expect(posicaoPelaEntrega(comercial, 45)).toBe(3);
    expect(posicaoPelaEntrega(comercial, 20)).toBe(4);
  });

  it('a que vence antes de todas vai para o topo', () => {
    expect(posicaoPelaEntrega(comercial, 60)).toBe(0);
  });

  it('a que vence depois de todas vai para o fim, inclusive depois do evento', () => {
    expect(posicaoPelaEntrega(comercial, 10)).toBe(4);
    expect(posicaoPelaEntrega(comercial, -3)).toBe(4);
  });

  it('com prazo entra antes das que não têm prazo', () => {
    expect(posicaoPelaEntrega([50, 20, null, null], 10)).toBe(2);
    expect(posicaoPelaEntrega([null, null], 10)).toBe(0);
  });

  it('sem prazo vai para o fim', () => {
    expect(posicaoPelaEntrega(comercial, null)).toBe(4);
    expect(posicaoPelaEntrega(comercial, undefined)).toBe(4);
    expect(posicaoPelaEntrega(comercial, Number.NaN)).toBe(4);
    expect(posicaoPelaEntrega([50, null], null)).toBe(2);
  });

  it('etapa vazia: a nova é a primeira', () => {
    expect(posicaoPelaEntrega([], 20)).toBe(0);
    expect(posicaoPelaEntrega([], null)).toBe(0);
  });

  it('a etapa continua em ordem de entrega depois de encaixar', () => {
    for (const novo of [60, 50, 47, 45, 30, 20, 0, -5, null]) {
      const dias: Array<number | null> = [50, 45, 45, 20, null];
      dias.splice(posicaoPelaEntrega(dias, novo), 0, novo);
      expect(estaNaOrdemDeEntrega(dias)).toBe(true);
    }
  });
});

// O caso que fez a regra existir, com os números do banco (operacao_templates,
// tipo Social, etapa Comercial, 06/10/2026). A etapa tinha 45, 45. O dono criou
// "ação teste" com 50, que foi para o fim (45, 45, 50), e depois "teste 2 ação"
// com 20, que também foi para o fim (45, 45, 50, 20).
describe('o caso do dono (etapa Comercial)', () => {
  it('com a regra, a de 50 teria ido para o topo e a de 20 para depois das três', () => {
    expect(estaNaOrdemDeEntrega([45, 45])).toBe(true);
    expect(posicaoPelaEntrega([45, 45], 50)).toBe(0);
    expect(estaNaOrdemDeEntrega([50, 45, 45])).toBe(true);
    expect(posicaoPelaEntrega([50, 45, 45], 20)).toBe(3);
  });

  // A ação nova não conserta a etapa gravada fora de ordem (quem arruma o que
  // já está no banco é a renumeração da migration 20261006120000), mas desde a
  // parte 4 ela também não vai mais para o fim: entra pelo prazo dela mesmo
  // assim, depois da última que vence antes ou no mesmo dia.
  it('o dado gravado hoje continua fora de ordem, e a nova entra pelo prazo mesmo assim', () => {
    expect(estaNaOrdemDeEntrega([45, 45, 50])).toBe(false);
    expect(estaNaOrdemDeEntrega([45, 45, 50, 20])).toBe(false);
    expect(posicaoPelaEntrega([45, 45, 50, 20], 30)).toBe(3);
    expect(posicaoPelaEntrega([45, 45, 50], 20)).toBe(3);
    expect(posicaoPelaEntrega([45, 45, 50, 20], 60)).toBe(0);
    // A de 47 vence depois da de 50 e antes das de 45 lá de cima: fica logo
    // depois da de 50, a última que vence antes dela.
    expect(posicaoPelaEntrega([45, 45, 50, 20], 47)).toBe(3);
  });
});

// Parte 4 (06/10/2026): "por padrão deixa sempre na ordem do mais recente para
// o mais distante as ações, mesmo quando ele cria um ou quando um adm cria".
// A nova entra pelo prazo em qualquer etapa; a exceção é uma só.
describe('escolheuOutraColuna (a única exceção da ação nova pelo prazo)', () => {
  it('sem seta nem marca: não', () => {
    expect(escolheuOutraColuna(null)).toBe(false);
    expect(escolheuOutraColuna(undefined)).toBe(false);
    expect(escolheuOutraColuna({})).toBe(false);
  });

  it('marca do arrastar ou do diálogo (coluna nula) não é exceção: a nova entra pelo prazo', () => {
    expect(escolheuOutraColuna({ coluna: null, direcao: null })).toBe(false);
    expect(escolheuOutraColuna({ coluna: null, direcao: 'desc' })).toBe(false);
  });

  it('data ou dias crescente é a própria ordem de entrega: não', () => {
    expect(escolheuOutraColuna({ colunaId: 'dias', direcao: 'asc' })).toBe(false);
    expect(escolheuOutraColuna({ colunaId: 'sys-data', chave: 'data', direcao: 'asc' })).toBe(false);
    expect(escolheuOutraColuna({ coluna: 'uuid-da-coluna', chave: 'dias', direcao: 'asc' })).toBe(false);
    // Direção que não veio conta como crescente (o primeiro clique).
    expect(escolheuOutraColuna({ coluna: 'uuid-da-coluna', chave: 'data', direcao: null })).toBe(false);
  });

  it('data ou dias decrescente é outra ordem: sim', () => {
    expect(escolheuOutraColuna({ colunaId: 'dias', direcao: 'desc' })).toBe(true);
    expect(escolheuOutraColuna({ coluna: 'uuid-da-coluna', chave: 'data', direcao: 'desc' })).toBe(true);
  });

  it('outra coluna, nas duas direções: sim', () => {
    expect(escolheuOutraColuna({ colunaId: 'what_to_do', direcao: 'asc' })).toBe(true);
    expect(escolheuOutraColuna({ colunaId: 'sys-status', chave: 'status', direcao: 'asc' })).toBe(true);
    expect(escolheuOutraColuna({ coluna: 'uuid', chave: 'responsavel', direcao: 'desc' })).toBe(true);
  });

  it('a chave que a tela traduziu manda sobre o id; chave nula é coluna personalizada', () => {
    // O id "dias" de uma coluna personalizada não engana: a tela disse que não é a de prazo.
    expect(escolheuOutraColuna({ colunaId: 'dias', chave: null, direcao: 'asc' })).toBe(true);
    expect(escolheuOutraColuna({ coluna: 'uuid-personalizada', chave: null, direcao: 'asc' })).toBe(true);
    // Sem a chave, conta o id: nas telas de modelo o id da coluna de prazo é "dias".
    expect(escolheuOutraColuna({ coluna: 'uuid-da-coluna', direcao: 'asc' })).toBe(true);
  });
});

describe('estaNoLugarDoPrazo (o prazo mudado só mexe na linha fora do lugar)', () => {
  it('no meio do empate qualquer vaga serve', () => {
    // A etapa sem a ação: 50, 45, 30. Ela com 45 cabe antes ou depois da de 45.
    expect(estaNoLugarDoPrazo([50, 45, 30], 1, 45)).toBe(true);
    expect(estaNoLugarDoPrazo([50, 45, 30], 2, 45)).toBe(true);
    expect(estaNoLugarDoPrazo([50, 45, 30], 0, 45)).toBe(false);
    expect(estaNoLugarDoPrazo([50, 45, 30], 3, 45)).toBe(false);
  });

  it('a vaga de posicaoPelaEntrega está sempre no lugar', () => {
    const etapas: Array<Array<number | null>> = [[50, 45, 45, 20, null], [45, 45, 50, 20], [null, 40], []];
    for (const dias of etapas) {
      for (const novo of [60, 50, 45, 30, 0, -5, null]) {
        expect(estaNoLugarDoPrazo(dias, posicaoPelaEntrega(dias, novo), novo)).toBe(true);
      }
    }
  });

  it('com prazo, antes das sem prazo; sem prazo, só sem prazo depois', () => {
    expect(estaNoLugarDoPrazo([50, null], 1, 30)).toBe(true);
    expect(estaNoLugarDoPrazo([50, null], 2, 30)).toBe(false);
    expect(estaNoLugarDoPrazo([50, null], 1, null)).toBe(true);
    expect(estaNoLugarDoPrazo([50, null], 0, null)).toBe(false);
  });

  it('etapa fora de ordem: o lugar é o do prazo entre as vizinhas que vencem antes e depois', () => {
    // 45, 45, 50, 20: a de 30 entre a de 50 e a de 20 está no lugar; no topo, não.
    expect(estaNoLugarDoPrazo([45, 45, 50, 20], 3, 30)).toBe(true);
    expect(estaNoLugarDoPrazo([45, 45, 50, 20], 0, 30)).toBe(false);
  });
});

describe('quem pode levantar a ação', () => {
  const doMetodo = acao({ id: 'm', is_user_created: false, editable: false });
  const daCasa = acao({ id: 'c', is_user_created: true });

  it('o administrador move qualquer uma', () => {
    expect(podeArrastarAcao(doMetodo, true)).toBe(true);
    expect(podeArrastarAcao(daCasa, true)).toBe(true);
  });

  it('o buffet move só a que ele criou', () => {
    expect(podeArrastarAcao(daCasa, false)).toBe(true);
    expect(podeArrastarAcao(doMetodo, false)).toBe(false);
  });

  it('ação sem marca nenhuma não é da casa — no escuro, fica travada', () => {
    expect(podeArrastarAcao(acao({ id: 'x' }), false)).toBe(false);
  });
});

describe('ordenarPorColuna', () => {
  const linhas = [
    acao({ id: 'a', what_to_do: 'Cardápio pronto', days_to_delivery: 10, delivery_date: '2026-10-05', status: 'Concluído', responsible: 'Bruna' }),
    acao({ id: 'b', what_to_do: 'Ação 10', days_to_delivery: 40, delivery_date: '2026-09-05', status: 'Pendente', responsible: 'ana' }),
    acao({ id: 'c', what_to_do: 'Ação 2', days_to_delivery: 25, delivery_date: '2026-09-20', status: 'Iniciado', responsible: '' }),
  ];
  const ids = (l: AcaoOrdenavel[]) => l.map((a) => a.id);

  it('por nome, com acento e caixa valendo o mesmo e número contando como número', () => {
    // "Ação 2" antes de "Ação 10": alfabético puro poria o 10 na frente.
    expect(ids(ordenarPorColuna(linhas, nativa('what_to_do'), 'asc'))).toEqual(['c', 'b', 'a']);
  });

  // Crescente em "Dias" é "vence antes primeiro" (mais dias antes do evento no
  // topo), igual às telas de modelo. O número cru punha a véspera no topo e
  // "Dias" e "Entrega" discordavam no primeiro clique.
  it('por prazo e por data de entrega, os dois com o que vence antes primeiro na crescente', () => {
    expect(ids(ordenarPorColuna(linhas, nativa('dias'), 'asc'))).toEqual(['b', 'c', 'a']);
    expect(ids(ordenarPorColuna(linhas, nativa('data'), 'asc'))).toEqual(['b', 'c', 'a']);
    expect(ids(ordenarPorColuna(linhas, nativa('dias'), 'desc'))).toEqual(['a', 'c', 'b']);
    expect(ids(ordenarPorColuna(linhas, nativa('data'), 'desc'))).toEqual(['a', 'c', 'b']);
  });

  it('por prazo: depois do evento (negativo) abaixo do dia do evento e sem prazo no fim nas duas direções', () => {
    const prazos = [
      acao({ id: 'sem', days_to_delivery: null }),
      acao({ id: 'depois', days_to_delivery: -5 }),
      acao({ id: 'noDia', days_to_delivery: 0 }),
      acao({ id: 'antes', days_to_delivery: 30 }),
    ];
    expect(ids(ordenarPorColuna(prazos, nativa('dias'), 'asc'))).toEqual(['antes', 'noDia', 'depois', 'sem']);
    expect(ids(ordenarPorColuna(prazos, nativa('dias'), 'desc'))).toEqual(['depois', 'noDia', 'antes', 'sem']);
  });

  it('por prazo, o empate fica na ordem atual', () => {
    const empate = [
      acao({ id: 'x', days_to_delivery: 45 }),
      acao({ id: 'y', days_to_delivery: 50 }),
      acao({ id: 'z', days_to_delivery: 45 }),
    ];
    expect(ids(ordenarPorColuna(empate, nativa('dias'), 'asc'))).toEqual(['y', 'x', 'z']);
  });

  it('o primeiro clique em "Dias" deixa a etapa em ordem de entrega', () => {
    const ordenada = ordenarPorColuna(linhas, nativa('dias'), 'asc');
    expect(estaNaOrdemDeEntrega(ordenada.map((a) => a.days_to_delivery))).toBe(true);
  });

  // Outra escolha conta como escolha: a etapa ordenada pelo nome, ou pelo
  // "Dias" decrescente (a véspera no topo), não está em ordem de entrega, e a
  // ação nova vai para o fim em vez de desfazer o que alguém escolheu.
  it('ordenada pelo nome ou pelo "Dias" decrescente, a etapa não está em ordem de entrega', () => {
    const prazos = (l: AcaoOrdenavel[]) => l.map((a) => a.days_to_delivery);
    const peloNome = prazos(ordenarPorColuna(linhas, nativa('what_to_do'), 'asc'));
    expect(peloNome).toEqual([25, 40, 10]);
    expect(estaNaOrdemDeEntrega(peloNome)).toBe(false);
    const diasDecrescente = prazos(ordenarPorColuna(linhas, nativa('dias'), 'desc'));
    expect(diasDecrescente).toEqual([10, 25, 40]);
    expect(estaNaOrdemDeEntrega(diasDecrescente)).toBe(false);
  });

  it('por status, na ordem do trabalho (não do alfabeto)', () => {
    // Alfabético seria Concluído → Iniciado → Pendente. O trabalho é o inverso.
    expect(ids(ordenarPorColuna(linhas, nativa('status'), 'asc'))).toEqual(['b', 'c', 'a']);
  });

  it('célula vazia vai para o fim nas DUAS direções', () => {
    expect(ids(ordenarPorColuna(linhas, nativa('responsavel'), 'asc')).at(-1)).toBe('c');
    expect(ids(ordenarPorColuna(linhas, nativa('responsavel'), 'desc')).at(-1)).toBe('c');
  });

  it('funciona também na coluna que o admin criou', () => {
    const extra = coluna({ id: 'k1', tipo: 'numero' });
    const comExtras = [
      acao({ id: 'a', campos_extras: { k1: 3 } }),
      acao({ id: 'b', campos_extras: {} }),
      acao({ id: 'c', campos_extras: { k1: 1 } }),
    ];
    expect(ids(ordenarPorColuna(comExtras, extra, 'asc'))).toEqual(['c', 'a', 'b']);
  });

  it('não mexe na lista original', () => {
    ordenarPorColuna(linhas, nativa('dias'), 'asc');
    expect(ids(linhas)).toEqual(['a', 'b', 'c']);
  });

  // A lista do admin tem a ordem do trabalho, como o status. Pelo alfabeto,
  // "Aprovado" viria antes de "A fazer" e "Em aprovação".
  it('coluna de lista ordena pela ordem das opções, não do alfabeto', () => {
    const lista = coluna({ id: 'k2', tipo: 'dropdown', opcoes: ['A fazer', 'Em aprovação', 'Aprovado'] });
    const comLista = [
      acao({ id: 'a', campos_extras: { k2: 'Aprovado' } }),
      acao({ id: 'b', campos_extras: { k2: 'A fazer' } }),
      acao({ id: 'c', campos_extras: { k2: 'Em aprovação' } }),
    ];
    expect(ids(ordenarPorColuna(comLista, lista, 'asc'))).toEqual(['b', 'c', 'a']);
    expect(ids(ordenarPorColuna(comLista, lista, 'desc'))).toEqual(['a', 'c', 'b']);
  });

  // Nas DUAS direções, como o vazio: na decrescente, a opção que saiu subia
  // acima de todas as válidas (o índice "depois da última" invertia com o sinal).
  it('na lista, opção que saiu vai depois das que existem nas duas direções, e o vazio fica no fim', () => {
    const lista = coluna({ id: 'k2', tipo: 'dropdown', opcoes: ['A fazer', 'Aprovado'] });
    const comLista = [
      acao({ id: 'vazio', campos_extras: {} }),
      acao({ id: 'antiga', campos_extras: { k2: 'Revisar' } }),
      acao({ id: 'aprovado', campos_extras: { k2: 'Aprovado' } }),
      acao({ id: 'fazer', campos_extras: { k2: 'A fazer' } }),
    ];
    expect(ids(ordenarPorColuna(comLista, lista, 'asc'))).toEqual(['fazer', 'aprovado', 'antiga', 'vazio']);
    expect(ids(ordenarPorColuna(comLista, lista, 'desc'))).toEqual(['aprovado', 'fazer', 'antiga', 'vazio']);
  });

  it('entre as opções que saíram, o texto desempata na direção pedida', () => {
    const lista = coluna({ id: 'k2', tipo: 'dropdown', opcoes: ['A fazer'] });
    const comLista = [
      acao({ id: 'revisar', campos_extras: { k2: 'Revisar' } }),
      acao({ id: 'fazer', campos_extras: { k2: 'A fazer' } }),
      acao({ id: 'barrado', campos_extras: { k2: 'Barrado' } }),
    ];
    expect(ids(ordenarPorColuna(comLista, lista, 'asc'))).toEqual(['fazer', 'barrado', 'revisar']);
    expect(ids(ordenarPorColuna(comLista, lista, 'desc'))).toEqual(['fazer', 'revisar', 'barrado']);
  });

  it('coluna de texto com o mesmo valor continua alfabética', () => {
    const texto = coluna({ id: 'k3', tipo: 'texto', opcoes: ['Zeta', 'Alfa'] });
    const comTexto = [
      acao({ id: 'z', campos_extras: { k3: 'Zeta' } }),
      acao({ id: 'a', campos_extras: { k3: 'Alfa' } }),
    ];
    expect(ids(ordenarPorColuna(comTexto, texto, 'asc'))).toEqual(['a', 'z']);
  });
});

// O banco (ordenar_bloco_evento) grava a etapa INTEIRA: as pedidas na ordem
// pedida e o resto (as ocultas) depois, na vaga em que estava. A tela repete a
// conta para mostrar na hora o mesmo número.
describe('sequenciaDoBloco', () => {
  const ids = (l: AcaoOrdenavel[]) => l.map((a) => a.id);
  const doBloco = [
    acao({ id: 'v1', sort_order: 10 }),
    acao({ id: 'oc2', sort_order: 40 }),
    acao({ id: 'v2', sort_order: 20 }),
    acao({ id: 'oc1', sort_order: 30 }),
    acao({ id: 'semNumero', sort_order: null, created_at: '2026-01-02T00:00:00Z' }),
    acao({ id: 'semNumeroAntes', sort_order: null, created_at: '2026-01-01T00:00:00Z' }),
  ];

  it('as pedidas primeiro, o resto depois na vaga atual (sem número no fim, por criação)', () => {
    expect(sequenciaDoBloco(doBloco, ['v2', 'v1'])).toEqual([
      'v2', 'v1', 'oc1', 'oc2', 'semNumeroAntes', 'semNumero',
    ]);
  });

  it('id de fora da etapa não entra e id repetido conta uma vez só', () => {
    expect(sequenciaDoBloco(doBloco, ['v1', 'de-outra-etapa', 'v1', 'v2'])).toEqual([
      'v1', 'v2', 'oc1', 'oc2', 'semNumeroAntes', 'semNumero',
    ]);
  });

  it('não mexe na lista original', () => {
    sequenciaDoBloco(doBloco, ['v2']);
    expect(ids(doBloco)).toEqual(['v1', 'oc2', 'v2', 'oc1', 'semNumero', 'semNumeroAntes']);
  });
});

describe('proximaDirecao', () => {
  it('primeiro clique sobe; o segundo na MESMA coluna desce', () => {
    expect(proximaDirecao(null, 'x')).toBe('asc');
    expect(proximaDirecao({ colunaId: 'x', direcao: 'asc' }, 'x')).toBe('desc');
    expect(proximaDirecao({ colunaId: 'x', direcao: 'desc' }, 'x')).toBe('asc');
  });

  it('trocar de coluna recomeça subindo', () => {
    expect(proximaDirecao({ colunaId: 'x', direcao: 'asc' }, 'y')).toBe('asc');
  });
});

describe('campoPreenchido (todos os campos são obrigatórios no popup)', () => {
  it('texto em branco não conta como preenchido', () => {
    const c = nativa('what_to_do');
    expect(campoPreenchido(c, '')).toBe(false);
    expect(campoPreenchido(c, '   ')).toBe(false);
    expect(campoPreenchido(c, 'Fotografar')).toBe(true);
  });

  it('prazo sem número não conta — zero conta', () => {
    const c = nativa('dias');
    expect(campoPreenchido(c, null)).toBe(false);
    expect(campoPreenchido(c, 0)).toBe(true);
  });

  it('status já nasce escolhido', () => {
    expect(campoPreenchido(nativa('status'), '')).toBe(true);
  });

  it('sim/não conta nas duas posições — obrigatório não é "marque para salvar"', () => {
    const c = coluna({ id: 'k', tipo: 'sim_nao' });
    expect(campoPreenchido(c, false)).toBe(true);
    expect(campoPreenchido(c, true)).toBe(true);
    expect(campoPreenchido(c, undefined)).toBe(false);
  });
});

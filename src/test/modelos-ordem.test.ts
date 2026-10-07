// A conta da ordem nas telas de MODELO (pacote, evento sugerido, tipo de
// operação), sem tela e sem banco.
//
// Pedido do dono (06/10/2026): a ordem que o admin monta no modelo desce para
// os eventos e operações que já existem. Nas telas de modelo o clique no
// cabeçalho ordena UMA etapa e grava (uma foto, não ordem viva), sem tirar a
// etapa do lugar. O que se prova aqui:
//   - a ordem por coluna (texto, entrega, travas, coluna personalizada);
//   - os números novos de um bloco: reaproveita os do bloco quando servem,
//     renumera o modelo quando não servem, e só devolve o que muda;
//   - mover etapa continua renumerando tudo (calcularMoverBloco);
//   - a fila: grava um clique por vez, na ordem, e propaga uma vez por rajada;
//     quando uma gravação falha, os cliques seguintes do mesmo modelo não
//     gravam e a tela é desfeita até antes do clique que falhou;
//   - a ordem de entrega (partes 3 e 4, 06/10/2026): a ação nova entra no
//     lugar pelo prazo sem tirar a etapa do lugar nem intercalar números com
//     outra etapa, e o prazo mudado leva a ação ao lugar do prazo. Desde a
//     parte 4 vale também na etapa que não está toda em ordem de entrega; a
//     única exceção é a seta do cabeçalho em outra coluna.
import { describe, it, expect, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({}), db: () => ({}) }));

import {
  aplicarOrdem, criarFilaDaOrdem, encaixarAcaoNova, escolheuOutraOrdem, moverPeloPrazo, ordenarAcoesDoModelo,
  posicaoDaAcaoNova, reordenarNoBloco, type AcaoDoModelo,
} from '@/lib/supabase-store';
import { calcularMoverBloco } from '@/lib/operacoes-store';
import { escolheuOutraColuna, estaNaOrdemDeEntrega } from '@/lib/acoes-ordem';

type Linha = AcaoDoModelo & { bloco: string };
const linha = (id: string, bloco: string, sort_order: number, over: Partial<Linha> = {}): Linha => ({
  id, bloco, sort_order, what_to_do: id, days_to_delivery: null, editable: true, hideable: true, ...over,
});
const ids = (xs: Array<{ id: string }>) => xs.map((x) => x.id);
const blocoDe = (x: Linha) => x.bloco;

describe('ordenarAcoesDoModelo', () => {
  it('entrega crescente põe primeiro o que vence antes, e sem prazo sempre no fim', () => {
    const itens = [
      linha('d5', 'A', 1, { days_to_delivery: 5 }),
      linha('sem', 'A', 2, { days_to_delivery: null }),
      linha('d30', 'A', 3, { days_to_delivery: 30 }),
      linha('depois', 'A', 4, { days_to_delivery: -2 }),
    ];
    expect(ids(ordenarAcoesDoModelo(itens, 'dias', 'asc'))).toEqual(['d30', 'd5', 'depois', 'sem']);
    expect(ids(ordenarAcoesDoModelo(itens, 'dias', 'desc'))).toEqual(['depois', 'd5', 'd30', 'sem']);
  });

  it('texto ignora acento e caixa e compara números como números', () => {
    const itens = [
      linha('x', 'A', 1, { what_to_do: 'Ação 10' }),
      linha('y', 'A', 2, { what_to_do: 'ação 2' }),
      linha('z', 'A', 3, { what_to_do: 'Briefing' }),
    ];
    expect(ids(ordenarAcoesDoModelo(itens, 'what_to_do', 'asc'))).toEqual(['y', 'x', 'z']);
  });

  it('travas: liberada primeiro na crescente; ocultar travado conta como obrigatório', () => {
    const itens = [
      linha('travada', 'A', 1, { editable: false, hideable: true }),
      linha('livre', 'A', 2, { editable: true, hideable: true }),
      linha('obrigatoria', 'A', 3, { editable: true, hideable: false }),
    ];
    expect(ids(ordenarAcoesDoModelo(itens, 'editable', 'asc'))).toEqual(['livre', 'obrigatoria', 'travada']);
    expect(ids(ordenarAcoesDoModelo(itens, 'hideable', 'asc'))).toEqual(['livre', 'travada', 'obrigatoria']);
  });

  it('coluna personalizada de lista ordena pela ordem das opções, não pelo alfabeto', () => {
    const quando = { id: 'col-quando', tipo: 'dropdown', opcoes: ['Antes', 'Durante', 'Depois'] };
    const itens = [
      linha('a', 'A', 1, { campos_extras: { 'col-quando': 'Depois' } }),
      linha('b', 'A', 2, { campos_extras: {} }),
      linha('c', 'A', 3, { campos_extras: { 'col-quando': 'Antes' } }),
      linha('d', 'A', 4, { campos_extras: { 'col-quando': 'Durante' } }),
    ];
    expect(ids(ordenarAcoesDoModelo(itens, 'col-quando', 'asc', quando))).toEqual(['c', 'd', 'a', 'b']);
    expect(ids(ordenarAcoesDoModelo(itens, 'col-quando', 'desc', quando))).toEqual(['a', 'd', 'c', 'b']);
  });

  it('empate fica na ordem em que veio', () => {
    const itens = [linha('p', 'A', 1, { days_to_delivery: 10 }), linha('q', 'A', 2, { days_to_delivery: 10 })];
    expect(ids(ordenarAcoesDoModelo(itens, 'dias', 'asc'))).toEqual(['p', 'q']);
    expect(ids(ordenarAcoesDoModelo(itens, 'dias', 'desc'))).toEqual(['p', 'q']);
  });
});

describe('reordenarNoBloco', () => {
  const modelo = [
    linha('a1', 'A', 1), linha('a2', 'A', 2),
    linha('b1', 'B', 3), linha('b2', 'B', 4), linha('b3', 'B', 5),
    linha('c1', 'C', 6),
  ];

  it('reaproveita os números do bloco: só o bloco muda e ele não sai do lugar', () => {
    const r = reordenarNoBloco(modelo, blocoDe, 'B', ['b3', 'b1', 'b2'])!;
    expect(r.updates).toEqual([
      { id: 'b1', sort_order: 4 },
      { id: 'b2', sort_order: 5 },
      { id: 'b3', sort_order: 3 },
    ]);
    expect(r.nova.get('a1')).toBe(1);
    expect(r.nova.get('c1')).toBe(6);
  });

  it('bloco intercalado com outro (como dois modelos do banco) continua intercalado', () => {
    const intercalado = [linha('a1', 'A', 1), linha('b1', 'B', 2), linha('a2', 'A', 3), linha('b2', 'B', 4)];
    const r = reordenarNoBloco(intercalado, blocoDe, 'A', ['a2', 'a1'])!;
    expect(r.updates).toEqual([{ id: 'a1', sort_order: 3 }, { id: 'a2', sort_order: 1 }]);
  });

  it('número repetido não serve: renumera o modelo inteiro na ordem da tela', () => {
    const repetido = [linha('a1', 'A', 1), linha('b1', 'B', 2), linha('b2', 'B', 2), linha('c1', 'C', 3)];
    const r = reordenarNoBloco(repetido, blocoDe, 'B', ['b2', 'b1'])!;
    expect([...r.nova.entries()]).toEqual([['a1', 1], ['b2', 2], ['b1', 3], ['c1', 4]]);
    expect(r.updates).toEqual([{ id: 'b1', sort_order: 3 }, { id: 'c1', sort_order: 4 }]);
  });

  it('quem não veio na lista vai para o fim do bloco, na ordem atual', () => {
    const r = reordenarNoBloco(modelo, blocoDe, 'B', ['b3'])!;
    expect([3, 4, 5].map((n) => [...r.nova.entries()].find(([, v]) => v === n)![0])).toEqual(['b3', 'b1', 'b2']);
  });

  it('nada a gravar quando a ordem pedida já é a atual, ou o bloco não existe', () => {
    expect(reordenarNoBloco(modelo, blocoDe, 'B', ['b1', 'b2', 'b3'])).toBeNull();
    expect(reordenarNoBloco(modelo, blocoDe, 'Z', ['b1'])).toBeNull();
  });
});

describe('calcularMoverBloco', () => {
  it('troca a etapa de lugar e renumera tudo 1, 2, 3', () => {
    const itens = [linha('a1', 'A', 10), linha('a2', 'A', 20), linha('b1', 'B', 30)];
    const r = calcularMoverBloco(itens, 'B', -1)!;
    expect([...r.nova.entries()]).toEqual([['b1', 1], ['a1', 2], ['a2', 3]]);
    expect(r.updates).toHaveLength(3);
  });

  it('não há movimento além das pontas', () => {
    const itens = [linha('a1', 'A', 1), linha('b1', 'B', 2)];
    expect(calcularMoverBloco(itens, 'A', -1)).toBeNull();
    expect(calcularMoverBloco(itens, 'B', 1)).toBeNull();
  });
});

describe('criarFilaDaOrdem', () => {
  const adiado = () => {
    let soltar!: () => void;
    const p = new Promise<void>((r) => { soltar = r; });
    return { p, soltar };
  };

  it('grava um clique por vez, na ordem, e propaga uma vez só no fim da rajada', async () => {
    const enfileirar = criarFilaDaOrdem();
    const passos: string[] = [];
    const primeiro = adiado();
    const propagar = vi.fn(async () => { passos.push('propagou'); });

    const v1 = enfileirar(async () => { passos.push('grava 1'); await primeiro.p; passos.push('gravou 1'); return true; }, 'pacote|x', propagar);
    const v2 = enfileirar(async () => { passos.push('grava 2'); return true; }, 'pacote|x', propagar);
    const v3 = enfileirar(async () => { passos.push('grava 3'); return true; }, 'pacote|x', propagar);
    await Promise.resolve();
    expect(passos).toEqual(['grava 1']);
    primeiro.soltar();
    await Promise.all([v1, v2, v3]);

    expect(passos).toEqual(['grava 1', 'gravou 1', 'grava 2', 'grava 3', 'propagou']);
    expect(propagar).toHaveBeenCalledTimes(1);
  });

  it('cada modelo da rajada propaga uma vez: trocar de pacote no meio não perde o primeiro', async () => {
    const enfileirar = criarFilaDaOrdem();
    const p1 = vi.fn(async () => {});
    const p2 = vi.fn(async () => {});
    await Promise.all([
      enfileirar(async () => true, 'pacote|a', p1),
      enfileirar(async () => true, 'pacote|b', p2),
    ]);
    expect(p1).toHaveBeenCalledTimes(1);
    expect(p2).toHaveBeenCalledTimes(1);
  });

  it('gravação que falhou não propaga, e não trava a fila', async () => {
    const enfileirar = criarFilaDaOrdem();
    const propagar = vi.fn(async () => {});
    await enfileirar(async () => { throw new Error('banco recusou'); }, 'tipo|x', propagar);
    expect(propagar).not.toHaveBeenCalled();
    await enfileirar(async () => true, 'tipo|x', propagar);
    expect(propagar).toHaveBeenCalledTimes(1);
  });

  it('erro na propagação não trava a próxima', async () => {
    const enfileirar = criarFilaDaOrdem();
    const falha = vi.fn(async () => { throw new Error('sem migração'); });
    await enfileirar(async () => true, 'sugestao|s', falha);
    const ok = vi.fn(async () => {});
    await enfileirar(async () => true, 'sugestao|s', ok);
    expect(ok).toHaveBeenCalledTimes(1);
  });

  // Os números de um clique são calculados em cima da tela já mudada pelos
  // anteriores. Se um deles não entrou no banco, gravar os seguintes deixava
  // o modelo com número repetido ou fora de ordem.
  it('falha descarta os cliques seguintes do mesmo modelo e desfaz do mais novo ao mais velho', async () => {
    const enfileirar = criarFilaDaOrdem();
    const passos: string[] = [];
    const primeiro = adiado();
    const propagar = vi.fn(async () => {});
    const v1 = enfileirar(async () => { await primeiro.p; return false; }, 'tipo|x', propagar, () => passos.push('desfaz 1'));
    const grava2 = vi.fn(async () => true);
    const grava3 = vi.fn(async () => true);
    const v2 = enfileirar(grava2, 'tipo|x', propagar, () => passos.push('desfaz 2'));
    const v3 = enfileirar(grava3, 'tipo|x', propagar, () => passos.push('desfaz 3'));
    primeiro.soltar();
    await Promise.all([v1, v2, v3]);

    expect(grava2).not.toHaveBeenCalled();
    expect(grava3).not.toHaveBeenCalled();
    expect(passos).toEqual(['desfaz 3', 'desfaz 2', 'desfaz 1']);
    expect(propagar).not.toHaveBeenCalled();
  });

  it('a falha não descarta outro modelo nem o clique que chega depois dela', async () => {
    const enfileirar = criarFilaDaOrdem();
    const primeiro = adiado();
    const pA = vi.fn(async () => {});
    const pB = vi.fn(async () => {});
    const desfazB = vi.fn();
    const v1 = enfileirar(async () => { await primeiro.p; throw new Error('recusou'); }, 'pacote|a', pA);
    const gravaB = vi.fn(async () => true);
    const v2 = enfileirar(gravaB, 'pacote|b', pB, desfazB);
    primeiro.soltar();
    await Promise.all([v1, v2]);
    expect(gravaB).toHaveBeenCalledTimes(1);
    expect(desfazB).not.toHaveBeenCalled();
    expect(pB).toHaveBeenCalledTimes(1);

    // Depois da falha, o modelo "a" volta a gravar normalmente.
    const gravaA = vi.fn(async () => true);
    await enfileirar(gravaA, 'pacote|a', pA);
    expect(gravaA).toHaveBeenCalledTimes(1);
    expect(pA).toHaveBeenCalledTimes(1);
  });

  // A ação nova abre a vaga dela pela fila, mas a ordem das que já existiam é
  // a mesma: não há o que levar aos eventos.
  it('propagar nulo não leva nada e não apaga a propagação de outro clique da rajada', async () => {
    const enfileirar = criarFilaDaOrdem();
    const propagar = vi.fn(async () => {});
    await Promise.all([
      enfileirar(async () => true, 'pacote|x', propagar),
      enfileirar(async () => true, 'pacote|x', null),
    ]);
    expect(propagar).toHaveBeenCalledTimes(1);

    const sozinha = vi.fn(async () => true);
    await enfileirar(sozinha, 'pacote|x', null);
    expect(sozinha).toHaveBeenCalledTimes(1);
    expect(propagar).toHaveBeenCalledTimes(1);
  });

  it('desfazer que quebra não trava a fila', async () => {
    const enfileirar = criarFilaDaOrdem();
    await enfileirar(async () => false, 'tipo|x', vi.fn(async () => {}), () => { throw new Error('tela sumiu'); });
    const grava = vi.fn(async () => true);
    await enfileirar(grava, 'tipo|x', vi.fn(async () => {}));
    expect(grava).toHaveBeenCalledTimes(1);
  });
});

describe('aplicarOrdem', () => {
  it('troca só o número, mantém o resto da linha e devolve na sequência nova', () => {
    const lista = [linha('a', 'A', 1, { what_to_do: 'texto novo' }), linha('b', 'A', 2), linha('c', 'B', 3)];
    const r = aplicarOrdem(lista, new Map([['a', 2], ['b', 1]]));
    expect(r.map((x) => [x.id, x.sort_order])).toEqual([['b', 1], ['a', 2], ['c', 3]]);
    expect(r.find((x) => x.id === 'a')!.what_to_do).toBe('texto novo');
    // Quem não muda continua o mesmo objeto.
    expect(r.find((x) => x.id === 'c')).toBe(lista[2]);
  });
});

// ── A ordem de entrega nos modelos ────────────────────────────────────────

/** O modelo depois de abrir a vaga e inserir a nova, na sequência do banco. */
const comANova = (
  itens: Linha[], id: string, bloco: string, dias: number | null, vaga: ReturnType<typeof encaixarAcaoNova>,
): Linha[] =>
  [...itens.map((x) => ({ ...x, sort_order: vaga.nova.get(x.id) ?? x.sort_order })),
    linha(id, bloco, vaga.sort_order, { days_to_delivery: dias })]
    .sort((a, b) => a.sort_order - b.sort_order);

const naSequencia = (itens: Linha[]) => [...itens].sort((a, b) => a.sort_order - b.sort_order);

/** As etapas na ordem em que aparecem (a de menor número primeiro). */
const etapas = (itens: Linha[]) => [...new Set(naSequencia(itens).map((x) => x.bloco))];

/** Cada etapa é um trecho só da sequência: nenhuma volta depois de outra começar. */
const semIntercalar = (itens: Linha[]) => {
  const seq = naSequencia(itens).map((x) => x.bloco);
  return seq.every((b, i) => i === 0 || b === seq[i - 1] || !seq.slice(0, i).includes(b));
};

const prazosDe = (itens: Linha[], bloco: string) =>
  naSequencia(itens).filter((x) => x.bloco === bloco).map((x) => x.days_to_delivery);

describe('posicaoDaAcaoNova', () => {
  it('etapa em ordem de entrega: a nova entra pelo prazo, depois das que vencem no mesmo dia', () => {
    expect(posicaoDaAcaoNova([50, 45, 45, 20], 30)).toBe(3);
    expect(posicaoDaAcaoNova([50, 45, 45, 20], 45)).toBe(3);
    expect(posicaoDaAcaoNova([50, 45, 45, 20], 60)).toBe(0);
    expect(posicaoDaAcaoNova([50, 45, null], 10)).toBe(2);
    expect(posicaoDaAcaoNova([50, 45, null], null)).toBe(3);
  });

  // Parte 4: "por padrão deixa sempre na ordem do mais recente para o mais
  // distante as ações, mesmo quando ele cria um ou quando um adm cria". Até a
  // parte 3 a etapa fora de ordem mandava a nova para o fim (a de 30 ia
  // depois da de 20).
  it('etapa fora de ordem (o caso do dono antes da renumeração): a nova entra pelo prazo mesmo assim', () => {
    expect(posicaoDaAcaoNova([45, 45, 50], 20)).toBe(3);
    expect(posicaoDaAcaoNova([45, 45, 50, 20], 30)).toBe(3);
    expect(posicaoDaAcaoNova([45, 45, 50, 20], 60)).toBe(0);
    expect(posicaoDaAcaoNova([20, 50], 30)).toBe(2);
    expect(posicaoDaAcaoNova([null, 40], 10)).toBe(2);
  });

  it('etapa vazia: o começo, que também é o fim', () => {
    expect(posicaoDaAcaoNova([], 30)).toBe(0);
  });

  it('a seta do cabeçalho em outra coluna: o fim, mesmo com a etapa por acaso em ordem de entrega', () => {
    expect(posicaoDaAcaoNova([50, 45, 20], 30, true)).toBe(3);
    expect(posicaoDaAcaoNova([50, 45, 20], 30, false)).toBe(2);
    // Fora de ordem também: a seta é a única exceção, e vale nas duas.
    expect(posicaoDaAcaoNova([45, 45, 50, 20], 30, true)).toBe(4);
  });

  it('a seta vem de escolheuOutraOrdem: outra coluna manda para o fim, a entrega crescente não', () => {
    const dias = [50, 45, 20];
    expect(posicaoDaAcaoNova(dias, 30, escolheuOutraOrdem({ colunaId: 'what_to_do', direcao: 'asc' }))).toBe(3);
    expect(posicaoDaAcaoNova(dias, 30, escolheuOutraOrdem({ colunaId: 'dias', direcao: 'desc' }))).toBe(3);
    expect(posicaoDaAcaoNova(dias, 30, escolheuOutraOrdem({ colunaId: 'dias', direcao: 'asc' }))).toBe(2);
    expect(posicaoDaAcaoNova(dias, 30, escolheuOutraOrdem(null))).toBe(2);
  });
});

describe('escolheuOutraOrdem', () => {
  it('sem seta, ou com a entrega crescente (a própria ordem de entrega): não', () => {
    expect(escolheuOutraOrdem(null)).toBe(false);
    expect(escolheuOutraOrdem(undefined)).toBe(false);
    expect(escolheuOutraOrdem({ colunaId: 'dias', direcao: 'asc' })).toBe(false);
  });

  it('qualquer outra coluna, ou a entrega ao contrário: sim', () => {
    expect(escolheuOutraOrdem({ colunaId: 'what_to_do', direcao: 'asc' })).toBe(true);
    expect(escolheuOutraOrdem({ colunaId: 'dias', direcao: 'desc' })).toBe(true);
    expect(escolheuOutraOrdem({ colunaId: 'editable', direcao: 'asc' })).toBe(true);
    expect(escolheuOutraOrdem({ colunaId: 'coluna-personalizada', direcao: 'asc' })).toBe(true);
  });

  it('é a mesma regra das telas de evento e de operação (escolheuOutraColuna)', () => {
    const setas = [
      null, { colunaId: 'dias', direcao: 'asc' as const }, { colunaId: 'dias', direcao: 'desc' as const },
      { colunaId: 'what_to_do', direcao: 'asc' as const }, { colunaId: 'hideable', direcao: 'desc' as const },
    ];
    for (const seta of setas) expect(escolheuOutraOrdem(seta)).toBe(escolheuOutraColuna(seta));
  });
});

describe('encaixarAcaoNova', () => {
  const modelo = [
    linha('a1', 'A', 1), linha('a2', 'A', 2), linha('a3', 'A', 3),
    linha('b1', 'B', 4), linha('b2', 'B', 5),
  ];

  it('no meio da etapa: as que vêm depois andam uma casa e a etapa não sai do lugar', () => {
    const v = encaixarAcaoNova(modelo, blocoDe, 'A', 1);
    expect(v.sort_order).toBe(2);
    expect(v.updates).toEqual([
      { id: 'a2', sort_order: 3 }, { id: 'a3', sort_order: 4 },
      { id: 'b1', sort_order: 5 }, { id: 'b2', sort_order: 6 },
    ]);
    const depois = comANova(modelo, 'nova', 'A', null, v);
    expect(ids(depois)).toEqual(['a1', 'nova', 'a2', 'a3', 'b1', 'b2']);
    expect(etapas(depois)).toEqual(['A', 'B']);
  });

  // Antes a nova recebia o maior número do modelo mais um: ficava no fim da
  // etapa A, mas com número depois de toda a etapa B.
  it('no fim de uma etapa que não é a última: número dentro da etapa, sem intercalar com a seguinte', () => {
    const v = encaixarAcaoNova(modelo, blocoDe, 'A', 3);
    expect(v.sort_order).toBe(4);
    expect(v.updates).toEqual([{ id: 'b1', sort_order: 5 }, { id: 'b2', sort_order: 6 }]);
    const depois = comANova(modelo, 'nova', 'A', null, v);
    expect(ids(depois)).toEqual(['a1', 'a2', 'a3', 'nova', 'b1', 'b2']);
    expect(semIntercalar(depois)).toBe(true);
  });

  it('com buraco entre as vizinhas, usa um número do buraco e nada mais muda', () => {
    const deDez = [linha('a1', 'A', 10), linha('a2', 'A', 20), linha('b1', 'B', 30)];
    expect(encaixarAcaoNova(deDez, blocoDe, 'A', 1)).toMatchObject({ sort_order: 15, updates: [] });
    expect(encaixarAcaoNova(deDez, blocoDe, 'A', 2)).toMatchObject({ sort_order: 25, updates: [] });
  });

  it('no fim da última etapa: o fim do modelo, sem mexer em ninguém', () => {
    expect(encaixarAcaoNova(modelo, blocoDe, 'B', 2)).toMatchObject({ sort_order: 6, updates: [] });
  });

  it('etapa nova vai para o fim do modelo; modelo vazio começa no 1', () => {
    expect(encaixarAcaoNova(modelo, blocoDe, 'C', 0)).toMatchObject({ sort_order: 6, updates: [] });
    expect(encaixarAcaoNova([], blocoDe, 'C', 0)).toMatchObject({ sort_order: 1, updates: [] });
  });

  it('no topo do modelo o número não fica negativo nem zero', () => {
    const v = encaixarAcaoNova(modelo, blocoDe, 'A', 0);
    expect(v.sort_order).toBe(1);
    expect(v.updates.map((u) => u.sort_order)).toEqual([2, 3, 4, 5, 6]);
  });

  it('número repetido no caminho também se desfaz, na ordem em que estava', () => {
    const repetido = [linha('a1', 'A', 1), linha('a2', 'A', 2), linha('b1', 'B', 2), linha('b2', 'B', 3)];
    const v = encaixarAcaoNova(repetido, blocoDe, 'A', 1);
    const depois = comANova(repetido, 'nova', 'A', null, v);
    expect(ids(depois)).toEqual(['a1', 'nova', 'a2', 'b1', 'b2']);
    expect(new Set(depois.map((x) => x.sort_order)).size).toBe(depois.length);
  });

  it('o caso do dono depois da renumeração: 50, 45, 45, 20 recebe a de 30 antes da de 20', () => {
    const social = [
      linha('ação teste', 'Comercial', 1, { days_to_delivery: 50 }),
      linha('Enviar contrato', 'Comercial', 2, { days_to_delivery: 45 }),
      linha('teste', 'Comercial', 3, { days_to_delivery: 45 }),
      linha('teste 2 ação', 'Comercial', 4, { days_to_delivery: 20 }),
      linha('Montagem', 'Dia do evento', 5, { days_to_delivery: 0 }),
    ];
    const v = encaixarAcaoNova(social, blocoDe, 'Comercial', posicaoDaAcaoNova(prazosDe(social, 'Comercial'), 30));
    const depois = comANova(social, 'nova', 'Comercial', 30, v);
    expect(prazosDe(depois, 'Comercial')).toEqual([50, 45, 45, 30, 20]);
    expect(etapas(depois)).toEqual(['Comercial', 'Dia do evento']);
    expect(semIntercalar(depois)).toBe(true);
  });

  it('várias seguidas numa etapa em ordem: ela continua em ordem, sem intercalar e sem número repetido', () => {
    let m: Linha[] = [
      linha('a1', 'A', 1, { days_to_delivery: 50 }), linha('a2', 'A', 2, { days_to_delivery: 20 }),
      linha('b1', 'B', 3, { days_to_delivery: 10 }), linha('c1', 'C', 4, { days_to_delivery: 5 }),
    ];
    [30, 60, null, 20, -3, 45, 0, 20].forEach((d, i) => {
      const v = encaixarAcaoNova(m, blocoDe, 'A', posicaoDaAcaoNova(prazosDe(m, 'A'), d));
      m = comANova(m, `n${i}`, 'A', d, v);
      expect(estaNaOrdemDeEntrega(prazosDe(m, 'A'))).toBe(true);
      expect(etapas(m)).toEqual(['A', 'B', 'C']);
      expect(semIntercalar(m)).toBe(true);
      expect(new Set(m.map((x) => x.sort_order)).size).toBe(m.length);
    });
    expect(prazosDe(m, 'A')).toEqual([60, 50, 45, 30, 20, 20, 20, 0, -3, null]);
  });

  // Parte 4: a etapa como o dono viu (45, 45, 50, 20), ainda sem a
  // renumeração. Até a parte 3 a de 30 ia para o fim, depois da de 20.
  it('o caso do dono antes da renumeração: 45, 45, 50, 20 recebe a de 30 depois da de 50, sem intercalar', () => {
    const social = [
      linha('Enviar contrato', 'Comercial', 1, { days_to_delivery: 45 }),
      linha('teste', 'Comercial', 2, { days_to_delivery: 45 }),
      linha('ação teste', 'Comercial', 3, { days_to_delivery: 50 }),
      linha('teste 2 ação', 'Comercial', 4, { days_to_delivery: 20 }),
      linha('Montagem', 'Dia do evento', 5, { days_to_delivery: 0 }),
    ];
    const v = encaixarAcaoNova(social, blocoDe, 'Comercial', posicaoDaAcaoNova(prazosDe(social, 'Comercial'), 30));
    const depois = comANova(social, 'nova', 'Comercial', 30, v);
    expect(prazosDe(depois, 'Comercial')).toEqual([45, 45, 50, 30, 20]);
    expect(etapas(depois)).toEqual(['Comercial', 'Dia do evento']);
    expect(semIntercalar(depois)).toBe(true);
    expect(new Set(depois.map((x) => x.sort_order)).size).toBe(depois.length);
  });

  it('com a seta em outra coluna, a nova vai para o fim da etapa (sem intercalar com a seguinte)', () => {
    const porNome = [
      linha('a', 'A', 1, { what_to_do: 'Briefing', days_to_delivery: 20 }),
      linha('b', 'A', 2, { what_to_do: 'Cardápio', days_to_delivery: 50 }),
      linha('c', 'B', 3, { days_to_delivery: 5 }),
    ];
    const seta = escolheuOutraOrdem({ colunaId: 'what_to_do', direcao: 'asc' });
    const v = encaixarAcaoNova(porNome, blocoDe, 'A', posicaoDaAcaoNova(prazosDe(porNome, 'A'), 30, seta));
    const depois = comANova(porNome, 'nova', 'A', 30, v);
    expect(prazosDe(depois, 'A')).toEqual([20, 50, 30]);
    expect(semIntercalar(depois)).toBe(true);
  });
});

describe('moverPeloPrazo', () => {
  const etapa = [
    linha('a', 'A', 1, { days_to_delivery: 50 }),
    linha('b', 'A', 2, { days_to_delivery: 45 }),
    linha('c', 'A', 3, { days_to_delivery: 20 }),
  ];

  it('etapa em ordem de entrega: o prazo que passa outra leva a ação ao lugar novo', () => {
    expect(moverPeloPrazo(etapa, 'c', 48)).toEqual(['a', 'c', 'b']);
    expect(moverPeloPrazo(etapa, 'a', 10)).toEqual(['b', 'c', 'a']);
  });

  it('prazo ajustado sem passar ninguém, ou empatando com a vizinha: a linha fica', () => {
    expect(moverPeloPrazo(etapa, 'b', 46)).toBeNull();
    expect(moverPeloPrazo(etapa, 'b', 50)).toBeNull();
    expect(moverPeloPrazo(etapa, 'c', 45)).toBeNull();
  });

  it('passou do empate: vai para depois das que vencem no mesmo dia', () => {
    expect(moverPeloPrazo(etapa, 'c', 50)).toEqual(['a', 'c', 'b']);
  });

  it('sem prazo vai para o fim; depois do evento fica antes do sem prazo', () => {
    const comSem = [
      linha('a', 'A', 1, { days_to_delivery: 50 }),
      linha('b', 'A', 2, { days_to_delivery: 20 }),
      linha('s', 'A', 3, { days_to_delivery: null }),
    ];
    expect(moverPeloPrazo(comSem, 'a', null)).toEqual(['b', 's', 'a']);
    expect(moverPeloPrazo(comSem, 'a', -2)).toEqual(['b', 'a', 's']);
    expect(moverPeloPrazo(comSem, 's', 30)).toEqual(['a', 's', 'b']);
  });

  // Parte 4: sem a pré-condição. Até a parte 3 a etapa fora de ordem não
  // mexia em nada; agora o prazo mudado leva a ação ao lugar do prazo nela
  // também (só a seta em outra coluna segura a linha).
  describe('etapa fora de ordem (45, 45, 50)', () => {
    const fora = [
      linha('a', 'A', 1, { days_to_delivery: 45 }),
      linha('b', 'A', 2, { days_to_delivery: 45 }),
      linha('c', 'A', 3, { days_to_delivery: 50 }),
    ];

    it('o prazo mudado leva a ação ao lugar do prazo mesmo assim', () => {
      expect(moverPeloPrazo(fora, 'a', 10)).toEqual(['b', 'c', 'a']);
      expect(moverPeloPrazo(fora, 'c', 46)).toEqual(['c', 'a', 'b']);
      expect(moverPeloPrazo(fora, 'b', 60)).toEqual(['b', 'a', 'c']);
    });

    it('a linha que já está no lugar do prazo novo fica', () => {
      // A de 50 virou 40: depois das duas de 45, que é onde ela já está.
      expect(moverPeloPrazo(fora, 'c', 40)).toBeNull();
    });

    it('prazo igual ao de antes não mexe: sair do campo não arruma a etapa sozinho', () => {
      expect(moverPeloPrazo(fora, 'a', 45)).toBeNull();
      expect(moverPeloPrazo(fora, 'c', 50)).toBeNull();
    });

    it('a seta em outra coluna segura a linha', () => {
      expect(moverPeloPrazo(fora, 'a', 10, true)).toBeNull();
    });
  });

  it('ação que não é da etapa: nada muda', () => {
    expect(moverPeloPrazo(etapa, 'x', 10)).toBeNull();
  });

  it('a seta do cabeçalho em outra coluna: a linha fica, mesmo com a etapa em ordem de entrega', () => {
    expect(moverPeloPrazo(etapa, 'c', 48, true)).toBeNull();
    expect(moverPeloPrazo(etapa, 'c', 48, false)).toEqual(['a', 'c', 'b']);
  });

  it('com reordenarNoBloco, a etapa troca só os números dela e não sai do lugar', () => {
    const m = [...etapa, linha('d', 'B', 4, { days_to_delivery: 5 })];
    const r = reordenarNoBloco(m, blocoDe, 'A', moverPeloPrazo(etapa, 'c', 48)!)!;
    expect(r.updates).toEqual([{ id: 'b', sort_order: 3 }, { id: 'c', sort_order: 2 }]);
  });
});

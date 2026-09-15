// A ordem do checklist é decisão de gente — estes testes são o que impede ela
// de voltar a ser decisão da data.
import { describe, it, expect } from 'vitest';
import {
  PASSO_DA_ORDEM,
  moverItem,
  numerarOrdem,
  ordenarPorColuna,
  podeArrastarAcao,
  proximaDirecao,
  proximaOrdemDeBloco,
  proximaOrdemNoBloco,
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

  it('por prazo e por data de entrega', () => {
    expect(ids(ordenarPorColuna(linhas, nativa('dias'), 'asc'))).toEqual(['a', 'c', 'b']);
    expect(ids(ordenarPorColuna(linhas, nativa('data'), 'desc'))).toEqual(['a', 'c', 'b']);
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

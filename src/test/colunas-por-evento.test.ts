// Coluna criada dentro de um evento aparece SÓ naquele evento.
//
// Antes a coluna se prendia ao nome do bloco, e "Posts" existe em todas as
// campanhas: criar uma coluna para o Posts da Páscoa punha a coluna no Posts do
// Natal também. Estes testes travam a regra nova sem mexer na antiga.
import { describe, it, expect } from 'vitest';
import {
  colunasDaEtapa, colunasDoEvento, colunaDeUmEvento, colunasParaRenomear, type ColunaPersonalizada,
} from '@/lib/colunas-store';

const col = (p: Partial<ColunaPersonalizada>): ColunaPersonalizada => ({
  id: p.id ?? 'c', label: p.label ?? 'X', tipo: 'texto', opcoes: [], escopo: 'ambos',
  etapas: [], sort_order: 0, active: true, sistema: false, chave: null,
  suggested_event_id: null, operacao_tipo_key: null, pacote_categoria: null, pacote_subcategoria: null,
  evento_id: null, todas_etapas: false, ...p,
});

const PASCOA = 'sug-pascoa';
const NATAL = 'sug-natal';
const ids = (cs: ColunaPersonalizada[]) => cs.map((c) => c.id);

describe('coluna global (a de sempre) não muda', () => {
  const global = col({ id: 'g', escopo: 'campanha', etapas: ['Posts'] });

  it('aparece no bloco com aquele nome em qualquer campanha', () => {
    expect(ids(colunasDaEtapa([global], 'campanha', 'Posts', { sugestaoId: PASCOA }))).toEqual(['g']);
    expect(ids(colunasDaEtapa([global], 'campanha', 'Posts', { sugestaoId: NATAL }))).toEqual(['g']);
  });

  it('continua funcionando sem contexto de evento (telas antigas)', () => {
    expect(ids(colunasDaEtapa([global], 'campanha', 'Posts'))).toEqual(['g']);
  });

  it('ignora acento e caixa no nome do bloco', () => {
    const c = col({ id: 'g2', escopo: 'campanha', etapas: ['Pré-Produção'] });
    expect(ids(colunasDaEtapa([c], 'campanha', 'pre-producao'))).toEqual(['g2']);
  });

  it('não aparece em bloco não marcado', () => {
    expect(colunasDaEtapa([global], 'campanha', 'E-mail MKT')).toEqual([]);
  });
});

describe('coluna de UMA campanha', () => {
  const daPascoa = col({ id: 'p', escopo: 'campanha', suggested_event_id: PASCOA, etapas: ['Posts'] });

  it('aparece no Posts da Páscoa', () => {
    expect(ids(colunasDaEtapa([daPascoa], 'campanha', 'Posts', { sugestaoId: PASCOA }))).toEqual(['p']);
  });

  it('NÃO aparece no Posts do Natal, mesmo o nome batendo', () => {
    // O caso que motivou tudo.
    expect(colunasDaEtapa([daPascoa], 'campanha', 'Posts', { sugestaoId: NATAL })).toEqual([]);
  });

  it('sem saber de qual campanha é a tabela, esconde em vez de vazar', () => {
    expect(colunasDaEtapa([daPascoa], 'campanha', 'Posts')).toEqual([]);
    expect(colunasDaEtapa([daPascoa], 'campanha', 'Posts', { sugestaoId: null })).toEqual([]);
  });

  it('não aparece em bloco da Páscoa que não foi escolhido', () => {
    expect(colunasDaEtapa([daPascoa], 'campanha', 'E-mail MKT', { sugestaoId: PASCOA })).toEqual([]);
  });

  it('não aparece na tabela de operação', () => {
    expect(colunasDaEtapa([daPascoa], 'operacao', 'Posts', { sugestaoId: PASCOA })).toEqual([]);
  });
});

describe('"todos os blocos" do evento', () => {
  const todas = col({ id: 't', escopo: 'campanha', suggested_event_id: PASCOA, todas_etapas: true });

  it('aparece em qualquer bloco da campanha', () => {
    for (const bloco of ['Posts', 'E-mail MKT', 'Produção de fotos']) {
      expect(ids(colunasDaEtapa([todas], 'campanha', bloco, { sugestaoId: PASCOA }))).toEqual(['t']);
    }
  });

  it('inclusive num bloco criado depois (por isso é marca, não lista)', () => {
    expect(ids(colunasDaEtapa([todas], 'campanha', 'Bloco que não existia', { sugestaoId: PASCOA }))).toEqual(['t']);
  });

  it('mas continua só naquela campanha', () => {
    expect(colunasDaEtapa([todas], 'campanha', 'Posts', { sugestaoId: NATAL })).toEqual([]);
  });
});

describe('coluna de UM tipo de operação', () => {
  const doCasamento = col({ id: 'o', escopo: 'operacao', operacao_tipo_key: 'casamento', etapas: ['Pré-produção'] });

  it('aparece nas operações daquele tipo', () => {
    expect(ids(colunasDaEtapa([doCasamento], 'operacao', 'Pré-produção', { tipoKey: 'casamento' }))).toEqual(['o']);
  });

  it('não aparece em outro tipo nem sem o tipo', () => {
    expect(colunasDaEtapa([doCasamento], 'operacao', 'Pré-produção', { tipoKey: '15-anos' })).toEqual([]);
    expect(colunasDaEtapa([doCasamento], 'operacao', 'Pré-produção')).toEqual([]);
  });

  it('não aparece em campanha', () => {
    expect(colunasDaEtapa([doCasamento], 'campanha', 'Pré-produção', { tipoKey: 'casamento' })).toEqual([]);
  });
});

describe('o que vale para todas', () => {
  it('coluna do sistema aparece sempre, em qualquer evento', () => {
    const sis = col({ id: 's', sistema: true, chave: 'status', tipo: 'sistema' });
    expect(ids(colunasDaEtapa([sis], 'campanha', 'Qualquer', { sugestaoId: NATAL }))).toEqual(['s']);
  });

  it('coluna desligada não aparece em lugar nenhum', () => {
    const off = col({ id: 'off', escopo: 'campanha', suggested_event_id: PASCOA, todas_etapas: true, active: false });
    expect(colunasDaEtapa([off], 'campanha', 'Posts', { sugestaoId: PASCOA })).toEqual([]);
  });

  it('mantém a ordem recebida', () => {
    const a = col({ id: 'a', escopo: 'campanha', etapas: ['Posts'] });
    const b = col({ id: 'b', escopo: 'campanha', suggested_event_id: PASCOA, todas_etapas: true });
    expect(ids(colunasDaEtapa([b, a], 'campanha', 'Posts', { sugestaoId: PASCOA }))).toEqual(['b', 'a']);
  });
});

describe('gerenciar as colunas de um evento', () => {
  const lista = [
    col({ id: 'global', escopo: 'campanha', etapas: ['Posts'] }),
    col({ id: 'p1', escopo: 'campanha', suggested_event_id: PASCOA }),
    col({ id: 'p2', escopo: 'campanha', suggested_event_id: PASCOA, active: false }),
    col({ id: 'n1', escopo: 'campanha', suggested_event_id: NATAL }),
    col({ id: 'op', escopo: 'operacao', operacao_tipo_key: 'casamento' }),
    col({ id: 'sis', sistema: true, chave: 'status', tipo: 'sistema' }),
  ];

  it('lista só as da campanha, inclusive as desligadas', () => {
    expect(ids(colunasDoEvento(lista, { modulo: 'campanha', sugestaoId: PASCOA, nome: 'Páscoa', blocos: [] }))).toEqual(['p1', 'p2']);
  });

  it('lista só as do tipo de operação', () => {
    expect(ids(colunasDoEvento(lista, { modulo: 'operacao', tipoKey: 'casamento', nome: 'Casamento', blocos: [] }))).toEqual(['op']);
  });

  it('sabe dizer se uma coluna é de um evento só', () => {
    expect(colunaDeUmEvento(lista[0])).toBe(false);
    expect(colunaDeUmEvento(lista[1])).toBe(true);
    expect(colunaDeUmEvento(lista[4])).toBe(true);
  });
});

describe('renomear um bloco dentro do evento', () => {
  const lista = [
    col({ id: 'posts', escopo: 'campanha', suggested_event_id: PASCOA, etapas: ['Posts'] }),
    col({ id: 'todas', escopo: 'campanha', suggested_event_id: PASCOA, todas_etapas: true }),
    col({ id: 'outra', escopo: 'campanha', suggested_event_id: NATAL, etapas: ['Posts'] }),
    col({ id: 'global', escopo: 'campanha', etapas: ['Posts'] }),
    col({ id: 'ja', escopo: 'campanha', suggested_event_id: PASCOA, etapas: ['Posts', 'Posts IG'] }),
  ];

  it('pega só as colunas daquele evento marcadas no bloco', () => {
    expect(ids(colunasParaRenomear(lista, { sugestaoId: PASCOA }, 'Posts', 'Posts IG'))).toEqual(['posts']);
  });

  it('ignora "todos os blocos", outra campanha, coluna global e quem já tem o nome novo', () => {
    const r = ids(colunasParaRenomear(lista, { sugestaoId: PASCOA }, 'Posts', 'Posts IG'));
    for (const fora of ['todas', 'outra', 'global', 'ja']) expect(r).not.toContain(fora);
  });

  it('compara sem acento nem caixa', () => {
    const c = [col({ id: 'p', escopo: 'operacao', operacao_tipo_key: 'casamento', etapas: ['Pré-produção'] })];
    expect(ids(colunasParaRenomear(c, { tipoKey: 'casamento' }, 'pre-producao', 'Preparação'))).toEqual(['p']);
  });

  it('sem dono informado, não mexe em nada', () => {
    expect(colunasParaRenomear(lista, {}, 'Posts', 'Posts IG')).toEqual([]);
  });
});

describe('coluna de um PACOTE (aba Ações padrão)', () => {
  const doPacote = col({
    id: 'k', escopo: 'campanha', pacote_categoria: 'comemorativas', pacote_subcategoria: 'Principais', etapas: ['Posts'],
  });
  const PRINCIPAIS = { categoria: 'comemorativas', subcategoria: 'Principais' };

  it('aparece em evento da mesma categoria e subcategoria', () => {
    expect(ids(colunasDaEtapa([doPacote], 'campanha', 'Posts', PRINCIPAIS))).toEqual(['k']);
  });

  it('vale também na campanha do catálogo que tem essa categoria', () => {
    expect(ids(colunasDaEtapa([doPacote], 'campanha', 'Posts', { sugestaoId: PASCOA, ...PRINCIPAIS }))).toEqual(['k']);
  });

  it('não aparece em outra subcategoria, nem sem categoria', () => {
    expect(colunasDaEtapa([doPacote], 'campanha', 'Posts', { categoria: 'comemorativas', subcategoria: 'Facultativas' })).toEqual([]);
    expect(colunasDaEtapa([doPacote], 'campanha', 'Posts', { sugestaoId: PASCOA })).toEqual([]);
  });

  it('não aparece em operação', () => {
    expect(colunasDaEtapa([doPacote], 'operacao', 'Posts', PRINCIPAIS)).toEqual([]);
  });

  it('gerenciar e renomear enxergam o pacote', () => {
    expect(ids(colunasDoEvento([doPacote], { modulo: 'pacote', ...PRINCIPAIS, nome: 'x', blocos: [] }))).toEqual(['k']);
    expect(ids(colunasParaRenomear([doPacote], PRINCIPAIS, 'Posts', 'Posts IG'))).toEqual(['k']);
    expect(colunaDeUmEvento(doPacote)).toBe(true);
  });
});

describe('coluna de UM BUFFET (um evento do calendário dele)', () => {
  const EV_ANA = 'ev-ana';
  const EV_BIA = 'ev-bia';
  // O caso: o admin está atendendo a Ana e cria um campo que só ela usa.
  const daAna = col({ id: 'a', escopo: 'campanha', evento_id: EV_ANA, etapas: ['Posts'] });

  it('aparece no Posts do evento da Ana', () => {
    expect(ids(colunasDaEtapa([daAna], 'campanha', 'Posts', { eventoId: EV_ANA }))).toEqual(['a']);
  });

  it('NÃO aparece no mesmo bloco do evento da Bia', () => {
    expect(colunasDaEtapa([daAna], 'campanha', 'Posts', { eventoId: EV_BIA })).toEqual([]);
  });

  it('sem saber de qual evento é a tabela, esconde em vez de vazar', () => {
    // Mesma escolha da coluna de campanha: faltar numa tela esquecida é melhor
    // do que aparecer no calendário do cliente errado.
    expect(colunasDaEtapa([daAna], 'campanha', 'Posts')).toEqual([]);
    expect(colunasDaEtapa([daAna], 'campanha', 'Posts', { eventoId: null })).toEqual([]);
  });

  it('não escapa pelo pacote nem pela campanha do evento em que está', () => {
    const contexto = { eventoId: EV_BIA, sugestaoId: PASCOA, categoria: 'comemorativas', subcategoria: 'Principais' };
    expect(colunasDaEtapa([daAna], 'campanha', 'Posts', contexto)).toEqual([]);
  });

  it('não aparece em operação', () => {
    expect(colunasDaEtapa([daAna], 'operacao', 'Posts', { eventoId: EV_ANA })).toEqual([]);
  });

  it('a coluna global continua aparecendo ao lado dela', () => {
    const global = col({ id: 'g', escopo: 'campanha', etapas: ['Posts'] });
    expect(ids(colunasDaEtapa([global, daAna], 'campanha', 'Posts', { eventoId: EV_ANA }))).toEqual(['g', 'a']);
  });

  it('gerenciar e renomear enxergam o buffet', () => {
    expect(ids(colunasDoEvento([daAna], { modulo: 'buffet', eventoId: EV_ANA, nome: 'Casamento', blocos: [] }))).toEqual(['a']);
    expect(colunasDoEvento([daAna], { modulo: 'buffet', eventoId: EV_BIA, nome: 'x', blocos: [] })).toEqual([]);
    expect(ids(colunasParaRenomear([daAna], { eventoId: EV_ANA }, 'Posts', 'Posts IG'))).toEqual(['a']);
    expect(colunaDeUmEvento(daAna)).toBe(true);
  });
});

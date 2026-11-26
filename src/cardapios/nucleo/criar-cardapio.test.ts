import { describe, expect, it } from 'vitest';
import { REGRAS } from '@/cardapios/testes/catalogo-mini';
import { criarCardapio } from './criar-cardapio';
import { cardapioSchema } from './modelo';

describe('criarCardapio', () => {
  const cardapio = criarCardapio({ id: 'c1', nome: 'Casamento Ana e Leo', agora: '2026-09-16T12:00:00.000Z', convidados: 120 }, REGRAS);

  it('cria um rascunho válido na etapa 1 (Modelo) do fluxo 3 (02/10/2026, sem a Estrutura), sem partes e sem serviços', () => {
    expect(cardapioSchema.parse(cardapio)).toEqual(cardapio);
    expect(cardapio).toMatchObject({
      etapa: 1,
      fluxo: 3,
      servicos: [],
      formatoProprio: null,
      status: 'rascunho',
      servicoId: null,
      tipoId: null,
      convidados: 120,
      secoes: [],
      criadoEm: '2026-09-16T12:00:00.000Z',
      atualizadoEm: '2026-09-16T12:00:00.000Z',
    });
  });

  it('copia a equipe, deixando automática a linha com regra por convidados', () => {
    expect(cardapio.equipe.map((l) => [l.id, l.quantidade, l.regraId, l.valorDiaria])).toEqual([
      ['coordenacao', 1, 'coordenacao', 300],
      ['ilha', 0, 'ilha', 180],
      ['garcom', null, 'garcom', 180],
      ['recepcionista', 1, 'recepcionista', 120],
      ['cozinheiro', 1, 'cozinheiro', 300],
      ['auxiliar', 1, 'auxiliar', 150],
    ]);
  });

  it('copia outros custos e percentuais', () => {
    expect(cardapio.outrosCustos.map((o) => [o.id, o.valor, o.porConvidado, o.grupoResumo])).toEqual([
      ['frete', 150, false, 'frete'],
      ['loucas-e-materiais', 10, true, 'loucasQuebras'],
      ['quebras', 2, true, 'loucasQuebras'],
      ['gelo', 1.5, true, 'cmv'],
      ['descartaveis-e-limpeza', 1.5, true, 'cmv'],
      ['decoracao', 2, true, 'decoracao'],
    ]);
    expect(cardapio.percentuais).toEqual({ margemPct: 40, comissaoPct: 0, impostoPct: 0 });
  });

  it('não altera as regras ao editar a cópia', () => {
    cardapio.equipe[0].valorDiaria = 999;
    expect(REGRAS.equipe[0].valorDiaria).toBe(300);
  });
});

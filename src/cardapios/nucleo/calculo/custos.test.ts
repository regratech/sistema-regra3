import { describe, expect, it } from 'vitest';
import { REGRAS } from '@/cardapios/testes/catalogo-mini';
import type { LinhaEquipe, OutroCusto } from '../modelo';
import { calcularEquipe, calcularOutrosCustos } from './custos';

const equipe: LinhaEquipe[] = REGRAS.equipe.map((r) => ({
  id: r.id,
  nome: r.nome,
  quantidade: r.quantidade.tipo === 'fixa' ? r.quantidade.valor : null,
  regraId: r.id,
  diarias: r.diarias,
  valorDiaria: r.valorDiaria,
}));

const outros: OutroCusto[] = REGRAS.outrosValores.map((o) => ({
  id: o.id,
  nome: o.nome,
  valor: o.quantidade * o.valor,
  porConvidado: o.calculo === 'porConvidado',
  grupoResumo: o.grupoResumo,
}));

const garcons = (convidados: number) => calcularEquipe(equipe, REGRAS, convidados).linhas.find((l) => l.id === 'garcom')!;

describe('calcularEquipe', () => {
  it('reproduz a equipe da planilha com 100 convidados (R$ 1.770)', () => {
    const r = calcularEquipe(equipe, REGRAS, 100);
    expect(r.linhas.map((l) => [l.id, l.quantidade, l.total])).toEqual([
      ['coordenacao', 1, 300],
      ['ilha', 0, 0],
      ['garcom', 5, 900],
      ['recepcionista', 1, 120],
      ['cozinheiro', 1, 300],
      ['auxiliar', 1, 150],
    ]);
    expect(r.total).toBe(1770);
    expect(r.avisos).toEqual([]);
  });

  it('calcula 1 garçom a cada 20 convidados, arredondando como o Excel', () => {
    expect(garcons(30)).toMatchObject({ quantidade: 2, automatica: true });
    expect(garcons(25).quantidade).toBe(1);
    expect(garcons(10).quantidade).toBe(1);
    expect(garcons(0).quantidade).toBe(0);
  });

  it('respeita a quantidade digitada', () => {
    const editada = equipe.map((l) => (l.id === 'garcom' ? { ...l, quantidade: 3 } : l));
    const garcom = calcularEquipe(editada, REGRAS, 100).linhas.find((l) => l.id === 'garcom')!;
    expect(garcom).toMatchObject({ quantidade: 3, automatica: false, total: 540 });
  });

  it('avisa quando a regra automática não existe', () => {
    const r = calcularEquipe([{ id: 'extra', nome: 'Extra', quantidade: null, regraId: 'sumiu', diarias: 1, valorDiaria: 100 }], REGRAS, 100);
    expect(r.linhas[0]).toMatchObject({ quantidade: 0, total: 0 });
    expect(r.avisos).toEqual([{ tipo: 'regraInexistente', linhaId: 'extra' }]);
  });
});

describe('calcularOutrosCustos', () => {
  it('reproduz os outros valores da planilha com 100 convidados (R$ 1.850)', () => {
    expect(calcularOutrosCustos(outros, 100).map((o) => [o.id, o.total])).toEqual([
      ['frete', 150],
      ['loucas-e-materiais', 1000],
      ['quebras', 200],
      ['gelo', 150],
      ['descartaveis-e-limpeza', 150],
      ['decoracao', 200],
    ]);
  });

  it('mantém valores fixos quando os convidados mudam', () => {
    expect(calcularOutrosCustos(outros, 50).map((o) => o.total)).toEqual([150, 500, 100, 75, 75, 100]);
  });
});

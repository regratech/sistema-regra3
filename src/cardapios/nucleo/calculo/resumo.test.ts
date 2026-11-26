import { describe, expect, it } from 'vitest';
import type { ResultadoOutroCusto } from './custos';
import { calcularAdicional, calcularResumo, margemParaPreco } from './resumo';

const outro = (id: string, total: number, grupoResumo: ResultadoOutroCusto['grupoResumo']): ResultadoOutroCusto => ({
  id,
  nome: id,
  valor: total / 100,
  porConvidado: true,
  grupoResumo,
  total,
});

// Outros valores da planilha com 100 convidados
const OUTROS = [
  outro('frete', 150, 'frete'),
  outro('loucas', 1000, 'loucasQuebras'),
  outro('quebras', 200, 'loucasQuebras'),
  outro('gelo', 150, 'cmv'),
  outro('descartaveis', 150, 'cmv'),
  outro('decoracao', 200, 'decoracao'),
];
const SEM_TAXAS = { margemPct: 40, comissaoPct: 0, impostoPct: 0 };

describe('calcularResumo', () => {
  // Exemplo da planilha Almoço/Jantar: custo dos blocos 4.213,7635 (seção 6.6 do design)
  const exemplo = calcularResumo({ custoSecoes: 4213.7635, equipe: 1770, outros: OUTROS, percentuais: SEM_TAXAS, convidados: 100 });

  it('monta CMV e subtotal sem somar a coluna "por pessoa" (correção E1)', () => {
    expect(exemplo.cmv).toBeCloseTo(4513.7635, 6);
    expect(exemplo.loucasQuebras).toBe(1200);
    expect(exemplo).toMatchObject({ equipe: 1770, frete: 150, decoracao: 200, outros: 0 });
    expect(exemplo.subtotal).toBeCloseTo(7833.7635, 6);
  });

  it('aplica a margem e calcula o preço por convidado', () => {
    expect(exemplo.comMargem).toBeCloseTo(13056.2725, 6);
    expect(exemplo.preco).toBeCloseTo(13056.2725, 6);
    expect(exemplo.lucro).toBeCloseTo(5222.509, 6);
    expect(exemplo.porConvidado).toBeCloseTo(130.562725, 6);
    expect(exemplo).toMatchObject({ encargos: 0, abaixoDoCusto: false });
  });

  it('traz as linhas com valor por convidado e percentual sobre o preço com margem', () => {
    expect(exemplo.linhas.map((l) => l.chave)).toEqual(['alimentosBebidas', 'equipe', 'loucasQuebras', 'frete', 'decoracao', 'outros']);
    const equipe = exemplo.linhas[1];
    expect(equipe).toMatchObject({ rotulo: 'Equipe', valor: 1770, porConvidado: 17.7 });
    expect(equipe.percentual).toBeCloseTo((1770 * 100) / 13056.2725, 6);
    const somaPercentuais = exemplo.linhas.reduce((total, l) => total + l.percentual, 0);
    expect(somaPercentuais).toBeCloseTo(60, 6);
  });

  it('aplica a comissão e soma os encargos fiscais à parte', () => {
    const r = calcularResumo({ custoSecoes: 600, equipe: 0, outros: [], percentuais: { margemPct: 40, comissaoPct: 20, impostoPct: 15 }, convidados: 10 });
    expect(r.comMargem).toBeCloseTo(1000, 10);
    expect(r.preco).toBeCloseTo(1250, 10);
    expect(r.encargos).toBeCloseTo(187.5, 10);
    expect(r.precoComEncargos).toBeCloseTo(1437.5, 10);
    expect(r.porConvidado).toBeCloseTo(125, 10);
  });

  it('marca preço abaixo do custo quando a margem é negativa', () => {
    const r = calcularResumo({ custoSecoes: 1000, equipe: 0, outros: [], percentuais: { margemPct: -10, comissaoPct: 0, impostoPct: 0 }, convidados: 0 });
    expect(r.abaixoDoCusto).toBe(true);
    expect(r.porConvidado).toBe(0);
  });
});

describe('margemParaPreco', () => {
  it('acha a margem do preço digitado (almoço Tipo 2: custo R$ 6.198,58 e preço R$ 12.000)', () => {
    const margem = margemParaPreco(6198.58, 12000, 0)!;
    expect(margem).toBeCloseTo(48.3451666667, 8);
    const volta = calcularResumo({ custoSecoes: 6198.58, equipe: 0, outros: [], percentuais: { margemPct: margem, comissaoPct: 0, impostoPct: 0 }, convidados: 100 });
    expect(volta.preco).toBeCloseTo(12000, 8);
  });

  it('considera a comissão e aceita preço abaixo do custo', () => {
    const margem = margemParaPreco(6198.58, 12000, 10)!;
    const volta = calcularResumo({ custoSecoes: 6198.58, equipe: 0, outros: [], percentuais: { margemPct: margem, comissaoPct: 10, impostoPct: 0 }, convidados: 100 });
    expect(volta.preco).toBeCloseTo(12000, 8);
    expect(margemParaPreco(6198.58, 5000, 0)!).toBeLessThan(0);
  });

  it('não calcula sem custo ou com preço zero', () => {
    expect(margemParaPreco(0, 1000, 0)).toBeNull();
    expect(margemParaPreco(1000, 0, 0)).toBeNull();
  });
});

describe('calcularAdicional', () => {
  it('calcula o preço por pessoa só com o custo da parte', () => {
    const r = calcularAdicional({ id: 's-ilha', titulo: 'Ilha gastronômica', custo: 600 }, { margemPct: 40, comissaoPct: 0, impostoPct: 15 }, 100);
    expect(r.secaoId).toBe('s-ilha');
    expect(r.preco).toBeCloseTo(1000, 10);
    expect(r.porConvidado).toBeCloseTo(10, 10);
    expect(r.encargos).toBeCloseTo(150, 10);
  });
});

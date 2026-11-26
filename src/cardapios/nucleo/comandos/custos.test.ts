import { describe, expect, it } from 'vitest';
import { CATALOGO_MINI } from '@/cardapios/testes/catalogo-mini';
import { aplicarTodos, contextoDeTeste, erroDe } from '@/cardapios/testes/comandos-apoio';
import { calcularCardapio } from '../calculo/cardapio';
import { indexarCatalogo } from '../catalogo';
import { criarCardapio } from '../criar-cardapio';
import type { Cardapio } from '../modelo';
import { aplicarComando } from './aplicar';
import type { ContextoComando } from './tipos';

const indice = indexarCatalogo(CATALOGO_MINI);

function vazio(convidados: number | null = 100): Cardapio {
  return criarCardapio({ id: 'c1', nome: 'Teste', agora: '2026-09-16T12:00:00.000Z', convidados }, CATALOGO_MINI.regras);
}

/**
 * Almoço Tipo 2 com 2 entradas (Caprese e Mix de folhas) e a parte extra Sobremesas volante (Mousse e Torta de limão):
 * custo total R$ 4.361,02 com 100 convidados (mesmo exemplo de calculo/cardapio.test.ts).
 */
function montado(contexto: ContextoComando, convidados: number | null = 100): Cardapio {
  return aplicarTodos(
    vazio(convidados),
    [
      { tipo: 'escolherServico', servicoId: 'almoco-jantar' },
      { tipo: 'escolherTipo', tipoId: 'almoco-jantar-tipo-2' },
      { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' },
      { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-144' },
      { tipo: 'adicionarSecao', blocoId: 'aj-sobremesas-volante' },
      { tipo: 'adicionarItem', secaoId: 'id-6', produtoId: 'aj-268' },
      { tipo: 'adicionarItem', secaoId: 'id-6', produtoId: 'aj-269' },
    ],
    contexto,
  );
}

describe('comandos — equipe e outros custos', () => {
  it('inclui, ajusta e exclui funções da equipe; o garçom volta ao cálculo automático', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      vazio(),
      [
        { tipo: 'ajustarLinhaEquipe', linhaId: 'garcom', campo: 'quantidade', valor: 3 },
        { tipo: 'ajustarLinhaEquipe', linhaId: 'coordenacao', campo: 'diarias', valor: 2 },
        { tipo: 'ajustarLinhaEquipe', linhaId: 'auxiliar', campo: 'nome', valor: 'Auxiliar de cozinha' },
        { tipo: 'ajustarLinhaEquipe', linhaId: 'recepcionista', campo: 'valorDiaria', valor: 150 },
        { tipo: 'adicionarLinhaEquipe' },
        { tipo: 'ajustarLinhaEquipe', linhaId: 'id-1', campo: 'nome', valor: 'Copeira' },
        { tipo: 'removerLinhaEquipe', linhaId: 'ilha' },
      ],
      ctx,
    );
    expect(c.equipe.map((l) => [l.id, l.nome, l.quantidade, l.diarias, l.valorDiaria])).toEqual([
      ['coordenacao', 'Coordenação', 1, 2, 300],
      ['garcom', 'Garçom', 3, 1, 180],
      ['recepcionista', 'Recepcionista', 1, 1, 150],
      ['cozinheiro', 'Cozinheiro', 1, 1, 300],
      ['auxiliar', 'Auxiliar de cozinha', 1, 1, 150],
      ['id-1', 'Copeira', 1, 1, 0],
    ]);
    expect(calcularCardapio(c, indice).resumo.equipe).toBe(600 + 540 + 150 + 300 + 150);
    const automatico = aplicarTodos(c, [{ tipo: 'ajustarLinhaEquipe', linhaId: 'garcom', campo: 'quantidade', valor: null }], ctx);
    expect(calcularCardapio(automatico, indice).equipe.find((l) => l.id === 'garcom')).toMatchObject({ quantidade: 5, automatica: true });

    expect(erroDe(c, { tipo: 'ajustarLinhaEquipe', linhaId: 'coordenacao', campo: 'quantidade', valor: null }, ctx)).toBe(
      'Esta função não tem quantidade automática',
    );
    expect(erroDe(c, { tipo: 'ajustarLinhaEquipe', linhaId: 'id-1', campo: 'quantidade', valor: null }, ctx)).toBe(
      'Esta função não tem quantidade automática',
    );
    expect(erroDe(c, { tipo: 'ajustarLinhaEquipe', linhaId: 'garcom', campo: 'quantidade', valor: 1.5 }, ctx)).toBe(
      'A quantidade da equipe precisa ser um número inteiro, a partir de 0',
    );
    expect(erroDe(c, { tipo: 'ajustarLinhaEquipe', linhaId: 'garcom', campo: 'valorDiaria', valor: -1 }, ctx)).toBe(
      'O valor não pode ficar abaixo de zero',
    );
    expect(erroDe(c, { tipo: 'ajustarLinhaEquipe', linhaId: 'garcom', campo: 'diarias', valor: -1 }, ctx)).toBe(
      'As diárias não podem ficar abaixo de zero',
    );
    expect(erroDe(c, { tipo: 'removerLinhaEquipe', linhaId: 'ilha' }, ctx)).toBe('Linha da equipe não encontrada');
  });

  it('inclui, ajusta e exclui outros custos', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      vazio(),
      [
        { tipo: 'adicionarOutroCusto' },
        { tipo: 'ajustarOutroCusto', linhaId: 'id-1', campo: 'nome', valor: 'Toalhas' },
        { tipo: 'ajustarOutroCusto', linhaId: 'id-1', campo: 'valor', valor: 5 },
        { tipo: 'ajustarOutroCusto', linhaId: 'id-1', campo: 'porConvidado', valor: true },
        { tipo: 'removerOutroCusto', linhaId: 'decoracao' },
      ],
      ctx,
    );
    expect(c.outrosCustos.at(-1)).toEqual({ id: 'id-1', nome: 'Toalhas', valor: 5, porConvidado: true, grupoResumo: 'outros' });
    expect(c.outrosCustos.map((l) => l.id)).not.toContain('decoracao');
    const { resumo } = calcularCardapio(c, indice);
    expect(resumo).toMatchObject({ outros: 500, decoracao: 0 });
    expect(erroDe(c, { tipo: 'ajustarOutroCusto', linhaId: 'id-1', campo: 'valor', valor: -2 }, ctx)).toBe(
      'O valor não pode ficar abaixo de zero',
    );
    expect(erroDe(c, { tipo: 'removerOutroCusto', linhaId: 'nao-existe' }, ctx)).toBe('Custo não encontrado');
  });
});

describe('comandos — percentuais e preço final', () => {
  it('define margem, comissão e imposto dentro dos limites', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      vazio(),
      [
        { tipo: 'definirPercentual', campo: 'margemPct', valor: -5 },
        { tipo: 'definirPercentual', campo: 'comissaoPct', valor: 10 },
        { tipo: 'definirPercentual', campo: 'impostoPct', valor: 15 },
      ],
      ctx,
    );
    expect(c.percentuais).toEqual({ margemPct: -5, comissaoPct: 10, impostoPct: 15 });
    expect(erroDe(c, { tipo: 'definirPercentual', campo: 'margemPct', valor: 100 }, ctx)).toBe('A margem precisa ficar abaixo de 100%');
    expect(erroDe(c, { tipo: 'definirPercentual', campo: 'comissaoPct', valor: -1 }, ctx)).toBe(
      'A comissão precisa ficar entre 0% e 100% (sem chegar a 100%)',
    );
    expect(erroDe(c, { tipo: 'definirPercentual', campo: 'impostoPct', valor: 100 }, ctx)).toBe(
      'O imposto precisa ficar entre 0% e 100% (sem chegar a 100%)',
    );
    expect(erroDe(c, { tipo: 'definirPercentual', campo: 'impostoPct', valor: Number.POSITIVE_INFINITY }, ctx)).toBe(
      'Percentual inválido',
    );
  });

  it('preço final digitado (total ou por convidado) recalcula a margem', () => {
    const ctx = contextoDeTeste(indice);
    const c = montado(ctx);
    expect(calcularCardapio(c, indice).resumo.subtotal).toBeCloseTo(4361.02, 8);
    const margemEsperada = (1 - 4361.02 / 8000) * 100;

    const porTotal = aplicarTodos(c, [{ tipo: 'definirPrecoFinal', total: 8000 }], ctx);
    expect(porTotal.percentuais.margemPct).toBeCloseTo(margemEsperada, 8);
    expect(calcularCardapio(porTotal, indice).resumo.preco).toBeCloseTo(8000, 8);

    const porConvidado = aplicarTodos(c, [{ tipo: 'definirPrecoFinal', porConvidado: 80 }], ctx);
    expect(porConvidado.percentuais.margemPct).toBeCloseTo(margemEsperada, 8);

    const comComissao = aplicarTodos(
      c,
      [
        { tipo: 'definirPercentual', campo: 'comissaoPct', valor: 10 },
        { tipo: 'definirPrecoFinal', total: 8000 },
      ],
      ctx,
    );
    expect(comComissao.percentuais.margemPct).toBeCloseTo((1 - 4361.02 / (8000 * 0.9)) * 100, 8);
    expect(calcularCardapio(comComissao, indice).resumo.preco).toBeCloseTo(8000, 8);
  });

  it('preço abaixo do custo deixa a margem negativa; o aviso vem do cálculo (linha do Resumo), não do comando', () => {
    const ctx = contextoDeTeste(indice);
    const r = aplicarComando(montado(ctx), { tipo: 'definirPrecoFinal', total: 4000 }, ctx);
    if (!r.ok) throw new Error(r.erro);
    expect(r.cardapio.percentuais.margemPct).toBeCloseTo((1 - 4361.02 / 4000) * 100, 8);
    expect(r.avisos).toEqual([]);
    expect(calcularCardapio(r.cardapio, indice).avisos).toContainEqual({ tipo: 'precoAbaixoDoCusto' });
  });

  it('recusa preço sem custo, preço zero, preço alto demais e preço por convidado sem convidados', () => {
    const ctx = contextoDeTeste(indice);
    const c = montado(ctx);
    expect(erroDe(c, { tipo: 'definirPrecoFinal', total: 0 }, ctx)).toBe('Use um preço maior que zero');
    expect(erroDe(c, { tipo: 'definirPrecoFinal', total: 1e308 }, ctx)).toBe('Preço alto demais para calcular a margem');
    const semCustos = { ...vazio(), equipe: [], outrosCustos: [] };
    expect(erroDe(semCustos, { tipo: 'definirPrecoFinal', total: 1000 }, ctx)).toBe('Monte o cardápio antes de definir o preço');
    const semConvidados = montado(contextoDeTeste(indice), null);
    expect(erroDe(semConvidados, { tipo: 'definirPrecoFinal', porConvidado: 80 }, ctx)).toBe(
      'Informe o número de convidados antes do preço por convidado',
    );
  });
});

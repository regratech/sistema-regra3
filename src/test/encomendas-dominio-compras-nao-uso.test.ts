import { describe, expect, it } from 'vitest';
import { ORIGEM_AJUSTE, ORIGEM_MANUAL, tirarAutomaticosDoItem, verificarInsumoNaLista, type ItemDaLista } from '@/encomendas/dominio/compras';
import { alertaDoInsumo, atualizarInsumo, insumoSemUso, novoInsumo, semOsNaoUsados, type DadosDoInsumo } from '@/encomendas/dominio/insumos';

const dados: DadosDoInsumo = { nome: 'Leite', categoria: '', unidade: 'kg', precoPorEmbalagem: 5, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir' };

describe('Não uso (pedido da dona de 03/11/2026)', () => {
  it('o alerta do estoque não existe para o insumo "Não uso"', () => {
    expect(alertaDoInsumo({ saldo: 0, estoqueMinimo: 5, alertaQuando: 'atingir', naoUso: true, ultimaMovimentacaoEm: '2026-11-01T10:00:00.000Z' })).toBeNull();
    expect(alertaDoInsumo({ saldo: 0, estoqueMinimo: 5, alertaQuando: 'atingir', ultimaMovimentacaoEm: '2026-11-01T10:00:00.000Z' })).toBe('zerado');
  });

  it('o insumo "Não uso" zerado não entra na lista de compras pelo estoque', () => {
    const insumo = { nome: 'Leite', unidade: 'kg' as const, saldo: 0, estoqueMinimo: 5, alertaQuando: 'atingir' as const, naoUso: true as const, ultimaMovimentacaoEm: '2026-11-01T10:00:00.000Z' };
    expect(verificarInsumoNaLista([], insumo)).toEqual([]);
    const { naoUso: _fora, ...usado } = insumo;
    expect(verificarInsumoNaLista([], usado)).toHaveLength(1);
  });

  it('insumoSemUso acha o insumo pelo nome (sem acento, sem maiúscula e por outrosNomes)', () => {
    const insumos = [{ nome: 'Açúcar', naoUso: true as const }, { nome: 'Farinha', outrosNomes: ['trigo'], naoUso: true as const }, { nome: 'Leite' }];
    expect(insumoSemUso(insumos, 'acucar')).toBe(true);
    expect(insumoSemUso(insumos, 'Trigo')).toBe(true);
    expect(insumoSemUso(insumos, 'leite')).toBe(false);
    expect(insumoSemUso(insumos, 'Ovo')).toBe(false);
  });

  it('semOsNaoUsados tira os ingredientes dos insumos "Não uso"', () => {
    const r = semOsNaoUsados([{ nome: 'Leite' }, { nome: 'Açúcar' }], [{ nome: 'leite', naoUso: true }, { nome: 'açúcar' }]);
    expect(r).toEqual([{ nome: 'Açúcar' }]);
    const antigo = semOsNaoUsados([{ nome: 'Leite' }, { nome: 'Açúcar' }], [{ nome: 'Creme', outrosNomes: ['leite'], naoUso: true }]);
    expect(antigo).toEqual([{ nome: 'Açúcar' }]);
  });

  it('tirarAutomaticosDoItem tira o pendente do que não é manual nem ajuste; o comprado fica', () => {
    const lista: ItemDaLista[] = [
      { chave: 'leite', nome: 'Leite', partes: [
        { origem: 'pedido', unidade: 'kg', quantidade: 4 },
        { origem: 'estoque', unidade: 'kg', quantidade: 5, comprada: 2 },
        { origem: ORIGEM_MANUAL, unidade: 'kg', quantidade: 3 },
        { origem: ORIGEM_AJUSTE, unidade: 'kg', quantidade: 1 },
      ] },
      { chave: 'outro', nome: 'Outro', partes: [{ origem: 'pedido', unidade: 'kg', quantidade: 1 }] },
    ];
    const r = tirarAutomaticosDoItem(lista, 'leite');
    expect(r.find((i) => i.chave === 'leite')?.partes).toEqual([
      { origem: 'estoque', unidade: 'kg', quantidade: 2, comprada: 2 },
      { origem: ORIGEM_MANUAL, unidade: 'kg', quantidade: 3 },
      { origem: ORIGEM_AJUSTE, unidade: 'kg', quantidade: 1 },
    ]);
    expect(r.find((i) => i.chave === 'outro')).toEqual(lista[1]);
  });

  it('o cadastro guarda "Não uso" só quando verdadeiro', () => {
    expect(novoInsumo({ ...dados, naoUso: true }, []).naoUso).toBe(true);
    expect('naoUso' in novoInsumo({ ...dados, naoUso: false as never }, [])).toBe(false);
    expect('naoUso' in novoInsumo(dados, [])).toBe(false);
    const marcado = novoInsumo({ ...dados, naoUso: true }, []);
    expect('naoUso' in atualizarInsumo(marcado, dados)).toBe(false);
    expect(atualizarInsumo(novoInsumo(dados, []), { ...dados, naoUso: true }).naoUso).toBe(true);
  });
});

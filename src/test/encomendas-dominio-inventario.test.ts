import { describe, expect, it } from 'vitest';
import { chaveDaLinhaDoInventario, movimentacaoDoInventario, MOTIVO_DO_INVENTARIO, ORIGEM_DO_INVENTARIO } from '@/encomendas/dominio/inventario';

describe('o lançamento de uma linha do Inventário', () => {
  it('a chave é do inventário e do insumo: salvar de novo dá a mesma chave', () => {
    expect(chaveDaLinhaDoInventario('inv-1', 'acucar')).toBe('inventario:inv-1:acucar');
    expect(chaveDaLinhaDoInventario('inv-1', 'acucar')).toBe(chaveDaLinhaDoInventario('inv-1', 'acucar'));
    expect(chaveDaLinhaDoInventario('inv-2', 'acucar')).not.toBe(chaveDaLinhaDoInventario('inv-1', 'acucar'));
  });

  it('é um ajuste até o contado, com o motivo "Inventário", a origem e o responsável', () => {
    expect(movimentacaoDoInventario('inv-1', { insumoId: 'acucar', contado: 500, unidade: 'g' }, 'Dona')).toEqual({
      alvo: 'insumo',
      alvoId: 'acucar',
      tipo: 'ajuste',
      quantidade: 500,
      unidade: 'g',
      saldoContado: 500,
      motivo: MOTIVO_DO_INVENTARIO,
      origem: ORIGEM_DO_INVENTARIO,
      chaveDaOperacao: 'inventario:inv-1:acucar',
      responsavel: 'Dona',
    });
    expect(MOTIVO_DO_INVENTARIO).toBe('Inventário');
    expect(ORIGEM_DO_INVENTARIO).toBe('inventario');
  });
});

import { describe, expect, it } from 'vitest';
import { dataDaReferencia, diasDaReferencia, REFERENCIA_VALE_DIAS, referenciaAntiga, type Insumo } from '@/encomendas/dominio/insumos';

const base = (extra: Partial<Insumo> & { id: string; nome: string }): Insumo => ({
  categoria: 'SECOS',
  unidade: 'kg',
  precoPorEmbalagem: 10,
  quantidadeNaEmbalagem: 1,
  alertaQuando: 'atingir',
  precoDefinido: false,
  saldo: 0,
  ...extra,
});
describe('a data da referência dos preços (5.1)', () => {
  it('é a pesquisa mais nova entre os itens que ainda estão com o Preço de referência', () => {
    const insumos = [
      base({
        id: 'a',
        nome: 'A',
        precoDeBase: { fonte: 'X', data: '2026-10-09' },
      }),
      base({
        id: 'b',
        nome: 'B',
        precoDeBase: { fonte: 'X', data: '2026-10-14' },
      }),
      base({ id: 'c', nome: 'C', precoDefinido: true }),
      // item "Sem Preço" com origem guardada não conta: o preço dele não está em uso
      base({
        id: 'd',
        nome: 'D',
        semPreco: true,
        precoDeBase: { fonte: 'X', data: '2026-12-01' },
      }),
      // data escrita de outro jeito não conta
      base({
        id: 'e',
        nome: 'E',
        precoDeBase: { fonte: 'X', data: 'outubro' },
      }),
    ];
    expect(dataDaReferencia(insumos)).toBe('2026-10-14');
    expect(dataDaReferencia([base({ id: 'c', nome: 'C', precoDefinido: true })])).toBeNull();
  });

  it('fica "antiga" depois de 30 dias (o prazo que a dona pediu); hoje e 30 dias atrás ainda valem', () => {
    expect(REFERENCIA_VALE_DIAS).toBe(30);
    const hoje = new Date(2026, 10, 13, 15, 0); // 13/11/2026, à tarde
    expect(diasDaReferencia('2026-10-14', hoje)).toBe(30);
    expect(referenciaAntiga('2026-10-14', hoje)).toBe(false);
    expect(referenciaAntiga('2026-10-13', hoje)).toBe(true);
    expect(referenciaAntiga('2026-11-13', hoje)).toBe(false);
    expect(referenciaAntiga(null, hoje)).toBe(false);
  });
});

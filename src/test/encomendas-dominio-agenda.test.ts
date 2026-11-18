import { describe, expect, it } from 'vitest';
import { dataLocal, formatarDataCurta, rotuloDaEntrega } from '@/encomendas/dominio/agenda';

describe('entrega do pedido: como aparece', () => {
  it('data curta com o dia da semana', () => {
    expect(formatarDataCurta('2026-12-24')).toBe('qui, 24/12');
    expect(formatarDataCurta('2026-12-20')).toBe('dom, 20/12');
  });
  it('só o tipo nos pedidos novos; data e horário só quando o pedido antigo os tem', () => {
    expect(rotuloDaEntrega({ tipo: 'entrega' })).toBe('Entrega');
    expect(rotuloDaEntrega({ tipo: 'retirada', enderecoRetirada: 'Rua A, 1' })).toBe('Retirada');
    expect(rotuloDaEntrega({ tipo: 'entrega', data: '2026-12-24', horario: '10:00–12:00' })).toBe('Entrega · qui, 24/12 · 10:00–12:00');
    expect(rotuloDaEntrega({ tipo: 'retirada', data: '2026-12-24' })).toBe('Retirada · qui, 24/12');
  });
  it('a data local de um instante', () => {
    expect(dataLocal(new Date(2026, 11, 5, 23, 59))).toBe('2026-12-05');
  });
});

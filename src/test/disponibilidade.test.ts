// As regras puras da disponibilidade da agenda (pedido da dona, 19/10/2026):
// as faixas trancadas em cinza de cada dia, a conferência dos períodos
// (início antes do fim, sem um entrar no outro), se a pessoa está livre num
// instante (sempre pelo horário de Brasília) e o ponto de partida "segunda a
// sexta, das 9h às 18h".
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, db: () => ({}), cal: () => ({}) }));

import {
  copiarParaTodosOsDias, estaDisponivel, faixasFechadasDoDia, minutosDe, periodosValidos, presetComercial,
  problemasDosPeriodos, type PeriodoLivre,
} from '@/lib/disponibilidade';

const SEG = 1;
const manhaETarde: PeriodoLivre[] = [
  { dia: SEG, inicio: '14:00', fim: '18:00' },
  { dia: SEG, inicio: '09:00', fim: '12:00' },
];

describe('faixasFechadasDoDia', () => {
  it('fecha o que fica fora dos períodos do dia, em ordem', () => {
    expect(faixasFechadasDoDia(manhaETarde, SEG)).toEqual([
      { inicio: 0, fim: 9 * 60 },
      { inicio: 12 * 60, fim: 14 * 60 },
      { inicio: 18 * 60, fim: 24 * 60 },
    ]);
  });

  it('com horário salvo, o dia sem período fica fechado inteiro', () => {
    expect(faixasFechadasDoDia(manhaETarde, 0)).toEqual([{ inicio: 0, fim: 24 * 60 }]);
  });

  it('sem horário nenhum salvo, nada fica fechado', () => {
    expect(faixasFechadasDoDia([], SEG)).toEqual([]);
  });

  it('períodos que encostam viram um só, e o fim 24:00 fecha nada depois', () => {
    const p: PeriodoLivre[] = [
      { dia: SEG, inicio: '08:00', fim: '12:00' },
      { dia: SEG, inicio: '12:00', fim: '24:00' },
    ];
    expect(faixasFechadasDoDia(p, SEG)).toEqual([{ inicio: 0, fim: 8 * 60 }]);
  });
});

describe('problemasDosPeriodos', () => {
  it('aceita períodos certos e os que só encostam', () => {
    expect(periodosValidos([...manhaETarde, { dia: SEG, inicio: '12:00', fim: '14:00' }])).toBe(true);
  });

  it('acusa o fim antes do início e o que está pela metade', () => {
    const p = problemasDosPeriodos([
      { dia: SEG, inicio: '18:00', fim: '09:00' },
      { dia: SEG, inicio: '1', fim: '12:00' },
      { dia: 2, inicio: '10:00', fim: '10:00' },
    ]);
    expect(p.get(0)).toBe('fim_antes');
    expect(p.get(1)).toBe('incompleto');
    expect(p.get(2)).toBe('fim_antes');
  });

  it('acusa os dois períodos que se sobrepõem no mesmo dia, e só no mesmo dia', () => {
    const p = problemasDosPeriodos([
      { dia: SEG, inicio: '09:00', fim: '12:00' },
      { dia: SEG, inicio: '11:00', fim: '13:00' },
      { dia: 2, inicio: '11:00', fim: '13:00' },
    ]);
    expect(p.get(0)).toBe('sobreposto');
    expect(p.get(1)).toBe('sobreposto');
    expect(p.has(2)).toBe(false);
  });

  it('o dia precisa estar entre domingo (0) e sábado (6)', () => {
    expect(problemasDosPeriodos([{ dia: 7, inicio: '09:00', fim: '10:00' }]).get(0)).toBe('incompleto');
  });
});

describe('estaDisponivel', () => {
  // Segunda, 19/10/2026. 10h em Brasília são 13h em UTC.
  it('lê a hora em Brasília e respeita cada período', () => {
    expect(estaDisponivel(manhaETarde, '2026-10-19T13:00:00Z')).toBe(true); // 10h
    expect(estaDisponivel(manhaETarde, '2026-10-19T15:30:00Z')).toBe(false); // 12h30
    expect(estaDisponivel(manhaETarde, '2026-10-19T11:59:00Z')).toBe(false); // 8h59
    expect(estaDisponivel(manhaETarde, '2026-10-19T21:00:00Z')).toBe(false); // 18h, o fim não entra
  });

  it('com o fim, a reunião inteira precisa caber num período', () => {
    expect(estaDisponivel(manhaETarde, '2026-10-19T09:00:00-03:00', '2026-10-19T12:00:00-03:00')).toBe(true);
    expect(estaDisponivel(manhaETarde, '2026-10-19T11:00:00-03:00', '2026-10-19T14:30:00-03:00')).toBe(false);
  });

  it('em outro dia da semana não está livre; sem horário salvo, tudo está', () => {
    expect(estaDisponivel(manhaETarde, '2026-10-20T10:00:00-03:00')).toBe(false); // terça
    expect(estaDisponivel([], '2026-10-20T03:00:00-03:00')).toBe(true);
  });
});

describe('presetComercial e copiar', () => {
  it('é segunda a sexta, das 9h às 18h, e é válido', () => {
    const p = presetComercial();
    expect(p.map((x) => x.dia)).toEqual([1, 2, 3, 4, 5]);
    expect(p.every((x) => x.inicio === '09:00' && x.fim === '18:00')).toBe(true);
    expect(periodosValidos(p)).toBe(true);
    expect(faixasFechadasDoDia(p, 6)).toEqual([{ inicio: 0, fim: 1440 }]);
  });

  it('copia os períodos de um dia para os outros', () => {
    const copia = copiarParaTodosOsDias(manhaETarde, SEG, [1, 3]);
    expect(copia).toHaveLength(4);
    expect(copia.filter((p) => p.dia === 3).map((p) => p.inicio).sort()).toEqual(['09:00', '14:00']);
  });

  it('minutosDe entende o 24:00 e recusa o que não é hora', () => {
    expect(minutosDe('24:00')).toBe(1440);
    expect(minutosDe('09:30')).toBe(570);
    expect(Number.isNaN(minutosDe('9:3'))).toBe(true);
  });
});

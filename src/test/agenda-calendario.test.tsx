// A barra e os modos da grade da agenda, no jeito do Teams (14/10/2026).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import BarraDaAgenda from '@/components/crm/BarraDaAgenda';
import { andarNoModo, diasDoModo, rotuloDoDiaInteiro, rotuloDoPeriodo } from '@/lib/agenda-calendario';

describe('os modos da grade', () => {
  // 14/10/2026 é uma quarta.
  it('Dia é uma coluna; Semana de trabalho, segunda a sexta; Semana, segunda a domingo', () => {
    expect(diasDoModo('dia', '2026-10-14')).toEqual(['2026-10-14']);
    expect(diasDoModo('semana_trabalho', '2026-10-14')).toEqual(
      ['2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15', '2026-10-16']);
    const semana = diasDoModo('semana', '2026-10-14');
    expect(semana).toHaveLength(7);
    expect([semana[0], semana[6]]).toEqual(['2026-10-12', '2026-10-18']);
  });

  it('as setas andam um dia, uma semana ou um mês', () => {
    expect(andarNoModo('dia', '2026-10-14', 1)).toBe('2026-10-15');
    expect(andarNoModo('dia', '2026-10-01', -1)).toBe('2026-09-30');
    expect(andarNoModo('semana_trabalho', '2026-10-14', 1)).toBe('2026-10-19');
    expect(andarNoModo('semana', '2026-10-14', -1)).toBe('2026-10-05');
    expect(andarNoModo('mes', '2026-10-14', 1)).toBe('2026-11-01');
    expect(andarNoModo('mes', '2026-01-20', -1)).toBe('2025-12-01');
  });

  it('o período tem o nome do mês, e a semana da virada leva os dois', () => {
    expect(rotuloDoPeriodo('semana_trabalho', '2026-10-14')).toBe('Outubro 2026');
    expect(rotuloDoPeriodo('mes', '2026-10-14')).toBe('Outubro 2026');
    expect(rotuloDoPeriodo('semana', '2026-09-30')).toBe('Setembro e outubro 2026');
    expect(rotuloDoPeriodo('semana', '2026-12-31')).toBe('Dezembro 2026 e janeiro 2027');
    expect(rotuloDoDiaInteiro('2026-10-14')).toBe('Quarta, 14 de outubro');
  });
});

describe('a barra da grade', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-14T15:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  const abrir = (modo: 'dia' | 'semana_trabalho' | 'semana' | 'mes', referencia = '2026-09-02') => {
    const onModo = vi.fn();
    const onReferencia = vi.fn();
    render(<BarraDaAgenda modo={modo} referencia={referencia} onModo={onModo} onReferencia={onReferencia} />);
    return { onModo, onReferencia };
  };

  it('Hoje volta para hoje, e as setas andam no passo do modo', () => {
    const { onReferencia } = abrir('semana_trabalho');
    fireEvent.click(screen.getByRole('button', { name: /Hoje/ }));
    expect(onReferencia).toHaveBeenLastCalledWith('2026-10-14');
    fireEvent.click(screen.getByRole('button', { name: 'Semana seguinte' }));
    expect(onReferencia).toHaveBeenLastCalledWith('2026-09-07');
    fireEvent.click(screen.getByRole('button', { name: 'Semana anterior' }));
    expect(onReferencia).toHaveBeenLastCalledWith('2026-08-24');
  });

  it('no Dia as setas andam um dia e o dia aparece por extenso', () => {
    const { onReferencia } = abrir('dia');
    expect(screen.getByText('Quarta, 2 de setembro')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Dia seguinte' }));
    expect(onReferencia).toHaveBeenLastCalledWith('2026-09-03');
  });

  it('mostra o mês do período, como no Teams', () => {
    abrir('mes');
    expect(screen.getByText('Setembro 2026')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mês anterior' })).toBeInTheDocument();
  });
});

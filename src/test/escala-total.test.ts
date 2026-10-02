// A conta da equipe do evento, que o Staff dos custos do negócio segue desde
// 29/09/2026 (pedido do dono).
import { describe, expect, it } from 'vitest';
import { diariaQueVale, totalDaEscala } from '@/lib/escala';
import type { PessoaEquipe } from '@/lib/crm';

const pessoa = (id: string, diaria: number | null) => ({ id, diaria } as unknown as PessoaEquipe);
const cadastro = new Map([
  ['garcom', pessoa('garcom', 200)],
  ['chef', pessoa('chef', 450.1)],
  ['sem', pessoa('sem', null)],
]);

describe('totalDaEscala', () => {
  it('soma a diária vezes os dias de cada pessoa', () => {
    expect(totalDaEscala(
      [{ pessoaId: 'garcom', dias: 3, diaria: null }, { pessoaId: 'chef', dias: 1, diaria: null }],
      (id) => cadastro.get(id),
    )).toBe(1050.1);
  });

  it('a diária trocada no evento vale no lugar da do cadastro', () => {
    expect(totalDaEscala([{ pessoaId: 'garcom', dias: 2, diaria: 250 }], (id) => cadastro.get(id))).toBe(500);
  });

  it('quem não tem diária entra como zero, e ninguém escalado dá zero', () => {
    expect(totalDaEscala([{ pessoaId: 'sem', dias: 5, diaria: null }], (id) => cadastro.get(id))).toBe(0);
    expect(totalDaEscala([], (id) => cadastro.get(id))).toBe(0);
  });

  it('conta em centavos: não sobra fração de ponto flutuante', () => {
    expect(totalDaEscala(
      [{ pessoaId: 'x', dias: 1, diaria: 180.1 }, { pessoaId: 'y', dias: 1, diaria: 0.2 }],
      () => undefined,
    )).toBe(180.3);
  });

  it('zero no cadastro é "não informado"', () => {
    expect(diariaQueVale({ pessoaId: 'z', dias: 1, diaria: null }, pessoa('z', 0))).toBeNull();
  });
});

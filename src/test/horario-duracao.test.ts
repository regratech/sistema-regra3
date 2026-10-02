// O horário do evento: início, duração e término, um calculando o outro
// (pedido do dono, 28/09/2026). Conta de relógio, sem data e sem fuso.
import { describe, expect, it } from 'vitest';
import {
  ajustarHorario, duracaoEntre, formatarDuracao, lerDuracao, somarDuracao, terminaNoDiaSeguinte,
} from '@/lib/hora';

describe('lerDuracao', () => {
  it('aceita horas inteiras, com vírgula, com ponto e no formato de relógio', () => {
    expect(lerDuracao('4')).toBe(240);
    expect(lerDuracao('4,5')).toBe(270);
    expect(lerDuracao('4.5')).toBe(270);
    expect(lerDuracao('4:30')).toBe(270);
    expect(lerDuracao('4h')).toBe(240);
    expect(lerDuracao('4h30')).toBe(270);
    expect(lerDuracao(' 5 ')).toBe(300);
  });

  it('digitação pela metade e duração fora de um dia não contam', () => {
    for (const t of ['', '4,', '4:3', 'abc', '0', '24', '25', '4:75']) expect(lerDuracao(t), t).toBeNull();
  });
});

describe('as contas de relógio', () => {
  it('formata a duração do jeito que se digita', () => {
    expect(formatarDuracao(300)).toBe('5');
    expect(formatarDuracao(270)).toBe('4:30');
    expect(formatarDuracao(45)).toBe('0:45');
  });

  it('soma dando a volta na meia-noite', () => {
    expect(somarDuracao('19:00', 240)).toBe('23:00');
    expect(somarDuracao('20:00', 300)).toBe('01:00');
    expect(somarDuracao('23:30', 60)).toBe('00:30');
  });

  it('mede a duração, também quando termina no dia seguinte', () => {
    expect(duracaoEntre('19:00', '23:00')).toBe(240);
    expect(duracaoEntre('20:00', '01:00')).toBe(300);
    expect(duracaoEntre('20:00', '20:00')).toBeNull();
    expect(terminaNoDiaSeguinte('20:00', '01:00')).toBe(true);
    expect(terminaNoDiaSeguinte('19:00', '23:00')).toBe(false);
    expect(terminaNoDiaSeguinte('19:', '23:00')).toBe(false);
  });
});

describe('ajustarHorario: um campo calcula o outro', () => {
  const vazio = { inicio: '', duracao: '', fim: '' };

  it('início mais duração dá o término', () => {
    const h1 = ajustarHorario(vazio, 'inicio', '19:00');
    expect(ajustarHorario(h1, 'duracao', '4')).toEqual({ inicio: '19:00', duracao: '4', fim: '23:00' });
  });

  it('início mais término dá a duração', () => {
    const h1 = ajustarHorario(vazio, 'inicio', '20:00');
    expect(ajustarHorario(h1, 'fim', '01:30')).toEqual({ inicio: '20:00', duracao: '5:30', fim: '01:30' });
  });

  it('mudar o início com a duração escrita move o término', () => {
    const antes = { inicio: '19:00', duracao: '4', fim: '23:00' };
    expect(ajustarHorario(antes, 'inicio', '18:00')).toEqual({ inicio: '18:00', duracao: '4', fim: '22:00' });
  });

  it('mudar o início sem duração, com o término escrito, calcula a duração', () => {
    const antes = { inicio: '', duracao: '', fim: '23:00' };
    expect(ajustarHorario(antes, 'inicio', '19:00')).toEqual({ inicio: '19:00', duracao: '4', fim: '23:00' });
  });

  it('enquanto a hora ou a duração está pela metade, o outro campo fica como estava', () => {
    const antes = { inicio: '19:00', duracao: '4', fim: '23:00' };
    expect(ajustarHorario(antes, 'duracao', '4,')).toEqual({ inicio: '19:00', duracao: '4,', fim: '23:00' });
    expect(ajustarHorario(antes, 'fim', '23:')).toEqual({ inicio: '19:00', duracao: '4', fim: '23:' });
    expect(ajustarHorario(antes, 'inicio', '1')).toEqual({ inicio: '1', duracao: '4', fim: '23:00' });
  });
});

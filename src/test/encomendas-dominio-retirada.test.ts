import { describe, expect, it } from 'vitest';
import {
  agoraNoBuffet,
  diasParaRetirada,
  errosDoHorarioDeFuncionamento,
  errosDoResponsavelPelaRetirada,
  HORARIO_VAZIO,
  horarioConfigurado,
  horarioDaRetiradaValido,
  horariosDoDia,
  linhasDoHorarioDeRetirada,
  rotuloDoHorarioDaRetirada,
  type HorarioDeFuncionamento,
} from '@/encomendas/dominio/retirada';

/** Segunda a sexta das 09:00 às 12:00, sábado das 10:00 às 11:00, domingo fechado; de 30 em 30 minutos. */
const HORARIO: HorarioDeFuncionamento = {
  intervaloMinutos: 30,
  dias: [
    { aberto: false, inicio: '', fim: '' },
    ...Array.from({ length: 5 }, () => ({ aberto: true, inicio: '09:00', fim: '12:00' })),
    { aberto: true, inicio: '10:00', fim: '11:00' },
  ],
};

describe('as linhas do horário de retirada no rodapé', () => {
  const fechado = { aberto: false, inicio: '', fim: '' };
  const h = (inicio: string, fim: string) => ({ aberto: true, inicio, fim });
  const textos = (dias: HorarioDeFuncionamento['dias']) => linhasDoHorarioDeRetirada(dias).map((l) => l.texto);

  it('segunda a sexta iguais viram uma linha', () => {
    expect(textos([fechado, ...Array.from({ length: 5 }, () => h('12:00', '20:00')), fechado])).toEqual(['Segunda a sexta: 12:00 às 20:00']);
  });
  it('segunda a sexta iguais e sábado diferente viram duas linhas', () => {
    expect(textos([fechado, ...Array.from({ length: 5 }, () => h('12:00', '20:00')), h('09:00', '13:00')])).toEqual([
      'Segunda a sexta: 12:00 às 20:00',
      'Sábado: 09:00 às 13:00',
    ]);
  });
  it('sábado e domingo iguais viram "Sábado e domingo"', () => {
    expect(textos([h('09:00', '13:00'), fechado, fechado, fechado, fechado, fechado, h('09:00', '13:00')])).toEqual(['Sábado e domingo: 09:00 às 13:00']);
  });
  it('dias iguais que não são seguidos ficam em linhas separadas', () => {
    expect(textos([fechado, h('09:00', '12:00'), fechado, h('09:00', '12:00'), fechado, fechado, fechado])).toEqual(['Segunda: 09:00 às 12:00', 'Quarta: 09:00 às 12:00']);
  });
  it('um dia só', () => {
    expect(textos([fechado, fechado, fechado, fechado, fechado, fechado, h('09:00', '13:00')])).toEqual(['Sábado: 09:00 às 13:00']);
  });
});

describe('o horário de funcionamento para retirada', () => {
  it('nada vem configurado de fábrica: todos os dias fechados não contam como configurado', () => {
    expect(horarioConfigurado(undefined)).toBe(false);
    expect(horarioConfigurado(HORARIO_VAZIO)).toBe(false);
    expect(horarioConfigurado(HORARIO)).toBe(true);
  });

  it('confere início, fim e intervalo de cada dia aberto', () => {
    expect(errosDoHorarioDeFuncionamento(HORARIO)).toEqual([]);
    const ruim = { ...HORARIO, intervaloMinutos: 7, dias: HORARIO.dias.map((d, i) => (i === 1 ? { aberto: true, inicio: '12:00', fim: '09:00' } : i === 2 ? { aberto: true, inicio: '9h', fim: '' } : d)) };
    expect(errosDoHorarioDeFuncionamento(ruim)).toEqual([
      'Escolha o intervalo entre os horários.',
      'Segunda-Feira: o fim precisa ser depois do início.',
      'Terça-Feira: informe o início e o fim no formato 09:00.',
    ]);
  });

  it('os horários do dia vão do início, de intervalo em intervalo, até antes do fim', () => {
    expect(horariosDoDia(HORARIO, '2026-12-21')).toEqual(['09:00', '09:30', '10:00', '10:30', '11:00', '11:30']); // segunda
    expect(horariosDoDia(HORARIO, '2026-12-26')).toEqual(['10:00', '10:30']); // sábado
    expect(horariosDoDia(HORARIO, '2026-12-27')).toEqual([]); // domingo, fechado
  });

  it('o agora é o de São Paulo, qualquer que seja o fuso do servidor', () => {
    expect(agoraNoBuffet(new Date('2026-12-22T02:30:00Z'))).toEqual({ data: '2026-12-21', minutos: 23 * 60 + 30 });
  });

  it('os dias para escolher: hoje só com os horários que ainda não passaram, os dias fechados ficam de fora', () => {
    // segunda, 21/12, 10:10 em São Paulo
    const dias = diasParaRetirada(HORARIO, new Date('2026-12-21T13:10:00Z'));
    expect(dias[0]).toEqual({ data: '2026-12-21', horarios: ['10:30', '11:00', '11:30'] });
    expect(dias.slice(1, 7).map((d) => d.data)).toEqual(['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-28']);
    // depois do último horário do dia, hoje sai da lista
    expect(diasParaRetirada(HORARIO, new Date('2026-12-21T15:00:00Z'))[0].data).toBe('2026-12-22');
  });

  it('o horário escolhido só vale se ainda estiver entre os oferecidos', () => {
    const agora = new Date('2026-12-21T13:10:00Z');
    expect(horarioDaRetiradaValido(HORARIO, { data: '2026-12-21', hora: '10:30' }, agora)).toBe(true);
    expect(horarioDaRetiradaValido(HORARIO, { data: '2026-12-21', hora: '10:00' }, agora)).toBe(false); // já passou
    expect(horarioDaRetiradaValido(HORARIO, { data: '2026-12-27', hora: '10:00' }, agora)).toBe(false); // domingo
    expect(horarioDaRetiradaValido(HORARIO, { data: '2026-12-22', hora: '12:00' }, agora)).toBe(false); // fora do horário
    expect(horarioDaRetiradaValido(HORARIO, { data: '2026-12-22', hora: '09:15' }, agora)).toBe(false); // fora do intervalo
    expect(horarioDaRetiradaValido(HORARIO, undefined, agora)).toBe(false);
  });

  it('como aparece nas telas, e quem retira', () => {
    expect(rotuloDoHorarioDaRetirada({ data: '2026-12-24', hora: '10:30' })).toBe('Quinta-Feira, 24/12 às 10:30');
    expect(rotuloDoHorarioDaRetirada(undefined)).toBe('Combinar o horário com a loja');
    expect(errosDoResponsavelPelaRetirada({ nome: 'Ana', contato: '(11) 98888-7777' })).toEqual({});
    expect(errosDoResponsavelPelaRetirada({ nome: ' ', contato: '11' })).toEqual({ nome: 'Informe o nome de quem vai retirar.', contato: 'Contato com DDD.' });
  });
});

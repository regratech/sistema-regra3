import { describe, expect, it } from 'vitest';
import {
  RECEBIMENTO_VAZIO,
  errosDoRecebimento,
  horarioDoFormulario,
  mascararHora,
  responsavelDoFormulario,
  rotuloDoHorario,
  type FormularioDoRecebimento,
} from '@/encomendas/dominio/recebimento';

const form = (f: Partial<FormularioDoRecebimento>): FormularioDoRecebimento => ({ ...RECEBIMENTO_VAZIO, ...f });

describe('preferência de horário para receber o pedido', () => {
  it('sem escolher, pede a escolha; Manhã, Tarde e Horário comercial não pedem mais nada', () => {
    expect(errosDoRecebimento(form({}))).toEqual({ periodo: 'Escolha o horário para receber o pedido.' });
    for (const periodo of ['manha', 'tarde', 'comercial'] as const) expect(errosDoRecebimento(form({ periodo }))).toEqual({});
  });

  it('horário personalizado: confere o formato das duas horas e que a final vem depois da inicial', () => {
    const erros = (de: string, ate: string) => errosDoRecebimento(form({ periodo: 'personalizado', de, ate }));
    expect(erros('13:00', '15:00')).toEqual({});
    expect(erros('', '')).toEqual({ de: 'Informe o horário no formato 13:00.', ate: 'Informe o horário no formato 13:00.' });
    expect(erros('25:00', '15:00')).toEqual({ de: 'Informe o horário no formato 13:00.' });
    expect(erros('13:00', '15:60')).toEqual({ ate: 'Informe o horário no formato 13:00.' });
    expect(erros('9:00', '15:00')).toEqual({ de: 'Informe o horário no formato 13:00.' });
    expect(erros('15:00', '13:00')).toEqual({ ate: 'O horário final precisa ser depois do inicial.' });
    expect(erros('13:00', '13:00')).toEqual({ ate: 'O horário final precisa ser depois do inicial.' });
  });

  it('a máscara da hora funciona enquanto se digita', () => {
    expect(mascararHora('1')).toBe('1');
    expect(mascararHora('13')).toBe('13');
    expect(mascararHora('130')).toBe('13:0');
    expect(mascararHora('13:00')).toBe('13:00');
    expect(mascararHora('130099')).toBe('13:00');
  });

  it('o pedido guarda as horas só no personalizado; o rótulo não fala em confirmação', () => {
    expect(horarioDoFormulario(form({ periodo: 'manha', de: '13:00', ate: '15:00' }))).toEqual({ periodo: 'manha' });
    expect(horarioDoFormulario(form({ periodo: 'personalizado', de: '13:00', ate: '15:00' }))).toEqual({ periodo: 'personalizado', de: '13:00', ate: '15:00' });
    expect(horarioDoFormulario(form({}))).toBeUndefined();
    expect(rotuloDoHorario({ periodo: 'manha' })).toBe('Manhã');
    expect(rotuloDoHorario({ periodo: 'tarde' })).toBe('Tarde');
    expect(rotuloDoHorario({ periodo: 'comercial' })).toBe('Horário comercial');
    expect(rotuloDoHorario({ periodo: 'personalizado', de: '13:00', ate: '15:00' })).toBe('Das 13:00 às 15:00');
  });
});

describe('responsável pelo recebimento', () => {
  it('com "outra pessoa vai receber" ligado, nome e contato (telefone com DDD) são obrigatórios', () => {
    const base = form({ periodo: 'manha', outraPessoa: true });
    expect(errosDoRecebimento(base)).toEqual({ nome: 'Informe o nome de quem vai receber.', contato: 'Contato com DDD.' });
    expect(errosDoRecebimento({ ...base, nome: 'Maria', contato: '(11) 9876' })).toEqual({ contato: 'Contato com DDD.' });
    expect(errosDoRecebimento({ ...base, nome: 'Maria', contato: '(11) 98765-4321' })).toEqual({});
    expect(responsavelDoFormulario({ ...base, nome: ' Maria Lima ', contato: '(11) 98765-4321' })).toEqual({ nome: 'Maria Lima', contato: '(11) 98765-4321' });
  });

  it('desligado, nada é exigido e o pedido não guarda o campo (mesmo com nome digitado antes)', () => {
    const f = form({ periodo: 'tarde', outraPessoa: false, nome: 'Maria' });
    expect(errosDoRecebimento(f)).toEqual({});
    expect(responsavelDoFormulario(f)).toBeUndefined();
  });
});

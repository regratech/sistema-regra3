import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { cardapioSchema } from './modelo';
import { validar } from './validacao';

describe('validar', () => {
  it('devolve os dados quando estão certos', () => {
    expect(validar(z.object({ nome: z.string() }), { nome: 'Buffet' })).toEqual({ ok: true, dados: { nome: 'Buffet' } });
  });

  it('explica em português o que está errado, com o campo', () => {
    const esquema = z.object({
      nome: z.string().min(1),
      convidados: z.number().int().min(1),
      medida: z.enum(['G', 'ML', 'UND']),
      preco: z.number().lt(100),
      itens: z.array(z.string()).min(1),
    });
    expect(validar(esquema, { nome: '', convidados: 1.5, medida: 'KG', preco: 100, itens: [] })).toEqual({
      ok: false,
      erro: 'nome: não pode ficar vazio; convidados: esperava número inteiro; medida: valor inválido (use G, ML, UND) (e mais 2)',
    });
    expect(validar(esquema, { nome: 'x', convidados: 0, medida: 'G', preco: 100, itens: ['a'] })).toEqual({
      ok: false,
      erro: 'convidados: precisa ser maior ou igual a 1; preco: precisa ser menor que 100',
    });
    expect(validar(esquema, {})).toMatchObject({ ok: false, erro: expect.stringContaining('nome: campo obrigatório') });
  });

  it('mantém as mensagens escritas nos esquemas', () => {
    expect(validar(z.string().min(1, 'Dê um nome ao cardápio'), '')).toEqual({ ok: false, erro: 'Dê um nome ao cardápio' });
    const semIdeia = { id: 'i1', produtoId: null, ajustes: {} };
    const cardapio = cardapioSchema.shape.secoes.element.shape.itens.element;
    expect(validar(cardapio, semIdeia)).toEqual({ ok: false, erro: 'ideiaId: Item sem produto precisa de uma ideia do Guia ou de um item da equipe' });
  });
});

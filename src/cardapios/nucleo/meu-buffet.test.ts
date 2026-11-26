import { describe, expect, it } from 'vitest';
import { PERFIL_DO_BUFFET_VAZIO, perfilDoBuffetSchema } from './meu-buffet';
import { validar } from './validacao';

describe('Meu buffet (pedido de 01/10/2026)', () => {
  it('o que faltar fica em branco: um objeto vazio vira o perfil vazio', () => {
    expect(validar(perfilDoBuffetSchema, {})).toEqual({ ok: true, dados: PERFIL_DO_BUFFET_VAZIO });
    expect(PERFIL_DO_BUFFET_VAZIO).toEqual({ nome: '', instagram: '', telefone: '', logoClaro: null });
  });

  it('guarda o nome, os contatos e um logo só (decisão da dona de 06/10/2026), que pode ficar vazio', () => {
    const perfil = { nome: 'Regra 3', instagram: '@regra3', telefone: '(19) 99999-0000', logoClaro: 'logo.png' };
    expect(validar(perfilDoBuffetSchema, perfil)).toEqual({ ok: true, dados: perfil });
    expect(validar(perfilDoBuffetSchema, { ...perfil, logoClaro: null })).toEqual({ ok: true, dados: { ...perfil, logoClaro: null } });
    // Não existe mais um segundo logo no perfil
    expect(Object.keys(PERFIL_DO_BUFFET_VAZIO)).toEqual(['nome', 'instagram', 'telefone', 'logoClaro']);
  });

  it('um buffet.json antigo, com o "logoEscuro" de quando eram dois logos, é aceito e a chave é descartada', () => {
    const antigo = { nome: 'Regra 3', instagram: '@regra3', telefone: '(19) 99999-0000', logoClaro: 'claro.png', logoEscuro: 'escuro.png' };
    expect(validar(perfilDoBuffetSchema, antigo)).toEqual({ ok: true, dados: { nome: 'Regra 3', instagram: '@regra3', telefone: '(19) 99999-0000', logoClaro: 'claro.png' } });
    // Só o logo escuro no arquivo antigo: fica sem logo (o campo que vale é o logoClaro)
    expect(validar(perfilDoBuffetSchema, { ...antigo, logoClaro: null })).toEqual({ ok: true, dados: { ...PERFIL_DO_BUFFET_VAZIO, nome: 'Regra 3', instagram: '@regra3', telefone: '(19) 99999-0000' } });
  });

  it('recusa campo de outro tipo', () => {
    expect(validar(perfilDoBuffetSchema, { nome: 5 })).toMatchObject({ ok: false, erro: expect.stringMatching(/^nome: esperava texto/) });
    expect(validar(perfilDoBuffetSchema, { logoClaro: 5 })).toMatchObject({ ok: false, erro: expect.stringMatching(/^logoClaro/) });
  });
});

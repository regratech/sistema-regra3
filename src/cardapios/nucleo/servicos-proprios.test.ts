import { describe, expect, it } from 'vitest';
import { BIBLIOTECA_DE_SERVICOS_VAZIA, bibliotecaDeServicosSchema, PREFIXO_DO_SERVICO_PROPRIO, servicoProprioSchema } from './servicos-proprios';
import { validar } from './validacao';

describe('serviços do dono do buffet (pedido de 02/10/2026)', () => {
  it('a biblioteca vazia é aceita e é a de quem ainda não criou nenhum serviço', () => {
    expect(validar(bibliotecaDeServicosSchema, { servicos: [] })).toEqual({ ok: true, dados: { servicos: [] } });
    expect(BIBLIOTECA_DE_SERVICOS_VAZIA).toEqual({ servicos: [] });
    expect(PREFIXO_DO_SERVICO_PROPRIO).toBe('servico-proprio-');
  });

  it('guarda id, nome e família; a família ausente vira null', () => {
    const comFamilia = { id: 'servico-proprio-1', nome: 'Café colonial', familia: 'coffee-break' };
    expect(validar(servicoProprioSchema, comFamilia)).toEqual({ ok: true, dados: comFamilia });
    expect(validar(servicoProprioSchema, { id: 'servico-proprio-2', nome: 'Mesa de frios' })).toEqual({
      ok: true,
      dados: { id: 'servico-proprio-2', nome: 'Mesa de frios', familia: null },
    });
    expect(validar(bibliotecaDeServicosSchema, { servicos: [{ id: 'servico-proprio-2', nome: 'Mesa de frios' }] })).toEqual({
      ok: true,
      dados: { servicos: [{ id: 'servico-proprio-2', nome: 'Mesa de frios', familia: null }] },
    });
  });

  it('recusa nome vazio, id vazio, família vazia e lista fora do esquema', () => {
    expect(validar(bibliotecaDeServicosSchema, { servicos: [{ id: 'servico-proprio-1', nome: '' }] })).toEqual({ ok: false, erro: 'servicos.0.nome: não pode ficar vazio' });
    expect(validar(servicoProprioSchema, { id: '', nome: 'Café colonial' })).toEqual({ ok: false, erro: 'id: não pode ficar vazio' });
    expect(validar(servicoProprioSchema, { id: 'servico-proprio-1', nome: 'Café colonial', familia: '' })).toEqual({ ok: false, erro: 'familia: não pode ficar vazio' });
    expect(validar(bibliotecaDeServicosSchema, { servicos: 'nenhum' })).toEqual({ ok: false, erro: 'servicos: esperava lista' });
    expect(validar(bibliotecaDeServicosSchema, {})).toEqual({ ok: false, erro: 'servicos: campo obrigatório' });
  });
});

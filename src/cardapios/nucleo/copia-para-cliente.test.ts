import { describe, expect, it } from 'vitest';
import { ALMOCO_TIPO_2, cardapioDeTeste } from '@/cardapios/testes/catalogo-gravado';
import { BUFFET_PADRAO } from './buffet';
import { copiarParaCliente, nomeDaProposta } from './copia-para-cliente';
import { cardapioSchema } from './modelo';
import { resumirCardapio } from './resumo-cardapio';

/** Um cardápio pronto: almoço com uma salada, o modelo escolhido, fotos, cores e textos. */
function pronto() {
  return cardapioDeTeste(
    [
      ...ALMOCO_TIPO_2,
      { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' },
      { tipo: 'escolherTemplate', templateId: 'modelo-carta', buffet: BUFFET_PADRAO },
      { tipo: 'definirEvento', campo: 'cliente', valor: 'Cliente de teste do pronto' },
      { tipo: 'definirEvento', campo: 'cidade', valor: 'Campinas' },
      { tipo: 'definirTextoProposta', chave: 'buffet.nome', valor: 'Buffet da Ana' },
      { tipo: 'definirTextoProposta', chave: 'investimento.porPessoa', valor: 'R$ 99,00' },
      { tipo: 'definirTextoProposta', chave: 'evento.linhaData', valor: 'Campinas, 1 de janeiro de 2026' },
      { tipo: 'definirFotoProposta', espaco: 'logo', arquivo: 'logo.png' },
      { tipo: 'definirCorProposta', papel: 'painel', cor: '#112233' },
    ],
    { id: 'festa-15', nome: 'Festa de 15 anos', convidados: 120 },
  );
}

describe('copiarParaCliente', () => {
  it('a proposta do cliente leva o cardápio e a proposta do pronto, e começa sem os dados do cliente', () => {
    const base = { ...pronto(), etapa: 6 as const, status: 'pronto' as const, ultimoCalculo: { convidados: 120, subtotal: 1, total: 2, porConvidado: 3, calculadoEm: 'x' } };
    const copia = copiarParaCliente(base, { id: 'proposta-1', agora: '2026-09-28T10:00:00.000Z' });

    expect(copia).toMatchObject({
      id: 'proposta-1',
      nome: 'Festa de 15 anos — novo cliente',
      uso: 'cliente',
      baseId: 'festa-15',
      baseNome: 'Festa de 15 anos',
      criadoEm: '2026-09-28T10:00:00.000Z',
      atualizadoEm: '2026-09-28T10:00:00.000Z',
      etapa: 1,
      fluxo: 3,
      status: 'rascunho',
      convidados: null,
      evento: {},
    });
    expect(copia).not.toHaveProperty('ultimoCalculo');
    // O cardápio e os custos são os do pronto
    expect(copia.secoes).toEqual(base.secoes);
    expect(copia.equipe).toEqual(base.equipe);
    expect(copia.outrosCustos).toEqual(base.outrosCustos);
    expect(copia.percentuais).toEqual(base.percentuais);
    // A proposta também: modelo, fotos, cores e textos (menos os do cliente e os valores digitados do cálculo)
    expect(copia.proposta.templateId).toBe('modelo-carta');
    expect(copia.proposta.fotos).toEqual({ logo: 'logo.png' });
    expect(copia.proposta.cores).toEqual({ painel: '#112233' });
    expect(copia.proposta.textos['buffet.nome']).toBe('Buffet da Ana');
    expect(copia.proposta.textos['rodape.frase']).toBe(base.proposta.textos['rodape.frase']);
    expect(copia.proposta.textos).not.toHaveProperty('investimento.porPessoa');
    expect(copia.proposta.textos).not.toHaveProperty('evento.linhaData');
    // A cópia vale como cardápio gravado
    expect(cardapioSchema.safeParse(copia).success).toBe(true);
  });

  it('a cópia não fica presa ao pronto: mexer numa não muda o outro', () => {
    const base = pronto();
    const copia = copiarParaCliente(base, { id: 'proposta-1', agora: '2026-09-28T10:00:00.000Z' });
    copia.secoes[0].itens.pop();
    copia.proposta.cores.painel = '#ffffff';
    expect(base.secoes[0].itens).toHaveLength(1);
    expect(base.proposta.cores.painel).toBe('#112233');
    expect(base.uso).toBe('base');
  });

  it('só um cardápio pronto pode ser copiado', () => {
    const copia = copiarParaCliente(pronto(), { id: 'proposta-1', agora: '2026-09-28T10:00:00.000Z' });
    expect(() => copiarParaCliente(copia, { id: 'proposta-2', agora: '2026-09-28T10:00:00.000Z' })).toThrow('Só um cardápio pronto pode ser usado para um cliente');
  });

  it('o nome automático é "{pronto} — {cliente}"', () => {
    expect(nomeDaProposta('Festa de 15 anos', '')).toBe('Festa de 15 anos — novo cliente');
    expect(nomeDaProposta('Festa de 15 anos', '  Ana Souza ')).toBe('Festa de 15 anos — Ana Souza');
  });

  it('um cardápio gravado antes (sem o campo) é um cardápio pronto; o resumo diz o uso, o pronto de origem e o cliente', () => {
    const { uso: _uso, baseId: _baseId, baseNome: _baseNome, ...antigo } = pronto();
    const lido = cardapioSchema.parse(antigo);
    expect(lido).toMatchObject({ uso: 'base', baseId: null, baseNome: '' });
    expect(resumirCardapio(lido)).toMatchObject({ uso: 'base', baseNome: '', cliente: 'Cliente de teste do pronto' });

    const copia = copiarParaCliente(lido, { id: 'proposta-1', agora: '2026-09-28T10:00:00.000Z' });
    expect(resumirCardapio(copia)).toMatchObject({ uso: 'cliente', baseNome: 'Festa de 15 anos', cliente: '' });
  });
});

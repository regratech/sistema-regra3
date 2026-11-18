import { describe, expect, it } from 'vitest';
import {
  MAXIMO_DO_COMENTARIO,
  MENSAGEM_AVALIACAO_JA_FEITA,
  MENSAGEM_COMENTARIO_LONGO,
  MENSAGEM_NOTA_INVALIDA,
  MENSAGEM_PEDIDO_AINDA_NAO_FINALIZADO,
  avaliacaoNova,
  avaliacoesDaLoja,
  avaliacoesLigadasDe,
  mediaDaLoja,
  NOTA_INICIAL_DA_LOJA,
  mediaEmTexto,
  podeAvaliar,
  primeiroNome,
  textoDasAvaliacoes,
} from '@/encomendas/dominio/avaliacoes';
import type { Pedido } from '@/encomendas/dominio/pedidos';

const pedido = (extra: Partial<Pedido> = {}): Pedido => ({
  id: 'p1',
  numero: 5400,
  contaId: 'c1',
  criadoEm: '2026-11-01T12:00:00.000Z',
  itens: [],
  subtotal: 10,
  total: 10,
  formaDePagamento: 'pix',
  situacaoDoPagamento: 'Confirmado',
  situacaoDaEntrega: 'Entregue',
  dados: { nomeCompleto: 'Ana Maria Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
  ...extra,
});

describe('quem pode avaliar', () => {
  it('só o pedido entregue ou retirado (situação final), ainda sem avaliação', () => {
    expect(podeAvaliar(pedido())).toBe(true);
    expect(podeAvaliar(pedido({ entrega: { tipo: 'retirada' } }))).toBe(true);
    for (const situacaoDaEntrega of ['A preparar', 'Em preparação', 'Pronto', 'Em transporte'] as const) expect(podeAvaliar(pedido({ situacaoDaEntrega }))).toBe(false);
    expect(podeAvaliar(pedido({ avaliacao: { nota: 5, em: '2026-11-02T00:00:00.000Z' } }))).toBe(false);
  });

  it('o pedido cancelado, na lixeira ou de teste não é avaliado', () => {
    expect(podeAvaliar(pedido({ cancelamento: { em: '2026-11-02T00:00:00.000Z' } }))).toBe(false);
    expect(podeAvaliar(pedido({ excluidoEm: '2026-11-02T00:00:00.000Z' }))).toBe(false);
    expect(podeAvaliar(pedido({ teste: true }))).toBe(false);
  });
});

describe('a avaliação nova', () => {
  const agora = new Date('2026-11-03T15:00:00.000Z');
  it('nota inteira de 1 a 5 e comentário opcional em texto simples (sem caracteres de controle), até 500 letras', () => {
    expect(avaliacaoNova(pedido(), 4, '  Muito bom!\r\nChegou\u0007 quentinho.  ', agora)).toEqual({ nota: 4, comentario: 'Muito bom!\nChegou quentinho.', em: agora.toISOString() });
    expect(avaliacaoNova(pedido(), 5, '   ', agora)).toEqual({ nota: 5, em: agora.toISOString() });
    expect(avaliacaoNova(pedido(), 1, undefined, agora)).toEqual({ nota: 1, em: agora.toISOString() });
    expect(avaliacaoNova(pedido(), 3, 'a'.repeat(MAXIMO_DO_COMENTARIO), agora).comentario).toHaveLength(500);
  });

  it('recusa a nota fora de 1 a 5 (ou não inteira), o comentário longo, o pedido não finalizado e a segunda avaliação', () => {
    for (const nota of [0, 6, 2.5, '5', null, undefined, Number.NaN]) expect(() => avaliacaoNova(pedido(), nota, '', agora)).toThrow(MENSAGEM_NOTA_INVALIDA);
    expect(() => avaliacaoNova(pedido(), 5, 'a'.repeat(MAXIMO_DO_COMENTARIO + 1), agora)).toThrow(MENSAGEM_COMENTARIO_LONGO);
    expect(() => avaliacaoNova(pedido(), 5, { texto: 'x' }, agora)).toThrow(MENSAGEM_COMENTARIO_LONGO);
    expect(() => avaliacaoNova(pedido({ situacaoDaEntrega: 'Pronto' }), 5, '', agora)).toThrow(MENSAGEM_PEDIDO_AINDA_NAO_FINALIZADO);
    expect(() => avaliacaoNova(pedido({ avaliacao: { nota: 2, em: agora.toISOString() } }), 5, '', agora)).toThrow(MENSAGEM_AVALIACAO_JA_FEITA);
  });
});

describe('as avaliações da loja (públicas)', () => {
  const avaliado = (id: string, nota: number, extra: Partial<Pedido> = {}, avaliacao: Partial<NonNullable<Pedido['avaliacao']>> = {}) =>
    pedido({ id, avaliacao: { nota, em: `2026-11-0${nota}T10:00:00.000Z`, ...avaliacao }, ...extra });

  it('a média (uma casa, com a nota inicial 4) e a quantidade só das visíveis; a lista da mais nova para a mais antiga, só com o primeiro nome', () => {
    const lista = [
      avaliado('a', 5, {}, { comentario: 'Perfeito.', resposta: { texto: 'Obrigada!', em: '2026-11-06T10:00:00.000Z' } }),
      avaliado('b', 4, { dados: { nomeCompleto: '  joão  pedro', email: 'j@ex.com', whatsapp: '' } }),
      avaliado('c', 1, {}, { escondida: true, comentario: 'Ruim.' }),
      pedido({ id: 'd' }),
    ];
    const loja = avaliacoesDaLoja(lista);
    expect(loja.media).toBe(4.3);
    expect(loja.total).toBe(2);
    expect(loja.avaliacoes).toEqual([
      { nota: 5, comentario: 'Perfeito.', cliente: 'Ana', em: '2026-11-05T10:00:00.000Z', resposta: { texto: 'Obrigada!', em: '2026-11-06T10:00:00.000Z' } },
      { nota: 4, cliente: 'João', em: '2026-11-04T10:00:00.000Z' },
    ]);
  });

  it('nada do pedido vai junto (nem o id, o número, o e-mail ou o telefone); os pedidos na lixeira, cancelados e de teste ficam fora', () => {
    const lista = [
      avaliado('a', 5),
      avaliado('b', 1, { excluidoEm: '2026-11-09T00:00:00.000Z' }),
      avaliado('c', 1, { cancelamento: { em: '2026-11-09T00:00:00.000Z' } }),
      avaliado('d', 1, { teste: true }),
    ];
    const loja = avaliacoesDaLoja(lista);
    expect(loja).toEqual({ media: 4.5, total: 1, avaliacoes: [{ nota: 5, cliente: 'Ana', em: '2026-11-05T10:00:00.000Z' }] });
    expect(JSON.stringify(loja)).not.toMatch(/p1|5400|ana@ex|98765|c1/);
  });

  it('sem avaliação visível: a nota inicial (4) e a lista vazia', () => {
    expect(avaliacoesDaLoja([pedido()])).toEqual({ media: 4, total: 0, avaliacoes: [] });
  });
});

describe('os textos', () => {
  it('o primeiro nome, a média e a quantidade', () => {
    expect(primeiroNome('  maria clara souza ')).toBe('Maria');
    expect(primeiroNome('')).toBe('Cliente');
    expect(mediaEmTexto(4.5)).toBe('4,5');
    expect(mediaEmTexto(5)).toBe('5,0');
    expect(textoDasAvaliacoes(1)).toBe('1 avaliação');
    expect(textoDasAvaliacoes(12)).toBe('12 avaliações');
  });
});

describe('a nota inicial e a chave das avaliações (13/11/2026)', () => {
  it('toda loja começa com 4 estrelas: a inicial conta como uma avaliação na média, nunca na quantidade', () => {
    expect(NOTA_INICIAL_DA_LOJA).toBe(4);
    expect(mediaDaLoja([])).toBe(4);
    expect(mediaDaLoja([5])).toBe(4.5);
    expect(mediaDaLoja([1])).toBe(2.5);
    expect(mediaDaLoja([5, 5, 5])).toBe(4.8);
    expect(mediaDaLoja([5, 4])).toBe(4.3);
    const loja = avaliacoesDaLoja([pedido({ avaliacao: { nota: 1, em: '2026-11-02T10:00:00.000Z' } })]);
    expect(loja).toMatchObject({ media: 2.5, total: 1 });
  });

  it('desligadas sem o campo (as lojas de antes e as novas); ligadas só com true', () => {
    expect(avaliacoesLigadasDe(undefined)).toBe(false);
    expect(avaliacoesLigadasDe(false)).toBe(false);
    expect(avaliacoesLigadasDe('true')).toBe(false);
    expect(avaliacoesLigadasDe(true)).toBe(true);
  });
});

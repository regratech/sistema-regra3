// Cardápios prontos (pedido da dona, 19/10/2026): o store da tabela
// prec_cardapio_pronto e as contas de usar um cardápio no orçamento. O banco
// não entra: o cliente do Supabase é trocado por uma cadeia que anota cada
// chamada, e o que se confere é o que vai para a tabela e a tradução do nome
// repetido (23505) para a frase da tela.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const banco = vi.hoisted(() => ({
  chamadas: [] as [string, unknown[]][],
  resposta: { data: null as unknown, error: null as unknown },
}));

vi.mock('@/integrations/supabase/client', () => {
  const cadeia = (): unknown => new Proxy({}, {
    get: (_alvo, prop) => {
      if (prop === 'then') {
        return (ok: (v: unknown) => void, erro: (e: unknown) => void) => Promise.resolve(banco.resposta).then(ok, erro);
      }
      return (...args: unknown[]) => { banco.chamadas.push([String(prop), args]); return cadeia(); };
    },
  });
  const db = () => ({ from: (nome: string) => { banco.chamadas.push(['from', [nome]]); return cadeia(); } });
  return { db, supabase: {}, cal: db };
});

const {
  excluirCardapioPronto, listarCardapiosProntos, renomearCardapioPronto, salvarCardapioPronto,
} = await import('@/lib/precificacao-store');
const {
  chaveDoCardapio, layoutDaProposta, pratosComCustoDeHoje, pratosDoOrcamento, queEntram, resumoDasCategorias, rotuloDoCardapio,
} = await import('@/lib/cardapio-pronto');

const chamada = (nome: string) => banco.chamadas.find(([p]) => p === nome)?.[1];
const RISOTO = { receita_id: 'risoto', nome: 'Risoto de limão', categoria: 'Risotos', medida: 'g' as const, porcao: 120, fator_correcao: 1 };

beforeEach(() => {
  banco.chamadas = [];
  banco.resposta = { data: null, error: null };
});

describe('store dos cardápios prontos', () => {
  it('lista os do buffet e confere os pratos do jsonb', async () => {
    banco.resposta = {
      data: [{
        id: 'c1', empresa_id: 'emp1', nome: 'Premium', ordem: 0, criado_em: '2026-10-19T10:00:00Z', atualizado_em: '2026-10-19T11:00:00Z',
        itens: [{ ...RISOTO, porcao: '120', fator_correcao: null }, 'lixo', { receita_id: null, nome: 'Bolo da casa', categoria: 'Sobremesas', medida: 'un', porcao: 1, fator_correcao: 1 }],
      }],
      error: null,
    };
    const lista = await listarCardapiosProntos('emp1');
    expect(chamada('from')).toEqual(['prec_cardapio_pronto']);
    expect(chamada('select')).toEqual(['*']);
    expect(chamada('eq')).toEqual(['empresa_id', 'emp1']);
    expect(lista).toEqual([{
      id: 'c1', empresa_id: 'emp1', nome: 'Premium', ordem: 0, criado_em: '2026-10-19T10:00:00Z', atualizado_em: '2026-10-19T11:00:00Z',
      itens: [RISOTO, { receita_id: null, nome: 'Bolo da casa', categoria: 'Sobremesas', medida: 'un', porcao: 1, fator_correcao: 1 }],
      // Sem a coluna layout (antes da migração 20261019130000): sem preferência.
      layout: null,
    }]);
  });

  it('antes da migração (a leitura falha) a lista vem vazia', async () => {
    banco.resposta = { data: null, error: { code: '42P01', message: 'relation does not exist' } };
    await expect(listarCardapiosProntos('emp1')).resolves.toEqual([]);
  });

  it('o novo entra com o buffet, o nome sem espaços nas pontas e os pratos sem o custo', async () => {
    banco.resposta = { data: { id: 'c9', empresa_id: 'emp1', nome: 'Premium', itens: [RISOTO], ordem: 0 }, error: null };
    const salvo = await salvarCardapioPronto('emp1', {
      nome: '  Premium ', itens: [{ ...RISOTO, custo_unidade: 0.02 } as typeof RISOTO],
    });
    expect(salvo.id).toBe('c9');
    expect(chamada('update')).toBeUndefined();
    const linha = chamada('insert')![0] as Record<string, unknown>;
    expect(linha).toMatchObject({ empresa_id: 'emp1', nome: 'Premium', itens: [RISOTO] });
    expect((linha.itens as object[])[0]).not.toHaveProperty('custo_unidade');
    expect(chamada('select')).toEqual(['*']);
  });

  it('com id troca os pratos do que já existe', async () => {
    banco.resposta = { data: { id: 'c1', empresa_id: 'emp1', nome: 'Premium', itens: [RISOTO] }, error: null };
    await salvarCardapioPronto('emp1', { id: 'c1', nome: 'Premium', itens: [RISOTO] });
    expect(chamada('insert')).toBeUndefined();
    expect(chamada('update')![0]).toMatchObject({ nome: 'Premium', itens: [RISOTO] });
    expect(chamada('eq')).toEqual(['id', 'c1']);
  });

  it('nome repetido no buffet vira a frase da tela, ao salvar e ao renomear', async () => {
    banco.resposta = { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint' } };
    await expect(salvarCardapioPronto('emp1', { nome: 'Premium', itens: [RISOTO] }))
      .rejects.toThrow('Já existe um cardápio pronto com esse nome.');
    await expect(renomearCardapioPronto('c1', 'Premium')).rejects.toThrow('Já existe um cardápio pronto com esse nome.');
  });

  // Pedido da dona, 19/10/2026: o layout da proposta no cardápio pronto.
  it('o layout: lido do banco (o desconhecido vira sem preferência) e gravado só quando vem', async () => {
    banco.resposta = {
      data: [
        { id: 'c1', empresa_id: 'emp1', nome: 'A', itens: [], layout: 'modelo-02' },
        { id: 'c2', empresa_id: 'emp1', nome: 'B', itens: [], layout: 'resumo' },
        { id: 'c3', empresa_id: 'emp1', nome: 'C', itens: [], layout: 'modelo-99' },
      ],
      error: null,
    };
    expect((await listarCardapiosProntos('emp1')).map((c) => c.layout)).toEqual(['modelo-02', 'resumo', null]);

    banco.chamadas = [];
    banco.resposta = { data: { id: 'c9', empresa_id: 'emp1', nome: 'Premium', itens: [RISOTO], layout: 'resumo' }, error: null };
    const salvo = await salvarCardapioPronto('emp1', { nome: 'Premium', itens: [RISOTO], layout: 'resumo' });
    expect(chamada('insert')![0]).toMatchObject({ layout: 'resumo' });
    expect(salvo.layout).toBe('resumo');

    banco.chamadas = [];
    await salvarCardapioPronto('emp1', { id: 'c1', nome: 'Premium', itens: [RISOTO], layout: null });
    expect(chamada('update')![0]).toMatchObject({ layout: null });

    // Atualizar só os pratos (sem layout) não mexe no layout gravado.
    banco.chamadas = [];
    await salvarCardapioPronto('emp1', { id: 'c1', nome: 'Premium', itens: [RISOTO] });
    expect(chamada('update')![0]).not.toHaveProperty('layout');
  });

  it('o layout da proposta de agora: o resumo, o modelo ou nada', () => {
    expect(layoutDaProposta(null)).toBeNull();
    expect(layoutDaProposta({ documento: 'modelo', modelo_id: null })).toBeNull();
    expect(layoutDaProposta({ documento: 'modelo', modelo_id: 'modelo-01' })).toBe('modelo-01');
    expect(layoutDaProposta({ documento: 'resumo', modelo_id: 'modelo-01' })).toBe('resumo');
  });

  it('renomear e excluir vão pelo id', async () => {
    await renomearCardapioPronto('c1', ' Pro ');
    expect(chamada('update')![0]).toMatchObject({ nome: 'Pro' });
    expect(chamada('eq')).toEqual(['id', 'c1']);
    banco.chamadas = [];
    await excluirCardapioPronto('c2');
    expect(chamada('delete')).toEqual([]);
    expect(chamada('eq')).toEqual(['id', 'c2']);
  });
});

describe('contas do cardápio pronto', () => {
  it('o custo é o de hoje; o prato cuja receita saiu vem sem custo e é contado', () => {
    const { itens, semReceita } = pratosComCustoDeHoje(
      [RISOTO, { ...RISOTO, receita_id: 'sumiu', nome: 'Bobó' }],
      new Set(['risoto']),
      new Map([['risoto', 0.02], ['sumiu', 0.5]]),
    );
    expect(itens.map((i) => i.custo_unidade)).toEqual([0.02, null]);
    expect(itens[1]).toMatchObject({ nome: 'Bobó', porcao: 120 });
    expect(semReceita).toBe(1);
  });

  it('juntar põe só o que o orçamento não tem (pela receita ou, sem ela, pelo nome)', () => {
    const atuais = [{ receita_id: 'risoto', nome: 'Risoto' }, { receita_id: null, nome: 'Bolo da casa' }];
    const novos = [
      { receita_id: 'risoto', nome: 'Risoto' }, { receita_id: 'paoq', nome: 'Pão de queijo' },
      { receita_id: null, nome: ' bolo da casa' }, { receita_id: 'paoq', nome: 'Pão de queijo' },
    ];
    expect(queEntram(atuais, novos)).toEqual([{ receita_id: 'paoq', nome: 'Pão de queijo' }]);
  });

  it('os textos: partes do cardápio, rótulo e a chave do nome', () => {
    expect(resumoDasCategorias([{ categoria: 'Risotos' }])).toBe('Risotos');
    expect(resumoDasCategorias([{ categoria: 'Risotos' }, { categoria: 'Saladas' }, { categoria: 'Risotos' }])).toBe('Risotos e Saladas');
    expect(resumoDasCategorias(['A', 'B', 'C', 'D', 'E'].map((categoria) => ({ categoria })))).toBe('A, B, C e mais 2');
    expect(rotuloDoCardapio('Premium')).toBe('Cardápio Premium');
    expect(rotuloDoCardapio('cardápio pro')).toBe('cardápio pro');
    expect(chaveDoCardapio('  PREMIUM ')).toBe(chaveDoCardapio('premium'));
    expect(pratosDoOrcamento([{ ...RISOTO, custo_unidade: 0.02 }])).toEqual([RISOTO]);
  });
});

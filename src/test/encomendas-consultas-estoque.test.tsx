// As consultas do estoque: useMovimentacoes chama estoque.movimentacoes com o filtro e a chave certa; useCadastro junta
// insumos, preparos e receitas como em consultas-estoque.ts da origem.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { RECEITAS } from '@/test/fixtures-encomendas/semente';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));

// só o que a consulta junta: os testes não olham dentro dos insumos
const INSUMOS_DE_TESTE = [{ id: 'i1', nome: 'Farinha de trigo', unidade: 'kg' }];

const { useMovimentacoes, useCadastro } = await import('@/encomendas/dados/consultas-do-estoque');

const fetchFalso = vi.fn();
let respostas: Record<string, unknown> = {};
let falhas: string[] = [];
const chamadas = () =>
  fetchFalso.mock.calls.map(([, init]) => {
    const { grupo, metodo, args } = JSON.parse(init.body) as { grupo: string; metodo: string; args: unknown[] };
    return { grupo, metodo, args };
  });

function cliente() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  return { qc, wrapper };
}

beforeEach(() => {
  respostas = {};
  falhas = [];
  fetchFalso.mockReset();
  fetchFalso.mockImplementation(async (_url: string, init: { body: string }) => {
    const { grupo, metodo } = JSON.parse(init.body);
    if (falhas.includes(`${grupo}.${metodo}`)) return new Response(JSON.stringify({ erro: 'Falhou.' }), { status: 500 });
    return new Response(JSON.stringify({ resultado: respostas[`${grupo}.${metodo}`] ?? [] }), { status: 200 });
  });
  vi.stubGlobal('fetch', fetchFalso);
});
afterEach(() => vi.unstubAllGlobals());

describe('useMovimentacoes', () => {
  it('sem filtro lê todas, com a chave "tudo"', async () => {
    const { qc, wrapper } = cliente();
    const { result } = renderHook(() => useMovimentacoes(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(chamadas()).toEqual([{ grupo: 'estoque', metodo: 'movimentacoes', args: [] }]);
    expect(qc.getQueryCache().find({ queryKey: ['encomendas', 'movimentacoes', 'tudo', 'tudo'], exact: true })).toBeDefined();
  });

  it('com filtro manda o alvo e o id, na chave do alvo', async () => {
    const { qc, wrapper } = cliente();
    const { result } = renderHook(() => useMovimentacoes({ alvo: 'insumo', alvoId: 'i1' }), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(chamadas()).toEqual([{ grupo: 'estoque', metodo: 'movimentacoes', args: [{ alvo: 'insumo', alvoId: 'i1' }] }]);
    expect(qc.getQueryCache().find({ queryKey: ['encomendas', 'movimentacoes', 'insumo', 'i1'], exact: true })).toBeDefined();
  });

  it('desligada (ligada = false) não chama o servidor', async () => {
    const { wrapper } = cliente();
    const { result } = renderHook(() => useMovimentacoes(undefined, false), { wrapper });
    await new Promise((r) => setTimeout(r, 30));
    expect(result.current.fetchStatus).toBe('idle');
    expect(chamadas()).toEqual([]);
  });
});

describe('useCadastro', () => {
  it('junta insumos, preparos e receitas', async () => {
    respostas = { 'insumos.listar': INSUMOS_DE_TESTE, 'preparos.listar': [], 'receitas.listar': RECEITAS };
    const { wrapper } = cliente();
    const { result } = renderHook(() => useCadastro(), { wrapper });
    expect(result.current.cadastro).toBeUndefined();
    expect(result.current.carregando).toBe(true);
    await waitFor(() => expect(result.current.cadastro).toBeDefined());
    expect(result.current.cadastro).toEqual({ insumos: INSUMOS_DE_TESTE, preparos: [], receitas: RECEITAS });
    expect(result.current.carregando).toBe(false);
    expect(result.current.erro).toBe(false);
    expect(chamadas().map((c) => `${c.grupo}.${c.metodo}`).sort()).toEqual(['insumos.listar', 'preparos.listar', 'receitas.listar']);
  });

  it('com uma leitura falhando, não há cadastro e o erro aparece', async () => {
    respostas = { 'insumos.listar': INSUMOS_DE_TESTE };
    falhas = ['preparos.listar'];
    const { wrapper } = cliente();
    const { result } = renderHook(() => useCadastro(), { wrapper });
    await waitFor(() => expect(result.current.erro).toBe(true));
    expect(result.current.cadastro).toBeUndefined();
  });
});

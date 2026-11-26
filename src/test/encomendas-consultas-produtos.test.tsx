// As consultas das telas de Produtos e Embalagens: cada gancho chama POST /api/repositorio com o grupo e o método
// certos, com as chaves de chavesDasEncomendas; os invalidar* refazem o mesmo conjunto de chaves das Encomendas.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));

const c = await import('@/encomendas/dados/consultas-dos-produtos');
const { chavesDasEncomendas } = await import('@/encomendas/dados/repositorio');

const fetchFalso = vi.fn();
const chamadas = () =>
  fetchFalso.mock.calls.map(([, init]) => {
    const { grupo, metodo } = JSON.parse(init.body) as { grupo: string; metodo: string };
    return { grupo, metodo };
  });

function cliente() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  return { qc, wrapper };
}

beforeEach(() => {
  fetchFalso.mockReset();
  fetchFalso.mockImplementation(async () => new Response(JSON.stringify({ resultado: [] }), { status: 200 }));
  vi.stubGlobal('fetch', fetchFalso);
});
afterEach(() => vi.unstubAllGlobals());

describe('chaves novas', () => {
  it('embalagens, fornecedores, categorias e os ícones das categorias', () => {
    expect(chavesDasEncomendas.embalagens).toEqual(['encomendas', 'embalagens']);
    expect(chavesDasEncomendas.fornecedores).toEqual(['encomendas', 'fornecedores']);
    expect(chavesDasEncomendas.categorias).toEqual(['encomendas', 'categorias']);
    expect(chavesDasEncomendas.iconesDasCategorias).toEqual(['encomendas', 'categorias', 'icones']);
  });
});

describe('ganchos de leitura', () => {
  const casos: [string, () => unknown, string, string, readonly string[]][] = [
    ['useEmbalagens', () => c.useEmbalagens(), 'embalagens', 'listar', chavesDasEncomendas.embalagens],
    ['useFornecedores', c.useFornecedores, 'fornecedores', 'listar', chavesDasEncomendas.fornecedores],
    ['useCategorias', c.useCategorias, 'categorias', 'listar', chavesDasEncomendas.categorias],
    ['useIconesDasCategorias', c.useIconesDasCategorias, 'categorias', 'icones', chavesDasEncomendas.iconesDasCategorias],
  ];
  it.each(casos)('%s chama %s.%s', async (_nome, gancho, grupo, metodo, chave) => {
    const { qc, wrapper } = cliente();
    const { result } = renderHook(() => gancho() as { isSuccess: boolean }, { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(chamadas()).toEqual([{ grupo, metodo }]);
    expect(qc.getQueryCache().find({ queryKey: chave, exact: true })).toBeDefined();
  });

  it('useEmbalagens({ enabled: false }) não pede nada', async () => {
    const { wrapper } = cliente();
    const { result } = renderHook(() => c.useEmbalagens({ enabled: false }), { wrapper });
    await new Promise((r) => setTimeout(r, 10));
    expect(result.current.fetchStatus).toBe('idle');
    expect(fetchFalso).not.toHaveBeenCalled();
  });
});

describe('invalidar*', () => {
  const chavesInvalidadas = async (fn: (qc: QueryClient) => unknown) => {
    const { qc } = cliente();
    const espia = vi.spyOn(qc, 'invalidateQueries');
    await fn(qc);
    return espia.mock.calls.map(([f]) => JSON.stringify((f as { queryKey: unknown }).queryKey)).sort();
  };
  const em = (...ks: readonly (readonly string[])[]) => ks.map((k) => JSON.stringify(k)).sort();
  const k = chavesDasEncomendas;

  it('invalidarCustos refaz preços, receitas e produtos', async () => {
    expect(await chavesInvalidadas(c.invalidarCustos)).toEqual(em(k.precos, k.receitas, k.produtos));
    // como na origem: não devolve a promessa (o onSuccess de quem chama não espera)
    expect(c.invalidarCustos(cliente().qc)).toBeUndefined();
  });
  it('invalidarCategorias refaz as categorias (e os ícones, pela chave), os produtos e as receitas', async () => {
    expect(await chavesInvalidadas(c.invalidarCategorias)).toEqual(em(k.categorias, k.produtos, k.receitas));
    const { qc } = cliente();
    qc.setQueryData(k.iconesDasCategorias, {});
    await c.invalidarCategorias(qc);
    expect(qc.getQueryState(k.iconesDasCategorias)?.isInvalidated).toBe(true);
  });
});

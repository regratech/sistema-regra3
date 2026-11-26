// As consultas da Produção, Compras e Cozinha: cada gancho chama POST /api/repositorio com o grupo e o método
// certos; o custo dos produtos sai como nas Encomendas; os invalidar* refazem o mesmo conjunto de chaves.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { PRODUTOS_DA_PLANILHA, RECEITAS } from '@/test/fixtures-encomendas/semente';
import { custoDoProduto, origemDoCusto } from '@/encomendas/dominio/custos';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));

const c = await import('@/encomendas/dados/consultas-da-producao');
const { chavesDasEncomendas } = await import('@/encomendas/dados/repositorio');

const fetchFalso = vi.fn();
let respostas: Record<string, unknown> = {};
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
  respostas = {};
  fetchFalso.mockReset();
  fetchFalso.mockImplementation(async (_url: string, init: { body: string }) => {
    const { grupo, metodo } = JSON.parse(init.body);
    return new Response(JSON.stringify({ resultado: respostas[`${grupo}.${metodo}`] ?? [] }), { status: 200 });
  });
  vi.stubGlobal('fetch', fetchFalso);
});
afterEach(() => vi.unstubAllGlobals());

describe('ganchos de leitura', () => {
  const casos: [string, () => unknown, string, string, readonly string[]][] = [
    ['usePrecos', c.usePrecos, 'precos', 'obter', chavesDasEncomendas.precos],
    ['useReceitas', c.useReceitas, 'receitas', 'listar', chavesDasEncomendas.receitas],
    ['useInsumos', c.useInsumos, 'insumos', 'listar', chavesDasEncomendas.insumos],
    ['usePreparos', c.usePreparos, 'preparos', 'listar', chavesDasEncomendas.preparos],
    ['useListaDeCompras', c.useListaDeCompras, 'compras', 'listar', chavesDasEncomendas.listaDeCompras],
    ['useFaltasDaProducao', c.useFaltasDaProducao, 'compras', 'faltas', chavesDasEncomendas.faltas],
    ['useTarefas', c.useTarefas, 'tarefas', 'listar', chavesDasEncomendas.tarefas],
    ['useComandas', c.useComandas, 'tarefas', 'comandas', chavesDasEncomendas.comandas],
    ['useEquipeDaCozinha', c.useEquipeDaCozinha, 'equipeDaCozinha', 'listar', chavesDasEncomendas.equipe],
    ['usePlanosDeEvento', c.usePlanosDeEvento, 'planosDeEvento', 'listar', chavesDasEncomendas.planos],
  ];
  it.each(casos)('%s chama %s.%s', async (_nome, gancho, grupo, metodo, chave) => {
    const { qc, wrapper } = cliente();
    const { result } = renderHook(() => gancho() as { isSuccess: boolean }, { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(chamadas()).toEqual([{ grupo, metodo }]);
    expect(qc.getQueryCache().find({ queryKey: chave })).toBeDefined();
    expect(chave[0]).toBe('encomendas');
  });
});

describe('useProdutos', () => {
  it('lê produtos, receitas e preços e devolve o custo como nas Encomendas', async () => {
    const produto = PRODUTOS_DA_PLANILHA[0];
    const receita = RECEITAS.find((r) => r.id === produto.receitaId);
    respostas = { 'produtos.listar': [produto], 'receitas.listar': RECEITAS, 'precos.obter': {} };
    const { wrapper } = cliente();
    const { result } = renderHook(() => c.useProdutos(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data![0]).toMatchObject({ id: produto.id, custo: custoDoProduto(produto, receita, {}), origemDoCusto: origemDoCusto(produto, receita, {}) });
    expect(chamadas().map((x) => `${x.grupo}.${x.metodo}`).sort()).toEqual(['precos.obter', 'produtos.listar', 'receitas.listar']);
  });

  it('o produto criado no ADM lê também insumos e preparos e tem custo da receita ligada', async () => {
    const novo = { ...PRODUTOS_DA_PLANILHA[0], id: 'novo', criadoNoAdm: true, receitaId: undefined };
    respostas = { 'produtos.listar': [novo], 'receitas.listar': RECEITAS, 'precos.obter': {} };
    const { wrapper } = cliente();
    const { result } = renderHook(() => c.useProdutos(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data![0]).toMatchObject({ custo: 0, origemDoCusto: 'receita' });
    const grupos = chamadas().map((x) => x.grupo);
    expect(grupos).toContain('insumos');
    expect(grupos).toContain('preparos');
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

  it('invalidarCompras refaz a lista e as faltas', async () => {
    expect(await chavesInvalidadas(c.invalidarCompras)).toEqual(em(k.listaDeCompras, k.faltas));
  });
  it('invalidarEstoque refaz o estoque e o que sai dele', async () => {
    expect(await chavesInvalidadas(c.invalidarEstoque)).toEqual(em(k.insumos, k.preparos, k.movimentacoes, k.listaDeCompras, k.precos, k.receitas, k.produtos));
  });
  it('invalidarTarefas refaz tarefas, comandas, equipe, pedidos e o estoque', async () => {
    const r = await chavesInvalidadas(c.invalidarTarefas);
    expect(r).toEqual(em(k.tarefas, k.comandas, k.equipe, k.pedidos, k.insumos, k.preparos, k.movimentacoes, k.listaDeCompras, k.precos, k.receitas, k.produtos));
  });
});

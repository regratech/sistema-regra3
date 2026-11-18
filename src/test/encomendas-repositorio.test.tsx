// O cliente do repositório das Encomendas (POST /api/repositorio), as chaves de
// consulta e o vigia da versão (GET /api/versao), que invalida as consultas ['encomendas'].
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const estado = vi.hoisted(() => ({ token: 'token-da-sessao' as string | null }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: estado.token ? { access_token: estado.token } : null } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));

const { chamarRepositorio, chavesDasEncomendas } = await import('@/encomendas/dados/repositorio');
const { useVigiaDasEncomendas, INTERVALO_VISIVEL, INTERVALO_ESCONDIDA } = await import('@/encomendas/dados/vigia');
const { ErroDasEncomendas, MENSAGEM_SESSAO_TERMINOU, ENDERECO_DAS_ENCOMENDAS } = await import('@/encomendas/dados/api');

const resposta = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const fetchFalso = vi.fn();
const falhou = async (p: Promise<unknown>) => (await p.then(() => null, (e: unknown) => e)) as InstanceType<typeof ErroDasEncomendas>;

describe('chamarRepositorio', () => {
  beforeEach(() => {
    fetchFalso.mockReset();
    estado.token = 'token-da-sessao';
    vi.stubGlobal('fetch', fetchFalso);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('manda grupo, método e argumentos e devolve o resultado', async () => {
    fetchFalso.mockResolvedValue(resposta({ resultado: [{ id: 'p1' }], vazio: false, versao: 7 }));
    const r = await chamarRepositorio<{ id: string }[]>('pedidos', 'listar', 'a', 2);
    expect(r).toEqual([{ id: 'p1' }]);
    const [url, init] = fetchFalso.mock.calls[0];
    expect(url).toBe(`${ENDERECO_DAS_ENCOMENDAS}/api/repositorio`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ grupo: 'pedidos', metodo: 'listar', args: ['a', 2] });
    expect(init.headers.Authorization).toBe('Bearer token-da-sessao');
  });

  it('devolve undefined quando a resposta vem vazia', async () => {
    fetchFalso.mockResolvedValue(resposta({ vazio: true, versao: 8 }));
    expect(await chamarRepositorio('pedidos', 'cancelar', 'p1')).toBeUndefined();
  });

  it('um 403 vira ErroDasEncomendas com a mensagem do servidor', async () => {
    fetchFalso.mockResolvedValue(resposta({ erro: 'Sem permissão.', acesso: true }, 403));
    const erro = await falhou(chamarRepositorio('pedidos', 'cancelar', 'p1'));
    expect(erro).toBeInstanceOf(ErroDasEncomendas);
    expect(erro.status).toBe(403);
    expect(erro.message).toBe('Sem permissão.');
  });

  it('um 401 do servidor vira a mensagem de sessão terminada', async () => {
    fetchFalso.mockResolvedValue(resposta({ erro: 'Sessão expirada.', sessao: true }, 401));
    const erro = await falhou(chamarRepositorio('pedidos', 'listar'));
    expect(erro).toBeInstanceOf(ErroDasEncomendas);
    expect(erro.status).toBe(401);
    expect(erro.message).toBe(MENSAGEM_SESSAO_TERMINOU);
  });

  it('sem sessão do Regra+ nem chama o servidor', async () => {
    estado.token = null;
    const erro = await falhou(chamarRepositorio('pedidos', 'listar'));
    expect(erro.message).toBe(MENSAGEM_SESSAO_TERMINOU);
    expect(fetchFalso).not.toHaveBeenCalled();
  });
});

describe('chaves de consulta', () => {
  it('todas começam por encomendas', () => {
    expect(chavesDasEncomendas.pedidos).toEqual(['encomendas', 'pedidos']);
    expect(chavesDasEncomendas.pedido('p1')).toEqual(['encomendas', 'pedido', 'p1']);
    expect(chavesDasEncomendas.configuracao).toEqual(['encomendas', 'configuracao']);
    expect(chavesDasEncomendas.veiculos).toEqual(['encomendas', 'veiculos']);
    expect(chavesDasEncomendas.entregadores).toEqual(['encomendas', 'entregadores']);
    expect(chavesDasEncomendas.avaliacoes).toEqual(['encomendas', 'avaliacoes']);
    expect(chavesDasEncomendas.notificacoes('p1')).toEqual(['encomendas', 'notificacoes', 'p1']);
  });
});

describe('useVigiaDasEncomendas', () => {
  let versao: number;
  let qc: QueryClient;
  const visibilidade = (v: 'visible' | 'hidden') =>
    Object.defineProperty(document, 'visibilityState', { value: v, configurable: true });
  const avancar = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

  const montar = () =>
    renderHook(() => useVigiaDasEncomendas(), {
      wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>,
    });

  beforeEach(() => {
    vi.useFakeTimers();
    versao = 1;
    qc = new QueryClient();
    visibilidade('visible');
    fetchFalso.mockReset();
    fetchFalso.mockImplementation(async () => resposta({ versao }));
    vi.stubGlobal('fetch', fetchFalso);
    estado.token = 'token-da-sessao';
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('invalida as consultas das Encomendas quando a versão muda', async () => {
    const invalidar = vi.spyOn(qc, 'invalidateQueries');
    montar();
    await avancar(0);
    expect(fetchFalso.mock.calls[0][0]).toBe(`${ENDERECO_DAS_ENCOMENDAS}/api/versao`);
    expect(invalidar).not.toHaveBeenCalled(); // a primeira leitura só guarda o número
    versao = 2;
    await avancar(INTERVALO_VISIVEL);
    expect(invalidar).toHaveBeenCalledTimes(1);
    expect(invalidar).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ['encomendas'] }));
  });

  it('a invalidação do vigia não relê a entrada, só as outras consultas', async () => {
    const entrada = vi.fn(async () => ({ loja: 'x' }));
    const pedidos = vi.fn(async () => []);
    qc.setQueryDefaults(['encomendas'], { staleTime: 0 });
    const oE = qc.getQueryCache().build(qc, { queryKey: ['encomendas', 'entrada', 'u1'], queryFn: entrada });
    const oP = qc.getQueryCache().build(qc, { queryKey: ['encomendas', 'pedidos'], queryFn: pedidos });
    await oE.fetch();
    await oP.fetch();
    entrada.mockClear(); pedidos.mockClear();
    const invalidar = vi.spyOn(qc, 'invalidateQueries');
    montar();
    await avancar(0);
    versao = 2;
    await avancar(INTERVALO_VISIVEL);
    expect(invalidar).toHaveBeenCalledTimes(1);
    const filtro = invalidar.mock.calls[0][0] as { predicate: (q: unknown) => boolean };
    expect(filtro.predicate(oE)).toBe(false);
    expect(filtro.predicate(oP)).toBe(true);
  });

  it('não invalida quando a versão é a mesma', async () => {
    const invalidar = vi.spyOn(qc, 'invalidateQueries');
    montar();
    await avancar(INTERVALO_VISIVEL * 3);
    expect(fetchFalso.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(invalidar).not.toHaveBeenCalled();
  });

  it('pergunta a cada 4 s com a janela visível e a cada 10 s escondida', async () => {
    expect(INTERVALO_VISIVEL).toBe(4_000);
    expect(INTERVALO_ESCONDIDA).toBe(10_000);
    montar();
    await avancar(0);
    const base = fetchFalso.mock.calls.length;
    await avancar(4_000);
    expect(fetchFalso.mock.calls.length).toBe(base + 1);
    visibilidade('hidden');
    await avancar(4_000); // a pergunta já marcada ainda acontece
    const escondida = fetchFalso.mock.calls.length;
    await avancar(9_000);
    expect(fetchFalso.mock.calls.length).toBe(escondida);
    await avancar(1_000);
    expect(fetchFalso.mock.calls.length).toBe(escondida + 1);
  });

  it('pergunta de novo ao voltar o foco para a janela', async () => {
    montar();
    await avancar(0);
    const antes = fetchFalso.mock.calls.length;
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(fetchFalso.mock.calls.length).toBe(antes + 1);
  });

  it('para de perguntar ao sair da tela', async () => {
    const { unmount } = montar();
    await avancar(0);
    unmount();
    const antes = fetchFalso.mock.calls.length;
    await avancar(30_000);
    expect(fetchFalso.mock.calls.length).toBe(antes);
  });
});

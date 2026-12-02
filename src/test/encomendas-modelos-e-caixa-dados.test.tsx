// Os dados de Modelos festa salva e da Caixa de entrada: as rotas próprias do servidor (caminho, método e corpo da
// origem), a fila das marcas de lido (presa à conta e à loja) e os arquivos protegidos. Os servidores de mentira
// respondem com a forma das rotas de server/app.ts das Encomendas.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode, type ReactNode } from 'react';

vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({ token: 't' as string | null, sessao: 'u1', tela: 'u1' }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: estado.token ? { access_token: estado.token, user: { id: estado.sessao } } : null } }) },
  },
}));
vi.mock('@/lib/supabase-store', () => ({
  getAllOwners: async () => [{ user_id: 'u1', name: 'Buffet Um', email: 'um@x.com', created_at: '', avatar_url: null }],
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: estado.tela } }) }));

const API = 'https://menu.festasalva.com.br';
const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });

interface Chamada { caminho: string; metodo: string; corpo?: unknown; keepalive?: boolean; token?: string }
let chamadas: Chamada[] = [];
let responder: (c: Chamada) => Response | Promise<Response>;
let loja = 'l1';
let papel: 'adm' | 'leitura' = 'adm';

const aviso = (id: string, lida: boolean) => ({ id, tipo: 'aviso', titulo: id, texto: 'x', em: '2026-11-09T10:00:00.000Z', lida });
const caixa = (lidas: string[] = []) => ({
  festaSalva: [aviso('a1', lidas.includes('a1')), aviso('a2', lidas.includes('a2'))],
  meuBuffet: [{ id: 'i1', tipo: 'pedido-novo', em: '2026-11-09T10:00:00.000Z', pedidoId: 'p1', numero: 1, lida: lidas.includes('i1') }],
  naoLidas: 3 - lidas.length,
});

/** Os módulos de novo a cada teste: a fila das marcas começa vazia. */
async function carregar() {
  vi.resetModules();
  const modelos = await import('@/encomendas/dados/nossos-modelos');
  const caixaDeEntrada = await import('@/encomendas/dados/caixa-de-entrada');
  const midias = await import('@/encomendas/dados/midias');
  const api = await import('@/encomendas/dados/api');
  return { ...modelos, ...caixaDeEntrada, ...midias, ...api };
}

function cliente(staleTime = 0) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  return { qc, wrapper };
}

beforeEach(() => {
  estado.token = 't';
  estado.sessao = 'u1';
  estado.tela = 'u1';
  loja = 'l1';
  papel = 'adm';
  chamadas = [];
  responder = () => json({ ok: true });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    expect(url.startsWith(API)).toBe(true);
    const c: Chamada = {
      caminho: url.slice(API.length),
      metodo: init.method ?? 'GET',
      ...(init.body != null && { corpo: JSON.parse(init.body as string) }),
      ...(init.keepalive && { keepalive: true }),
      token: (init.headers as Record<string, string>)?.Authorization,
    };
    if (c.caminho === '/api/regramais/entrada')
      return json({ loja: { id: loja, nome: loja, endereco: `menu.festasalva.com.br/${loja}` }, papel, plataforma: false });
    chamadas.push(c);
    return responder(c);
  }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const pedidos = () => chamadas.map(({ token: _t, ...c }) => c);

describe('nossos-modelos', () => {
  it('a lista: GET /api/nossos-modelos, com as listas que faltarem vazias', async () => {
    const m = await carregar();
    const produtos = [{ id: 'p', nome: 'Torta', categoria: 'Doces', natal: false, noBuffet: true }];
    responder = () => json({ regra3: false, produtos });
    expect(await m.listarModelos()).toEqual({ produtos, receitas: [], eventos: [] });
    expect(pedidos()).toEqual([{ caminho: '/api/nossos-modelos', metodo: 'GET' }]);
  });

  it('copiar e excluir produtos, pelas rotas de Produtos Festa salva; excluir devolve os mantidos', async () => {
    const m = await carregar();
    responder = (c) => (c.caminho.endsWith('/excluir') ? json({ excluidos: { produtos: 1, mantidos: ['p2'] } }) : json({ importados: { produtos: 2 } }));
    expect(await m.copiarProdutos(['p1', 'p2'])).toBeUndefined();
    expect(await m.excluirProdutos(['p1', 'p2'])).toEqual({ mantidos: ['p2'] });
    expect(pedidos()).toEqual([
      { caminho: '/api/produtos-festasalva/importar', metodo: 'POST', corpo: { ids: ['p1', 'p2'] } },
      { caminho: '/api/produtos-festasalva/excluir', metodo: 'POST', corpo: { ids: ['p1', 'p2'] } },
    ]);
    responder = () => json({});
    expect(await m.excluirProdutos(['p1'])).toEqual({ mantidos: [] });
  });

  it('copiar receitas e abrir um produto ou uma receita (o id codificado)', async () => {
    const m = await carregar();
    responder = (c) => {
      if (c.metodo === 'POST') return json({ copiadas: 1 });
      return c.caminho.includes('/produtos/') ? json({ produto: { id: 'a b' } }) : json({ receita: { id: 'r/1' } });
    };
    expect(await m.copiarReceitas(['r1'])).toBeUndefined();
    expect(await m.verProduto('a b')).toEqual({ id: 'a b' });
    expect(await m.verReceita('r/1')).toEqual({ id: 'r/1' });
    expect(pedidos()).toEqual([
      { caminho: '/api/nossos-modelos/receitas/copiar', metodo: 'POST', corpo: { ids: ['r1'] } },
      { caminho: '/api/nossos-modelos/produtos/a%20b', metodo: 'GET' },
      { caminho: '/api/nossos-modelos/receitas/r%2F1', metodo: 'GET' },
    ]);
    expect(m.caminhoDaMidiaDoModelo('p 1', 'f1')).toBe('/api/nossos-modelos/midia/p%201/f1');
  });

  it('a recusa do servidor chega com o texto dele', async () => {
    const m = await carregar();
    responder = () => json({ erro: 'Sem permissão.', acesso: true }, 403);
    await expect(m.copiarProdutos(['p1'])).rejects.toMatchObject({ message: 'Sem permissão.', status: 403 });
  });

  it('useNossosModelos na chave combinada; relerAsEncomendas relê tudo das Encomendas menos a entrada', async () => {
    const m = await carregar();
    responder = () => json({ produtos: [], receitas: [], eventos: [] });
    const { qc, wrapper } = cliente();
    const { result } = renderHook(() => m.useNossosModelos(), { wrapper });
    await waitFor(() => expect(result.current.data).toEqual({ produtos: [], receitas: [], eventos: [] }));
    expect(qc.getQueryData(['encomendas', 'nossos-modelos'])).toBeDefined();
    qc.setQueryData(['encomendas', 'entrada', 'u1'], {});
    const relidas = ['produtos', 'receitas', 'insumos', 'embalagens'];
    for (const c of relidas) qc.setQueryData(['encomendas', c], []);
    qc.setQueryData(['outra'], 1);
    await act(() => m.relerAsEncomendas(qc));
    for (const c of relidas) expect(qc.getQueryState(['encomendas', c])?.isInvalidated, c).toBe(true);
    expect(qc.getQueryState(['encomendas', 'entrada', 'u1'])?.isInvalidated).toBe(false);
    expect(qc.getQueryState(['outra'])?.isInvalidated).toBe(false);
  });
});

describe('caixa-de-entrada: as chamadas', () => {
  it('ler: GET /api/caixa-de-entrada; o que faltar vem vazio', async () => {
    const m = await carregar();
    responder = () => json(caixa(['a1']));
    expect(await m.lerCaixa()).toEqual(caixa(['a1']));
    responder = () => json({});
    expect(await m.lerCaixa()).toEqual({ festaSalva: [], meuBuffet: [], naoLidas: 0 });
    expect(pedidos()[0]).toEqual({ caminho: '/api/caixa-de-entrada', metodo: 'GET' });
  });

  it('marcar, marcar ao sair (keepalive), marcar todas, atualizar e copiar', async () => {
    const m = await carregar();
    await m.marcarComoLidas(['a1']);
    await m.marcarComoLidas(['a1', 'i1'], { aoSair: true });
    await m.marcarTodas();
    await m.atualizarModelo('a1');
    await m.copiarModelo('a2');
    expect(pedidos()).toEqual([
      { caminho: '/api/caixa-de-entrada/lidas', metodo: 'POST', corpo: { ids: ['a1'] } },
      { caminho: '/api/caixa-de-entrada/lidas', metodo: 'POST', corpo: { ids: ['a1', 'i1'] }, keepalive: true },
      { caminho: '/api/caixa-de-entrada/lidas', metodo: 'POST', corpo: { todas: true } },
      { caminho: '/api/caixa-de-entrada/atualizar', metodo: 'POST', corpo: { id: 'a1' } },
      { caminho: '/api/caixa-de-entrada/copiar', metodo: 'POST', corpo: { id: 'a2' } },
    ]);
    expect(m.caminhoDoAnexo('a 1', 'x1')).toBe('/api/caixa-de-entrada/anexos/a%201/x1');
  });
});

describe('caixa-de-entrada: a fila das marcas de lido', () => {
  const gravadas = () => pedidos().filter((c) => c.caminho === '/api/caixa-de-entrada/lidas');
  let lidas: Set<string>;
  let falhar: boolean;
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    lidas = new Set();
    falhar = false;
    responder = (c) => {
      if (c.caminho === '/api/caixa-de-entrada') return json(caixa([...lidas]));
      if (falhar) return json({ erro: 'Erro interno.' }, 500);
      (c.corpo as { ids?: string[] }).ids?.forEach((id) => lidas.add(id));
      return json({ ok: true });
    };
  });

  async function abrir() {
    const m = await carregar();
    const { qc, wrapper } = cliente();
    const r = renderHook(() => ({ entrada: m.useEntradaNasEncomendas(), caixa: m.useCaixaDeEntrada(true), marcas: m.useMarcasDeLido() }), { wrapper });
    await waitFor(() => {
      expect(r.result.current.caixa.data).toBeDefined();
      expect(r.result.current.entrada.data).toBeDefined();
    });
    return { m, qc, ...r };
  }
  const passar = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

  it('marca na tela na hora e junta as abertas logo em seguida numa gravação só', async () => {
    const { m, result } = await abrir();
    expect(m.ESPERA_PARA_GRAVAR_AS_LIDAS).toBe(300);
    expect(result.current.caixa.data!.naoLidas).toBe(3);
    act(() => result.current.marcas.marcarNaTela('a1'));
    await waitFor(() => expect(result.current.caixa.data!.naoLidas).toBe(2));
    expect(result.current.caixa.data!.festaSalva[0].lida).toBe(true);
    act(() => result.current.marcas.marcarNaTela('i1'));
    act(() => result.current.marcas.marcarNaTela('i1'));
    expect(gravadas()).toEqual([]);
    await passar(2_100);
    expect(gravadas()).toEqual([{ caminho: '/api/caixa-de-entrada/lidas', metodo: 'POST', corpo: { ids: ['a1', 'i1'] } }]);
    await passar(5_000);
    expect(gravadas()).toHaveLength(1);
    expect(result.current.caixa.data!.naoLidas).toBe(1);
  });

  it('a falha devolve as marcas à fila: continuam lidas na tela e vão na próxima gravação', async () => {
    const { result } = await abrir();
    falhar = true;
    act(() => result.current.marcas.marcarNaTela('a1'));
    await passar(2_100);
    expect(gravadas()).toHaveLength(1);
    await act(async () => { await result.current.caixa.refetch(); });
    expect(result.current.caixa.data!.festaSalva[0].lida).toBe(true);
    falhar = false;
    act(() => result.current.marcas.marcarNaTela('a2'));
    await passar(2_100);
    expect(gravadas()[1].corpo).toEqual({ ids: ['a1', 'a2'] });
  });

  it('ao sair: grava na hora, com keepalive, e não de novo', async () => {
    const { result } = await abrir();
    act(() => result.current.marcas.marcarNaTela('a1'));
    act(() => result.current.marcas.gravarPendentes({ aoSair: true }));
    await passar(0);
    act(() => result.current.marcas.gravarPendentes());
    await passar(5_000);
    expect(gravadas()).toEqual([{ caminho: '/api/caixa-de-entrada/lidas', metodo: 'POST', corpo: { ids: ['a1'] }, keepalive: true }]);
  });

  it('ao sair, o pedido sai antes de qualquer espera (a página fecha), com o token da última chamada da mesma conta', async () => {
    const { result } = await abrir();
    act(() => result.current.marcas.marcarNaTela('a1'));
    act(() => {
      result.current.marcas.gravarPendentes({ aoSair: true });
      // sem dar a vez: ler a sessão levaria o pedido para depois do fechamento
      expect(gravadas()).toHaveLength(1);
    });
    expect(chamadas.at(-1)!.token).toBe('Bearer t');
    await passar(50);
  });

  it('o token lembrado só serve para a conta dele, e é esquecido quando a sessão acaba ou é recusada', async () => {
    const m = await carregar();
    const aoSair = (daConta: string) => m.marcarComoLidas(['a1'], { aoSair: true, daConta });
    await m.lerCaixa();
    await expect(aoSair('u2')).rejects.toMatchObject({ status: 401 });
    // a sessão acabou
    estado.token = null;
    await expect(m.lerCaixa()).rejects.toMatchObject({ status: 401 });
    await expect(aoSair('u1')).rejects.toMatchObject({ status: 401 });
    // o servidor recusou o token: o próximo pedido lê a sessão de novo
    estado.token = 't';
    await m.lerCaixa();
    const antes = responder;
    responder = () => json({ erro: 'x' }, 401);
    await expect(m.lerCaixa()).rejects.toMatchObject({ status: 401 });
    responder = antes;
    estado.token = 'novo';
    await aoSair('u1');
    expect(gravadas()).toHaveLength(1);
    expect(chamadas.at(-1)!.token).toBe('Bearer novo');
  });

  it('esquecerPendentes (depois de "Marcar todas"): nada mais é gravado', async () => {
    const { result } = await abrir();
    act(() => result.current.marcas.marcarNaTela('a1'));
    act(() => result.current.marcas.esquecerPendentes());
    await passar(5_000);
    expect(gravadas()).toEqual([]);
  });

  it('a conta de leitura não marca nada', async () => {
    papel = 'leitura';
    const { result } = await abrir();
    act(() => result.current.marcas.marcarNaTela('a1'));
    await passar(5_000);
    expect(result.current.caixa.data!.naoLidas).toBe(3);
    expect(gravadas()).toEqual([]);
  });

  it('a loja da conta mudou: a fila velha é esquecida, nem a da falha vai à loja nova', async () => {
    const { qc, result } = await abrir();
    falhar = true;
    act(() => result.current.marcas.marcarNaTela('a1'));
    await passar(2_100);
    act(() => result.current.marcas.marcarNaTela('a2'));
    expect(gravadas()).toHaveLength(1);
    falhar = false;
    loja = 'l2';
    await act(async () => { await qc.invalidateQueries({ queryKey: ['encomendas', 'entrada'] }); });
    await waitFor(() => expect(result.current.entrada.data!.loja.id).toBe('l2'));
    await passar(5_000);
    act(() => result.current.marcas.gravarPendentes());
    await passar(0);
    expect(gravadas()).toHaveLength(1);
    // a caixa guardada era da outra loja: sai e é lida de novo, sem as marcas velhas
    await waitFor(() => expect(result.current.caixa.data?.naoLidas).toBe(3));
    // na loja nova, só a marca dela
    act(() => result.current.marcas.marcarNaTela('i1'));
    await passar(2_100);
    expect(gravadas()[1].corpo).toEqual({ ids: ['i1'] });
  });

  it('relida com a gravação ainda a caminho: o item lido não volta a não lido', async () => {
    const { result } = await abrir();
    const antes = responder;
    let terminar!: (r: Response) => void;
    responder = (c) => (c.caminho.endsWith('/lidas') ? new Promise<Response>((r) => { terminar = r; }) : antes(c));
    act(() => result.current.marcas.marcarNaTela('a1'));
    await passar(2_100);
    expect(gravadas()).toHaveLength(1);
    const leituras = chamadas.length;
    await act(async () => { await result.current.caixa.refetch(); });
    await passar(50);
    expect(chamadas).toHaveLength(leituras + 1);
    expect(result.current.caixa.data!.festaSalva[0].lida).toBe(true);
    expect(result.current.caixa.data!.naoLidas).toBe(2);
    lidas.add('a1');
    await act(async () => terminar(json({ ok: true })));
    await passar(50);
    expect(result.current.caixa.data!.naoLidas).toBe(2);
  });

  it('a conta passou a só ver: as marcas pendentes são esquecidas, sem pedir ao servidor', async () => {
    const { qc, result } = await abrir();
    act(() => result.current.marcas.marcarNaTela('a1'));
    papel = 'leitura';
    await act(async () => { await qc.invalidateQueries({ queryKey: ['encomendas', 'entrada'] }); });
    await waitFor(() => expect(result.current.entrada.data!.papel).toBe('leitura'));
    await passar(5_000);
    act(() => result.current.marcas.gravarPendentes());
    await passar(50);
    expect(gravadas()).toEqual([]);
    expect(result.current.caixa.data!.naoLidas).toBe(3);
  });

  it.each([
    ['a ligação deu certo', 204],
    ['a resposta da ligação se perdeu', 500],
  ])('a loja trocada em Admin nesta aba (%s): nada da loja velha é usado nem gravado na nova', async (_caso, status) => {
    const m = await carregar();
    const { default: LojasDasEncomendas } = await import('@/components/admin/LojasDasEncomendas');
    const { qc, wrapper } = cliente(60_000); // como no App: a entrada guardada ainda vale ao voltar
    const abrirACaixa = () =>
      renderHook(() => ({ entrada: m.useEntradaNasEncomendas(), caixa: m.useCaixaDeEntrada(true), marcas: m.useMarcasDeLido() }), { wrapper });
    const antes = responder;
    const lojas = [{ id: 'l1', nome: 'Loja Alfa', endereco: 'alfa' }, { id: 'l2', nome: 'Loja Beta', endereco: 'beta' }];
    responder = (c) => {
      if (c.caminho === '/api/regramais/vinculos') return json({ vinculos: [{ donoId: 'u1', buffetId: loja }], lojas });
      if (c.caminho !== '/api/regramais/vinculos/u1') return antes(c);
      loja = 'l2';
      return status === 204 ? new Response(null, { status }) : json({ erro: 'Erro interno.' }, status);
    };
    const primeira = abrirACaixa();
    await waitFor(() => expect(primeira.result.current.caixa.data && primeira.result.current.entrada.data).toBeTruthy());
    qc.setQueryData(['encomendas', 'produtos'], [{ id: 'da-l1' }]);
    falhar = true;
    act(() => primeira.result.current.marcas.marcarNaTela('a1'));
    await passar(2_100);
    primeira.unmount();
    const tentativas = gravadas().length;
    expect(tentativas).toBe(1);
    falhar = false;

    const admin = render(<LojasDasEncomendas />, { wrapper });
    const linha = (await screen.findByText('Buffet Um')).closest('tr') as HTMLElement;
    const botao = within(linha).getByRole('button', { name: /Loja/ });
    fireEvent.pointerDown(botao, { button: 0, ctrlKey: false });
    fireEvent.keyDown(botao, { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Loja Beta' }));
    await waitFor(() => expect(pedidos()).toContainEqual({ caminho: '/api/regramais/vinculos/u1', metodo: 'PUT', corpo: { buffetId: 'l2' } }));
    await passar(50);
    admin.unmount();

    const volta = abrirACaixa();
    act(() => volta.result.current.marcas.gravarPendentes());
    await passar(5_000);
    act(() => volta.result.current.marcas.gravarPendentes());
    await passar(50);
    expect(gravadas()).toHaveLength(tentativas);
    expect(volta.result.current.entrada.data?.loja.id).toBe('l2');
    expect(volta.result.current.caixa.data!.naoLidas).toBe(3);
    expect(qc.getQueryData(['encomendas', 'produtos'])).toBeUndefined();
  });

  it('a tela fechou e a loja mudou antes dos 2 s: o relógio não grava na loja nova', async () => {
    const { qc, result, unmount } = await abrir();
    act(() => result.current.marcas.marcarNaTela('a1'));
    unmount();
    qc.setQueryData(['encomendas', 'entrada', 'u1'], { loja: { id: 'l2', nome: 'l2', endereco: 'x/l2' }, papel: 'adm', plataforma: false });
    await passar(5_000);
    expect(gravadas()).toEqual([]);
  });

  it('a gravação que falha depois da troca não entra na fila da loja nova', async () => {
    const { qc, result } = await abrir();
    const antes = responder;
    let terminar!: (r: Response) => void;
    responder = (c) => (c.caminho.endsWith('/lidas') ? new Promise<Response>((r) => { terminar = r; }) : antes(c));
    act(() => result.current.marcas.marcarNaTela('a1'));
    await passar(2_100);
    loja = 'l2';
    await act(async () => { await qc.invalidateQueries({ queryKey: ['encomendas', 'entrada'] }); });
    await waitFor(() => expect(result.current.entrada.data!.loja.id).toBe('l2'));
    responder = antes;
    await act(async () => terminar(json({ erro: 'Erro interno.' }, 500)));
    act(() => result.current.marcas.marcarNaTela('i1'));
    await passar(2_100);
    expect(gravadas().map((c) => c.corpo)).toEqual([{ ids: ['a1'] }, { ids: ['i1'] }]);
  });

  it('a sessão já é de outra conta (a tela ainda não soube): nada sai com o token dela', async () => {
    const { result, rerender } = await abrir();
    act(() => result.current.marcas.marcarNaTela('a1'));
    estado.sessao = 'u2';
    loja = 'l2';
    await passar(2_100);
    expect(gravadas()).toEqual([]);
    // a tela passa para a outra conta: a fila da anterior é esquecida
    estado.tela = 'u2';
    rerender();
    await waitFor(() => expect(result.current.entrada.data?.loja.id).toBe('l2'));
    act(() => result.current.marcas.gravarPendentes());
    await passar(5_000);
    expect(gravadas()).toEqual([]);
    // a caixa guardada era da outra loja: sai e é lida de novo, sem as marcas velhas
    await waitFor(() => expect(result.current.caixa.data?.naoLidas).toBe(3));
  });

  it('desligada não pergunta; ligada relê a cada 60 s', async () => {
    const m = await carregar();
    const { wrapper } = cliente();
    const leituras = () => pedidos().filter((c) => c.caminho === '/api/caixa-de-entrada').length;
    const { rerender } = renderHook(({ ligada }) => m.useCaixaDeEntrada(ligada), { wrapper, initialProps: { ligada: false } });
    await passar(1_000);
    expect(leituras()).toBe(0);
    rerender({ ligada: true });
    await passar(1_000);
    expect(leituras()).toBe(1);
    await passar(60_000);
    expect(leituras()).toBe(2);
  });
});

describe('arquivos protegidos', () => {
  const CAMINHO = '/api/caixa-de-entrada/anexos/a1/x1';
  let criados: Blob[];
  let liberados: string[];
  // o jsdom não tem createObjectURL/revokeObjectURL: se faltarem, entram vazios só para o spyOn e saem no fim
  const faltavam = { criar: !('createObjectURL' in URL), liberar: !('revokeObjectURL' in URL) };
  beforeEach(() => {
    criados = [];
    liberados = [];
    if (faltavam.criar) URL.createObjectURL = () => '';
    if (faltavam.liberar) URL.revokeObjectURL = () => undefined;
    vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => { criados.push(b as Blob); return `blob:regramais/${criados.length}`; });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((u) => void liberados.push(u));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    const semTipo = URL as unknown as Record<string, unknown>;
    if (faltavam.criar) delete semTipo.createObjectURL;
    if (faltavam.liberar) delete semTipo.revokeObjectURL;
  });

  it('com o endereço assinado, usa ele, sem baixar o arquivo', async () => {
    const m = await carregar();
    responder = () => json({ url: 'https://armazenamento.exemplo/a?t=1' });
    const { result, unmount } = renderHook(() => m.useArquivoProtegido(CAMINHO));
    expect(result.current).toEqual({ falhou: false });
    await waitFor(() => expect(result.current).toEqual({ url: 'https://armazenamento.exemplo/a?t=1', falhou: false }));
    expect(chamadas).toEqual([{ caminho: `${CAMINHO}?endereco=1`, metodo: 'GET', token: 'Bearer t' }]);
    unmount();
    expect(liberados).toEqual([]);
  });

  it('sem endereço assinado: busca com o token, vira blob: e é liberado ao trocar de caminho e ao desmontar', async () => {
    const m = await carregar();
    responder = (c) => (c.caminho.endsWith('?endereco=1') ? json({ url: null }) : new Response('bytes'));
    const { result, rerender, unmount } = renderHook(({ c }: { c?: string }) => m.useArquivoProtegido(c), { initialProps: { c: CAMINHO } });
    await waitFor(() => expect(result.current).toEqual({ url: 'blob:regramais/1', falhou: false }));
    expect(chamadas[1]).toEqual({ caminho: CAMINHO, metodo: 'GET', token: 'Bearer t' });
    rerender({ c: `${CAMINHO}b` });
    expect(result.current).toEqual({ falhou: false });
    expect(liberados).toEqual(['blob:regramais/1']);
    await waitFor(() => expect(result.current.url).toBe('blob:regramais/2'));
    unmount();
    expect(liberados).toEqual(['blob:regramais/1', 'blob:regramais/2']);
  });

  it('montada duas vezes (StrictMode) e desmontada: nenhum blob fica preso', async () => {
    const m = await carregar();
    responder = (c) => (c.caminho.endsWith('?endereco=1') ? json({ url: null }) : new Response('bytes'));
    const { result, unmount } = renderHook(() => m.useArquivoProtegido(CAMINHO), { wrapper: StrictMode });
    await waitFor(() => expect(result.current.url).toBeDefined());
    unmount();
    expect(liberados).toHaveLength(criados.length);
  });

  it('uma tentativa nova pede outro endereço para o mesmo arquivo (o assinado vence); o blob antigo é liberado', async () => {
    const m = await carregar();
    let dados = 0;
    responder = (c) => (c.caminho.endsWith('?endereco=1') ? json({ url: dados++ ? null : 'https://armazenamento.exemplo/a?t=1' }) : new Response('bytes'));
    const { result, rerender, unmount } = renderHook(({ t }: { t?: number }) => m.useArquivoProtegido(CAMINHO, t), { initialProps: {} });
    await waitFor(() => expect(result.current.url).toBe('https://armazenamento.exemplo/a?t=1'));
    rerender({ t: 1 });
    expect(result.current).toEqual({ falhou: false });
    await waitFor(() => expect(result.current.url).toBe('blob:regramais/1'));
    rerender({ t: 2 });
    expect(liberados).toEqual(['blob:regramais/1']);
    await waitFor(() => expect(result.current.url).toBe('blob:regramais/2'));
    unmount();
  });

  it('recusado, apagado ou sem conexão: falhou, sem endereço; sem caminho, nada', async () => {
    const m = await carregar();
    responder = () => json({ erro: 'Arquivo não encontrado' }, 404);
    const a = renderHook(() => m.useArquivoProtegido(CAMINHO));
    await waitFor(() => expect(a.result.current).toEqual({ falhou: true }));
    responder = (c) => (c.caminho.endsWith('?endereco=1') ? json({ url: null }) : json({ erro: 'x' }, 403));
    const b = renderHook(() => m.useArquivoProtegido(CAMINHO));
    await waitFor(() => expect(b.result.current).toEqual({ falhou: true }));
    responder = () => { throw new TypeError('Failed to fetch'); };
    const c = renderHook(() => m.useArquivoProtegido(CAMINHO));
    await waitFor(() => expect(c.result.current).toEqual({ falhou: true }));
    const antes = chamadas.length;
    expect(renderHook(() => m.useArquivoProtegido(undefined)).result.current).toEqual({ falhou: false });
    expect(chamadas).toHaveLength(antes);
    expect(criados).toHaveLength(0);
  });

  it('baixarArquivoProtegido: busca com o token e entrega com o nome', async () => {
    const m = await carregar();
    responder = () => new Response('%PDF');
    const clicados: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { clicados.push(`${this.href}|${this.download}`); });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await m.baixarArquivoProtegido(CAMINHO, 'cardápio.pdf');
    expect(chamadas).toEqual([{ caminho: CAMINHO, metodo: 'GET', token: 'Bearer t' }]);
    expect(clicados).toEqual(['blob:regramais/1|cardápio.pdf']);
    vi.advanceTimersByTime(60_000);
    expect(liberados).toEqual(['blob:regramais/1']);
    expect(document.querySelector('a')).toBeNull();
  });

  it('baixar recusado: o texto do servidor; sem conexão e erro interno, o texto da tela; sem sessão, o da sessão', async () => {
    const m = await carregar();
    responder = () => json({ erro: 'Arquivo não encontrado' }, 404);
    await expect(m.baixarArquivoProtegido(CAMINHO, 'a.pdf')).rejects.toMatchObject({ message: 'Arquivo não encontrado', status: 404 });
    responder = () => json({ erro: 'detalhe interno' }, 500);
    await expect(m.baixarArquivoProtegido(CAMINHO, 'a.pdf')).rejects.toMatchObject({ message: m.MENSAGEM_ARQUIVO_NAO_BAIXOU, status: 500 });
    responder = () => { throw new TypeError('Failed to fetch'); };
    await expect(m.baixarArquivoProtegido(CAMINHO, 'a.pdf')).rejects.toMatchObject({ message: m.MENSAGEM_ARQUIVO_NAO_BAIXOU, status: 0 });
    estado.token = null;
    await expect(m.baixarArquivoProtegido(CAMINHO, 'a.pdf')).rejects.toMatchObject({ message: m.MENSAGEM_SESSAO_TERMINOU, status: 401 });
    expect(criados).toHaveLength(0);
  });
});

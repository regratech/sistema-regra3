// "Modelos festa salva" e a Caixa de entrada no app inteiro: cada rota abre a página de verdade, com o título no
// cabeçalho, e o sino aparece nos dois cabeçalhos (celular e computador), só nas telas das Encomendas. As telas têm os
// testes delas; aqui só a ligação.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { FuncionalidadeKey } from '@/lib/permissoes';

vi.setConfig({ testTimeout: 30_000 });

const estado = vi.hoisted(() => ({ pode: true, semVinculo: false }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'token', user: { id: 'u1' } } } }) } },
  cal: () => ({}),
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', email: 'a@b.com', user_metadata: { nome: 'Fulana' } }, loading: false, signOut: vi.fn() }),
}));
vi.mock('@/hooks/use-abas-do-menu', () => ({ useAbasDoMenu: () => ({ estados: new Map(), carregando: false }), useLigarAba: () => ({ mutate: () => {} }) }));
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: false, loading: false }) }));
vi.mock('@/hooks/use-membership', () => ({ useMembership: () => ({ isMember: false, loading: false }) }));
vi.mock('@/hooks/use-buffet-name', () => ({ useBuffetName: () => null }));
vi.mock('@/hooks/use-meu-perfil', () => ({ useMeuPerfil: () => ({ nome: 'Fulana', avatarUrl: null }) }));
vi.mock('@/hooks/use-acoes-ao-vivo', () => ({ useAcoesAoVivo: () => {} }));
vi.mock('@/hooks/use-acesso', () => ({
  useAcesso: () => ({
    isAdmin: false, loading: false, rotaInicial: '/eventos', semTela: false, expiraEm: null, diasParaVencer: null, grupos: [],
    pode: (k: FuncionalidadeKey) => (k === 'encomendas' ? estado.pode : true),
  }),
  useStatusDaSessao: () => ({ isPending: false, data: undefined }),
  useVigiaDoAcesso: () => {},
}));
vi.mock('@/components/AvisoDeVencimento', () => ({ default: () => null }));
vi.mock('@/pages/EventosPage', () => ({ default: () => <p>tela Calendário</p> }));
vi.mock('@/pages/AdminPage', () => ({ default: () => <p>tela do admin</p> }));
vi.mock('@/pages/encomendas/PedidosPage', () => ({ default: () => <p>tela Pedidos</p> }));
vi.mock('@/pages/encomendas/ComandaPage', () => ({ default: () => <p>tela Comanda</p> }));

const { AppRoutes } = await import('@/App');

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const CAIXA = '/api/caixa-de-entrada';

const fetchFalso = vi.fn(async (url: string) => {
  const caminho = new URL(url).pathname;
  if (caminho === '/api/versao') return json({ versao: 1 });
  if (caminho === '/api/regramais/entrada') {
    if (estado.semVinculo) return json({ erro: 'Sua conta ainda não está ligada a uma loja das Encomendas.', motivo: 'sem-vinculo' }, 404);
    return json({ loja: { id: 'l1', nome: 'Festa Salva', endereco: 'menu.festasalva.com.br/festa-salva' }, papel: 'adm', plataforma: false });
  }
  if (caminho === CAIXA) return json({ festaSalva: [], meuBuffet: [], naoLidas: 2 });
  if (caminho === '/api/nossos-modelos') {
    return json({ regra3: false, produtos: [{ id: 'torta-nova', nome: 'Torta nova', categoria: 'Tortas', natal: false, noBuffet: false }], receitas: [], eventos: [] });
  }
  return json({ erro: 'Não encontrado.' }, 404);
});
const pedidosA = (caminho: string) => fetchFalso.mock.calls.filter(([u]) => new URL(String(u)).pathname === caminho).length;

beforeEach(() => {
  Object.assign(estado, { pode: true, semVinculo: false });
  fetchFalso.mockClear();
  vi.stubGlobal('fetch', fetchFalso);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

let irPara: NavigateFunction;
function Navegador() {
  irPara = useNavigate();
  return null;
}

function abrirApp(caminho: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[caminho]}><Navegador /><AppRoutes /></MemoryRouter>
    </QueryClientProvider>,
  );
}

const NO_PRAZO = { timeout: 15_000 };
const sinos = () => screen.queryAllByRole('link', { name: /^Caixa de entrada/ });
/** O cabeçalho do computador (TopBar) e a barra da marca do celular (dentro do Sidebar). */
const cabecalhos = (container: HTMLElement) =>
  [container.querySelector<HTMLElement>('header')!, container.querySelector<HTMLElement>('div.fixed.inset-x-0.top-0')!];
/** O tempo de um pedaço carregado sob demanda e dos pedidos dele saírem, se fossem sair. */
const esperarUmPouco = () => act(() => new Promise<void>((ok) => { setTimeout(ok, 300); }));

describe('rotas de Modelos festa salva e da Caixa de entrada', () => {
  it('/encomendas/modelos abre a tela de verdade, com o título nos dois cabeçalhos', async () => {
    const { container } = abrirApp('/encomendas/modelos');
    expect(await screen.findByText('Torta nova', {}, NO_PRAZO)).toBeInTheDocument();
    for (const c of cabecalhos(container)) expect(within(c).getByRole('heading', { level: 1 })).toHaveTextContent('Modelos festa salva');
  });

  it('/encomendas/caixa-de-entrada abre a tela de verdade, com o título e o sino aceso nos dois cabeçalhos', async () => {
    const { container } = abrirApp('/encomendas/caixa-de-entrada');
    expect(await screen.findByText('Nenhuma mensagem no momento.', {}, NO_PRAZO)).toBeInTheDocument();
    await waitFor(() => expect(sinos()).toHaveLength(2), NO_PRAZO);
    for (const c of cabecalhos(container)) {
      expect(within(c).getByRole('heading', { level: 1 })).toHaveTextContent('Caixa de entrada');
      expect(within(c).getByRole('link', { name: /^Caixa de entrada/ })).toHaveAttribute('aria-current', 'page');
    }
  });
});

describe('o sino no cabeçalho', () => {
  it('numa tela das Encomendas: nos dois cabeçalhos, com o número, ao lado da Agenda, e um pedido só à caixa', async () => {
    const { container } = abrirApp('/encomendas/pedidos');
    await waitFor(() => expect(screen.queryAllByRole('link', { name: 'Caixa de entrada, 2 não lidas' })).toHaveLength(2), NO_PRAZO);
    for (const c of cabecalhos(container)) {
      const sino = within(c).getByRole('link', { name: 'Caixa de entrada, 2 não lidas' });
      expect(sino).toHaveAttribute('href', '/encomendas/caixa-de-entrada');
      expect(sino.nextElementSibling).toBe(within(c).getByRole('link', { name: 'Ir para a Agenda' }));
    }
    expect(pedidosA(CAIXA)).toBe(1);
    expect(pedidosA('/api/regramais/entrada')).toBe(1);
  });

  it.each([
    ['/eventos', 'tela Calendário'],
    ['/admin/encomendas', 'tela do admin'],
  ])('fora da aba (%s): nem o sino, nem pedido algum ao servidor das Encomendas', async (caminho, tela) => {
    abrirApp(caminho);
    expect(await screen.findByText(tela, {}, NO_PRAZO)).toBeInTheDocument();
    await esperarUmPouco();
    expect(screen.getAllByRole('link', { name: 'Ir para a Agenda' })).toHaveLength(2);
    expect(sinos()).toHaveLength(0);
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it('some ao sair das Encomendas e volta ao entrar de novo', async () => {
    abrirApp('/encomendas/pedidos');
    await waitFor(() => expect(sinos()).toHaveLength(2), NO_PRAZO);
    act(() => irPara('/eventos'));
    expect(await screen.findByText('tela Calendário', {}, NO_PRAZO)).toBeInTheDocument();
    expect(sinos()).toHaveLength(0);
    act(() => irPara('/encomendas/pedidos'));
    await waitFor(() => expect(sinos()).toHaveLength(2), NO_PRAZO);
  });

  it('sem a liberação das Encomendas: nem o sino, nem pedido ao servidor delas', async () => {
    estado.pode = false;
    abrirApp('/encomendas/pedidos');
    expect(await screen.findByText('tela Calendário', {}, NO_PRAZO)).toBeInTheDocument();
    await esperarUmPouco();
    expect(sinos()).toHaveLength(0);
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it('a conta sem loja ligada: a mensagem na tela, sem o sino e sem pedido à caixa', async () => {
    estado.semVinculo = true;
    abrirApp('/encomendas/pedidos');
    expect(await screen.findByText(/ainda não está ligada a uma loja/, {}, NO_PRAZO)).toBeInTheDocument();
    await esperarUmPouco();
    expect(screen.getByText(/ainda não está ligada a uma loja/)).toBeInTheDocument();
    expect(sinos()).toHaveLength(0);
    expect(pedidosA(CAIXA)).toBe(0);
  });

  it('a comanda (folha de impressão, sem o menu) não tem sino', async () => {
    abrirApp('/encomendas/pedidos/abc/comanda');
    expect(await screen.findByText('tela Comanda', {}, NO_PRAZO)).toBeInTheDocument();
    await esperarUmPouco();
    expect(sinos()).toHaveLength(0);
    expect(pedidosA(CAIXA)).toBe(0);
  });
});

it('nenhum link do código das Encomendas abre o endereço antigo dos modelos ou da caixa de entrada', () => {
  const achados: string[] = [];
  const varrer = (pasta: string) => {
    for (const nome of readdirSync(pasta)) {
      const caminho = join(pasta, nome);
      if (statSync(caminho).isDirectory()) varrer(caminho);
      else if (/\.tsx?$/.test(nome) && /menu\.festasalva\.com\.br\/adm\/(nossos-modelos|caixa-de-entrada)/.test(readFileSync(caminho, 'utf8'))) achados.push(caminho);
    }
  };
  varrer(join(process.cwd(), 'src', 'encomendas'));
  expect(achados).toEqual([]);
});

// As rotas dos produtos no app inteiro: /encomendas/produtos/:id abre a página de verdade do produto (sem 404, sem
// redirecionamento), dentro do layout das Encomendas. As telas em si têm os testes delas; aqui só a ligação da rota.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PRODUTOS_DA_PLANILHA } from '@/test/fixtures-encomendas/semente';

vi.setConfig({ testTimeout: 20_000 });

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'token' } } }) } },
  cal: () => ({}),
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', email: 'a@b.com', user_metadata: { nome: 'Fulana' } }, loading: false, signOut: vi.fn() }),
}));
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: false, loading: false }) }));
vi.mock('@/hooks/use-membership', () => ({ useMembership: () => ({ isMember: false, loading: false }) }));
vi.mock('@/hooks/use-buffet-name', () => ({ useBuffetName: () => null }));
vi.mock('@/hooks/use-meu-perfil', () => ({ useMeuPerfil: () => ({ nome: 'Fulana', avatarUrl: null }) }));
vi.mock('@/hooks/use-acoes-ao-vivo', () => ({ useAcoesAoVivo: () => {} }));
vi.mock('@/hooks/use-acesso', () => ({
  useAcesso: () => ({
    isAdmin: false, loading: false, rotaInicial: '/eventos', semTela: false, expiraEm: null, diasParaVencer: null, grupos: [],
    pode: () => true,
  }),
  useStatusDaSessao: () => ({ isPending: false, data: undefined }),
  useVigiaDoAcesso: () => {},
}));
vi.mock('@/components/TopBar', () => ({ default: () => <header data-testid="topbar" /> }));
vi.mock('@/components/AvisoDeVencimento', () => ({ default: () => null }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const { AppRoutes } = await import('@/App');

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const TORTA = PRODUTOS_DA_PLANILHA[0];

const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  const caminho = new URL(url).pathname;
  if (caminho === '/api/versao') return json({ versao: 1 });
  if (caminho === '/api/regramais/entrada') {
    return json({ loja: { id: 'l1', nome: 'Festa Salva', endereco: 'menu.festasalva.com.br/festa-salva' }, papel: 'adm', plataforma: false });
  }
  if (caminho === '/api/repositorio') {
    const { grupo, metodo } = JSON.parse(String(init?.body));
    const quem = `${grupo}.${metodo}`;
    const resultado = quem === 'produtos.listar' ? [TORTA] : quem === 'configuracao.obter' || quem === 'precos.obter' || quem === 'categorias.icones' ? {} : [];
    return json({ resultado, versao: 1 });
  }
  return json({ erro: 'Não encontrado.' }, 404);
});

beforeEach(() => { vi.stubGlobal('fetch', fetchFalso); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function abrirApp(caminho: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[caminho]}><AppRoutes /></MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('rotas dos produtos nas Encomendas', () => {
  it('/encomendas/produtos/<id> abre a página do produto, com a barra do app em volta', async () => {
    abrirApp(`/encomendas/produtos/${TORTA.id}`);
    expect(await screen.findByRole('heading', { level: 2, name: new RegExp(TORTA.nome, 'i') }, { timeout: 8000 })).toBeInTheDocument();
    expect(screen.getByTestId('topbar')).toBeInTheDocument();
    expect(screen.queryByText('Produto não encontrado.')).toBeNull();
  });

  it('/encomendas/embalagens abre a tela das embalagens e /encomendas/produtos a lista', async () => {
    const t = abrirApp('/encomendas/embalagens');
    expect(await screen.findByRole('button', { name: /Cadastrar nova embalagem/ }, { timeout: 8000 })).toBeInTheDocument();
    t.unmount();
    abrirApp('/encomendas/produtos');
    expect(await screen.findByText(TORTA.nome, { exact: false }, { timeout: 8000 })).toBeInTheDocument();
  });
});

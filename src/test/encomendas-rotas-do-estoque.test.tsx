// As rotas de Receitas, Insumos e Preparos prontos no app inteiro: cada uma abre a página de verdade (sem 404,
// sem redirecionamento), dentro do layout das Encomendas. As telas têm os testes delas; aqui só a ligação da rota.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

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

const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  const caminho = new URL(url).pathname;
  if (caminho === '/api/versao') return json({ versao: 1 });
  if (caminho === '/api/regramais/entrada') {
    return json({ loja: { id: 'l1', nome: 'Festa Salva', endereco: 'menu.festasalva.com.br/festa-salva' }, papel: 'adm', plataforma: false });
  }
  if (caminho === '/api/repositorio') {
    const { grupo, metodo } = JSON.parse(String(init?.body));
    const quem = `${grupo}.${metodo}`;
    const resultado = quem === 'configuracao.obter' || quem === 'precos.obter' || quem === 'categorias.icones' ? {} : [];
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

describe('rotas de Receitas, Insumos e Preparos prontos', () => {
  it.each([
    ['/encomendas/receitas', /Nova receita/],
    ['/encomendas/receitas/nova', /Nome/],
    ['/encomendas/insumos', /nsumo/],
    ['/encomendas/preparos', /reparo/],
  ])('%s abre a tela de verdade, com a barra do app em volta', async (caminho, texto) => {
    abrirApp(caminho);
    expect((await screen.findAllByText(texto, {}, { timeout: 8000 })).length).toBeGreaterThan(0);
    expect(screen.getByTestId('topbar')).toBeInTheDocument();
  });

  it('/encomendas/movimentacoes leva para os insumos, como o sistema de sempre', async () => {
    abrirApp('/encomendas/movimentacoes');
    expect((await screen.findAllByText(/nsumo/, {}, { timeout: 8000 })).length).toBeGreaterThan(0);
    expect(screen.getByTestId('topbar')).toBeInTheDocument();
  });

  it('nenhum link do código das Encomendas abre o endereço antigo de receitas, insumos ou preparos', () => {
    const achados: string[] = [];
    const varrer = (pasta: string) => {
      for (const nome of readdirSync(pasta)) {
        const caminho = join(pasta, nome);
        if (statSync(caminho).isDirectory()) varrer(caminho);
        else if (/\.tsx?$/.test(nome) && /menu\.festasalva\.com\.br\/adm\/(receitas|insumos|preparos)/.test(readFileSync(caminho, 'utf8'))) achados.push(caminho);
      }
    };
    varrer(join(process.cwd(), 'src', 'encomendas'));
    expect(achados).toEqual([]);
  });
});

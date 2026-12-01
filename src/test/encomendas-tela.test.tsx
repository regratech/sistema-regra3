// A aba Encomendas do Regra+: a tela de entrada, o item do menu, o título e a
// chamada autenticada ao servidor das Encomendas.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { FuncionalidadeKey } from '@/lib/permissoes';

const estado = vi.hoisted(() => ({ pode: true, token: 'token-da-sessao' as string | null }));
const MENSAGEM_REGRAMAIS_SEM_VINCULO = 'Sua conta ainda não está ligada a uma loja das Encomendas.';

vi.mock('@/hooks/use-abas-do-menu', () => ({ useAbasDoMenu: () => ({ estados: new Map(), carregando: false }), useLigarAba: () => ({ mutate: () => {} }) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: estado.token ? { access_token: estado.token } : null } }) } },
  cal: () => ({}),
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', email: 'a@b.com', user_metadata: { nome: 'Fulana' } }, signOut: vi.fn() }),
}));
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: false, loading: false }) }));
vi.mock('@/hooks/use-membership', () => ({ useMembership: () => ({ isMember: false, loading: false }) }));
vi.mock('@/hooks/use-buffet-name', () => ({ useBuffetName: () => null }));
vi.mock('@/hooks/use-meu-perfil', () => ({ useMeuPerfil: () => ({ nome: 'Fulana', avatarUrl: null }) }));
vi.mock('@/hooks/use-acesso', () => ({
  useAcesso: () => ({
    isAdmin: false, loading: false,
    pode: (k: FuncionalidadeKey) => (k === 'encomendas' ? estado.pode : true),
  }),
}));

const { default: Sidebar } = await import('@/components/Sidebar');
const { default: EncomendasPage } = await import('@/pages/encomendas/EncomendasPage');
const { getPageTitle } = await import('@/lib/page-title');
const { chamarEncomendas, MENSAGEM_PADRAO, MENSAGEM_SESSAO_TERMINOU } = await import('@/encomendas/dados/api');

const resposta = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const fetchFalso = vi.fn();

function telaDaAba() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter><EncomendasPage /></MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('aba Encomendas', () => {
  beforeEach(() => {
    fetchFalso.mockReset(); estado.pode = true; estado.token = 'token-da-sessao';
    vi.stubGlobal('fetch', fetchFalso);
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('com a loja ligada: nome, vitrine, texto da aba e o link para o endereço de sempre', async () => {
    fetchFalso.mockResolvedValue(resposta({
      loja: { id: 'l1', nome: 'Festa Salva', endereco: 'menu.festasalva.com.br/festa-salva' },
      papel: 'adm', plataforma: false,
    }));
    telaDaAba();
    expect(await screen.findByText('Festa Salva')).toBeInTheDocument();
    expect(screen.getByText('Vitrine: menu.festasalva.com.br/festa-salva')).toBeInTheDocument();
    expect(screen.getByText(/As telas das Encomendas vão chegar aqui aos poucos/)).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /Abrir as Encomendas/ });
    expect(link).toHaveAttribute('href', 'https://menu.festasalva.com.br/adm');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(document.querySelector('h1')).toBeNull();
  });

  it('sem vínculo: mostra a mensagem que veio do servidor, sem "Tentar de novo"', async () => {
    fetchFalso.mockResolvedValue(resposta({ erro: MENSAGEM_REGRAMAIS_SEM_VINCULO, motivo: 'sem-vinculo' }, 404));
    telaDaAba();
    expect(await screen.findByText(MENSAGEM_REGRAMAIS_SEM_VINCULO)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull();
  });

  it('outro erro: mostra a mensagem e "Tentar de novo" busca outra vez', async () => {
    fetchFalso.mockImplementation(async () => resposta({ erro: 'Servidor fora do ar' }, 503));
    telaDaAba();
    expect(await screen.findByText('Servidor fora do ar')).toBeInTheDocument();
    expect(fetchFalso).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(fetchFalso).toHaveBeenCalledTimes(2));
  });

  it('menu: o link só aparece com a liberação', () => {
    // o grupo "Encomendas" nasce aberto quando a tela atual é uma das filhas; "Início" é a tela da parte 1
    const { unmount } = render(<MemoryRouter initialEntries={['/encomendas']}><Sidebar /></MemoryRouter>);
    expect(screen.getByTitle('Encomendas')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Início' }).map((a) => a.getAttribute('href'))).toContain('/encomendas');
    unmount();
    estado.pode = false;
    render(<MemoryRouter initialEntries={['/eventos']}><Sidebar /></MemoryRouter>);
    expect(screen.queryByTitle('Encomendas')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Início' })).not.toBeInTheDocument();
  });

  it('título da rota', () => {
    expect(getPageTitle('/encomendas')).toBe('Encomendas');
  });
});

describe('chamarEncomendas', () => {
  it('manda o token da sessão, sem cookies; a resposta de erro vira ErroDasEncomendas', async () => {
    const falso = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ erro: 'Sem loja', motivo: 'sem-vinculo' }), { status: 404 },
    ));
    vi.stubGlobal('fetch', falso);
    try {
      const e = await chamarEncomendas('/api/regramais/entrada').catch((x) => x);
            expect(e).toMatchObject({ message: 'Sem loja', status: 404, motivo: 'sem-vinculo' });
      const [url, init] = falso.mock.calls[0];
      expect(String(url)).toMatch(/\/api\/regramais\/entrada$/);
      expect(init.credentials).toBe('omit');
      expect(init.headers.Authorization).toBe('Bearer token-da-sessao');
    } finally { vi.unstubAllGlobals(); }
  });

  it('sem sessão: rejeita com o aviso e nem chama o servidor', async () => {
    estado.token = null;
    const falso = vi.fn();
    vi.stubGlobal('fetch', falso);
    try {
      await expect(chamarEncomendas('/api/regramais/entrada')).rejects.toMatchObject({
        message: MENSAGEM_SESSAO_TERMINOU, status: 401,
      });
      expect(falso).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); estado.token = 'token-da-sessao'; }
  });

  it('resposta ok sem JSON vira o aviso padrão', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 200 })));
    try {
      await expect(chamarEncomendas('/x')).rejects.toMatchObject({ message: 'Não foi possível carregar as Encomendas.' });
    } finally { vi.unstubAllGlobals(); }
  });

  it('falha de rede (fetch rejeita) vira o aviso padrão com status 0', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    try {
      await expect(chamarEncomendas('/x')).rejects.toMatchObject({ message: MENSAGEM_PADRAO, status: 0 });
    } finally { vi.unstubAllGlobals(); }
  });

  it('204 devolve undefined', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    try {
      await expect(chamarEncomendas('/api/regramais/vinculos/x', { method: 'DELETE' })).resolves.toBeUndefined();
    } finally { vi.unstubAllGlobals(); }
  });
});

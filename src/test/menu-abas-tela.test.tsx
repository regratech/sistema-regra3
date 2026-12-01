// O menu filtrado pelas abas ligadas e a tela /admin/menu (Configurações, Abas do menu).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { FuncionalidadeKey } from '@/lib/permissoes';

vi.setConfig({ testTimeout: 30_000 });

const estado = vi.hoisted(() => ({
  isAdmin: true,
  linhas: [] as { href: string; ligada: boolean; atualizado_em: string }[],
  falhaNaLeitura: false,
  segurarLeitura: null as Promise<void> | null,
  falhaNaGravacao: null as string | null,
  gravacoes: [] as { href: string; ligada: boolean }[],
  segurar: null as Promise<void> | null,
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {},
  cal: () => ({}),
  db: () => ({
    from: () => ({
      select: async () => {
        if (estado.segurarLeitura) await estado.segurarLeitura;
        return estado.falhaNaLeitura
          ? { data: null, error: { message: 'sem rede' } }
          : { data: estado.linhas.map((l) => ({ ...l })), error: null };
      },
      upsert: async (linha: { href: string; ligada: boolean }) => {
        if (estado.segurar) await estado.segurar;
        if (estado.falhaNaGravacao) return Promise.resolve({ error: new Error(estado.falhaNaGravacao) });
        estado.gravacoes.push(linha);
        const i = estado.linhas.findIndex((l) => l.href === linha.href);
        const nova = { ...linha, atualizado_em: '2026-11-20T15:00:00Z' };
        if (i >= 0) estado.linhas[i] = nova; else estado.linhas.push(nova);
        return Promise.resolve({ error: null });
      },
    }),
  }),
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', email: 'a@b.com', user_metadata: { nome: 'Admin' } }, signOut: vi.fn() }),
}));
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: estado.isAdmin, loading: false }) }));
vi.mock('@/hooks/use-membership', () => ({ useMembership: () => ({ isMember: false, loading: false }) }));
vi.mock('@/hooks/use-buffet-name', () => ({ useBuffetName: () => null }));
vi.mock('@/hooks/use-meu-perfil', () => ({ useMeuPerfil: () => ({ nome: 'Admin', avatarUrl: null }) }));
vi.mock('@/hooks/use-acesso', () => ({
  useAcesso: () => ({ isAdmin: estado.isAdmin, loading: false, pode: (_k: FuncionalidadeKey) => true }),
}));
const toastErro = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast: { error: toastErro, success: vi.fn() } }));

const { default: Sidebar } = await import('@/components/Sidebar');
const { default: AbasDoMenu } = await import('@/components/admin/AbasDoMenu');
const { default: AdminPage } = await import('@/pages/AdminPage');
const { getPageTitle } = await import('@/lib/page-title');

const linha = (href: string, ligada: boolean) => ({ href, ligada, atualizado_em: '2026-11-20T15:00:00Z' });
const hrefs = () => screen.queryAllByRole('link').map((a) => a.getAttribute('href'));

function comProvedor(filhos: React.ReactNode, caminho: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[caminho]}>{filhos}</MemoryRouter>
    </QueryClientProvider>,
  );
}

// Os interruptores ficam travados enquanto a leitura não volta.
const esperarCarregar = () => waitFor(() => expect(within(screen.getByTestId('aba-/produtos/lista')).getByRole('switch')).not.toBeDisabled());

beforeEach(() => {
  estado.isAdmin = true; estado.linhas = []; estado.falhaNaLeitura = false;
  estado.falhaNaGravacao = null; estado.gravacoes = []; estado.segurar = null; estado.segurarLeitura = null; toastErro.mockReset();
  try { window.localStorage.clear(); } catch { /* sem armazenamento */ }
});

describe('menu filtrado pelas abas ligadas', () => {
  it('sem linhas: Produtos, Receitas e Precificação aparecem e Cadastro de itens não', async () => {
    comProvedor(<Sidebar />, '/produtos/receitas');
    await waitFor(() => expect(hrefs()).toContain('/produtos/lista'));
    for (const h of ['/produtos/lista', '/produtos/receitas', '/produtos/precificacao']) expect(hrefs()).toContain(h);
    expect(hrefs()).not.toContain('/itens');
  });

  it.each([['admin', true], ['buffet com a funcionalidade produtos', false]])(
    'desligar Produtos tira do menu (%s); a linha ligada de Cadastro de itens põe no menu', async (_n, admin) => {
      estado.isAdmin = admin;
      estado.linhas = [linha('/produtos/lista', false), linha('/itens', true)];
      comProvedor(<Sidebar />, '/produtos/receitas');
      await waitFor(() => expect(hrefs()).toContain('/itens'));
      expect(hrefs()).not.toContain('/produtos/lista');
      expect(hrefs()).toContain('/produtos/receitas');
    });

  it.each(['/itens/acervo', '/itens/fichas/abc', '/itens/biblioteca'])(
    'com a linha /itens ligada, Cadastro de itens aparece acesa em %s', async (rota) => {
      estado.linhas = [linha('/itens', true)];
      comProvedor(<Sidebar />, rota);
      await waitFor(() => expect(hrefs()).toContain('/itens'));
      const acesos = screen.getAllByTitle('Cadastro de itens').filter((a) => a.className.includes('bg-primary/15'));
      expect(acesos.length).toBeGreaterThan(0);
    });

  it('o admin vê Cadastro de itens em "Sem grupo" e não vê mais as 7 abas antigas', async () => {
    comProvedor(<AbasDoMenu />, '/admin/menu');
    await esperarCarregar();
    expect(within(screen.getByTestId('aba-/itens')).getByText('Cadastro de itens')).toBeInTheDocument();
    for (const h of ['/itens/alimentos', '/itens/bebidas', '/itens/suprimentos', '/itens/acervo', '/itens/preparos', '/itens/fichas']) {
      expect(screen.queryByTestId(`aba-${h}`)).toBeNull();
    }
  });

  it('todas as abas de um grupo desligadas: o grupo some', async () => {
    estado.linhas = ['/financeiro/painel', '/financeiro/custos', '/financeiro/faturamento'].map((h) => linha(h, false));
    comProvedor(<Sidebar />, '/eventos');
    await waitFor(() => expect(screen.queryByTitle('Financeiro')).not.toBeInTheDocument());
    expect(screen.getByTitle('Comercial')).toBeInTheDocument();
  });

  it('uma aba avulsa desligada (Soluções Regra 3) some do menu', async () => {
    estado.linhas = [linha('/nossas-solucoes', false)];
    comProvedor(<Sidebar />, '/eventos');
    await waitFor(() => expect(hrefs()).not.toContain('/nossas-solucoes'));
  });

  it('erro na leitura: valem os padrões e nenhuma aba ligada some', async () => {
    estado.falhaNaLeitura = true;
    comProvedor(<Sidebar />, '/produtos/receitas');
    await waitFor(() => expect(hrefs()).toContain('/produtos/lista'));
    expect(hrefs()).toContain('/produtos/precificacao');
    expect(hrefs()).not.toContain('/itens');
    expect(screen.getByTitle('Financeiro')).toBeInTheDocument();
  });

  it('os itens de Configurações do admin nunca somem, nem com linha desligada; Abas do menu está lá', async () => {
    estado.linhas = ['/admin/usuarios', '/admin/menu', '/admin/grupos'].map((h) => linha(h, false));
    comProvedor(<Sidebar />, '/admin/usuarios');
    await screen.findByRole('link', { name: 'Abas do menu' });
    expect(hrefs()).toEqual(expect.arrayContaining(['/admin/usuarios', '/admin/grupos', '/admin/menu']));
  });

  it('o menu do celular usa a mesma lista: a aba desligada não aparece em nenhum dos dois', async () => {
    estado.linhas = [linha('/produtos/lista', false)];
    comProvedor(<Sidebar />, '/produtos/receitas');
    await waitFor(() => expect(hrefs()).not.toContain('/produtos/lista'));
    // abre o menu do celular: continua sem a aba e com as outras
    fireEvent.click(screen.getByRole('button', { name: /menu/i }));
    expect(hrefs()).not.toContain('/produtos/lista');
    expect(hrefs()).toContain('/produtos/receitas');
  });
});

describe('tela Abas do menu', () => {
  it('lista os grupos e as abas, com interruptor nas desligáveis e "sempre ligada" nas de Configurações', async () => {
    estado.linhas = [linha('/produtos/lista', false)];
    comProvedor(<AbasDoMenu />, '/admin/menu');
    await esperarCarregar();
    const produtos = screen.getByTestId('aba-/produtos/lista');
    expect(within(produtos).getByText('/produtos/lista')).toBeInTheDocument();
    expect(within(produtos).getByRole('switch')).not.toBeChecked();
    expect(within(produtos).getByText('desligada desde 20/11/2026')).toBeInTheDocument();

    expect(within(screen.getByTestId('aba-/produtos/receitas')).getByRole('switch')).toBeChecked();
    // padrão desligado e sem linha
    const cadastro = screen.getByTestId('aba-/itens');
    expect(within(cadastro).getByRole('switch')).not.toBeChecked();
    expect(within(cadastro).getByText('desligada (nova)')).toBeInTheDocument();
    // avulsa, em seção própria
    expect(screen.getByText('Sem grupo')).toBeInTheDocument();
    expect(within(screen.getByTestId('aba-/nossas-solucoes')).getByRole('switch')).toBeChecked();
    // Configurações: sem interruptor
    const abas = screen.getByTestId('aba-/admin/menu');
    expect(within(abas).queryByRole('switch')).toBeNull();
    expect(within(abas).getByText('sempre ligada')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(screen.getByRole('button', { name: 'Mais informações' })).toBeInTheDocument();
  });

  it('ligar e desligar grava com useLigarAba e o menu acompanha', async () => {
    comProvedor(<><Sidebar /><AbasDoMenu /></>, '/produtos/receitas');
    await esperarCarregar();
    const linhaProdutos = screen.getByTestId('aba-/produtos/lista');
    await waitFor(() => expect(hrefs()).toContain('/produtos/lista'));
    fireEvent.click(within(linhaProdutos).getByRole('switch'));
    await waitFor(() => expect(estado.gravacoes).toEqual([{ href: '/produtos/lista', ligada: false }]));
    await waitFor(() => expect(hrefs()).not.toContain('/produtos/lista'));
    expect(within(screen.getByTestId('aba-/produtos/lista')).getByText(/desligada desde/)).toBeInTheDocument();

    fireEvent.click(within(screen.getByTestId('aba-/itens')).getByRole('switch'));
    await waitFor(() => expect(hrefs()).toContain('/itens'));
  });

  it('erro ao gravar: aviso com a mensagem e a aba continua como estava', async () => {
    estado.falhaNaGravacao = 'sem permissão';
    comProvedor(<AbasDoMenu />, '/admin/menu');
    await esperarCarregar();
    const l = screen.getByTestId('aba-/produtos/lista');
    fireEvent.click(within(l).getByRole('switch'));
    await waitFor(() => expect(toastErro).toHaveBeenCalledWith('sem permissão'));
    await waitFor(() => expect(within(screen.getByTestId('aba-/produtos/lista')).getByRole('switch')).toBeChecked());
  });

  it('o interruptor fica travado enquanto grava e solta depois', async () => {
    comProvedor(<AbasDoMenu />, '/admin/menu');
    await esperarCarregar();
    let soltar = () => {};
    estado.segurar = new Promise<void>((ok) => { soltar = ok; });
    const sw = within(screen.getByTestId('aba-/produtos/lista')).getByRole('switch');
    fireEvent.click(sw);
    await waitFor(() => expect(sw).toBeDisabled());
    soltar();
    await waitFor(() => expect(within(screen.getByTestId('aba-/produtos/lista')).getByRole('switch')).not.toBeDisabled());
  });

  it('o interruptor tem o grupo no nome (Produtos de Encomendas x Produtos de Itens)', async () => {
    comProvedor(<AbasDoMenu />, '/admin/menu');
    await esperarCarregar();
    expect(screen.getByRole('switch', { name: 'Mostrar Produtos (Encomendas) no menu' })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Mostrar Soluções Regra 3 no menu' })).toBeInTheDocument();
  });

  it('enquanto uma aba grava, todos os interruptores ficam travados', async () => {
    comProvedor(<AbasDoMenu />, '/admin/menu');
    await esperarCarregar();
    let soltar = () => {};
    estado.segurar = new Promise<void>((ok) => { soltar = ok; });
    fireEvent.click(within(screen.getByTestId('aba-/produtos/lista')).getByRole('switch'));
    await waitFor(() => expect(within(screen.getByTestId('aba-/produtos/receitas')).getByRole('switch')).toBeDisabled());
    expect(within(screen.getByTestId('aba-/nossas-solucoes')).getByRole('switch')).toBeDisabled();
    soltar();
    await esperarCarregar();
  });

  it('erro ao ler: uma linha de aviso e todos os interruptores travados', async () => {
    estado.falhaNaLeitura = true;
    comProvedor(<AbasDoMenu />, '/admin/menu');
    expect(await screen.findByText('Não deu para ler as abas agora. Tente de novo em instantes.', {}, { timeout: 10_000 })).toBeInTheDocument();
    for (const s of screen.getAllByRole('switch')) expect(s).toBeDisabled();
  }, 15_000);

  it('o guardado no navegador não destrava a tela: só a leitura de verdade', async () => {
    window.localStorage.setItem('regra3.menu.abas', JSON.stringify([linha('/produtos/lista', false)]));
    let soltar = () => {};
    estado.segurarLeitura = new Promise<void>((ok) => { soltar = ok; });
    estado.linhas = [linha('/produtos/lista', true)];
    comProvedor(<AbasDoMenu />, '/admin/menu');
    const sw = within(screen.getByTestId('aba-/produtos/lista')).getByRole('switch');
    expect(sw).not.toBeChecked(); // o menu já usa o guardado...
    expect(sw).toBeDisabled(); // ...mas o admin só mexe depois da leitura
    soltar();
    await waitFor(() => expect(within(screen.getByTestId('aba-/produtos/lista')).getByRole('switch')).not.toBeDisabled());
    expect(within(screen.getByTestId('aba-/produtos/lista')).getByRole('switch')).toBeChecked();
  });

  it('em /admin/menu o admin vê a tela; não admin cai em /eventos como nas outras telas', async () => {
    const rotas = (
      <Routes>
        <Route path="/admin/:aba" element={<AdminPage />} />
        <Route path="/eventos" element={<p>tela Eventos</p>} />
      </Routes>
    );
    const adm = comProvedor(rotas, '/admin/menu');
    expect(await screen.findByTestId('aba-/produtos/lista')).toBeInTheDocument();
    adm.unmount();
    estado.isAdmin = false;
    comProvedor(rotas, '/admin/menu');
    expect(await screen.findByText('tela Eventos')).toBeInTheDocument();
    expect(screen.queryByTestId('aba-/produtos/lista')).toBeNull();
  });

  it('o título de /admin/menu é Abas do menu', () => {
    expect(getPageTitle('/admin/menu')).toBe('Abas do menu');
  });
});

// Pedidos, Entregas e Avaliações no Regra+: o grupo Encomendas no menu, as rotas
// da aba, o estado sem vínculo em qualquer rota e os títulos.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { FuncionalidadeKey } from '@/lib/permissoes';

vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({ pode: true }));
const MENSAGEM_SEM_VINCULO = 'Sua conta ainda não está ligada a uma loja das Encomendas.';

vi.mock('@/hooks/use-abas-do-menu', () => ({ useAbasDoMenu: () => ({ estados: new Map(), carregando: false }), useLigarAba: () => ({ mutate: () => {} }) }));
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
    isAdmin: false, loading: false, rotaInicial: '/eventos', semTela: false,
    // um acesso perto de vencer: só o aviso de verdade (teste da impressão) usa
    expiraEm: '2026-12-01T02:59:59.000Z', diasParaVencer: 3, grupos: [],
    pode: (k: FuncionalidadeKey) => (k === 'encomendas' ? estado.pode : true),
  }),
  useStatusDaSessao: () => ({ isPending: false, data: undefined }),
  useVigiaDoAcesso: () => {},
}));
// A barra do app e as telas viram marcadores: aqui só importa qual rota abre qual tela.
vi.mock('@/components/TopBar', () => ({ default: () => <header data-testid="topbar" /> }));
vi.mock('@/components/AvisoDeVencimento', () => ({ default: () => null }));
vi.mock('@/pages/encomendas/EncomendasPage', () => ({ default: () => <p>tela Início</p> }));
vi.mock('@/pages/encomendas/PedidosPage', () => ({ default: () => <p>tela Pedidos</p> }));
vi.mock('@/pages/encomendas/PedidoPage', () => ({ default: () => <p>tela Pedido</p> }));
vi.mock('@/pages/encomendas/ComandaPage', () => ({ default: () => <p>tela Comanda</p> }));
vi.mock('@/pages/encomendas/EntregasPage', () => ({ default: () => <p>tela Entregas</p> }));
vi.mock('@/pages/encomendas/AvaliacoesPage', () => ({ default: () => <p>tela Avaliações</p> }));
vi.mock('@/pages/encomendas/ProducaoPage', () => ({ default: () => <p>tela Ordem de produção</p> }));
vi.mock('@/pages/encomendas/ComprasPage', () => ({ default: () => <p>tela Lista de compras</p> }));
vi.mock('@/pages/encomendas/CozinhaPage', () => ({ default: () => <p>tela Cozinha</p> }));
vi.mock('@/pages/encomendas/ProdutosPage', () => ({ default: () => <p>tela Produtos</p> }));
vi.mock('@/pages/encomendas/ProdutoPage', () => ({ default: () => <p>tela Produto</p> }));
vi.mock('@/pages/encomendas/EmbalagensPage', () => ({ default: () => <p>tela Embalagens</p> }));
vi.mock('@/pages/encomendas/ReceitasPage', () => ({ default: () => <p>tela Receitas</p> }));
vi.mock('@/pages/encomendas/ReceitaPage', () => ({ default: () => <p>tela Receita</p> }));
vi.mock('@/pages/encomendas/FormularioDaReceitaPage', () => ({ default: () => <p>tela Formulário da receita</p> }));
vi.mock('@/pages/encomendas/InsumosPage', () => ({ default: () => <p>tela Insumos</p> }));
vi.mock('@/pages/encomendas/PreparosPage', () => ({ default: () => <p>tela Preparos prontos</p> }));

vi.mock('@/pages/encomendas/ModelosPage', () => ({ default: () => <p>tela Modelos</p> }));
vi.mock('@/pages/encomendas/CaixaDeEntradaPage', () => ({ default: () => <p>tela Caixa</p> }));
vi.mock('@/pages/encomendas/RelatorioPage', () => ({ default: () => <p>tela Relatório</p> }));
vi.mock('@/pages/encomendas/ConfiguracoesDaLojaPage', () => ({ default: () => <p>tela Configurações da loja</p> }));
vi.mock('@/pages/encomendas/AcessosDaEquipePage', () => ({ default: () => <p>tela Acessos da equipe</p> }));
// O sino do cabeçalho tem os testes dele (encomendas-rotas-dos-modelos e encomendas-sino-do-cabecalho).
vi.mock('@/encomendas/telas/caixa/sino-da-caixa', () => ({ default: () => null }));

const { default: Sidebar } = await import('@/components/Sidebar');
const { AppRoutes } = await import('@/App');
const { getPageTitle } = await import('@/lib/page-title');

const resposta = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const ENTRADA = { loja: { id: 'l1', nome: 'Festa Salva', endereco: 'menu.festasalva.com.br/festa-salva' }, papel: 'adm', plataforma: false };
const fetchFalso = vi.fn();

function abrirApp(caminho: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[caminho]}><AppRoutes /></MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Encomendas no menu, nas rotas e nos títulos', () => {
  beforeEach(() => {
    estado.pode = true; fetchFalso.mockReset();
    fetchFalso.mockImplementation(async (url: string) =>
      String(url).includes('/api/versao') ? resposta({ versao: 1 }) : resposta(ENTRADA));
    vi.stubGlobal('fetch', fetchFalso);
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('menu: o grupo Encomendas tem Início, Pedidos, Entregas e Avaliações com os endereços certos', () => {
    render(<MemoryRouter initialEntries={['/encomendas/pedidos']}><Sidebar /></MemoryRouter>);
    expect(screen.getByTitle('Encomendas')).toBeInTheDocument();
    const href = (nome: string) => screen.getAllByRole('link', { name: nome }).map((a) => a.getAttribute('href'));
    expect(href('Início')).toContain('/encomendas');
    expect(href('Pedidos')).toContain('/encomendas/pedidos');
    expect(href('Entregas')).toContain('/encomendas/entregas');
    expect(href('Avaliações')).toContain('/encomendas/avaliacoes');
    expect(href('Ordem de produção')).toContain('/encomendas/producao');
    expect(href('Lista de compras')).toContain('/encomendas/compras');
    expect(href('Cozinha')).toContain('/encomendas/cozinha');
    expect(href('Modelos festa salva')).toContain('/encomendas/modelos');
    expect(href('Produtos')).toContain('/encomendas/produtos');
    expect(href('Embalagens')).toContain('/encomendas/embalagens');
    expect(href('Receitas')).toContain('/encomendas/receitas');
    expect(href('Insumos')).toContain('/encomendas/insumos');
    expect(href('Preparos prontos')).toContain('/encomendas/preparos');
    expect(href('Relatório')).toContain('/encomendas/relatorio');
    expect(href('Configurações da loja')).toContain('/encomendas/configuracoes');
  }, 60_000); // várias consultas por papel no menu inteiro: sob carga do npm test passava dos 20 s

  it.each(['/encomendas/producao', '/encomendas/compras', '/encomendas/cozinha', '/encomendas/modelos', '/encomendas/produtos',
  '/encomendas/embalagens', '/encomendas/receitas', '/encomendas/insumos', '/encomendas/preparos', '/encomendas/relatorio', '/encomendas/configuracoes'])(
    'menu: em %s o grupo Encomendas já nasce aberto e só o item da tela fica marcado',
    (caminho) => {
      render(<MemoryRouter initialEntries={[caminho]}><Sidebar /></MemoryRouter>);
      const marcados = screen.getAllByRole('link').filter((a) => a.getAttribute('href') === caminho);
      expect(marcados.length).toBeGreaterThan(0);
      const inicio = screen.getAllByRole('link', { name: 'Início' }).find((a) => a.getAttribute('href') === '/encomendas')!;
      expect(marcados[0].className).not.toBe(inicio.className);
    },
  );

  it.each(['/encomendas/receitas/nova', '/encomendas/receitas/r1', '/encomendas/receitas/r1/editar'])(
    'menu: em %s o grupo nasce aberto e Receitas fica marcada',
    (caminho) => {
      render(<MemoryRouter initialEntries={[caminho]}><Sidebar /></MemoryRouter>);
      const receitas = screen.getAllByRole('link', { name: 'Receitas' }).find((a) => a.getAttribute('href') === '/encomendas/receitas')!;
      const inicio = screen.getAllByRole('link', { name: 'Início' }).find((a) => a.getAttribute('href') === '/encomendas')!;
      expect(receitas.className).not.toBe(inicio.className);
    },
  );

  it('menu: em Acessos da equipe o grupo nasce aberto e Configurações da loja fica marcada', () => {
    render(<MemoryRouter initialEntries={['/encomendas/configuracoes/acessos']}><Sidebar /></MemoryRouter>);
    const inicio = screen.getAllByRole('link', { name: 'Início' }).find((a) => a.getAttribute('href') === '/encomendas')!;
    expect(screen.getAllByRole('link', { name: 'Configurações da loja' })[0].className).not.toBe(inicio.className);
  });

  it('menu: em Pedidos só Pedidos fica marcado, Início não', () => {
    render(<MemoryRouter initialEntries={['/encomendas/pedidos']}><Sidebar /></MemoryRouter>);
    const inicio = screen.getAllByRole('link', { name: 'Início' }).find((a) => a.getAttribute('href') === '/encomendas')!;
    const pedidos = screen.getAllByRole('link', { name: 'Pedidos' }).find((a) => a.getAttribute('href') === '/encomendas/pedidos')!;
    expect(pedidos.className).not.toBe(inicio.className);
  });

  it('menu: sem a liberação nada de Encomendas aparece', () => {
    estado.pode = false;
    render(<MemoryRouter initialEntries={['/eventos']}><Sidebar /></MemoryRouter>);
    expect(screen.queryByTitle('Encomendas')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Entregas' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Avaliações' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ordem de produção' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Lista de compras' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Cozinha' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Modelos festa salva' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Embalagens' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Insumos' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Preparos prontos' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Relatório' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Configurações da loja' })).not.toBeInTheDocument();
    expect(screen.queryAllByRole('link', { name: 'Receitas' }).map((a) => a.getAttribute('href'))).not.toContain('/encomendas/receitas');
    const produtos = screen.queryAllByRole('link', { name: 'Produtos' }).map((a) => a.getAttribute('href'));
    expect(produtos).not.toContain('/encomendas/produtos');
  });

  it('menu: o grupo Encomendas nasce aberto em /encomendas/produtos/:id e fechado em /eventos', () => {
    const aberto = render(<MemoryRouter initialEntries={['/encomendas/produtos/p1']}><Sidebar /></MemoryRouter>);
    expect(aberto.getAllByRole('link').filter((a) => a.getAttribute('href') === '/encomendas/produtos').length).toBeGreaterThan(0);
    aberto.unmount();
    render(<MemoryRouter initialEntries={['/eventos']}><Sidebar /></MemoryRouter>);
    expect(screen.queryAllByRole('link').filter((a) => a.getAttribute('href') === '/encomendas/embalagens')).toHaveLength(0);
  });

  it('impressão: o menu (lateral e do celular) e o topo saem da folha', async () => {
    const { container } = render(<MemoryRouter initialEntries={['/encomendas/producao']}><Sidebar /></MemoryRouter>);
    expect(container.querySelector('aside')!.className).toContain('print:hidden');
    expect(container.querySelector('div.fixed.inset-x-0.top-0')!.className).toContain('print:hidden');
    const { default: TopBarReal } = await vi.importActual<{ default: () => JSX.Element }>('@/components/TopBar');
    const topo = render(<MemoryRouter><TopBarReal /></MemoryRouter>);
    expect(topo.container.querySelector('header')!.className).toContain('print:hidden');
    // o aviso de vencimento do acesso também não vai para a folha
    const { default: AvisoReal } = await vi.importActual<{ default: () => JSX.Element }>('@/components/AvisoDeVencimento');
    const aviso = render(<AvisoReal />);
    expect(aviso.getByRole('status').className).toContain('print:hidden');
  });

  it.each([
    ['/encomendas', 'tela Início'],
    ['/encomendas/pedidos', 'tela Pedidos'],
    ['/encomendas/pedidos/abc', 'tela Pedido'],
    ['/encomendas/entregas', 'tela Entregas'],
    ['/encomendas/avaliacoes', 'tela Avaliações'],
    ['/encomendas/producao', 'tela Ordem de produção'],
    ['/encomendas/compras', 'tela Lista de compras'],
    ['/encomendas/cozinha', 'tela Cozinha'],
    ['/encomendas/modelos', 'tela Modelos'],
    ['/encomendas/caixa-de-entrada', 'tela Caixa'],
    ['/encomendas/produtos', 'tela Produtos'],
    ['/encomendas/produtos/p-123', 'tela Produto'],
    ['/encomendas/embalagens', 'tela Embalagens'],
    ['/encomendas/receitas', 'tela Receitas'],
    ['/encomendas/receitas/nova', 'tela Formulário da receita'],
    ['/encomendas/receitas/r1', 'tela Receita'],
    ['/encomendas/receitas/r1/editar', 'tela Formulário da receita'],
    ['/encomendas/insumos', 'tela Insumos'],
    ['/encomendas/preparos', 'tela Preparos prontos'],
    ['/encomendas/movimentacoes', 'tela Insumos'],
    ['/encomendas/relatorio', 'tela Relatório'],
    ['/encomendas/configuracoes', 'tela Configurações da loja'],
    ['/encomendas/configuracoes/acessos', 'tela Acessos da equipe'],
  ])('rota %s abre %s, com a barra do app em volta', async (caminho, tela) => {
    const { container } = abrirApp(caminho);
    expect(await screen.findByText(tela, {}, { timeout: 8000 })).toBeInTheDocument();
    expect(screen.getByTestId('topbar')).toBeInTheDocument();
    // O espaço que o menu e o topo ocupam na tela não vai para a folha impressa.
    expect(container.querySelector('main')!.className).toMatch(/print:pt-0/);
    expect(container.querySelector('main')!.className).toMatch(/print:pl-0/);
  });

  it('a comanda abre a tela certa e sem o menu e a barra do app', async () => {
    abrirApp('/encomendas/pedidos/abc/comanda');
    expect(await screen.findByText('tela Comanda', {}, { timeout: 8000 })).toBeInTheDocument();
    expect(screen.queryByTestId('topbar')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Encomendas')).not.toBeInTheDocument();
  });

  it('com a entrada já lida, uma releitura que falha não troca a tela pela mensagem de erro', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/encomendas/entregas']}><AppRoutes /></MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByText('tela Entregas', {}, { timeout: 8000 });
    fetchFalso.mockImplementation(async (url: string) =>
      String(url).includes('/api/versao') ? resposta({ versao: 1 }) : resposta({ erro: 'Servidor fora do ar' }, 503));
    await qc.refetchQueries({ queryKey: ['encomendas', 'entrada'] });
    await waitFor(() => expect(qc.getQueryState(['encomendas', 'entrada', 'u1'])?.status).toBe('error'));
    expect(screen.getByText('tela Entregas')).toBeInTheDocument();
    expect(screen.queryByText('Servidor fora do ar')).toBeNull();
  });

  it('o vigia da versão é montado uma vez para a aba inteira', async () => {
    abrirApp('/encomendas/entregas');
    await screen.findByText('tela Entregas', {}, { timeout: 8000 });
    await waitFor(() => expect(fetchFalso.mock.calls.filter(([u]) => String(u).includes('/api/versao'))).toHaveLength(1));
  });

  it.each(['/encomendas', '/encomendas/pedidos', '/encomendas/entregas', '/encomendas/avaliacoes', '/encomendas/pedidos/abc/comanda'])(
    'sem vínculo: %s mostra a mensagem do servidor, sem "Tentar de novo" e sem a tela',
    async (caminho) => {
      fetchFalso.mockImplementation(async () => resposta({ erro: MENSAGEM_SEM_VINCULO, motivo: 'sem-vinculo' }, 404));
      abrirApp(caminho);
      expect(await screen.findByText(MENSAGEM_SEM_VINCULO, {}, { timeout: 8000 })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull();
      expect(screen.queryByText(/^tela /)).toBeNull();
    },
  );

  it('outro erro em qualquer rota: mensagem e "Tentar de novo"; depois de acertar, abre a tela', async () => {
    let falhar = true;
    fetchFalso.mockImplementation(async (url: string) =>
      String(url).includes('/api/versao') ? resposta({ versao: 1 })
        : falhar ? resposta({ erro: 'Servidor fora do ar' }, 503) : resposta(ENTRADA));
    abrirApp('/encomendas/pedidos');
    expect(await screen.findByText('Servidor fora do ar', {}, { timeout: 8000 })).toBeInTheDocument();
    falhar = false;
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('tela Pedidos', {}, { timeout: 8000 })).toBeInTheDocument();
  });

  it('títulos: a rota mais específica vence', () => {
    expect(getPageTitle('/encomendas')).toBe('Encomendas');
    expect(getPageTitle('/encomendas/pedidos')).toBe('Pedidos');
    expect(getPageTitle('/encomendas/pedidos/abc')).toBe('Pedido');
    expect(getPageTitle('/encomendas/pedidos/abc/comanda')).toBe('Comanda');
    expect(getPageTitle('/encomendas/entregas')).toBe('Entregas');
    expect(getPageTitle('/encomendas/avaliacoes')).toBe('Avaliações');
    expect(getPageTitle('/encomendas/producao')).toBe('Ordem de produção');
    expect(getPageTitle('/encomendas/compras')).toBe('Lista de compras');
    expect(getPageTitle('/encomendas/cozinha')).toBe('Cozinha');
    expect(getPageTitle('/encomendas/modelos')).toBe('Modelos festa salva');
    expect(getPageTitle('/encomendas/caixa-de-entrada')).toBe('Caixa de entrada');
    expect(getPageTitle('/encomendas/produtos')).toBe('Produtos');
    expect(getPageTitle('/encomendas/produtos/abc')).toBe('Produtos');
    expect(getPageTitle('/encomendas/embalagens')).toBe('Embalagens');
    expect(getPageTitle('/encomendas/receitas')).toBe('Receitas');
    expect(getPageTitle('/encomendas/receitas/abc')).toBe('Receitas');
    expect(getPageTitle('/encomendas/receitas/nova')).toBe('Nova receita');
    expect(getPageTitle('/encomendas/receitas/abc/editar')).toBe('Editar receita');
    expect(getPageTitle('/encomendas/insumos')).toBe('Insumos');
    expect(getPageTitle('/encomendas/preparos')).toBe('Preparos prontos');
    expect(getPageTitle('/encomendas/relatorio')).toBe('Relatório');
    expect(getPageTitle('/encomendas/configuracoes')).toBe('Configurações da loja');
    expect(getPageTitle('/encomendas/configuracoes/acessos')).toBe('Acessos da equipe');
    // os títulos das outras áreas não mudam
    expect(getPageTitle('/produtos/receitas')).toBe('Receitas');
    expect(getPageTitle('/configuracoes')).toBe('Configurações');
    expect(getPageTitle('/admin/encomendas')).toBe('Encomendas');
  });
});

// Cardápios (parte 2, Task 3): a moldura (abas, seletor do admin, só leitura), os endereços, os títulos e o escopo.
// O servidor do gerador e o Supabase são falsos; o que se confere é a moldura e quantas vezes o app é criado.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { HeaderActionsProvider, useHeaderActions } from '@/contexts/HeaderActionsContext';

vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({
  isAdmin: false,
  empresaId: 'emp1' as string | null,
  podeEditar: true,
  pronto: true,
  crm: { valor: 'meu', ehMeu: true, verTodos: false, empresaAlvo: 'crm-do-admin' as string | null, escopoPronto: true, nomeEscopo: 'Meu buffet' },
  criarApp: [] as unknown[],
  ligados: [] as unknown[],
}));

vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: estado.isAdmin, loading: false }) }));
vi.mock('@/hooks/use-produtos', () => ({
  useProdutosEscopo: () => ({ isAdmin: estado.isAdmin, empresaId: estado.empresaId, podeEditar: estado.podeEditar, pronto: estado.pronto, carregando: !estado.pronto, erro: null }),
}));
vi.mock('@/hooks/use-crm-empresa', () => ({ useCrm: () => ({ empresaId: 'crm-do-admin' }) }));
vi.mock('@/lib/crm-store', () => ({ listarPessoasDoBuffet: async () => [] }));
vi.mock('@/contexts/CrmEscopoContext', () => ({
  MEU: 'meu',
  TODOS: 'todos',
  CrmEscopoProvider: ({ children }: { children: unknown }) => children,
  PonteDoEscopo: ({ children }: { children: unknown }) => children,
  useEscopo: () => ({ ...estado.crm, setValor: () => {}, isAdmin: estado.isAdmin, buffets: [{ empresa_id: 'b1', nome: 'Buffet Um', email: null, avatar_url: null }] }),
}));
vi.mock('@/cardapios/nucleo/validar-catalogo', () => ({ PARTES_DO_CATALOGO: [], validarCatalogo: () => ({}) }));
vi.mock('@/cardapios/servidor/app', () => ({
  criarApp: () => {
    const app = { n: estado.criarApp.length };
    estado.criarApp.push(app);
    return app;
  },
}));
vi.mock('@/cardapios/dados/repositorios-supabase', () => ({ repositoriosNoSupabase: () => ({}), resolverUrlsDasFotos: () => '' }));
vi.mock('@/cardapios/dados/api', () => ({
  ligarServidor: (app: unknown) => estado.ligados.push(app),
  ligarUrls: () => {},
  aguardarPedidos: async () => {},
}));

const { default: LayoutDosCardapios } = await import('@/cardapios/telas/LayoutDosCardapios');
const { caminhos } = await import('@/cardapios/telas/caminhos');
const { getPageTitle } = await import('@/lib/page-title');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { Cabecalho } = await import('@/cardapios/componentes/pagina');
const { MENU, ehGrupo } = await import('@/lib/menu');

const AVISO_SO_LEITURA = 'Seu acesso a Cardápios é só para ver. Peça a quem administra o buffet para liberar a edição.';
const ESPERA = { timeout: 10_000 };

function Cabeca() {
  return <div data-testid="cabecalho">{useHeaderActions()}</div>;
}
function Local() {
  return <p data-testid="local">{useLocation().pathname}</p>;
}

function montar(inicial = '/cardapios', tela: (nome: string) => JSX.Element = (n) => <p>tela {n}</p>) {
  const cliente = new QueryClient();
  // Uma árvore NOVA a cada chamada: o React não re-renderiza um elemento idêntico.
  const arvore = () => (
    <QueryClientProvider client={cliente}>
      <HeaderActionsProvider>
        <MemoryRouter initialEntries={[inicial]}>
          <Cabeca />
          <Local />
          <Routes>
            <Route element={<LayoutDosCardapios />}>
              <Route path="/cardapios" element={tela('Meus cardápios')} />
              <Route path="/cardapios/:id" element={tela('Cardápio')} />
              <Route path="/cardapios/banco-de-itens" element={tela('Banco de itens')} />
              <Route path="/cardapios/meu-buffet" element={tela('Meu buffet')} />
              {/* MUDANÇA NO REGRA+ (parte 3, Task 3): a proposta é a tela de verdade no app; aqui, como as outras, é uma tela de mentira */}
              <Route path="/cardapios/propostas/:id" element={tela('Proposta')} />
            </Route>
          </Routes>
        </MemoryRouter>
      </HeaderActionsProvider>
    </QueryClientProvider>
  );
  return { ...render(arvore()), arvore, cliente };
}

beforeEach(() => {
  estado.isAdmin = false;
  estado.empresaId = 'emp1';
  estado.podeEditar = true;
  estado.pronto = true;
  estado.crm = { valor: 'meu', ehMeu: true, verTodos: false, empresaAlvo: 'crm-do-admin', escopoPronto: true, nomeEscopo: 'Meu buffet' };
  estado.criarApp.length = 0;
  estado.ligados.length = 0;
  document.body.className = '';
});

describe('LayoutDosCardapios', () => {
  it('as abas levam aos três endereços e a tela aberta muda', async () => {
    const usuario = userEvent.setup();
    montar();
    await screen.findByText('tela Meus cardápios', {}, ESPERA);
    const abas = within(screen.getByRole('navigation', { name: 'Cardápios' }));
    expect(abas.getByRole('link', { name: 'Meus cardápios' })).toHaveAttribute('href', '/cardapios');
    expect(abas.getByRole('link', { name: 'Banco de itens' })).toHaveAttribute('href', '/cardapios/banco-de-itens');
    expect(abas.getByRole('link', { name: 'Meu buffet' })).toHaveAttribute('href', '/cardapios/meu-buffet');

    await usuario.click(abas.getByRole('link', { name: 'Banco de itens' }));
    await screen.findByText('tela Banco de itens');
    expect(screen.getByTestId('local')).toHaveTextContent('/cardapios/banco-de-itens');
    await usuario.click(abas.getByRole('link', { name: 'Meu buffet' }));
    await screen.findByText('tela Meu buffet');
    await usuario.click(abas.getByRole('link', { name: 'Meus cardápios' }));
    await screen.findByText('tela Meus cardápios');
  });

  it('a aba Meus cardápios fica ativa também com um cardápio aberto', async () => {
    montar('/cardapios/abc');
    await screen.findByText('tela Cardápio', {}, ESPERA);
    expect(screen.getByRole('link', { name: 'Meus cardápios' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Banco de itens' })).not.toHaveAttribute('aria-current');
  });

  it('existe um único app mesmo navegando entre as abas e com o pronto piscando', async () => {
    const usuario = userEvent.setup();
    const { rerender, arvore } = montar();
    await screen.findByText('tela Meus cardápios', {}, ESPERA);
    expect(estado.criarApp).toHaveLength(1);

    await usuario.click(screen.getByRole('link', { name: 'Banco de itens' }));
    await screen.findByText('tela Banco de itens');
    await usuario.click(screen.getByRole('link', { name: 'Meu buffet' }));
    await screen.findByText('tela Meu buffet');
    expect(estado.criarApp).toHaveLength(1);

    estado.pronto = false;
    rerender(arvore());
    estado.pronto = true;
    rerender(arvore());
    await screen.findByText('tela Meu buffet', {}, ESPERA);
    expect(estado.criarApp).toHaveLength(1);
  });

  it('com um dono novo cria outro app e, com um cardápio aberto, volta para /cardapios', async () => {
    estado.isAdmin = true;
    estado.empresaId = null;
    const { rerender, arvore } = montar('/cardapios/abc');
    await screen.findByText('tela Cardápio', {}, ESPERA);
    expect(estado.criarApp).toHaveLength(1);

    estado.crm = { ...estado.crm, ehMeu: false, empresaAlvo: 'b1', valor: 'b1', nomeEscopo: 'Buffet Um' };
    rerender(arvore());
    await waitFor(() => expect(estado.criarApp).toHaveLength(2), ESPERA);
    await waitFor(() => expect(screen.getByTestId('local')).toHaveTextContent(/^\/cardapios$/), ESPERA);
  });

  it('o membro só de leitura vê o aviso e nenhuma tela', async () => {
    estado.podeEditar = false;
    montar();
    expect(await screen.findByText(AVISO_SO_LEITURA, {}, ESPERA)).toBeInTheDocument();
    expect(screen.queryByText('tela Meus cardápios')).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Cardápios' })).toBeNull();
  });

  it('o admin vê o seletor no cabeçalho com "Regra 3", nunca "Todos os buffets"', async () => {
    const usuario = userEvent.setup();
    estado.isAdmin = true;
    estado.empresaId = null;
    montar();
    await screen.findByText('tela Meus cardápios', {}, ESPERA);
    const seletor = await within(screen.getByTestId('cabecalho')).findByRole('button', { name: /Buffet: Regra 3/ });
    expect(seletor).toHaveTextContent('Regra 3');
    await usuario.click(seletor);
    expect(await screen.findByText('Regra 3', { selector: 'span.flex-1' })).toBeInTheDocument();
    expect(screen.getByText('Buffet Um')).toBeInTheDocument();
    expect(screen.queryByText('Todos os buffets')).toBeNull();
    expect(screen.queryByText('Meu buffet', { selector: 'span.flex-1' })).toBeNull();
  });

  it('o seletor do admin e a ação da tela convivem no cabeçalho', async () => {
    estado.isAdmin = true;
    estado.empresaId = null;
    montar('/cardapios', () => <Cabecalho titulo="Meus cardápios" acao={<button type="button">Novo cardápio</button>} />);
    const cab = screen.getByTestId('cabecalho');
    await within(cab).findByRole('button', { name: 'Novo cardápio' }, ESPERA);
    expect(within(cab).getByRole('button', { name: /Buffet: Regra 3/ })).toBeInTheDocument();
  });

  it('a ação da tela vai para o cabeçalho também para o buffet comum', async () => {
    montar('/cardapios', () => <Cabecalho titulo="Meus cardápios" acao={<button type="button">Novo cardápio</button>} />);
    await within(screen.getByTestId('cabecalho')).findByRole('button', { name: 'Novo cardápio' }, ESPERA);
  });

  // MUDANÇA NO REGRA+ (parte 3, Task 5): o cabeçalho do app só existe de 1024 px para cima; abaixo disso a faixa do alto do conteúdo leva as ações
  it('a faixa do celular leva o seletor do admin, a InfoDica e a ação da tela, e some no desktop (lg:hidden)', async () => {
    estado.isAdmin = true;
    estado.empresaId = null;
    montar('/cardapios', () => <Cabecalho titulo="Meus cardápios" texto="Explicação." acao={<button type="button">Novo cardápio</button>} />);
    const faixa = await screen.findByTestId('acoes-no-celular', {}, ESPERA);
    expect(faixa).toHaveClass('lg:hidden', 'flex-wrap');
    await within(faixa).findByRole('button', { name: 'Novo cardápio' }, ESPERA);
    expect(within(faixa).getByRole('button', { name: /Buffet: Regra 3/ })).toBeInTheDocument();
    expect(within(faixa).getByRole('button', { name: 'Sobre Meus cardápios' })).toBeInTheDocument();
    // A mesma coisa vai ao cabeçalho do app (a InfoDica antes da ação) e não sobra uma linha só para o "i" no corpo
    const cab = screen.getByTestId('cabecalho');
    const botoes = within(cab).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent);
    expect(botoes.indexOf('Sobre Meus cardápios')).toBeLessThan(botoes.indexOf('Novo cardápio'));
  });

  it('sem ação nem seletor a faixa do celular nem existe', async () => {
    montar('/cardapios');
    await screen.findByText('tela Meus cardápios', {}, ESPERA);
    expect(screen.queryByTestId('acoes-no-celular')).toBeNull();
  });

  it('/cardapios/propostas/x abre dentro da moldura', async () => {
    montar('/cardapios/propostas/x');
    expect(await screen.findByText('tela Proposta', {}, ESPERA)).toBeInTheDocument();
  });

  it('põe body.em-cardapios e o .tema-cardapios enquanto aberto e tira ao sair', async () => {
    const { container, unmount } = montar();
    await screen.findByText('tela Meus cardápios', {}, ESPERA);
    expect(document.body).toHaveClass('em-cardapios');
    expect(container.querySelector('.tema-cardapios')).not.toBeNull();
    unmount();
    expect(document.body).not.toHaveClass('em-cardapios');
  });
});

describe('caminhos', () => {
  it('são os endereços dos Cardápios no Regra+', () => {
    expect(caminhos.inicio).toBe('/cardapios');
    expect(caminhos.cardapio('a1')).toBe('/cardapios/a1');
    expect(caminhos.bancoDeItens).toBe('/cardapios/banco-de-itens');
    expect(caminhos.meuBuffet).toBe('/cardapios/meu-buffet');
    expect(caminhos.proposta('p1')).toBe('/cardapios/propostas/p1');
    expect(caminhos.impressao('a1')).toBe('/cardapios/a1/imprimir');
    expect(caminhos.resumo('p1')).toBe('/cardapios/propostas/p1/resumo');
  });
});

describe('títulos e menu', () => {
  it('as telas dos Cardápios têm título no cabeçalho', () => {
    expect(getPageTitle('/cardapios')).toBe('Cardápios');
    expect(getPageTitle('/cardapios/banco-de-itens')).toBe('Banco de itens');
    expect(getPageTitle('/cardapios/meu-buffet')).toBe('Meu buffet');
    expect(getPageTitle('/cardapios/abc')).toBe('Cardápio');
    expect(getPageTitle('/cardapios/abc', 'Casamento Ana')).toBe('Casamento Ana');
    expect(getPageTitle('/cardapios/abc/imprimir')).toBe('Cardápio');
    expect(getPageTitle('/cardapios/propostas/x')).toBe('Proposta');
    expect(getPageTitle('/cardapios/propostas/x', 'Festa da Ana')).toBe('Festa da Ana'); // TEXTO NOVO
    expect(getPageTitle('/cardapios/propostas/x/resumo', 'Festa da Ana')).toBe('Proposta'); // TEXTO NOVO
    expect(getPageTitle('/cardapios/banco-de-itens', 'Casamento Ana')).toBe('Banco de itens');
  });

  it('o menu tem Cardápios (desligado de padrão) e as rotas estão atrás de produtos', () => {
    const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8');
    // MUDANÇA (parte 3, Task 4): o Sair da conta importa a guarda de saída; fora essa linha, nada de Cardápios no menu
    const comCardapios = ler('src/components/Sidebar.tsx').split('\n').map((linha) => linha.trim()).filter((linha) => linha.includes('/cardapios'));
    expect(comCardapios).toEqual(["import { pedirParaSair } from '@/cardapios/lib/guarda-de-saida';"]);
    // MUDANÇA (aprovada em 02/12): o item entra no grupo 'Produtos e preços', desligado de padrão (o admin liga em /admin/menu)
    const grupo = MENU.find((entrada) => ehGrupo(entrada) && entrada.label === 'Produtos e preços');
    const item = grupo && ehGrupo(grupo) ? grupo.filhos.find((filho) => filho.href === '/cardapios') : undefined;
    expect(item).toMatchObject({ label: 'Cardápios', feature: 'produtos', ligadaDePadrao: false });
    const app = ler('src/App.tsx');
    expect(app).toContain('<ProtectedRoute feature="produtos"><LayoutDosCardapios /></ProtectedRoute>');
    for (const rota of ['/cardapios"', '/cardapios/:id"', '/cardapios/banco-de-itens"', '/cardapios/meu-buffet"', '/cardapios/propostas/:id"']) {
      expect(app).toContain(`path="${rota}`);
    }
  });
});

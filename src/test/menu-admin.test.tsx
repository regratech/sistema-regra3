// O menu do admin sem a aba Plataformas (decisão do dono de 16/09/2026: "toda a
// aba de Plataformas será retirada do sistema, apenas vai ficar o que está em
// Configurações").
//
// Prova duas coisas que um refactor poderia desfazer calado: o grupo
// Plataformas (e qualquer link para /admin/guru) não volta ao menu, e
// Configurações continua com as quatro telas do admin. O título do endereço
// antigo também não pode mais dizer "Plataformas".
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { FuncionalidadeKey } from '@/lib/permissoes';

const estado = vi.hoisted(() => ({ isAdmin: true, semFuncionalidade: [] as string[] }));

vi.mock('@/hooks/use-abas-do-menu', () => ({ useAbasDoMenu: () => ({ estados: new Map(), carregando: false }), useLigarAba: () => ({ mutate: () => {} }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({}) }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', email: 'admin@regra3.com.br', user_metadata: { nome: 'Admin Regra 3' } },
    signOut: vi.fn(),
  }),
}));
vi.mock('@/hooks/use-is-admin', () => ({
  useIsAdmin: () => ({ isAdmin: estado.isAdmin, loading: false }),
}));
vi.mock('@/hooks/use-membership', () => ({ useMembership: () => ({ isMember: false, loading: false }) }));
vi.mock('@/hooks/use-buffet-name', () => ({ useBuffetName: () => null }));
// O nome e a foto do menu vêm do perfil desde 29/09/2026 (o teste do nome está
// em cadastro-sync-telas.test.tsx); aqui só importa o que o menu oferece.
vi.mock('@/hooks/use-meu-perfil', () => ({ useMeuPerfil: () => ({ nome: 'Admin Regra 3', avatarUrl: null }) }));
vi.mock('@/hooks/use-acesso', () => ({
  // O admin enxerga tudo; o dono comum deste teste também, para o menu dele
  // mostrar o máximo possível e mesmo assim não ter Plataformas.
  useAcesso: () => ({
    isAdmin: estado.isAdmin, loading: false,
    pode: (k: FuncionalidadeKey) => !estado.semFuncionalidade.includes(k),
  }),
}));

const { default: Sidebar } = await import('@/components/Sidebar');
const { getPageTitle } = await import('@/lib/page-title');

function abrirEm(caminho: string) {
  return render(
    <MemoryRouter initialEntries={[caminho]}>
      <Sidebar />
    </MemoryRouter>,
  );
}

const linksParaGuru = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('a')).filter((a) => (a.getAttribute('href') ?? '').startsWith('/admin/guru'));

describe('menu do admin sem Plataformas', { timeout: 20_000 }, () => {
  beforeEach(() => { estado.isAdmin = true; estado.semFuncionalidade = []; });

  it('admin em Configurações: vê Usuários, Grupos de acesso, Clientes, E-mails e Encomendas, e não vê Plataformas', () => {
    const { container } = abrirEm('/admin/usuarios');

    // Configurações nasce aberto porque a tela atual é filha dele.
    expect(screen.getByTitle('Configurações')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Usuários' })).toHaveAttribute('href', '/admin/usuarios');
    expect(screen.getByRole('link', { name: 'Grupos de acesso' })).toHaveAttribute('href', '/admin/grupos');
    expect(screen.getByRole('link', { name: 'Clientes' })).toHaveAttribute('href', '/admin/clientes');
    expect(screen.getByRole('link', { name: 'E-mails' })).toHaveAttribute('href', '/admin/emails');
    expect(screen.getAllByRole('link', { name: 'Encomendas' }).map((a) => a.getAttribute('href'))).toContain('/admin/encomendas');

    expect(screen.queryByTitle('Plataformas')).not.toBeInTheDocument();
    expect(screen.queryByText('Plataformas')).not.toBeInTheDocument();
    expect(linksParaGuru(container)).toHaveLength(0);
  });

  it('admin abrindo cada grupo do menu: nenhum leva para /admin/guru', () => {
    const { container } = abrirEm('/eventos');
    const grupos = Array.from(container.querySelectorAll('aside button[title]'))
      .filter((b) => b.getAttribute('title') !== 'Sair');
    expect(grupos.map((b) => b.getAttribute('title'))).not.toContain('Plataformas');
    grupos.forEach((b) => fireEvent.click(b));

    expect(screen.getByRole('link', { name: 'Grupos de acesso' })).toBeInTheDocument();
    // "Produtos" voltou ao menu em 13/10/2026, mas é outra tela: as mercadorias
    // do grupo Produtos e preços, e não os produtos das plataformas de venda.
    // o grupo Encomendas também tem um "Produtos" (/encomendas/produtos): aqui conta o do grupo Produtos e preços
    expect(screen.getAllByRole('link', { name: 'Produtos' }).map((l) => l.getAttribute('href'))).toContain('/produtos/lista');
    expect(screen.queryByRole('link', { name: 'Vendas' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Pendências' })).not.toBeInTheDocument();
    expect(linksParaGuru(container)).toHaveLength(0);
  });

  it('dono comum: Configurações é a própria equipe, sem Plataformas', () => {
    estado.isAdmin = false;
    const { container } = abrirEm('/configuracoes');
    expect(screen.getByRole('link', { name: 'Configurações' })).toHaveAttribute('href', '/configuracoes');
    expect(screen.queryByText('Plataformas')).not.toBeInTheDocument();
    expect(linksParaGuru(container)).toHaveLength(0);
  });

  it('título do endereço antigo /admin/guru não cita mais Plataformas', () => {
    expect(getPageTitle('/admin/guru')).toBe('Configurações');
    expect(getPageTitle('/admin/guru/produtos')).toBe('Configurações');
    expect(getPageTitle('/admin/guru/pendencias')).toBe('Configurações');
    expect(getPageTitle('/admin/clientes')).toBe('Clientes');
    expect(getPageTitle('/admin/grupos')).toBe('Grupos de acesso');
    expect(getPageTitle('/admin/encomendas')).toBe('Encomendas');
  });

  // Conversas (30/09/2026) tem funcionalidade própria: o buffet com o funil e
  // sem as conversas não vê o item.
  it('dono comum: Conversas fica no Comercial só com a funcionalidade conversas', () => {
    estado.isAdmin = false;
    const { unmount } = abrirEm('/comercial/conversas');
    expect(screen.getByRole('link', { name: 'Conversas' })).toHaveAttribute('href', '/comercial/conversas');
    unmount();

    estado.semFuncionalidade = ['conversas'];
    abrirEm('/comercial/funil');
    expect(screen.getByRole('link', { name: 'Funil' })).toHaveAttribute('href', '/comercial/funil');
    expect(screen.queryByRole('link', { name: 'Conversas' })).not.toBeInTheDocument();
  });
});

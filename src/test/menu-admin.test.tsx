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

const estado = vi.hoisted(() => ({ isAdmin: true }));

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
vi.mock('@/hooks/use-acesso', () => ({
  // O admin enxerga tudo; o dono comum deste teste também, para o menu dele
  // mostrar o máximo possível e mesmo assim não ter Plataformas.
  useAcesso: () => ({ isAdmin: estado.isAdmin, loading: false, pode: (_k: FuncionalidadeKey) => true }),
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
  beforeEach(() => { estado.isAdmin = true; });

  it('admin em Configurações: vê Usuários, Grupos de acesso, Clientes e E-mails, e não vê Plataformas', () => {
    const { container } = abrirEm('/admin/usuarios');

    // Configurações nasce aberto porque a tela atual é filha dele.
    expect(screen.getByTitle('Configurações')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Usuários' })).toHaveAttribute('href', '/admin/usuarios');
    expect(screen.getByRole('link', { name: 'Grupos de acesso' })).toHaveAttribute('href', '/admin/grupos');
    expect(screen.getByRole('link', { name: 'Clientes' })).toHaveAttribute('href', '/admin/clientes');
    expect(screen.getByRole('link', { name: 'E-mails' })).toHaveAttribute('href', '/admin/emails');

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
    expect(screen.queryByRole('link', { name: 'Produtos' })).not.toBeInTheDocument();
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
  });
});

// Minha equipe: a tabela com o principal de cada membro (pedido do dono,
// 28/09/2026) e o e-mail obrigatório para adicionar.
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const loja = vi.hoisted(() => ({
  addMember: vi.fn(async () => ({})),
  createMemberLogin: vi.fn(async () => undefined),
  setMemberRole: vi.fn(async () => undefined),
}));

vi.mock('@/lib/supabase-store', () => ({
  getMyMembers: vi.fn(async () => []),
  getCargos: vi.fn(async () => []),
  addMember: loja.addMember,
  deleteMember: vi.fn(), deleteMemberWithLogin: vi.fn(),
  createMemberLogin: loja.createMemberLogin,
  resetMemberPassword: vi.fn(), revokeMemberAccess: vi.fn(),
  editMember: vi.fn(), sendRecoveryEmail: vi.fn(),
  setMemberRole: loja.setMemberRole,
  setMemberCargo: vi.fn(), criarCargo: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

const { default: TeamManager } = await import('@/components/TeamManager');
const { toast } = await import('sonner');

const DONO = 'dono-1';
const membro = (id: string, name: string, email: string | null, role: string | null, login: boolean, cargo: string | null) => ({
  id, owner_id: DONO, member_user_id: login ? `u-${id}` : null, name, email,
  permissions: role ? { role } : {}, cargo_id: cargo,
  created_at: `2026-09-28T17:4${id.slice(-1)}:00Z`, updated_at: '2026-09-28T17:43:46Z',
});

function montar() {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  qc.setQueryData(['members', DONO], [
    membro('m1', 'Patrícia Nogueira', 'patricia.nogueira@demo.regra3.com.br', 'editor', true, 'c1'),
    membro('m2', 'Rafael Drummond', 'rafael.drummond@demo.regra3.com.br', 'admin_equipe', false, null),
    membro('m3', 'Elias Campolina', null, 'editor', false, null),
  ]);
  qc.setQueryData(['cargos', DONO], [{ id: 'c1', owner_id: DONO, nome: 'Vendedora', ordem: 1 }]);
  return render(<QueryClientProvider client={qc}><TeamManager ownerId={DONO} /></QueryClientProvider>);
}

const linhaDe = (nome: string) => screen.getAllByText(nome)[0].closest('tr') as HTMLElement;

beforeEach(() => vi.clearAllMocks());

describe('Minha equipe: a tabela', () => {
  it('mostra e-mail, cargo, papel e acesso de cada um, com as colunas ordenáveis', () => {
    montar();
    for (const coluna of ['Nome', 'E-mail', 'Cargo', 'Papel', 'Acesso']) {
      expect(screen.getByRole('button', { name: new RegExp(`^${coluna}`) })).toBeInTheDocument();
    }
    const patricia = within(linhaDe('Patrícia Nogueira'));
    expect(patricia.getAllByText('patricia.nogueira@demo.regra3.com.br').length).toBeGreaterThan(0);
    expect(patricia.getByText('Vendedora')).toBeInTheDocument();
    expect(patricia.getByText('Editor')).toBeInTheDocument();
    expect(patricia.getAllByText('Com acesso').length).toBeGreaterThan(0);

    const rafael = within(linhaDe('Rafael Drummond'));
    expect(rafael.getByText('Sem cargo')).toBeInTheDocument();
    // Sem acesso o papel ainda não vale, e o título diz por quê.
    expect(rafael.getByText('Admin da equipe')).toHaveAttribute('title', 'O papel passa a valer quando o membro tiver acesso');
    expect(rafael.getAllByText('Sem acesso').length).toBeGreaterThan(0);
    // O primeiro teste do arquivo monta tudo do zero: com a bateria inteira
    // rodando junto, passava dos 5 segundos de folga.
  }, 15000);

  it('quem está sem e-mail aparece com "Falta o e-mail", que abre a ficha', () => {
    montar();
    const elias = within(linhaDe('Elias Campolina'));
    fireEvent.click(elias.getAllByRole('button', { name: 'Falta o e-mail' })[0]);
    expect(screen.getByText('Editar membro')).toBeInTheDocument();
  });

  it('ordenar por acesso põe quem tem acesso primeiro', () => {
    montar();
    fireEvent.click(screen.getByRole('button', { name: /^Acesso/ }));
    const nomes = screen.getAllByRole('row').slice(1).map((r) => r.querySelector('td span')?.textContent);
    expect(nomes[0]).toBe('Patrícia Nogueira');
  });
});

describe('Minha equipe: criar o acesso', () => {
  it('não rebaixa a editor quem já é admin da equipe', async () => {
    montar();
    const rafael = within(linhaDe('Rafael Drummond'));
    fireEvent.click(rafael.getByRole('button', { name: 'Sem acesso: clique para criar o acesso' }));
    const senha = document.querySelector('input[type="password"]') as HTMLInputElement;
    fireEvent.change(senha, { target: { value: 'senha-forte-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar acesso' }));
    await waitFor(() => expect(loja.createMemberLogin).toHaveBeenCalledWith('m2', 'senha-forte-1'));
    expect(loja.setMemberRole).not.toHaveBeenCalled();
  });
});

describe('Minha equipe: adicionar', () => {
  it('sem e-mail o botão fica desligado e nada é gravado', () => {
    montar();
    fireEvent.change(screen.getByPlaceholderText('Nome do membro'), { target: { value: 'Joana' } });
    const adicionar = screen.getByRole('button', { name: /Adicionar/ });
    expect(adicionar).toBeDisabled();
    expect(adicionar).toHaveAttribute('title', 'Informe o nome e o e-mail do membro');
    expect(loja.addMember).not.toHaveBeenCalled();
  });

  it('e-mail repetido na equipe não passa', async () => {
    montar();
    fireEvent.change(screen.getByPlaceholderText('Nome do membro'), { target: { value: 'Joana' } });
    fireEvent.change(screen.getByPlaceholderText('email@exemplo.com'), { target: { value: 'Rafael.Drummond@demo.regra3.com.br' } });
    fireEvent.click(screen.getByRole('button', { name: /Adicionar/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Rafael Drummond já está na equipe com esse e-mail'));
    expect(loja.addMember).not.toHaveBeenCalled();
  });

  it('com nome e e-mail válidos grava o e-mail limpo', async () => {
    montar();
    fireEvent.change(screen.getByPlaceholderText('Nome do membro'), { target: { value: ' Joana ' } });
    fireEvent.change(screen.getByPlaceholderText('email@exemplo.com'), { target: { value: ' Joana@Buffet.com.BR ' } });
    fireEvent.click(screen.getByRole('button', { name: /Adicionar/ }));
    await waitFor(() => expect(loja.addMember).toHaveBeenCalledWith({ owner_id: DONO, name: 'Joana', email: 'joana@buffet.com.br' }));
  });
});

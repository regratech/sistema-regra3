// Minha equipe: a tabela com o principal de cada membro (pedido do dono,
// 28/09/2026) e o e-mail obrigatório para adicionar.
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const loja = vi.hoisted(() => ({
  addMember: vi.fn(async () => ({})),
  convidarMembro: vi.fn(async () => ({ ok: true, member_user_id: 'u-m2', papel: 'admin_equipe', convite: 'enviado' })),
  setMemberRole: vi.fn(async () => undefined),
}));

vi.mock('@/lib/supabase-store', () => ({
  getMyMembers: vi.fn(async () => []),
  getCargos: vi.fn(async () => []),
  addMember: loja.addMember,
  deleteMember: vi.fn(), deleteMemberWithLogin: vi.fn(),
  convidarMembro: loja.convidarMembro,
  bloquearMembro: vi.fn(), liberarMembro: vi.fn(),
  editMember: vi.fn(), sendRecoveryEmail: vi.fn(),
  setMemberRole: loja.setMemberRole,
  setMemberCargo: vi.fn(), criarCargo: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

// A ordem guardada da tabela (calendario.ordem_tabelas): as linhas que o RLS
// devolveria (a minha e o padrão do admin) e as duas RPCs de gravação.
const banco = vi.hoisted(() => ({
  linhas: [] as Array<{ tabela: string; user_id: string | null; coluna: string; asc: boolean }>,
  rpc: vi.fn(async (_nome: string, _args: unknown) => ({ data: null, error: null as unknown })),
  admin: false,
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {},
  cal: () => ({
    rpc: (nome: string, args: unknown) => banco.rpc(nome, args),
    from: () => ({
      select: () => ({
        eq: async (_coluna: string, tabela: string) => ({
          data: banco.linhas.filter((l) => l.tabela === tabela), error: null,
        }),
      }),
    }),
  }),
}));
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: banco.admin, loading: false }) }));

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
const nomesNaOrdem = () => screen.getAllByRole('row').slice(1).map((r) => r.querySelector('td span')?.textContent);

beforeEach(() => {
  vi.clearAllMocks();
  banco.linhas = [];
  banco.admin = false;
  banco.rpc.mockResolvedValue({ data: null, error: null });
});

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

  it('ordenar por acesso põe quem tem acesso primeiro', async () => {
    montar();
    fireEvent.click(screen.getByRole('button', { name: /^Acesso/ }));
    await waitFor(() => expect(nomesNaOrdem()[0]).toBe('Patrícia Nogueira'));
  });
});

// Pedido do dono (06/10/2026): a ordem fica guardada. O admin escolhe a de
// todas as equipes; o dono que clica fica com a dele até voltar à padrão.
describe('Minha equipe: a ordem guardada ("equipe.membros")', () => {
  it('sem nada guardado: os mais recentes primeiro, como sempre foi', async () => {
    montar();
    await waitFor(() => expect(nomesNaOrdem()).toEqual(['Elias Campolina', 'Rafael Drummond', 'Patrícia Nogueira']));
    expect(screen.queryByRole('button', { name: 'Voltar à ordem padrão' })).toBeNull();
  });

  it('o padrão do admin vale para o dono que não mexeu', async () => {
    banco.linhas = [{ tabela: 'equipe.membros', user_id: null, coluna: 'name', asc: true }];
    montar();
    await waitFor(() => expect(nomesNaOrdem()).toEqual(['Elias Campolina', 'Patrícia Nogueira', 'Rafael Drummond']));
    expect(screen.queryByRole('button', { name: 'Voltar à ordem padrão' })).toBeNull();
  });

  it('a escolha do dono vence o padrão do admin', async () => {
    banco.linhas = [
      { tabela: 'equipe.membros', user_id: null, coluna: 'name', asc: true },
      { tabela: 'equipe.membros', user_id: 'dono-1', coluna: 'name', asc: false },
    ];
    montar();
    await waitFor(() => expect(nomesNaOrdem()).toEqual(['Rafael Drummond', 'Patrícia Nogueira', 'Elias Campolina']));
    expect(screen.getByRole('button', { name: 'Voltar à ordem padrão' })).toBeInTheDocument();
  });

  it('o dono clica: grava a dele (não o padrão) e aparece o voltar, que apaga a dele', async () => {
    banco.linhas = [{ tabela: 'equipe.membros', user_id: null, coluna: 'name', asc: true }];
    montar();
    await waitFor(() => expect(nomesNaOrdem()[0]).toBe('Elias Campolina'));

    fireEvent.click(screen.getByRole('button', { name: /^Cargo/ }));
    expect(banco.rpc).toHaveBeenCalledWith('salvar_ordem_tabela', {
      _tabela: 'equipe.membros', _coluna: 'cargo', _asc: true, _padrao: false,
    });
    // Só a Patrícia tem cargo; sem cargo vai para o fim.
    await waitFor(() => expect(nomesNaOrdem()[0]).toBe('Patrícia Nogueira'));

    fireEvent.click(await screen.findByRole('button', { name: 'Voltar à ordem padrão' }));
    expect(banco.rpc).toHaveBeenLastCalledWith('limpar_ordem_tabela', { _tabela: 'equipe.membros' });
    await waitFor(() => expect(nomesNaOrdem()).toEqual(['Elias Campolina', 'Patrícia Nogueira', 'Rafael Drummond']));
    expect(screen.queryByRole('button', { name: 'Voltar à ordem padrão' })).toBeNull();
  });

  it('o admin clica: grava o padrão de todas as equipes e não ganha botão de voltar', async () => {
    banco.admin = true;
    montar();
    fireEvent.click(screen.getByRole('button', { name: /^Nome/ }));
    expect(banco.rpc).toHaveBeenCalledWith('salvar_ordem_tabela', {
      _tabela: 'equipe.membros', _coluna: 'name', _asc: true, _padrao: true,
    });
    await waitFor(() => expect(nomesNaOrdem()[0]).toBe('Elias Campolina'));
    expect(nomesNaOrdem()[1]).toBe('Patrícia Nogueira');
    expect(screen.queryByRole('button', { name: 'Voltar à ordem padrão' })).toBeNull();
  });

  it('coluna guardada que a tabela não tem é ignorada: vale o próximo nível, o padrão do admin', async () => {
    // O padrão (nome, crescente) é outro que a ordem do sistema: a conferência
    // só passa depois de a ordem guardada chegar e a escolha inválida ser pulada.
    banco.linhas = [
      { tabela: 'equipe.membros', user_id: 'dono-1', coluna: 'buffet', asc: true },
      { tabela: 'equipe.membros', user_id: null, coluna: 'name', asc: true },
    ];
    montar();
    await waitFor(() => expect(nomesNaOrdem()).toEqual(['Elias Campolina', 'Patrícia Nogueira', 'Rafael Drummond']));
  });

  it('o menu "Ordenar" traz a data de cadastro, que não tem coluna, e grava como o cabeçalho', async () => {
    banco.linhas = [{ tabela: 'equipe.membros', user_id: null, coluna: 'name', asc: true }];
    montar();
    await waitFor(() => expect(nomesNaOrdem()[0]).toBe('Elias Campolina'));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Ordenar' }), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitem', { name: /Data de cadastro/ }));
    expect(banco.rpc).toHaveBeenCalledWith('salvar_ordem_tabela', {
      _tabela: 'equipe.membros', _coluna: 'created_at', _asc: true, _padrao: false,
    });
    await waitFor(() => expect(nomesNaOrdem()).toEqual(['Patrícia Nogueira', 'Rafael Drummond', 'Elias Campolina']));
  });
});

// Dar acesso é mandar um convite por e-mail (pedido do dono, 07/10/2026):
// ninguém digita senha para outra pessoa e o papel inicial é do servidor.
describe('Minha equipe: dar o acesso', { timeout: 20_000 }, () => {
  it("Enviar convite chama convidarMembro('m2') e não chama setMemberRole", async () => {
    montar();
    const rafael = within(linhaDe('Rafael Drummond'));
    fireEvent.click(rafael.getByRole('button', { name: 'Enviar convite' }));
    expect(await screen.findByText('Enviar convite?')).toBeInTheDocument();
    // Nenhum campo de senha em lugar nenhum.
    expect(document.querySelector('input[type="password"]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar convite' }));
    await waitFor(() => expect(loja.convidarMembro).toHaveBeenCalledWith('m2'));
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

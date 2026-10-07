// A ordem das tabelas de Configurações (usuários, grupos e clientes).
//
// Pedido do dono (06/10/2026): "colocar filtro de ordenação em todas as
// tabelas... o que o adm faz serve para todos, mas só muda se o usuário ainda
// não mexeu no dele". Estas três telas são só do admin: o clique dele grava o
// PADRÃO da tabela (calendario.ordem_tabelas com user_id nulo), a ordem
// guardada vale ao abrir a tela de novo, e não existe "a minha" para apagar
// (por isso nenhuma delas mostra o "Voltar à ordem padrão"). De partida, cada
// uma continua na ordem que sempre teve.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { ClienteOferta } from '@/lib/guru-admin';

// A tabela de ordens e as duas RPCs de gravação. O RLS devolveria só a linha
// do usuário logado e o padrão: aqui são as linhas da tabela pedida.
const banco = vi.hoisted(() => ({
  linhas: [] as Array<{ tabela: string; user_id: string | null; coluna: string; asc: boolean }>,
  rpc: vi.fn(async (_nome: string, _args: unknown) => ({ data: null, error: null as unknown })),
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
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: true, loading: false }) }));
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));

// O que não é assunto daqui vira nada.
vi.mock('@/components/TeamManager', () => ({ default: () => null }));
vi.mock('@/components/admin/GruposAba', () => ({ default: () => null }));
vi.mock('@/components/admin/EmailsAba', () => ({ default: () => null }));
vi.mock('@/components/admin/GrupoAcessoDialog', () => ({ default: () => null }));
vi.mock('@/components/admin/GruposDoUsuarioDialog', () => ({ default: () => null }));
vi.mock('@/components/admin/UsuariosDoGrupoDialog', () => ({ default: () => null }));
vi.mock('@/components/admin/BotaoBuscarVendas', () => ({ default: () => null }));
// A situação dos buffets (bloquear, ativar, excluir) não é assunto daqui.
vi.mock('@/lib/buffet-situacao', async (o) => ({ ...(await o<typeof import('@/lib/buffet-situacao')>()), listarSituacaoDosBuffets: vi.fn(async () => []), previaDaExclusao: vi.fn() }));

const DONOS = [
  { user_id: 'o1', name: 'Buffet Alegria', email: 'alegria@exemplo.com.br', created_at: '2026-01-10T12:00:00Z', avatar_url: null },
  { user_id: 'o2', name: 'Casa de Arte', email: 'arte@exemplo.com.br', created_at: '2026-03-05T12:00:00Z', avatar_url: null },
  { user_id: 'o3', name: 'Zé Festas', email: 'ze@exemplo.com.br', created_at: '2026-02-01T12:00:00Z', avatar_url: null },
];
const membro = (id: string, owner: string) => ({ id, owner_id: owner, name: `Membro ${id}`, email: null });
const MEMBROS = [membro('a', 'o2'), membro('b', 'o2'), membro('c', 'o3')];
const grupo = (id: string, name: string, features: string[], sort_order: number, is_system = false) => ({
  id, slug: id, name, description: '', features, is_system, is_default: false, sort_order,
});
const GRUPOS = [
  grupo('g0', 'Todos', ['eventos', 'crm', 'financeiro', 'operacoes'], 0, true),
  grupo('g1', 'Organização 2026', ['eventos'], 10),
  grupo('g2', 'Avançado', ['eventos', 'crm'], 20),
];
const vinculo = (user_id: string, group_id: string) => ({
  user_id, group_id, data_fim: null, data_inicio: '2026-01-01T00:00:00Z', origem: 'manual', origem_id: null,
});
// Zé Festas não tem grupo nenhum: a linha dele é "Sem acesso".
const VINCULOS = { o1: [vinculo('o1', 'g2')], o2: [vinculo('o2', 'g1'), vinculo('o2b', 'g1')] };

vi.mock('@/lib/supabase-store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase-store')>()),
  getAllOwners: vi.fn(async () => DONOS),
  getAllMembers: vi.fn(async () => MEMBROS),
}));
vi.mock('@/lib/permissoes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/permissoes')>()),
  listarGrupos: vi.fn(async () => GRUPOS),
  getVinculosDosUsuarios: vi.fn(async () => VINCULOS),
}));

const cliente: ClienteOferta = {
  transacao_id: 't1', comprador_id: 'c1', cadastro_guru: '2026-09-14T12:00:00Z', nome: 'Maria Exemplo',
  email: 'maria.exemplo@exemplo.com.br', telefone: null, produto_nome: 'Workshop', oferta_nome: null,
  tem_conta: false, comprada_em: '2026-09-15T12:00:00Z', valor: 100, email_enviado_em: null, origem: 'guru',
};
const listarClientesOfertas = vi.fn(async (..._args: unknown[]) => ({ linhas: [cliente], total: 1 }));
vi.mock('@/lib/guru-admin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/guru-admin')>()),
  listarClientesOfertas: (...args: unknown[]) => listarClientesOfertas(...args),
  previaDeAcesso: vi.fn(),
  enviarEmailPara: vi.fn(),
}));

const { default: AdminPage } = await import('@/pages/AdminPage');
const { default: GruposAcesso } = await import('@/components/admin/GruposAcesso');
const { default: ClientesOfertas } = await import('@/components/admin/ClientesOfertas');

const novoCliente = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

beforeEach(() => {
  banco.linhas = [];
  banco.rpc.mockReset();
  banco.rpc.mockResolvedValue({ data: null, error: null });
  listarClientesOfertas.mockClear();
});

// ── Usuários ────────────────────────────────────────────────────────────────

function abrirUsuarios() {
  render(
    <QueryClientProvider client={novoCliente()}>
      <MemoryRouter initialEntries={['/admin/usuarios']}>
        <Routes><Route path="/admin/:aba" element={<AdminPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const usuariosNaOrdem = () => [...document.querySelectorAll('tbody tr td:nth-child(2) span.block.font-medium')]
  .map((s) => s.textContent);

describe('Configurações, Usuários: a ordem ("admin.usuarios")', { timeout: 20_000 }, () => {
  it('de partida, os mais recentes primeiro, como o antigo "Mais recentes"', async () => {
    abrirUsuarios();
    await waitFor(() => expect(usuariosNaOrdem()).toEqual(['Casa de Arte', 'Zé Festas', 'Buffet Alegria']));
    // O seletor "Ordenar:" saiu: quem ordena é o cabeçalho (e o menu, onde
    // as colunas não cabem).
    expect(screen.queryByText('Ordenar:')).toBeNull();
    expect(screen.getByRole('button', { name: 'Ordenar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Voltar à ordem padrão' })).toBeNull();
  });

  it('a ordem guardada vale ao abrir a tela', async () => {
    banco.linhas = [{ tabela: 'admin.usuarios', user_id: null, coluna: 'nome', asc: true }];
    abrirUsuarios();
    await waitFor(() => expect(usuariosNaOrdem()).toEqual(['Buffet Alegria', 'Casa de Arte', 'Zé Festas']));
  });

  it('o admin clica em Membros: grava o padrão e a lista reordena; o segundo clique inverte', async () => {
    abrirUsuarios();
    await waitFor(() => expect(usuariosNaOrdem()).toHaveLength(3));
    fireEvent.click(screen.getByRole('button', { name: /^Membros/ }));
    expect(banco.rpc).toHaveBeenCalledWith('salvar_ordem_tabela', {
      _tabela: 'admin.usuarios', _coluna: 'membros', _asc: true, _padrao: true,
    });
    await waitFor(() => expect(usuariosNaOrdem()).toEqual(['Buffet Alegria', 'Zé Festas', 'Casa de Arte']));

    fireEvent.click(screen.getByRole('button', { name: /^Membros/ }));
    expect(banco.rpc).toHaveBeenLastCalledWith('salvar_ordem_tabela', {
      _tabela: 'admin.usuarios', _coluna: 'membros', _asc: false, _padrao: true,
    });
    await waitFor(() => expect(usuariosNaOrdem()).toEqual(['Casa de Arte', 'Zé Festas', 'Buffet Alegria']));
  });

  it('grupo de acesso ordena pelo nome do grupo, e quem está sem acesso fica no fim nas duas direções', async () => {
    banco.linhas = [{ tabela: 'admin.usuarios', user_id: null, coluna: 'acesso', asc: true }];
    abrirUsuarios();
    await waitFor(() => expect(usuariosNaOrdem()).toEqual(['Buffet Alegria', 'Casa de Arte', 'Zé Festas']));
    fireEvent.click(screen.getByRole('button', { name: /^Grupo de acesso/ }));
    await waitFor(() => expect(usuariosNaOrdem()).toEqual(['Casa de Arte', 'Buffet Alegria', 'Zé Festas']));
  });

  it('o menu "Ordenar" tem as mesmas colunas do cabeçalho e grava do mesmo jeito', async () => {
    abrirUsuarios();
    await waitFor(() => expect(usuariosNaOrdem()).toHaveLength(3));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Ordenar' }), { key: 'Enter' });
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent))
      .toEqual(['Usuário', 'E-mail', 'Grupo de acesso', 'Membros', 'Criado em']);
    fireEvent.click(screen.getByRole('menuitem', { name: /E-mail/ }));
    expect(banco.rpc).toHaveBeenCalledWith('salvar_ordem_tabela', {
      _tabela: 'admin.usuarios', _coluna: 'email', _asc: true, _padrao: true,
    });
    await waitFor(() => expect(usuariosNaOrdem()).toEqual(['Buffet Alegria', 'Casa de Arte', 'Zé Festas']));
  });
});

// ── Grupos de acesso ────────────────────────────────────────────────────────

function abrirGrupos() {
  const qc = novoCliente();
  render(<QueryClientProvider client={qc}><GruposAcesso /></QueryClientProvider>);
}
const gruposNaOrdem = () => [...document.querySelectorAll('tbody tr td:first-child span.font-medium')]
  .map((s) => s.textContent);

describe('Configurações, Grupos de acesso: a ordem ("admin.grupos")', { timeout: 20_000 }, () => {
  it('de partida, a ordem de cadastro (sort_order), como sempre foi', async () => {
    abrirGrupos();
    await waitFor(() => expect(gruposNaOrdem()).toEqual(['Todos', 'Organização 2026', 'Avançado']));
    expect(screen.queryByRole('button', { name: 'Voltar à ordem padrão' })).toBeNull();
  });

  it('o admin clica no cabeçalho: grava o padrão e reordena (usuários conta só vínculo vigente)', async () => {
    abrirGrupos();
    await waitFor(() => expect(gruposNaOrdem()).toHaveLength(3));
    fireEvent.click(screen.getByRole('button', { name: 'Usuários' }));
    expect(banco.rpc).toHaveBeenCalledWith('salvar_ordem_tabela', {
      _tabela: 'admin.grupos', _coluna: 'usuarios', _asc: true, _padrao: true,
    });
    // Todos: 0, Avançado: 1, Organização 2026: 2.
    await waitFor(() => expect(gruposNaOrdem()).toEqual(['Todos', 'Avançado', 'Organização 2026']));

    fireEvent.click(screen.getByRole('button', { name: 'Funcionalidades' }));
    await waitFor(() => expect(gruposNaOrdem()).toEqual(['Organização 2026', 'Avançado', 'Todos']));
  });

  it('a ordem de cadastro, que não tem coluna, continua alcançável pelo menu', async () => {
    banco.linhas = [{ tabela: 'admin.grupos', user_id: null, coluna: 'nome', asc: true }];
    abrirGrupos();
    await waitFor(() => expect(gruposNaOrdem()).toEqual(['Avançado', 'Organização 2026', 'Todos']));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Ordenar' }), { key: 'Enter' });
    fireEvent.click(screen.getByRole('menuitem', { name: /Ordem de cadastro/ }));
    expect(banco.rpc).toHaveBeenCalledWith('salvar_ordem_tabela', {
      _tabela: 'admin.grupos', _coluna: 'ordem', _asc: true, _padrao: true,
    });
    await waitFor(() => expect(gruposNaOrdem()).toEqual(['Todos', 'Organização 2026', 'Avançado']));
  });
});

// ── Clientes (ordenado no banco) ────────────────────────────────────────────

function abrirClientes() {
  render(<QueryClientProvider client={novoCliente()}><ClientesOfertas /></QueryClientProvider>);
}
/** Coluna e direção do último pedido ao banco: (filtro, página, coluna, asc). */
const ultimoPedido = () => {
  const args = listarClientesOfertas.mock.calls.at(-1) ?? [];
  return { pagina: args[1], campo: args[2], asc: args[3] };
};

describe('Configurações, Clientes: a ordem ("admin.clientes-plataformas")', { timeout: 20_000 }, () => {
  it('de partida, a compra mais nova primeiro, pedida ao banco', async () => {
    abrirClientes();
    await screen.findByText('Maria Exemplo');
    expect(ultimoPedido()).toEqual({ pagina: 0, campo: 'compra', asc: false });
    expect(screen.queryByRole('button', { name: 'Voltar à ordem padrão' })).toBeNull();
  });

  it('a ordem guardada é a que vai para o banco', async () => {
    banco.linhas = [{ tabela: 'admin.clientes-plataformas', user_id: null, coluna: 'nome', asc: true }];
    abrirClientes();
    await waitFor(() => expect(ultimoPedido()).toEqual({ pagina: 0, campo: 'nome', asc: true }));
  });

  it('a lista espera a ordem guardada: um pedido só, já nela (sem a lista trocar de ordem sozinha)', async () => {
    banco.linhas = [{ tabela: 'admin.clientes-plataformas', user_id: null, coluna: 'nome', asc: true }];
    abrirClientes();
    await screen.findByText('Maria Exemplo');
    expect(listarClientesOfertas).toHaveBeenCalledTimes(1);
    expect(ultimoPedido()).toEqual({ pagina: 0, campo: 'nome', asc: true });
  });

  it('coluna guardada que não ordena ("conta" é filtro) cai na de partida', async () => {
    banco.linhas = [{ tabela: 'admin.clientes-plataformas', user_id: null, coluna: 'conta', asc: true }];
    abrirClientes();
    await screen.findByText('Maria Exemplo');
    await waitFor(() => expect(ultimoPedido()).toEqual({ pagina: 0, campo: 'compra', asc: false }));
  });

  it('o admin clica em Produto: grava o padrão e o banco ordena por ele, crescente; o segundo clique inverte', async () => {
    abrirClientes();
    await screen.findByText('Maria Exemplo');
    fireEvent.click(screen.getByRole('button', { name: /^Produto/ }));
    expect(banco.rpc).toHaveBeenCalledWith('salvar_ordem_tabela', {
      _tabela: 'admin.clientes-plataformas', _coluna: 'produto', _asc: true, _padrao: true,
    });
    await waitFor(() => expect(ultimoPedido()).toEqual({ pagina: 0, campo: 'produto', asc: true }));

    fireEvent.click(screen.getByRole('button', { name: /^Produto/ }));
    await waitFor(() => expect(ultimoPedido()).toEqual({ pagina: 0, campo: 'produto', asc: false }));
  });
});

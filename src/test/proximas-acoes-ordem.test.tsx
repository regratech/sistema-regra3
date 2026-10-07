// A ordem da fila de "Ações de vendas > Próximas ações" (pedido do dono,
// 06/10/2026: "essas regras devem ter em todos os lugares que têm ações").
//
// A tela não tem cabeçalho de tabela: o "Ordenar" fica na barra e serve ao
// quadro e à lista. A escolha é guardada em calendario.ordem_tabelas pela
// chave "acoes.proximas-vendas" (useOrdemTabela). Aqui se prova, sem banco de
// verdade: qual ordem vale (a do usuário, a do admin ou a de sempre, entrega
// mais antiga primeiro), que ela manda DENTRO de cada coluna do quadro e de
// cada seção da lista, o que o clique grava e o "Voltar à ordem padrão".
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));

// O RLS devolveria só a linha de quem está logado e a do admin (user_id nulo).
const banco = vi.hoisted(() => ({
  ordens: [] as Array<{ tabela: string; user_id: string | null; coluna: string; asc: boolean }>,
  rpc: vi.fn(async (_nome: string, _args: Record<string, unknown>) => ({ data: null, error: null })),
}));
vi.mock('@/integrations/supabase/client', () => {
  const cliente = {
    from: () => ({
      select: () => ({
        eq: async (_coluna: string, tabela: string) => ({
          data: banco.ordens.filter((o) => o.tabela === tabela), error: null,
        }),
      }),
    }),
    rpc: (nome: string, args: Record<string, unknown>) => banco.rpc(nome, args),
  };
  return { supabase: cliente, cal: () => cliente, db: () => cliente, urlDaTelaDeSenha: () => '' };
});

const papel = vi.hoisted(() => ({ admin: false }));
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: papel.admin, loading: false }) }));
vi.mock('@/hooks/use-membership', () => ({
  useMembership: () => ({
    isMember: false, ownerId: null, name: null, role: null,
    canEdit: true, isEditor: false, isTeamAdmin: false, loading: false,
  }),
}));
vi.mock('@/hooks/use-meu-perfil', () => ({ useMeuPerfil: () => ({ nome: 'Dona', perfil: null }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'dono-1' } }) }));
vi.mock('@/hooks/use-admin-selected-user', () => ({ useAdminSelectedUser: () => ['dono-1', () => {}] }));
vi.mock('@/hooks/use-event-categories', () => ({ useEventCategories: () => ({}) }));
vi.mock('@/lib/acoes-sync', () => ({ invalidarAcoesDeCampanha: vi.fn() }));
// A tela só usa a lista de status daqui; a loja inteira não precisa entrar.
vi.mock('@/lib/operacoes-store', () => ({
  OPCOES_STATUS_ACAO: [
    { value: 'Pendente', label: 'Pendente' },
    { value: 'Iniciado', label: 'Iniciado' },
    { value: 'Concluído', label: 'Concluído' },
  ],
}));
// O calendário escreve as ações na ordem em que recebeu: ele só reparte por
// dia e por situação (sort estável), então essa é a ordem dentro de cada dia.
vi.mock('@/components/EventCalendar', () => ({
  default: ({ acoes }: { acoes: Array<{ id: string }> }) => (
    <div data-testid="calendario" data-ordem={acoes.map((a) => a.id).join(' ')} />
  ),
  CalendarNav: () => null,
  CalendarSummary: () => null,
}));
vi.mock('@/components/AdminUserPicker', () => ({ default: () => null }));

const loja = vi.hoisted(() => ({ acoes: [] as unknown[], eventos: [] as unknown[] }));
vi.mock('@/lib/supabase-store', () => ({
  getAcoes: async () => loja.acoes,
  getAcoesByUser: async () => loja.acoes,
  getEventosPorIds: async () => loja.eventos,
  updateAcao: vi.fn(async () => undefined),
  getAllOwners: async () => [],
  getMyMembers: async () => [],
  getCargos: async () => [],
  seedIfEmpty: async () => undefined,
}));

const { default: ProximasAcoesPage } = await import('@/pages/ProximasAcoesPage');

const CHAVE = 'acoes.proximas-vendas';

const EVENTOS = [
  { id: 'ev-natal', name: 'Natal', event_date: '2099-12-25', has_actions: true, event_category: null },
  { id: 'ev-pascoa', name: 'Páscoa', event_date: '2099-04-05', has_actions: true, event_category: null },
];
const acao = (p: Record<string, unknown>) => ({
  status: 'Pendente', hidden: false, is_user_created: false, responsible: '', ...p,
});
// Na ordem em que o banco devolve. As três primeiras vencem no futuro
// (coluna Pendente); as duas últimas já venceram (coluna Atrasado).
const ACOES = [
  acao({ id: 'a1', what_to_do: 'Arte do cardápio', event_id: 'ev-pascoa', category_key: 'Divulgação', delivery_date: '2099-03-10', responsible: 'Bia' }),
  acao({ id: 'a2', what_to_do: 'Comprar ovos', event_id: 'ev-natal', category_key: 'Compras', delivery_date: '2099-01-05', responsible: 'Ana' }),
  acao({ id: 'a3', what_to_do: 'Montar vitrine', event_id: 'ev-pascoa', category_key: 'Ambientação', delivery_date: '2099-02-01', responsible: '' }),
  acao({ id: 'a4', what_to_do: 'Ligar cliente', event_id: 'ev-natal', category_key: 'Vendas', delivery_date: '2020-05-01', responsible: 'Carla' }),
  acao({ id: 'a5', what_to_do: 'Enviar convite', event_id: 'ev-pascoa', category_key: 'Divulgação', delivery_date: '2020-04-01', responsible: 'Dora' }),
];
const NOMES = /Arte do cardápio|Comprar ovos|Montar vitrine|Ligar cliente|Enviar convite/g;

function abrir(visao: 'kanban' | 'list' | 'calendar' = 'kanban') {
  localStorage.setItem('r3.viewMode', visao);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<MemoryRouter><QueryClientProvider client={qc}><ProximasAcoesPage /></QueryClientProvider></MemoryRouter>);
  return qc;
}

/** Espera as ações e a ordem guardada chegarem (antes disso tudo é carregamento). */
async function carregou(qc: QueryClient) {
  await waitFor(() => expect(qc.getQueryState(['ordem-tabela', CHAVE])?.status).toBe('success'));
  await screen.findAllByText('Comprar ovos');
}

/** As ações de uma coluna do quadro, de cima para baixo. */
const naColuna = (coluna: string) =>
  (document.querySelector(`[data-coluna="${coluna}"]`)?.textContent ?? '').match(NOMES) ?? [];
/** As ações da lista, na ordem da tela (seção Atrasados antes de Pendentes). */
const naLista = () => (document.body.textContent ?? '').match(NOMES) ?? [];

const salvou = () => banco.rpc.mock.calls.filter(([nome]) => nome === 'salvar_ordem_tabela').map(([, args]) => args);
const voltar = () => screen.queryByRole('button', { name: 'Voltar à ordem padrão' });

async function escolherNoMenu(coluna: string) {
  fireEvent.keyDown(screen.getByRole('button', { name: 'Ordenar' }), { key: 'Enter' });
  const menu = await screen.findByRole('menu');
  // A coluna ativa leva a seta no nome ("Data de entrega crescente").
  fireEvent.click(within(menu).getByRole('menuitem', { name: new RegExp(`^${coluna}`) }));
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  // Na lista, as seções começam fechadas: abre as duas que têm ação.
  sessionStorage.clear();
  sessionStorage.setItem('acoes.secoes', JSON.stringify({ Atrasado: true, Pendente: true }));
  banco.ordens = [];
  papel.admin = false;
  loja.acoes = ACOES;
  loja.eventos = EVENTOS;
});

describe('Próximas ações: qual ordem vale', { timeout: 20_000 }, () => {
  it('sem ninguém ter escolhido, vale a de sempre: entrega mais antiga primeiro', async () => {
    await carregou(abrir());
    expect(naColuna('Pendente')).toEqual(['Comprar ovos', 'Montar vitrine', 'Arte do cardápio']);
    expect(naColuna('Atrasado')).toEqual(['Enviar convite', 'Ligar cliente']);
    expect(voltar()).toBeNull();
  });

  it('quem não escolheu vê a ordem do admin, no quadro e na lista, sem o "Voltar à ordem padrão"', async () => {
    banco.ordens = [{ tabela: CHAVE, user_id: null, coluna: 'responsavel', asc: true }];
    await carregou(abrir());
    // Ana, Bia e, sem responsável, no fim.
    await waitFor(() => expect(naColuna('Pendente')).toEqual(['Comprar ovos', 'Arte do cardápio', 'Montar vitrine']));
    expect(naColuna('Atrasado')).toEqual(['Ligar cliente', 'Enviar convite']);
    expect(voltar()).toBeNull();
  });

  it('na lista a ordem manda dentro de cada seção', async () => {
    banco.ordens = [{ tabela: CHAVE, user_id: null, coluna: 'responsavel', asc: true }];
    await carregou(abrir('list'));
    await waitFor(() => expect(naLista()).toEqual([
      'Ligar cliente', 'Enviar convite',                     // Atrasados: Carla, Dora
      'Comprar ovos', 'Arte do cardápio', 'Montar vitrine',  // Pendentes: Ana, Bia, sem ninguém
    ]));
  });

  it('a escolha do usuário vence a do admin', async () => {
    banco.ordens = [
      { tabela: CHAVE, user_id: null, coluna: 'responsavel', asc: true },
      { tabela: CHAVE, user_id: 'dono-1', coluna: 'acao', asc: true },
    ];
    await carregou(abrir());
    await waitFor(() => expect(naColuna('Pendente')).toEqual(['Arte do cardápio', 'Comprar ovos', 'Montar vitrine']));
    await waitFor(() => expect(voltar()).toBeInTheDocument());
  });

  it('no empate do evento, a entrega mais antiga vem primeiro', async () => {
    banco.ordens = [{ tabela: CHAVE, user_id: null, coluna: 'evento', asc: false }];
    await carregou(abrir());
    // Páscoa (vitrine em fevereiro, cardápio em março) antes de Natal.
    await waitFor(() => expect(naColuna('Pendente')).toEqual(['Montar vitrine', 'Arte do cardápio', 'Comprar ovos']));
  });

  it('ordem guardada numa coluna que a tela não oferece cai para a de sempre', async () => {
    banco.ordens = [{ tabela: CHAVE, user_id: null, coluna: 'status', asc: true }];
    await carregou(abrir());
    expect(naColuna('Pendente')).toEqual(['Comprar ovos', 'Montar vitrine', 'Arte do cardápio']);
  });

  it('o período e o "+N atrasadas" continuam iguais, agora na ordem escolhida', async () => {
    // O banco devolve o convite antes da ligação. Assim a ordem esperada
    // (Ação, decrescente) não coincide nem com a da entrega nem com a do
    // banco: se a tela ignorasse a escolha, o teste quebraria.
    loja.acoes = [ACOES[0], ACOES[1], ACOES[2], ACOES[4], ACOES[3]];
    banco.ordens = [{ tabela: CHAVE, user_id: null, coluna: 'acao', asc: false }];
    localStorage.setItem('r3.periodoAcoes', JSON.stringify({ de: '2099-01-01', ate: '2099-02-28' }));
    await carregou(abrir());
    // Fora do período: o cardápio (março) e as duas vencidas. Pela entrega e
    // pelo banco seria "Comprar ovos" primeiro.
    await waitFor(() => expect(naColuna('Pendente')).toEqual(['Montar vitrine', 'Comprar ovos']));
    expect(naColuna('Atrasado')).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: /\+2 atrasadas/ }));
    // "Ligar" antes de "Enviar": a ordem do admin (ação, decrescente) vale
    // também para as atrasadas que voltaram. Pela entrega e pelo banco o
    // convite viria primeiro.
    await waitFor(() => expect(naColuna('Atrasado')).toEqual(['Ligar cliente', 'Enviar convite']));
    expect(naColuna('Pendente')).toEqual(['Montar vitrine', 'Comprar ovos']);
  });

  it('a ordem das próximas ações de operações não se mistura com esta', async () => {
    banco.ordens = [{ tabela: 'acoes.proximas-operacoes', user_id: null, coluna: 'acao', asc: true }];
    await carregou(abrir());
    expect(naColuna('Pendente')).toEqual(['Comprar ovos', 'Montar vitrine', 'Arte do cardápio']);
  });
});

describe('Próximas ações: o que o "Ordenar" grava', { timeout: 20_000 }, () => {
  it('oferece só os campos que o cartão mostra, sem o status', async () => {
    await carregou(abrir());
    fireEvent.keyDown(screen.getByRole('button', { name: 'Ordenar' }), { key: 'Enter' });
    const menu = await screen.findByRole('menu');
    expect(within(menu).getAllByRole('menuitem').map((m) => m.textContent))
      .toEqual(['Data de entrega', 'Ação', 'Evento', 'Etapa', 'Responsável']);
  });

  it('o usuário grava a dele, a ordem vale no quadro e na lista, e o "voltar" devolve a do admin', async () => {
    banco.ordens = [{ tabela: CHAVE, user_id: null, coluna: 'responsavel', asc: true }];
    await carregou(abrir());

    await escolherNoMenu('Etapa');
    // Ambientação, Compras, Divulgação.
    await waitFor(() => expect(naColuna('Pendente')).toEqual(['Montar vitrine', 'Comprar ovos', 'Arte do cardápio']));
    await waitFor(() => expect(salvou()).toEqual([
      { _tabela: CHAVE, _coluna: 'etapa', _asc: true, _padrao: false },
    ]));

    // A mesma ordem na lista: trocar de visão não perde a escolha.
    fireEvent.click(screen.getByRole('button', { name: 'Lista' }));
    await waitFor(() => expect(naLista()).toEqual([
      'Enviar convite', 'Ligar cliente',                     // Atrasados: Divulgação, Vendas
      'Montar vitrine', 'Comprar ovos', 'Arte do cardápio',  // Pendentes: Ambientação, Compras, Divulgação
    ]));

    fireEvent.click(voltar()!);
    expect(banco.rpc).toHaveBeenCalledWith('limpar_ordem_tabela', { _tabela: CHAVE });
    await waitFor(() => expect(naLista()).toEqual([
      'Ligar cliente', 'Enviar convite',
      'Comprar ovos', 'Arte do cardápio', 'Montar vitrine',
    ]));
    expect(voltar()).toBeNull();
  });

  it('escolher a mesma coluna de novo inverte a direção', async () => {
    await carregou(abrir());
    await escolherNoMenu('Data de entrega');
    await waitFor(() => expect(naColuna('Pendente')).toEqual(['Arte do cardápio', 'Montar vitrine', 'Comprar ovos']));
    await waitFor(() => expect(salvou()).toEqual([
      { _tabela: CHAVE, _coluna: 'entrega', _asc: false, _padrao: false },
    ]));
  });

  it('o admin grava o padrão de todos e não tem "Voltar à ordem padrão"', async () => {
    papel.admin = true;
    await carregou(abrir());
    await escolherNoMenu('Ação');
    await waitFor(() => expect(naColuna('Pendente')).toEqual(['Arte do cardápio', 'Comprar ovos', 'Montar vitrine']));
    await waitFor(() => expect(salvou()).toEqual([
      { _tabela: CHAVE, _coluna: 'acao', _asc: true, _padrao: true },
    ]));
    expect(voltar()).toBeNull();
  });

  it('no calendário o "Ordenar" também vale: dentro de cada dia, a ordem escolhida', async () => {
    banco.ordens = [{ tabela: CHAVE, user_id: 'dono-1', coluna: 'acao', asc: true }];
    const qc = abrir('calendar');
    await waitFor(() => expect(qc.getQueryState(['ordem-tabela', CHAVE])?.status).toBe('success'));
    const cal = await screen.findByTestId('calendario');
    expect(screen.getByRole('button', { name: 'Ordenar' })).toBeTruthy();
    expect(voltar()).not.toBeNull();
    // Pela ação, de A a Z, e não pela entrega nem pela ordem do banco.
    await waitFor(() => expect(cal.dataset.ordem).toBe('a1 a2 a5 a4 a3'));
  });
});

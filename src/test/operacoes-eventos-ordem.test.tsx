// A ordem das listas de Operações e de Eventos (pedido do dono, 06/10/2026):
// "essas regras devem ter em todos os lugares que têm ações, em operações
// também".
//
// As duas listas são grades de cartões, sem cabeçalho: quem ordena é o menu
// "Ordenar" da barra, no computador e no celular. A escolha mora no banco
// (calendario.ordem_tabelas, via useOrdemTabela), cada lista na sua chave
// ("operacoes.lista" e "eventos.lista"). Aqui se prova, sem banco de verdade:
// qual ordem vale (a do usuário, a do admin ou a de antes), o que o clique
// grava (o admin grava a de todos; o usuário, a dele), o "Voltar à ordem
// padrão" e, nos eventos, que as campanhas ligadas continuam em cima.
import type { ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { Operacao, OperacaoAcao, OperacaoTipo } from '@/lib/operacoes-store';
import type { DbEvent } from '@/lib/supabase-store';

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
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'dono', email: 'buffet@teste.com' } }) }));
vi.mock('@/hooks/use-membership', () => ({
  useMembership: () => ({
    isMember: false, canEdit: true, isEditor: false, isTeamAdmin: false,
    name: 'Dona', ownerId: null, loading: false,
  }),
}));
vi.mock('@/hooks/use-operacoes-escopo', () => ({
  useOperacoesEscopo: () => ({
    isAdmin: papel.admin, buffetId: 'dono', owners: [], adminUserId: papel.admin ? 'dono' : null,
    setAdminUserId: vi.fn(), esperando: false,
  }),
}));
vi.mock('@/hooks/use-admin-selected-user', () => ({
  useAdminSelectedUser: () => [papel.admin ? 'dono' : null, vi.fn()],
}));
vi.mock('@/hooks/use-acesso', () => ({ useAcesso: () => ({ pode: () => true }) }));
vi.mock('@/hooks/use-event-categories', () => ({
  useEventCategories: () => ({
    comemorativa: { label: 'Datas comemorativas', shortLabel: 'Comemorativo', color: '#C8912E', subcategories: [] },
    relacionamento: { label: 'Relacionamento com clientes', shortLabel: 'Relacionamento', color: '#3F6E78', subcategories: [] },
  }),
}));

// O que não tem a ver com a ordem sai de cena.
vi.mock('@/components/AdminUserPicker', () => ({ default: () => null }));
vi.mock('@/components/operacoes/TipoPicker', () => ({ default: () => null }));
vi.mock('@/components/operacoes/OperacaoFormDialog', () => ({ default: () => null }));
vi.mock('@/components/operacoes/DoFunilDialog', () => ({ default: () => null }));
vi.mock('@/components/financeiro/ReceitaFormDialog', () => ({ default: () => null }));
vi.mock('@/components/EventoForm', () => ({ default: () => null }));

// ── Operações ─────────────────────────────────────────────────────────────

const TIPOS: OperacaoTipo[] = [
  { key: 'social', label: 'Social', color: '#C8912E', sort_order: 10, active: true, pacote_categoria: null, pacote_subcategoria: null },
  { key: 'corporativo', label: 'Corporativo', color: '#3F6E78', sort_order: 20, active: true, pacote_categoria: null, pacote_subcategoria: null },
  { key: 'degustacao_coletiva', label: 'Degustação coletiva', color: '#8C5638', sort_order: 91, active: true, pacote_categoria: 'relacionamento', pacote_subcategoria: 'Degustação coletiva' },
];

const operacao = (p: Partial<Operacao> & { id: string; name: string; event_date: string }): Operacao => ({
  user_id: 'dono', tipo_key: 'social', cliente_id: null, cliente_nome: '', lead_id: null, titulo_negocio: '',
  convidados: null, valor_proposta: null, local_evento: '', responsavel_usuario_id: null, responsible: '',
  notes: '', created_at: '2026-09-01T12:00:00Z', updated_at: '2026-09-01T12:00:00Z', ...p,
});

// Chegam fora da ordem de propósito: a tela é quem ordena.
const OPERACOES: Operacao[] = [
  operacao({
    id: 'op-cas', name: 'Casamento Ana', event_date: '2026-11-20', cliente_nome: 'Ana Souza',
    convidados: 150, valor_proposta: 25000,
  }),
  operacao({
    id: 'op-dg', name: 'Degustação coletiva', event_date: '2026-10-03', tipo_key: 'degustacao_coletiva',
  }),
  operacao({
    id: 'op-cor', name: 'Confraternização Zeta', event_date: '2026-12-05', tipo_key: 'corporativo',
    cliente_nome: 'Zeta Ltda', convidados: 80, valor_proposta: 40000,
  }),
  operacao({
    id: 'op-bod', name: 'Bodas Carlos', event_date: '2026-10-15', cliente_nome: 'Carlos Lima',
    convidados: 200, valor_proposta: 12000,
  }),
];

const acao = (operacao_id: string, status: string, n: number) => ({
  id: `${operacao_id}-${n}`, operacao_id, status, hidden: false,
}) as unknown as OperacaoAcao;
// Andamento: Bodas 100%, Casamento 50%, Confraternização 0%; a degustação não tem ações.
const ACOES = [
  acao('op-bod', 'Concluído', 1), acao('op-bod', 'Concluído', 2),
  acao('op-cas', 'Concluído', 1), acao('op-cas', 'Pendente', 2),
  acao('op-cor', 'Pendente', 1),
];

vi.mock('@/lib/operacoes-store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/operacoes-store')>()),
  getTipos: vi.fn(async () => TIPOS),
  getOperacoes: vi.fn(async () => OPERACOES),
  getTodasAcoes: vi.fn(async () => ACOES),
  empresaDoDono: vi.fn(async () => null),
  negociosFechados: vi.fn(async () => []),
  degustacoesDasOperacoes: vi.fn(async () => []),
  deleteOperacao: vi.fn(async () => {}),
}));

// ── Eventos ───────────────────────────────────────────────────────────────

const evento = (p: Partial<DbEvent> & { id: string; name: string; event_date: string }) => ({
  user_id: 'dono', has_actions: true, hidden: false, sales_potential: 'Médio', suggestion: null,
  event_category: 'comemorativa', is_user_created: false, ...p,
}) as unknown as DbEvent;

// Ligados: Natal, Dia das Mães, Black Friday. Desligados: Carnaval, Páscoa.
const EVENTOS: DbEvent[] = [
  evento({ id: 'ev-natal', name: 'Natal', event_date: '2026-12-25', sales_potential: 'Alto' }),
  evento({ id: 'ev-carnaval', name: 'Carnaval', event_date: '2026-02-17', has_actions: false, hidden: true, sales_potential: 'Baixo' }),
  evento({ id: 'ev-maes', name: 'Dia das Mães', event_date: '2026-05-10', sales_potential: 'Baixo', event_category: 'relacionamento' }),
  evento({ id: 'ev-pascoa', name: 'Páscoa', event_date: '2026-04-05', has_actions: false, hidden: true, sales_potential: 'Alto' }),
  evento({ id: 'ev-black', name: 'Black Friday', event_date: '2026-11-27', sales_potential: 'Médio' }),
];

vi.mock('@/lib/supabase-store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase-store')>()),
  getEventos: vi.fn(async () => EVENTOS),
  getEventosByUser: vi.fn(async () => EVENTOS),
  seedIfEmpty: vi.fn(async () => {}),
  limparSugestoesOcultas: vi.fn(async () => 0),
  getAllOwners: vi.fn(async () => []),
  getEventIdsByResponsible: vi.fn(async () => []),
  getEventsProgress: vi.fn(async () => ({
    'ev-natal': { total: 4, done: 1, pct: 25 },
    'ev-black': { total: 2, done: 2, pct: 100 },
  })),
}));

const { default: OperacoesPage } = await import('@/pages/OperacoesPage');
const { default: EventosPage } = await import('@/pages/EventosPage');

function abrir(tela: ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<MemoryRouter><QueryClientProvider client={qc}>{tela}</QueryClientProvider></MemoryRouter>);
  return qc;
}

/** Espera a ordem guardada chegar do banco (antes dela tudo é a do sistema). */
const leuAOrdem = (qc: QueryClient, tabela: string) =>
  waitFor(() => expect(qc.getQueryState(['ordem-tabela', tabela])?.status).toBe('success'));

/** O nome de cada cartão, na ordem da tela. */
const ordemNaTela = () => screen.queryAllByRole('heading', { level: 3 }).map((h) => h.textContent);

const salvou = () => banco.rpc.mock.calls.filter(([nome]) => nome === 'salvar_ordem_tabela').map(([, args]) => args);
const limpou = () => banco.rpc.mock.calls.filter(([nome]) => nome === 'limpar_ordem_tabela').map(([, args]) => args);
const voltar = () => screen.queryByRole('button', { name: 'Voltar à ordem padrão' });

function abrirMenu() {
  fireEvent.keyDown(screen.getByRole('button', { name: 'Ordenar' }), { key: 'Enter' });
  return screen.getByRole('menu');
}
function escolher(campo: string) {
  const menu = abrirMenu();
  fireEvent.click(within(menu).getByRole('menuitem', { name: new RegExp(`^${campo}`) }));
}

/** Abre a tela e espera os cartões e a ordem guardada. */
async function abrirOperacoes() {
  const qc = abrir(<OperacoesPage />);
  await screen.findByText('Casamento Ana');
  await leuAOrdem(qc, 'operacoes.lista');
  // O andamento vem de outra consulta: espera ele também.
  await screen.findAllByText('Andamento');
  return qc;
}
async function abrirEventos() {
  const qc = abrir(<EventosPage />);
  await screen.findByText('Natal');
  await leuAOrdem(qc, 'eventos.lista');
  await screen.findAllByText('Andamento');
  return qc;
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  try { localStorage.clear(); } catch { /* sem armazenamento, sem estado velho */ }
  banco.ordens = [];
  papel.admin = false;
});

describe('Operações: qual ordem vale', () => {
  it('sem ninguém ter escolhido, vale a de antes (o evento mais próximo primeiro)', async () => {
    await abrirOperacoes();
    expect(ordemNaTela()).toEqual(['Degustação coletiva', 'Bodas Carlos', 'Casamento Ana', 'Confraternização Zeta']);
    expect(voltar()).toBeNull();
    expect(salvou()).toEqual([]);
  });

  it('o menu oferece o que o cartão mostra', async () => {
    await abrirOperacoes();
    const menu = abrirMenu();
    expect(within(menu).getAllByRole('menuitem').map((m) => m.textContent)).toEqual([
      'Data', 'Nome', 'Tipo', 'Cliente', 'Convidados', 'Valor', 'Local', 'Andamento', 'Responsável',
    ]);
    // A ordem em vigor aparece marcada.
    expect(within(menu).getByRole('menuitem', { name: /^Data/ })).toHaveAttribute('aria-current', 'true');
  });

  it('o padrão do admin vale para quem não escolheu, e não há o que voltar', async () => {
    banco.ordens = [{ tabela: 'operacoes.lista', user_id: null, coluna: 'valor', asc: false }];
    await abrirOperacoes();
    // A degustação não tem valor: vai para o fim.
    expect(ordemNaTela()).toEqual(['Confraternização Zeta', 'Casamento Ana', 'Bodas Carlos', 'Degustação coletiva']);
    expect(voltar()).toBeNull();
  });

  it('a do usuário vence a do admin; "Voltar à ordem padrão" apaga a dele e volta à do admin', async () => {
    banco.ordens = [
      { tabela: 'operacoes.lista', user_id: null, coluna: 'valor', asc: false },
      { tabela: 'operacoes.lista', user_id: 'dono', coluna: 'nome', asc: true },
    ];
    await abrirOperacoes();
    expect(ordemNaTela()).toEqual(['Bodas Carlos', 'Casamento Ana', 'Confraternização Zeta', 'Degustação coletiva']);

    fireEvent.click(voltar()!);
    expect(limpou()).toEqual([{ _tabela: 'operacoes.lista' }]);
    await waitFor(() => expect(ordemNaTela())
      .toEqual(['Confraternização Zeta', 'Casamento Ana', 'Bodas Carlos', 'Degustação coletiva']));
    expect(voltar()).toBeNull();
  });

  it('coluna guardada que a lista não tem é pulada: vale o padrão do admin', async () => {
    // O padrão do admin (valor) tem de dar uma ordem diferente da de antes:
    // se a coluna inválida valesse, todos empatariam e o desempate pela data
    // refaria a ordem de antes, e o teste passaria sem provar nada.
    banco.ordens = [
      { tabela: 'operacoes.lista', user_id: null, coluna: 'valor', asc: false },
      { tabela: 'operacoes.lista', user_id: 'dono', coluna: 'buffet', asc: true },
    ];
    await abrirOperacoes();
    expect(ordemNaTela()).toEqual(['Confraternização Zeta', 'Casamento Ana', 'Bodas Carlos', 'Degustação coletiva']);
    expect(within(abrirMenu()).getByRole('menuitem', { name: /^Valor/ })).toHaveAttribute('aria-current', 'true');
  });
});

describe('Operações: o que o clique grava', () => {
  it('o usuário escolhe pelo menu: grava a dele, a lista se reordena e aparece o voltar', async () => {
    await abrirOperacoes();
    escolher('Andamento');
    expect(salvou()).toEqual([{ _tabela: 'operacoes.lista', _coluna: 'andamento', _asc: true, _padrao: false }]);
    // Sem ação nenhuma, a degustação não tem andamento: fica no fim.
    await waitFor(() => expect(ordemNaTela())
      .toEqual(['Confraternização Zeta', 'Casamento Ana', 'Bodas Carlos', 'Degustação coletiva']));
    expect(voltar()).toBeInTheDocument();

    // O mesmo campo de novo inverte, e o vazio continua no fim.
    escolher('Andamento');
    expect(salvou()[1]).toEqual({ _tabela: 'operacoes.lista', _coluna: 'andamento', _asc: false, _padrao: false });
    await waitFor(() => expect(ordemNaTela())
      .toEqual(['Bodas Carlos', 'Casamento Ana', 'Confraternização Zeta', 'Degustação coletiva']));
  });

  it('o tipo ordena pelo nome do tipo, e o empate fica pela data', async () => {
    await abrirOperacoes();
    escolher('Tipo');
    // Corporativo, Degustação coletiva, Social (Bodas antes do Casamento pela data).
    await waitFor(() => expect(ordemNaTela())
      .toEqual(['Confraternização Zeta', 'Degustação coletiva', 'Bodas Carlos', 'Casamento Ana']));
  });

  it('o admin escolhe pelo menu: grava o padrão de todos e não ganha o voltar', async () => {
    papel.admin = true;
    await abrirOperacoes();
    escolher('Convidados');
    expect(salvou()).toEqual([{ _tabela: 'operacoes.lista', _coluna: 'convidados', _asc: true, _padrao: true }]);
    await waitFor(() => expect(ordemNaTela())
      .toEqual(['Confraternização Zeta', 'Casamento Ana', 'Bodas Carlos', 'Degustação coletiva']));
    expect(voltar()).toBeNull();
  });
});

describe('Eventos: ligados primeiro, e a ordem escolhida dentro de cada grupo', () => {
  it('sem ninguém ter escolhido, vale a de antes (ligados primeiro, depois a data)', async () => {
    await abrirEventos();
    expect(ordemNaTela()).toEqual(['Dia das Mães', 'Black Friday', 'Natal', 'Carnaval', 'Páscoa']);
    expect(voltar()).toBeNull();
  });

  it('o menu oferece o que o cartão mostra', async () => {
    await abrirEventos();
    const menu = abrirMenu();
    expect(within(menu).getAllByRole('menuitem').map((m) => m.textContent))
      .toEqual(['Data', 'Nome', 'Categoria', 'Potencial', 'Andamento']);
  });

  it('o usuário escolhe o nome: grava a dele e os ligados continuam em cima', async () => {
    await abrirEventos();
    escolher('Nome');
    expect(salvou()).toEqual([{ _tabela: 'eventos.lista', _coluna: 'nome', _asc: true, _padrao: false }]);
    await waitFor(() => expect(ordemNaTela())
      .toEqual(['Black Friday', 'Dia das Mães', 'Natal', 'Carnaval', 'Páscoa']));
    expect(voltar()).toBeInTheDocument();
  });

  it('o padrão do admin pelo potencial segue alto, médio, baixo', async () => {
    banco.ordens = [{ tabela: 'eventos.lista', user_id: null, coluna: 'potencial', asc: true }];
    await abrirEventos();
    expect(ordemNaTela()).toEqual(['Natal', 'Black Friday', 'Dia das Mães', 'Páscoa', 'Carnaval']);
    expect(voltar()).toBeNull();
  });

  it('a do usuário vence a do admin, e voltar ao padrão traz a do admin', async () => {
    banco.ordens = [
      { tabela: 'eventos.lista', user_id: null, coluna: 'potencial', asc: true },
      { tabela: 'eventos.lista', user_id: 'dono', coluna: 'andamento', asc: false },
    ];
    await abrirEventos();
    // Sem andamento (Dia das Mães) vai para o fim do grupo dos ligados.
    expect(ordemNaTela()).toEqual(['Black Friday', 'Natal', 'Dia das Mães', 'Carnaval', 'Páscoa']);

    fireEvent.click(voltar()!);
    expect(limpou()).toEqual([{ _tabela: 'eventos.lista' }]);
    await waitFor(() => expect(ordemNaTela())
      .toEqual(['Natal', 'Black Friday', 'Dia das Mães', 'Páscoa', 'Carnaval']));
  });

  it('coluna guardada que a lista não tem é pulada: vale o padrão do admin', async () => {
    // Mesmo cuidado de Operações: o padrão (potencial) dá outra ordem que a
    // de antes, então só passa se a coluna inexistente for mesmo pulada.
    banco.ordens = [
      { tabela: 'eventos.lista', user_id: null, coluna: 'potencial', asc: true },
      { tabela: 'eventos.lista', user_id: 'dono', coluna: 'buffet', asc: true },
    ];
    await abrirEventos();
    expect(ordemNaTela()).toEqual(['Natal', 'Black Friday', 'Dia das Mães', 'Páscoa', 'Carnaval']);
    expect(within(abrirMenu()).getByRole('menuitem', { name: /^Potencial/ })).toHaveAttribute('aria-current', 'true');
  });

  it('o admin escolhe a categoria: grava o padrão de todos', async () => {
    papel.admin = true;
    await abrirEventos();
    escolher('Categoria');
    expect(salvou()).toEqual([{ _tabela: 'eventos.lista', _coluna: 'categoria', _asc: true, _padrao: true }]);
    // Comemorativo antes de Relacionamento; no empate, a data.
    await waitFor(() => expect(ordemNaTela())
      .toEqual(['Black Friday', 'Natal', 'Dia das Mães', 'Carnaval', 'Páscoa']));
    expect(voltar()).toBeNull();
  });
});

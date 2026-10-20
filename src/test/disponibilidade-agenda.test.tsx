// O cinza da agenda (pedido da dona, 19/10/2026): "horários que ele não tem
// disponível deixa trancado em um cinza, igual ao Teams".
//
// O que este teste guarda:
//   1. na grade de UMA pessoa ("Meus"), o que fica fora do horário livre dela
//      aparece trancado e clicar ali não abre o compromisso novo; dentro do
//      horário livre continua abrindo;
//   2. com "Todos" não há cinza nenhum;
//   3. quem não salvou horário livre não tem cinza, e aparece o selo "Sem
//      horário livre definido" com o atalho para definir;
//   4. "Minha disponibilidade" no menu da agenda abre o editor da própria pessoa.
//
// A grade é a de verdade (SemanaDaAgenda); o formulário, a baixa, o painel da
// degustação e o celular viram caixas simples.
import type { ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CrmFiltrosProvider, useCrmFiltros } from '@/contexts/CrmFiltrosContext';
import { HORA_PX } from '@/components/crm/SemanaDaAgenda';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));

const { cliente } = vi.hoisted(() => {
  const cadeia = (): unknown => new Proxy(() => {}, {
    get: (_a, prop) => (prop === 'then' ? (ok: (v: unknown) => void) => ok({ data: null, error: null }) : cadeia),
    apply: () => cadeia(),
  });
  const c: Record<string, unknown> = { from: () => cadeia(), rpc: () => cadeia() };
  c.schema = () => c;
  return { cliente: c };
});
vi.mock('@/integrations/supabase/client', () => ({
  supabase: cliente, cal: () => cliente, db: () => cliente, urlDaTelaDeSenha: () => '',
}));
vi.mock('@/lib/crm-store', () => ({ mudarStatusCompromisso: vi.fn(), salvarCompromisso: vi.fn() }));

const dados = vi.hoisted(() => ({
  usuarios: [
    { id: 'u-eu', nome: 'Rafaela Souza', perfil: 'gestor', tem_login: true },
    { id: 'u-carla', nome: 'Carla Mendes', perfil: 'vendedor', tem_login: true },
  ],
  nomes: [
    { id: 'u-eu', nome: 'Rafaela Souza', tem_login: true },
    { id: 'u-carla', nome: 'Carla Mendes', tem_login: true },
  ],
  vazio: [] as unknown[],
  escopo: {
    empresaAlvo: 'emp-1', empresaFiltro: 'emp-1', podeEditar: true, podeCriar: true,
    verTodos: false, ehMeu: true, nomeDoBuffet: () => '', isAdmin: false,
  },
  // O dono do buffet: escolhe a pessoa no cabeçalho e mexe na disponibilidade de todos.
  membro: { isMember: false, isTeamAdmin: false, loading: false },
  // A Rafaela salvou segunda a sexta, das 9h às 18h; a Carla, nada.
  disponibilidades: [{
    usuario_id: 'u-eu', empresa_id: 'emp-1', agenda_ligada: true, duracao_min: 60, intervalo_min: 0,
    horarios: [1, 2, 3, 4, 5].map((dia) => ({ dia, inicio: '09:00', fim: '18:00' })),
  }],
}));
vi.mock('@/hooks/use-membership', () => ({ useMembership: () => dados.membro }));
vi.mock('@/hooks/use-crm', () => ({
  useCrm: () => ({ empresaId: 'emp-1' }),
  useCompromissosPendentes: () => ({ data: dados.vazio, isLoading: false, error: null }),
  useCompromissos: () => ({ data: dados.vazio, isLoading: false, error: null }),
  useDegustacoes: () => ({ data: dados.vazio, isLoading: false, error: null }),
  useDegustacao: () => ({ data: null, isLoading: false, error: null }),
  useClientesDaDegustacao: () => ({ data: dados.vazio, isLoading: false, error: null }),
  useEventosOperacao: () => ({ data: dados.vazio }),
  useMeuUsuarioId: () => ({ data: 'u-eu', isLoading: false }),
  useUsuarios: () => ({ data: dados.usuarios }),
  useNomesUsuarios: () => ({ data: dados.nomes }),
}));
vi.mock('@/contexts/CrmEscopoContext', () => ({ useEscopo: () => dados.escopo }));

const banco = vi.hoisted(() => ({
  listar: vi.fn(async (_e: string) => [] as unknown[]),
  obter: vi.fn(async (_id: string) => null as unknown),
}));
vi.mock('@/lib/disponibilidade', async (original) => ({
  ...(await original<typeof import('@/lib/disponibilidade')>()),
  listarDisponibilidades: banco.listar,
  obterDisponibilidade: banco.obter,
}));

vi.mock('@/components/crm/CompromissoForm', () => ({
  default: (p: { aberto: boolean; inicial?: unknown }) =>
    (p.aberto ? <div data-testid="compromisso-form" data-inicial={JSON.stringify(p.inicial ?? null)} /> : null),
}));
vi.mock('@/components/crm/BaixaRapida', () => ({ default: () => null }));
vi.mock('@/components/crm/LigarCelularDialog', () => ({ default: () => null }));
vi.mock('@/components/crm/DegustacaoPainel', () => ({ default: () => null }));
vi.mock('@/components/crm/NovaDegustacaoDialog', () => ({ default: () => null }));

// Segunda, 19/10/2026, 12h em Brasília.
const AGORA = new Date('2026-10-19T15:00:00Z');

function Cabecalho() {
  const { filtros, acao, busca } = useCrmFiltros();
  return <header data-testid="cabecalho">{filtros}{busca}{acao}</header>;
}

async function montar() {
  const { default: AgendaPage } = await import('@/pages/crm/AgendaPage');
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Casca = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>
      <CrmFiltrosProvider><Cabecalho />{children}</CrmFiltrosProvider>
    </QueryClientProvider>
  );
  render(<AgendaPage />, { wrapper: Casca });
}

const coluna = (dia: string) => document.querySelector(`section[data-dia="${dia}"]`) as HTMLElement;
const fechadas = (dia: string) =>
  Array.from(coluna(dia).querySelectorAll('[data-fechado]')).map((e) => e.getAttribute('data-fechado'));

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  sessionStorage.setItem('crm.agenda.visao', '"semana"');
  sessionStorage.setItem('crm.agenda.modo', '"semana"');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AGORA);
  banco.listar.mockResolvedValue(dados.disponibilidades);
  banco.obter.mockResolvedValue(null);
});
afterEach(() => vi.useRealTimers());

describe('Agenda: o cinza fora do horário livre', { timeout: 60_000 }, () => {
  it('na grade da própria pessoa tranca o que está fora do horário livre e não marca ali', async () => {
    sessionStorage.setItem('crm.agenda.responsavel', '["meus"]');
    await montar();

    await waitFor(() => expect(fechadas('2026-10-19')).toEqual(['00:00-09:00', '18:00-23:59']));
    expect(banco.listar).toHaveBeenCalledWith('emp-1');
    // Sábado e domingo ficam fechados inteiros.
    expect(fechadas('2026-10-24')).toEqual(['00:00-23:59']);
    const trancado = coluna('2026-10-19').querySelector('[data-fechado="00:00-09:00"]') as HTMLElement;
    expect(trancado.getAttribute('title')).toBe('Fora do horário livre de Rafaela');

    // Clicar no cinza (no bloco ou na coluna, às 7h) não abre nada.
    fireEvent.click(trancado);
    fireEvent.click(coluna('2026-10-19'), { clientY: 7 * HORA_PX });
    expect(screen.queryByTestId('compromisso-form')).toBeNull();

    // Dentro do horário livre continua abrindo o compromisso novo, às 10h.
    fireEvent.click(coluna('2026-10-19'), { clientY: 10 * HORA_PX + 2 });
    const form = await screen.findByTestId('compromisso-form');
    expect(JSON.parse(form.getAttribute('data-inicial') ?? '{}').inicio).toBe('2026-10-19T10:00:00-03:00');
    expect(screen.queryByTestId('sem-horario-livre')).toBeNull();
  });

  it('com a equipe toda não há cinza', async () => {
    sessionStorage.setItem('crm.agenda.responsavel', '[]');
    await montar();
    await waitFor(() => expect(banco.listar).toHaveBeenCalled());
    await screen.findByTestId('grade-da-agenda');
    expect(document.querySelectorAll('[data-fechado]')).toHaveLength(0);
    expect(screen.queryByTestId('sem-horario-livre')).toBeNull();

    fireEvent.click(coluna('2026-10-19'), { clientY: 7 * HORA_PX });
    expect(await screen.findByTestId('compromisso-form')).toBeInTheDocument();
  });

  it('quem não salvou horário livre fica sem cinza, com o selo e o atalho para definir', async () => {
    sessionStorage.setItem('crm.agenda.responsavel', '["u-carla"]');
    await montar();
    expect(await screen.findByTestId('sem-horario-livre')).toHaveTextContent('Sem horário livre definido');
    expect(document.querySelectorAll('[data-fechado]')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Definir horários livres' }));
    expect(await screen.findByText('Disponibilidade de Carla Mendes')).toBeInTheDocument();
    await waitFor(() => expect(banco.obter).toHaveBeenCalledWith('u-carla'));
  });

  it('"Minha disponibilidade" no menu abre o editor da própria pessoa', async () => {
    sessionStorage.setItem('crm.agenda.responsavel', '["u-carla"]');
    await montar();
    const menu = within(screen.getByTestId('cabecalho')).getByRole('button', { name: 'Mais opções da agenda' });
    fireEvent.keyDown(menu, { key: 'Enter' });
    // A Carla está escolhida no cabeçalho: o dono também vê a dela.
    expect(await screen.findByRole('menuitem', { name: /Disponibilidade de Carla/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: /Minha disponibilidade/ }));
    expect(await screen.findByRole('dialog', { name: 'Minha disponibilidade' })).toBeInTheDocument();
    await waitFor(() => expect(banco.obter).toHaveBeenCalledWith('u-eu'));
  });
});

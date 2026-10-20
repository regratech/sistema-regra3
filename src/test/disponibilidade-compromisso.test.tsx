// "Sugerir horário livre" no formulário do compromisso (pedido da dona,
// 19/10/2026).
//
// O que este teste guarda:
//   1. com a agenda do responsável ligada, o botão pede ao banco
//      (crm_horarios_livres) os próximos 14 dias desse responsável, com a
//      duração do compromisso, e mostra só os 8 primeiros;
//   2. escolher um preenche o dia, o início e o fim, e Salvar grava esse
//      horário no fuso de Brasília;
//   3. com a agenda do responsável desligada, o botão fica desligado e o
//      title diz por quê.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));

const { clienteFalso } = vi.hoisted(() => {
  const cadeia = (): unknown => new Proxy(() => {}, {
    get: (_a, prop) => (prop === 'then' ? (ok: (v: unknown) => void) => ok({ data: null, error: null }) : cadeia),
    apply: () => cadeia(),
  });
  const c: Record<string, unknown> = { from: () => cadeia(), rpc: () => cadeia(), auth: { getUser: async () => ({ data: { user: null } }) } };
  c.schema = () => c;
  return { clienteFalso: c };
});
vi.mock('@/integrations/supabase/client', () => ({
  supabase: clienteFalso, cal: () => clienteFalso, db: () => clienteFalso, urlDaTelaDeSenha: () => '',
}));

const store = vi.hoisted(() => ({
  salvarCompromisso: vi.fn(async (p: Record<string, unknown>) => ({ id: 'novo-1', ...p })),
  mudarStatusCompromisso: vi.fn(),
  listarClientes: vi.fn(async () => []),
}));
vi.mock('@/lib/crm-store', () => store);

const dados = vi.hoisted(() => ({
  empresa: { empresaId: 'emp-1', podeEditar: true },
  escopo: { empresaAlvo: 'emp-1', empresaFiltro: 'emp-1', podeEditar: true, podeCriar: true, verTodos: false },
  leads: [{
    id: 'lead-1', empresa_id: 'emp-1', cliente_id: 'cli-1', etapa_funil: 'qualificado',
    titulo: 'Casamento da Juliana', cliente: { id: 'cli-1', nome: 'Juliana', telefone: null, origem: null },
  }],
  usuarios: [{ id: 'user-1', nome: 'Carla Souza', perfil: 'gestor', tem_login: true }, { id: 'user-2', nome: 'Rui Chef', perfil: 'membro', tem_login: true }],
  vazio: [] as unknown[],
  meu: 'user-1',
}));
vi.mock('@/hooks/use-crm', () => ({
  useCrm: () => dados.empresa,
  useLeads: () => ({ data: dados.leads }),
  useClientes: () => ({ data: dados.vazio }),
  useFornecedores: () => ({ data: dados.vazio }),
  useUsuarios: () => ({ data: dados.usuarios }),
  useNomesUsuarios: () => ({ data: dados.usuarios }),
  useFicha: () => ({ data: null, isSuccess: true }),
  useEventosOperacao: () => ({ data: dados.vazio }),
  useMeuUsuarioId: () => ({ data: dados.meu }),
  useCompromissosDoLead: () => ({ data: dados.vazio }),
  useDegustacoes: () => ({ data: dados.vazio, isLoading: false }),
  useDegustacao: () => ({ data: undefined, isLoading: false }),
  useClientesDaDegustacao: () => ({ data: dados.vazio }),
}));
vi.mock('@/contexts/CrmEscopoContext', () => ({ useEscopo: () => dados.escopo }));
vi.mock('@/components/crm/PorNaMinhaAgenda', () => ({ default: () => null }));
vi.mock('@/components/crm/NovaDegustacaoDialog', () => ({ default: () => null }));

// Só a Carla (user-1) ligou a agenda. O banco devolve nove horários livres dela.
const banco = vi.hoisted(() => ({
  listar: vi.fn(async (_e: string) => [{
    usuario_id: 'user-1', empresa_id: 'emp-1', agenda_ligada: true, duracao_min: 60, intervalo_min: 0,
    horarios: [{ dia: 3, inicio: '09:00', fim: '18:00' }],
  }, {
    usuario_id: 'user-2', empresa_id: 'emp-1', agenda_ligada: false, duracao_min: 60, intervalo_min: 0, horarios: [],
  }]),
  livres: vi.fn(async (_p: Record<string, unknown>) => Array.from({ length: 9 }, (_, i) => ({
    usuario_id: 'user-1', nome: 'Carla Souza',
    // Quarta, 21/10/2026: 9h, 9h15, 9h30… em Brasília.
    inicio: new Date(Date.UTC(2026, 9, 21, 12, 15 * i)).toISOString(),
    fim: new Date(Date.UTC(2026, 9, 21, 12, 15 * i + 15)).toISOString(),
  }))),
}));
vi.mock('@/lib/disponibilidade', async (original) => ({
  ...(await original<typeof import('@/lib/disponibilidade')>()),
  listarDisponibilidades: banco.listar,
  horariosLivres: banco.livres,
}));

import CompromissoForm from '@/components/crm/CompromissoForm';

const comCliente = (ui: ReactNode) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>,
);

const abrirNovo = (responsavel?: string) => comCliente(
  <CompromissoForm
    aberto
    onFechar={vi.fn()}
    empresaId="emp-1"
    inicial={{ lead_id: 'lead-1', inicio: '2026-10-05T14:00:00-03:00', ...(responsavel ? { responsavel_usuario_id: responsavel } : {}) }}
  />,
);

beforeEach(() => {
  vi.clearAllMocks();
  // Segunda, 19/10/2026, 12h em Brasília. Só o relógio é de mentira.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-19T15:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('CompromissoForm: sugerir horário livre', { timeout: 60_000 }, () => {
  it('lista os 8 primeiros horários livres do responsável e preenche o dia, o início e o fim', async () => {
    abrirNovo();
    const botao = await screen.findByRole('button', { name: /Sugerir horário livre/ });
    await waitFor(() => expect(botao).toBeEnabled());

    fireEvent.click(botao);
    const opcoes = await screen.findAllByRole('option', { name: /qua 21\/10/ });
    expect(opcoes).toHaveLength(8);
    expect(banco.livres).toHaveBeenCalledWith({
      empresaId: 'emp-1', de: '2026-10-19', ate: '2026-11-02', duracaoMin: 15, usuarios: ['user-1'],
    });
    expect(opcoes[0]).toHaveTextContent('qua 21/10 · 9h às 9h15');

    fireEvent.click(opcoes[1]);
    expect(screen.getByLabelText(/^Início \*/)).toHaveValue('09:15');
    expect(screen.getByLabelText(/^Fim \*/)).toHaveValue('09:30');

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Salvar' })); });
    await waitFor(() => expect(store.salvarCompromisso).toHaveBeenCalled());
    expect(store.salvarCompromisso.mock.calls[0][0]).toMatchObject({
      inicio: '2026-10-21T09:15:00-03:00',
      fim: '2026-10-21T09:30:00-03:00',
      responsavel_usuario_id: 'user-1',
    });
  });

  it('com a agenda do responsável desligada, o botão fica desligado e diz por quê', async () => {
    abrirNovo('user-2');
    const botao = await screen.findByRole('button', { name: /Sugerir horário livre/ });
    await waitFor(() => expect(banco.listar).toHaveBeenCalledWith('emp-1'));
    await waitFor(() => expect(botao.closest('span')?.getAttribute('title')).toMatch(/A agenda de Rui não está ligada/));
    expect(botao).toBeDisabled();
    expect(banco.livres).not.toHaveBeenCalled();
  });
});

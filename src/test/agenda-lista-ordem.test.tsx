// A Lista da agenda ordena pelo cabeçalho (pedido do dono, 06/10/2026:
// "filtro de ordenação em todas as tabelas, tanto para adm quanto para os
// usuários"). A escolha mora no banco (crm.agenda-lista): a do usuário, senão
// a que o admin escolheu para todos, senão a de antes (pela hora). A coluna
// "Buffet", que só aparece para o admin fora do próprio buffet, não manda na
// tela de quem não a vê.
//
// Mesma casca do agenda-hoje.test.tsx: o store e os hooks do CRM trocados, e o
// banco reduzido à tabela das ordens.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Compromisso } from '@/lib/agenda';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));

// O RLS devolveria só a linha de quem está logado e a do admin.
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

vi.mock('@/lib/crm-store', () => ({ mudarStatusCompromisso: vi.fn(), salvarCompromisso: vi.fn() }));

// Listas CONSTANTES: array novo a cada render faria os useMemo girarem à toa.
const dados = vi.hoisted(() => ({
  periodo: [] as unknown[],
  vazio: [] as unknown[],
  usuarios: [
    { id: 'u-eu', nome: 'Rafaela Souza', perfil: 'gestor', tem_login: true },
    { id: 'u-carla', nome: 'Carla Mendes', perfil: 'vendedor', tem_login: true },
  ],
  nomes: [
    { id: 'u-eu', nome: 'Rafaela Souza', tem_login: true },
    { id: 'u-carla', nome: 'Carla Mendes', tem_login: true },
  ],
  empresa: { empresaId: 'emp-1' },
  escopo: {
    empresaAlvo: 'emp-1', empresaFiltro: 'emp-1', podeEditar: true, podeCriar: true,
    verTodos: false, ehMeu: true, nomeDoBuffet: (id: string) => (id === 'emp-2' ? 'Buffet Aurora' : 'Buffet Brisa'),
  },
}));
vi.mock('@/hooks/use-crm', () => ({
  useCrm: () => dados.empresa,
  useCompromissosPendentes: () => ({ data: dados.vazio, isLoading: false, error: null }),
  useCompromissos: () => ({ data: dados.periodo, isLoading: false, error: null }),
  useDegustacoes: () => ({ data: dados.vazio, isLoading: false, error: null }),
  useDegustacao: () => ({ data: null, isLoading: false, error: null }),
  useClientesDaDegustacao: () => ({ data: dados.vazio, isLoading: false, error: null }),
  useEventosOperacao: () => ({ data: dados.vazio }),
  useMeuUsuarioId: () => ({ data: 'u-eu', isLoading: false }),
  useUsuarios: () => ({ data: dados.usuarios }),
  useNomesUsuarios: () => ({ data: dados.nomes }),
}));
vi.mock('@/contexts/CrmEscopoContext', () => ({ useEscopo: () => dados.escopo }));
vi.mock('@/components/crm/CompromissoForm', () => ({ default: () => null }));
vi.mock('@/components/crm/BaixaRapida', () => ({ default: () => null }));
vi.mock('@/components/crm/SemanaDaAgenda', () => ({ default: () => null }));
vi.mock('@/components/crm/MesDaAgenda', () => ({ default: () => null }));
vi.mock('@/components/crm/LigarCelularDialog', () => ({ default: () => null }));
vi.mock('@/components/crm/DegustacaoPainel', () => ({ default: () => null }));
vi.mock('@/components/crm/NovaDegustacaoDialog', () => ({ default: () => null }));

const compromisso = (p: Partial<Compromisso> & { id: string; inicio: string; nome: string }): Compromisso => {
  const { nome, ...resto } = p;
  return {
    empresa_id: 'emp-1', fim: p.inicio, tipo: 'reuniao', meio: 'presencial_buffet', motivo: null, local: null,
    lead_id: null, cliente_id: 'cli', fornecedor_id: null, responsavel_usuario_id: 'u-eu',
    participantes_usuario_ids: [], pessoas_cliente: null, quem_decide: null, decisor_vem: null, restricoes: [],
    cozinha_precisa: false, cozinha_o_que: null, cozinha_pessoas: null, pacote: null, degustacao_id: null,
    origem: 'equipe', status: 'confirmado', confirmado_em: null, confirmado_por: null, resultado: null,
    classificacao: null, baixa_em: null, baixa_por: null, anterior_id: null, proximo_id: null,
    follow_up_seq: null, rascunho: null, sequencia: 0, cancelado_em: null, criado_por: null,
    criado_em: '2026-09-20T12:00:00Z', atualizado_em: '2026-09-20T12:00:00Z',
    cliente: { nome }, fornecedor: null, lead: null,
    ...resto,
  };
};

// Pela hora (como o banco manda): Bruno, Ana, Clara.
const LISTA: Compromisso[] = [
  compromisso({ id: 'b', nome: 'Bruno Lima', inicio: '2026-10-07T13:00:00Z', status: 'realizado', empresa_id: 'emp-2' }),
  compromisso({ id: 'a', nome: 'Ana Prado', inicio: '2026-10-08T13:00:00Z', status: 'solicitado', responsavel_usuario_id: 'u-carla' }),
  compromisso({ id: 'c', nome: 'Clara Reis', inicio: '2026-10-09T13:00:00Z', status: 'cancelado', empresa_id: 'emp-2' }),
];

async function montar() {
  const { default: AgendaPage } = await import('@/pages/crm/AgendaPage');
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><AgendaPage /></QueryClientProvider>);
  return qc;
}

/** Espera a ordem guardada chegar do banco (antes dela tudo é a do sistema). */
const leuAOrdem = (qc: QueryClient) =>
  waitFor(() => expect(qc.getQueryState(['ordem-tabela', 'crm.agenda-lista'])?.status).toBe('success'));

/** Os ids na ordem da TABELA do computador (os cartões do celular repetem a mesma ordem). */
const ordemNaTabela = () =>
  Array.from(document.querySelectorAll('tbody tr[data-compromisso]')).map((tr) => tr.getAttribute('data-compromisso'));
const ordemNosCartoes = () =>
  Array.from(document.querySelectorAll('li[data-compromisso]')).map((li) => li.getAttribute('data-compromisso'));
const cabecalho = (nome: string) => within(document.querySelector('thead') as HTMLElement)
  .getByRole('button', { name: new RegExp(`^${nome}`) });
const salvou = () => banco.rpc.mock.calls.filter(([nome]) => nome === 'salvar_ordem_tabela').map(([, args]) => args);
const voltar = () => screen.queryAllByRole('button', { name: 'Voltar à ordem padrão' });

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-06T15:00:00Z'));
  sessionStorage.setItem('crm.agenda.visao', '"lista"');
  sessionStorage.setItem('crm.agenda.responsavel', '[]');
  // Período vazio traz tudo.
  sessionStorage.setItem('crm.agenda.lista.periodo', JSON.stringify({ de: '', ate: '' }));
  banco.ordens = [];
  papel.admin = false;
  dados.periodo = LISTA;
  dados.escopo = { ...dados.escopo, ehMeu: true };
});
afterEach(() => vi.useRealTimers());

describe('Agenda, Lista: a ordem', { timeout: 20_000 }, () => {
  it('sem ninguém ter escolhido, fica pela hora, e o cabeçalho ordena e inverte', async () => {
    await montar();
    await waitFor(() => expect(ordemNaTabela()).toEqual(['b', 'a', 'c']));
    fireEvent.click(cabecalho('Com quem'));
    await waitFor(() => expect(ordemNaTabela()).toEqual(['a', 'b', 'c']));
    fireEvent.click(cabecalho('Com quem'));
    await waitFor(() => expect(ordemNaTabela()).toEqual(['c', 'b', 'a']));
    // Os cartões do celular seguem a mesma ordem.
    await waitFor(() => expect(ordemNosCartoes()).toEqual(['c', 'b', 'a']));
  });

  it('o status segue o ciclo do compromisso, não o alfabeto', async () => {
    await montar();
    fireEvent.click(cabecalho('Status'));
    // Solicitado, realizado, cancelado.
    await waitFor(() => expect(ordemNaTabela()).toEqual(['a', 'b', 'c']));
  });

  it('vale o padrão do admin para quem não escolheu, sem o "Voltar à ordem padrão"', async () => {
    banco.ordens = [{ tabela: 'crm.agenda-lista', user_id: null, coluna: 'responsavel', asc: true }];
    await montar();
    // Carla antes de Rafaela; no empate, pela hora.
    await waitFor(() => expect(ordemNaTabela()).toEqual(['a', 'b', 'c']));
    expect(voltar()).toHaveLength(0);
  });

  it('o clique do usuário grava a dele; voltar apaga e devolve a do admin', async () => {
    banco.ordens = [{ tabela: 'crm.agenda-lista', user_id: null, coluna: 'responsavel', asc: true }];
    await montar();
    await waitFor(() => expect(ordemNaTabela()).toEqual(['a', 'b', 'c']));
    fireEvent.click(cabecalho('Quando'));
    await waitFor(() => expect(ordemNaTabela()).toEqual(['b', 'a', 'c']));
    await waitFor(() => expect(salvou()).toEqual([
      { _tabela: 'crm.agenda-lista', _coluna: 'quando', _asc: true, _padrao: false },
    ]));
    // Um na tabela e um junto do "Ordenar" do celular.
    await waitFor(() => expect(voltar().length).toBeGreaterThan(0));
    fireEvent.click(voltar()[0]);
    expect(banco.rpc).toHaveBeenCalledWith('limpar_ordem_tabela', { _tabela: 'crm.agenda-lista' });
    await waitFor(() => expect(ordemNaTabela()).toEqual(['a', 'b', 'c']));
    expect(voltar()).toHaveLength(0);
  });

  it('o admin clicando grava o padrão de todos', async () => {
    papel.admin = true;
    await montar();
    fireEvent.click(cabecalho('Tipo'));
    await waitFor(() => expect(salvou()).toEqual([
      { _tabela: 'crm.agenda-lista', _coluna: 'tipo', _asc: true, _padrao: true },
    ]));
    expect(voltar()).toHaveLength(0);
  });

  it('o padrão pela coluna "Buffet" não vale para quem não a vê', async () => {
    banco.ordens = [{ tabela: 'crm.agenda-lista', user_id: null, coluna: 'buffet', asc: true }];
    await leuAOrdem(await montar());
    // No próprio buffet não há a coluna: fica pela hora.
    expect(screen.queryByRole('button', { name: /^Buffet/ })).toBeNull();
    await waitFor(() => expect(ordemNaTabela()).toEqual(['b', 'a', 'c']));
  });

  it('o admin vendo vários buffets tem a coluna "Buffet" e o padrão por ela vale', async () => {
    banco.ordens = [{ tabela: 'crm.agenda-lista', user_id: null, coluna: 'buffet', asc: true }];
    dados.escopo = { ...dados.escopo, ehMeu: false };
    papel.admin = true;
    await montar();
    // Aurora (emp-2: Bruno e Clara, pela hora) antes de Brisa (emp-1: Ana).
    await waitFor(() => expect(ordemNaTabela()).toEqual(['b', 'c', 'a']));
  });

  it('no celular o "Ordenar" oferece as mesmas colunas da tabela', async () => {
    await montar();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Ordenar' }), { key: 'Enter' });
    const menu = await screen.findByRole('menu');
    expect(within(menu).getAllByRole('menuitem').map((m) => m.textContent))
      .toEqual(['Quando', 'Tipo', 'Com quem', 'Negócio', 'Responsável', 'Status']);
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Status' }));
    await waitFor(() => expect(ordemNosCartoes()).toEqual(['a', 'b', 'c']));
  });
});

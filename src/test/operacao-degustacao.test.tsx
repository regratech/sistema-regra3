// A operação da degustação, do lado de Operações e do Financeiro.
//
// A degustação nasce na agenda comercial e abre UMA operação (tipo
// degustacao_coletiva ou degustacao_individual) sem cliente, sem valor e sem
// negócio. O que se prova aqui:
//   - a regra de "é degustação" decide pela chave do tipo;
//   - o "A faturar" (bandeja e selo) não conta a degustação;
//   - o cartão da lista não mostra venda, e mostra a hora e "3 de 8 clientes";
//   - o detalhe esconde o financeiro e o "Aplicar ações padrão", mostra os
//     clientes da agenda e passa o pacote do tipo para as colunas (Função);
//   - a criação não oferece os tipos de degustação, e o admin não os edita em
//     "Editar ações de eventos".
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { ColunaPersonalizada } from '@/lib/colunas-store';
import type { Compromisso, Degustacao } from '@/lib/agenda';
import type { Operacao, OperacaoAcao, OperacaoTipo } from '@/lib/operacoes-store';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({}), db: () => ({}) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/acoes-ao-vivo', () => ({ marcarDigitacao: vi.fn() }));

let admin = false;
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: admin, loading: false }) }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'dono', email: 'buffet@teste.com', user_metadata: { nome: 'Dona' } } }),
}));
vi.mock('@/hooks/use-membership', () => ({
  useMembership: () => ({
    isMember: false, canEdit: true, isEditor: false, isTeamAdmin: false,
    name: 'Dona', ownerId: null, loading: false,
  }),
}));
vi.mock('@/hooks/use-operacoes-escopo', () => ({
  useOperacoesEscopo: () => ({
    isAdmin: false, buffetId: 'dono', owners: [], adminUserId: null, setAdminUserId: vi.fn(), esperando: false,
  }),
}));
// Funcionalidades liberadas: o CRM decide o link para a agenda.
let liberadas = new Set<string>(['operacoes', 'financeiro', 'crm']);
vi.mock('@/hooks/use-acesso', () => ({ useAcesso: () => ({ pode: (k: string) => liberadas.has(k) }) }));

// O seletor de tipo vira uma lista de rótulos: é o que cada tela OFERECE.
vi.mock('@/components/operacoes/TipoPicker', () => ({
  default: ({ tipos }: { tipos: Array<{ key: string; label: string }> }) => (
    <div data-testid="tipo-picker">{tipos.map((x) => x.label).join('|')}</div>
  ),
}));
vi.mock('@/components/ColunasPersonalizadasDialog', () => ({ default: () => null }));
vi.mock('@/components/financeiro/FinanceiroDaOperacao', () => ({
  default: () => <div data-testid="financeiro-da-operacao" />,
}));
vi.mock('@/components/financeiro/ReceitaFormDialog', () => ({ default: () => null }));
const getReceitaDaOperacao = vi.fn(async (_id: string) => null);
vi.mock('@/lib/financeiro-store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/financeiro-store')>()),
  getReceitaDaOperacao: (id: string) => getReceitaDaOperacao(id),
}));
vi.mock('@/components/operacoes/DoFunilDialog', () => ({ default: () => null }));

// ── Dados ─────────────────────────────────────────────────────────────────

const TIPOS: OperacaoTipo[] = [
  { key: 'social', label: 'Social', color: '#C8912E', sort_order: 10, active: true, pacote_categoria: null, pacote_subcategoria: null },
  { key: 'degustacao_individual', label: 'Degustação individual', color: '#8A6420', sort_order: 90, active: true, pacote_categoria: 'relacionamento', pacote_subcategoria: 'Degustação individual' },
  { key: 'degustacao_coletiva', label: 'Degustação coletiva', color: '#8C5638', sort_order: 91, active: true, pacote_categoria: 'relacionamento', pacote_subcategoria: 'Degustação coletiva' },
];

const OP_BASE = {
  user_id: 'dono', cliente_id: null, cliente_nome: '', lead_id: null, titulo_negocio: '',
  convidados: null, valor_proposta: null, local_evento: '', responsavel_usuario_id: null,
  responsible: '', notes: '', created_at: '2026-09-28T12:00:00Z', updated_at: '2026-09-28T12:00:00Z',
};
// A operação que o banco abre para a coletiva: sem cliente, valor nem negócio.
const OP_COLETIVA: Operacao = {
  ...OP_BASE, id: 'op-dg', name: 'Degustação coletiva · 03/10 14h', event_date: '2026-10-03',
  tipo_key: 'degustacao_coletiva', local_evento: 'Salão principal',
};
const OP_CASAMENTO: Operacao = {
  ...OP_BASE, id: 'op-cas', name: 'Casamento Ana e Pedro', event_date: '2026-11-20', tipo_key: 'social',
  cliente_id: 'cli-ana', cliente_nome: 'Ana Souza', lead_id: 'lead-ana', titulo_negocio: 'Casamento no salão',
  convidados: 150, valor_proposta: 25000,
};

// Sábado, 03/10/2026, das 14h às 16h em Brasília (17h a 19h em UTC).
const DEGUSTACAO: Degustacao = {
  id: 'dg1', empresa_id: 'emp', tipo: 'degustacao_coletiva',
  inicio: '2026-10-03T17:00:00Z', fim: '2026-10-03T19:00:00Z', meio: 'presencial_buffet',
  local: 'Salão principal', responsavel_usuario_id: 'u-carla', participantes_usuario_ids: [],
  vagas: 8, status: 'ativa', cancelado_em: null, observacoes: null, sequencia: 0, operacao_id: 'op-dg',
  criado_por: null, criado_em: '2026-09-28T12:00:00Z', atualizado_em: '2026-09-28T12:00:00Z',
  inscritos: 3, confirmados: 2, pedidos: 1,
};

const cliente = (id: string, nome: string, titulo: string, status: Compromisso['status']) => ({
  id, status, cliente_id: `cli-${id}`, cliente: { nome }, fornecedor: null,
  lead: { titulo, etapa_funil: 'visita' }, lead_id: `lead-${id}`, degustacao_id: 'dg1',
  tipo: 'degustacao_coletiva',
}) as unknown as Compromisso;

// Chegaram nesta ordem; o cancelado vai para o fim da lista na tela.
const CLIENTES = [
  cliente('c0', 'Rita Alves', 'Casamento Rita', 'cancelado'),
  cliente('c1', 'Maria Lima', 'Aniversário de 15 anos', 'confirmado'),
  cliente('c2', 'João Prado', 'Bodas de prata', 'confirmado'),
  cliente('c3', 'Lia Couto', 'Formatura', 'solicitado'),
];

const acao = (over: Partial<OperacaoAcao>): OperacaoAcao => ({
  id: 'a1', operacao_id: 'op-dg', user_id: 'dono', bloco: 'Preparação', what_to_do: 'Separar as louças',
  days_to_delivery: 2, delivery_date: '2026-10-01', status: 'Pendente', responsavel_usuario_id: null,
  responsible: '', campos_extras: {}, notes: '', sort_order: 10, is_user_created: false,
  editable: false, hideable: false, hidden: false, ...over,
});

const nativa = (chave: string, label: string): ColunaPersonalizada => ({
  id: `sys-${chave}`, label, tipo: 'sistema', opcoes: [], escopo: 'ambos', etapas: [],
  sort_order: 0, active: true, sistema: true, chave: chave as ColunaPersonalizada['chave'],
  suggested_event_id: null, operacao_tipo_key: null, pacote_categoria: null,
  pacote_subcategoria: null, evento_id: null, todas_etapas: false,
});
// As colunas do pacote passaram a valer nos dois módulos (escopo 'ambos').
const doPacote = (id: string, label: string, subcategoria: string): ColunaPersonalizada => ({
  ...nativa('x', label), id, tipo: 'texto', sistema: false, chave: null, escopo: 'ambos',
  pacote_categoria: 'relacionamento', pacote_subcategoria: subcategoria, todas_etapas: true,
});
const FUNCAO = doPacote('col-funcao', 'Função', 'Degustação coletiva');
const SO_DA_INDIVIDUAL = doPacote('col-individual', 'Só da individual', 'Degustação individual');

// ── Store ─────────────────────────────────────────────────────────────────

let operacao: Operacao = OP_COLETIVA;
let operacoes: Operacao[] = [];
let degustacoesDaLista: Degustacao[] = [];
let daAgenda: { degustacao: Degustacao; clientes: Compromisso[]; responsavel: string } | null = null;
let acoes: OperacaoAcao[] = [];

const degustacoesDasOperacoes = vi.fn(async (_ids: string[]) => degustacoesDaLista);
const degustacaoDaOperacao = vi.fn(async (_id: string) => daAgenda);
const updateOperacao = vi.fn(async (_id: string, _p: Record<string, unknown>) => operacao);
const getTemplates = vi.fn(async (_k: string) => []);

vi.mock('@/lib/operacoes-store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/operacoes-store')>()),
  getTipos: vi.fn(async () => TIPOS),
  getOperacoes: vi.fn(async () => operacoes),
  getOperacao: vi.fn(async () => operacao),
  getTodasAcoes: vi.fn(async () => []),
  getAcoesDaOperacao: vi.fn(async () => acoes),
  empresaDoDono: vi.fn(async () => 'emp'),
  negociosFechados: vi.fn(async () => []),
  getEquipeDoBuffet: vi.fn(async () => []),
  meuUsuarioId: vi.fn(async () => 'u-dona'),
  deleteOperacao: vi.fn(async () => {}),
  updateOperacao: (id: string, p: Record<string, unknown>) => updateOperacao(id, p),
  degustacoesDasOperacoes: (ids: string[]) => degustacoesDasOperacoes(ids),
  degustacaoDaOperacao: (id: string) => degustacaoDaOperacao(id),
  getTemplates: (k: string) => getTemplates(k),
  getTemplateCountsPorTipo: vi.fn(async () => ({})),
}));

vi.mock('@/lib/colunas-store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/colunas-store')>()),
  listarColunas: vi.fn(async () => [
    nativa('what_to_do', 'O que fazer'), nativa('responsavel', 'Responsável'), nativa('dias', 'Dias'),
    nativa('data', 'Entrega'), nativa('status', 'Status'), FUNCAO, SO_DA_INDIVIDUAL,
  ]),
}));

import {
  ehOperacaoDeDegustacao, ehTipoDeDegustacao, operacoesAFaturar, contextoDasColunasDaOperacao,
  clientesDaDegustacaoFalados, horaDaDegustacao,
} from '@/lib/operacoes-store';
import { colunasDaEtapa } from '@/lib/colunas-store';
import OperacoesPage from '@/pages/OperacoesPage';
import OperacaoDetalhePage from '@/pages/OperacaoDetalhePage';
import OperacaoFormDialog from '@/components/operacoes/OperacaoFormDialog';
import EditarAcoesEventosPage from '@/pages/EditarAcoesEventosPage';
import AFaturarDialog from '@/components/financeiro/AFaturarDialog';

const comClient = (ui: ReactNode, rota = '/', caminho = '/') => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[rota]}>
        <Routes><Route path={caminho} element={ui} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  admin = false;
  liberadas = new Set(['operacoes', 'financeiro', 'crm']);
  operacao = OP_COLETIVA;
  operacoes = [OP_COLETIVA, OP_CASAMENTO];
  degustacoesDaLista = [DEGUSTACAO];
  daAgenda = { degustacao: DEGUSTACAO, clientes: CLIENTES, responsavel: 'Carla Souza' };
  acoes = [acao({ campos_extras: { 'col-funcao': 'Cozinha' } })];
  try { localStorage.clear(); } catch { /* sem armazenamento, sem estado velho */ }
});

// ── Regras puras ──────────────────────────────────────────────────────────

describe('é degustação pela chave do tipo', () => {
  it('as duas chaves da agenda são degustação; o resto, não', () => {
    expect(ehTipoDeDegustacao('degustacao_coletiva')).toBe(true);
    expect(ehTipoDeDegustacao('degustacao_individual')).toBe(true);
    expect(ehTipoDeDegustacao('social')).toBe(false);
    // O slug de um tipo criado à mão com o mesmo nome não vira degustação.
    expect(ehTipoDeDegustacao('degustacao-coletiva')).toBe(false);
    expect(ehTipoDeDegustacao(null)).toBe(false);
    expect(ehOperacaoDeDegustacao(OP_COLETIVA)).toBe(true);
    expect(ehOperacaoDeDegustacao(OP_CASAMENTO)).toBe(false);
    expect(ehOperacaoDeDegustacao(undefined)).toBe(false);
  });

  it('a hora e os clientes falados', () => {
    expect(horaDaDegustacao(DEGUSTACAO)).toBe('14h');
    expect(horaDaDegustacao(DEGUSTACAO, true)).toBe('14h às 16h');
    expect(clientesDaDegustacaoFalados(DEGUSTACAO)).toBe('3 de 8 clientes');
    expect(clientesDaDegustacaoFalados({ inscritos: 1, vagas: 1 })).toBe('1 de 1 cliente');
  });
});

describe('o "A faturar" ignora a degustação', () => {
  it('degustação sem receita não entra nem conta; o evento vendido sim', () => {
    const lista = operacoesAFaturar([OP_COLETIVA, OP_CASAMENTO], []);
    expect(lista.map((o) => o.id)).toEqual(['op-cas']);
    // Faturado, o evento sai; a degustação continua fora.
    expect(operacoesAFaturar([OP_COLETIVA, OP_CASAMENTO], [{ operacao_id: 'op-cas' }])).toEqual([]);
  });

  it('a bandeja não mostra a operação de degustação', () => {
    comClient(
      <AFaturarDialog open onOpenChange={() => {}} operacoes={[OP_COLETIVA, OP_CASAMENTO]}
        acoes={[]} receitas={[]} onEscolher={() => {}} />,
    );
    expect(screen.getByText('Casamento Ana e Pedro')).toBeInTheDocument();
    expect(screen.queryByText('Degustação coletiva · 03/10 14h')).toBeNull();
  });

  it('só com degustação, a bandeja fica vazia', () => {
    comClient(
      <AFaturarDialog open onOpenChange={() => {}} operacoes={[OP_COLETIVA]}
        acoes={[]} receitas={[]} onEscolher={() => {}} />,
    );
    expect(screen.getByText('Nenhum evento esperando')).toBeInTheDocument();
  });
});

describe('a faixa do financeiro dentro da operação', () => {
  it('degustação sem faturamento não vira "ainda não foi faturado"; o evento vendido vira', async () => {
    // O componente de verdade (no resto do arquivo ele é um marcador).
    const { default: FinanceiroDaOperacao } = await vi.importActual<
      typeof import('@/components/financeiro/FinanceiroDaOperacao')
    >('@/components/financeiro/FinanceiroDaOperacao');
    comClient(
      <>
        <div data-testid="da-degustacao">
          <FinanceiroDaOperacao operacaoId="op-dg" eventDate="2026-10-03" tipoKey="degustacao_coletiva" />
        </div>
        <div data-testid="do-casamento">
          <FinanceiroDaOperacao operacaoId="op-cas" eventDate="2026-11-20" tipoKey="social" />
        </div>
      </>,
    );
    expect(await within(screen.getByTestId('do-casamento')).findByText('Este evento ainda não foi faturado.'))
      .toBeInTheDocument();
    await waitFor(() => expect(getReceitaDaOperacao).toHaveBeenCalledWith('op-dg'));
    expect(screen.getByTestId('da-degustacao')).toBeEmptyDOMElement();
  });
});

describe('as colunas do pacote no checklist da degustação', () => {
  it('o contexto leva o pacote do tipo; sem tipo carregado, só a chave', () => {
    expect(contextoDasColunasDaOperacao('degustacao_coletiva', TIPOS[2])).toEqual({
      tipoKey: 'degustacao_coletiva', categoria: 'relacionamento', subcategoria: 'Degustação coletiva',
    });
    expect(contextoDasColunasDaOperacao('social', null)).toEqual({ tipoKey: 'social', categoria: null, subcategoria: null });
  });

  it('Função aparece na coletiva e em nenhum outro tipo', () => {
    const colunas = [FUNCAO, SO_DA_INDIVIDUAL];
    const nomes = (tipo: OperacaoTipo | null, key: string) =>
      colunasDaEtapa(colunas, 'operacao', 'Preparação', contextoDasColunasDaOperacao(key, tipo)).map((c) => c.label);
    expect(nomes(TIPOS[2], 'degustacao_coletiva')).toEqual(['Função']);
    expect(nomes(TIPOS[1], 'degustacao_individual')).toEqual(['Só da individual']);
    expect(nomes(TIPOS[0], 'social')).toEqual([]);
  });
});

// ── A lista de Operações ──────────────────────────────────────────────────

const cartaoDe = async (nome: string) => {
  const titulo = await screen.findByText(nome);
  return titulo.closest('div.glass') as HTMLElement;
};

describe('o cartão da degustação na lista', () => {
  it('sem venda, com a hora e os clientes da agenda', async () => {
    comClient(<OperacoesPage />);
    const dg = await cartaoDe('Degustação coletiva · 03/10 14h');
    expect(await within(dg).findByText('3 de 8 clientes')).toBeInTheDocument();
    expect(within(dg).getByText('03/10/2026 · 14h')).toBeInTheDocument();
    expect(within(dg).queryByText(/R\$/)).toBeNull();
    // Sem o Editar (o formulário é de evento vendido); o Excluir fica.
    expect(within(dg).queryByText('Editar')).toBeNull();
    expect(within(dg).getByText('Excluir')).toBeInTheDocument();
    // Só a operação de degustação vai buscar a degustação.
    expect(degustacoesDasOperacoes).toHaveBeenCalledWith(['op-dg']);

    // O evento vendido segue como sempre.
    const cas = await cartaoDe('Casamento Ana e Pedro');
    expect(within(cas).getByText(/25\.000,00/)).toBeInTheDocument();
    expect(within(cas).getByText('Ana Souza')).toBeInTheDocument();
    expect(within(cas).getByText('Editar')).toBeInTheDocument();
  });

  it('sem os dados da agenda (sem CRM), o cartão fica com o tipo e a data', async () => {
    degustacoesDaLista = [];
    comClient(<OperacoesPage />);
    const dg = await cartaoDe('Degustação coletiva · 03/10 14h');
    await waitFor(() => expect(degustacoesDasOperacoes).toHaveBeenCalled());
    expect(within(dg).getByText('03/10/2026')).toBeInTheDocument();
    expect(within(dg).getByText('Degustação coletiva')).toBeInTheDocument();
    expect(within(dg).queryByText(/clientes/)).toBeNull();
  });

  it('excluir a degustação avisa que os clientes ficam na agenda', async () => {
    comClient(<OperacoesPage />);
    const dg = await cartaoDe('Degustação coletiva · 03/10 14h');
    fireEvent.click(within(dg).getByText('Excluir'));
    expect(await screen.findByText(/Os clientes continuam na agenda, mas a degustação fica sem checklist/)).toBeInTheDocument();
    expect(screen.getByText(/painel da degustação na Agenda comercial/)).toBeInTheDocument();
    expect(screen.queryByText(/faturamento vinculado/)).toBeNull();
  });
});

// ── O detalhe da operação ─────────────────────────────────────────────────

const abrirDetalhe = (id: string) =>
  comClient(<OperacaoDetalhePage />, `/operacoes/${id}`, '/operacoes/:id');

describe('o detalhe da degustação', () => {
  it('mostra a ficha da agenda e esconde o financeiro', async () => {
    abrirDetalhe('op-dg');
    const ficha = await screen.findByLabelText('Ficha da degustação');
    expect(await within(ficha).findByText('Responsável: Carla Souza')).toBeInTheDocument();
    expect(within(ficha).getByText('3 de 8 vagas')).toBeInTheDocument();
    expect(within(ficha).getByText('sáb 03/10/2026 · 14h às 16h')).toBeInTheDocument();
    expect(within(ficha).getByText('Salão principal')).toBeInTheDocument();

    // Os clientes: nome, negócio e status, com o cancelado no fim.
    const nomes = within(ficha).getAllByRole('listitem').map((li) => li.querySelector('a, span span')?.textContent);
    expect(nomes).toEqual(['Maria Lima', 'João Prado', 'Lia Couto', 'Rita Alves']);
    expect(within(ficha).getByText('Aniversário de 15 anos')).toBeInTheDocument();
    expect(within(ficha).getAllByText('Confirmado')).toHaveLength(2);
    expect(within(ficha).getByText('Solicitado')).toBeInTheDocument();
    expect(within(ficha).getByText('Cancelado')).toBeInTheDocument();

    // Onde se muda: a agenda, no dia da degustação.
    expect(within(ficha).getByRole('link', { name: /Ver na agenda/ })).toHaveAttribute('href', '/comercial/agenda?dia=2026-10-03');

    // Nada de dinheiro, de "Aplicar ações padrão" nem do lápis do formulário.
    expect(screen.queryByTestId('financeiro-da-operacao')).toBeNull();
    expect(screen.queryByTitle('Aplicar ações padrão')).toBeNull();
    expect(screen.queryByTitle('Editar operação')).toBeNull();
    expect(screen.queryByText(/R\$/)).toBeNull();
    expect(degustacaoDaOperacao).toHaveBeenCalledWith('op-dg');
  });

  it('o checklist ganha as colunas do pacote do tipo (Função), e só as dele', async () => {
    abrirDetalhe('op-dg');
    expect((await screen.findAllByText('Função')).length).toBeGreaterThan(0);
    expect(screen.getAllByDisplayValue('Cozinha').length).toBeGreaterThan(0);
    expect(screen.queryByText('Só da individual')).toBeNull();
  });

  it('sem os dados da agenda, a ficha fica com o que a operação sabe', async () => {
    daAgenda = null;
    liberadas = new Set(['operacoes']);
    abrirDetalhe('op-dg');
    const ficha = await screen.findByLabelText('Ficha da degustação');
    await waitFor(() => expect(degustacaoDaOperacao).toHaveBeenCalled());
    expect(within(ficha).getByText('sáb 03/10/2026')).toBeInTheDocument();
    expect(within(ficha).getByText('Salão principal')).toBeInTheDocument();
    expect(within(ficha).queryByText('Clientes')).toBeNull();
    expect(within(ficha).queryByRole('link', { name: /Ver na agenda/ })).toBeNull();
  });
});

describe('o detalhe do evento vendido continua igual', () => {
  it('com o financeiro, o "Aplicar ações padrão" e sem as colunas do pacote', async () => {
    operacao = OP_CASAMENTO;
    acoes = [acao({ operacao_id: 'op-cas' })];
    abrirDetalhe('op-cas');
    expect(await screen.findByTestId('financeiro-da-operacao')).toBeInTheDocument();
    expect(screen.getByTitle('Aplicar ações padrão')).toBeInTheDocument();
    expect(screen.getByTitle('Editar operação')).toBeInTheDocument();
    expect(screen.queryByLabelText('Ficha da degustação')).toBeNull();
    await screen.findAllByText('O que fazer');
    expect(screen.queryByText('Função')).toBeNull();
    expect(degustacaoDaOperacao).not.toHaveBeenCalled();
  });
});

// ── Formulário e padrão do admin ──────────────────────────────────────────

describe('o formulário não cria degustação', () => {
  it('os tipos de degustação ficam fora do seletor da criação', async () => {
    comClient(<OperacaoFormDialog open onOpenChange={() => {}} operacao={null} buffetId="dono" />);
    await waitFor(() => expect(screen.getByTestId('tipo-picker').textContent).toBe('Social'));
  });

  it('editando uma degustação: sem cliente nem venda, e grava só o da execução', async () => {
    comClient(<OperacaoFormDialog open onOpenChange={() => {}} operacao={OP_COLETIVA} />);
    expect(await screen.findByText('03/10/2026')).toBeInTheDocument();
    expect(screen.queryByText('Cliente *')).toBeNull();
    expect(screen.queryByText('Valor da proposta (R$)')).toBeNull();
    expect(screen.queryByText('Quantidade de convidados')).toBeNull();
    fireEvent.click(screen.getByText('Salvar alterações'));
    await waitFor(() => expect(updateOperacao).toHaveBeenCalled());
    const [id, patch] = updateOperacao.mock.calls[0];
    expect(id).toBe('op-dg');
    expect(Object.keys(patch).sort()).toEqual(['local_evento', 'name', 'notes', 'responsavel_usuario_id']);
  });
});

describe('Editar ações de eventos (admin)', () => {
  it('não oferece os tipos de degustação e aponta para o pacote do Calendário', async () => {
    admin = true;
    comClient(<EditarAcoesEventosPage />);
    await waitFor(() => expect(screen.getByTestId('tipo-picker').textContent).toBe('Social'));
    expect(screen.getByText(/O checklist das degustações se edita em Ações padrão do Calendário \(Relacionamento\)/))
      .toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Editar ações de vendas' })).toHaveAttribute('href', '/gerenciar-eventos');
    await waitFor(() => expect(getTemplates).toHaveBeenCalledWith('social'));
    expect(getTemplates).not.toHaveBeenCalledWith('degustacao_coletiva');
  });
});

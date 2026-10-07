// Operações > Próximas ações: a ordem da fila.
//
// O PEDIDO (06/10/2026): "essas regras devem ter em todos os lugares que têm
// ações, em operações também". As regras são as da ordenação de tela: o admin
// do Regra 3 escolhe a ordem e ela vale para todos; quem escolhe a própria
// fica com a dele até voltar à ordem padrão; sem escolha de ninguém, a de
// sempre (a entrega mais antiga primeiro).
//
// O que se prova aqui:
//   - sem escolha, a fila sai pela entrega, como antes;
//   - o padrão do admin vale para quem não mexeu, e a escolha do usuário vence
//     o padrão (com o "Voltar à ordem padrão", que apaga a dele);
//   - o admin clicando grava o padrão de todos, o usuário (dono ou membro,
//     inclusive leitura) grava a dele;
//   - a ordem manda dentro de cada coluna do quadro e de cada seção da lista;
//   - "Tipo" ordena pelo nome do tipo que o cartão mostra, não pela chave;
//   - "Operação" mantém cada operação em bloco, mesmo com dois nomes iguais;
//   - coluna guardada que a tela não tem cai para o nível seguinte;
//   - o calendário não muda (sem "Ordenar") e o "+N atrasadas" do período
//     continua trazendo as atrasadas, na ordem escolhida;
//   - os filtros de cargo e de evento valem na hora, na fila, no "+N
//     atrasadas" e no calendário (antes só valiam quando outro filtro mudava).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { addDays, format } from 'date-fns';
import type { Operacao, OperacaoAcao, OperacaoTipo } from '@/lib/operacoes-store';

const TABELA = 'acoes.proximas-operacoes';

// O banco da ordem (calendario.ordem_tabelas), em miniatura: o RLS devolveria
// só a linha de quem está logado ("eu") e a do admin (user_id nulo). As RPCs
// gravam aqui, então uma tela montada de novo lê o que a anterior gravou.
type LinhaDeOrdem = { tabela: string; user_id: string | null; coluna: string; asc: boolean };
const banco = vi.hoisted(() => ({
  ordens: [] as LinhaDeOrdem[],
  rpc: vi.fn(),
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
  return { supabase: cliente, cal: () => cliente, db: () => cliente };
});

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'eu' } }) }));

const quem = vi.hoisted(() => ({ admin: false, papel: null as null | 'leitura' | 'editor' | 'admin_equipe' }));
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: quem.admin, loading: false }) }));
vi.mock('@/hooks/use-membership', () => ({
  useMembership: () => ({
    isMember: quem.papel !== null,
    ownerId: quem.papel ? 'dono' : null,
    name: quem.papel ? 'Carla' : 'Dona',
    role: quem.papel,
    canEdit: quem.papel === 'editor' || quem.papel === 'admin_equipe',
    isEditor: quem.papel === 'editor',
    isTeamAdmin: quem.papel === 'admin_equipe',
    loading: false,
  }),
}));
vi.mock('@/hooks/use-operacoes-escopo', () => ({
  useOperacoesEscopo: () => ({
    isAdmin: quem.admin, buffetId: 'dono', owners: [], adminUserId: 'dono',
    setAdminUserId: vi.fn(), esperando: false,
  }),
}));
// O calendário escreve QUAIS ações recebeu (texto, em ordem alfabética do id,
// para provar que os filtros chegam até ele) e em que ORDEM (data-ordem): ele
// só reparte por dia e por situação com sort estável, então essa é a ordem
// dentro de cada dia.
vi.mock('@/components/EventCalendar', () => ({
  default: ({ acoes }: { acoes: Array<{ id: string }> }) => (
    <div data-testid="calendario" data-ordem={acoes.map((a) => a.id).join(' ')}>
      {acoes.map((a) => a.id).sort().join(' ')}
    </div>
  ),
  CalendarNav: () => null,
  CalendarSummary: () => null,
}));
vi.mock('@/components/AdminUserPicker', () => ({ default: () => null }));

// ── Dados ─────────────────────────────────────────────────────────────────

const dia = (n: number) => format(addDays(new Date(), n), 'yyyy-MM-dd');

// As chaves vão na ordem CONTRÁRIA à dos nomes (a-social, m-infantil, z-corp
// contra Corporativo, Infantil, Social): ordenar pela chave em vez do nome
// que o cartão mostra daria outra fila, e o teste do "Tipo" pega isso.
const tipo = (key: string, label: string): OperacaoTipo => ({
  key, label, color: '#C8912E', sort_order: 10, active: true, pacote_categoria: null, pacote_subcategoria: null,
});
const TIPOS: OperacaoTipo[] = [
  tipo('a-social', 'Social'),
  tipo('m-infantil', 'Infantil'),
  tipo('z-corp', 'Corporativo'),
];

const operacao = (id: string, name: string, tipo_key: string, event_date = dia(200)): Operacao => ({
  id, user_id: 'dono', name, event_date, tipo_key,
  cliente_id: null, cliente_nome: '', lead_id: null, titulo_negocio: '', convidados: null, valor_proposta: null,
  local_evento: '', responsavel_usuario_id: null, responsible: '', notes: '',
  created_at: '2026-09-28T12:00:00Z', updated_at: '2026-09-28T12:00:00Z',
});
// op3, op4 e op5 só ganham ações nos testes que falam delas.
const OPERACOES = [
  operacao('op1', 'Casamento Ana', 'z-corp'),
  operacao('op2', 'Bodas Bruno', 'a-social'),
  operacao('op3', 'Aniversário Caio', 'm-infantil'),
  // Dois casamentos com o mesmo nome, em datas diferentes (o de op5 é antes).
  operacao('op4', 'Casamento Silva', 'z-corp', dia(150)),
  operacao('op5', 'Casamento Silva', 'z-corp', dia(90)),
];

const acao = (over: Partial<OperacaoAcao>): OperacaoAcao => ({
  id: 'x', operacao_id: 'op1', user_id: 'dono', bloco: 'Pré-produção', what_to_do: '', days_to_delivery: 10,
  delivery_date: dia(30), status: 'Pendente', responsavel_usuario_id: null, responsible: '',
  campos_extras: {}, notes: '', sort_order: 10, is_user_created: false, editable: false, hideable: false,
  hidden: false, ...over,
});

// Como o banco devolve (fora de qualquer ordem que a tela usa): se a tela não
// ordenasse, apareceria assim.
const ACOES: OperacaoAcao[] = [
  acao({ id: 'a1', operacao_id: 'op1', what_to_do: 'Contratar garçons', bloco: 'Pré-produção', delivery_date: dia(60), responsible: 'Carla', responsavel_usuario_id: 'u-carla' }),
  acao({ id: 'a2', operacao_id: 'op2', what_to_do: 'Alugar louças', bloco: 'Dia do evento', delivery_date: dia(10), responsible: '' }),
  acao({ id: 'a3', operacao_id: 'op1', what_to_do: 'Montar o salão', bloco: 'Dia do evento', delivery_date: dia(40), responsible: 'Bia', responsavel_usuario_id: 'u-bia' }),
  acao({ id: 'b1', operacao_id: 'op2', what_to_do: 'Comprar flores', bloco: 'Pré-produção', delivery_date: dia(35), status: 'Iniciado', responsible: 'Bia', responsavel_usuario_id: 'u-bia' }),
  acao({ id: 'b2', operacao_id: 'op1', what_to_do: 'Testar som', bloco: 'Dia do evento', delivery_date: dia(20), status: 'Iniciado', responsible: 'Ana', responsavel_usuario_id: 'u-ana' }),
];
let acoes: OperacaoAcao[] = ACOES;

// A equipe com cargo. Vazia por padrão (os testes da ordem não precisam dela);
// `comEquipe()` liga. O cargo chega por dois caminhos: a pessoa do CRM aponta
// para o membro do calendário, e o membro tem o cargo.
let pessoas: Array<{ id: string; nome: string; member_id: string | null }> = [];
let membros: Array<{ id: string; cargo_id: string | null }> = [];
let cargos: Array<{ id: string; owner_id: string; nome: string; ordem: number }> = [];
// Segura a chegada dos membros, para a equipe chegar DEPOIS das ações.
let membrosChegam: Promise<void> | null = null;
function comEquipe() {
  pessoas = [
    { id: 'u-bia', nome: 'Bia', member_id: 'm-bia' },
    { id: 'u-carla', nome: 'Carla', member_id: 'm-carla' },
    { id: 'u-ana', nome: 'Ana', member_id: 'm-ana' },
  ];
  membros = [
    { id: 'm-bia', cargo_id: 'c-com' },
    { id: 'm-carla', cargo_id: 'c-coz' },
    { id: 'm-ana', cargo_id: 'c-coz' },
  ];
  cargos = [
    { id: 'c-com', owner_id: 'dono', nome: 'Comercial', ordem: 1 },
    { id: 'c-coz', owner_id: 'dono', nome: 'Cozinha', ordem: 2 },
  ];
}

vi.mock('@/lib/operacoes-store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/operacoes-store')>()),
  getOperacoes: vi.fn(async () => OPERACOES),
  getTodasAcoes: vi.fn(async () => acoes),
  getTipos: vi.fn(async () => TIPOS),
  updateAcao: vi.fn(async () => {}),
  empresaDoDono: vi.fn(async () => 'emp'),
  getEquipeDoBuffet: vi.fn(async () => pessoas),
  meuUsuarioId: vi.fn(async () => 'u-carla'),
}));
vi.mock('@/lib/supabase-store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase-store')>()),
  getMyMembers: vi.fn(async () => {
    if (membrosChegam) await membrosChegam;
    return membros;
  }),
  getCargos: vi.fn(async () => cargos),
}));

const { default: ProximasAcoesOperacoesPage } = await import('@/pages/ProximasAcoesOperacoesPage');

beforeEach(() => {
  banco.ordens = [];
  banco.rpc.mockReset();
  banco.rpc.mockImplementation(async (nome: string, args: Record<string, unknown>) => {
    if (nome === 'salvar_ordem_tabela') {
      const dono = args._padrao ? null : 'eu';
      banco.ordens = banco.ordens.filter((o) => !(o.tabela === args._tabela && o.user_id === dono));
      banco.ordens.push({ tabela: args._tabela as string, user_id: dono, coluna: args._coluna as string, asc: args._asc as boolean });
    }
    if (nome === 'limpar_ordem_tabela') {
      banco.ordens = banco.ordens.filter((o) => !(o.tabela === args._tabela && o.user_id === 'eu'));
    }
    return { data: null, error: null };
  });
  quem.admin = false;
  quem.papel = null;
  acoes = ACOES;
  pessoas = [];
  membros = [];
  cargos = [];
  membrosChegam = null;
  localStorage.clear();
  sessionStorage.clear();
});

// ── Ajudantes ─────────────────────────────────────────────────────────────

function montar(visao: 'kanban' | 'list' | 'calendar' = 'kanban') {
  localStorage.setItem('r3.op.viewMode', visao);
  // Na lista as seções começam fechadas; aqui elas já vêm abertas.
  sessionStorage.setItem('acoesOps.secoes', JSON.stringify({ Atrasado: true, Pendente: true, Iniciado: true, 'Concluído': true }));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <ProximasAcoesOperacoesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const NOMES = /^(Contratar garçons|Alugar louças|Montar o salão|Comprar flores|Testar som|Pagar o DJ|Revisar contrato|Encomendar bolo|Provar o menu|Enviar convites|Reservar hotel)$/;

/** Os cartões de uma coluna do quadro, de cima para baixo. */
const naColuna = (coluna: string) => {
  const el = document.querySelector(`[data-coluna="${coluna}"]`) as HTMLElement | null;
  return el ? within(el).queryAllByText(NOMES).map((n) => n.textContent) : [];
};
/** Todas as ações da tela, na ordem em que aparecem (seção por seção). */
const naTela = () => screen.queryAllByText(NOMES).map((n) => n.textContent);

const voltar = () => screen.queryByRole('button', { name: 'Voltar à ordem padrão' });
const salvou = () => banco.rpc.mock.calls.filter(([n]) => n === 'salvar_ordem_tabela').map(([, a]) => a);

async function escolherNoMenu(coluna: string) {
  fireEvent.keyDown(screen.getByRole('button', { name: 'Ordenar' }), { key: 'Enter' });
  const menu = await screen.findByRole('menu');
  // A coluna ativa leva a seta no nome ("Ação crescente"): casa pelo começo.
  fireEvent.click(within(menu).getByRole('menuitem', { name: new RegExp(`^${coluna}`) }));
}

/** Escolhe o cargo no filtro da barra (com escolha, o title ganha o nome dela). */
async function escolherCargo(nome: string) {
  fireEvent.click(await screen.findByTitle(/^Filtrar por cargo do responsável/));
  fireEvent.click(await screen.findByRole('option', { name: nome }));
}

/** As ações que chegaram ao calendário, em ordem de id. */
const noCalendario = () => screen.getByTestId('calendario').textContent;

// ── Testes ────────────────────────────────────────────────────────────────

describe('Próximas ações das operações: a ordem da fila', { timeout: 20_000 }, () => {
  it('sem escolha de ninguém, a entrega mais antiga primeiro (a ordem de antes)', async () => {
    montar();
    await waitFor(() => expect(naColuna('Pendente')).toEqual(['Alugar louças', 'Montar o salão', 'Contratar garçons']));
    expect(naColuna('Iniciado')).toEqual(['Testar som', 'Comprar flores']);
    expect(voltar()).toBeNull();
  });

  it('o "Ordenar" oferece o que o cartão mostra, sem o status, e marca a ordem que vale', async () => {
    montar();
    await waitFor(() => expect(naColuna('Pendente')).toHaveLength(3));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Ordenar' }), { key: 'Enter' });
    const menu = await screen.findByRole('menu');
    // Mesmos nomes e mesma sequência da tela gêmea (Ações de vendas), com
    // Operação no lugar de Evento e o tipo logo depois.
    expect(within(menu).getAllByRole('menuitem').map((m) => m.textContent))
      .toEqual(['Data de entrega', 'Ação', 'Operação', 'Tipo', 'Etapa', 'Responsável']);
    expect(within(menu).getByRole('menuitem', { name: /Data de entrega/ })).toHaveAttribute('aria-current', 'true');
  });

  it('o padrão do admin vale para quem não mexeu, sem o "voltar"', async () => {
    banco.ordens = [{ tabela: TABELA, user_id: null, coluna: 'acao', asc: true }];
    montar();
    await waitFor(() => expect(naColuna('Pendente')).toEqual(['Alugar louças', 'Contratar garçons', 'Montar o salão']));
    expect(naColuna('Iniciado')).toEqual(['Comprar flores', 'Testar som']);
    expect(voltar()).toBeNull();
  });

  it('a escolha do usuário vence o padrão; "voltar" apaga a dele e o padrão do admin volta', async () => {
    banco.ordens = [
      { tabela: TABELA, user_id: null, coluna: 'acao', asc: true },
      { tabela: TABELA, user_id: 'eu', coluna: 'responsavel', asc: true },
    ];
    montar();
    // Responsável: Bia, Carla e o sem responsável no fim.
    await waitFor(() => expect(naColuna('Pendente')).toEqual(['Montar o salão', 'Contratar garçons', 'Alugar louças']));
    expect(naColuna('Iniciado')).toEqual(['Testar som', 'Comprar flores']);

    fireEvent.click(voltar()!);
    await waitFor(() => expect(naColuna('Pendente')).toEqual(['Alugar louças', 'Contratar garçons', 'Montar o salão']));
    expect(banco.rpc).toHaveBeenCalledWith('limpar_ordem_tabela', { _tabela: TABELA });
    expect(voltar()).toBeNull();
  });

  it('o dono escolhendo pelo menu grava a dele; o mesmo campo de novo inverte', async () => {
    montar();
    await waitFor(() => expect(naColuna('Pendente')).toHaveLength(3));

    await escolherNoMenu('Ação');
    await waitFor(() => expect(naColuna('Pendente')).toEqual(['Alugar louças', 'Contratar garçons', 'Montar o salão']));
    expect(naColuna('Iniciado')).toEqual(['Comprar flores', 'Testar som']);
    await waitFor(() => expect(voltar()).toBeInTheDocument());

    await escolherNoMenu('Ação');
    await waitFor(() => expect(naColuna('Pendente')).toEqual(['Montar o salão', 'Contratar garçons', 'Alugar louças']));
    expect(salvou()).toEqual([
      { _tabela: TABELA, _coluna: 'acao', _asc: true, _padrao: false },
      { _tabela: TABELA, _coluna: 'acao', _asc: false, _padrao: false },
    ]);
  });

  it('empate na coluna escolhida: a entrega mais antiga primeiro', async () => {
    montar();
    await waitFor(() => expect(naColuna('Pendente')).toHaveLength(3));
    // Operação de Z a A: as duas do Casamento Ana (entrega em 40 e 60 dias)
    // antes das Bodas Bruno.
    await escolherNoMenu('Operação');
    await waitFor(() => expect(naColuna('Pendente')).toEqual(['Alugar louças', 'Montar o salão', 'Contratar garçons']));
    await escolherNoMenu('Operação');
    await waitFor(() => expect(naColuna('Pendente')).toEqual(['Montar o salão', 'Contratar garçons', 'Alugar louças']));
  });

  it('"Tipo" ordena pelo nome do tipo que o cartão mostra, e não pela chave', async () => {
    acoes = [
      ...ACOES,
      acao({ id: 'a4', operacao_id: 'op3', what_to_do: 'Encomendar bolo', delivery_date: dia(50) }),
    ];
    montar();
    // Antes: a entrega mais antiga primeiro.
    await waitFor(() => expect(naColuna('Pendente'))
      .toEqual(['Alugar louças', 'Montar o salão', 'Encomendar bolo', 'Contratar garçons']));

    await escolherNoMenu('Tipo');
    // Corporativo (Casamento Ana, empate pela entrega), Infantil (Aniversário
    // Caio), Social (Bodas Bruno). Pela chave sairia o contrário: Social
    // (a-social), Infantil, Corporativo (z-corp). Pelo nome da operação,
    // também outra fila (Aniversário, Bodas, Casamento).
    await waitFor(() => expect(naColuna('Pendente'))
      .toEqual(['Montar o salão', 'Contratar garçons', 'Encomendar bolo', 'Alugar louças']));
    expect(salvou().at(-1)).toEqual({ _tabela: TABELA, _coluna: 'tipo', _asc: true, _padrao: false });
  });

  it('"Operação" mantém cada operação em bloco, mesmo com duas de nome igual', async () => {
    // Dois "Casamento Silva": op5 (mais cedo) e op4. Pela entrega, as ações
    // dos dois se intercalam; o cartão só mostra o nome, então ninguém
    // saberia de qual é cada uma.
    acoes = [
      acao({ id: 's1', operacao_id: 'op4', what_to_do: 'Provar o menu', delivery_date: dia(30) }),
      acao({ id: 's2', operacao_id: 'op5', what_to_do: 'Enviar convites', delivery_date: dia(20) }),
      acao({ id: 's3', operacao_id: 'op4', what_to_do: 'Reservar hotel', delivery_date: dia(50) }),
      acao({ id: 's4', operacao_id: 'op5', what_to_do: 'Encomendar bolo', delivery_date: dia(40) }),
      acao({ id: 's5', operacao_id: 'op2', what_to_do: 'Alugar louças', delivery_date: dia(10) }),
    ];
    montar();
    await waitFor(() => expect(naColuna('Pendente'))
      .toEqual(['Alugar louças', 'Enviar convites', 'Provar o menu', 'Encomendar bolo', 'Reservar hotel']));

    // A a Z: Bodas Bruno, depois o Silva de data mais cedo (op5) inteiro e só
    // então o outro (op4). Dentro de cada um, a entrega.
    await escolherNoMenu('Operação');
    await waitFor(() => expect(naColuna('Pendente'))
      .toEqual(['Alugar louças', 'Enviar convites', 'Encomendar bolo', 'Provar o menu', 'Reservar hotel']));

    // Z a A: os dois Silva antes de Bodas, e cada um continua em bloco.
    await escolherNoMenu('Operação');
    await waitFor(() => expect(naColuna('Pendente'))
      .toEqual(['Enviar convites', 'Encomendar bolo', 'Provar o menu', 'Reservar hotel', 'Alugar louças']));
  });

  it('o admin do Regra 3 escolhendo grava o padrão de todos, e não ganha "voltar"', async () => {
    quem.admin = true;
    montar();
    await waitFor(() => expect(naColuna('Pendente')).toHaveLength(3));
    await escolherNoMenu('Responsável');
    await waitFor(() => expect(naColuna('Pendente')).toEqual(['Montar o salão', 'Contratar garçons', 'Alugar louças']));
    await waitFor(() => expect(salvou()).toEqual([{ _tabela: TABELA, _coluna: 'responsavel', _asc: true, _padrao: true }]));
    expect(voltar()).toBeNull();
  });

  it('membro leitura também escolhe a ordem da própria tela (é só a ordem de tela)', async () => {
    quem.papel = 'leitura';
    montar();
    // "Minhas ações": só as da Carla.
    await waitFor(() => expect(naColuna('Pendente')).toEqual(['Contratar garçons']));
    fireEvent.click(screen.getByRole('button', { name: 'Ver tudo' }));
    await waitFor(() => expect(naColuna('Pendente')).toHaveLength(3));
    await escolherNoMenu('Responsável');
    await waitFor(() => expect(naColuna('Pendente')).toEqual(['Montar o salão', 'Contratar garçons', 'Alugar louças']));
    await waitFor(() => expect(salvou()).toEqual([{ _tabela: TABELA, _coluna: 'responsavel', _asc: true, _padrao: false }]));
    expect(voltar()).toBeInTheDocument();
  });

  it('na lista a ordem manda dentro de cada seção de status', async () => {
    banco.ordens = [{ tabela: TABELA, user_id: 'eu', coluna: 'responsavel', asc: false }];
    montar('list');
    // Pendentes (Carla, Bia, sem responsável no fim) e depois Iniciados (Bia, Ana).
    await waitFor(() => expect(naTela()).toEqual([
      'Contratar garçons', 'Montar o salão', 'Alugar louças',
      'Comprar flores', 'Testar som',
    ]));
    await escolherNoMenu('Data de entrega');
    await waitFor(() => expect(naTela()).toEqual([
      'Alugar louças', 'Montar o salão', 'Contratar garçons',
      'Testar som', 'Comprar flores',
    ]));
    expect(voltar()).toBeInTheDocument();
  });

  it('coluna guardada que a tela não tem cai para o nível seguinte', async () => {
    banco.ordens = [
      { tabela: TABELA, user_id: 'eu', coluna: 'status', asc: true },
      { tabela: TABELA, user_id: null, coluna: 'etapa', asc: false },
    ];
    montar();
    // Etapa de Z a A: "Pré-produção" antes de "Dia do evento".
    await waitFor(() => expect(naColuna('Pendente')).toEqual(['Contratar garçons', 'Alugar louças', 'Montar o salão']));
    expect(naColuna('Iniciado')).toEqual(['Comprar flores', 'Testar som']);
  });

  it('no calendário o "Ordenar" também vale: dentro de cada dia, a ordem escolhida', async () => {
    banco.ordens = [{ tabela: TABELA, user_id: 'eu', coluna: 'acao', asc: true }];
    montar('calendar');
    const cal = await screen.findByTestId('calendario');
    expect(screen.getByRole('button', { name: 'Ordenar' })).toBeTruthy();
    await waitFor(() => expect(voltar()).not.toBeNull());
    // Pela ação, de A a Z: a mesma lista que chegou, posta em ordem pelo texto.
    const texto = new Map(acoes.map((a) => [a.id, a.what_to_do]));
    await waitFor(() => {
      const recebidas = (cal.dataset.ordem ?? '').split(' ').filter(Boolean);
      expect(recebidas.length).toBeGreaterThan(2);
      const esperadas = [...recebidas].sort((x, y) =>
        String(texto.get(x)).localeCompare(String(texto.get(y)), 'pt-BR', { sensitivity: 'base' }));
      expect(recebidas).toEqual(esperadas);
      expect(recebidas).not.toEqual([...recebidas].sort());
    });
  });

  it('o período e o "+N atrasadas" continuam iguais, na ordem escolhida', async () => {
    acoes = [
      ...ACOES,
      acao({ id: 'c1', operacao_id: 'op2', what_to_do: 'Revisar contrato', delivery_date: dia(-5), responsible: 'Ana' }),
      acao({ id: 'c2', operacao_id: 'op1', what_to_do: 'Pagar o DJ', delivery_date: dia(-2), responsible: 'Bia' }),
    ];
    banco.ordens = [{ tabela: TABELA, user_id: 'eu', coluna: 'acao', asc: true }];
    // Período só com as próximas três semanas: fica de fora o que vence
    // depois e as duas atrasadas.
    localStorage.setItem('r3.op.periodoAcoes', JSON.stringify({ de: dia(0), ate: dia(21) }));
    montar();
    await waitFor(() => expect(naColuna('Pendente')).toEqual(['Alugar louças']));
    expect(naColuna('Iniciado')).toEqual(['Testar som']);
    expect(naColuna('Atrasado')).toEqual([]);

    fireEvent.click(screen.getByTitle('2 ação(ões) atrasada(s) fora do período'));
    await waitFor(() => expect(naColuna('Atrasado')).toEqual(['Pagar o DJ', 'Revisar contrato']));
    expect(naColuna('Pendente')).toEqual(['Alugar louças']);
  });
});

// A fila, o "+N atrasadas" e o calendário guardam o resultado e só refazem a
// conta quando muda algo de que dependem. O cargo (e, no calendário, o evento)
// faltava nessa lista: escolher um cargo não mudava nada até outro filtro
// mexer. Estes testes caem se alguém tirar essas dependências de novo.
describe('Próximas ações das operações: os filtros valem na hora', { timeout: 20_000 }, () => {
  it('trocar o cargo filtra a fila do quadro', async () => {
    comEquipe();
    montar();
    await waitFor(() => expect(naColuna('Pendente')).toHaveLength(3));

    // Comercial é a Bia.
    await escolherCargo('Comercial');
    await waitFor(() => expect(naColuna('Pendente')).toEqual(['Montar o salão']));
    expect(naColuna('Iniciado')).toEqual(['Comprar flores']);

    // Cozinha são a Carla e a Ana.
    await escolherCargo('Cozinha');
    await waitFor(() => expect(naColuna('Pendente')).toEqual(['Contratar garçons']));
    expect(naColuna('Iniciado')).toEqual(['Testar som']);
  });

  it('trocar o cargo muda a conta do "+N atrasadas"', async () => {
    comEquipe();
    acoes = [
      ...ACOES,
      acao({ id: 'c1', operacao_id: 'op2', what_to_do: 'Revisar contrato', delivery_date: dia(-5), responsible: 'Ana', responsavel_usuario_id: 'u-ana' }),
      acao({ id: 'c2', operacao_id: 'op1', what_to_do: 'Pagar o DJ', delivery_date: dia(-2), responsible: 'Bia', responsavel_usuario_id: 'u-bia' }),
    ];
    localStorage.setItem('r3.op.periodoAcoes', JSON.stringify({ de: dia(0), ate: dia(21) }));
    montar();
    await screen.findByTitle('2 ação(ões) atrasada(s) fora do período');

    await escolherCargo('Comercial');
    fireEvent.click(await screen.findByTitle('1 ação(ões) atrasada(s) fora do período'));
    await waitFor(() => expect(naColuna('Atrasado')).toEqual(['Pagar o DJ']));
  });

  it('o cargo guardado vale mesmo quando a equipe chega depois das ações', async () => {
    comEquipe();
    let liberar!: () => void;
    membrosChegam = new Promise<void>((r) => { liberar = r; });
    // O cargo que ficou escolhido da última visita (estado da sessão).
    sessionStorage.setItem('acoesOps.cargo', JSON.stringify('c-com'));
    montar();
    // Ações e operações já na tela, mas sem saber o cargo de ninguém: nada
    // passa no filtro.
    await screen.findByTitle('Filtrar por evento');
    await screen.findByText('Nenhuma ação encontrada');

    liberar();
    await waitFor(() => expect(naColuna('Pendente')).toEqual(['Montar o salão']));
    expect(naColuna('Iniciado')).toEqual(['Comprar flores']);
  });

  it('no calendário, o cargo e o evento escolhidos filtram na hora', async () => {
    comEquipe();
    montar('calendar');
    await waitFor(() => expect(noCalendario()).toBe('a1 a2 a3 b1 b2'));

    // Comercial (a Bia): uma ação em cada operação.
    await escolherCargo('Comercial');
    await waitFor(() => expect(noCalendario()).toBe('a3 b1'));

    // E só o Casamento Ana.
    fireEvent.keyDown(screen.getByTitle('Filtrar por evento'), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: /^Casamento Ana$/ }));
    await waitFor(() => expect(noCalendario()).toBe('a3'));
  });
});

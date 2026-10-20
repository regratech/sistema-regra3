// A tela Agenda do Comercial: a visão Hoje e os Pedidos da IA.
//
// O que este teste guarda:
//   1. Hoje separa os atrasados (confirmados de dias anteriores), os de hoje
//      pela hora e os pedidos esperando confirmação; o que é de amanhã não entra;
//   2. o filtro "Meus" (o padrão) esconde o compromisso de outra pessoa e mostra
//      aquele em que a pessoa só participa, com o selo Participante;
//   3. Confirmar em Pedidos da IA chama mudarStatusCompromisso com 'confirmado'
//      e atualiza a agenda e o funil (confirmar degustação move o negócio);
//   4. a degustação coletiva: no Hoje os clientes dela viram uma linha só, que
//      abre o painel; o filtro vale para ela; a Semana recebe as ativas; a
//      Lista diz as vagas; e o menu cria uma coletiva nova.
//
// Os filhos (formulário, baixa, semana, painel e diálogo da degustação, ligar
// ao celular) são de outros arquivos e têm testes próprios: aqui eles viram
// caixas simples.
import type { ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CrmFiltrosProvider, useCrmFiltros } from '@/contexts/CrmFiltrosContext';
import { instanteDeBrasilia, type Compromisso, type Degustacao } from '@/lib/agenda';

const toast = vi.hoisted(() => ({
  success: vi.fn((_t: string, _o?: { description?: string }) => {}),
  error: vi.fn((_t: string, _o?: { description?: string }) => {}),
  warning: vi.fn(), info: vi.fn(),
}));
vi.mock('sonner', () => ({ toast }));

// O cliente do banco não entra: a tela fala com o store, trocado abaixo.
const cadeia = (): unknown => new Proxy(() => {}, {
  get: (_a, prop) => (prop === 'then' ? (ok: (v: unknown) => void) => ok({ data: null, error: null }) : cadeia),
  apply: () => cadeia(),
});
const cliente = { from: () => cadeia(), rpc: () => cadeia(), schema: () => cliente };
vi.mock('@/integrations/supabase/client', () => ({
  supabase: cliente, cal: () => cliente, db: () => cliente, urlDaTelaDeSenha: () => '',
}));

const store = vi.hoisted(() => ({
  mudarStatusCompromisso: vi.fn(async (_id: string, _status: string) => undefined),
  salvarCompromisso: vi.fn(async (p: Record<string, unknown>) => p),
}));
vi.mock('@/lib/crm-store', () => store);

// Listas CONSTANTES: array novo a cada render faria os useMemo girarem à toa.
const dados = vi.hoisted(() => ({
  pendentes: [] as unknown[],
  usuarios: [
    { id: 'u-eu', nome: 'Rafaela Souza', perfil: 'gestor', tem_login: true },
    { id: 'u-carla', nome: 'Carla Mendes', perfil: 'vendedor', tem_login: true },
  ],
  // Todos os nomes: o Zé não entra no sistema (próxima ação antiga).
  nomes: [
    { id: 'u-eu', nome: 'Rafaela Souza', tem_login: true },
    { id: 'u-carla', nome: 'Carla Mendes', tem_login: true },
    { id: 'u-ze', nome: 'Zé Antigo', tem_login: false },
  ],
  vazio: [] as unknown[],
  // O que useCompromissos devolve (Semana, Mês e Lista).
  periodo: [] as unknown[],
  // O que useDegustacoes devolve (todas as visões).
  degustacoes: [] as unknown[],
  empresa: { empresaId: 'emp-1' },
  escopo: {
    empresaAlvo: 'emp-1', empresaFiltro: 'emp-1', podeEditar: true, podeCriar: true,
    verTodos: false, ehMeu: true, nomeDoBuffet: () => '',
  },
  // O papel de quem olha: membro editor (o filtro fica na barra da tela); o
  // dono e o admin da equipe escolhem a pessoa no cabeçalho (19/10/2026).
  membro: { isMember: true, isTeamAdmin: false, loading: false } as { isMember: boolean; isTeamAdmin: boolean; loading: boolean },
}));
vi.mock('@/hooks/use-membership', () => ({ useMembership: () => dados.membro }));
vi.mock('@/hooks/use-crm', () => ({
  useCrm: () => dados.empresa,
  useCompromissosPendentes: () => ({ data: dados.pendentes, isLoading: false, error: null }),
  useCompromissos: () => ({ data: dados.periodo, isLoading: false, error: null }),
  useDegustacoes: () => ({ data: dados.degustacoes, isLoading: false, error: null }),
  useDegustacao: () => ({ data: null, isLoading: false, error: null }),
  useClientesDaDegustacao: () => ({ data: dados.vazio, isLoading: false, error: null }),
  useEventosOperacao: () => ({ data: dados.vazio }),
  useMeuUsuarioId: () => ({ data: 'u-eu', isLoading: false }),
  useUsuarios: () => ({ data: dados.usuarios }),
  useNomesUsuarios: () => ({ data: dados.nomes }),
}));
vi.mock('@/contexts/CrmEscopoContext', () => ({ useEscopo: () => dados.escopo }));

vi.mock('@/components/crm/CompromissoForm', () => ({
  default: (p: { aberto: boolean; compromisso?: { id: string } | null; inicial?: unknown; empresaId?: string | null }) =>
    (p.aberto ? (
      <div data-testid="compromisso-form" data-inicial={JSON.stringify(p.inicial ?? null)} data-empresa={p.empresaId ?? ''}>
        {p.compromisso?.id ?? 'novo'}
      </div>
    ) : null),
}));
vi.mock('@/components/crm/BaixaRapida', () => ({
  default: (p: { compromisso: { id: string } | null }) =>
    (p.compromisso ? <div data-testid="baixa-rapida">{p.compromisso.id}</div> : null),
}));
// A Semana mostra o que recebeu: os compromissos e um botão por degustação.
vi.mock('@/components/crm/SemanaDaAgenda', () => ({
  default: (p: {
    compromissos: { id: string }[]; degustacoes: { id: string }[]; onAbrirDegustacao: (d: unknown) => void;
  }) => (
    <div data-testid="semana">
      {p.compromissos.map((c) => <span key={c.id} data-compromisso={c.id} />)}
      {p.degustacoes.map((d) => (
        <button key={d.id} type="button" data-degustacao={d.id} onClick={() => p.onAbrirDegustacao(d)}>
          Coletiva {d.id}
        </button>
      ))}
    </div>
  ),
}));
vi.mock('@/components/crm/LigarCelularDialog', () => ({ default: () => null }));
// O painel e o diálogo da degustação: só importa QUAL abre e com o quê.
vi.mock('@/components/crm/DegustacaoPainel', () => ({
  default: (p: { degustacaoId: string | null; onAdicionarCliente?: (d: unknown) => void }) => (p.degustacaoId ? (
    <div data-testid="degustacao-painel">
      {p.degustacaoId}
      {p.onAdicionarCliente && (
        <button type="button" onClick={() => p.onAdicionarCliente?.(dados.degustacoes.find((d) => (d as { id: string }).id === p.degustacaoId))}>
          Pôr cliente
        </button>
      )}
    </div>
  ) : null),
}));
vi.mock('@/components/crm/NovaDegustacaoDialog', () => ({
  default: (p: { aberto: boolean; empresaId: string | null; onSalva?: (d: unknown) => void }) => (p.aberto ? (
    <div data-testid="nova-degustacao">
      {p.empresaId}
      <button type="button" onClick={() => p.onSalva?.({ id: 'deg-nova' })}>Salvar a degustação</button>
    </div>
  ) : null),
}));

// Domingo, 27/09/2026, 12h em Brasília.
const AGORA = new Date('2026-09-27T15:00:00Z');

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

/** A degustação como a view crm_degustacao_com_vagas devolve. */
const degustacao = (p: Partial<Degustacao> & { id: string; inicio: string }): Degustacao => ({
  empresa_id: 'emp-1', tipo: 'degustacao_coletiva', fim: new Date(new Date(p.inicio).getTime() + 2 * 3600_000).toISOString(),
  meio: 'presencial_buffet', local: null, responsavel_usuario_id: 'u-eu', participantes_usuario_ids: [], vagas: 8,
  status: 'ativa', cancelado_em: null, observacoes: null, sequencia: 0, operacao_id: null, criado_por: null,
  criado_em: '2026-09-20T12:00:00Z', atualizado_em: '2026-09-20T12:00:00Z', inscritos: 0, confirmados: 0, pedidos: 0,
  ...p,
});

/** O cliente na coletiva: o horário e o responsável são os dela, como o banco garante. */
const naColetiva = (d: Degustacao, p: Partial<Compromisso> & { id: string; nome: string }) => compromisso({
  inicio: d.inicio, fim: d.fim, tipo: 'degustacao_coletiva', degustacao_id: d.id,
  responsavel_usuario_id: d.responsavel_usuario_id, ...p,
});

const LISTA: Compromisso[] = [
  // Sexta passada, confirmado e sem baixa: atrasado.
  compromisso({ id: 'a1', nome: 'Ana Atrasada', inicio: '2026-09-25T13:00:00Z' }),
  // Hoje, da pessoa, às 14h.
  compromisso({ id: 'h1', nome: 'Bruno Hoje', inicio: '2026-09-27T17:00:00Z', tipo: 'follow_up', meio: 'whatsapp' }),
  // Hoje, da Carla, e a pessoa só participa.
  compromisso({
    id: 'h2', nome: 'Clara Participa', inicio: '2026-09-27T19:00:00Z',
    responsavel_usuario_id: 'u-carla', participantes_usuario_ids: ['u-eu'],
  }),
  // Hoje, só da Carla.
  compromisso({ id: 'o1', nome: 'Otávio Outro', inicio: '2026-09-27T20:00:00Z', responsavel_usuario_id: 'u-carla' }),
  // Amanhã: não é de hoje nem atrasado.
  compromisso({ id: 'f1', nome: 'Fábio Futuro', inicio: '2026-09-28T13:00:00Z' }),
  // Pedido da IA, chegou há 3 horas: degustação de um negócio em Qualificado.
  compromisso({
    id: 'p1', nome: 'Paula Pedido', inicio: '2026-09-29T13:00:00Z', status: 'solicitado', origem: 'ia',
    tipo: 'degustacao_individual', lead_id: 'lead-1', criado_em: '2026-09-27T12:00:00Z',
    lead: { titulo: 'Casamento da Paula', etapa_funil: 'qualificado' },
  }),
];

/** O cabeçalho do CRM desenha os filtros e as ações que a tela registra. */
function Cabecalho() {
  const { filtros, acao, busca } = useCrmFiltros();
  return <header data-testid="cabecalho">{filtros}{busca}{acao}</header>;
}

let qc: QueryClient;
async function montar() {
  const { default: AgendaPage } = await import('@/pages/crm/AgendaPage');
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Casca = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>
      <CrmFiltrosProvider><Cabecalho />{children}</CrmFiltrosProvider>
    </QueryClientProvider>
  );
  render(<AgendaPage />, { wrapper: Casca });
}

/** As abas saíram: os Pedidos da IA se escolhem no seletor da barra. */
function irParaPedidos() {
  fireEvent.keyDown(screen.getByRole('button', { name: /Como ver a agenda/ }), { key: 'Enter' });
  fireEvent.click(screen.getByRole('menuitem', { name: /Pedidos da IA/ }));
}

const bloco = (nome: string) => screen.getByRole('region', { name: nome });
const nomesEm = (el: HTMLElement) =>
  Array.from(el.querySelectorAll('[data-compromisso]')).map((li) => li.getAttribute('data-compromisso'));

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  // A Agenda abre no Calendário (14/10/2026); estes testes são das listas,
  // que hoje se escolhem no seletor da barra. Cada um começa no Hoje.
  sessionStorage.setItem('crm.agenda.visao', '"hoje"');
  // Só o relógio é de mentira: timers de verdade para o React Query e o waitFor.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AGORA);
  dados.pendentes = LISTA;
  dados.periodo = [];
  dados.degustacoes = [];
});
afterEach(() => vi.useRealTimers());

describe('Agenda: a visão Hoje', { timeout: 20_000 }, () => {
  it('separa atrasados, os de hoje pela hora e os pedidos; amanhã fica de fora', async () => {
    // Com "Todos" o filtro sai do caminho e só o agrupamento conta.
    sessionStorage.setItem('crm.agenda.responsavel', '[]');
    await montar();

    expect(nomesEm(bloco('Atrasados'))).toEqual(['a1']);
    expect(nomesEm(bloco('Hoje'))).toEqual(['h1', 'h2', 'o1']);
    expect(nomesEm(bloco('Pedidos esperando confirmação'))).toEqual(['p1']);
    expect(screen.queryByText('Fábio Futuro')).toBeNull();

    // A hora falada e o dia do atrasado.
    expect(within(bloco('Hoje')).getByText('14h')).toBeInTheDocument();
    expect(within(bloco('Atrasados')).getByText('sex 25/09')).toBeInTheDocument();
  });

  it('tocar no confirmado abre a baixa; tocar no pedido abre o compromisso', async () => {
    sessionStorage.setItem('crm.agenda.responsavel', '[]');
    await montar();

    fireEvent.click(within(bloco('Hoje')).getByText('Bruno Hoje'));
    expect(screen.getByTestId('baixa-rapida').textContent).toBe('h1');

    fireEvent.click(within(bloco('Pedidos esperando confirmação')).getByText('Paula Pedido'));
    expect(screen.getByTestId('compromisso-form').textContent).toBe('p1');
  });

  it('sem nada pendente, diz que não há nada para hoje', async () => {
    dados.pendentes = [];
    await montar();
    expect(screen.getByText('Nada para hoje')).toBeInTheDocument();
  });
});

describe('Agenda: o filtro de responsável', { timeout: 20_000 }, () => {
  it('"Meus" esconde o compromisso da outra pessoa e marca o que ela só participa', async () => {
    await montar();

    const hoje = bloco('Hoje');
    expect(nomesEm(hoje)).toEqual(['h1', 'h2']);
    expect(within(hoje).queryByText('Otávio Outro')).toBeNull();

    const participa = hoje.querySelector('[data-compromisso="h2"]') as HTMLElement;
    expect(within(participa).getByText('Participante')).toBeInTheDocument();
    // E o responsável dela aparece pelo primeiro nome.
    expect(within(participa).getByText(/Carla/)).toBeInTheDocument();

    const meu = hoje.querySelector('[data-compromisso="h1"]') as HTMLElement;
    expect(within(meu).queryByText('Participante')).toBeNull();
  });

  it('"Meus" mostra o compromisso de quem não tem login, com o aviso de sem acesso', async () => {
    // Ninguém veria o compromisso do Zé: ele entra na agenda de todos até alguém assumir.
    dados.pendentes = [
      ...LISTA,
      compromisso({ id: 'z1', nome: 'Zuleica Esquecida', inicio: '2026-09-27T18:00:00Z', responsavel_usuario_id: 'u-ze' }),
    ];
    await montar();

    const hoje = bloco('Hoje');
    expect(nomesEm(hoje)).toEqual(['h1', 'z1', 'h2']);
    const doZe = hoje.querySelector('[data-compromisso="z1"]') as HTMLElement;
    expect(within(doZe).getByText(/sem acesso/)).toBeInTheDocument();
  });

  it('trocar para "Todos" traz de volta o compromisso da outra pessoa', async () => {
    await montar();
    expect(screen.queryByText('Otávio Outro')).toBeNull();

    const filtro = within(screen.getByTestId('cabecalho')).getByTitle('Filtrar por responsável');
    // Pelo teclado: o jsdom não tem PointerEvent, que é por onde o Radix abre.
    fireEvent.keyDown(filtro, { key: 'Enter' });
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: /^Todos$/ }));

    await waitFor(() => expect(screen.getByText('Otávio Outro')).toBeInTheDocument());
  });
});

describe('Agenda: Pedidos da IA', { timeout: 20_000 }, () => {
  it('Confirmar chama mudarStatusCompromisso com "confirmado" e atualiza agenda e funil', async () => {
    await montar();
    const invalidar = vi.spyOn(qc, 'invalidateQueries');

    irParaPedidos();
    const cartao = document.querySelector('[data-compromisso="p1"]') as HTMLElement;
    // Chegou há 3 horas: o cronômetro diz isso.
    expect(within(cartao).getByText('3h')).toBeInTheDocument();

    fireEvent.click(within(cartao).getByRole('button', { name: 'Confirmar' }));

    await waitFor(() => expect(store.mudarStatusCompromisso).toHaveBeenCalledWith('p1', 'confirmado'));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['crm', 'compromissos'] });
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['crm', 'leads'] });
    // Degustação confirmada em Qualificado leva o negócio para a etapa seguinte.
    expect(toast.success.mock.calls[0][1]?.description).toContain('Degustação ou visita');
  });

  it('pedido sem responsável: quem confirma assume', async () => {
    dados.pendentes = LISTA.map((c) => (c.id === 'p1' ? { ...c, responsavel_usuario_id: null } : c));
    await montar();

    irParaPedidos();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));

    await waitFor(() => expect(store.salvarCompromisso).toHaveBeenCalledWith({
      id: 'p1', empresa_id: 'emp-1', status: 'confirmado', responsavel_usuario_id: 'u-eu',
    }));
    expect(store.mudarStatusCompromisso).not.toHaveBeenCalled();
  });

  it('erro do banco aparece em português, como veio', async () => {
    store.mudarStatusCompromisso.mockRejectedValueOnce(new Error('Carla já tem um compromisso presencial nesse horário'));
    await montar();

    irParaPedidos();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.error.mock.calls[0][1]?.description).toContain('presencial nesse horário');
  });

  it('quem só vê não tem os botões de gravar', async () => {
    dados.escopo = { ...dados.escopo, podeEditar: false, podeCriar: false };
    try {
      await montar();
      irParaPedidos();
      expect(screen.getByText('Paula Pedido')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Confirmar' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Novo compromisso' })).toBeNull();
    } finally {
      dados.escopo = { ...dados.escopo, podeEditar: true, podeCriar: true };
    }
  });
});

describe('Agenda: o que o filtro de responsável esconde', { timeout: 20_000 }, () => {
  it('o admin olhando outro buffet vê os de todos, mesmo com "Meus" guardado', async () => {
    const antes = dados.escopo;
    dados.escopo = { ...antes, isAdmin: true, ehMeu: false } as typeof antes;
    try {
      await montar();
      // O compromisso é da Carla: com "Meus" ele sumiria da tela do admin.
      expect(within(bloco('Hoje')).getByText('Otávio Outro')).toBeInTheDocument();
      // O admin escolhe a pessoa no cabeçalho, no seletor de pessoa.
      expect(within(screen.getByTestId('cabecalho')).getByRole('button', { name: /^Agenda de: Toda a equipe/ })).toBeInTheDocument();
      expect(within(screen.getByTestId('cabecalho')).queryByTitle('Filtrar por responsável')).toBeNull();
    } finally {
      dados.escopo = antes;
    }
  });

  it('o dono do buffet escolhe a pessoa no cabeçalho, com a bolinha de acesso no lugar do "(sem acesso)"', async () => {
    const antes = dados.membro;
    dados.membro = { isMember: false, isTeamAdmin: false, loading: false };
    try {
      await montar();
      const cabecalho = within(screen.getByTestId('cabecalho'));
      expect(cabecalho.queryByTitle('Filtrar por responsável')).toBeNull();
      expect(screen.queryByText('Otávio Outro')).toBeNull();
      fireEvent.click(cabecalho.getByRole('button', { name: /^Agenda de: Meus/ }));
      const lista = await screen.findByRole('listbox');
      expect(within(lista).queryByText(/sem acesso/)).toBeNull();
      expect(within(lista).getAllByRole('img', { name: 'Sem acesso ao sistema' }).length).toBeGreaterThan(0);
      expect(within(lista).getAllByRole('img', { name: 'Com acesso ao sistema' }).length).toBeGreaterThan(0);
      // Quem tem acesso vem antes de quem não tem.
      const acessos = within(lista).getAllByRole('img').map((b) => b.getAttribute('aria-label'));
      expect(acessos.indexOf('Sem acesso ao sistema')).toBeGreaterThan(acessos.lastIndexOf('Com acesso ao sistema'));
      fireEvent.click(within(lista).getByRole('option', { name: /Toda a equipe/ }));
      await waitFor(() => expect(screen.getByText('Otávio Outro')).toBeInTheDocument());
    } finally {
      dados.membro = antes;
    }
  });

  it('na Semana, diz quantos o filtro esconde e "Ver os de todos" traz de volta', async () => {
    sessionStorage.setItem('crm.agenda.visao', '"semana"');
    dados.periodo = LISTA;
    await montar();
    // Da lista, só o do Otávio é da Carla sem a pessoa participar.
    expect(screen.getByText(/O filtro está escondendo 1 compromisso do time neste período/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ver os de todos' }));
    await waitFor(() => expect(screen.queryByText(/O filtro está escondendo/)).toBeNull());
  });

  it('chegando pelo "Ver na agenda" do funil, abre a Semana e limpa o endereço', async () => {
    window.history.replaceState(null, '', '/comercial/agenda?dia=2026-10-05');
    await montar();
    expect(screen.getByTestId('semana')).toBeInTheDocument();
    expect(window.location.search).toBe('');
  });
});

describe('Agenda: a degustação coletiva', { timeout: 20_000 }, () => {
  // Hoje, 15h: entre o follow up das 14h (h1) e a reunião das 16h (h2).
  const COLETIVA = degustacao({ id: 'deg-1', inicio: instanteDeBrasilia('2026-09-27', '15:00'), inscritos: 3, confirmados: 2, pedidos: 1 });
  const CLIENTES = [
    naColetiva(COLETIVA, { id: 'k1', nome: 'Kátia Coletiva' }),
    naColetiva(COLETIVA, { id: 'k2', nome: 'Lucas Coletiva' }),
    naColetiva(COLETIVA, { id: 'k3', nome: 'Márcia Pedido', status: 'solicitado', origem: 'ia', criado_em: '2026-09-27T14:00:00Z' }),
  ];
  const linhasEm = (el: HTMLElement) => Array.from(el.querySelectorAll('li'))
    .map((li) => li.getAttribute('data-compromisso') ?? li.getAttribute('data-degustacao'));
  const abrirMenu = () => fireEvent.keyDown(screen.getByRole('button', { name: 'Mais opções da agenda' }), { key: 'Enter' });

  it('no Hoje, os clientes da coletiva viram uma linha só, que abre o painel; o pedido segue por cliente', async () => {
    sessionStorage.setItem('crm.agenda.responsavel', '[]');
    dados.pendentes = [...LISTA, ...CLIENTES];
    dados.degustacoes = [COLETIVA];
    await montar();

    const hoje = bloco('Hoje');
    // Uma linha pela hora, e nenhum cliente dela solto.
    expect(linhasEm(hoje)).toEqual(['h1', 'deg-1', 'h2', 'o1']);
    const linha = hoje.querySelector('[data-degustacao="deg-1"]') as HTMLElement;
    expect(linha).toHaveTextContent('15h');
    expect(linha).toHaveTextContent('Degustação coletiva');
    expect(linha).toHaveTextContent('3 de 8 vagas');
    expect(linha).toHaveTextContent('1 a confirmar');
    expect(within(hoje).queryByText('Kátia Coletiva')).toBeNull();

    // Confirmar é de cada cliente: o pedido da coletiva fica na lista de pedidos.
    expect(nomesEm(bloco('Pedidos esperando confirmação'))).toEqual(['p1', 'k3']);

    fireEvent.click(within(linha).getByRole('button'));
    expect(screen.getByTestId('degustacao-painel')).toHaveTextContent('deg-1');
  });

  it('nos atrasados, a coletiva de ontem é uma linha com quantos esperam baixa', async () => {
    sessionStorage.setItem('crm.agenda.responsavel', '[]');
    const ontem = degustacao({ id: 'deg-ontem', inicio: instanteDeBrasilia('2026-09-26', '15:00'), inscritos: 2, confirmados: 2 });
    dados.pendentes = [naColetiva(ontem, { id: 'o-1', nome: 'Olga' }), naColetiva(ontem, { id: 'o-2', nome: 'Pedro' })];
    dados.degustacoes = [ontem];
    await montar();

    const atrasados = bloco('Atrasados');
    expect(linhasEm(atrasados)).toEqual(['deg-ontem']);
    expect(atrasados).toHaveTextContent('2 clientes esperam baixa');
    expect(atrasados).toHaveTextContent('ontem');
  });

  it('no Hoje, a coletiva que já acabou sai quando todos tiveram baixa, e fica enquanto alguém espera', async () => {
    sessionStorage.setItem('crm.agenda.responsavel', '[]');
    // As duas de manhã, já acabadas (agora é meio-dia). inscritos conta quem
    // teve baixa: por ele só, a coletiva feita ficava no Hoje sem nada a fazer.
    const feita = degustacao({
      id: 'deg-feita', inicio: instanteDeBrasilia('2026-09-27', '08:00'), inscritos: 2, confirmados: 0, pedidos: 0,
    });
    const comPedido = degustacao({
      id: 'deg-pedido', inicio: instanteDeBrasilia('2026-09-27', '09:00'), inscritos: 2, confirmados: 0, pedidos: 1,
    });
    dados.pendentes = [
      ...LISTA,
      naColetiva(comPedido, { id: 'k9', nome: 'Nina Pedido', status: 'solicitado', origem: 'ia', criado_em: '2026-09-27T11:00:00Z' }),
    ];
    dados.degustacoes = [feita, comPedido];
    await montar();

    expect(linhasEm(bloco('Hoje'))).toEqual(['deg-pedido', 'h1', 'h2', 'o1']);
  });

  it('"Meus" mostra a coletiva de que a pessoa é responsável, e a de outra pessoa só com cliente dela', async () => {
    const minha = degustacao({ id: 'deg-minha', inicio: instanteDeBrasilia('2026-09-27', '16:00') });
    const daCarla = degustacao({ id: 'deg-carla', inicio: instanteDeBrasilia('2026-09-27', '17:00'), responsavel_usuario_id: 'u-carla' });
    const comCliente = degustacao({
      id: 'deg-cliente', inicio: instanteDeBrasilia('2026-09-27', '18:00'), responsavel_usuario_id: 'u-carla', inscritos: 1,
    });
    // A pessoa participa do compromisso do cliente: a coletiva dele entra em "Meus".
    dados.pendentes = [naColetiva(comCliente, { id: 'q1', nome: 'Quitéria', participantes_usuario_ids: ['u-eu'] })];
    dados.degustacoes = [minha, daCarla, comCliente];
    await montar();

    expect(linhasEm(bloco('Hoje'))).toEqual(['deg-minha', 'deg-cliente']);
    expect(screen.getByText(/O filtro está escondendo 1 do time/)).toBeInTheDocument();
  });

  it('na Semana vão as coletivas ativas; o bloco abre o painel e "Pôr cliente" abre o formulário já nela', async () => {
    sessionStorage.setItem('crm.agenda.visao', '"semana"');
    sessionStorage.setItem('crm.agenda.responsavel', '[]');
    const outroBuffet = degustacao({ id: 'deg-sem', inicio: instanteDeBrasilia('2026-10-03', '14:00'), empresa_id: 'emp-2', inscritos: 1 });
    const cancelada = degustacao({ id: 'deg-cancelada', inicio: instanteDeBrasilia('2026-10-02', '14:00'), status: 'cancelada' });
    dados.periodo = [naColetiva(outroBuffet, { id: 'k1', nome: 'Kátia Coletiva' })];
    dados.degustacoes = [outroBuffet, cancelada];
    await montar();

    const semana = screen.getByTestId('semana');
    expect(semana.querySelector('[data-degustacao="deg-cancelada"]')).toBeNull();
    // O cliente vai junto: a Semana é que junta ele no bloco.
    expect(semana.querySelector('[data-compromisso="k1"]')).not.toBeNull();

    fireEvent.click(within(semana).getByRole('button', { name: 'Coletiva deg-sem' }));
    expect(screen.getByTestId('degustacao-painel')).toHaveTextContent('deg-sem');

    fireEvent.click(screen.getByRole('button', { name: 'Pôr cliente' }));
    const form = screen.getByTestId('compromisso-form');
    expect(form).toHaveTextContent('novo');
    expect(JSON.parse(form.getAttribute('data-inicial')!)).toEqual({
      tipo: 'degustacao_coletiva', degustacao_id: 'deg-sem', inicio: outroBuffet.inicio, fim: outroBuffet.fim,
      meio: 'presencial_buffet', responsavel_usuario_id: 'u-eu',
    });
    // O buffet é o da degustação, e não o do seletor.
    expect(form.getAttribute('data-empresa')).toBe('emp-2');
  });

  it('na Semana, "Meus" leva a coletiva da pessoa e esconde a da outra', async () => {
    sessionStorage.setItem('crm.agenda.visao', '"semana"');
    dados.degustacoes = [
      degustacao({ id: 'deg-minha', inicio: instanteDeBrasilia('2026-10-01', '14:00') }),
      degustacao({ id: 'deg-carla', inicio: instanteDeBrasilia('2026-10-02', '14:00'), responsavel_usuario_id: 'u-carla' }),
    ];
    await montar();

    const semana = screen.getByTestId('semana');
    expect(semana.querySelector('[data-degustacao="deg-minha"]')).not.toBeNull();
    expect(semana.querySelector('[data-degustacao="deg-carla"]')).toBeNull();
    expect(screen.getByText(/O filtro está escondendo 1 compromisso do time neste período/)).toBeInTheDocument();
  });

  it('na Lista o cliente segue na linha dele, dizendo "Coletiva · 3 de 8"', async () => {
    sessionStorage.setItem('crm.agenda.visao', '"lista"');
    sessionStorage.setItem('crm.agenda.responsavel', '[]');
    dados.periodo = [CLIENTES[0]];
    dados.degustacoes = [COLETIVA];
    await montar();

    // A tabela e os cartões do celular estão os dois na página.
    expect(screen.getAllByText('Coletiva · 3 de 8').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Kátia Coletiva').length).toBeGreaterThan(0);
  });

  it('na Lista, a coletiva que já passou conta quem teve baixa uma vez só', async () => {
    sessionStorage.setItem('crm.agenda.visao', '"lista"');
    sessionStorage.setItem('crm.agenda.responsavel', '[]');
    // inscritos já traz quem veio ou faltou: somar a baixa da lista por cima dava "4 de 8".
    const passada = degustacao({
      id: 'deg-velha', inicio: instanteDeBrasilia('2026-09-26', '15:00'), inscritos: 2, confirmados: 0, pedidos: 0,
    });
    dados.periodo = [
      naColetiva(passada, { id: 'v1', nome: 'Vera Veio', status: 'realizado' }),
      naColetiva(passada, { id: 'v2', nome: 'Zeca Faltou', status: 'nao_compareceu' }),
    ];
    dados.degustacoes = [passada];
    await montar();

    expect(screen.getAllByText('Coletiva · 2 de 8').length).toBeGreaterThan(0);
    expect(screen.queryByText('Coletiva · 4 de 8')).toBeNull();
  });

  it('o menu tem "Nova degustação coletiva": abre no buffet do seletor e, salva, abre o painel', async () => {
    await montar();
    const invalidar = vi.spyOn(qc, 'invalidateQueries');

    abrirMenu();
    expect(screen.getByRole('menuitem', { name: /Ligar ao meu celular/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: /Nova degustação coletiva/ }));
    expect(screen.getByTestId('nova-degustacao')).toHaveTextContent('emp-1');

    fireEvent.click(screen.getByRole('button', { name: 'Salvar a degustação' }));
    expect(screen.getByTestId('degustacao-painel')).toHaveTextContent('deg-nova');
    expect(screen.queryByTestId('nova-degustacao')).toBeNull();
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['crm', 'compromissos'] });
  });

  it('sem buffet escolhido, "Nova degustação coletiva" fica desligada, com o aviso', async () => {
    const antes = dados.escopo;
    dados.escopo = { ...antes, empresaAlvo: null } as unknown as typeof antes;
    try {
      await montar();
      abrirMenu();
      const item = screen.getByRole('menuitem', { name: /Nova degustação coletiva/ });
      expect(item).toHaveAttribute('data-disabled');
      expect(item.parentElement).toHaveAttribute('title', 'Escolha um buffet no seletor para marcar um compromisso');
    } finally {
      dados.escopo = antes;
    }
  });

  it('quem só vê não cria degustação nem põe cliente', async () => {
    sessionStorage.setItem('crm.agenda.responsavel', '[]');
    dados.pendentes = [...CLIENTES];
    dados.degustacoes = [COLETIVA];
    const antes = dados.escopo;
    dados.escopo = { ...antes, podeEditar: false, podeCriar: false };
    try {
      await montar();
      // O painel abre para ver, mas sem o botão de pôr cliente.
      fireEvent.click(within(bloco('Hoje').querySelector('[data-degustacao="deg-1"]') as HTMLElement).getByRole('button'));
      expect(screen.getByTestId('degustacao-painel')).toHaveTextContent('deg-1');
      expect(screen.queryByRole('button', { name: 'Pôr cliente' })).toBeNull();

      abrirMenu();
      expect(screen.getByRole('menuitem', { name: /Ligar ao meu celular/ })).toBeInTheDocument();
      expect(screen.queryByRole('menuitem', { name: /Nova degustação coletiva/ })).toBeNull();
    } finally {
      dados.escopo = antes;
    }
  });
});

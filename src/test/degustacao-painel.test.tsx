// O painel da degustação e a janela de criar ou remarcar.
//
// O que este teste guarda:
//   1. o painel mostra o dia e a hora em Brasília ("sáb 03/10 · 14h às 16h"),
//      o local, o responsável e as vagas ("3 de 8 vagas"), mesmo com o horário
//      vindo do banco em UTC;
//   2. a lista de clientes com a etapa e o status; o clique abre o compromisso
//      do cliente, e quem saiu fica num grupo fechado no fim;
//   3. "Pôr cliente" chama quem abre o formulário e trava quando lotada;
//   4. cancelar pede confirmação (dizendo quantos clientes saem) e só então
//      chama cancelarDegustacao;
//   5. sem permissão de editar, na cancelada e na que já aconteceu (passou do
//      fim ou algum cliente já teve baixa), não há ação de mudar; na que já
//      aconteceu, a operação que sumiu ainda abre de novo;
//   6. o vínculo com a operação: o link quando há (só para quem abre
//      Operações), e abrir de novo quando não;
//   7. a janela nova grava início e fim em -03:00 (fim antes do início é no
//      dia seguinte) e as vagas; a remarcação chama mudarDegustacao; o erro do
//      banco vai para o aviso como veio;
//   8. na individual as vagas ficam em 1 e o horário vai pelo compromisso do
//      cliente, que é quem manda nela.
import type { ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { Compromisso, Degustacao } from '@/lib/agenda';

const toast = vi.hoisted(() => ({
  success: vi.fn((_t: string, _o?: unknown) => {}),
  error: vi.fn((_t: string, _o?: unknown) => {}),
  warning: vi.fn(), info: vi.fn(),
}));
vi.mock('sonner', () => ({ toast }));

// O cliente do banco não entra no teste (o de verdade fala com a rede já no import).
const cadeia = (): unknown => new Proxy(() => {}, {
  get: (_a, prop) => (prop === 'then' ? (ok: (v: unknown) => void) => ok({ data: null, error: null }) : cadeia),
  apply: () => cadeia(),
});
const clienteFalso = { from: () => cadeia(), rpc: () => cadeia(), schema: () => clienteFalso, auth: { getUser: async () => ({ data: { user: null } }) } };
vi.mock('@/integrations/supabase/client', () => ({
  supabase: clienteFalso, cal: () => clienteFalso, db: () => clienteFalso, urlDaTelaDeSenha: () => '',
}));

const store = vi.hoisted(() => ({
  criarDegustacao: vi.fn(async (p: Record<string, unknown>) => ({ id: 'deg-nova', operacao_id: 'op-nova', ...p })),
  mudarDegustacao: vi.fn(async (_id: string, _p: Record<string, unknown>) => undefined),
  obterDegustacao: vi.fn(async (id: string) => ({ id, remarcada: true })),
  cancelarDegustacao: vi.fn(async (_id: string) => undefined),
  abrirOperacaoDaDegustacao: vi.fn(async (_id: string) => 'op-2' as string | null),
  salvarCompromisso: vi.fn(async (p: Record<string, unknown>) => p),
}));
vi.mock('@/lib/crm-store', () => store);

// Listas CONSTANTES entre renders: um array novo a cada render faria os
// efeitos rodarem sem parar. Cada teste troca a referência antes de montar.
const dados = vi.hoisted(() => ({
  empresa: { empresaId: 'emp-1', podeEditar: true },
  escopo: { empresaAlvo: 'emp-1', empresaFiltro: 'emp-1', podeEditar: true, podeCriar: true, verTodos: false },
  degustacao: null as unknown,
  clientes: [] as unknown[],
  usuarios: [{ id: 'user-1', nome: 'Carla Souza', perfil: 'gestor' }, { id: 'user-2', nome: 'Rui Chef', perfil: 'membro' }],
  nomes: [{ id: 'user-1', nome: 'Carla Souza', tem_login: true }, { id: 'user-2', nome: 'Rui Chef', tem_login: true }],
  meu: 'user-1',
}));
const hooks = vi.hoisted(() => ({
  // A lista da equipe é a do buffet DA DEGUSTAÇÃO: o teste confere com quem ela foi chamada.
  useUsuarios: vi.fn((_empresa?: string | null) => ({ data: dados.usuarios })),
}));
vi.mock('@/hooks/use-crm', () => ({
  useCrm: () => dados.empresa,
  useDegustacao: () => ({ data: dados.degustacao, isLoading: false, isError: false }),
  useClientesDaDegustacao: () => ({ data: dados.clientes }),
  useUsuarios: hooks.useUsuarios,
  useNomesUsuarios: () => ({ data: dados.nomes }),
  useMeuUsuarioId: () => ({ data: dados.meu }),
}));
vi.mock('@/contexts/CrmEscopoContext', () => ({ useEscopo: () => dados.escopo }));
// As funcionalidades do grupo de acesso: cada teste parte com Operações liberada.
const acesso = vi.hoisted(() => ({ liberadas: new Set<string>() }));
vi.mock('@/hooks/use-acesso', () => ({ useAcesso: () => ({ pode: (k: string) => acesso.liberadas.has(k) }) }));

import DegustacaoPainel from '@/components/crm/DegustacaoPainel';
import NovaDegustacaoDialog from '@/components/crm/NovaDegustacaoDialog';

const ESCOPO_EDITA = dados.escopo;

// A coletiva de sábado, 03/10/2026, das 14h às 16h de Brasília, gravada em UTC
// como o banco devolve.
const degustacao = (d: Partial<Degustacao> = {}): Degustacao => ({
  id: 'deg-1', empresa_id: 'emp-1', tipo: 'degustacao_coletiva',
  inicio: '2026-10-03T17:00:00+00:00', fim: '2026-10-03T19:00:00+00:00',
  meio: 'presencial_buffet', local: null, responsavel_usuario_id: 'user-1', participantes_usuario_ids: [],
  vagas: 8, status: 'ativa', cancelado_em: null, observacoes: null, sequencia: 0, operacao_id: 'op-1',
  criado_por: null, criado_em: '2026-09-20T12:00:00Z', atualizado_em: '2026-09-20T12:00:00Z',
  inscritos: 3, confirmados: 2, pedidos: 1,
  ...d,
});

const cliente = (c: Partial<Compromisso> & { id: string; nome: string }): Compromisso => {
  const { nome, ...resto } = c;
  return {
    empresa_id: 'emp-1', inicio: '2026-10-03T17:00:00+00:00', fim: '2026-10-03T19:00:00+00:00',
    tipo: 'degustacao_coletiva', meio: 'presencial_buffet', motivo: null, local: null,
    lead_id: `lead-${c.id}`, cliente_id: `cli-${c.id}`, fornecedor_id: null,
    responsavel_usuario_id: 'user-1', participantes_usuario_ids: [],
    pessoas_cliente: null, quem_decide: null, decisor_vem: null, restricoes: [],
    cozinha_precisa: false, cozinha_o_que: null, cozinha_pessoas: null, pacote: 'Degustação coletiva', degustacao_id: 'deg-1',
    origem: 'equipe', status: 'confirmado', confirmado_em: null, confirmado_por: null,
    resultado: null, classificacao: null, baixa_em: null, baixa_por: null,
    anterior_id: null, proximo_id: null, follow_up_seq: null, rascunho: null, sequencia: 0,
    cancelado_em: null, criado_por: null, criado_em: '2026-09-21T12:00:00Z', atualizado_em: '2026-09-21T12:00:00Z',
    cliente: { nome }, fornecedor: null, lead: { titulo: `Casamento de ${nome}`, etapa_funil: 'visita' },
    ...resto,
  };
};

const CLIENTES: Compromisso[] = [
  cliente({ id: 'c1', nome: 'Juliana' }),
  cliente({ id: 'c2', nome: 'Paula', status: 'solicitado', origem: 'ia', lead: { titulo: 'Aniversário da Paula', etapa_funil: 'qualificado' } }),
  cliente({ id: 'c3', nome: 'Beatriz' }),
  cliente({ id: 'c4', nome: 'Marcos', status: 'cancelado' }),
];

let qc: QueryClient;
const montar = (ui: ReactNode) => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.spyOn(qc, 'invalidateQueries');
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
};

const nomeDoUsuario = (id: string | null) => (id === 'user-1' ? 'Carla Souza' : id === 'user-2' ? 'Rui Chef' : '');

const abrirPainel = (extra: { onAbrirCliente?: (c: Compromisso) => void; onAdicionarCliente?: (d: Degustacao) => void; onFechar?: () => void } = {}) => {
  const props = {
    onAbrirCliente: extra.onAbrirCliente ?? vi.fn(),
    onAdicionarCliente: extra.onAdicionarCliente ?? vi.fn(),
    onFechar: extra.onFechar ?? vi.fn(),
  };
  montar(<DegustacaoPainel degustacaoId="deg-1" nomeDoUsuario={nomeDoUsuario} {...props} />);
  return props;
};

/** O dropdown do app é um botão `combobox` com a escolha atual escrita dentro. */
const dropdownCom = (texto: string) => {
  const alvo = screen.getAllByRole('combobox').find((b) => (b.textContent ?? '').includes(texto));
  if (!alvo) throw new Error(`Nenhum dropdown mostrando "${texto}"`);
  return alvo;
};
const escolher = async (de: string, para: string) => {
  fireEvent.click(dropdownCom(de));
  fireEvent.click(await screen.findByRole('option', { name: para }));
};

const chaves = () => (qc.invalidateQueries as unknown as { mock: { calls: [{ queryKey: unknown[] }][] } })
  .mock.calls.map((c) => c[0].queryKey);

beforeEach(() => {
  vi.clearAllMocks();
  // Só o relógio é de mentira: segunda, 28/09/2026. O sábado 03/10 não é
  // "hoje" nem "amanhã".
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-09-28T15:00:00Z'));
  dados.escopo = ESCOPO_EDITA;
  dados.degustacao = degustacao();
  dados.clientes = CLIENTES;
  acesso.liberadas = new Set(['crm', 'operacoes']);
});
afterEach(() => vi.useRealTimers());

describe('DegustacaoPainel', () => {
  it('mostra o dia e a hora em Brasília, o local, o responsável e as vagas', () => {
    abrirPainel();
    expect(screen.getByRole('heading', { name: 'Degustação coletiva' })).toBeInTheDocument();
    expect(screen.getByText('sáb 03/10 · 14h às 16h')).toBeInTheDocument();
    expect(screen.getByText('No buffet')).toBeInTheDocument();
    expect(screen.getByText('Responsável: Carla Souza')).toBeInTheDocument();
    expect(screen.getByTestId('vagas')).toHaveTextContent('3 de 8 vagas');
    expect(screen.getByText(/1 pedido esperando/)).toBeInTheDocument();
    expect(screen.queryByText('Lotada')).not.toBeInTheDocument();
  });

  it('perto de hoje o dia ganha o "amanhã" na frente, e o local fora aparece escrito', () => {
    dados.degustacao = degustacao({
      inicio: '2026-09-29T13:00:00-03:00', fim: '2026-09-29T14:30:00-03:00',
      meio: 'presencial_fora', local: 'Salão Jardim, Rua das Flores 10',
    });
    abrirPainel();
    expect(screen.getByText('amanhã, ter 29/09 · 13h às 14h30')).toBeInTheDocument();
    expect(screen.getByText('Salão Jardim, Rua das Flores 10')).toBeInTheDocument();
  });

  it('lista os clientes com a etapa e o status, e o clique abre o compromisso do cliente', () => {
    const { onAbrirCliente } = abrirPainel();
    const lista = screen.getByRole('region', { name: 'Clientes da degustação' });

    const juliana = within(lista).getByRole('button', { name: /Juliana/ });
    expect(juliana).toHaveTextContent('Confirmado');
    expect(juliana).toHaveTextContent('Degustação ou visita');
    const paula = within(lista).getByRole('button', { name: /Paula/ });
    expect(paula).toHaveTextContent('Solicitado');
    expect(paula).toHaveTextContent('Qualificado');

    fireEvent.click(juliana);
    expect(onAbrirCliente).toHaveBeenCalledWith(CLIENTES[0]);

    // Quem cancelou fica no fim, num grupo fechado.
    expect(within(lista).queryByRole('button', { name: /Marcos/ })).not.toBeInTheDocument();
    const grupo = within(lista).getByRole('button', { name: 'Saíram da degustação (1)' });
    expect(grupo).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(grupo);
    const marcos = within(lista).getByRole('button', { name: /Marcos/ });
    expect(marcos).toHaveTextContent('Cancelado');
    const ordem = within(lista).getAllByRole('button').map((b) => b.getAttribute('data-cliente')).filter(Boolean);
    expect(ordem).toEqual(['c1', 'c2', 'c3', 'c4']);
  });

  it('"Pôr cliente" chama quem abre o formulário, com a degustação', () => {
    const { onAdicionarCliente } = abrirPainel();
    const botao = screen.getByRole('button', { name: /Pôr cliente/ });
    expect(botao.parentElement).not.toHaveAttribute('title');
    fireEvent.click(botao);
    expect(onAdicionarCliente).toHaveBeenCalledWith(dados.degustacao);
    // Antes do fim e sem baixa, nada de aviso de que já aconteceu.
    expect(screen.queryByText('A degustação já aconteceu')).not.toBeInTheDocument();
  });

  it('lotada, "Pôr cliente" fica desabilitado e diz por quê', () => {
    dados.degustacao = degustacao({ inscritos: 8, confirmados: 8, pedidos: 0 });
    const { onAdicionarCliente } = abrirPainel();
    const botao = screen.getByRole('button', { name: /Pôr cliente/ });
    expect(botao).toBeDisabled();
    // O title mora em volta: o botão desligado não recebe o mouse
    // (pointer-events-none) e nunca mostraria o dele.
    expect(botao).not.toHaveAttribute('title');
    expect(botao.parentElement).toHaveAttribute('title', 'A degustação está lotada: 8 de 8 vagas');
    expect(screen.getByText('Lotada')).toBeInTheDocument();
    fireEvent.click(botao);
    expect(onAdicionarCliente).not.toHaveBeenCalled();
  });

  it('cancelar pede confirmação, diz quantos clientes saem e chama cancelarDegustacao', async () => {
    const { onFechar } = abrirPainel();
    fireEvent.click(screen.getByRole('button', { name: /Cancelar a degustação/ }));
    expect(store.cancelarDegustacao).not.toHaveBeenCalled();

    const confirmacao = screen.getByRole('dialog', { name: 'Cancelar a degustação?' });
    expect(within(confirmacao).getByText(
      'Os 3 clientes saem da degustação, os negócios voltam para Qualificado e a operação sai de Operações.',
    )).toBeInTheDocument();
    fireEvent.click(within(confirmacao).getByRole('button', { name: 'Cancelar a degustação' }));

    await waitFor(() => expect(store.cancelarDegustacao).toHaveBeenCalledWith('deg-1'));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Degustação cancelada'));
    expect(onFechar).toHaveBeenCalled();
    expect(chaves()).toEqual(expect.arrayContaining([['crm', 'compromissos'], ['crm', 'leads']]));
  });

  it('o erro do banco ao cancelar vai para o aviso como veio', async () => {
    store.cancelarDegustacao.mockRejectedValueOnce({ message: 'Sem permissão para mudar esta degustação' });
    const { onFechar } = abrirPainel();
    fireEvent.click(screen.getByRole('button', { name: /Cancelar a degustação/ }));
    const confirmacao = screen.getByRole('dialog', { name: 'Cancelar a degustação?' });
    fireEvent.click(within(confirmacao).getByRole('button', { name: 'Cancelar a degustação' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Sem permissão para mudar esta degustação'));
    expect(onFechar).not.toHaveBeenCalled();
  });

  it('sem permissão de editar não há ações de mudar, mas o cliente e a operação abrem', () => {
    dados.escopo = { ...ESCOPO_EDITA, podeEditar: false };
    const { onAbrirCliente } = abrirPainel();
    expect(screen.queryByRole('button', { name: /Pôr cliente/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remarcar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Cancelar a degustação/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Abrir a operação' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Juliana/ }));
    expect(onAbrirCliente).toHaveBeenCalled();
  });

  it('cancelada mostra o selo, quem saiu à vista e nenhuma ação de mudar', () => {
    dados.degustacao = degustacao({ status: 'cancelada', operacao_id: null, inscritos: 0, confirmados: 0, pedidos: 0 });
    dados.clientes = [cliente({ id: 'c1', nome: 'Juliana', status: 'cancelado' })];
    abrirPainel();
    expect(screen.getByText('Cancelada')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Pôr cliente/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remarcar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Cancelar a degustação/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Abrir a operação de novo/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Juliana/ })).toBeInTheDocument();
  });

  it('a que já passou do fim não remarca, não cancela e não põe cliente, e diz por quê', () => {
    // Sexta, 25/09, das 14h às 16h: antes de "agora" (segunda, 28/09). Ninguém
    // teve baixa ainda: a baixa de cada cliente é que falta.
    dados.degustacao = degustacao({
      inicio: '2026-09-25T17:00:00+00:00', fim: '2026-09-25T19:00:00+00:00', inscritos: 3, confirmados: 2, pedidos: 1,
    });
    const { onAbrirCliente } = abrirPainel();
    expect(screen.queryByRole('button', { name: /Pôr cliente/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remarcar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Cancelar a degustação/ })).not.toBeInTheDocument();
    expect(screen.getByText('A degustação já aconteceu')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sobre a degustação que já aconteceu' })).toBeInTheDocument();
    // A baixa continua de cada cliente.
    fireEvent.click(screen.getByRole('button', { name: /Juliana/ }));
    expect(onAbrirCliente).toHaveBeenCalledWith(CLIENTES[0]);
  });

  it('um cliente com baixa já encerra a degustação, mesmo antes do fim', () => {
    dados.degustacao = degustacao({ inscritos: 3, confirmados: 1, pedidos: 1 });
    dados.clientes = [cliente({ id: 'c1', nome: 'Juliana', status: 'realizado' }), ...CLIENTES.slice(1)];
    abrirPainel();
    expect(screen.queryByRole('button', { name: /Pôr cliente/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remarcar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Cancelar a degustação/ })).not.toBeInTheDocument();
    expect(screen.getByText('A degustação já aconteceu')).toBeInTheDocument();
  });

  it('enquanto a lista não chega, a conta da view já diz que alguém teve baixa', () => {
    // inscritos conta quem veio ou faltou; confirmados e pedidos, não.
    dados.degustacao = degustacao({ inscritos: 3, confirmados: 1, pedidos: 1 });
    dados.clientes = undefined as unknown as unknown[];
    abrirPainel();
    expect(screen.queryByRole('button', { name: /Cancelar a degustação/ })).not.toBeInTheDocument();
    expect(screen.getByText('A degustação já aconteceu')).toBeInTheDocument();
  });

  it('na que já aconteceu, a operação que sumiu ainda abre de novo', async () => {
    dados.degustacao = degustacao({
      inicio: '2026-09-25T17:00:00+00:00', fim: '2026-09-25T19:00:00+00:00', operacao_id: null,
    });
    abrirPainel();
    expect(screen.queryByRole('button', { name: /Cancelar a degustação/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir a operação de novo' }));
    await waitFor(() => expect(store.abrirOperacaoDaDegustacao).toHaveBeenCalledWith('deg-1'));
  });

  it('quem só vê a que já aconteceu não recebe o aviso das ações', () => {
    dados.escopo = { ...ESCOPO_EDITA, podeEditar: false };
    dados.degustacao = degustacao({ inicio: '2026-09-25T17:00:00+00:00', fim: '2026-09-25T19:00:00+00:00' });
    abrirPainel();
    expect(screen.queryByText('A degustação já aconteceu')).not.toBeInTheDocument();
  });

  it('com a operação, o link leva para ela em Operações', () => {
    abrirPainel();
    expect(screen.getByRole('link', { name: 'Abrir a operação' })).toHaveAttribute('href', '/operacoes/op-1');
    expect(screen.queryByRole('button', { name: /Abrir a operação de novo/ })).not.toBeInTheDocument();
  });

  it('sem acesso a Operações, a operação aparece escrita e sem link', () => {
    // O link fechava o painel e a rota de Operações devolvia a pessoa para longe da agenda.
    acesso.liberadas = new Set(['crm']);
    abrirPainel();
    expect(screen.queryByRole('link', { name: 'Abrir a operação' })).not.toBeInTheDocument();
    expect(screen.getByText('A operação está em Operações')).toBeInTheDocument();
  });

  it('sem a operação, "Abrir a operação de novo" chama o banco', async () => {
    dados.degustacao = degustacao({ operacao_id: null });
    abrirPainel();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir a operação de novo' }));
    await waitFor(() => expect(store.abrirOperacaoDaDegustacao).toHaveBeenCalledWith('deg-1'));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('A operação da degustação voltou para Operações'));
    expect(chaves()).toEqual(expect.arrayContaining([['crm', 'compromissos']]));
  });

  it('o erro ao abrir a operação de novo vai para o aviso como veio', async () => {
    store.abrirOperacaoDaDegustacao.mockRejectedValueOnce({ message: 'Sem permissão para abrir a operação desta degustação' });
    dados.degustacao = degustacao({ operacao_id: null });
    abrirPainel();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir a operação de novo' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Sem permissão para abrir a operação desta degustação'));
  });

  it('Remarcar abre a janela com a degustação', () => {
    abrirPainel();
    fireEvent.click(screen.getByRole('button', { name: /Remarcar/ }));
    const janela = screen.getByRole('dialog', { name: /Remarcar a degustação/ });
    expect(within(janela).getByLabelText(/^Início \*/)).toHaveValue('14:00');
  });
});

describe('NovaDegustacaoDialog', () => {
  const abrirNova = (inicial = { data: '2026-10-03', hora: '14:00' }) => {
    const onSalva = vi.fn();
    const onFechar = vi.fn();
    montar(<NovaDegustacaoDialog aberto onFechar={onFechar} empresaId="emp-1" inicial={inicial} onSalva={onSalva} />);
    return { onSalva, onFechar };
  };
  const abrirRemarcar = (d: Degustacao = degustacao()) => {
    const onSalva = vi.fn();
    montar(<NovaDegustacaoDialog aberto onFechar={vi.fn()} empresaId="emp-outra" degustacao={d} onSalva={onSalva} />);
    return { onSalva };
  };

  it('a nova grava criarDegustacao com início e fim em -03:00, as vagas e quem está logado', async () => {
    const { onSalva, onFechar } = abrirNova();
    expect(screen.getByRole('heading', { name: /Nova degustação coletiva/ })).toBeInTheDocument();
    // Padrões: 2 horas, 8 vagas, no buffet.
    expect(dropdownCom('2h')).toBeInTheDocument();
    expect(dropdownCom('Presencial no buffet')).toBeInTheDocument();
    expect(screen.getByRole('spinbutton')).toHaveValue(8);
    expect(screen.getByTestId('termina')).toHaveTextContent('16h');

    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '12' } });
    await escolher('2h', '2h30');
    expect(screen.getByTestId('termina')).toHaveTextContent('16h30');
    fireEvent.click(screen.getByRole('button', { name: 'Criar degustação' }));

    await waitFor(() => expect(store.criarDegustacao).toHaveBeenCalled());
    const payload = store.criarDegustacao.mock.calls[0][0];
    expect(payload).toEqual({
      empresa_id: 'emp-1',
      tipo: 'degustacao_coletiva',
      inicio: '2026-10-03T14:00:00-03:00',
      fim: '2026-10-03T16:30:00-03:00',
      meio: 'presencial_buffet',
      local: null,
      responsavel_usuario_id: 'user-1',
      vagas: 12,
      observacoes: null,
    });
    expect(toast.success).toHaveBeenCalledWith('Degustação criada. A operação dela já está em Operações.');
    expect(onSalva).toHaveBeenCalledWith(expect.objectContaining({ id: 'deg-nova' }));
    expect(onFechar).toHaveBeenCalled();
    expect(chaves()).toEqual(expect.arrayContaining([['crm', 'compromissos'], ['crm', 'leads']]));
  });

  it('fim antes do início é no dia seguinte: a das 23h termina à 1h do outro dia', async () => {
    abrirNova({ data: '2026-10-03', hora: '23:00' });
    expect(screen.getByTestId('termina')).toHaveTextContent('1h do dia seguinte');
    fireEvent.click(screen.getByRole('button', { name: 'Criar degustação' }));
    await waitFor(() => expect(store.criarDegustacao).toHaveBeenCalled());
    expect(store.criarDegustacao.mock.calls[0][0]).toMatchObject({
      inicio: '2026-10-03T23:00:00-03:00',
      fim: '2026-10-04T01:00:00-03:00',
    });
  });

  it('presencial fora pede o endereço e grava o local', async () => {
    abrirNova();
    await escolher('Presencial no buffet', 'Presencial fora');
    // Sem o endereço o campo fica em vermelho e o Criar travado.
    const criar = screen.getByRole('button', { name: 'Criar degustação' });
    expect(criar).toBeDisabled();
    expect(criar).toHaveAttribute('title', 'Preencha os campos com borda vermelha');
    expect(screen.getByPlaceholderText('Endereço').closest('label')).toHaveAttribute('data-falta', 'true');
    fireEvent.click(criar);
    expect(store.criarDegustacao).not.toHaveBeenCalled();

    fireEvent.change(screen.getByPlaceholderText('Endereço'), { target: { value: ' Salão Jardim ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar degustação' }));
    await waitFor(() => expect(store.criarDegustacao).toHaveBeenCalled());
    expect(store.criarDegustacao.mock.calls[0][0]).toMatchObject({ meio: 'presencial_fora', local: 'Salão Jardim' });
  });

  it('vagas fora de 1 a 200 não grava', async () => {
    abrirNova();
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '0' } });
    expect(screen.getByRole('spinbutton').closest('label')).toHaveAttribute('data-falta', 'true');
    expect(screen.getByRole('button', { name: 'Criar degustação' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Criar degustação' }));
    expect(store.criarDegustacao).not.toHaveBeenCalled();
  });

  it('o erro do banco ao criar vai para o aviso como veio', async () => {
    store.criarDegustacao.mockRejectedValueOnce({
      message: 'Esse horário já está ocupado: reunião em 03/10 às 14:00',
      code: '23P01',
    });
    const { onSalva } = abrirNova();
    fireEvent.click(screen.getByRole('button', { name: 'Criar degustação' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Esse horário já está ocupado: reunião em 03/10 às 14:00'));
    expect(toast.success).not.toHaveBeenCalled();
    expect(onSalva).not.toHaveBeenCalled();
  });

  it('a remarcação chama mudarDegustacao no buffet da degustação e devolve como ficou', async () => {
    const { onSalva } = abrirRemarcar();
    expect(screen.getByRole('heading', { name: /Remarcar a degustação/ })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Início \*/)).toHaveValue('14:00');
    fireEvent.change(screen.getByLabelText(/^Início \*/), { target: { value: '1500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(store.mudarDegustacao).toHaveBeenCalled());
    const [id, patch] = store.mudarDegustacao.mock.calls[0];
    expect(id).toBe('deg-1');
    expect(patch).toEqual({
      inicio: '2026-10-03T15:00:00-03:00',
      fim: '2026-10-03T17:00:00-03:00',
      meio: 'presencial_buffet',
      local: null,
      responsavel_usuario_id: 'user-1',
      vagas: 8,
      observacoes: null,
    });
    expect(store.criarDegustacao).not.toHaveBeenCalled();
    // A equipe do responsável é a do buffet da degustação, não a de quem abriu.
    expect(hooks.useUsuarios).toHaveBeenCalledWith('emp-1');
    expect(hooks.useUsuarios).not.toHaveBeenCalledWith('emp-outra');
    await waitFor(() => expect(store.obterDegustacao).toHaveBeenCalledWith('deg-1'));
    expect(onSalva).toHaveBeenCalledWith({ id: 'deg-1', remarcada: true });
    expect(toast.success).toHaveBeenCalledWith('Degustação remarcada: os clientes e a operação foram junto.');
    expect(chaves()).toEqual(expect.arrayContaining([['crm', 'compromissos'], ['crm', 'leads']]));
  });

  it('o erro do banco ao remarcar vai para o aviso como veio', async () => {
    store.mudarDegustacao.mockRejectedValueOnce({ message: 'Esse horário já está ocupado: reunião em 03/10 às 15:00' });
    const { onSalva } = abrirRemarcar();
    fireEvent.change(screen.getByLabelText(/^Início \*/), { target: { value: '1500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Esse horário já está ocupado: reunião em 03/10 às 15:00'));
    expect(onSalva).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('não deixa baixar as vagas para menos do que os clientes que já estão dentro', async () => {
    abrirRemarcar();
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '2' } });
    expect(screen.getByRole('spinbutton').closest('label')).toHaveAttribute('data-falta', 'true');
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(store.mudarDegustacao).not.toHaveBeenCalled();
  });

  it('na individual as vagas ficam em 1 e o horário vai pelo compromisso do cliente', async () => {
    dados.clientes = [cliente({ id: 'c1', nome: 'Juliana', tipo: 'degustacao_individual' })];
    abrirRemarcar(degustacao({ tipo: 'degustacao_individual', vagas: 1, inscritos: 1, confirmados: 1, pedidos: 0 }));
    const vagas = screen.getByRole('spinbutton');
    expect(vagas).toBeDisabled();
    expect(vagas).toHaveValue(1);
    expect(screen.getByRole('button', { name: 'Sobre: Vagas *' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Início \*/), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(store.salvarCompromisso).toHaveBeenCalled());
    expect(store.salvarCompromisso.mock.calls[0][0]).toEqual({
      id: 'c1',
      empresa_id: 'emp-1',
      inicio: '2026-10-03T10:00:00-03:00',
      fim: '2026-10-03T12:00:00-03:00',
      meio: 'presencial_buffet',
      local: null,
      responsavel_usuario_id: 'user-1',
    });
    // As observações não mudaram: a degustação em si não é tocada.
    expect(store.mudarDegustacao).not.toHaveBeenCalled();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Degustação remarcada'));
  });
});

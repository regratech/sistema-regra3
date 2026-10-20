// O WhatsApp como chave única do cliente, nas telas (pedido do dono em
// 28/09/2026: "a única coisa obrigatória é nome e telefone, o resto podemos
// pegar com o tempo, mas o telefone tem que ser chave única").
//
// O que este teste guarda:
//   1. no cadastro de cliente, nome e WhatsApp são os únicos obrigatórios e
//      ficam marcados em vermelho quando faltam;
//   2. WhatsApp que já é de outro cliente do buffet NÃO salva: a tela diz de
//      quem é e leva à ficha dessa pessoa (antes ela avisava e salvava);
//   3. no negócio, o cliente novo com o número de alguém vira "usar esse
//      cliente", e não um segundo cadastro da mesma pessoa;
//   4. o celular trocado no negócio também não pode ser de outro cliente.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import ClienteForm from '@/components/crm/ClienteForm';
import LeadForm from '@/components/crm/LeadForm';
import type { Cliente } from '@/lib/crm';

const toast = vi.hoisted(() => ({
  success: vi.fn((_texto: string, _op?: { description?: string }) => {}),
  error: vi.fn((_texto: string, _op?: { description?: string }) => {}),
  warning: vi.fn((_texto: string, _op?: { description?: string }) => {}),
  info: vi.fn(),
}));
vi.mock('sonner', () => ({ toast }));

// O cliente de verdade tenta falar com a rede já no import; as telas são
// testadas pelas chamadas do store, trocadas abaixo.
// vi.hoisted: a equipe do evento ordena pelo banco (useOrdemTabela), e isso
// traz o cliente já no import, antes de qualquer const deste arquivo existir.
const { clienteFalso } = vi.hoisted(() => {
  const cadeia = (): unknown => new Proxy(() => {}, {
    get: (_alvo, prop) => (prop === 'then'
      ? (ok: (v: unknown) => void) => ok({ data: null, error: null })
      : cadeia),
    apply: () => cadeia(),
  });
  const clienteFalso = { from: () => cadeia(), rpc: () => cadeia(), schema: (): unknown => clienteFalso, auth: { getUser: async () => ({ data: { user: null } }) } };
  return { clienteFalso };
});
vi.mock('@/integrations/supabase/client', () => ({
  supabase: clienteFalso, cal: () => clienteFalso, db: () => clienteFalso,
  urlDaTelaDeSenha: () => '',
}));

const aline = { id: 'cli-aline', nome: 'Aline', ativo: true };
/** O número da Aline, em qualquer formato (a conta de verdade é a do banco). */
const ehDaAline = (tel: string | null | undefined) => (tel ?? '').replace(/\D/g, '').endsWith('11984491012');

type Payload = Record<string, unknown>;
const store = vi.hoisted(() => ({
  salvarCliente: vi.fn(async (p: Record<string, unknown>) => ({ id: 'cli-novo', ...p })),
  clienteComTelefone: vi.fn(async (_empresa: string, _tel: string | null, _ignorar?: string | null) =>
    null as { id: string; nome: string; ativo: boolean } | null),
  buscarDocumentoDuplicado: vi.fn(async (_e: string, _d: string | null, _i?: string) => null as unknown),
  salvarLead: vi.fn(async (_p: Record<string, unknown>) => 'lead-1'),
  salvarFicha: vi.fn(async (_p: Record<string, unknown>) => undefined),
  salvarEquipeDoLead: vi.fn(async (_p: Record<string, unknown>) => undefined),
  listarCompromissosDoLead: vi.fn(async (_id: string) => [] as unknown[]),
}));
vi.mock('@/lib/crm-store', () => store);
vi.mock('@/components/crm/AgendaDoNegocio', () => ({ default: () => null }));
vi.mock('@/components/crm/HistoricoDoNegocio', () => ({ default: () => null }));

// Listas CONSTANTES: um array novo a cada render faria os efeitos rodarem sem parar.
const dados = vi.hoisted(() => ({
  empresa: { empresaId: 'emp-1' },
  escopo: { empresaAlvo: 'emp-1', podeEditar: true },
  clientes: [
    { id: 'cli-1', nome: 'Juliana', telefone: '+5511987650001', email: null, origem: null, empresa_id: 'emp-1' },
    { id: 'cli-aline', nome: 'Aline', telefone: '+5511984491012', email: null, origem: null, empresa_id: 'emp-1' },
  ],
  /** A lista que o seletor recebe agora (troca quando um teste cadastra alguém). */
  lista: [] as unknown[],
  comPaula: [] as unknown[],
  vazia: [] as unknown[],
  tipos: [{ id: 'tipo-1', nome: 'Aniversário infantil' }],
}));
vi.mock('@/hooks/use-crm', () => ({
  useCrm: () => dados.empresa,
  useClientes: () => ({ data: dados.lista }),
  useFornecedores: () => ({ data: dados.vazia }),
  useUsuarios: () => ({ data: dados.vazia }),
  usePessoasDoBuffet: () => ({ data: dados.vazia }),
  useTiposEvento: () => ({ data: dados.tipos }),
  useFicha: () => ({ data: null, isSuccess: true, isError: false }),
  useEquipe: () => ({ data: dados.vazia }),
  useEquipeDoLead: () => ({ data: dados.vazia, isSuccess: true }),
}));
vi.mock('@/contexts/CrmEscopoContext', () => ({ useEscopo: () => dados.escopo }));

dados.comPaula = [
  ...dados.clientes,
  { id: 'cli-novo', nome: 'Paula', telefone: '+5521998765432', email: null, origem: null, empresa_id: 'emp-1' },
];

beforeEach(() => {
  vi.clearAllMocks();
  dados.lista = dados.clientes;
  store.clienteComTelefone.mockImplementation(async (_e, tel, ignorar) =>
    (ehDaAline(tel) && ignorar !== aline.id ? aline : null));
  store.salvarCliente.mockImplementation(async (p) => ({ id: 'cli-novo', ...p }));
  store.buscarDocumentoDuplicado.mockImplementation(async () => null);
  store.salvarFicha.mockImplementation(async () => undefined);
});

const envolver = (ui: React.ReactNode) => render(
  <MemoryRouter>
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {ui}
    </QueryClientProvider>
  </MemoryRouter>,
);

/** Os rótulos com a borda vermelha de "falta preencher". */
const marcados = () => Array.from(document.querySelectorAll('label[data-falta]'))
  .map((l) => l.querySelector('span')?.firstChild?.textContent?.trim());

const salvar = () => fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

describe('ClienteForm: nome e WhatsApp são os únicos obrigatórios', () => {
  // Desde 16/10/2026 o obrigatório abre marcado (antes só depois de tentar
  // salvar) e o Salvar fica travado até ele ser preenchido.
  it('sem nome não salva: abre com nome e WhatsApp marcados e o Salvar travado', async () => {
    envolver(<ClienteForm aberto onFechar={vi.fn()} />);
    expect(marcados()).toEqual(['Nome completo *', 'WhatsApp *']);
    const botao = screen.getByRole('button', { name: 'Salvar' });
    expect(botao).toBeDisabled();
    expect(botao).toHaveAttribute('title', 'Preencha os campos com borda vermelha');
    salvar();
    expect(store.salvarCliente).not.toHaveBeenCalled();
  });

  it('com nome e sem WhatsApp também não salva, e o WhatsApp fica marcado', async () => {
    envolver(<ClienteForm aberto onFechar={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText('Nome do contratante'), { target: { value: 'Marina' } });
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    salvar();
    expect(marcados()).toEqual(['WhatsApp *']);
    // A caixa do telefone é um div com o país e o número: a borda vermelha
    // do campo que falta vale para ela também.
    expect(screen.getByText('WhatsApp *').closest('label')).toHaveClass('[&_div.glass-input]:!border-destructive');
    expect(screen.getByRole('button', { name: 'Essencial' })).toHaveAttribute('data-alerta');
    expect(store.salvarCliente).not.toHaveBeenCalled();
  });

  it('com os dois, salva: o resto é opcional e o telefone vai em E.164', async () => {
    const onFechar = vi.fn();
    envolver(<ClienteForm aberto onFechar={onFechar} />);
    fireEvent.change(screen.getByPlaceholderText('Nome do contratante'), { target: { value: 'Marina' } });
    fireEvent.change(screen.getByLabelText('WhatsApp'), { target: { value: '(21) 99876-5432' } });
    salvar();
    await waitFor(() => expect(store.salvarCliente).toHaveBeenCalled());
    expect(store.salvarCliente.mock.calls[0][0]).toMatchObject({
      nome: 'Marina', telefone: '+5521998765432', empresa_id: 'emp-1',
    });
    expect(toast.success).toHaveBeenCalledWith('Cliente cadastrado.');
    expect(onFechar).toHaveBeenCalled();
  });

  it('o cadastro da Aline, gravado com o DDI dobrado, sai consertado no salvar', async () => {
    const gravada = { ...dados.clientes[1], telefone: '+555511984491012', tipo_pessoa: 'pf', tags: [], restricoes: [] } as unknown as Cliente;
    envolver(<ClienteForm aberto cliente={gravada} onFechar={vi.fn()} />);
    expect((screen.getByLabelText('WhatsApp') as HTMLInputElement).value).toBe('(11) 98449-1012');
    salvar();
    await waitFor(() => expect(store.salvarCliente).toHaveBeenCalled());
    expect((store.salvarCliente.mock.calls[0][0] as Payload).telefone).toBe('+5511984491012');
    // O próprio cliente não conta como repetido.
    expect(store.clienteComTelefone).toHaveBeenCalledWith('emp-1', '+5511984491012', 'cli-aline');
  });
});

describe('ClienteForm: WhatsApp que já é de outro cliente', () => {
  const digitarAline = () => {
    fireEvent.change(screen.getByPlaceholderText('Nome do contratante'), { target: { value: 'Aline Souza' } });
    fireEvent.change(screen.getByLabelText('WhatsApp'), { target: { value: '(11) 98449-1012' } });
  };

  it('mostra de quem é, com o caminho para a ficha, e não salva', async () => {
    envolver(<ClienteForm aberto onFechar={vi.fn()} />);
    digitarAline();
    const aviso = await screen.findByRole('alert');
    expect(aviso).toHaveTextContent('O número já está no cadastro de Aline.');
    expect(within(aviso).getByRole('link', { name: 'Abrir o cadastro de Aline' }))
      .toHaveAttribute('href', '/cadastros/clientes/cli-aline');
    expect(marcados()).toContain('WhatsApp *');

    // Desde 16/10/2026 o Salvar trava com o número de outro cliente: o aviso
    // logo abaixo do campo já diz de quem é.
    const botao = screen.getByRole('button', { name: 'Salvar' });
    expect(botao).toBeDisabled();
    expect(botao).toHaveAttribute('title', 'Este WhatsApp já é de outro cliente');
    salvar();
    expect(store.salvarCliente).not.toHaveBeenCalled();
  });

  it('o aviso antigo de "salvo mesmo assim" não existe mais para o telefone', async () => {
    envolver(<ClienteForm aberto onFechar={vi.fn()} />);
    digitarAline();
    await screen.findByRole('alert');
    salvar();
    expect(toast.warning).not.toHaveBeenCalled();
    expect(store.salvarCliente).not.toHaveBeenCalled();
  });

  it('quem abriu pelo seletor pode usar o cliente que já existe', async () => {
    const onUsarExistente = vi.fn();
    const onFechar = vi.fn();
    envolver(<ClienteForm aberto onFechar={onFechar} onUsarExistente={onUsarExistente} />);
    digitarAline();
    fireEvent.click(await screen.findByRole('button', { name: 'Usar Aline' }));
    expect(onUsarExistente).toHaveBeenCalledWith(aline);
    expect(onFechar).toHaveBeenCalled();
    expect(store.salvarCliente).not.toHaveBeenCalled();
  });

  it('sem o seletor, o aviso só oferece abrir a ficha', async () => {
    envolver(<ClienteForm aberto onFechar={vi.fn()} />);
    digitarAline();
    await screen.findByRole('alert');
    expect(screen.queryByRole('button', { name: 'Usar Aline' })).not.toBeInTheDocument();
  });

  it('o número cadastrado por outra pessoa entre a conferência e o salvar: o banco recusa e a tela avisa igual', async () => {
    // A conferência não vê ninguém; o índice único do banco vê.
    store.clienteComTelefone.mockImplementation(async () => null);
    store.salvarCliente.mockImplementation(async () => {
      throw Object.assign(new Error('O número já está no cadastro de Aline.'), { name: 'TelefoneJaCadastrado', cliente: aline });
    });
    envolver(<ClienteForm aberto onFechar={vi.fn()} />);
    digitarAline();
    salvar();
    const aviso = await screen.findByRole('alert');
    expect(aviso).toHaveTextContent('Aline');
    expect(toast.error.mock.calls[0][0]).toBe('Este WhatsApp já é de outro cliente.');
  });

  it('CPF repetido continua só aviso: salva e avisa', async () => {
    store.buscarDocumentoDuplicado.mockImplementation(async () => ({ id: 'cli-9', nome: 'Carla' }));
    envolver(<ClienteForm aberto onFechar={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText('Nome do contratante'), { target: { value: 'Marina' } });
    fireEvent.change(screen.getByLabelText('WhatsApp'), { target: { value: '(21) 99876-5432' } });
    fireEvent.change(screen.getByPlaceholderText('000.000.000-00'), { target: { value: '529.982.247-25' } });
    salvar();
    await waitFor(() => expect(store.salvarCliente).toHaveBeenCalled());
    expect(toast.warning).toHaveBeenCalled();
    expect(toast.warning.mock.calls[0][0]).toContain('Carla');
  });
});

describe('LeadForm: o cliente novo do negócio', () => {
  const abrirNovo = () => envolver(<LeadForm aberto lead={null} onFechar={vi.fn()} />);

  it('nome e WhatsApp obrigatórios no cliente criado na hora', async () => {
    abrirNovo();
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar' }));
    // Desde a abertura os dois ficam marcados e o Salvar parado (16/10/2026).
    expect(marcados()).toEqual(expect.arrayContaining(['Nome do cliente *', 'WhatsApp *']));
    const botao = screen.getByRole('button', { name: 'Salvar' });
    expect(botao).toBeDisabled();
    expect(botao).toHaveAttribute('title', 'Preencha os campos com borda vermelha');
    fireEvent.change(screen.getByLabelText(/Nome do cliente/), { target: { value: 'Paula' } });
    expect(marcados()).not.toContain('Nome do cliente *');
    expect(marcados()).toContain('WhatsApp *');
    expect(botao).toBeDisabled();
    salvar();
    expect(store.salvarCliente).not.toHaveBeenCalled();
    expect(store.salvarLead).not.toHaveBeenCalled();
  });

  it('WhatsApp de quem já é cliente: oferece usar esse cliente no negócio', { timeout: 30_000 }, async () => {
    abrirNovo();
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar' }));
    fireEvent.change(screen.getByLabelText(/Nome do cliente/), { target: { value: 'Aline Souza' } });
    fireEvent.change(screen.getByLabelText('WhatsApp do cliente'), { target: { value: '11984491012' } });

    const aviso = await screen.findByRole('alert');
    expect(aviso).toHaveTextContent('O número já está no cadastro de Aline.');
    // Assim o Salvar fica parado e não cria o segundo cadastro.
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    salvar();
    expect(store.salvarCliente).not.toHaveBeenCalled();

    fireEvent.click(within(aviso).getByRole('button', { name: 'Usar Aline neste negócio' }));
    // Voltou para "Cadastrado", com a Aline escolhida.
    expect(screen.queryByLabelText(/Nome do cliente/)).not.toBeInTheDocument();
    expect(screen.getAllByRole('combobox').some((b) => (b.textContent ?? '').includes('Aline'))).toBe(true);

    salvar();
    await waitFor(() => expect(store.salvarLead).toHaveBeenCalled());
    expect(store.salvarCliente).not.toHaveBeenCalled();
    expect(store.salvarLead.mock.calls[0][0]).toMatchObject({ cliente_id: 'cli-aline' });
  });

  it('WhatsApp livre: cria o cliente com o número em E.164 e o negócio ligado a ele', async () => {
    abrirNovo();
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar' }));
    fireEvent.change(screen.getByLabelText(/Nome do cliente/), { target: { value: 'Paula' } });
    fireEvent.change(screen.getByLabelText('WhatsApp do cliente'), { target: { value: '5521998765432' } });
    salvar();
    await waitFor(() => expect(store.salvarLead).toHaveBeenCalled());
    expect(store.salvarCliente.mock.calls[0][0]).toMatchObject({ nome: 'Paula', telefone: '+5521998765432' });
    expect(store.salvarLead.mock.calls[0][0]).toMatchObject({ cliente_id: 'cli-novo' });
  });

  it('o cliente novo leva o e-mail junto (o contato saiu da aba Evento em 29/09/2026)', async () => {
    abrirNovo();
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar' }));
    fireEvent.change(screen.getByLabelText(/Nome do cliente/), { target: { value: 'Paula' } });
    fireEvent.change(screen.getByLabelText('WhatsApp do cliente'), { target: { value: '5521998765432' } });
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: ' paula@exemplo.com.br ' } });
    salvar();
    await waitFor(() => expect(store.salvarCliente).toHaveBeenCalled());
    expect(store.salvarCliente.mock.calls[0][0]).toMatchObject({ nome: 'Paula', email: 'paula@exemplo.com.br' });
  });

  it('a ficha falha depois de criar o cliente: o salvar seguinte usa esse cliente e não o acusa de repetido', async () => {
    // Banco com estado: depois do cadastro, o número da Paula é da Paula, e a
    // lista do seletor (lida de novo) já a traz.
    const ehDaPaula = (tel: string | null | undefined) => (tel ?? '').replace(/\D/g, '').endsWith('21998765432');
    let paulaGravada = false;
    store.clienteComTelefone.mockImplementation(async (_e, tel, ignorar) => {
      if (ehDaAline(tel) && ignorar !== aline.id) return aline;
      if (paulaGravada && ehDaPaula(tel) && ignorar !== 'cli-novo') return { id: 'cli-novo', nome: 'Paula', ativo: true };
      return null;
    });
    store.salvarCliente.mockImplementation(async (p) => {
      paulaGravada = true;
      dados.lista = dados.comPaula;
      return { id: 'cli-novo', ...p };
    });
    store.salvarFicha.mockRejectedValueOnce(new Error('A rede caiu.'));

    const onFechar = vi.fn();
    envolver(<LeadForm aberto lead={null} onFechar={onFechar} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar' }));
    fireEvent.change(screen.getByLabelText(/Nome do cliente/), { target: { value: 'Paula' } });
    fireEvent.change(screen.getByLabelText('WhatsApp do cliente'), { target: { value: '(21) 99876-5432' } });
    salvar();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Não foi possível salvar', { description: 'A rede caiu.' }));
    expect(onFechar).not.toHaveBeenCalled();
    // O diálogo agora aponta para a Paula cadastrada: nada de "já é de outro
    // cliente", nem o ponto vermelho na aba Negócio.
    expect(screen.queryByLabelText(/Nome do cliente/)).not.toBeInTheDocument();
    expect(screen.getAllByRole('combobox').some((b) => (b.textContent ?? '').includes('Paula'))).toBe(true);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Negócio' })).not.toHaveAttribute('data-alerta');

    toast.error.mockClear();
    salvar();
    // Salvar não fecha mais a janela (pedido de 28/09/2026): o aviso de salvo basta.
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Negócio atualizado.'));
    expect(onFechar).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    // Um cadastro só, e o negócio criado no primeiro clique é completado, não duplicado.
    expect(store.salvarCliente).toHaveBeenCalledTimes(1);
    expect(store.salvarLead).toHaveBeenCalledTimes(2);
    expect(store.salvarLead.mock.calls[1][0]).toMatchObject({ id: 'lead-1', cliente_id: 'cli-novo' });
    expect(store.salvarFicha).toHaveBeenCalledTimes(2);
    expect(toast.success).toHaveBeenCalledWith('Negócio atualizado.');
  });
});

describe('LeadForm: o WhatsApp do cliente trocado no negócio (aba Negócio)', () => {
  const lead = {
    id: 'lead-1', empresa_id: 'emp-1', cliente_id: 'cli-1', tipo_evento_id: null,
    etapa_funil: 'proposta', titulo: 'Festa da Juliana', data_desejada: null,
    pax_estimado: null, valor_estimado: null, responsavel_usuario_id: null, local_evento: null,
    observacoes: null, motivo_perda: null, motivo_perda_outro: null, tipo_evento_outro: null,
    ordem: 0, etapa_alterada_em: '2026-09-20T12:00:00Z', criado_em: '2026-09-20T12:00:00Z',
    atualizado_em: '2026-09-20T12:00:00Z', cliente: null, tipo_evento: null,
  } as const;

  it('número de outro cliente não vai para o cadastro, e a mensagem diz de quem é', async () => {
    envolver(<LeadForm aberto lead={lead as never} onFechar={vi.fn()} />);
    // Logo abaixo do cliente, na aba Negócio (antes ficava na aba Evento).
    const celular = screen.getByLabelText('WhatsApp do cliente') as HTMLInputElement;
    expect(celular.value).toBe('(11) 98765-0001');
    fireEvent.change(celular, { target: { value: '(11) 98449-1012' } });

    expect(await screen.findByRole('alert')).toHaveTextContent('Aline');
    // O número é de outro cliente: o campo fica marcado e o Salvar parado.
    expect(marcados()).toContain('WhatsApp *');
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    salvar();
    expect(store.salvarCliente).not.toHaveBeenCalled();
    expect(store.salvarLead).not.toHaveBeenCalled();
  });

  it('apagar o WhatsApp não é aceito: ele é obrigatório no cliente', async () => {
    envolver(<LeadForm aberto lead={lead as never} onFechar={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('WhatsApp do cliente'), { target: { value: '' } });
    // Vazio, o campo fica marcado e o Salvar parado.
    expect(marcados()).toContain('WhatsApp *');
    const botao = screen.getByRole('button', { name: 'Salvar' });
    expect(botao).toBeDisabled();
    expect(botao).toHaveAttribute('title', 'Preencha os campos com borda vermelha');
    salvar();
    expect(store.salvarCliente).not.toHaveBeenCalled();
    expect(store.salvarLead).not.toHaveBeenCalled();
  });

  it('número livre vai para o cadastro do cliente', async () => {
    envolver(<LeadForm aberto lead={lead as never} onFechar={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('WhatsApp do cliente'), { target: { value: '(11) 91234-5678' } });
    salvar();
    await waitFor(() => expect(store.salvarCliente).toHaveBeenCalled());
    expect(store.salvarCliente.mock.calls[0][0]).toMatchObject({ id: 'cli-1', telefone: '+5511912345678' });
  });
});

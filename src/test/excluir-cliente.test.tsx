// Excluir cliente (pedido do dono em 28/09/2026: "opção pra ele excluir o
// cliente e com aviso se tem certeza").
//
// O que este teste guarda:
//   1. só o dono, o admin da equipe e o admin do sistema veem o botão; o
//      vendedor cria e edita, mas não exclui;
//   2. com negócio (ou contrato, NPS, indicação, operação, lançamento no
//      Financeiro) a caixa diz o que está no caminho e não tem botão de excluir;
//   3. sem nada disso, avisa que não tem volta, lista o que sai junto e só
//      então exclui, voltando para a lista.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ExcluirClienteDialog from '@/components/crm/ExcluirClienteDialog';
import ClienteDetalhePage from '@/pages/crm/ClienteDetalhePage';
import ClientesPage from '@/pages/crm/ClientesPage';
import { podeExcluirCliente } from '@/hooks/use-pode-excluir-cliente';
import { frasesDoBloqueio, itensQueVaoJunto, type ExclusaoDoCliente } from '@/lib/cliente-exclusao';

const toast = vi.hoisted(() => ({
  success: vi.fn((_texto: string, _op?: { description?: string }) => {}),
  error: vi.fn((_texto: string, _op?: { description?: string }) => {}),
  warning: vi.fn(), info: vi.fn(),
}));
vi.mock('sonner', () => ({ toast }));

// vi.hoisted: a lista ordena pelo banco (useOrdemTabela), e isso traz o cliente
// já no import da tela, antes de qualquer const deste arquivo existir.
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

const semNada = { negocios: 0, contratos: 0, nps: 0, indicacoes: 0, operacoes: 0, receitas: 0 };
const nadaJunto = { contatos: 0, documentos: 0, interacoes: 0, compromissos: 0 };

const store = vi.hoisted(() => ({
  oQueSaiComOCliente: vi.fn(async (_id: string) => null as unknown),
  excluirCliente: vi.fn(async (_id: string) => undefined),
  importarClientes: vi.fn(async () => undefined),
  criarInteracao: vi.fn(), excluirContato: vi.fn(), excluirInteracao: vi.fn(), salvarContato: vi.fn(),
}));
vi.mock('@/lib/crm-store', () => store);
vi.mock('@/lib/operacoes-store', () => ({ getOperacoesDoCliente: vi.fn(async () => []) }));
// O cadastro tem o próprio teste (cliente-telefone-tela.test.tsx).
vi.mock('@/components/crm/ClienteForm', () => ({ default: () => null }));

const dados = vi.hoisted(() => ({
  cliente: {
    id: 'cli-aline', empresa_id: 'emp-1', nome: 'Aline', tipo_pessoa: 'pf', status: 'lead',
    telefone: '+5511984491012', restricoes: [], tags: [], criado_em: '2026-09-01T12:00:00Z',
  },
  lista: [] as unknown[],
  vazia: [] as unknown[],
  escopo: {
    isAdmin: false, podeEditar: true, podeCriar: true, ehMeu: true, verTodos: false,
    empresaAlvo: 'emp-1', nomeDoBuffet: () => 'Buffet da Ana',
  },
  membro: { isMember: false, isTeamAdmin: false, loading: false },
}));
dados.lista = [dados.cliente];
vi.mock('@/hooks/use-crm', () => ({
  useCliente: () => ({ data: dados.cliente, isLoading: false }),
  useClientes: () => ({ data: dados.lista, isLoading: false }),
  useContatos: () => ({ data: dados.vazia }),
  useInteracoes: () => ({ data: dados.vazia }),
  useLeadsDoCliente: () => ({ data: dados.vazia, isLoading: false }),
  useEtapasDoLead: () => ({ data: dados.vazia, isLoading: false }),
}));
vi.mock('@/hooks/use-membership', () => ({ useMembership: () => dados.membro }));
vi.mock('@/contexts/CrmEscopoContext', () => ({ useEscopo: () => dados.escopo }));
// Os botões do cabeçalho da lista (Novo, Importar) moram no layout; aqui não fazem falta.
vi.mock('@/contexts/CrmFiltrosContext', () => ({ useSetCrmFiltros: () => {} }));

const exclusao = (parcial: Partial<ExclusaoDoCliente> = {}): ExclusaoDoCliente => ({
  nome: 'Aline', pode_excluir: true, bloqueios: { ...semNada }, vai_junto: { ...nadaJunto }, ...parcial,
});

beforeEach(() => {
  vi.clearAllMocks();
  dados.membro = { isMember: false, isTeamAdmin: false, loading: false };
  dados.escopo = { ...dados.escopo, isAdmin: false, podeEditar: true };
  store.oQueSaiComOCliente.mockImplementation(async () => exclusao());
  store.excluirCliente.mockImplementation(async () => undefined);
});

const qc = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

describe('o texto do que impede e do que sai junto', () => {
  it('negócios primeiro, no singular e no plural, com o que fazer', () => {
    expect(frasesDoBloqueio({ nome: 'Aline', bloqueios: { ...semNada, negocios: 2, operacoes: 1 } })).toEqual([
      'Aline tem 2 negócios. Exclua os negócios antes de excluir o cliente.',
      'Aline tem 1 operação em Operações. Exclua a operação antes de excluir o cliente.',
    ]);
    expect(frasesDoBloqueio({ nome: 'Aline', bloqueios: { ...semNada, negocios: 1 } })).toEqual([
      'Aline tem 1 negócio. Exclua o negócio antes de excluir o cliente.',
    ]);
  });

  it('cada bloqueio tem a sua frase, na ordem das recusas do banco', () => {
    const todos = frasesDoBloqueio({
      nome: 'Aline',
      bloqueios: { negocios: 1, contratos: 2, nps: 1, indicacoes: 3, operacoes: 2, receitas: 1 },
    });
    expect(todos).toHaveLength(6);
    expect(todos[1]).toBe('Aline tem 2 contratos. Exclua os contratos antes de excluir o cliente.');
    expect(todos[2]).toBe('Aline tem 1 resposta de NPS. Exclua a resposta de NPS antes de excluir o cliente.');
    expect(todos[3]).toBe('Aline tem 3 indicações registradas. Exclua as indicações antes de excluir o cliente.');
    expect(todos[4]).toBe('Aline tem 2 operações em Operações. Exclua as operações antes de excluir o cliente.');
    expect(todos[5]).toBe('Aline tem 1 lançamento no Financeiro. Exclua o lançamento antes de excluir o cliente.');
    // Regras de escrita do sistema: sem travessão.
    expect(todos.join(' ')).not.toMatch(/—/);
  });

  it('sem nada no caminho, nenhuma frase', () => {
    expect(frasesDoBloqueio({ nome: 'Aline', bloqueios: { ...semNada } })).toEqual([]);
  });

  it('o que sai junto, só o que existe', () => {
    expect(itensQueVaoJunto({ contatos: 3, documentos: 1, interacoes: 0, compromissos: 2 })).toEqual([
      '3 contatos', '1 documento com o arquivo', '2 compromissos da agenda',
    ]);
    expect(itensQueVaoJunto(nadaJunto)).toEqual([]);
  });
});

describe('quem pode excluir', () => {
  it('dono, admin da equipe e admin do sistema; o vendedor e o leitor não', () => {
    const base = { isAdmin: false, podeEditar: true, isMember: false, isTeamAdmin: false };
    expect(podeExcluirCliente(base)).toBe(true);                                         // dono
    expect(podeExcluirCliente({ ...base, isMember: true, isTeamAdmin: true })).toBe(true); // admin da equipe
    expect(podeExcluirCliente({ ...base, isAdmin: true, isMember: true })).toBe(true);    // admin do sistema
    expect(podeExcluirCliente({ ...base, isMember: true })).toBe(false);                  // vendedor (editor)
    expect(podeExcluirCliente({ ...base, isMember: true, podeEditar: false })).toBe(false); // leitura
  });
});

describe('a caixa de excluir', () => {
  const abrir = (props: { onFechar?: () => void; onExcluido?: () => void } = {}) => render(
    <QueryClientProvider client={qc()}>
      <ExcluirClienteDialog
        cliente={{ id: 'cli-aline', nome: 'Aline' }}
        onFechar={props.onFechar ?? vi.fn()}
        onExcluido={props.onExcluido}
      />
    </QueryClientProvider>,
  );

  it('com negócio, diz o que está no caminho e não tem botão de excluir', async () => {
    store.oQueSaiComOCliente.mockImplementation(async () => exclusao({ bloqueios: { ...semNada, negocios: 2 } }));
    abrir();
    expect(await screen.findByText('Ainda não dá para excluir.')).toBeInTheDocument();
    expect(screen.getByText('Aline tem 2 negócios. Exclua os negócios antes de excluir o cliente.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Excluir$/ })).not.toBeInTheDocument();
    // O "x" do canto também se chama Fechar; o do rodapé é o que tem o texto.
    expect(screen.getAllByRole('button', { name: 'Fechar' }).some((b) => b.textContent === 'Fechar')).toBe(true);
    expect(store.excluirCliente).not.toHaveBeenCalled();
  });

  it('sem nada no caminho, avisa que não tem volta, lista o que sai junto e exclui', async () => {
    store.oQueSaiComOCliente.mockImplementation(async () => exclusao({
      vai_junto: { contatos: 2, documentos: 1, interacoes: 4, compromissos: 1 },
    }));
    const onFechar = vi.fn();
    const onExcluido = vi.fn();
    abrir({ onFechar, onExcluido });

    expect(await screen.findByText('A exclusão não tem volta.')).toBeInTheDocument();
    expect(screen.getByText('Sai junto')).toBeInTheDocument();
    for (const item of ['2 contatos', '1 documento com o arquivo', '4 interações do histórico', '1 compromisso da agenda']) {
      expect(screen.getByText(item)).toBeInTheDocument();
    }
    // Nada é excluído antes do clique.
    expect(store.excluirCliente).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /^Excluir$/ }));
    await waitFor(() => expect(store.excluirCliente).toHaveBeenCalledWith('cli-aline'));
    await waitFor(() => expect(onExcluido).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith('Cliente excluído.');
    expect(onFechar).toHaveBeenCalled();
  });

  it('Cancelar não exclui', async () => {
    const onFechar = vi.fn();
    abrir({ onFechar });
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar' }));
    expect(onFechar).toHaveBeenCalled();
    expect(store.excluirCliente).not.toHaveBeenCalled();
  });

  it('o banco recusou na hora (um negócio entrou agora): a recusa aparece e a caixa confere de novo', async () => {
    store.excluirCliente.mockImplementation(async () => {
      throw new Error('Aline tem 1 negócio. Exclua o negócio antes de excluir o cliente.');
    });
    const onExcluido = vi.fn();
    abrir({ onExcluido });
    fireEvent.click(await screen.findByRole('button', { name: /^Excluir$/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.error.mock.calls[0][1]?.description).toBe('Aline tem 1 negócio. Exclua o negócio antes de excluir o cliente.');
    expect(onExcluido).not.toHaveBeenCalled();
    await waitFor(() => expect(store.oQueSaiComOCliente).toHaveBeenCalledTimes(2));
  });

  it('quem não pode excluir (o banco diz) não recebe o botão', async () => {
    store.oQueSaiComOCliente.mockImplementation(async () => exclusao({ pode_excluir: false }));
    abrir();
    expect(await screen.findByText('Só o dono e o admin da equipe excluem cliente.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Excluir$/ })).not.toBeInTheDocument();
  });
});

describe('a ficha do cliente', () => {
  const abrirFicha = () => render(
    <QueryClientProvider client={qc()}>
      <MemoryRouter initialEntries={['/cadastros/clientes/cli-aline']}>
        <Routes>
          <Route path="/cadastros/clientes/:id" element={<ClienteDetalhePage />} />
          <Route path="/cadastros/clientes" element={<p>Lista de clientes</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

  it('o vendedor não vê o botão de excluir', () => {
    dados.membro = { isMember: true, isTeamAdmin: false, loading: false };
    abrirFicha();
    expect(screen.getByRole('heading', { name: 'Aline' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Excluir cliente' })).not.toBeInTheDocument();
    // Editar continua com ele.
    expect(screen.getByRole('button', { name: /Editar/ })).toBeInTheDocument();
  });

  it('o admin da equipe vê o botão', () => {
    dados.membro = { isMember: true, isTeamAdmin: true, loading: false };
    abrirFicha();
    expect(screen.getByRole('button', { name: 'Excluir cliente' })).toBeInTheDocument();
  });

  it('enquanto o vínculo carrega, o botão espera', () => {
    dados.membro = { isMember: false, isTeamAdmin: false, loading: true };
    abrirFicha();
    expect(screen.queryByRole('button', { name: 'Excluir cliente' })).not.toBeInTheDocument();
  });

  it('o dono exclui e volta para a lista', async () => {
    abrirFicha();
    fireEvent.click(screen.getByRole('button', { name: 'Excluir cliente' }));
    const caixa = await screen.findByRole('dialog');
    expect(await within(caixa).findByText('A exclusão não tem volta.')).toBeInTheDocument();
    fireEvent.click(within(caixa).getByRole('button', { name: /^Excluir$/ }));
    await waitFor(() => expect(store.excluirCliente).toHaveBeenCalledWith('cli-aline'));
    expect(await screen.findByText('Lista de clientes')).toBeInTheDocument();
  });
});

describe('a lista de clientes', () => {
  const abrirLista = () => render(
    <QueryClientProvider client={qc()}>
      <MemoryRouter><ClientesPage /></MemoryRouter>
    </QueryClientProvider>,
  );

  it('o dono tem o excluir na linha', async () => {
    abrirLista();
    fireEvent.click(screen.getByRole('button', { name: 'Excluir Aline' }));
    expect(await screen.findByText('A exclusão não tem volta.')).toBeInTheDocument();
  });

  it('o vendedor não tem', () => {
    dados.membro = { isMember: true, isTeamAdmin: false, loading: false };
    abrirLista();
    expect(screen.getByText('Aline')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Excluir Aline' })).not.toBeInTheDocument();
  });
});

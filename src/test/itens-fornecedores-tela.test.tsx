// Fornecedores ligados a cada item (24/11/2026): a seção no painel do item,
// a primeira ligação já nasce preferida, a estrela troca o preferido e o
// admin (biblioteca) não vê a seção.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HeaderActionsProvider } from '@/contexts/HeaderActionsContext';
import type { ItemComprado, TipoDeItem } from '@/itens/dominio/itens';
import type { LigacaoComFornecedor } from '@/itens/dados/store';

vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({ isAdmin: false, isMember: false, canEdit: false }));
const m = vi.hoisted(() => ({
  ligacoes: [] as unknown[],
  listarLigacoes: vi.fn(),
  ligarFornecedor: vi.fn(),
  desligarFornecedor: vi.fn(),
  tornarPreferencial: vi.fn(),
  toastErro: vi.fn(),
  getMinhaEmpresa: vi.fn(),
  listarFornecedores: vi.fn(),
}));

vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({}), db: () => ({}) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: estado.isAdmin, loading: false }) }));
vi.mock('@/hooks/use-membership', () => ({
  useMembership: () => ({ isMember: estado.isMember, canEdit: estado.canEdit, loading: false }),
}));
vi.mock('@/lib/produtos-store', () => ({ getMinhaEmpresaProdutos: vi.fn(async () => 'emp1') }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: m.toastErro } }));

const item = (p: Partial<ItemComprado>): ItemComprado => ({
  id: 'x', empresa_id: 'emp1', tipo: 'alimento', codigo: null, nome: 'x', categoria: 'Secos', subcategoria: null,
  unidade: 'kg', fc: 1, tipo_embalagem: null, preco_embalagem: null, quantidade_embalagem: 1,
  preco_base_fonte: null, preco_base_data: null, marca: null, codigo_barras: null, observacoes: null, ativo: true,
  versao: 1, origem_id: null, origem_versao: null,
  criado_em: '2026-11-24T12:00:00Z', atualizado_em: '2026-11-24T12:00:00Z', ...p,
});

const ITENS: ItemComprado[] = [
  item({ id: 'cebola', nome: 'Cebola', codigo: 'HF001', categoria: 'Hortifrúti' }),
  item({ id: 'limao', nome: 'Limão siciliano', codigo: 'HF002', categoria: 'Hortifrúti' }),
];

vi.mock('@/itens/dados/store', () => ({
  listarItens: vi.fn(async (tipo: TipoDeItem) => ITENS.filter((i) => i.tipo === tipo)),
  listarLigacoes: (...a: unknown[]) => m.listarLigacoes(...a),
  salvarItem: vi.fn(), excluirItem: vi.fn(),
  ligarFornecedor: (...a: unknown[]) => m.ligarFornecedor(...a),
  desligarFornecedor: (...a: unknown[]) => m.desligarFornecedor(...a),
  tornarPreferencial: (...a: unknown[]) => m.tornarPreferencial(...a),
}));
vi.mock('@/lib/crm-store', () => ({
  getMinhaEmpresa: (...a: unknown[]) => m.getMinhaEmpresa(...a),
  listarFornecedores: (...a: unknown[]) => m.listarFornecedores(...a),
}));

const { default: ItensCompradosPage } = await import('@/pages/itens/ItensCompradosPage');
const ESPERA = { timeout: 8000 };

const lig = (p: Partial<LigacaoComFornecedor>): LigacaoComFornecedor => ({
  id: 'l', item_id: 'cebola', fornecedor_id: 'f1', preco: null, unidade: null, preferencial: false, atualizado_em: '', ...p,
});

function telaDeComputador() {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: query.includes('min-width: 1024px'),
      media: query, onchange: null,
      addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

function abrirLista() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter><HeaderActionsProvider><ItensCompradosPage tipo="alimento" /></HeaderActionsProvider></MemoryRouter>
    </QueryClientProvider>,
  );
}

async function abrirPainel(nome = 'Cebola') {
  abrirLista();
  fireEvent.click(await screen.findByText(nome, {}, ESPERA));
  return screen.findByText('Fornecedores', {}, ESPERA);
}

/** Escolhe a opção de um `FiltroDropdown` pelo teclado (o jsdom não tem PointerEvent). */
function escolher(titulo: string, opcao: string) {
  fireEvent.keyDown(screen.getByTitle(titulo), { key: 'Enter' });
  fireEvent.click(screen.getByRole('menuitemcheckbox', { name: opcao }));
}

describe('fornecedores do item', () => {
  beforeEach(() => {
    estado.isAdmin = false;
    estado.isMember = false;
    estado.canEdit = false;
    m.ligacoes = [];
    [m.listarLigacoes, m.ligarFornecedor, m.desligarFornecedor, m.tornarPreferencial, m.toastErro].forEach((f) => f.mockReset());
    m.listarLigacoes.mockImplementation(async () => m.ligacoes);
    m.getMinhaEmpresa.mockReset();
    m.listarFornecedores.mockReset();
    m.getMinhaEmpresa.mockResolvedValue('emp1');
    m.listarFornecedores.mockResolvedValue([
      { id: 'f1', nome: 'Ceasa — Box 12' },
      { id: 'f2', nome: 'Hortifruti do Zé' },
    ]);
    m.ligarFornecedor.mockResolvedValue(undefined);
    m.desligarFornecedor.mockResolvedValue(undefined);
    m.tornarPreferencial.mockResolvedValue(undefined);
    telaDeComputador();
  });

  it('sem ligação mostra "Nenhum ainda"', async () => {
    await abrirPainel();
    expect(await screen.findByText('Nenhum ainda')).toBeInTheDocument();
  });

  it('a primeira ligação já nasce preferida', async () => {
    await abrirPainel();
    await screen.findByText('Nenhum ainda');
    fireEvent.click(screen.getByRole('button', { name: /Ligar fornecedor/ }));
    escolher('Escolher o fornecedor', 'Ceasa — Box 12');
    fireEvent.click(screen.getByRole('button', { name: 'Ligar' }));
    await waitFor(() => expect(m.ligarFornecedor).toHaveBeenCalledTimes(1));
    expect(m.ligarFornecedor.mock.calls[0][0]).toMatchObject({
      item_id: 'cebola', fornecedor_id: 'f1', empresa_id: 'emp1', preferencial: true,
    });
  });

  it('a segunda ligação nasce sem ser a preferida, com o preço lido da vírgula', async () => {
    m.ligacoes = [lig({ id: 'l1', fornecedor_id: 'f1', preferencial: true })];
    await abrirPainel();
    // O nome também aparece na coluna da lista: espera pelo botão de tirar, que só existe no painel.
    await screen.findByRole('button', { name: 'Tirar Ceasa — Box 12' });
    fireEvent.click(screen.getByRole('button', { name: /Ligar fornecedor/ }));
    // O fornecedor já ligado não é oferecido.
    fireEvent.keyDown(screen.getByTitle('Escolher o fornecedor'), { key: 'Enter' });
    expect(screen.queryByRole('menuitemcheckbox', { name: 'Ceasa — Box 12' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Hortifruti do Zé' }));
    fireEvent.change(screen.getByLabelText('Preço (opcional)'), { target: { value: '4,50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ligar' }));
    await waitFor(() => expect(m.ligarFornecedor).toHaveBeenCalledTimes(1));
    expect(m.ligarFornecedor.mock.calls[0][0]).toMatchObject({
      item_id: 'cebola', fornecedor_id: 'f2', empresa_id: 'emp1', preferencial: false, preco: 4.5,
    });
  });

  it('preço zero não liga e avisa', async () => {
    await abrirPainel();
    await screen.findByText('Nenhum ainda');
    fireEvent.click(screen.getByRole('button', { name: /Ligar fornecedor/ }));
    escolher('Escolher o fornecedor', 'Ceasa — Box 12');
    fireEvent.change(screen.getByLabelText('Preço (opcional)'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ligar' }));
    await waitFor(() => expect(m.toastErro).toHaveBeenCalled());
    expect(m.ligarFornecedor).not.toHaveBeenCalled();
  });

  it('a estrela da segunda ligação a torna a preferida', async () => {
    m.ligacoes = [
      lig({ id: 'l1', fornecedor_id: 'f1', preferencial: true }),
      lig({ id: 'l2', fornecedor_id: 'f2', preferencial: false, preco: 4.5 }),
    ];
    await abrirPainel();
    expect(await screen.findByText('R$ 4,50')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tornar Hortifruti do Zé o preferido' }));
    await waitFor(() => expect(m.tornarPreferencial).toHaveBeenCalledWith('cebola', 'l2'));
  });

  it('"Tirar" remove a ligação', async () => {
    m.ligacoes = [lig({ id: 'l1', fornecedor_id: 'f1', preferencial: true })];
    await abrirPainel();
    fireEvent.click(await screen.findByRole('button', { name: 'Tirar Ceasa — Box 12' }));
    await waitFor(() => expect(m.desligarFornecedor).toHaveBeenCalledWith('l1'));
  });

  it('erro ao gravar avisa e a lista é buscada de novo', async () => {
    m.ligacoes = [
      lig({ id: 'l1', fornecedor_id: 'f1', preferencial: true }),
      lig({ id: 'l2', fornecedor_id: 'f2', preferencial: false }),
    ];
    m.tornarPreferencial.mockRejectedValue(new Error('falhou'));
    await abrirPainel();
    const estrela = await screen.findByRole('button', { name: 'Tornar Hortifruti do Zé o preferido' });
    const antes = m.listarLigacoes.mock.calls.length;
    fireEvent.click(estrela);
    await waitFor(() => expect(m.toastErro).toHaveBeenCalled());
    await waitFor(() => expect(m.listarLigacoes.mock.calls.length).toBeGreaterThan(antes));
  });

  it('sem permissão de editar não aparece "+ Ligar fornecedor", a estrela nem "Tirar"', async () => {
    estado.isMember = true;
    m.ligacoes = [
      lig({ id: 'l1', fornecedor_id: 'f1', preferencial: true }),
      lig({ id: 'l2', fornecedor_id: 'f2', preferencial: false }),
    ];
    await abrirPainel();
    expect(await screen.findByText('Hortifruti do Zé')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ligar fornecedor/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Tirar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /preferido/ })).not.toBeInTheDocument();
  });

  it('o admin, na biblioteca, não vê a seção', async () => {
    estado.isAdmin = true;
    abrirLista();
    fireEvent.click(await screen.findByText('Cebola', {}, ESPERA));
    await screen.findByRole('button', { name: 'Editar' }, ESPERA);
    expect(screen.queryByText('Fornecedores')).not.toBeInTheDocument();
    // O admin nem consulta fornecedores: isso poderia criar uma empresa de CRM para ele.
    expect(m.listarFornecedores).not.toHaveBeenCalled();
  });

  it('sem o cadastro de fornecedores liberado, esconde "Ligar fornecedor" e explica', async () => {
    m.getMinhaEmpresa.mockResolvedValue(null);
    await abrirPainel();
    expect(await screen.findByText(/libere o cadastro de fornecedores/, {}, ESPERA)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ligar fornecedor/ })).not.toBeInTheDocument();
  });

  it('com o cadastro liberado não mostra o aviso de acesso', async () => {
    await abrirPainel();
    await screen.findByText('Nenhum ainda');
    expect(screen.queryByText(/libere o cadastro de fornecedores/)).not.toBeInTheDocument();
  });

  it('erro ao carregar as ligações: avisa em vez de "Nenhum ainda"', async () => {
    m.listarLigacoes.mockRejectedValue(new Error('falhou'));
    await abrirPainel();
    expect(await screen.findByText('Não foi possível carregar os fornecedores.', {}, ESPERA)).toBeInTheDocument();
    expect(screen.queryByText('Nenhum ainda')).not.toBeInTheDocument();
  });

  it('erro ao carregar os fornecedores: avisa em vez de "Nenhum ainda"', async () => {
    m.listarFornecedores.mockRejectedValue(new Error('falhou'));
    await abrirPainel();
    expect(await screen.findByText('Não foi possível carregar os fornecedores.', {}, ESPERA)).toBeInTheDocument();
    expect(screen.queryByText('Nenhum ainda')).not.toBeInTheDocument();
  });

  it('na lista, a coluna mostra o nome do fornecedor preferido', async () => {
    m.ligacoes = [
      lig({ id: 'l1', item_id: 'cebola', fornecedor_id: 'f1', preferencial: false }),
      lig({ id: 'l2', item_id: 'cebola', fornecedor_id: 'f2', preferencial: true }),
    ];
    abrirLista();
    const linha = (await screen.findByText('Cebola', {}, ESPERA)).closest('[data-linha]') as HTMLElement;
    await waitFor(() => expect(within(linha).getByText('Hortifruti do Zé')).toBeInTheDocument());
    expect(within(linha).queryByText('Ceasa — Box 12')).not.toBeInTheDocument();
  });
});

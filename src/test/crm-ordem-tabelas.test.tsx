// A ordem das listas do CRM (pedido do dono, 06/10/2026): "colocar filtro de
// ordenação em todas as tabelas, tanto para adm quanto para os usuários. o que
// o adm faz serve para todos, mas só muda se o usuário ainda não mexeu no dele."
//
// Clientes, Fornecedores, Parceiros e Equipe guardam a ordem no banco
// (calendario.ordem_tabelas, via useOrdemTabela), cada lista na sua chave.
// Aqui se prova, sem banco de verdade: qual ordem vale (a do usuário, a do
// admin ou a de antes), o que o clique grava (o admin grava a de todos; o
// usuário, a dele), o "Voltar à ordem padrão" e a coluna "Buffet", que só
// vale para quem a vê.
import type { ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { Cliente, Fornecedor, PessoaEquipe } from '@/lib/crm';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));

// O RLS devolveria só a linha de quem está logado e a do admin (user_id nulo).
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

const dados = vi.hoisted(() => ({
  clientes: [] as unknown[],
  fornecedores: [] as unknown[],
  equipe: [] as unknown[],
  podeExcluir: true,
  escopo: {
    empresaAlvo: 'emp-1', podeEditar: true, podeCriar: true, verTodos: false, ehMeu: true, isAdmin: false,
    nomeDoBuffet: (id: string) => (id === 'emp-2' ? 'Buffet Aurora' : 'Buffet Brisa'),
  },
}));
vi.mock('@/hooks/use-crm', () => ({
  useCrm: () => ({ empresaId: 'emp-1' }),
  useClientes: () => ({ data: dados.clientes, isLoading: false }),
  useFornecedores: () => ({ data: dados.fornecedores, isLoading: false }),
  useEquipe: () => ({ data: dados.equipe, isLoading: false }),
}));
vi.mock('@/hooks/use-pode-excluir-cliente', () => ({ usePodeExcluirCliente: () => dados.podeExcluir }));
vi.mock('@/contexts/CrmEscopoContext', () => ({ useEscopo: () => dados.escopo }));
vi.mock('@/contexts/CrmFiltrosContext', () => ({ useSetCrmFiltros: () => {} }));
vi.mock('@/lib/crm-store', () => ({
  importarClientes: vi.fn(), excluirFornecedor: vi.fn(), importarFornecedores: vi.fn(), excluirPessoaEquipe: vi.fn(),
}));
vi.mock('@/lib/cadastro-sync', () => ({ invalidarCliente: vi.fn(), invalidarFornecedor: vi.fn(), invalidarPessoas: vi.fn() }));
vi.mock('@/components/crm/ClienteForm', () => ({ default: () => null }));
vi.mock('@/components/crm/FornecedorForm', () => ({ default: () => null }));
vi.mock('@/components/crm/EquipeForm', () => ({ default: () => null }));
vi.mock('@/components/crm/ImportarDialog', () => ({ default: () => null }));
vi.mock('@/components/crm/ExcluirClienteDialog', () => ({ default: () => null }));

const { default: ClientesPage } = await import('@/pages/crm/ClientesPage');
const { default: FornecedoresPage } = await import('@/pages/crm/FornecedoresPage');
const { default: EquipePage } = await import('@/pages/crm/EquipePage');

const cliente = (p: Partial<Cliente> & { id: string; nome: string }) => ({
  empresa_id: 'emp-1', tipo_pessoa: 'pf', razao_social: null, documento: null, telefone: null, email: null,
  origem: null, status: 'lead', restricoes: [], restricoes_obs: null, criado_em: '2026-01-01T12:00:00Z', ...p,
}) as Cliente;
// Na ordem em que o banco devolve. Bruna e Aline são do Buffet Brisa; Carlos, do Aurora.
const CLIENTES = [
  cliente({ id: 'c1', nome: 'Bruna', status: 'ativo', criado_em: '2026-01-10T12:00:00Z' }),
  cliente({ id: 'c2', nome: 'Aline', status: 'lead', criado_em: '2026-03-01T12:00:00Z' }),
  cliente({ id: 'c3', nome: 'Carlos', status: 'perdido', criado_em: '2026-02-01T12:00:00Z', empresa_id: 'emp-2' }),
];

const fornecedor = (p: Partial<Fornecedor> & { id: string; nome: string }) => ({
  empresa_id: 'emp-1', tipo: 'fornecedor', indica_clientes: false, tambem_fornecedor: false, ativo: true,
  categoria: null, contato_nome: null, telefone: null, contato_telefone: null, cnpj: null, razao_social: null,
  prazo_pagamento_dias: null, prazo_entrega_dias: null, dias_entrega: [], ...p,
}) as Fornecedor;
const FORNECEDORES = [
  fornecedor({ id: 'f1', nome: 'Adega Sul', categoria: 'Bebidas' }),
  fornecedor({ id: 'f2', nome: 'Zeta Carnes', categoria: 'Açougue' }),
  fornecedor({ id: 'p1', nome: 'Bia Cerimonial', tipo: 'parceiro', indica_clientes: true, categoria: 'Cerimonial' }),
  fornecedor({ id: 'p2', nome: 'Arte Flores', tipo: 'parceiro', indica_clientes: true, categoria: 'Decoração' }),
];

const pessoa = (p: Partial<PessoaEquipe> & { id: string; nome: string }) => ({
  empresa_id: 'emp-1', sobrenome: null, telefone: null, email: null, funcoes: [], diaria: null,
  observacoes: null, ativo: true, criado_em: '2026-09-23T12:00:00Z', atualizado_em: '2026-09-23T12:00:00Z', ...p,
}) as PessoaEquipe;
const EQUIPE = [
  pessoa({ id: 'e1', nome: 'Marcos', diaria: 220 }),
  pessoa({ id: 'e2', nome: 'Juliana', diaria: 350 }),
  pessoa({ id: 'e3', nome: 'Rodrigo', diaria: null }),
];

function abrir(tela: ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<MemoryRouter><QueryClientProvider client={qc}>{tela}</QueryClientProvider></MemoryRouter>);
  return qc;
}

/** Espera a ordem guardada chegar do banco (antes dela tudo é a do sistema). */
const leuAOrdem = (qc: QueryClient, tabela: string) =>
  waitFor(() => expect(qc.getQueryState(['ordem-tabela', tabela])?.status).toBe('success'));

/** O texto da coluna principal de cada linha, na ordem da tela. */
const ordemNaTela = (nomes: RegExp) => screen.getAllByRole('row').slice(1)
  .map((r) => (r.textContent ?? '').match(nomes)?.[0]);
const NOMES_CLIENTES = /Aline|Bruna|Carlos/;

const cabecalho = (nome: string) => within(document.querySelector('thead') as HTMLElement)
  .getByRole('button', { name: new RegExp(`^${nome}`) });
const salvou = () => banco.rpc.mock.calls.filter(([nome]) => nome === 'salvar_ordem_tabela').map(([, args]) => args);
const voltar = () => screen.queryByRole('button', { name: 'Voltar à ordem padrão' });

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  banco.ordens = [];
  papel.admin = false;
  dados.clientes = CLIENTES;
  dados.fornecedores = FORNECEDORES;
  dados.equipe = EQUIPE;
  dados.podeExcluir = true;
  dados.escopo = { ...dados.escopo, ehMeu: true, podeEditar: true, isAdmin: false };
});

describe('Clientes: qual ordem vale', () => {
  it('sem ninguém ter escolhido, vale a de antes (pelo nome)', async () => {
    await leuAOrdem(abrir(<ClientesPage />), 'crm.clientes');
    await waitFor(() => expect(ordemNaTela(NOMES_CLIENTES)).toEqual(['Aline', 'Bruna', 'Carlos']));
    expect(voltar()).toBeNull();
  });

  it('quem não escolheu vê a ordem do admin, sem o "Voltar à ordem padrão"', async () => {
    banco.ordens = [{ tabela: 'crm.clientes', user_id: null, coluna: 'criado_em', asc: false }];
    await leuAOrdem(abrir(<ClientesPage />), 'crm.clientes');
    await waitFor(() => expect(ordemNaTela(NOMES_CLIENTES)).toEqual(['Aline', 'Carlos', 'Bruna']));
    expect(voltar()).toBeNull();
  });

  it('a escolha do usuário vence a do admin', async () => {
    banco.ordens = [
      { tabela: 'crm.clientes', user_id: null, coluna: 'criado_em', asc: false },
      { tabela: 'crm.clientes', user_id: 'eu', coluna: 'criado_em', asc: true },
    ];
    await leuAOrdem(abrir(<ClientesPage />), 'crm.clientes');
    // Cadastro mais antigo primeiro: diferente da do admin (Aline, Carlos,
    // Bruna) e da de antes (Aline, Bruna, Carlos), então só a do usuário dá esta.
    await waitFor(() => expect(ordemNaTela(NOMES_CLIENTES)).toEqual(['Bruna', 'Carlos', 'Aline']));
    await waitFor(() => expect(voltar()).toBeInTheDocument());
  });

  it('a ordem de outra lista não se mistura', async () => {
    banco.ordens = [{ tabela: 'crm.fornecedores', user_id: null, coluna: 'criado_em', asc: false }];
    await leuAOrdem(abrir(<ClientesPage />), 'crm.clientes');
    await waitFor(() => expect(ordemNaTela(NOMES_CLIENTES)).toEqual(['Aline', 'Bruna', 'Carlos']));
  });
});

describe('Clientes: o que o clique grava', () => {
  it('o usuário grava a dele, e o "Voltar à ordem padrão" apaga a dele e devolve a do admin', async () => {
    banco.ordens = [{ tabela: 'crm.clientes', user_id: null, coluna: 'criado_em', asc: false }];
    await leuAOrdem(abrir(<ClientesPage />), 'crm.clientes');

    fireEvent.click(cabecalho('Cliente'));
    await waitFor(() => expect(ordemNaTela(NOMES_CLIENTES)).toEqual(['Aline', 'Bruna', 'Carlos']));
    await waitFor(() => expect(salvou()).toEqual([
      { _tabela: 'crm.clientes', _coluna: 'nome', _asc: true, _padrao: false },
    ]));

    fireEvent.click(voltar()!);
    expect(banco.rpc).toHaveBeenCalledWith('limpar_ordem_tabela', { _tabela: 'crm.clientes' });
    await waitFor(() => expect(ordemNaTela(NOMES_CLIENTES)).toEqual(['Aline', 'Carlos', 'Bruna']));
    expect(voltar()).toBeNull();
  });

  it('o admin grava o padrão de todos e não tem "Voltar à ordem padrão"', async () => {
    papel.admin = true;
    await leuAOrdem(abrir(<ClientesPage />), 'crm.clientes');
    fireEvent.click(cabecalho('Cadastro'));
    await waitFor(() => expect(ordemNaTela(NOMES_CLIENTES)).toEqual(['Bruna', 'Carlos', 'Aline']));
    await waitFor(() => expect(salvou()).toEqual([
      { _tabela: 'crm.clientes', _coluna: 'criado_em', _asc: true, _padrao: true },
    ]));
    expect(voltar()).toBeNull();
  });

  it('quem não exclui também ordena; no computador a coluna do "voltar" aparece só quando há o que voltar', async () => {
    dados.podeExcluir = false;
    dados.escopo = { ...dados.escopo, podeEditar: false };
    await leuAOrdem(abrir(<ClientesPage />), 'crm.clientes');
    // A ponta sempre existe por causa do "Ordenar" do celular; do `sm` para
    // cima ela some enquanto não há o que voltar.
    const ponta = () => document.querySelectorAll('thead th')[5];
    expect(document.querySelectorAll('thead th')).toHaveLength(6);
    expect(ponta()).toHaveClass('sm:hidden');

    fireEvent.click(cabecalho('Contato'));
    await waitFor(() => expect(voltar()).toBeInTheDocument());
    expect(ponta()).not.toHaveClass('sm:hidden');
    // Cada linha acompanha a ponta: a tabela continua alinhada.
    screen.getAllByRole('row').slice(1).forEach((r) => {
      expect(r.querySelectorAll('td')).toHaveLength(6);
      expect(r.querySelectorAll('td')[5]).not.toHaveClass('sm:hidden');
    });
  });
});

describe('Clientes: a coluna "Buffet" só vale para quem a vê', () => {
  it('no próprio buffet não há a coluna, e o padrão do admin por ela cai para a ordem de antes', async () => {
    banco.ordens = [{ tabela: 'crm.clientes', user_id: null, coluna: 'buffet', asc: true }];
    await leuAOrdem(abrir(<ClientesPage />), 'crm.clientes');
    expect(screen.queryByRole('button', { name: /^Buffet/ })).toBeNull();
    await waitFor(() => expect(ordemNaTela(NOMES_CLIENTES)).toEqual(['Aline', 'Bruna', 'Carlos']));
  });

  it('o admin vendo vários buffets tem a coluna, e a ordem por ela vale', async () => {
    papel.admin = true;
    dados.escopo = { ...dados.escopo, ehMeu: false, isAdmin: true, verTodos: true };
    banco.ordens = [{ tabela: 'crm.clientes', user_id: null, coluna: 'buffet', asc: true }];
    await leuAOrdem(abrir(<ClientesPage />), 'crm.clientes');
    // Aurora (Carlos) antes de Brisa (Bruna e Aline, na ordem do banco).
    await waitFor(() => expect(ordemNaTela(NOMES_CLIENTES)).toEqual(['Carlos', 'Bruna', 'Aline']));
  });
});

describe('Fornecedores e Parceiros: chaves separadas', () => {
  const NOMES = /Adega Sul|Zeta Carnes|Bia Cerimonial|Arte Flores/;

  it('os fornecedores seguem crm.fornecedores', async () => {
    banco.ordens = [{ tabela: 'crm.fornecedores', user_id: null, coluna: 'categoria', asc: true }];
    const qc = abrir(<FornecedoresPage modo="fornecedor" />);
    await leuAOrdem(qc, 'crm.fornecedores');
    // Açougue antes de Bebidas.
    await waitFor(() => expect(ordemNaTela(NOMES)).toEqual(['Zeta Carnes', 'Adega Sul']));
  });

  it('nos parceiros vale a chave deles, e o clique grava em crm.parceiros', async () => {
    // Se a ordem dos fornecedores vazasse para cá, Cerimonial viria antes de
    // Decoração (Bia, Arte); a de antes, pelo nome, dá Arte, Bia.
    banco.ordens = [{ tabela: 'crm.fornecedores', user_id: null, coluna: 'categoria', asc: true }];
    await leuAOrdem(abrir(<FornecedoresPage modo="parceiro" />), 'crm.parceiros');
    await waitFor(() => expect(ordemNaTela(NOMES)).toEqual(['Arte Flores', 'Bia Cerimonial']));
    fireEvent.click(cabecalho('Categoria'));
    await waitFor(() => expect(ordemNaTela(NOMES)).toEqual(['Bia Cerimonial', 'Arte Flores']));
    fireEvent.click(cabecalho('Categoria'));
    await waitFor(() => expect(ordemNaTela(NOMES)).toEqual(['Arte Flores', 'Bia Cerimonial']));
    await waitFor(() => expect(salvou()).toHaveLength(2));
    expect(salvou()[1]).toEqual({ _tabela: 'crm.parceiros', _coluna: 'categoria', _asc: false, _padrao: false });
    await waitFor(() => expect(voltar()).toBeInTheDocument());
  });
});

describe('No celular, o "Ordenar" da ponta', () => {
  // No celular a tabela mostra só nome e contato: o menu é o jeito de ver e
  // escolher a ordem por uma coluna escondida.
  const abrirMenu = async () => {
    fireEvent.keyDown(screen.getByRole('button', { name: 'Ordenar' }), { key: 'Enter' });
    return screen.findByRole('menu');
  };
  const itens = (menu: HTMLElement) => within(menu).getAllByRole('menuitem').map((m) => m.textContent);

  it('em Clientes oferece todas as colunas, marca a da ordem que vale e grava a escolha', async () => {
    dados.podeExcluir = false;
    banco.ordens = [{ tabela: 'crm.clientes', user_id: null, coluna: 'criado_em', asc: false }];
    await leuAOrdem(abrir(<ClientesPage />), 'crm.clientes');
    // Mesmo sem a coluna do excluir, a ponta existe abaixo do `sm` para o menu.
    expect(document.querySelectorAll('thead th')[5]).toHaveClass('sm:hidden');
    const menu = await abrirMenu();
    // Sem a coluna "Buffet" para quem vê só o próprio buffet.
    expect(itens(menu)).toEqual(['Cliente', 'Contato', 'Status', 'Origem', 'Cadastro']);
    expect(within(menu).getByRole('menuitem', { name: /Cadastro/ })).toHaveAttribute('aria-current', 'true');
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Status' }));
    // Status pelo ciclo: lead, ativo, perdido.
    await waitFor(() => expect(ordemNaTela(NOMES_CLIENTES)).toEqual(['Aline', 'Bruna', 'Carlos']));
    await waitFor(() => expect(salvou()).toEqual([
      { _tabela: 'crm.clientes', _coluna: 'status', _asc: true, _padrao: false },
    ]));
  });

  it('com vários buffets na tela, o menu traz o "Buffet"', async () => {
    papel.admin = true;
    dados.escopo = { ...dados.escopo, ehMeu: false, isAdmin: true, verTodos: true };
    await leuAOrdem(abrir(<ClientesPage />), 'crm.clientes');
    expect(itens(await abrirMenu())).toEqual(['Buffet', 'Cliente', 'Contato', 'Status', 'Origem', 'Cadastro']);
  });

  it('em Parceiros e na Equipe, as colunas de cada tela', async () => {
    await leuAOrdem(abrir(<FornecedoresPage modo="parceiro" />), 'crm.parceiros');
    expect(itens(await abrirMenu())).toEqual(['Nome', 'Categoria', 'Contato']);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Categoria' }));
    await waitFor(() => expect(salvou()).toEqual([
      { _tabela: 'crm.parceiros', _coluna: 'categoria', _asc: true, _padrao: false },
    ]));
    cleanup();

    await leuAOrdem(abrir(<EquipePage />), 'crm.equipe');
    expect(itens(await abrirMenu())).toEqual(['Nome', 'O que faz', 'Contato', 'Diária']);
  });
});

describe('Equipe: crm.equipe', () => {
  const NOMES = /Marcos|Juliana|Rodrigo/;

  it('vale o padrão do admin; sem diária vai para o fim', async () => {
    banco.ordens = [{ tabela: 'crm.equipe', user_id: null, coluna: 'diaria', asc: false }];
    await leuAOrdem(abrir(<EquipePage />), 'crm.equipe');
    await waitFor(() => expect(ordemNaTela(NOMES)).toEqual(['Juliana', 'Marcos', 'Rodrigo']));
  });

  it('o clique do usuário grava a dele', async () => {
    await leuAOrdem(abrir(<EquipePage />), 'crm.equipe');
    await waitFor(() => expect(ordemNaTela(NOMES)).toEqual(['Juliana', 'Marcos', 'Rodrigo']));
    fireEvent.click(cabecalho('Diária'));
    await waitFor(() => expect(ordemNaTela(NOMES)).toEqual(['Marcos', 'Juliana', 'Rodrigo']));
    await waitFor(() => expect(salvou()).toEqual([
      { _tabela: 'crm.equipe', _coluna: 'diaria', _asc: true, _padrao: false },
    ]));
  });
});

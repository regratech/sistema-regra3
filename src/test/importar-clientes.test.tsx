// A importação de clientes com o WhatsApp obrigatório e único (28/09/2026).
//
// O que este teste guarda:
//   1. linha sem WhatsApp, ou com número inválido, aparece na conferência com
//      o motivo e não entra;
//   2. linha com o WhatsApp de quem já está no buffet, ou repetido dentro do
//      próprio arquivo, também não entra, e a conferência diz a linha e com
//      quem ela bate (a comparação é pela chave do banco, então "(11) 98449-1012"
//      e "+55 55 11 98449-1012" são o mesmo número);
//   3. só as linhas limpas vão para o banco.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import ClientesPage from '@/pages/crm/ClientesPage';
import { COLUNAS_CLIENTE, conferirArquivo, marcarRepetidas, type LinhaImportada } from '@/lib/importacao';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }));
vi.mock('sonner', () => ({ toast }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({}), db: () => ({}) }));

const store = vi.hoisted(() => ({
  importarClientes: vi.fn(async (_empresa: string, _linhas: Record<string, unknown>[]) => undefined),
  oQueSaiComOCliente: vi.fn(), excluirCliente: vi.fn(),
}));
vi.mock('@/lib/crm-store', () => store);
vi.mock('@/components/crm/ClienteForm', () => ({ default: () => null }));

const dados = vi.hoisted(() => ({
  lista: [
    { id: 'cli-aline', empresa_id: 'emp-1', nome: 'Aline', tipo_pessoa: 'pf', status: 'lead',
      telefone: '(11) 98449-1012', documento: null, restricoes: [], tags: [], criado_em: '2026-09-01T12:00:00Z' },
  ],
  escopo: {
    isAdmin: false, podeEditar: true, podeCriar: true, ehMeu: true, verTodos: false,
    empresaAlvo: 'emp-1', nomeDoBuffet: () => '',
  },
  membro: { isMember: false, isTeamAdmin: false, loading: false },
  // O botão Importar mora no cabeçalho do layout: o teste o pega daqui.
  acao: null as ReactNode,
}));
vi.mock('@/hooks/use-crm', () => ({ useClientes: () => ({ data: dados.lista, isLoading: false }) }));
vi.mock('@/hooks/use-membership', () => ({ useMembership: () => dados.membro }));
vi.mock('@/contexts/CrmEscopoContext', () => ({ useEscopo: () => dados.escopo }));
vi.mock('@/contexts/CrmFiltrosContext', () => ({
  useSetCrmFiltros: (v: { acao?: ReactNode }) => { dados.acao = v.acao ?? null; },
}));

/** CSV como o navegador entrega (o File do jsdom não tem arrayBuffer). */
function arquivoCsv(texto: string, nome = 'clientes.csv'): File {
  const f = new File([texto], nome, { type: 'text/csv' });
  Object.defineProperty(f, 'arrayBuffer', { value: async () => new TextEncoder().encode(texto).buffer });
  return f;
}

beforeEach(() => { vi.clearAllMocks(); });

describe('a conferência do arquivo', () => {
  it('sem a coluna WhatsApp o arquivo inteiro volta', async () => {
    const r = await conferirArquivo(arquivoCsv('Nome,E-mail\nBruna,bruna@exemplo.com\n'), COLUNAS_CLIENTE);
    expect(r.erroGeral).toBe('Faltam colunas obrigatórias: WhatsApp.');
    expect(r.linhas).toEqual([]);
  });

  it('linha sem WhatsApp ou com número inválido fica com erro', async () => {
    const r = await conferirArquivo(arquivoCsv(
      'Nome,WhatsApp\nBruna,(21) 99876-5432\nCaio,\nDora,123\n',
    ), COLUNAS_CLIENTE);
    expect(r.linhas.map((l) => l.erros)).toEqual([
      [],
      ['WhatsApp: obrigatório para cadastrar o cliente'],
      ['WhatsApp: telefone inválido'],
    ]);
    // O número entra em E.164, o mesmo formato do campo da tela.
    expect(r.linhas[0].dados.telefone).toBe('+5521998765432');
  });
});

describe('marcarRepetidas', () => {
  const linha = (n: number, tel: string | null, erros: string[] = []): LinhaImportada =>
    ({ linha: n, dados: tel ? { telefone: tel } : {}, erros });
  const chave = (d: Record<string, unknown>) => (d.telefone ? `tel:${String(d.telefone).replace(/\D/g, '')}` : null);
  const rotulo = () => 'WhatsApp';

  it('contra o cadastro diz com quem bate; no arquivo, a primeira entra e a outra aponta a linha', () => {
    const linhas = [linha(2, '+5521998765432'), linha(3, '+5511984491012'), linha(4, '+5521998765432')];
    marcarRepetidas(linhas, new Map([['tel:5511984491012', 'Aline']]), chave, rotulo);
    expect(linhas.map((l) => [l.duplicada ?? false, l.motivo ?? null])).toEqual([
      [false, null],
      [true, 'WhatsApp já está no cadastro de Aline'],
      [true, 'WhatsApp igual ao da linha 2'],
    ]);
    expect(linhas[2].repetidaNoArquivo).toBe(true);
  });

  it('linha com erro não fica com o número: a próxima com ele é a que entra', () => {
    const linhas = [linha(2, '+5521998765432', ['Nome: nome é obrigatório']), linha(3, '+5521998765432')];
    marcarRepetidas(linhas, new Set(), chave, rotulo);
    expect(linhas[1].duplicada).toBeUndefined();
  });

  it('sem nome de quem tem a chave, o motivo é o genérico', () => {
    const linhas = [linha(2, '+5511984491012')];
    marcarRepetidas(linhas, new Set(['tel:5511984491012']), chave);
    expect(linhas[0].motivo).toBe('Já está no cadastro');
  });
});

describe('importar pela lista de clientes', () => {
  it('só as linhas limpas entram, e a conferência diz o porquê de cada uma que fica de fora', async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><ClientesPage /></MemoryRouter>
      </QueryClientProvider>,
    );
    render(<>{dados.acao}</>);
    fireEvent.click(screen.getByTitle('Importar lista de clientes (CSV ou Excel)'));

    const csv = [
      'Nome,WhatsApp,CPF/CNPJ',
      'Bruna,(21) 99876-5432,',          // linha 2: entra
      'Aline Souza,(11) 98449-1012,',    // linha 3: a Aline já está no buffet
      'Bruna de novo,21998765432,',      // linha 4: repete a linha 2
      'Caio,,',                          // linha 5: sem WhatsApp
      'Dora,123,',                       // linha 6: número inválido
      'Eva,+55 55 11 98449-1012,',       // linha 7: o número da Aline com o DDI dobrado
    ].join('\n');
    const input = document.querySelector('input[type=file]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [arquivoCsv(csv)] } });

    expect(await screen.findByText('Prontas para importar')).toBeInTheDocument();
    const texto = () => document.body.textContent ?? '';
    await waitFor(() => expect(texto()).toContain('Linha 3 · WhatsApp já está no cadastro de Aline'));
    expect(texto()).toContain('Linha 4 · WhatsApp igual ao da linha 2');
    expect(texto()).toContain('Linha 7 · WhatsApp já está no cadastro de Aline');
    expect(texto()).toContain('Linha 5 · WhatsApp: obrigatório para cadastrar o cliente');
    expect(texto()).toContain('Linha 6 · WhatsApp: telefone inválido');

    fireEvent.click(screen.getByRole('button', { name: 'Importar 1' }));
    await waitFor(() => expect(store.importarClientes).toHaveBeenCalled());
    const [empresa, linhas] = store.importarClientes.mock.calls[0];
    expect(empresa).toBe('emp-1');
    expect(linhas).toEqual([{ nome: 'Bruna', telefone: '+5521998765432' }]);
  });
});

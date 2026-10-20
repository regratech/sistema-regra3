// O cadastro do cliente avisa as outras telas. O Responsável não oferece
// quem saiu da equipe (29/09/2026).
//
// O que este teste guarda:
//   1. salvar o cliente chama o invalidarCliente com o id dele. As telas que
//      mostram o nome (funil, operação, faturamento) ficam velhas;
//   2. a pessoa que saiu de Minha equipe (ficha inativa) não aparece para
//      escolher como responsável;
//   3. o cliente que já tinha essa pessoa como responsável continua mostrando
//      o nome dela, marcado "(fora da equipe)", sem deixar escolher de novo.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { Cliente } from '@/lib/crm';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

// O cliente de verdade tenta falar com a rede já no import.
const cadeia = (): unknown => new Proxy(() => {}, {
  get: (_alvo, prop) => (prop === 'then'
    ? (ok: (v: unknown) => void) => ok({ data: null, error: null })
    : cadeia),
  apply: () => cadeia(),
});
const clienteFalso = { from: () => cadeia(), rpc: () => cadeia(), schema: () => clienteFalso };
vi.mock('@/integrations/supabase/client', () => ({ supabase: clienteFalso, cal: () => clienteFalso, db: () => clienteFalso }));

const store = vi.hoisted(() => ({
  salvarCliente: vi.fn(async (p: Record<string, unknown>) => ({ id: 'cli-novo', ...p })),
  clienteComTelefone: vi.fn(async () => null),
  buscarDocumentoDuplicado: vi.fn(async () => null),
}));
vi.mock('@/lib/crm-store', () => store);
vi.mock('@/components/crm/Documentos', () => ({ default: () => null }));

// Listas CONSTANTES: um array novo a cada render faria os efeitos rodarem sem parar.
const dados = vi.hoisted(() => ({
  empresa: { empresaId: 'emp-1' },
  escopo: { empresaAlvo: 'emp-1', podeEditar: true },
  vazia: [] as unknown[],
  // O que usePessoasDoBuffet entrega: todo mundo, com a marca de quem saiu.
  pessoas: [
    { id: 'u-ana', nome: 'Ana', perfil: 'comercial', tem_login: true, ativo: true },
    { id: 'u-bia', nome: 'Bia', perfil: 'comercial', tem_login: false, ativo: true },
    { id: 'u-aline', nome: 'Aline', perfil: 'comercial', tem_login: false, ativo: false },
  ],
}));
vi.mock('@/hooks/use-crm', () => ({
  useCrm: () => dados.empresa,
  useClientes: () => ({ data: dados.vazia }),
  useFornecedores: () => ({ data: dados.vazia }),
  usePessoasDoBuffet: () => ({ data: dados.pessoas }),
}));
vi.mock('@/contexts/CrmEscopoContext', () => ({ useEscopo: () => dados.escopo }));

vi.mock('@/lib/cadastro-sync', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/cadastro-sync')>();
  return { ...real, invalidarCliente: vi.fn(real.invalidarCliente) };
});

const { default: ClienteForm } = await import('@/components/crm/ClienteForm');
const { invalidarCliente } = await import('@/lib/cadastro-sync');

const ESPERA = { timeout: 8000 };

const juliana = (extra: Partial<Cliente> = {}) => ({
  id: 'cli-1', empresa_id: 'emp-1', tipo_pessoa: 'pf', nome: 'Juliana Prado',
  telefone: '+5511987650001', status: 'lead', tags: [], restricoes: [],
  consentimento_contato: false, consentimento_imagem: false, ativo: true,
  responsavel_usuario_id: null,
  ...extra,
}) as unknown as Cliente;

function abrir(cliente?: Cliente, qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  render(
    <MemoryRouter>
      <QueryClientProvider client={qc}>
        <ClienteForm aberto cliente={cliente} onFechar={vi.fn()} />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  return qc;
}

/** Vai à aba Comercial e abre o Responsável pela conta. */
function abrirResponsavel() {
  fireEvent.click(screen.getByRole('button', { name: 'Comercial' }));
  const campo = screen.getByText('Responsável pela conta').closest('label') as HTMLElement;
  const botao = within(campo).getByRole('combobox');
  fireEvent.click(botao);
  return botao;
}

beforeEach(() => {
  vi.clearAllMocks();
  store.salvarCliente.mockImplementation(async (p) => ({ id: (p.id as string) ?? 'cli-novo', ...p }));
});

describe('ClienteForm: salvar avisa as telas que mostram o cliente', () => {
  // Mais tempo: é o primeiro da fila (aquece o jsdom) e, com outras suítes rodando junto, passava dos 5 s.
  it('chama o invalidarCliente com o id; funil, operação e faturamento ficam velhos', { timeout: 20_000 }, async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const quemMostra = [
      ['crm', 'cliente', 'cli-1'],
      ['crm', 'leads', 'todos'],
      ['crm', 'compromissos', 'proximos', 'todos'],
      ['operacao', 'op-1'],
      ['fin', 'receitas', 'emp-1'],
    ];
    quemMostra.forEach((c) => qc.setQueryData(c, []));
    abrir(juliana(), qc);
    fireEvent.change(screen.getByPlaceholderText('Nome do contratante'), { target: { value: 'Juliana Prado Lima' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(store.salvarCliente).toHaveBeenCalled(), ESPERA);
    await waitFor(() => expect(invalidarCliente).toHaveBeenCalledWith(qc, 'cli-1'), ESPERA);
    expect(quemMostra.filter((c) => !qc.getQueryState(c)?.isInvalidated)).toEqual([]);
  });

  it('cliente novo: o id que o banco devolveu', async () => {
    const qc = abrir();
    fireEvent.change(screen.getByPlaceholderText('Nome do contratante'), { target: { value: 'Marina Souza' } });
    fireEvent.change(screen.getByLabelText('WhatsApp'), { target: { value: '(21) 99876-5432' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(invalidarCliente).toHaveBeenCalledWith(qc, 'cli-novo'), ESPERA);
  });
});

describe('ClienteForm: quem saiu da equipe não é oferecido', () => {
  it('a pessoa inativa não aparece para escolher', async () => {
    abrir(juliana());
    abrirResponsavel();
    expect(await screen.findByRole('option', { name: 'Ana' }, ESPERA)).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Bia (sem acesso)' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Aline/ })).not.toBeInTheDocument();
  });

  it('o cliente que já era dela continua mostrando o nome, sem deixar escolher de novo', async () => {
    abrir(juliana({ responsavel_usuario_id: 'u-aline' }));
    const botao = abrirResponsavel();
    expect(botao).toHaveTextContent('Aline (fora da equipe)');
    const opcao = await screen.findByRole('option', { name: 'Aline (fora da equipe)' }, ESPERA);
    expect(opcao).toHaveAttribute('aria-disabled', 'true');
  });
});

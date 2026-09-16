// Meus dados, Meu acesso (pedido do dono em 16/09/2026): só o produto comprado
// e o prazo, nunca o nome interno do grupo de acesso. Sem a função no banco, a
// seção continua como antes, pelos grupos.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ItemDoMeuAcesso } from '@/lib/permissoes';

// Um encadeamento qualquer do cliente: `.from().select().eq().maybeSingle()`.
const encadeia = (): unknown => new Proxy(() => {}, {
  get: (_alvo, chave) => (chave === 'then' ? undefined : chave === 'maybeSingle'
    ? async () => ({ data: null, error: null })
    : encadeia()),
  apply: () => encadeia(),
});

vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: {}, storage: {} }, cal: () => encadeia() }));
vi.mock('@/lib/supabase-store', () => ({ sendRecoveryEmail: vi.fn() }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', email: 'dona@exemplo.com.br', user_metadata: { nome: 'Dona Exemplo' }, created_at: '2026-01-10T12:00:00Z' } }),
}));
vi.mock('@/hooks/use-acesso', () => ({
  useAcesso: () => ({
    isAdmin: false, loading: false,
    grupos: [{ id: 'g1', nome: 'Calendário teste', slug: 'calendario-teste', expira_em: null }],
  }),
}));

let resposta: ItemDoMeuAcesso[] | null = [];
vi.mock('@/lib/permissoes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/permissoes')>()),
  listarMeuAcesso: vi.fn(async () => resposta),
}));

const { default: MeusDadosPage } = await import('@/pages/MeusDadosPage');
const ESPERA = { timeout: 8000 };

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><MeusDadosPage /></QueryClientProvider>);
}

describe('meu acesso', { timeout: 20_000 }, () => {
  beforeEach(() => { resposta = []; });

  it('mostra o produto comprado e o prazo, sem o nome do grupo', async () => {
    resposta = [
      // Fim do dia 30/12/2027 em Brasília (02:59 UTC do dia seguinte).
      { tipo: 'compra', nome: 'Mesas & Receitas', fim: '2027-12-31T02:59:59.999+00:00', vigente: true },
      { tipo: 'compra', nome: 'Escola de buffet PRO', fim: null, vigente: true },
      { tipo: 'compra', nome: 'A Escalada 2026', fim: '2026-09-01T02:59:59.999+00:00', vigente: false },
      { tipo: 'manual', nome: null, fim: null, vigente: true },
    ];
    abrir();
    expect(await screen.findByText('Mesas & Receitas', {}, ESPERA)).toBeInTheDocument();
    expect(screen.getByText(/Vale até 30\/12\/2027/)).toBeInTheDocument();
    expect(screen.getByText('Escola de buffet PRO')).toBeInTheDocument();
    expect(screen.getByText('A Escalada 2026')).toBeInTheDocument();
    expect(screen.getByText('Venceu em 31/08/2026')).toBeInTheDocument();
    expect(screen.getByText('Acesso liberado pela Regra 3')).toBeInTheDocument();
    expect(screen.getAllByText('Sem prazo')).toHaveLength(2);
    expect(screen.queryByText('Calendário teste')).not.toBeInTheDocument();
  });

  it('sem nada comprado nem liberado: o recado de sempre', async () => {
    resposta = [];
    abrir();
    expect(await screen.findByText('Nenhum produto liberado. Fale com a Regra 3.', {}, ESPERA)).toBeInTheDocument();
    expect(screen.queryByText('Calendário teste')).not.toBeInTheDocument();
  });

  it('banco ainda sem a função: continua mostrando pelos grupos', async () => {
    resposta = null;
    abrir();
    expect(await screen.findByText('Calendário teste', {}, ESPERA)).toBeInTheDocument();
  });
});

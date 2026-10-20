// A janela "Padrões do orçamento" (16/10/2026): abre com o padrão gravado por
// cima do da planilha, margem e impostos só para consulta (vêm do Financeiro),
// campo fora do limite trava o Salvar e o Salvar grava o padrão inteiro.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({}), db: () => ({}) }));
const store = vi.hoisted(() => ({
  buscarPadraoDoOrcamento: vi.fn(async () => ({ verba_bebida: 4, comissao_pct: null })),
  salvarPadraoDoOrcamento: vi.fn(async (_e: string, _p: Record<string, number>) => {}),
  percentuaisDoFinanceiro: vi.fn(async () => ({ margem: 50, imposto: 6 })),
  despesaFixaDoFinanceiro: vi.fn(async () => null),
}));
vi.mock('@/lib/precificacao-store', () => store);

const { default: PadroesDoOrcamentoDialog } = await import('@/components/produtos/PadroesDoOrcamentoDialog');
const ESPERA = { timeout: 8000 };

function abrir() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PadroesDoOrcamentoDialog aberto onFechar={vi.fn()} empresaId="emp1" />
    </QueryClientProvider>,
  );
}
const salvar = () => screen.getByRole('button', { name: 'Salvar' });

describe('padrões do orçamento', { timeout: 30_000 }, () => {
  it('abre com o padrão do buffet, mostra margem e impostos do Financeiro e grava tudo', async () => {
    abrir();
    expect(await screen.findByLabelText('Bebida', {}, ESPERA)).toHaveValue('4');
    // O que o buffet não gravou é o da planilha.
    expect(screen.getByLabelText('Comissão')).toHaveValue('2');
    expect(screen.getByText('50%')).toBeInTheDocument();
    expect(screen.getByText('6%')).toBeInTheDocument();
    // Fora do padrão da planilha: oferece voltar.
    expect(screen.getByRole('button', { name: /Voltar ao padrão/ })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Gelo'), { target: { value: '2' } });
    fireEvent.click(salvar());
    await waitFor(() => expect(store.salvarPadraoDoOrcamento).toHaveBeenCalled(), ESPERA);
    const [empresa, padrao] = store.salvarPadraoDoOrcamento.mock.calls[0];
    expect(empresa).toBe('emp1');
    expect(padrao).toMatchObject({ verba_bebida: 4, verba_gelo: 2, comissao_pct: 2, cmv_alvo_pct: 18 });
    expect(padrao).not.toHaveProperty('margem_pct');
  });

  it('CMV alvo zerado fica vermelho e trava o Salvar', async () => {
    abrir();
    const cmv = await screen.findByLabelText('CMV alvo', {}, ESPERA);
    fireEvent.change(cmv, { target: { value: '0' } });
    await waitFor(() => expect(salvar()).toBeDisabled());
    expect(salvar()).toHaveAttribute('title', 'Preencha os campos com borda vermelha');
    expect(cmv.closest('label')).toHaveAttribute('data-falta');
  });
});

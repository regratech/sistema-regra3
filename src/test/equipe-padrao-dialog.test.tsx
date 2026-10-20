// A janela "Equipe padrão do buffet" (15/10/2026): a função sai da lista das
// funções da aba Equipe (e se cria digitando), e "Voltar ao padrão" só aparece
// fora do padrão, perguntando antes.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({}), db: () => ({}) }));
vi.mock('@/lib/precificacao-store', () => ({
  listarEquipePadrao: vi.fn(async () => []),
  salvarEquipePadrao: vi.fn(async () => {}),
  equipeDoBuffet: vi.fn(async () => [
    { id: 'p1', nome: 'Rita', funcoes: ['Garçom', 'Recepcionista'], diaria: 200, diaria_por_funcao: { Garçom: 200 }, ativo: true },
    { id: 'p2', nome: 'Lia', funcoes: ['Sommelier'], diaria: 300, ativo: false },
  ]),
}));

const { default: EquipePadraoDialog } = await import('@/components/produtos/EquipePadraoDialog');
const ESPERA = { timeout: 8000 };

function abrir() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <EquipePadraoDialog aberto onFechar={vi.fn()} empresaId="emp1" />
    </QueryClientProvider>,
  );
}

describe('equipe padrão do buffet', { timeout: 30_000 }, () => {
  it('no padrão não oferece voltar a ele; mexeu, oferece e pergunta antes', async () => {
    abrir();
    await screen.findByRole('button', { name: /Adicionar função/ }, ESPERA);
    expect(screen.queryByRole('button', { name: /Voltar ao padrão/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Adicionar função/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Voltar ao padrão/ }, ESPERA));
    expect(await screen.findByText('Tem certeza que quer voltar ao padrão?', {}, ESPERA)).toBeInTheDocument();
    // O da caixa de confirmação é o último com esse nome.
    fireEvent.click(screen.getAllByRole('button', { name: 'Voltar ao padrão' }).at(-1)!);
    await waitFor(() => expect(screen.queryByRole('button', { name: /Voltar ao padrão/ })).not.toBeInTheDocument(), ESPERA);
  });

  it('a função nova sai da lista da aba Equipe (só de quem está ativo) ou se cria digitando', async () => {
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: /Adicionar função/ }, ESPERA));
    const nova = screen.getAllByRole('combobox').find((b) => /Escolha a função/.test(b.textContent ?? ''))!;
    fireEvent.click(nova);
    const nomes = (await screen.findAllByRole('option', {}, ESPERA)).map((o) => o.textContent ?? '');
    expect(nomes.some((n) => n.startsWith('Garçom'))).toBe(true);
    expect(nomes.some((n) => n.startsWith('Recepcionista') && n.includes('sem diária'))).toBe(true);
    expect(nomes.some((n) => n.startsWith('Sommelier'))).toBe(false);

    fireEvent.change(screen.getByPlaceholderText(/Buscar/), { target: { value: 'Churrasqueiro' } });
    fireEvent.click(await screen.findByRole('option', { name: /Criar a função/ }, ESPERA));
    await waitFor(() => expect(screen.getAllByRole('combobox').some((b) => b.textContent?.includes('Churrasqueiro'))).toBe(true), ESPERA);
  });
});

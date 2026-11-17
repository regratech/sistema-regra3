// /admin/encomendas: ligar cada buffet do Regra+ à sua loja das Encomendas.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const MENSAGEM_LOJA_JA_LIGADA = 'Esta loja já está ligada a outro buffet.';

const m = vi.hoisted(() => ({
  getAllOwners: vi.fn(),
  listarVinculos: vi.fn(),
  ligarLoja: vi.fn(),
  desligarLoja: vi.fn(),
  toastErro: vi.fn(),
}));

vi.mock('@/lib/supabase-store', () => ({ getAllOwners: m.getAllOwners }));
vi.mock('@/encomendas/dados/api', async (orig) => ({
  ...(await orig<typeof import('@/encomendas/dados/api')>()),
  listarVinculos: m.listarVinculos,
  ligarLoja: m.ligarLoja,
  desligarLoja: m.desligarLoja,
}));
vi.mock('sonner', () => ({ toast: { error: m.toastErro, success: vi.fn() } }));

const { default: LojasDasEncomendas } = await import('@/components/admin/LojasDasEncomendas');
const { ErroDasEncomendas } = await import('@/encomendas/dados/api');

const donos = [
  { user_id: 'd1', name: 'Buffet Um', email: 'um@x.com', created_at: '', avatar_url: null },
  { user_id: 'd2', name: 'Buffet Dois', email: 'dois@x.com', created_at: '', avatar_url: null },
];
const lojas = [
  { id: 'l1', nome: 'Loja Alfa', endereco: 'alfa' },
  { id: 'l2', nome: 'Loja Beta', endereco: 'beta' },
  { id: 'l3', nome: 'Loja Gama', endereco: 'gama' },
];

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><LojasDasEncomendas /></QueryClientProvider>);
}
const linha = (nome: string) => screen.getByText(nome).closest('tr') as HTMLElement;
function abrirMenu(nome: string) {
  const botao = within(linha(nome)).getByRole('button', { name: /Sem loja|Loja/ });
  fireEvent.pointerDown(botao, { button: 0, ctrlKey: false });
  fireEvent.keyDown(botao, { key: 'Enter' });
}

describe('/admin/encomendas', () => {
  beforeEach(() => {
    Object.values(m).forEach((f) => f.mockReset());
    m.getAllOwners.mockResolvedValue(donos);
    m.listarVinculos.mockResolvedValue({ vinculos: [{ donoId: 'd1', buffetId: 'l1' }], lojas });
    m.ligarLoja.mockResolvedValue(undefined);
    m.desligarLoja.mockResolvedValue(undefined);
  });

  it('lista os buffets com a loja de cada um', async () => {
    abrir();
    expect(await screen.findByText('Buffet Um')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /Buffet/ })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /Loja/ })).toBeInTheDocument();
    expect(within(linha('Buffet Um')).getByText('Loja Alfa')).toBeInTheDocument();
    expect(within(linha('Buffet Dois')).getByText('Sem loja')).toBeInTheDocument();
  });

  it('ligar: escolher a loja chama ligarLoja e recarrega a lista', async () => {
    abrir();
    await screen.findByText('Buffet Dois');
    abrirMenu('Buffet Dois');
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Loja Beta' }));
    await waitFor(() => expect(m.ligarLoja).toHaveBeenCalledWith('d2', 'l2'));
    await waitFor(() => expect(m.listarVinculos).toHaveBeenCalledTimes(2));
  });

  it('desligar: escolher "Sem loja" chama desligarLoja', async () => {
    abrir();
    await screen.findByText('Buffet Um');
    abrirMenu('Buffet Um');
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Sem loja' }));
    await waitFor(() => expect(m.desligarLoja).toHaveBeenCalledWith('d1'));
    expect(m.ligarLoja).not.toHaveBeenCalled();
  });

  it('clicar de novo na loja atual NÃO desliga o buffet', async () => {
    abrir();
    await screen.findByText('Buffet Um');
    abrirMenu('Buffet Um');
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Loja Alfa' }));
    await new Promise((r) => setTimeout(r, 50));
    expect(m.desligarLoja).not.toHaveBeenCalled();
    expect(m.ligarLoja).not.toHaveBeenCalled();
  });

  it('os seletores ficam desligados enquanto a gravação está em andamento', async () => {
    m.ligarLoja.mockReturnValue(new Promise(() => {}));
    abrir();
    await screen.findByText('Buffet Dois');
    abrirMenu('Buffet Dois');
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Loja Beta' }));
    await waitFor(() => expect(within(linha('Buffet Um')).getByRole('button', { name: /Loja/ })).toBeDisabled());
    expect(within(linha('Buffet Dois')).getByRole('button', { name: /Loja|Sem loja/ })).toBeDisabled();
  });

  it('loja já ligada a outro buffet não aparece nas outras linhas, mas aparece na própria', async () => {
    abrir();
    await screen.findByText('Buffet Dois');
    abrirMenu('Buffet Dois');
    expect(await screen.findByRole('menuitemcheckbox', { name: 'Loja Beta' })).toBeInTheDocument();
    expect(screen.getByRole('menuitemcheckbox', { name: 'Loja Gama' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitemcheckbox', { name: 'Loja Alfa' })).not.toBeInTheDocument();
  });

  it('a loja atual aparece nas opções da própria linha', async () => {
    abrir();
    await screen.findByText('Buffet Um');
    abrirMenu('Buffet Um');
    expect(await screen.findByRole('menuitemcheckbox', { name: 'Loja Alfa' })).toBeInTheDocument();
  });

  it('erro do servidor aparece num toast com a mensagem dele', async () => {
    m.ligarLoja.mockRejectedValue(new ErroDasEncomendas(MENSAGEM_LOJA_JA_LIGADA, 409));
    abrir();
    await screen.findByText('Buffet Dois');
    abrirMenu('Buffet Dois');
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Loja Beta' }));
    await waitFor(() => expect(m.toastErro).toHaveBeenCalledWith(MENSAGEM_LOJA_JA_LIGADA));
  });
});

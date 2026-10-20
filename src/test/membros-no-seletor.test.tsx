// A equipe dentro do seletor de buffet do admin (14/10/2026): a setinha abre os
// membros, e escolher alguém troca o buffet e filtra a tela por essa pessoa.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { OwnerProfile } from '@/lib/supabase-store';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({}), db: () => ({}) }));
const getMyMembers = vi.fn(async (_dono: string) => [
  { name: 'Carla Souza', member_user_id: 'u-carla' },
  { name: 'Sem Login', member_user_id: null },
]);
vi.mock('@/lib/supabase-store', () => ({ getMyMembers: (d: string) => getMyMembers(d) }));

const { default: AdminUserPicker } = await import('@/components/AdminUserPicker');

beforeAll(() => {
  // O cmdk rola o item escolhido até a vista; o jsdom não tem isso.
  Element.prototype.scrollIntoView = () => {};
});

const DONOS: OwnerProfile[] = [
  { user_id: 'dono-1', name: 'Casa de Arte', email: 'casa@arte.com', created_at: '', avatar_url: null },
  { user_id: 'dono-2', name: 'Marina Barbosa', email: 'marina@x.com', created_at: '', avatar_url: null },
];

function abrir(props: { onMembro?: (dono: string, nome: string) => void } = {}) {
  const onChange = vi.fn();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <AdminUserPicker owners={DONOS} value="dono-2" onChange={onChange} {...props} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: /Marina Barbosa/ }));
  return { onChange };
}

describe('a equipe no seletor de buffet', () => {
  it('a setinha abre a equipe sem escolher o buffet; escolher alguém troca o buffet e filtra', async () => {
    const onMembro = vi.fn();
    const { onChange } = abrir({ onMembro });
    fireEvent.click(screen.getByRole('button', { name: 'Ver a equipe de Casa de Arte' }));
    // Abrir a equipe não troca de buffet nem fecha a lista.
    expect(onChange).not.toHaveBeenCalled();
    // O dono primeiro; só entra da equipe quem tem login.
    expect(await screen.findByText('Carla Souza')).toBeInTheDocument();
    expect(screen.getAllByText('Casa de Arte')).toHaveLength(2);
    expect(screen.queryByText('Sem Login')).not.toBeInTheDocument();
    expect(getMyMembers).toHaveBeenCalledWith('dono-1');

    fireEvent.click(screen.getByText('Carla Souza'));
    await waitFor(() => expect(onMembro).toHaveBeenCalledWith('dono-1', 'Carla Souza'));
    expect(onChange).toHaveBeenCalledWith('dono-1');
  });

  it('em tela sem filtro por pessoa, não há setinha', () => {
    abrir();
    expect(screen.queryByRole('button', { name: /Ver a equipe/ })).not.toBeInTheDocument();
  });
});

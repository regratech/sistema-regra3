// Cardápios (parte 3, Task 4): o Sair da conta (Sidebar) pergunta antes quando há um cardápio novo aberto; sem guarda, sai
// na hora, como sempre.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.setConfig({ testTimeout: 20_000 });

const signOut = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: null } }) } },
  cal: () => ({}),
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', email: 'a@b.com', user_metadata: {} }, loading: false, signOut }),
}));
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: false, loading: false }) }));
vi.mock('@/hooks/use-membership', () => ({ useMembership: () => ({ isMember: false, loading: false }) }));
vi.mock('@/hooks/use-buffet-name', () => ({ useBuffetName: () => null }));
vi.mock('@/hooks/use-meu-perfil', () => ({ useMeuPerfil: () => ({ nome: 'Fulana', avatarUrl: null }) }));
vi.mock('@/hooks/use-acesso', () => ({ useAcesso: () => ({ isAdmin: false, loading: false, pode: () => true }) }));
vi.mock('@/components/AtalhoAgenda', () => ({ default: () => null }));

const { default: Sidebar } = await import('@/components/Sidebar');
const { AvisoDeSaida } = await import('@/cardapios/componentes/aviso-de-saida');

function Onde() {
  return <p data-testid="onde">{useLocation().pathname}</p>;
}

function abrir(comCardapioNovo: boolean) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/cardapios/novo']}>
        <Onde />
        <Sidebar />
        {comCardapioNovo && <AvisoDeSaida ativo={() => true} antesDeSair={async () => false} texto="Ainda não foi concluído." />}
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Sair da conta', () => {
  beforeEach(() => {
    signOut.mockClear();
  });

  it('com um cardápio novo aberto, pergunta: "Continuar aqui" não sai da conta; "Sair mesmo assim" sai', async () => {
    const usuario = userEvent.setup();
    abrir(true);
    await usuario.click(screen.getByTitle('Sair'));
    await usuario.click(await screen.findByRole('button', { name: 'Continuar aqui' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await act(() => new Promise((ok) => setTimeout(ok, 50)));
    expect(signOut).not.toHaveBeenCalled();
    expect(screen.getByTestId('onde')).toHaveTextContent('/cardapios/novo');

    await usuario.click(screen.getByTitle('Sair'));
    await usuario.click(await screen.findByRole('button', { name: 'Sair mesmo assim' }));
    await waitFor(() => expect(screen.getByTestId('onde')).toHaveTextContent('/login'));
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('sem guarda, sai na hora, sem aviso', async () => {
    const usuario = userEvent.setup();
    abrir(false);
    await usuario.click(screen.getByTitle('Sair'));
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(screen.getByTestId('onde')).toHaveTextContent('/login'));
  });
});

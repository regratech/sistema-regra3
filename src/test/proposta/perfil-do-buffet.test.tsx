// O perfil do buffet nas propostas nasce com o que o sistema já sabe
// (16/10/2026, pedido da dona: "pode colocar as infos que já tem do buffet"):
// o nome e a história do robô, os diferenciais no Sobre nós e o WhatsApp
// conectado. O que o buffet já gravou no perfil vale mais que a sugestão.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({}), db: () => ({}) }));
vi.mock('@/hooks/use-proposta', () => ({ useEnderecosDasFotos: () => ({ urlDaFoto: (a: string) => a, prontas: true, mapa: {} }) }));
const store = vi.hoisted(() => ({
  gravado: null as null | Record<string, unknown>,
}));
vi.mock('@/lib/proposta-store', async (original) => ({
  ...(await original<typeof import('@/lib/proposta-store')>()),
  buscarPerfilDoBuffet: vi.fn(async () => store.gravado),
  salvarPerfilDoBuffet: vi.fn(async () => {}),
  sugestaoDoPerfil: vi.fn(async () => ({
    nome: 'Buffet Sabor da Casa', telefone: '+5519999990000',
    historia: 'Começamos em 1998 na cozinha da vó.', diferenciais: 'Cardápio autoral e equipe própria.',
    logo: 'https://exemplo.supabase.co/storage/v1/object/public/avatars/dono.png',
  })),
}));

const { default: PerfilDoBuffetDialog } = await import('@/components/proposta/PerfilDoBuffetDialog');
const ESPERA = { timeout: 8000 };

function abrir() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PerfilDoBuffetDialog aberto onFechar={vi.fn()} empresaId="emp1" nomeDoCadastro="Cadastro antigo" />
    </QueryClientProvider>,
  );
}

describe('perfil do buffet nas propostas', { timeout: 30_000 }, () => {
  beforeEach(() => { store.gravado = null; });

  it('sem perfil gravado, nasce com o nome, a história, os diferenciais e o WhatsApp do buffet', async () => {
    abrir();
    expect(await screen.findByDisplayValue('Buffet Sabor da Casa', {}, ESPERA)).toBeInTheDocument();
    expect(screen.getByDisplayValue('Começamos em 1998 na cozinha da vó.')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Cardápio autoral e equipe própria.')).toBeInTheDocument();
    expect(screen.getByDisplayValue(/99999-0000/)).toBeInTheDocument();
    // O logo já vem com a foto do buffet no sistema.
    expect(document.querySelector('img[src="https://exemplo.supabase.co/storage/v1/object/public/avatars/dono.png"]')).not.toBeNull();
  });

  it('o que já está gravado no perfil vale mais que a sugestão', async () => {
    store.gravado = { nome: 'Sabor Eventos', instagram: '@sabor', telefone: '', logo: null, textos: { historia: 'A nossa história.' } };
    abrir();
    expect(await screen.findByDisplayValue('Sabor Eventos', {}, ESPERA)).toBeInTheDocument();
    expect(screen.getByDisplayValue('A nossa história.')).toBeInTheDocument();
    expect(screen.queryByDisplayValue('Buffet Sabor da Casa')).not.toBeInTheDocument();
    // O telefone vazio no perfil ainda pega o WhatsApp.
    expect(screen.getByDisplayValue(/99999-0000/)).toBeInTheDocument();
  });
});

// Cardápios (parte 2, Task 8, correção): o admin troca de buffet com o Meu buffet aberto. O cache da tela é do dono antigo
// e tem que sumir: a tela abre com o perfil do dono novo e nenhuma gravação leva os dados de um para o outro.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@/cardapios/telas/testes-apoio/preparar-telas';

const estado = vi.hoisted(() => ({
  dono: 'A' as string | null,
  gravados: [] as { dono: string | null; perfil: { nome: string } }[],
  uploads: [] as (string | null)[],
}));

vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: false, loading: false }) }));
vi.mock('@/hooks/use-produtos', () => ({
  useProdutosEscopo: () => ({ isAdmin: false, empresaId: estado.dono, podeEditar: true, pronto: true, carregando: false, erro: null }),
}));
vi.mock('@/cardapios/nucleo/validar-catalogo', () => ({ PARTES_DO_CATALOGO: [], validarCatalogo: () => ({}) }));
vi.mock('@/cardapios/dados/repositorios-supabase', () => ({
  repositoriosNoSupabase: (dono: string | null) => ({ dono }),
  resolverUrlsDasFotos: async () => new Map(),
}));
vi.mock('@/cardapios/servidor/app', () => ({
  criarApp: ({ dono }: { dono: string | null }) => ({
    request: async (caminho: string, opcoes: RequestInit = {}) => {
      if (caminho === '/api/buffet' && opcoes.method === 'PUT') {
        const perfil = JSON.parse(String(opcoes.body));
        estado.gravados.push({ dono, perfil });
        return Response.json(perfil);
      }
      // TEXTO NOVO: o envio do logo (FormData pelo app) guarda a foto e devolve o nome dela
      if (caminho === '/api/uploads' && opcoes.method === 'POST') {
        estado.uploads.push(dono);
        return Response.json({ arquivo: 'logo-de-b.png', url: '/api/uploads/logo-de-b.png' }, { status: 201 });
      }
      if (caminho === '/api/buffet') return Response.json({ nome: `Buffet ${dono}`, instagram: '', telefone: '', logoClaro: null });
      return Response.json({});
    },
  }),
}));

const { ServidorDosCardapios } = await import('@/cardapios/dados/servidor-do-escopo');
const { MeuBuffet } = await import('@/cardapios/telas/buffet/meu-buffet');

const arvore = (cliente: QueryClient) => (
  <QueryClientProvider client={cliente}>
    <MemoryRouter>
      <ServidorDosCardapios>
        <MeuBuffet />
      </ServidorDosCardapios>
    </MemoryRouter>
  </QueryClientProvider>
);

beforeEach(() => {
  estado.dono = 'A';
  estado.gravados.length = 0;
  estado.uploads.length = 0;
});

describe('Meu buffet ao trocar de dono', () => {
  it('abre com o perfil do dono novo e não grava o do antigo no novo, nem ao sair de um campo', async () => {
    const usuario = userEvent.setup();
    const cliente = new QueryClient();
    const { rerender } = render(arvore(cliente));
    expect(await screen.findByDisplayValue('Buffet A', {}, { timeout: 10_000 })).toBeInTheDocument();

    estado.dono = 'B';
    rerender(arvore(cliente));
    const nome = await screen.findByDisplayValue('Buffet B', {}, { timeout: 10_000 });
    expect(screen.queryByDisplayValue('Buffet A')).toBeNull();

    // Passar por um campo sem mudar não grava; mudar um campo grava o perfil de B
    await usuario.click(screen.getByRole('textbox', { name: 'Instagram' }));
    await usuario.tab();
    expect(estado.gravados).toEqual([]);
    await usuario.type(screen.getByRole('textbox', { name: 'Instagram' }), '@b');
    await usuario.click(nome);
    await waitFor(() => expect(estado.gravados).toHaveLength(1));
    expect(estado.gravados[0]).toEqual({ dono: 'B', perfil: expect.objectContaining({ nome: 'Buffet B', instagram: '@b' }) });
    expect(estado.gravados.some((g) => g.perfil.nome === 'Buffet A')).toBe(false);

    // TEXTO NOVO: depois da troca, enviar um logo grava só o perfil de B (o nome e o instagram dele, com o logo novo)
    await usuario.upload(screen.getByLabelText('Enviar logo: Logo'), new File(['png'], 'logo.png', { type: 'image/png' }));
    await waitFor(() => expect(estado.gravados).toHaveLength(2));
    expect(estado.gravados[1]).toEqual({ dono: 'B', perfil: expect.objectContaining({ nome: 'Buffet B', instagram: '@b', logoClaro: 'logo-de-b.png' }) });
    expect(estado.uploads).toEqual(['B']); // o envio foi para o app do dono novo
    expect(estado.gravados.some((g) => g.dono !== 'B' || g.perfil.nome === 'Buffet A')).toBe(false);
  });
});

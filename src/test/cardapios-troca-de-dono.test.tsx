// Cardápios (parte 2, Task 3, correções): ao trocar de dono, um envio ainda em andamento (e o que ele encadeia) termina
// no app do dono ANTIGO, e as telas do dono antigo não piscam sob o dono novo. A api é a de verdade; os apps são falsos.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({
  dono: 'A' as string | null,
  apps: [] as { dono: string | null; pedidos: string[]; liberar: (() => void) | null }[],
  telas: [] as string[],
  aoDesmontar: null as null | (() => void),
}));

vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: false, loading: false }) }));
vi.mock('@/hooks/use-produtos', () => ({
  useProdutosEscopo: () => ({ isAdmin: false, empresaId: estado.dono, podeEditar: true, pronto: true, carregando: false, erro: null }),
}));
vi.mock('@/cardapios/nucleo/validar-catalogo', () => ({ PARTES_DO_CATALOGO: [], validarCatalogo: () => ({}) }));
vi.mock('@/cardapios/dados/repositorios-supabase', () => ({
  repositoriosNoSupabase: (dono: string | null) => ({ dono }),
  resolverUrlsDasFotos: () => '',
}));
vi.mock('@/cardapios/servidor/app', () => ({
  criarApp: ({ dono }: { dono: string | null }) => {
    const app = {
      dono,
      pedidos: [] as string[],
      liberar: null as (() => void) | null,
      request: async (caminho: string) => {
        app.pedidos.push(caminho);
        // O primeiro pedido do app A fica preso até o teste soltá-lo.
        if (dono === 'A' && app.pedidos.length === 1) await new Promise<void>((ok) => (app.liberar = ok));
        return new Response(JSON.stringify({ cardapios: [], problemas: [] }), { status: 200 });
      },
    };
    estado.apps.push(app);
    return app;
  },
}));

const { ServidorDosCardapios } = await import('@/cardapios/dados/servidor-do-escopo');
const { api } = await import('@/cardapios/dados/api');

/** A tela: ao sair, envia (preso) e, quando termina, encadeia o envio seguinte, como o salvar do desmonte do gerador. */
function Tela({ nome }: { nome: string }) {
  useEffect(() => {
    estado.telas.push(nome);
    return () => {
      void api.cardapios().then(() => api.cardapios());
    };
  }, [nome]);
  return <p>tela do dono {nome}</p>;
}

const arvore = (cliente: QueryClient) => (
  <QueryClientProvider client={cliente}>
    <MemoryRouter>
      <ServidorDosCardapios>
        <Tela nome={String(estado.dono)} />
      </ServidorDosCardapios>
    </MemoryRouter>
  </QueryClientProvider>
);

beforeEach(() => {
  estado.dono = 'A';
  estado.apps.length = 0;
  estado.telas.length = 0;
});

describe('troca de dono', () => {
  it('o envio em andamento e o que ele encadeia vão para o app do dono antigo', async () => {
    const cliente = new QueryClient();
    const { rerender } = render(arvore(cliente));
    await screen.findByText('tela do dono A', {}, { timeout: 10_000 });
    const appA = estado.apps[0];

    estado.dono = 'B';
    rerender(arvore(cliente));
    // A tela de A saiu e mandou o primeiro envio (preso); o dono novo ainda não está ligado.
    await waitFor(() => expect(appA.pedidos).toHaveLength(1));
    expect(screen.queryByText('tela do dono B')).toBeNull();
    expect(screen.queryByText('tela do dono A')).toBeNull();

    appA.liberar?.();
    await screen.findByText('tela do dono B', {}, { timeout: 10_000 });
    const appB = estado.apps.find((a) => a.dono === 'B');
    expect(appA.pedidos).toHaveLength(2); // o envio encadeado ficou no dono antigo
    expect(appB?.pedidos ?? []).toHaveLength(0);
  });

  it('as telas só voltam com o dono novo (nunca a do dono antigo)', async () => {
    const cliente = new QueryClient();
    const { rerender } = render(arvore(cliente));
    await screen.findByText('tela do dono A', {}, { timeout: 10_000 });
    estado.dono = 'B';
    rerender(arvore(cliente));
    await waitFor(() => expect(estado.apps[0].pedidos).toHaveLength(1));
    estado.apps[0].liberar?.();
    await screen.findByText('tela do dono B', {}, { timeout: 10_000 });
    expect(estado.telas).toEqual(['A', 'B']);
  });
});

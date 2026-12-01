// Cardápios (parte 2, Task 3, correções): ao trocar de dono, um envio ainda em andamento (e o que ele encadeia) termina
// no app do dono ANTIGO, e as telas do dono antigo não piscam sob o dono novo. A api é a de verdade; os apps são falsos.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({
  dono: 'A' as string | null,
  apps: [] as { dono: string | null; pedidos: string[]; liberar: (() => void) | null }[],
  telas: [] as string[],
  aoDesmontar: null as null | (() => void),
  // TEXTO NOVO (parte 3, Task 4): o admin com o seletor de buffet
  admin: false,
  trocas: [] as string[],
}));

vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: estado.admin, loading: false }) }));
vi.mock('@/hooks/use-produtos', () => ({
  useProdutosEscopo: () => ({ isAdmin: estado.admin, empresaId: estado.dono, podeEditar: true, pronto: true, carregando: false, erro: null }),
}));
// TEXTO NOVO (parte 3, Task 4): o escopo do admin vem de um valor de teste (o seletor de verdade lê dele pela ponte)
vi.mock('@/hooks/use-crm-empresa', () => ({ useCrm: () => ({ empresaId: 'regra3' }) }));
vi.mock('@/lib/crm-store', () => ({ listarPessoasDoBuffet: async () => [] }));
vi.mock('@/contexts/CrmEscopoContext', async (original) => {
  const real = await original<typeof import('@/contexts/CrmEscopoContext')>();
  const valor = {
    valor: real.MEU,
    setValor: (v: string) => void estado.trocas.push(v),
    isAdmin: true,
    buffets: [{ empresa_id: 'B', nome: 'Buffet B', email: null, avatar_url: null }],
    empresaFiltro: 'regra3',
    empresaAlvo: 'regra3',
    verTodos: false,
    ehMeu: true,
    podeEditar: true,
    podeCriar: true,
    nomeEscopo: 'Meu buffet',
    escopoPronto: true,
    nomeDoBuffet: () => '',
  } as unknown as Parameters<typeof real.PonteDoEscopo>[0]['valor'];
  return { ...real, CrmEscopoProvider: ({ children }: { children: ReactNode }) => <real.PonteDoEscopo valor={valor}>{children}</real.PonteDoEscopo> };
});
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
const { useCardapiosEscopo } = await import('@/cardapios/dados/escopo-dos-cardapios');
const { AvisoDeSaida } = await import('@/cardapios/componentes/aviso-de-saida');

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
  estado.admin = false;
  estado.trocas.length = 0;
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

  // TEXTO NOVO (parte 3, Task 4): o aviso do cardápio novo (o mesmo AvisoDeSaida da moldura do editor, no estado de um
  // cardápio novo: ativo e sem como salvar sozinho) segura a troca de buffet do seletor dos Cardápios.
  it('com um cardápio novo aberto, trocar de buffet pergunta; "Continuar aqui" fica no mesmo dono e nada vai para o outro', async () => {
    const usuario = userEvent.setup();
    estado.admin = true;
    const descartar = vi.fn(async () => {});
    function CardapioNovoAberto() {
      const { seletor, dono } = useCardapiosEscopo();
      return (
        <>
          {seletor}
          <p>cardápio novo do dono {String(dono)}</p>
          <AvisoDeSaida ativo={() => true} antesDeSair={async () => false} titulo="Sair sem concluir?" texto="Este cardápio ainda não foi concluído." aoSairMesmoAssim={descartar} />
        </>
      );
    }
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <ServidorDosCardapios>
            <CardapioNovoAberto />
          </ServidorDosCardapios>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByText('cardápio novo do dono null', {}, { timeout: 10_000 });

    await usuario.click(screen.getByRole('button', { name: /Buffet: Regra 3/ }));
    await usuario.click(await screen.findByText('Buffet B'));
    const aviso = await screen.findByRole('dialog');
    expect(within(aviso).getByRole('heading', { name: 'Sair sem concluir?' })).toBeInTheDocument();
    await usuario.click(within(aviso).getByRole('button', { name: 'Continuar aqui' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    expect(estado.trocas).toEqual([]); // a escolha não chegou ao escopo: o seletor fica no dono de antes
    expect(screen.getByRole('button', { name: /Buffet: Regra 3/ })).toBeInTheDocument();
    expect(screen.getByText('cardápio novo do dono null')).toBeInTheDocument();
    expect(descartar).not.toHaveBeenCalled();
    expect(estado.apps.map((a) => a.dono)).toEqual([null]); // nenhum app (nem pedido) do outro buffet
  });
});

// Cardápios (parte 2, Task 3, correções): ao trocar de dono, um envio ainda em andamento (e o que ele encadeia) termina
// no app do dono ANTIGO, e as telas do dono antigo não piscam sob o dono novo. A api é a de verdade; os apps são falsos.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation, useNavigationType } from 'react-router-dom';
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
  /** O que cada dono recebeu, na ordem. */
  chamadas: [] as { dono: string | null; pedido: string }[],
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
  // Como o provedor de verdade: escolher um buffet muda o dono dos cardápios
  const valorDe = (escolhido: string, escolher: (v: string) => void) =>
    ({
    valor: escolhido,
    setValor: (v: string) => {
      estado.trocas.push(v);
      escolher(v);
    },
    isAdmin: true,
    buffets: [{ empresa_id: 'B', nome: 'Buffet B', email: null, avatar_url: null }],
    empresaFiltro: escolhido === real.MEU ? 'regra3' : escolhido,
    empresaAlvo: escolhido === real.MEU ? 'regra3' : escolhido,
    verTodos: false,
    ehMeu: escolhido === real.MEU,
    podeEditar: true,
    podeCriar: true,
    nomeEscopo: escolhido === real.MEU ? 'Meu buffet' : `Buffet ${escolhido}`,
    escopoPronto: true,
    nomeDoBuffet: () => '',
    }) as unknown as Parameters<typeof real.PonteDoEscopo>[0]['valor'];
  function CrmEscopoProvider({ children }: { children: ReactNode }) {
    const [escolhido, escolher] = useState<string>(real.MEU);
    const valor = useMemo(() => valorDe(escolhido, escolher), [escolhido]);
    return <real.PonteDoEscopo valor={valor}>{children}</real.PonteDoEscopo>;
  }
  return { ...real, CrmEscopoProvider };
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
      request: async (caminho: string, opcoes: RequestInit = {}) => {
        app.pedidos.push(caminho);
        estado.chamadas.push({ dono, pedido: `${opcoes.method ?? 'GET'} ${caminho}` });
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
const { default: LayoutDosCardapios } = await import('@/cardapios/telas/LayoutDosCardapios');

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
  estado.chamadas.length = 0;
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

    await usuario.click(screen.getAllByRole('button', { name: /Buffet: Regra 3/ })[0]);
    await usuario.click(await screen.findByText('Buffet B'));
    const aviso = await screen.findByRole('dialog');
    expect(within(aviso).getByRole('heading', { name: 'Sair sem concluir?' })).toBeInTheDocument();
    await usuario.click(within(aviso).getByRole('button', { name: 'Continuar aqui' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    expect(estado.trocas).toEqual([]); // a escolha não chegou ao escopo: o seletor fica no dono de antes
    expect(screen.getAllByRole('button', { name: /Buffet: Regra 3/ })[0]).toBeInTheDocument();
    expect(screen.getByText('cardápio novo do dono null')).toBeInTheDocument();
    expect(descartar).not.toHaveBeenCalled();
    expect(estado.apps.map((a) => a.dono)).toEqual([null]); // nenhum app (nem pedido) do outro buffet
  });

  // MUDANÇA NO REGRA+ (parte 3, Task 5): o seletor da faixa do celular (LayoutDosCardapios) mostra o nome do buffet e passa pela mesma guarda
  it('o seletor da faixa do celular mostra o nome do buffet e também pergunta antes de trocar ("Continuar aqui" fica no dono de antes)', async () => {
    const usuario = userEvent.setup();
    estado.admin = true;
    function CardapioNovoAberto() {
      return (
        <>
          <p>cardápio novo</p>
          <AvisoDeSaida ativo={() => true} antesDeSair={async () => false} titulo="Sair sem concluir?" texto="Ainda não foi concluído." aoSairMesmoAssim={async () => {}} />
        </>
      );
    }
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={['/cardapios/novo']}>
          <Routes>
            <Route element={<LayoutDosCardapios />}>
              <Route path="/cardapios/:id" element={<CardapioNovoAberto />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByText('cardápio novo', {}, { timeout: 10_000 });
    const faixa = within(screen.getByTestId('acoes-no-celular'));
    const seletor = faixa.getByRole('button', { name: /Buffet: Regra 3/ });
    // O nome do buffet aparece (o span não é "hidden" como no cabeçalho do app)
    const nome = within(seletor).getByText('Regra 3');
    expect(nome).not.toHaveClass('hidden');

    await usuario.click(seletor);
    await usuario.click(await screen.findByText('Buffet B'));
    const aviso = await screen.findByRole('dialog');
    await usuario.click(within(aviso).getByRole('button', { name: 'Continuar aqui' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(estado.trocas).toEqual([]);
    expect(faixa.getByRole('button', { name: /Buffet: Regra 3/ })).toBeInTheDocument();
  });

  it('com um cardápio novo aberto, trocar de buffet e "Sair mesmo assim": descarta no dono antigo, troca uma vez e leva para a lista', async () => {
    const usuario = userEvent.setup();
    estado.admin = true;
    function CardapioNovoAberto() {
      const { seletor } = useCardapiosEscopo();
      return (
        <>
          {seletor}
          <p>cardápio novo</p>
          <AvisoDeSaida ativo={() => true} antesDeSair={async () => false} texto="Ainda não foi concluído." aoSairMesmoAssim={() => api.arquivarCardapio('novo')} />
        </>
      );
    }
    function Lista() {
      return <p>lista do dono {String(useCardapiosEscopo().dono)}</p>;
    }
    function Onde() {
      return <p data-testid="onde">{`${useNavigationType()} ${useLocation().pathname}`}</p>;
    }
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={['/cardapios/novo']}>
          <Onde />
          <Routes>
            <Route element={<LayoutDosCardapios />}>
              <Route path="/cardapios" element={<Lista />} />
              <Route path="/cardapios/:id" element={<CardapioNovoAberto />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByText('cardápio novo', {}, { timeout: 10_000 });
    await usuario.click(screen.getAllByRole('button', { name: /Buffet: Regra 3/ })[0]);
    await usuario.click(await screen.findByText('Buffet B'));
    await usuario.click(await screen.findByRole('button', { name: 'Sair mesmo assim' }));

    await screen.findByText('lista do dono B', {}, { timeout: 10_000 });
    expect(estado.trocas).toEqual(['B']);
    expect(screen.getByTestId('onde').textContent).toBe('REPLACE /cardapios');
    expect(estado.chamadas.filter((c) => c.pedido.startsWith('DELETE'))).toEqual([{ dono: null, pedido: 'DELETE /api/cardapios/novo' }]);
  });
});

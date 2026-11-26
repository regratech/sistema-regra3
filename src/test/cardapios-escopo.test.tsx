// Cardápios (parte 1, Task 5): o servidor dos cardápios segue o escopo do usuário (buffet, Regra 3 ou admin vendo como
// buffet). O escopo e o Supabase são falsos; o que se confere é o filtro do dono nos pedidos da api.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { validarCatalogo, PARTES_DO_CATALOGO } from '@/cardapios/nucleo/validar-catalogo';

vi.setConfig({ testTimeout: 20_000 });

// Os hooks de escopo (useProdutosEscopo, useCardapiosEscopo, ComEscopoDoAdmin) são os de verdade. Só as entradas deles são
// falsas: o papel (useIsAdmin), o vínculo (useMembership), o usuário, a empresa do buffet e o contexto do CRM
// (useEscopo e o provider, que abriria a empresa do CRM no banco) — o contexto do CRM é o único trecho trocado por um falso.
const entrada = vi.hoisted(() => ({
  isAdmin: false,
  empresa: 'emp1' as string | null,
  crm: { valor: 'meu', ehMeu: true, verTodos: false, empresaAlvo: 'crm-do-admin' as string | null, escopoPronto: true },
}));
const pedidos = vi.hoisted(() => [] as { tabela: string; filtros: [string, string, unknown][] }[]);

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: entrada.isAdmin, loading: false }) }));
vi.mock('@/hooks/use-membership', () => ({ useMembership: () => ({ isMember: false, canEdit: false, loading: false }) }));
vi.mock('@/lib/produtos-store', () => ({ getMinhaEmpresaProdutos: async () => entrada.empresa }));
vi.mock('@/components/crm/BuffetPicker', () => ({ default: () => null }));
vi.mock('@/contexts/CrmEscopoContext', () => ({
  CrmEscopoProvider: ({ children }: { children: unknown }) => children,
  PonteDoEscopo: ({ children }: { children: unknown }) => children,
  useEscopo: () => entrada.crm,
}));
vi.mock('@/integrations/supabase/client', () => {
  const consulta = (tabela: string) => {
    const pedido = { tabela, filtros: [] as [string, string, unknown][] };
    pedidos.push(pedido);
    const q: Record<string, unknown> = {};
    for (const op of ['select', 'order', 'range', 'not']) q[op] = () => q;
    q.eq = (c: string, v: unknown) => (pedido.filtros.push(['eq', c, v]), q);
    q.is = (c: string, v: unknown) => (pedido.filtros.push(['is', c, v]), q);
    q.then = (ok: (v: unknown) => unknown, erro?: (e: unknown) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(ok, erro);
    return q;
  };
  return { supabase: { from: consulta, storage: { from: () => ({}) } }, cal: () => ({}), db: () => ({ from: consulta }) };
});

const { ServidorDosCardapios, carregarCatalogoDoCodigo } = await import('@/cardapios/dados/servidor-do-escopo');
const { api } = await import('@/cardapios/dados/api');

const ESPERA = { timeout: 15_000 };
const montar = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ServidorDosCardapios><p>dentro</p></ServidorDosCardapios>
    </QueryClientProvider>,
  );
const donoDoUltimoPedido = () => {
  const ultimo = [...pedidos].reverse().find((p) => p.tabela === 'cardapio_documento');
  return ultimo?.filtros.find((f) => f[1] === 'empresa_id');
};

const naTela = (cliente: QueryClient) => (
  <QueryClientProvider client={cliente}>
    <ServidorDosCardapios><p>dentro</p></ServidorDosCardapios>
  </QueryClientProvider>
);
const admin = (crm: Partial<typeof entrada.crm>) => {
  entrada.isAdmin = true;
  entrada.crm = { valor: 'meu', ehMeu: true, verTodos: false, empresaAlvo: 'crm-do-admin', escopoPronto: true, ...crm };
};

describe('ServidorDosCardapios', () => {
  beforeEach(() => {
    pedidos.length = 0;
    entrada.isAdmin = false;
    entrada.empresa = 'emp1';
  });

  it('buffet: a api pede com eq(empresa_id, emp1)', async () => {
    render(naTela(new QueryClient()));
    await screen.findByText('dentro', {}, ESPERA);
    await api.cardapios();
    expect(donoDoUltimoPedido()).toEqual(['eq', 'empresa_id', 'emp1']);
  });

  it('admin sem buffet escolhido (Regra 3): usa is(empresa_id, null) e não fica no spinner', async () => {
    admin({});
    render(naTela(new QueryClient()));
    await screen.findByText('dentro', {}, ESPERA);
    await api.cardapios();
    expect(donoDoUltimoPedido()).toEqual(['is', 'empresa_id', null]);
  });

  it('enquanto o escopo não está pronto mostra o spinner e não os filhos', async () => {
    admin({ escopoPronto: false });
    const { container } = render(naTela(new QueryClient()));
    await act(async () => {});
    expect(screen.queryByText('dentro')).toBeNull();
    expect(container.querySelector('.animate-spin')).not.toBeNull();
  });

  it('admin escolhe emp2: o servidor é trocado e o próximo pedido usa emp2', async () => {
    admin({});
    const cliente = new QueryClient();
    const { rerender } = render(naTela(cliente));
    await screen.findByText('dentro', {}, ESPERA);
    await api.cardapios();
    expect(donoDoUltimoPedido()).toEqual(['is', 'empresa_id', null]);
    admin({ valor: 'emp2', ehMeu: false, empresaAlvo: 'emp2' });
    await act(async () => rerender(naTela(cliente)));
    await waitFor(async () => {
      await api.cardapios();
      expect(donoDoUltimoPedido()).toEqual(['eq', 'empresa_id', 'emp2']);
    });
  });
});

describe('carregarCatalogoDoCodigo', () => {
  it('devolve um catálogo que passa em validarCatalogo', async () => {
    const catalogo = await carregarCatalogoDoCodigo();
    const partes = Object.fromEntries(PARTES_DO_CATALOGO.map((p) => [p, (catalogo as Record<string, unknown>)[p]]));
    expect(() => validarCatalogo(partes)).not.toThrow();
  });
});

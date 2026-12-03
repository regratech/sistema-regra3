// A lista de abas do menu e o padrão de cada uma (ligada/desligada).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createElement, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor, act } from '@testing-library/react';

const chamadas: { tabela: string; passos: [string, unknown[]][] }[] = [];
let resposta: { data: unknown; error: unknown } = { data: [], error: null };
// Respostas na ordem, antes de cair em `resposta` (para falhar e depois dar certo).
let fila: { data: unknown; error: unknown }[] = [];
let segurarLeitura: Promise<void> | null = null;
const toastErro = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast: { error: toastErro, success: vi.fn() } }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {},
  cal: () => ({}),
  db: () => ({
    from: (tabela: string) => {
      const registro = { tabela, passos: [] as [string, unknown[]][] };
      chamadas.push(registro);
      const q: Record<string, unknown> = {};
      for (const m of ['select', 'upsert', 'order']) {
        q[m] = (...a: unknown[]) => { registro.passos.push([m, a]); return q; };
      }
      q.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => {
        const r = fila.length > 0 ? fila.shift()! : resposta;
        const espera = registro.passos.some(([m]) => m === 'select') ? segurarLeitura : null;
        return (espera ? espera.then(() => r) : Promise.resolve(r)).then(ok, ko);
      };
      return q;
    },
  }),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));

import {
  MENU, ITENS_DE_CONFIGURACOES_DO_ADMIN, abaLigada, ehGrupo, type ItemDoMenu, type EstadoDaAba,
} from '@/lib/menu';
import { useAbasDoMenu, useLigarAba, CHAVE_NO_NAVEGADOR } from '@/hooks/use-abas-do-menu';

const icone = (() => null) as unknown as ItemDoMenu['icon'];
const item = (o: Partial<ItemDoMenu> = {}): ItemDoMenu => ({ label: 'X', href: '/x', icon: icone, ...o });
const estado = (href: string, ligada: boolean): EstadoDaAba => ({ href, ligada, atualizado_em: '2026-12-01T00:00:00Z' });
const mapa = (...e: EstadoDaAba[]) => new Map(e.map((x) => [x.href, x]));

describe('abaLigada', () => {
  it('sem linha e sem padrão declarado, a aba está ligada', () => {
    expect(abaLigada(item(), new Map())).toBe(true);
  });
  it('ligadaDePadrao false sem linha: desligada', () => {
    expect(abaLigada(item({ ligadaDePadrao: false }), new Map())).toBe(false);
  });
  it('a linha vence o padrão, nos dois sentidos', () => {
    expect(abaLigada(item({ ligadaDePadrao: false }), mapa(estado('/x', true)))).toBe(true);
    expect(abaLigada(item(), mapa(estado('/x', false)))).toBe(false);
  });
  it('desligavel false ignora a linha', () => {
    expect(abaLigada(item({ desligavel: false }), mapa(estado('/x', false)))).toBe(true);
    expect(abaLigada(item({ desligavel: false, ligadaDePadrao: false }), new Map())).toBe(true);
  });
});

describe('MENU', () => {
  const filhos = (nome: string) => {
    const g = MENU.find((e) => ehGrupo(e) && e.label === nome);
    return g && ehGrupo(g) ? g.filhos : [];
  };

  it('Produtos e preços tem as 4 abas, na ordem (Cardápios depois da Precificação), e nenhuma /itens', () => {
    expect(filhos('Produtos e preços').map((f) => [f.label, f.href])).toEqual([
      ['Produtos', '/produtos/lista'],
      ['Receitas', '/produtos/receitas'],
      ['Precificação', '/produtos/precificacao'],
      ['Cardápios', '/cardapios'],
    ]);
  });

  it('Cardápios nasce desligado (sem linha), liga com a linha ligada e não é exato', () => {
    const cardapios = filhos('Produtos e preços').find((f) => f.href === '/cardapios')!;
    expect(cardapios).toMatchObject({ feature: 'produtos', ligadaDePadrao: false });
    expect(cardapios.exato).toBeUndefined();
    expect(abaLigada(cardapios, new Map())).toBe(false);
    expect(abaLigada(cardapios, mapa(estado('/cardapios', true)))).toBe(true);
  });

  it('Cadastro de itens é uma aba solta logo depois de Produtos e preços, nasce desligada e acende em /itens/...', () => {
    const i = MENU.findIndex((e) => ehGrupo(e) && e.label === 'Produtos e preços');
    const e = MENU[i + 1];
    expect(ehGrupo(e)).toBe(false);
    expect(e).toMatchObject({ label: 'Cadastro de itens', href: '/itens', feature: 'produtos', ligadaDePadrao: false });
    expect((e as { exato?: boolean }).exato).toBeUndefined();
  });

  it('a Biblioteca não é uma aba', () => {
    const todos = MENU.flatMap((e) => (ehGrupo(e) ? e.filhos : [e]));
    expect(todos.some((f) => f.href.startsWith('/itens/biblioteca'))).toBe(false);
  });

  it('o resto do menu continua como era', () => {
    const f = (label: string, href: string, feature?: string, extra: Record<string, unknown> = {}) => ({ label, href, feature, ...extra });
    const resumo = MENU.map((e) => (ehGrupo(e)
      ? {
          label: e.label,
          filhos: e.filhos
            .map((x) => f(x.label, x.href, x.feature, { soAdmin: x.soAdmin, exato: x.exato })),
        }
      : f(e.label, e.href, e.feature, { soAdmin: e.soAdmin, exato: e.exato })));
    const a = (label: string, href: string, feature?: string) => f(label, href, feature, { soAdmin: undefined, exato: undefined });
    const admin = (label: string, href: string) => f(label, href, undefined, { soAdmin: true, exato: undefined });
    expect(resumo).toEqual([
      { label: 'Ações de vendas', filhos: [a('Calendário', '/eventos', 'eventos'), a('Próximas ações', '/proximas-acoes', 'proximas_acoes'), admin('Editar ações de vendas', '/gerenciar-eventos')] },
      { label: 'Gerenciar eventos', filhos: [a('Operações', '/operacoes', 'operacoes'), a('Próximas ações', '/operacoes-acoes', 'operacoes_acoes'), admin('Editar ações de eventos', '/editar-acoes-eventos')] },
      { label: 'Comercial', filhos: [a('Funil', '/comercial/funil', 'crm'), a('Agenda', '/comercial/agenda', 'crm'), a('Conversas', '/comercial/conversas', 'conversas')] },
      { label: 'Cadastros', filhos: [a('Clientes', '/cadastros/clientes', 'crm'), a('Fornecedores', '/cadastros/fornecedores', 'crm'), a('Parceiros', '/cadastros/parceiros', 'crm'), a('Equipe', '/cadastros/equipe', 'crm')] },
      { label: 'Produtos e preços', filhos: [a('Produtos', '/produtos/lista', 'produtos'), a('Receitas', '/produtos/receitas', 'produtos'), a('Precificação', '/produtos/precificacao', 'produtos'), a('Cardápios', '/cardapios', 'produtos')] },
      a('Cadastro de itens', '/itens', 'produtos'),
      {
        label: 'Encomendas',
        filhos: [
          f('Início', '/encomendas', 'encomendas', { soAdmin: undefined, exato: true }),
          a('Pedidos', '/encomendas/pedidos', 'encomendas'), a('Entregas', '/encomendas/entregas', 'encomendas'),
          a('Avaliações', '/encomendas/avaliacoes', 'encomendas'), a('Ordem de produção', '/encomendas/producao', 'encomendas'),
          a('Lista de compras', '/encomendas/compras', 'encomendas'), a('Cozinha', '/encomendas/cozinha', 'encomendas'),
          a('Modelos festa salva', '/encomendas/modelos', 'encomendas'),
          a('Produtos', '/encomendas/produtos', 'encomendas'), a('Embalagens', '/encomendas/embalagens', 'encomendas'),
          a('Receitas', '/encomendas/receitas', 'encomendas'), a('Insumos', '/encomendas/insumos', 'encomendas'),
          a('Preparos prontos', '/encomendas/preparos', 'encomendas'),
          a('Relatório', '/encomendas/relatorio', 'encomendas'),
          a('Configurações da loja', '/encomendas/configuracoes', 'encomendas'),
        ],
      },
      { label: 'Financeiro', filhos: [a('Painel', '/financeiro/painel', 'financeiro'), a('Custos fixos', '/financeiro/custos', 'financeiro'), a('Faturamento', '/financeiro/faturamento', 'financeiro')] },
      a('Soluções Regra 3', '/nossas-solucoes', 'solucoes'),
    ]);
  });

  it('as telas do admin em Configurações, todas só do admin e não desligáveis', () => {
    expect(ITENS_DE_CONFIGURACOES_DO_ADMIN.map((i) => i.href)).toEqual([
      '/admin/usuarios', '/admin/grupos', '/admin/clientes', '/admin/emails', '/admin/encomendas', '/admin/menu',
    ]);
    for (const i of ITENS_DE_CONFIGURACOES_DO_ADMIN) {
      expect(i.soAdmin).toBe(true);
      expect(i.desligavel).toBe(false);
    }
  });
});

const embrulho = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children);
  return { client, wrapper };
};

beforeEach(() => {
  chamadas.length = 0; resposta = { data: [], error: null }; fila = []; segurarLeitura = null; toastErro.mockReset();
  window.localStorage.clear();
});

describe('hrefs do menu', () => {
  it('são únicos em MENU e nas Configurações do admin (a tabela é chaveada por href)', () => {
    const hrefs = [
      ...MENU.flatMap((e) => (ehGrupo(e) ? e.filhos : [e])),
      ...ITENS_DE_CONFIGURACOES_DO_ADMIN,
    ].map((i) => i.href);
    expect(hrefs.filter((h, i) => hrefs.indexOf(h) !== i)).toEqual([]);
  });
});

describe('useAbasDoMenu', () => {
  it('lê menu_aba e entrega um Map por href', async () => {
    resposta = { data: [{ href: '/itens', ligada: true, atualizado_em: 't' }], error: null };
    const { wrapper } = embrulho();
    const { result } = renderHook(() => useAbasDoMenu(), { wrapper });
    await waitFor(() => expect(result.current.estados.size).toBe(1));
    expect(chamadas[0].tabela).toBe('menu_aba');
    expect(result.current.estados.get('/itens')?.ligada).toBe(true);
  });

  it('com erro (depois das novas tentativas) o menu segue os padrões e erro é true', async () => {
    resposta = { data: null, error: new Error('rede') };
    const { wrapper } = embrulho();
    const { result } = renderHook(() => useAbasDoMenu(), { wrapper });
    await waitFor(() => expect(result.current.erro).toBe(true), { timeout: 10_000 });
    expect(chamadas.filter((c) => c.tabela === 'menu_aba').length).toBe(4); // 1 + 3 novas tentativas
    expect(result.current.estados.size).toBe(0);
    expect(result.current.carregando).toBe(false);
  }, 15_000);

  it('com erro e uma cópia guardada, o menu usa a cópia (e erro continua true)', async () => {
    window.localStorage.setItem(CHAVE_NO_NAVEGADOR, JSON.stringify([{ href: '/itens', ligada: true, atualizado_em: 'g' }]));
    resposta = { data: null, error: new Error('rede') };
    const { wrapper } = embrulho();
    const { result } = renderHook(() => useAbasDoMenu(), { wrapper });
    await waitFor(() => expect(result.current.erro).toBe(true), { timeout: 10_000 });
    expect(result.current.carregando).toBe(false);
    expect(result.current.estados.get('/itens')?.ligada).toBe(true);
  }, 15_000);

  it('falha na primeira leitura e dá certo na nova tentativa: sem erro e com as linhas', async () => {
    fila = [{ data: null, error: new Error('sessão ainda não voltou') }];
    resposta = { data: [{ href: '/itens', ligada: true, atualizado_em: 't' }], error: null };
    const { wrapper } = embrulho();
    const { result } = renderHook(() => useAbasDoMenu(), { wrapper });
    await waitFor(() => expect(result.current.estados.size).toBe(1), { timeout: 5_000 });
    expect(result.current.erro).toBe(false);
    expect(chamadas.length).toBe(2);
  });

  it('a leitura boa fica guardada no navegador', async () => {
    resposta = { data: [{ href: '/itens', ligada: true, atualizado_em: 't' }], error: null };
    const { wrapper } = embrulho();
    const { result } = renderHook(() => useAbasDoMenu(), { wrapper });
    await waitFor(() => expect(result.current.carregando).toBe(false));
    expect(JSON.parse(window.localStorage.getItem(CHAVE_NO_NAVEGADOR)!)).toEqual([{ href: '/itens', ligada: true, atualizado_em: 't' }]);
  });

  it('o guardado serve de ponto de partida, mas carregando só cai com a leitura de verdade', async () => {
    const guardado = [{ href: '/produtos/lista', ligada: false, atualizado_em: 'g' }];
    const lido = vi.spyOn(Storage.prototype, 'getItem').mockImplementation((k) => (k === CHAVE_NO_NAVEGADOR ? JSON.stringify(guardado) : null));
    let soltar = () => {};
    segurarLeitura = new Promise<void>((ok) => { soltar = ok; });
    resposta = { data: [{ href: '/produtos/lista', ligada: true, atualizado_em: 'novo' }], error: null };
    const { wrapper } = embrulho();
    const { result } = renderHook(() => useAbasDoMenu(), { wrapper });
    expect(result.current.estados.get('/produtos/lista')?.ligada).toBe(false);
    expect(result.current.carregando).toBe(true);
    soltar();
    await waitFor(() => expect(result.current.carregando).toBe(false));
    expect(result.current.estados.get('/produtos/lista')?.ligada).toBe(true);
    lido.mockRestore();
  });

  it('armazenamento indisponível (lança) não derruba a leitura', async () => {
    const a = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('bloqueado'); });
    const b = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('bloqueado'); });
    resposta = { data: [{ href: '/itens', ligada: true, atualizado_em: 't' }], error: null };
    const { wrapper } = embrulho();
    const { result } = renderHook(() => useAbasDoMenu(), { wrapper });
    await waitFor(() => expect(result.current.estados.size).toBe(1));
    expect(result.current.erro).toBe(false);
    a.mockRestore(); b.mockRestore();
  });
});

describe('useLigarAba', () => {
  it('faz upsert de { href, ligada } com onConflict href e invalida a lista', async () => {
    const { client, wrapper } = embrulho();
    const invalida = vi.spyOn(client, 'invalidateQueries');
    const { result } = renderHook(() => useLigarAba(), { wrapper });
    await act(async () => { await result.current.mutateAsync({ href: '/itens', ligada: true }); });
    expect(chamadas[0].tabela).toBe('menu_aba');
    expect(chamadas[0].passos).toContainEqual(['upsert', [{ href: '/itens', ligada: true }, { onConflict: 'href' }]]);
    expect(invalida).toHaveBeenCalledWith({ queryKey: ['menu', 'abas'] });
  });

  it('propaga o erro do banco', async () => {
    resposta = { data: null, error: new Error('rls') };
    const { wrapper } = embrulho();
    const { result } = renderHook(() => useLigarAba(), { wrapper });
    await expect(result.current.mutateAsync({ href: '/itens', ligada: true })).rejects.toThrow('rls');
    await waitFor(() => expect(toastErro).toHaveBeenCalledWith('rls'));
  });

  it.each([
    ['código PGRST205', { code: 'PGRST205', message: 'x' }],
    ['código 42P01', { code: '42P01', message: 'relation "menu_aba" does not exist' }],
    ['texto do PostgREST', { message: "Could not find the table 'public.menu_aba' in the schema cache" }],
  ])('tabela ainda não criada (%s): avisa que as abas não estão prontas', async (_n, erro) => {
    resposta = { data: null, error: erro };
    const { wrapper } = embrulho();
    const { result } = renderHook(() => useLigarAba(), { wrapper });
    await act(async () => { result.current.mutate({ href: '/itens', ligada: true }); });
    await waitFor(() => expect(toastErro).toHaveBeenCalledWith('As abas do menu ainda não estão prontas no banco.'));
  });
});

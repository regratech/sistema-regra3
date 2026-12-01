// A lista de abas do menu e o padrão de cada uma (ligada/desligada).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createElement, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor, act } from '@testing-library/react';

const chamadas: { tabela: string; passos: [string, unknown[]][] }[] = [];
let resposta: { data: unknown; error: unknown } = { data: [], error: null };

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
      q.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(resposta).then(ok, ko);
      return q;
    },
  }),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));

import {
  MENU, ITENS_DE_CONFIGURACOES_DO_ADMIN, abaLigada, ehGrupo, type ItemDoMenu, type EstadoDaAba,
} from '@/lib/menu';
import { useAbasDoMenu, useLigarAba } from '@/hooks/use-abas-do-menu';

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

  it('Produtos e preços tem as 10 abas, na ordem', () => {
    expect(filhos('Produtos e preços').map((f) => [f.label, f.href])).toEqual([
      ['Produtos', '/produtos/lista'],
      ['Receitas', '/produtos/receitas'],
      ['Precificação', '/produtos/precificacao'],
      ['Início', '/itens'],
      ['Alimentos', '/itens/alimentos'],
      ['Bebidas', '/itens/bebidas'],
      ['Suprimentos', '/itens/suprimentos'],
      ['Acervo de materiais', '/itens/acervo'],
      ['Preparos', '/itens/preparos'],
      ['Fichas técnicas', '/itens/fichas'],
    ]);
  });

  it('o Início de /itens é exato e as 7 novas nascem desligadas, na funcionalidade produtos', () => {
    const fs = filhos('Produtos e preços');
    expect(fs.find((f) => f.href === '/itens')?.exato).toBe(true);
    for (const f of fs.slice(3)) {
      expect(f.ligadaDePadrao).toBe(false);
      expect(f.feature).toBe('produtos');
    }
    for (const f of fs.slice(0, 3)) expect(f.ligadaDePadrao).toBeUndefined();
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
            .filter((x) => !(e.label === 'Produtos e preços' && x.href.startsWith('/itens')))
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
      { label: 'Produtos e preços', filhos: [a('Produtos', '/produtos/lista', 'produtos'), a('Receitas', '/produtos/receitas', 'produtos'), a('Precificação', '/produtos/precificacao', 'produtos')] },
      {
        label: 'Encomendas',
        filhos: [
          f('Início', '/encomendas', 'encomendas', { soAdmin: undefined, exato: true }),
          a('Pedidos', '/encomendas/pedidos', 'encomendas'), a('Entregas', '/encomendas/entregas', 'encomendas'),
          a('Avaliações', '/encomendas/avaliacoes', 'encomendas'), a('Ordem de produção', '/encomendas/producao', 'encomendas'),
          a('Lista de compras', '/encomendas/compras', 'encomendas'), a('Cozinha', '/encomendas/cozinha', 'encomendas'),
          a('Produtos', '/encomendas/produtos', 'encomendas'), a('Embalagens', '/encomendas/embalagens', 'encomendas'),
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

beforeEach(() => { chamadas.length = 0; resposta = { data: [], error: null }; });

describe('useAbasDoMenu', () => {
  it('lê menu_aba e entrega um Map por href', async () => {
    resposta = { data: [{ href: '/itens', ligada: true, atualizado_em: 't' }], error: null };
    const { wrapper } = embrulho();
    const { result } = renderHook(() => useAbasDoMenu(), { wrapper });
    await waitFor(() => expect(result.current.estados.size).toBe(1));
    expect(chamadas[0].tabela).toBe('menu_aba');
    expect(result.current.estados.get('/itens')?.ligada).toBe(true);
  });

  it('com erro entrega um Map vazio (valem os padrões) e não lança', async () => {
    resposta = { data: null, error: new Error('rede') };
    const { wrapper } = embrulho();
    const { result } = renderHook(() => useAbasDoMenu(), { wrapper });
    await waitFor(() => expect(chamadas.length).toBeGreaterThan(0));
    await waitFor(() => expect(result.current.carregando).toBe(false));
    expect(result.current.estados.size).toBe(0);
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
  });
});

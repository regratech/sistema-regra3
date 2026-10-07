// A ordem das demais tabelas: quem manda e o que o clique grava.
//
// Pedido do dono (06/10/2026): "o que o adm faz serve para todos, mas só muda
// se o usuário ainda não mexeu no dele". Vale a ordem do usuário, senão o
// padrão do admin, senão a que a tela já usava; coluna que quem vê não tem na
// tela é pulada. O admin clicando grava o padrão; o usuário, a dele.
import { createElement, type ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const banco = vi.hoisted(() => ({
  linhas: [] as Array<{ user_id: string | null; coluna: string; asc: boolean }>,
  erroLeitura: null as unknown,
  rpc: vi.fn(async (_nome: string, _args: unknown): Promise<{ data: unknown; error: unknown }> => ({ data: null, error: null })),
  leituras: 0,
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {},
  cal: () => ({
    rpc: (nome: string, args: unknown) => banco.rpc(nome, args),
    from: (_tabela: string) => ({
      select: (_colunas: string) => ({
        eq: async (_coluna: string, _valor: string) => {
          banco.leituras += 1;
          return banco.erroLeitura
            ? { data: null, error: banco.erroLeitura }
            : { data: banco.linhas.map((l) => ({ ...l })), error: null };
        },
      }),
    }),
  }),
}));

const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

let admin = false;
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: admin, loading: false }) }));

import { lerOrdensDaTabela, resolverOrdem, type OrdemSalva } from '@/lib/ordem-tabelas';
import { useOrdemTabela } from '@/hooks/use-ordem-tabela';
import type { Ordem } from '@/components/ThOrd';

type Col = 'nome' | 'cidade' | 'buffet';
const SISTEMA: Ordem<Col> = { campo: 'nome', asc: true };
const DO_ADMIN: OrdemSalva = { coluna: 'cidade', asc: false };
const MINHA: OrdemSalva = { coluna: 'nome', asc: false };

beforeEach(() => {
  admin = false;
  banco.linhas = [];
  banco.erroLeitura = null;
  banco.leituras = 0;
  banco.rpc.mockReset();
  banco.rpc.mockResolvedValue({ data: null, error: null });
  toast.error.mockReset();
});

describe('resolverOrdem', () => {
  it('a minha vence o padrão do admin, que vence o do sistema', () => {
    expect(resolverOrdem({ minha: MINHA, padrao: DO_ADMIN, sistema: SISTEMA }))
      .toEqual({ ordem: { campo: 'nome', asc: false }, origem: 'minha' });
    expect(resolverOrdem({ minha: null, padrao: DO_ADMIN, sistema: SISTEMA }))
      .toEqual({ ordem: { campo: 'cidade', asc: false }, origem: 'padrao' });
    expect(resolverOrdem({ minha: null, padrao: null, sistema: SISTEMA }))
      .toEqual({ ordem: SISTEMA, origem: 'sistema' });
    expect(resolverOrdem({ minha: undefined, padrao: undefined, sistema: SISTEMA }).origem).toBe('sistema');
  });

  it('coluna que quem vê não tem na tela cai para o nível seguinte', () => {
    const validas: Col[] = ['nome', 'cidade'];
    // O padrão do admin pela coluna "Buffet" não vale na tela do buffet.
    expect(resolverOrdem({ minha: null, padrao: { coluna: 'buffet', asc: true }, sistema: SISTEMA, validas }))
      .toEqual({ ordem: SISTEMA, origem: 'sistema' });
    // A minha numa coluna que sumiu cai para o padrão.
    expect(resolverOrdem({ minha: { coluna: 'telefone', asc: true }, padrao: DO_ADMIN, sistema: SISTEMA, validas }))
      .toEqual({ ordem: { campo: 'cidade', asc: false }, origem: 'padrao' });
    // Para o admin, que vê a coluna, vale.
    expect(resolverOrdem({ minha: null, padrao: { coluna: 'buffet', asc: true }, sistema: SISTEMA, validas: ['nome', 'cidade', 'buffet'] }))
      .toEqual({ ordem: { campo: 'buffet', asc: true }, origem: 'padrao' });
  });

  it('linha estragada não manda em nada', () => {
    const estragada = { coluna: '', asc: true } as OrdemSalva;
    const semDirecao = { coluna: 'cidade' } as unknown as OrdemSalva;
    expect(resolverOrdem({ minha: estragada, padrao: semDirecao, sistema: SISTEMA }).origem).toBe('sistema');
  });
});

describe('lerOrdensDaTabela', () => {
  it('a linha com dono é a minha (o RLS só devolve a minha e o padrão)', async () => {
    banco.linhas = [
      { user_id: null, coluna: 'cidade', asc: false },
      { user_id: 'eu', coluna: 'nome', asc: false },
    ];
    expect(await lerOrdensDaTabela('crm.clientes')).toEqual({ minha: MINHA, padrao: DO_ADMIN });
  });

  it('banco sem a tabela: nenhuma das duas', async () => {
    for (const code of ['42P01', 'PGRST205']) {
      banco.erroLeitura = { code, message: 'relation does not exist' };
      expect(await lerOrdensDaTabela('crm.clientes')).toEqual({ minha: null, padrao: null });
    }
  });

  it('outro erro sobe', async () => {
    const falha = { code: '57014', message: 'timeout' };
    banco.erroLeitura = falha;
    await expect(lerOrdensDaTabela('crm.clientes')).rejects.toBe(falha);
  });
});

function montar(validas?: readonly Col[]) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children);
  const r = renderHook(() => useOrdemTabela<Col>('crm.clientes', SISTEMA, { validas }), { wrapper });
  /** Espera a leitura do banco chegar ao cache (antes dela tudo é "sistema"). */
  const carregou = () => waitFor(() =>
    expect(qc.getQueryState(['ordem-tabela', 'crm.clientes'])?.status).toBe('success'));
  return { ...r, qc, carregou };
}


/** Uma resposta do banco que só chega quando o teste manda. */
function respostaSegura() {
  let soltar: (r: { data: unknown; error: unknown }) => void = () => {};
  const promessa = new Promise<{ data: unknown; error: unknown }>((r) => { soltar = r; });
  return { promessa, soltar };
}

describe('useOrdemTabela', () => {
  it('sem nada guardado: a ordem do sistema, sem botão de voltar', async () => {
    const { result, carregou } = montar();
    await carregou();
    expect(result.current.ordem).toEqual(SISTEMA);
    expect(result.current.origem).toBe('sistema');
    expect(result.current.personalizada).toBe(false);
  });

  it('o padrão do admin vale para quem não mexeu', async () => {
    banco.linhas = [{ user_id: null, coluna: 'cidade', asc: false }];
    const { result } = montar();
    await waitFor(() => expect(result.current.origem).toBe('padrao'));
    expect(result.current.ordem).toEqual({ campo: 'cidade', asc: false });
    expect(result.current.personalizada).toBe(false);
  });

  it('o usuário clica: grava a dele, a tela muda antes da resposta e aparece o voltar', async () => {
    banco.linhas = [{ user_id: null, coluna: 'cidade', asc: false }];
    const { result } = montar();
    await waitFor(() => expect(result.current.origem).toBe('padrao'));

    const resposta = respostaSegura();
    banco.rpc.mockReturnValueOnce(resposta.promessa);
    act(() => result.current.ordenar('nome'));
    expect(banco.rpc).toHaveBeenCalledWith('salvar_ordem_tabela', {
      _tabela: 'crm.clientes', _coluna: 'nome', _asc: true, _padrao: false,
    });
    // O banco ainda não respondeu e a tela já mudou.
    await waitFor(() => expect(result.current.ordem).toEqual({ campo: 'nome', asc: true }));
    expect(result.current.origem).toBe('minha');
    expect(result.current.personalizada).toBe(true);
    await act(async () => resposta.soltar({ data: null, error: null }));

    // Mesma coluna de novo: inverte.
    act(() => result.current.ordenar('nome'));
    await waitFor(() => expect(result.current.ordem).toEqual({ campo: 'nome', asc: false }));
    expect(banco.rpc).toHaveBeenLastCalledWith('salvar_ordem_tabela', {
      _tabela: 'crm.clientes', _coluna: 'nome', _asc: false, _padrao: false,
    });
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('o admin clica: grava o padrão, vê o padrão e não tem botão de voltar', async () => {
    admin = true;
    // Uma linha "minha" de antes de virar admin não esconde o padrão dele.
    banco.linhas = [{ user_id: 'eu', coluna: 'nome', asc: false }];
    const { result, carregou } = montar();
    await carregou();
    expect(result.current.origem).toBe('sistema');
    expect(result.current.personalizada).toBe(false);

    act(() => result.current.ordenar('cidade'));
    await waitFor(() => expect(result.current.ordem).toEqual({ campo: 'cidade', asc: true }));
    expect(result.current.origem).toBe('padrao');
    expect(result.current.personalizada).toBe(false);
    expect(banco.rpc).toHaveBeenCalledWith('salvar_ordem_tabela', {
      _tabela: 'crm.clientes', _coluna: 'cidade', _asc: true, _padrao: true,
    });
  });

  it('o banco recusa: a ordem anterior volta e um toast avisa', async () => {
    banco.linhas = [{ user_id: null, coluna: 'cidade', asc: false }];
    const { result } = montar();
    await waitFor(() => expect(result.current.origem).toBe('padrao'));

    const resposta = respostaSegura();
    banco.rpc.mockReturnValueOnce(resposta.promessa);
    act(() => result.current.ordenar('nome'));
    await waitFor(() => expect(result.current.origem).toBe('minha'));

    await act(async () => resposta.soltar({ data: null, error: { code: '42501', message: 'Sem permissão' } }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Não foi possível salvar a ordem da tabela.'));
    await waitFor(() => expect(result.current.origem).toBe('padrao'));
    expect(result.current.ordem).toEqual({ campo: 'cidade', asc: false });
  });

  it('banco sem a migração: a ordem fica nesta tela, sem toast', async () => {
    banco.erroLeitura = { code: '42P01', message: 'relation does not exist' };
    banco.rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } });
    const { result, carregou } = montar();
    await carregou();

    act(() => result.current.ordenar('cidade'));
    await waitFor(() => expect(result.current.ordem).toEqual({ campo: 'cidade', asc: true }));
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(toast.error).not.toHaveBeenCalled();
    expect(result.current.ordem).toEqual({ campo: 'cidade', asc: true });
  });

  it('voltar à ordem padrão apaga a minha e a tela volta ao padrão do admin', async () => {
    banco.linhas = [
      { user_id: null, coluna: 'cidade', asc: false },
      { user_id: 'eu', coluna: 'nome', asc: false },
    ];
    const { result } = montar();
    await waitFor(() => expect(result.current.origem).toBe('minha'));
    expect(result.current.personalizada).toBe(true);

    act(() => result.current.voltarAoPadrao());
    expect(banco.rpc).toHaveBeenCalledWith('limpar_ordem_tabela', { _tabela: 'crm.clientes' });
    await waitFor(() => expect(result.current.origem).toBe('padrao'));
    expect(result.current.ordem).toEqual({ campo: 'cidade', asc: false });
    expect(result.current.personalizada).toBe(false);
  });

  it('voltar falhou: a minha volta e um toast avisa', async () => {
    banco.linhas = [{ user_id: 'eu', coluna: 'nome', asc: false }];
    const { result } = montar();
    await waitFor(() => expect(result.current.origem).toBe('minha'));

    const resposta = respostaSegura();
    banco.rpc.mockReturnValueOnce(resposta.promessa);
    act(() => result.current.voltarAoPadrao());
    await waitFor(() => expect(result.current.origem).toBe('sistema'));

    await act(async () => resposta.soltar({ data: null, error: { code: '57014', message: 'timeout' } }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Não foi possível voltar à ordem padrão.'));
    await waitFor(() => expect(result.current.origem).toBe('minha'));
  });

  it('o admin não tem o que apagar: voltar não chama o banco', async () => {
    admin = true;
    banco.linhas = [{ user_id: null, coluna: 'cidade', asc: false }];
    const { result } = montar();
    await waitFor(() => expect(result.current.origem).toBe('padrao'));
    act(() => result.current.voltarAoPadrao());
    expect(banco.rpc).not.toHaveBeenCalled();
  });

  it('a ordem guardada numa coluna fora de validas não vale', async () => {
    banco.linhas = [{ user_id: null, coluna: 'buffet', asc: true }];
    const { result, carregou } = montar(['nome', 'cidade']);
    await carregou();
    expect(result.current.origem).toBe('sistema');
    expect(result.current.ordem).toEqual(SISTEMA);
  });
});

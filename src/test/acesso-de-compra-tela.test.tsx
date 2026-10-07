// Acesso de compra só de leitura na tela.
//
// Pedido do dono (07/10/2026): "tira essa regra de retirado à mão e
// impossibilita isso, tem que ser pelo grupo de acesso". O vínculo que veio de
// compra (origem 'guru', do Guru ou da Kirvano) não se mexe à mão: nem apagar,
// nem mudar o prazo, nem virar manual. Ele só muda pelo grupo e pela validade
// da oferta (Configurações, Grupos de acesso, Ofertas), por reembolso ou pela
// sincronização. O vínculo manual continua livre.
//
// O que se confere aqui:
//   1. permissoes.ts: removerGrupo, definirDataFim e removerTodosOsGrupos só
//      alcançam a linha manual (o filtro vai no próprio pedido), o prazo não
//      converte mais a linha em manual e "não achou linha" vira erro.
//   2. Acessos de uma pessoa: a linha de compra sem lixeira e sem campo de data,
//      com o prazo em texto e o "i"; a manual com os dois, como antes.
//   3. Usuários, "tirar todo o acesso": tira só o manual; com acesso de compra
//      a confirmação diz que ele continua; só com acesso de compra o botão fica
//      desligado, com o porquê no title.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { GrupoAcesso, Vinculo } from '@/lib/permissoes';

// ── O banco de mentira ──────────────────────────────────────────────────────
//
// Cada pedido a cal().from(tabela) vira um registro com a operação, o que foi
// gravado, os filtros e as colunas pedidas de volta. Delete e update devolvem
// `banco.mudadas` (as linhas que o banco diz ter mudado); leitura devolve
// lista vazia.
const banco = vi.hoisted(() => ({
  pedidos: [] as Array<{
    tabela: string; op: string; payload?: unknown; filtros: Array<[string, unknown]>; colunas?: string;
  }>,
  mudadas: [{ group_id: 'g1' }] as unknown[],
  rpc: vi.fn(async (_nome: string, _args: unknown) => ({ data: null, error: null as unknown })),
}));
vi.mock('@/integrations/supabase/client', () => {
  const pedidoPara = (tabela: string) => {
    const pedido = {
      tabela, op: 'select', payload: undefined as unknown,
      filtros: [] as Array<[string, unknown]>, colunas: undefined as string | undefined,
    };
    const b: Record<string, unknown> = {};
    Object.assign(b, {
      delete: () => { pedido.op = 'delete'; return b; },
      update: (p: unknown) => { pedido.op = 'update'; pedido.payload = p; return b; },
      insert: (p: unknown) => { pedido.op = 'insert'; pedido.payload = p; return b; },
      select: (c?: string) => { pedido.colunas = c; return b; },
      eq: (c: string, v: unknown) => { pedido.filtros.push([c, v]); return b; },
      order: () => b,
      limit: () => b,
      then: (ok: (r: unknown) => unknown, falha?: (e: unknown) => unknown) => {
        banco.pedidos.push(pedido);
        const data = pedido.op === 'delete' || pedido.op === 'update'
          ? banco.mudadas
          : pedido.op === 'insert' ? null : [];
        return Promise.resolve({ data, error: null }).then(ok, falha);
      },
    });
    return b;
  };
  return {
    supabase: {},
    cal: () => ({
      rpc: (nome: string, args: unknown) => banco.rpc(nome, args),
      from: (tabela: string) => pedidoPara(tabela),
    }),
  };
});

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }));
vi.mock('sonner', () => ({ toast }));
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: true, loading: false }) }));
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }));

// O que não é assunto daqui vira nada.
vi.mock('@/components/TeamManager', () => ({ default: () => null }));
vi.mock('@/components/admin/GruposAba', () => ({ default: () => null }));
vi.mock('@/components/admin/EmailsAba', () => ({ default: () => null }));
vi.mock('@/components/admin/ClientesOfertas', () => ({ default: () => null }));
vi.mock('@/components/admin/GrupoAcessoDialog', () => ({ default: () => null }));
// A situação dos buffets (bloquear, ativar, excluir) não é assunto daqui.
vi.mock('@/lib/buffet-situacao', async (o) => ({ ...(await o<typeof import('@/lib/buffet-situacao')>()), listarSituacaoDosBuffets: vi.fn(async () => []), previaDaExclusao: vi.fn() }));

const grupo = (id: string, name: string, features: string[]): GrupoAcesso => ({
  id, slug: id, name, description: '', features: features as GrupoAcesso['features'],
  is_system: false, is_default: false, sort_order: 10,
});
const GRUPOS = [
  grupo('g1', 'Encomendas FDA', ['eventos']),
  grupo('g2', 'Organização 2026', ['eventos', 'crm']),
  grupo('g3', 'Escola PRO', ['financeiro']),
  grupo('g4', 'Mesas e Receitas', ['solucoes']),
];
const vinculo = (
  user_id: string, group_id: string, origem: Vinculo['origem'], data_fim: string | null = null,
): Vinculo => ({
  user_id, group_id, data_fim, data_inicio: '2026-01-01T12:00:00Z', origem,
  origem_id: origem === 'guru' ? `t-${user_id}-${group_id}` : null,
});
// Os prazos vigentes ficam longe de propósito: vinculoVigente olha o relógio
// de verdade (Date.now) e um prazo perto faria os testes vencerem sozinhos.
const PRAZO_LONGE = '2099-12-31T23:59:59.999-03:00';
const VENCIDO = '2026-08-31T23:59:59.999-03:00';

const VINCULOS: Record<string, Vinculo[]> = {
  o1: [vinculo('o1', 'g1', 'manual')],
  o2: [vinculo('o2', 'g1', 'manual'), vinculo('o2', 'g2', 'guru', PRAZO_LONGE)],
  o3: [vinculo('o3', 'g2', 'guru', PRAZO_LONGE)],
  // A compra venceu: não dá acesso, então tirar o manual tira tudo.
  o4: [vinculo('o4', 'g1', 'manual'), vinculo('o4', 'g2', 'guru', VENCIDO)],
};
vi.mock('@/lib/permissoes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/permissoes')>()),
  listarGrupos: vi.fn(async () => GRUPOS),
  getVinculosDosUsuarios: vi.fn(async () => VINCULOS),
}));

const DONOS = [
  { user_id: 'o1', name: 'Só Manual', email: 'manual@exemplo.com.br', created_at: '2026-01-04T12:00:00Z', avatar_url: null },
  { user_id: 'o2', name: 'Manual e Compra', email: 'ambos@exemplo.com.br', created_at: '2026-01-03T12:00:00Z', avatar_url: null },
  { user_id: 'o3', name: 'Só Compra', email: 'compra@exemplo.com.br', created_at: '2026-01-02T12:00:00Z', avatar_url: null },
  { user_id: 'o4', name: 'Compra Vencida', email: 'vencida@exemplo.com.br', created_at: '2026-01-01T12:00:00Z', avatar_url: null },
];
vi.mock('@/lib/supabase-store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase-store')>()),
  getAllOwners: vi.fn(async () => DONOS),
  getAllMembers: vi.fn(async () => []),
}));

const {
  definirDataFim, removerGrupo, removerTodosOsGrupos, vinculoDeCompra,
  ERRO_ACESSO_DE_COMPRA, ERRO_SEM_ACESSO_MANUAL, ONDE_MUDA_O_ACESSO_DE_COMPRA,
} = await import('@/lib/permissoes');
const { default: GruposDoUsuarioDialog } = await import('@/components/admin/GruposDoUsuarioDialog');
const { default: AdminPage } = await import('@/pages/AdminPage');

const ESPERA = { timeout: 8000 };
const novoCliente = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
/** Só as gravações em user_access_groups (as leituras da ordem ficam de fora). */
const gravacoes = () => banco.pedidos.filter((p) => p.tabela === 'user_access_groups' && p.op !== 'select');

beforeEach(() => {
  banco.pedidos = [];
  banco.mudadas = [{ group_id: 'g1' }];
  banco.rpc.mockReset();
  banco.rpc.mockResolvedValue({ data: null, error: null });
  Object.values(toast).forEach((f) => f.mockClear());
});

// ── 1. permissoes.ts ────────────────────────────────────────────────────────

describe('permissoes.ts: à mão, só o vínculo manual', () => {
  it('vinculoDeCompra: origem guru é compra, manual não', () => {
    expect(vinculoDeCompra({ origem: 'guru' })).toBe(true);
    expect(vinculoDeCompra({ origem: 'manual' })).toBe(false);
  });

  it('removerGrupo apaga só a linha manual daquele grupo', async () => {
    await removerGrupo('u1', 'g1');
    expect(gravacoes()).toEqual([{
      tabela: 'user_access_groups', op: 'delete', payload: undefined, colunas: 'group_id',
      filtros: [['user_id', 'u1'], ['group_id', 'g1'], ['origem', 'manual']],
    }]);
  });

  it('removerGrupo sem linha manual (era de compra) dá erro em vez de dizer que deu certo', async () => {
    banco.mudadas = [];
    await expect(removerGrupo('u1', 'g2')).rejects.toThrow(ERRO_ACESSO_DE_COMPRA);
    expect(ERRO_ACESSO_DE_COMPRA).toContain(ONDE_MUDA_O_ACESSO_DE_COMPRA);
  });

  it('definirDataFim muda só o prazo da linha manual e não converte mais a linha em manual', async () => {
    await definirDataFim('u1', 'g1', '2027-03-31');
    const [pedido] = gravacoes();
    expect(pedido.op).toBe('update');
    // Só o prazo: nada de origem 'manual' nem de origem_id nulo.
    expect(pedido.payload).toEqual({ data_fim: '2027-03-31T23:59:59.999-03:00' });
    expect(pedido.filtros).toEqual([['user_id', 'u1'], ['group_id', 'g1'], ['origem', 'manual']]);
    expect(pedido.colunas).toBe('group_id');

    await definirDataFim('u1', 'g1', '');
    expect(gravacoes()[1].payload).toEqual({ data_fim: null });
  });

  it('definirDataFim sem linha manual (era de compra) dá erro', async () => {
    banco.mudadas = [];
    await expect(definirDataFim('u1', 'g2', '2027-03-31')).rejects.toThrow(ERRO_ACESSO_DE_COMPRA);
  });

  it('removerTodosOsGrupos apaga só as linhas manuais e diz quantas saíram', async () => {
    banco.mudadas = [{ group_id: 'g1' }, { group_id: 'g3' }];
    expect(await removerTodosOsGrupos('u1')).toBe(2);
    const [pedido] = gravacoes();
    expect(pedido.op).toBe('delete');
    expect(pedido.filtros).toEqual([['user_id', 'u1'], ['origem', 'manual']]);
  });

  it('removerTodosOsGrupos sem nenhuma linha manual dá erro', async () => {
    banco.mudadas = [];
    await expect(removerTodosOsGrupos('u1')).rejects.toThrow(ERRO_SEM_ACESSO_MANUAL);
  });
});

// ── 2. Acessos de uma pessoa ───────────────────────────────────────────────

function abrirAcessos(vinculos: Vinculo[]) {
  const cliente = novoCliente();
  const invalidar = vi.spyOn(cliente, 'invalidateQueries');
  render(
    <QueryClientProvider client={cliente}>
      <GruposDoUsuarioDialog
        open onOpenChange={() => {}} userId="u1" nome="Buffet Teste"
        grupos={GRUPOS} vinculos={vinculos} onCriarNovoGrupo={() => {}}
      />
    </QueryClientProvider>,
  );
  /** Quantas vezes a lista de vínculos foi mandada recarregar. */
  return () => invalidar.mock.calls.filter(([f]) => {
    const chave = (f as { queryKey?: unknown[] } | undefined)?.queryKey;
    return chave?.[0] === 'user-access-groups';
  }).length;
}
/** A linha de um grupo no diálogo. */
const linha = (nomeDoGrupo: string) => screen.getByText(nomeDoGrupo).closest('.rounded-lg') as HTMLElement;
const campoDePrazo = (l: HTMLElement) => l.querySelector('button[title^="Vale até"]');
const lixeira = (l: HTMLElement) => l.querySelector('button[title^="Remover o acesso"]');

describe('Acessos de uma pessoa: compra só de leitura, manual livre', { timeout: 20_000 }, () => {
  const VINCULOS_DA_PESSOA = [
    vinculo('u1', 'g1', 'manual', '2099-03-31T23:59:59.999-03:00'),
    vinculo('u1', 'g2', 'guru', PRAZO_LONGE),
    vinculo('u1', 'g3', 'guru', null),
    vinculo('u1', 'g4', 'guru', VENCIDO),
  ];

  it('a linha de compra não tem lixeira nem campo de data: o prazo vem em texto, com o "i"', async () => {
    abrirAcessos(VINCULOS_DA_PESSOA);
    await screen.findByText('Acessos de Buffet Teste', {}, ESPERA);

    const compra = linha('Organização 2026');
    expect(within(compra).getByText('Compra')).toBeInTheDocument();
    expect(lixeira(compra)).toBeNull();
    expect(campoDePrazo(compra)).toBeNull();
    expect(compra.querySelector('[data-prazo-de-compra]')).toHaveTextContent('31/12/2099');
    expect(within(compra).getByRole('button', { name: 'Sobre: acesso de compra' })).toBeInTheDocument();

    // Sem prazo: o texto diz isso, no mesmo lugar.
    const semPrazo = linha('Escola PRO');
    expect(semPrazo.querySelector('[data-prazo-de-compra]')).toHaveTextContent('Sem prazo');
    expect(lixeira(semPrazo)).toBeNull();
    expect(campoDePrazo(semPrazo)).toBeNull();

    // Vencida também: é a oferta que renova.
    const vencida = linha('Mesas e Receitas');
    expect(vencida.querySelector('[data-prazo-de-compra]')).toHaveTextContent('31/08/2026');
    expect(lixeira(vencida)).toBeNull();
    expect(campoDePrazo(vencida)).toBeNull();
  });

  it('o "i" da linha de compra diz por onde ela muda', async () => {
    abrirAcessos(VINCULOS_DA_PESSOA);
    await screen.findByText('Acessos de Buffet Teste', {}, ESPERA);
    fireEvent.click(within(linha('Organização 2026')).getByRole('button', { name: 'Sobre: acesso de compra' }));
    expect(await screen.findByText(/pela validade da oferta, em Configurações, Grupos de acesso, Ofertas/, {}, ESPERA))
      .toBeInTheDocument();
  });

  it('a linha manual continua com o campo de data e a lixeira, sem o "i" de compra', async () => {
    abrirAcessos(VINCULOS_DA_PESSOA);
    await screen.findByText('Acessos de Buffet Teste', {}, ESPERA);
    const manual = linha('Encomendas FDA');
    expect(within(manual).getByText('Manual')).toBeInTheDocument();
    expect(campoDePrazo(manual)).not.toBeNull();
    expect(lixeira(manual)).not.toBeNull();
    expect(within(manual).queryByRole('button', { name: 'Sobre: acesso de compra' })).toBeNull();
    expect(manual.querySelector('[data-prazo-de-compra]')).toBeNull();
  });

  it('tirar a linha manual apaga só ela, pelo filtro de manual', async () => {
    abrirAcessos(VINCULOS_DA_PESSOA);
    await screen.findByText('Acessos de Buffet Teste', {}, ESPERA);
    fireEvent.click(lixeira(linha('Encomendas FDA'))!);
    fireEvent.click(await screen.findByRole('button', { name: 'Remover' }, ESPERA));
    await waitFor(() => expect(gravacoes()).toHaveLength(1), ESPERA);
    expect(gravacoes()[0].filtros).toEqual([['user_id', 'u1'], ['group_id', 'g1'], ['origem', 'manual']]);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Acesso removido'), ESPERA);
  });

  it('limpar o prazo da linha manual grava só o prazo, sem o aviso antigo de "virou manual"', async () => {
    abrirAcessos(VINCULOS_DA_PESSOA);
    await screen.findByText('Acessos de Buffet Teste', {}, ESPERA);
    fireEvent.click(campoDePrazo(linha('Encomendas FDA')) as HTMLElement);
    fireEvent.click(await screen.findByRole('button', { name: 'Limpar' }, ESPERA));
    await waitFor(() => expect(gravacoes()).toHaveLength(1), ESPERA);
    expect(gravacoes()[0].payload).toEqual({ data_fim: null });
    expect(gravacoes()[0].filtros).toContainEqual(['origem', 'manual']);
    await waitFor(() => expect(toast.success).toHaveBeenCalled(), ESPERA);
    // Só o texto, sem a descrição que falava em prazo virando manual.
    expect(toast.success.mock.calls[0]).toEqual(['Passou a não expirar']);
  });

  // Lista velha: outro admin já tirou a linha manual. O pedido não acha nada,
  // o recado é de erro e a lista recarrega, para a linha velha sair da tela.
  it('tirar uma linha que já não existe dá erro e recarrega a lista', async () => {
    banco.mudadas = [];
    const recarregou = abrirAcessos(VINCULOS_DA_PESSOA);
    await screen.findByText('Acessos de Buffet Teste', {}, ESPERA);
    fireEvent.click(lixeira(linha('Encomendas FDA'))!);
    fireEvent.click(await screen.findByRole('button', { name: 'Remover' }, ESPERA));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(ERRO_ACESSO_DE_COMPRA), ESPERA);
    expect(toast.success).not.toHaveBeenCalled();
    expect(recarregou()).toBeGreaterThan(0);
  });

  it('mudar o prazo de uma linha que já não existe dá erro e recarrega a lista', async () => {
    banco.mudadas = [];
    const recarregou = abrirAcessos(VINCULOS_DA_PESSOA);
    await screen.findByText('Acessos de Buffet Teste', {}, ESPERA);
    fireEvent.click(campoDePrazo(linha('Encomendas FDA')) as HTMLElement);
    fireEvent.click(await screen.findByRole('button', { name: 'Limpar' }, ESPERA));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(ERRO_ACESSO_DE_COMPRA), ESPERA);
    expect(toast.success).not.toHaveBeenCalled();
    expect(recarregou()).toBeGreaterThan(0);
  });

  it('a dica do título fala do acesso de compra', async () => {
    abrirAcessos(VINCULOS_DA_PESSOA);
    await screen.findByText('Acessos de Buffet Teste', {}, ESPERA);
    expect(screen.getByText(/O acesso de compra só muda pela oferta/)).toBeInTheDocument();
  });
});

// ── 3. Usuários: o "tirar todo o acesso" ───────────────────────────────────

function abrirUsuarios() {
  render(
    <QueryClientProvider client={novoCliente()}>
      <MemoryRouter initialEntries={['/admin/usuarios']}>
        <Routes><Route path="/admin/:aba" element={<AdminPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
/** O bloco de acesso aparece duas vezes (celular e `sm`): o primeiro basta. */
const botaoTirar = (titulo: string | RegExp) => screen.getAllByTitle(titulo)[0] as HTMLButtonElement;

describe('Usuários: tirar todo o acesso tira só o manual', { timeout: 20_000 }, () => {
  it('só com acesso de compra: o botão fica desligado, com o porquê no title', async () => {
    abrirUsuarios();
    await screen.findByText('Só Compra', {}, ESPERA);
    const titulo = `Só Compra só tem acesso de compra. ${ONDE_MUDA_O_ACESSO_DE_COMPRA}`;
    await waitFor(() => expect(screen.getAllByTitle(titulo)).toHaveLength(2), ESPERA);
    screen.getAllByTitle(titulo).forEach((b) => expect(b).toBeDisabled());
    fireEvent.click(botaoTirar(titulo));
    expect(screen.queryByText('Tirar todo o acesso?')).toBeNull();
    expect(screen.queryByText('Tirar os acessos manuais?')).toBeNull();
    expect(gravacoes()).toHaveLength(0);
  });

  it('só com acesso manual: a confirmação de sempre e o pedido só das linhas manuais', async () => {
    abrirUsuarios();
    await screen.findByText('Só Manual', {}, ESPERA);
    const botao = await waitFor(() => botaoTirar('Tirar todo o acesso de Só Manual'), ESPERA);
    expect(botao).toBeEnabled();
    fireEvent.click(botao);
    expect(await screen.findByText('Tirar todo o acesso?', {}, ESPERA)).toBeInTheDocument();
    expect(screen.getByText(/Só Manual deixa de ter acesso a qualquer tela/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tirar o acesso' }));
    await waitFor(() => expect(gravacoes()).toHaveLength(1), ESPERA);
    expect(gravacoes()[0]).toMatchObject({ op: 'delete', filtros: [['user_id', 'o1'], ['origem', 'manual']] });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Acesso removido', { description: undefined }), ESPERA);
  });

  it('com acesso manual e de compra: a confirmação diz que a compra continua e só o manual sai', async () => {
    abrirUsuarios();
    await screen.findByText('Manual e Compra', {}, ESPERA);
    const botao = await waitFor(() => botaoTirar('Tirar os acessos manuais de Manual e Compra'), ESPERA);
    expect(botao).toBeEnabled();
    fireEvent.click(botao);
    expect(await screen.findByText('Tirar os acessos manuais?', {}, ESPERA)).toBeInTheDocument();
    expect(screen.getByText(
      'Manual e Compra perde os acessos dados à mão. O acesso de compra continua, pelo grupo da oferta.',
    )).toBeInTheDocument();
    expect(screen.queryByText(/deixa de ter acesso a qualquer tela/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Tirar os manuais' }));
    await waitFor(() => expect(gravacoes()).toHaveLength(1), ESPERA);
    expect(gravacoes()[0]).toMatchObject({ op: 'delete', filtros: [['user_id', 'o2'], ['origem', 'manual']] });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Acesso manual removido', {
      description: 'O acesso de compra continua, pelo grupo da oferta.',
    }), ESPERA);
  });

  it('compra vencida não conta: tirar o manual é tirar todo o acesso', async () => {
    abrirUsuarios();
    await screen.findByText('Compra Vencida', {}, ESPERA);
    const botao = await waitFor(() => botaoTirar('Tirar todo o acesso de Compra Vencida'), ESPERA);
    fireEvent.click(botao);
    expect(await screen.findByText('Tirar todo o acesso?', {}, ESPERA)).toBeInTheDocument();
  });

  it('se o banco não acha linha manual (lista velha), o recado é de erro, não de sucesso', async () => {
    banco.mudadas = [];
    abrirUsuarios();
    await screen.findByText('Só Manual', {}, ESPERA);
    fireEvent.click(await waitFor(() => botaoTirar('Tirar todo o acesso de Só Manual'), ESPERA));
    fireEvent.click(await screen.findByRole('button', { name: 'Tirar o acesso' }, ESPERA));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(ERRO_SEM_ACESSO_MANUAL), ESPERA);
    expect(toast.success).not.toHaveBeenCalled();
  });
});

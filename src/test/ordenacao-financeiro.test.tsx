// A ordem das tabelas do financeiro: folha do mês, custos mês a mês,
// faturamentos e faturamento mês a mês.
//
// Pedido do dono (06/10/2026): "o que o adm faz serve para todos, mas só muda
// se o usuário ainda não mexeu no dele". O buffet que clica num cabeçalho grava
// a ordem DELE e ganha o "Voltar à ordem padrão"; o admin que clica grava o
// PADRÃO de todos e não ganha botão de voltar. Sem nada guardado, cada tabela
// continua na ordem que sempre teve. A ordem é viva (refaz quando os dados
// mudam), menos na folha enquanto alguém digita nela.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import {
  montarLancamentos, rotuloMes,
  type CategoriaCusto, type CustoFixo, type CustoMes, type Parcela, type Receita,
} from '@/lib/financeiro';

// A tabela de ordens e as duas RPCs de gravação. O RLS devolveria só a linha
// de quem está logado e o padrão: aqui são as linhas da tabela pedida.
const banco = vi.hoisted(() => ({
  linhas: [] as Array<{ tabela: string; user_id: string | null; coluna: string; asc: boolean }>,
  rpc: vi.fn(async (_nome: string, _args: unknown) => ({ data: null, error: null as unknown })),
  admin: false,
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {},
  cal: () => ({
    rpc: (nome: string, args: unknown) => banco.rpc(nome, args),
    from: () => ({
      select: () => ({
        eq: async (_coluna: string, tabela: string) => ({
          data: banco.linhas.filter((l) => l.tabela === tabela), error: null,
        }),
      }),
    }),
  }),
}));
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: banco.admin, loading: false }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/financeiro-store', () => ({
  acrescentarNoMes: vi.fn(), limparMes: vi.fn(), removerDoMes: vi.fn(), salvarCusto: vi.fn(),
  salvarNotaDoMes: vi.fn(), salvarValorDoMes: vi.fn(async () => undefined),
  excluirReceita: vi.fn(), excluirRecebimento: vi.fn(), limparRecebimentos: vi.fn(), registrarRecebimento: vi.fn(),
}));

// O Faturamento é uma página: o escopo do buffet, as listas e o cabeçalho
// vêm de fora.
const escopo = vi.hoisted(() => ({ receitas: [] as unknown[] }));
vi.mock('@/hooks/use-financeiro', () => ({
  useFinanceiroEscopo: () => ({
    isAdmin: false, empresaId: 'e1', donoUserId: 'u1', owners: [], adminUserId: null,
    setAdminUserId: vi.fn(), podeEditar: true, esperando: false,
  }),
  useReceitas: () => ({ data: escopo.receitas, isLoading: false }),
  useOperacoesDoBuffet: () => ({ data: [] }),
  useAcoesDoBuffet: () => ({ data: [] }),
}));
vi.mock('@/contexts/HeaderActionsContext', () => ({ useSetHeaderActions: () => undefined }));
vi.mock('@/components/financeiro/EstadoDoBuffet', () => ({ estadoDoBuffet: () => null }));
vi.mock('@/components/financeiro/ReceitaFormDialog', () => ({ default: () => null }));
vi.mock('@/components/financeiro/AFaturarDialog', () => ({ default: () => null }));
vi.mock('@/components/AdminUserPicker', () => ({ default: () => null }));

const { default: LancamentoDoMes } = await import('@/components/financeiro/LancamentoDoMes');
const { default: VisaoMensalCustos } = await import('@/components/financeiro/VisaoMensalCustos');
const { default: VisaoMensalFaturamento } = await import('@/components/financeiro/VisaoMensalFaturamento');
const { default: FaturamentoPage } = await import('@/pages/financeiro/FaturamentoPage');

const comCache = (qc: QueryClient) => ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={qc}><MemoryRouter>{children}</MemoryRouter></QueryClientProvider>
);
const novoCache = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

const VOLTAR = { name: 'Voltar à ordem padrão' };

beforeEach(() => {
  banco.linhas = [];
  banco.admin = false;
  banco.rpc.mockReset();
  banco.rpc.mockResolvedValue({ data: null, error: null });
  sessionStorage.clear();
});

// ── Os dados de custo ───────────────────────────────────────────────────────

const custo = (id: string, nome: string, valor: number): CustoFixo => ({
  id, empresa_id: 'e1', categoria_id: 'cat1', item_id: null, nome, valor, periodicidade: 'mensal',
  parcelas: null, primeira_parcela: null, inicio: null, fim: null, observacoes: null, ativo: true,
  varia: false, valor_mensal: valor, valor_anual: valor * 12,
  criado_em: '2026-01-01T00:00:00Z', atualizado_em: '2026-01-01T00:00:00Z',
} as CustoFixo);
// Chegam ordenados pelo nome, como o listarCustos devolve.
const CUSTOS = [custo('c1', 'Aluguel', 4500), custo('c2', 'Contador', 800), custo('c3', 'Energia', 1200)];
const CATEGORIAS = [{
  id: 'cat1', empresa_id: 'e1', nome: 'Administrativos', descricao: null, ordem: 1, sistema: true, ativo: true,
} as CategoriaCusto];
const linhaMes = (custo_id: string, mes: string, valor: number): CustoMes => ({
  id: `${custo_id}-${mes}`, empresa_id: 'e1', custo_id, mes: `${mes}-01`, valor, incluido: true, observacoes: null,
});
/** Valores por mês: [Aluguel, Contador, Energia]. */
const folha = (porMes: Record<string, [number, number, number]>) => montarLancamentos(
  Object.entries(porMes).flatMap(([mes, [a, c, e]]) => [
    linhaMes('c1', mes, a), linhaMes('c2', mes, c), linhaMes('c3', mes, e),
  ]),
);
const LANC = folha({
  '2026-08': [4500, 800, 500],
  '2026-09': [4500, 5000, 100],
  '2026-10': [4500, 800, 1900],
});

// ── Folha do mês ────────────────────────────────────────────────────────────

function abrirFolha(lanc = LANC, custos = CUSTOS) {
  // A categoria abre recolhida; aqui ela já vem aberta, como quem voltou à tela.
  sessionStorage.setItem('fin.folha.categorias', JSON.stringify({ cat1: true }));
  const qc = novoCache();
  const props = {
    custos, categorias: CATEGORIAS, mes: '2026-10', onMes: vi.fn(), hoje: '2026-10-06',
    empresaId: 'e1', podeEditar: true, onNovoCusto: vi.fn(), onGerenciar: vi.fn(), onEditarCusto: vi.fn(),
  };
  const r = render(<LancamentoDoMes {...props} lanc={lanc} />, { wrapper: comCache(qc) });
  return { ...r, mudarFolha: (nova: typeof LANC) => r.rerender(<LancamentoDoMes {...props} lanc={nova} />) };
}
const contasNaOrdem = () => screen.getAllByText(/^(Aluguel|Contador|Energia)$/).map((e) => e.textContent);
/** A linha da conta na folha: o primeiro ancestral do nome que tem o campo do valor. */
const linhaDaConta = (nome: string) => {
  let linha = screen.getByText(nome) as HTMLElement;
  while (!linha.querySelector('input')) linha = linha.parentElement as HTMLElement;
  return linha;
};

describe('Folha do mês ("fin.folha-do-mes")', { timeout: 20_000 }, () => {
  it('de partida, pelo nome dentro da categoria, sem botão de voltar', async () => {
    abrirFolha();
    await waitFor(() => expect(contasNaOrdem()).toEqual(['Aluguel', 'Contador', 'Energia']));
    expect(screen.queryByRole('button', VOLTAR)).toBeNull();
  });

  it('o buffet clica em Valor atual: grava a dele, reordena e o voltar devolve o padrão do admin', async () => {
    banco.linhas = [{ tabela: 'fin.folha-do-mes', user_id: null, coluna: 'anterior', asc: true }];
    abrirFolha();
    // O padrão do admin (mês anterior, crescente) vale para quem não mexeu.
    await waitFor(() => expect(contasNaOrdem()).toEqual(['Energia', 'Aluguel', 'Contador']));

    fireEvent.click(screen.getByRole('button', { name: 'Ordenar por valor atual' }));
    expect(banco.rpc).toHaveBeenCalledWith('salvar_ordem_tabela', {
      _tabela: 'fin.folha-do-mes', _coluna: 'valor', _asc: true, _padrao: false,
    });
    await waitFor(() => expect(contasNaOrdem()).toEqual(['Contador', 'Energia', 'Aluguel']));

    fireEvent.click(await screen.findByRole('button', VOLTAR));
    expect(banco.rpc).toHaveBeenLastCalledWith('limpar_ordem_tabela', { _tabela: 'fin.folha-do-mes' });
    await waitFor(() => expect(contasNaOrdem()).toEqual(['Energia', 'Aluguel', 'Contador']));
  });

  it('o admin clica: grava o padrão de todos e não ganha botão de voltar', async () => {
    banco.admin = true;
    abrirFolha();
    // "Mês anterior" também é a seta que volta um mês: para o leitor de tela,
    // a coluna se chama pelo que ela faz, e a seta continua sendo a única
    // "Mês anterior".
    expect(screen.getAllByRole('button', { name: 'Mês anterior' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Ordenar por mês anterior' }));
    expect(banco.rpc).toHaveBeenCalledWith('salvar_ordem_tabela', {
      _tabela: 'fin.folha-do-mes', _coluna: 'anterior', _asc: true, _padrao: true,
    });
    await waitFor(() => expect(contasNaOrdem()).toEqual(['Energia', 'Aluguel', 'Contador']));
    expect(screen.queryByRole('button', VOLTAR)).toBeNull();
  });

  it('o menu "Ordenar" dá a coluna da conta, que não tem rótulo (a busca é o rótulo)', async () => {
    banco.linhas = [{ tabela: 'fin.folha-do-mes', user_id: 'eu', coluna: 'valor', asc: true }];
    abrirFolha();
    await waitFor(() => expect(contasNaOrdem()).toEqual(['Contador', 'Energia', 'Aluguel']));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Ordenar' }), { key: 'Enter' });
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Conta', 'Valor atual', 'Mês anterior']);
    fireEvent.click(screen.getByRole('menuitem', { name: /Conta/ }));
    await waitFor(() => expect(contasNaOrdem()).toEqual(['Aluguel', 'Contador', 'Energia']));
  });

  it('a conta que varia e ainda não chegou (campo vazio) vai para o fim nas duas direções', async () => {
    banco.linhas = [{ tabela: 'fin.folha-do-mes', user_id: 'eu', coluna: 'valor', asc: false }];
    const comLuz = CUSTOS.map((c) => (c.id === 'c3' ? { ...c, varia: true } : c));
    // Outubro sem a linha da Energia: a fatura de luz ainda não chegou. Os
    // valores fazem a ordem decrescente ser outra que a do nome, senão a
    // conferência passaria antes de a ordem guardada chegar.
    const semLuz = montarLancamentos([linhaMes('c1', '2026-10', 800), linhaMes('c2', '2026-10', 4500)]);
    abrirFolha(semLuz, comLuz);
    await waitFor(() => expect(contasNaOrdem()).toEqual(['Contador', 'Aluguel', 'Energia']));
    fireEvent.click(screen.getByRole('button', { name: 'Ordenar por valor atual' }));
    await waitFor(() => expect(contasNaOrdem()).toEqual(['Aluguel', 'Contador', 'Energia']));
  });

  it('ordenada por valor, a conta não pula de lugar enquanto se digita; ao sair da folha, a ordem se refaz', async () => {
    banco.linhas = [{ tabela: 'fin.folha-do-mes', user_id: 'eu', coluna: 'valor', asc: true }];
    const { mudarFolha } = abrirFolha();
    await waitFor(() => expect(contasNaOrdem()).toEqual(['Contador', 'Energia', 'Aluguel']));

    // Foco no campo do Contador: a linha dele está sendo digitada.
    const campo = linhaDaConta('Contador').querySelector('input') as HTMLInputElement;
    act(() => campo.focus());
    // O valor gravou (o cache mudou): o Contador agora é a maior conta.
    mudarFolha(folha({ '2026-09': [4500, 5000, 100], '2026-10': [4500, 9000, 1900] }));
    expect(contasNaOrdem()).toEqual(['Contador', 'Energia', 'Aluguel']);

    // Saiu da folha: a ordem viva volta a valer.
    act(() => campo.blur());
    await waitFor(() => expect(contasNaOrdem()).toEqual(['Energia', 'Aluguel', 'Contador']));
  });

  it('a linha que sai da folha com o foco nela não deixa a ordem parada', async () => {
    banco.linhas = [{ tabela: 'fin.folha-do-mes', user_id: 'eu', coluna: 'valor', asc: true }];
    const { mudarFolha } = abrirFolha();
    await waitFor(() => expect(contasNaOrdem()).toEqual(['Contador', 'Energia', 'Aluguel']));

    // Digitando no Contador, a pessoa clica no X "Tirar de outubro" da Energia:
    // o foco fica no botão, dentro da folha.
    act(() => (linhaDaConta('Contador').querySelector('input') as HTMLInputElement).focus());
    const tirar = linhaDaConta('Energia').querySelector('button[title^="Tirar de"]') as HTMLButtonElement;
    act(() => tirar.focus());
    // A Energia sai do mês e a linha some com o botão focado (a remoção não
    // dispara blur). No mesmo passo, o Contador passa a ser a maior conta.
    mudarFolha(montarLancamentos([
      linhaMes('c1', '2026-10', 4500), linhaMes('c2', '2026-10', 9000),
      { ...linhaMes('c3', '2026-10', 1900), incluido: false },
    ]));
    // Ninguém mais digita: a ordem viva vale.
    await waitFor(() => expect(contasNaOrdem().filter((n) => n !== 'Energia')).toEqual(['Aluguel', 'Contador']));
  });
});

// ── Custos mês a mês ────────────────────────────────────────────────────────

function abrirCustosMensal() {
  render(
    <VisaoMensalCustos custos={CUSTOS} meses={['2026-08', '2026-09', '2026-10']} hoje="2026-10-06"
      lanc={LANC} onLancarMes={vi.fn()} />,
    { wrapper: comCache(novoCache()) },
  );
}
const mesesNaOrdem = () => [...document.querySelectorAll('span.capitalize')].map((s) => s.textContent);

describe('Custos mês a mês ("fin.custos-mensal")', { timeout: 20_000 }, () => {
  it('de partida, do mais novo para o mais velho', async () => {
    abrirCustosMensal();
    await waitFor(() => expect(mesesNaOrdem()).toEqual(['2026-10', '2026-09', '2026-08'].map(rotuloMes)));
    expect(screen.queryByRole('button', VOLTAR)).toBeNull();
  });

  it('o buffet ordena pelo total: grava a dele, a variação não muda de sinal e o voltar devolve a de partida', async () => {
    abrirCustosMensal();
    fireEvent.click(screen.getByRole('button', { name: 'Ordenar por total do mês' }));
    expect(banco.rpc).toHaveBeenCalledWith('salvar_ordem_tabela', {
      _tabela: 'fin.custos-mensal', _coluna: 'total', _asc: true, _padrao: false,
    });
    // Agosto 5.800, outubro 7.200, setembro 9.600.
    await waitFor(() => expect(mesesNaOrdem()).toEqual(['2026-08', '2026-10', '2026-09'].map(rotuloMes)));
    // Setembro continua subindo em relação a agosto (o cálculo não inverteu).
    const setembro = screen.getByText(rotuloMes('2026-09')).closest('button') as HTMLElement;
    expect(setembro.textContent).toContain('+');

    fireEvent.click(await screen.findByRole('button', VOLTAR));
    expect(banco.rpc).toHaveBeenLastCalledWith('limpar_ordem_tabela', { _tabela: 'fin.custos-mensal' });
    await waitFor(() => expect(mesesNaOrdem()).toEqual(['2026-10', '2026-09', '2026-08'].map(rotuloMes)));
  });

  it('no celular: o menu "Ordenar" traz as cinco colunas e o voltar não fica escondido', async () => {
    banco.linhas = [{ tabela: 'fin.custos-mensal', user_id: 'eu', coluna: 'total', asc: false }];
    abrirCustosMensal();
    await waitFor(() => expect(mesesNaOrdem()).toEqual(['2026-09', '2026-10', '2026-08'].map(rotuloMes)));
    // Um voltar só, fora de qualquer faixa que some no celular ou no computador.
    const voltar = screen.getByRole('button', VOLTAR);
    expect(voltar.closest('.hidden')).toBeNull();
    expect(voltar.closest('.md\\:hidden')).toBeNull();

    const menu = screen.getByRole('button', { name: 'Ordenar' });
    expect(menu.closest('.hidden')).toBeNull();
    fireEvent.keyDown(menu, { key: 'Enter' });
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent))
      .toEqual(['Mês', 'Recorrente', 'Parcelas', 'Total do mês', 'vs. anterior']);
    fireEvent.click(screen.getByRole('menuitem', { name: /^Mês/ }));
    expect(banco.rpc).toHaveBeenCalledWith('salvar_ordem_tabela', {
      _tabela: 'fin.custos-mensal', _coluna: 'mes', _asc: true, _padrao: false,
    });
    await waitFor(() => expect(mesesNaOrdem()).toEqual(['2026-08', '2026-09', '2026-10'].map(rotuloMes)));
  });

  it('a célula em branco vai para o fim: o mês sem comparação não fica entre as altas e as quedas', async () => {
    // Agosto é o primeiro: não tem com quem comparar e a célula fica vazia.
    // Setembro subiu 3.800 e outubro caiu 2.400.
    banco.linhas = [{ tabela: 'fin.custos-mensal', user_id: 'eu', coluna: 'variacao', asc: false }];
    abrirCustosMensal();
    await waitFor(() => expect(mesesNaOrdem()).toEqual(['2026-09', '2026-10', '2026-08'].map(rotuloMes)));
  });
});

// ── Faturamento mês a mês ───────────────────────────────────────────────────

const parcela = (id: string, receita_id: string, valor: number, vencimento: string, recebido_em: string | null = null): Parcela => ({
  id, empresa_id: 'e1', receita_id, num: 1, descricao: null, valor, vencimento, recebido_em,
  forma: null, observacoes: null, recebimentos: [],
} as Parcela);
const receita = (id: string, descricao: string, data_evento: string, parcelas: Parcela[]): Receita => ({
  id, empresa_id: 'e1', descricao, origem: 'manual', cliente_id: null, operacao_id: null, valor_operacao: null,
  data_evento, observacoes: null, criado_em: '2026-01-01T00:00:00Z', atualizado_em: '2026-01-01T00:00:00Z',
  parcelas,
} as Receita);

describe('Faturamento mês a mês ("fin.faturamento-mensal")', { timeout: 20_000 }, () => {
  const RECEITAS = [
    receita('r1', 'Festa de agosto', '2026-08-10', [parcela('p1', 'r1', 3000, '2026-08-10')]),
    receita('r2', 'Festa de setembro', '2026-09-15', [parcela('p2', 'r2', 1000, '2026-09-15')]),
    receita('r3', 'Festa de outubro', '2026-10-01', [parcela('p3', 'r3', 5000, '2026-10-01')]),
  ];
  const abrir = () => render(<VisaoMensalFaturamento receitas={RECEITAS} hoje="2026-10-06" />, { wrapper: comCache(novoCache()) });

  it('de partida, do mais novo para o mais velho', async () => {
    abrir();
    await waitFor(() => expect(mesesNaOrdem()).toEqual(['2026-10', '2026-09', '2026-08'].map(rotuloMes)));
  });

  it('o padrão do admin vale para quem não mexeu, e a escolha do buffet vence o padrão', async () => {
    banco.linhas = [{ tabela: 'fin.faturamento-mensal', user_id: null, coluna: 'faturado', asc: true }];
    const { unmount } = abrir();
    await waitFor(() => expect(mesesNaOrdem()).toEqual(['2026-09', '2026-08', '2026-10'].map(rotuloMes)));
    expect(screen.queryByRole('button', VOLTAR)).toBeNull();
    unmount();

    banco.linhas.push({ tabela: 'fin.faturamento-mensal', user_id: 'eu', coluna: 'faturado', asc: false });
    abrir();
    await waitFor(() => expect(mesesNaOrdem()).toEqual(['2026-10', '2026-08', '2026-09'].map(rotuloMes)));
    expect(screen.getByRole('button', VOLTAR)).toBeInTheDocument();
  });

  it('o admin clica: grava o padrão', async () => {
    banco.admin = true;
    abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Ordenar por recebido' }));
    expect(banco.rpc).toHaveBeenCalledWith('salvar_ordem_tabela', {
      _tabela: 'fin.faturamento-mensal', _coluna: 'recebido', _asc: true, _padrao: true,
    });
  });

  it('no celular: o menu "Ordenar" traz as cinco colunas e o voltar não fica escondido', async () => {
    banco.linhas = [{ tabela: 'fin.faturamento-mensal', user_id: 'eu', coluna: 'faturado', asc: true }];
    abrir();
    await waitFor(() => expect(mesesNaOrdem()).toEqual(['2026-09', '2026-08', '2026-10'].map(rotuloMes)));
    const voltar = screen.getByRole('button', VOLTAR);
    expect(voltar.closest('.hidden')).toBeNull();
    expect(voltar.closest('.md\\:hidden')).toBeNull();

    const menu = screen.getByRole('button', { name: 'Ordenar' });
    expect(menu.closest('.hidden')).toBeNull();
    fireEvent.keyDown(menu, { key: 'Enter' });
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent))
      .toEqual(['Mês', 'Faturado', 'Recebido', 'Em aberto', 'vs. anterior']);
    fireEvent.click(screen.getByRole('menuitem', { name: /^Faturado/ }));
    expect(banco.rpc).toHaveBeenCalledWith('salvar_ordem_tabela', {
      _tabela: 'fin.faturamento-mensal', _coluna: 'faturado', _asc: false, _padrao: false,
    });
    await waitFor(() => expect(mesesNaOrdem()).toEqual(['2026-10', '2026-08', '2026-09'].map(rotuloMes)));
  });

  it('a célula em branco vai para o fim: o mês sem nada em aberto não sobe para o topo', async () => {
    // Setembro foi pago: em aberto fica em branco (e é o único com recebido).
    const comPago = [
      RECEITAS[0],
      receita('r2', 'Festa de setembro', '2026-09-15', [parcela('p2', 'r2', 1000, '2026-09-15', '2026-09-15')]),
      RECEITAS[2],
    ];
    banco.linhas = [{ tabela: 'fin.faturamento-mensal', user_id: 'eu', coluna: 'emAberto', asc: true }];
    const { unmount } = render(<VisaoMensalFaturamento receitas={comPago} hoje="2026-10-06" />, { wrapper: comCache(novoCache()) });
    await waitFor(() => expect(mesesNaOrdem()).toEqual(['2026-08', '2026-10', '2026-09'].map(rotuloMes)));
    unmount();

    // Recebido crescente: o único mês com dinheiro na conta vem primeiro.
    banco.linhas = [{ tabela: 'fin.faturamento-mensal', user_id: 'eu', coluna: 'recebido', asc: true }];
    render(<VisaoMensalFaturamento receitas={comPago} hoje="2026-10-06" />, { wrapper: comCache(novoCache()) });
    await waitFor(() => expect(mesesNaOrdem()).toEqual(['2026-09', '2026-08', '2026-10'].map(rotuloMes)));
  });
});

// ── Faturamentos ────────────────────────────────────────────────────────────

describe('Faturamentos ("fin.faturamentos")', { timeout: 20_000 }, () => {
  beforeEach(() => {
    escopo.receitas = [
      receita('rA', 'Casamento Bianca', '2026-06-20', [parcela('pA', 'rA', 5000, '2026-11-10')]),
      receita('rB', 'Aniversário Leo', '2026-09-01', [parcela('pB', 'rB', 2000, '2026-10-20')]),
      // Quitado: vai para o fim em qualquer direção do vencimento.
      receita('rC', 'Formatura Ana', '2026-08-15', [parcela('pC', 'rC', 3000, '2026-08-15', '2026-08-15')]),
    ];
  });
  const abrir = () => render(<FaturamentoPage />, { wrapper: comCache(novoCache()) });
  const faturamentosNaOrdem = () => screen.getAllByText(/^(Casamento Bianca|Aniversário Leo|Formatura Ana)$/)
    .map((e) => e.textContent);

  it('de partida, pelo próximo vencimento em aberto, com o quitado no fim', async () => {
    abrir();
    await waitFor(() => expect(faturamentosNaOrdem()).toEqual(['Aniversário Leo', 'Casamento Bianca', 'Formatura Ana']));
    expect(screen.queryByRole('button', VOLTAR)).toBeNull();
  });

  it('o próximo vencimento não tem coluna, mas está no menu; invertido, o quitado continua no fim', async () => {
    abrir();
    await waitFor(() => expect(faturamentosNaOrdem()[0]).toBe('Aniversário Leo'));
    fireEvent.keyDown(screen.getAllByRole('button', { name: 'Ordenar' })[0], { key: 'Enter' });
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent))
      .toEqual(['Próximo vencimento', 'Faturamento', 'Data', 'Total', 'Recebido']);
    fireEvent.click(screen.getByRole('menuitem', { name: /Próximo vencimento/ }));
    expect(banco.rpc).toHaveBeenCalledWith('salvar_ordem_tabela', {
      _tabela: 'fin.faturamentos', _coluna: 'vencimento', _asc: false, _padrao: false,
    });
    await waitFor(() => expect(faturamentosNaOrdem()).toEqual(['Casamento Bianca', 'Aniversário Leo', 'Formatura Ana']));
  });

  it('o buffet clica em Total: grava a dele e o voltar devolve a ordem de partida', async () => {
    abrir();
    await waitFor(() => expect(faturamentosNaOrdem()[0]).toBe('Aniversário Leo'));
    fireEvent.click(screen.getByRole('button', { name: 'Ordenar por total' }));
    expect(banco.rpc).toHaveBeenCalledWith('salvar_ordem_tabela', {
      _tabela: 'fin.faturamentos', _coluna: 'total', _asc: true, _padrao: false,
    });
    await waitFor(() => expect(faturamentosNaOrdem()).toEqual(['Aniversário Leo', 'Formatura Ana', 'Casamento Bianca']));

    // O voltar mora na faixa do celular e no cabeçalho do computador.
    const voltar = await screen.findAllByRole('button', VOLTAR);
    expect(voltar).toHaveLength(2);
    fireEvent.click(voltar[0]);
    expect(banco.rpc).toHaveBeenLastCalledWith('limpar_ordem_tabela', { _tabela: 'fin.faturamentos' });
    await waitFor(() => expect(faturamentosNaOrdem()).toEqual(['Aniversário Leo', 'Casamento Bianca', 'Formatura Ana']));
  });

  it('o admin clica em Data: grava o padrão e não ganha botão de voltar', async () => {
    banco.admin = true;
    abrir();
    await waitFor(() => expect(faturamentosNaOrdem()[0]).toBe('Aniversário Leo'));
    fireEvent.click(screen.getByRole('button', { name: 'Ordenar por data' }));
    expect(banco.rpc).toHaveBeenCalledWith('salvar_ordem_tabela', {
      _tabela: 'fin.faturamentos', _coluna: 'data', _asc: true, _padrao: true,
    });
    await waitFor(() => expect(faturamentosNaOrdem()).toEqual(['Casamento Bianca', 'Formatura Ana', 'Aniversário Leo']));
    expect(screen.queryByRole('button', VOLTAR)).toBeNull();
  });
});

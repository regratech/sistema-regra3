// Configurações, Clientes: filtro pela data da compra (pedido do dono em
// 06/10/2026, "na aba Clientes coloca um filtro por data entre").
//
// A lista é paginada no banco (guru_clientes_ofertas), então o período vai como
// p_de e p_ate e o banco faz a conta do dia de Brasília (migração
// 20261006150000, ensaiada em begin/rollback). O que este arquivo guarda:
//   1. COMPATIBILIDADE: sem período a chamada é a de antes, com os 7 nomes de
//      sempre. O banco sai antes do site, mas se o site sair antes, mandar
//      p_de ou p_ate (até nulos) a uma função que não os tem faz o PostgREST
//      recusar a lista inteira;
//   2. com período, os dois vão; só "de" ou só "até" vai sozinho;
//   3. na tela, o primeiro clique no calendário já filtra aquele dia, mudar o
//      período volta para a página 1 e o contador acompanha o total do banco;
//   4. o estado vazio fala do período quando ele é o único filtro, e a falha
//      do banco aparece como falha (não como "nenhuma compra");
//   5. no celular a primeira linha continua busca, Origem e atualizar;
//   6. a coluna Compra mostra o dia de Brasília, o mesmo que o banco filtra,
//      com o navegador em qualquer fuso.
//
// Aqui roda o listarClientesOfertas DE VERDADE: o que se confere é o que chega
// no rpc, que é o que o PostgREST recebe.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { format } from 'date-fns';
import type { ClienteOferta } from '@/lib/guru-admin';

type Args = Record<string, unknown>;
const banco = vi.hoisted(() => ({
  rpc: vi.fn(async (_nome: string, _args: Record<string, unknown>) => ({ data: [] as unknown[], error: null as unknown })),
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {},
  cal: () => ({
    rpc: (nome: string, args: Args) => banco.rpc(nome, args),
    // A ordem guardada da tabela (useOrdemTabela): nenhuma, vale a de partida.
    from: () => ({ select: () => ({ eq: async () => ({ data: [], error: null }) }) }),
  }),
}));
let celular = false;
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => celular }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));
// O botão Atualizar não é assunto daqui (tem o teste dele).
vi.mock('@/components/admin/BotaoBuscarVendas', () => ({ default: () => <button type="button">Atualizar</button> }));

const { listarClientesOfertas } = await import('@/lib/guru-admin');
const { default: ClientesOfertas } = await import('@/components/admin/ClientesOfertas');

const ESPERA = { timeout: 8000 };
/** Os 7 parâmetros de antes do filtro: é a chamada que o banco antigo aceita. */
const NOMES_DE_ANTES = ['p_asc', 'p_busca', 'p_conta', 'p_limite', 'p_offset', 'p_ordem', 'p_origem'];

const linha = (n: number, total: number): ClienteOferta & { total: number } => ({
  transacao_id: `t${n}`, comprador_id: `c${n}`, cadastro_guru: null, nome: `Cliente ${n}`,
  email: `cliente${n}@exemplo.com.br`, telefone: null, produto_nome: 'Workshop', oferta_nome: null,
  tem_conta: false, comprada_em: '2026-10-05T18:00:00Z', valor: 100, email_enviado_em: null, origem: 'guru',
  total,
});

/**
 * O banco de mentira: sem período, 120 compras (três páginas); com período, o
 * que o teste mandar. Só a primeira linha da página volta, que é o que basta
 * para a tela ter o que mostrar.
 */
let comPeriodo = 7;
function responder() {
  banco.rpc.mockImplementation(async (nome: string, args: Args) => {
    if (nome !== 'guru_clientes_ofertas') return { data: [], error: null };
    const total = 'p_de' in args || 'p_ate' in args ? comPeriodo : 120;
    return { data: total ? [linha(Number(args.p_offset ?? 0) + 1, total)] : [], error: null };
  });
}

const pedidosDaLista = () => banco.rpc.mock.calls.filter(([nome]) => nome === 'guru_clientes_ofertas').map(([, a]) => a as Args);
const ultimoPedido = () => pedidosDaLista().at(-1) ?? {};

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><ClientesOfertas /></QueryClientProvider>);
}
const abrirCalendario = () => fireEvent.click(screen.getByTitle(/^(Filtrar por data da compra|Data da compra:)/));
const iso = (d: Date) => format(d, 'yyyy-MM-dd');
/** Um dia do mês que o calendário abre (o atual, sem período escolhido). Do 14
 *  ao 21 o número não se repete nos dias de fora do mês. */
const diaDoMes = (n: number) => {
  const h = new Date();
  return { iso: iso(new Date(h.getFullYear(), h.getMonth(), n)), botao: () => screen.getByRole('gridcell', { name: String(n) }) };
};

beforeEach(() => {
  celular = false;
  comPeriodo = 7;
  banco.rpc.mockReset();
  responder();
});

describe('listarClientesOfertas: o período chega ao banco só quando existe', () => {
  it('sem período, a chamada é a mesma de antes do filtro (banco antigo continua aceitando)', async () => {
    await listarClientesOfertas({ busca: ' maria ', conta: 'nao', origem: 'kirvano' }, 2, 'compra', false);
    const args = ultimoPedido();
    expect(Object.keys(args).sort()).toEqual(NOMES_DE_ANTES);
    expect(args).toEqual({
      p_busca: 'maria', p_conta: 'nao', p_ordem: 'compra', p_asc: false,
      p_limite: 50, p_offset: 100, p_origem: 'kirvano',
    });
  });

  it('período vazio (como o calendário devolve ao limpar) também não manda nada', async () => {
    await listarClientesOfertas({ de: '', ate: '' });
    expect(Object.keys(ultimoPedido()).sort()).toEqual(NOMES_DE_ANTES);
  });

  it('com período, vão p_de e p_ate em aaaa-mm-dd', async () => {
    const r = await listarClientesOfertas({ de: '2026-10-01', ate: '2026-10-05' });
    expect(ultimoPedido()).toMatchObject({ p_de: '2026-10-01', p_ate: '2026-10-05' });
    expect(r.total).toBe(7);
  });

  it('só "de" ou só "até" vai sozinho (o banco trata o outro lado como aberto)', async () => {
    await listarClientesOfertas({ de: '2026-10-01' });
    expect(ultimoPedido()).toHaveProperty('p_de', '2026-10-01');
    expect(ultimoPedido()).not.toHaveProperty('p_ate');

    await listarClientesOfertas({ ate: '2026-10-04' });
    expect(ultimoPedido()).toHaveProperty('p_ate', '2026-10-04');
    expect(ultimoPedido()).not.toHaveProperty('p_de');
  });
});

describe('Configurações, Clientes: o filtro por período na tela', { timeout: 20_000 }, () => {
  it('abre sem período: a lista é pedida sem p_de nem p_ate e o botão diz "Todas as datas"', async () => {
    abrir();
    await screen.findByText('Cliente 1', {}, ESPERA);
    expect(Object.keys(ultimoPedido()).sort()).toEqual(NOMES_DE_ANTES);
    // A dica diz qual das duas datas da tabela o filtro usa.
    expect(screen.getByTitle('Filtrar por data da compra')).toHaveTextContent('Todas as datas');
    expect(screen.getByText('120 compras aprovadas')).toBeInTheDocument();
  });

  it('com período escolhido, a dica do botão diz que é a data da compra', async () => {
    abrir();
    await screen.findByText('Cliente 1', {}, ESPERA);
    abrirCalendario();
    fireEvent.click(await screen.findByRole('button', { name: 'Hoje' }, ESPERA));
    const hoje = format(new Date(), 'dd/MM');
    expect(await screen.findByTitle(`Data da compra: ${hoje}`, {}, ESPERA)).toBeInTheDocument();
  });

  it('banco sem p_de e p_ate (ROLLBACK ou site antes do banco): a tela diz que falhou, e não "nenhuma compra"', async () => {
    banco.rpc.mockImplementation(async (nome: string, args: Args) => {
      if (nome !== 'guru_clientes_ofertas') return { data: [], error: null };
      // O que o PostgREST devolve quando a função não tem esses nomes.
      if ('p_de' in args || 'p_ate' in args) {
        return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
      }
      return { data: [linha(1, 120)], error: null };
    });
    abrir();
    await screen.findByText('Cliente 1', {}, ESPERA);
    expect(screen.queryByText('Não foi possível carregar as compras.')).toBeNull();
    abrirCalendario();
    fireEvent.click(await screen.findByRole('button', { name: 'Hoje' }, ESPERA));
    expect(await screen.findByText('Não foi possível carregar as compras.', {}, ESPERA)).toBeInTheDocument();
    expect(screen.queryByText('Nenhuma compra aprovada neste período.')).toBeNull();
    expect(screen.queryByText(/compras? aprovadas?$/)).toBeNull();

    // Limpar o período volta para a chamada que o banco aceita, e a lista volta.
    fireEvent.click(screen.getByRole('button', { name: /Limpar/ }));
    expect(await screen.findByText('120 compras aprovadas', {}, ESPERA)).toBeInTheDocument();
    expect(screen.queryByText('Não foi possível carregar as compras.')).toBeNull();
  });

  it('a coluna Compra mostra o dia de Brasília mesmo com o navegador em outro fuso', async () => {
    // 00:30 de 06/10 em Brasília é 23:30 de 05/10 em Manaus. O banco põe essa
    // compra no dia 06; a coluna tem de dizer o mesmo.
    const fusoAntes = process.env.TZ;
    process.env.TZ = 'America/Manaus';
    try {
      expect(new Date('2026-10-06T03:30:00Z').getDate()).toBe(5);
      banco.rpc.mockImplementation(async (nome: string) => (
        nome === 'guru_clientes_ofertas'
          ? { data: [{ ...linha(1, 1), comprada_em: '2026-10-06T03:30:00Z' }], error: null }
          : { data: [], error: null }
      ));
      abrir();
      await screen.findByText('Cliente 1', {}, ESPERA);
      expect(screen.getAllByText('06/10/26').length).toBeGreaterThan(0);
      expect(screen.queryByText('05/10/26')).toBeNull();
    } finally {
      if (fusoAntes === undefined) delete process.env.TZ; else process.env.TZ = fusoAntes;
    }
  });

  it('escolher um período volta para a página 1, manda as duas pontas e o contador acompanha', async () => {
    abrir();
    await screen.findByText('Cliente 1', {}, ESPERA);
    // Página 2 primeiro: o período tem de trazer a lista de volta para o começo.
    const paginacao = screen.getByText('1 a 50 de 120').parentElement as HTMLElement;
    fireEvent.click(within(paginacao).getAllByRole('button')[1]);
    await screen.findByText('Cliente 51', {}, ESPERA);
    expect(ultimoPedido()).toMatchObject({ p_offset: 50 });

    abrirCalendario();
    fireEvent.click(await screen.findByRole('button', { name: 'Hoje' }, ESPERA));
    const hoje = iso(new Date());
    await waitFor(() => expect(ultimoPedido()).toMatchObject({ p_offset: 0, p_de: hoje, p_ate: hoje }), ESPERA);
    expect(await screen.findByText('7 compras aprovadas', {}, ESPERA)).toBeInTheDocument();
    expect(screen.queryByText(/de 120$/)).toBeNull();
  });

  it('o primeiro clique no calendário já filtra aquele dia; o segundo fecha o período', async () => {
    abrir();
    await screen.findByText('Cliente 1', {}, ESPERA);
    abrirCalendario();
    const d14 = diaDoMes(14);
    const d20 = diaDoMes(20);
    fireEvent.click(await waitFor(() => d14.botao(), ESPERA));
    // Só o primeiro dia escolhido: o fim é o próprio dia, como no Funil e na
    // Agenda. Sem isso o banco leria "do dia 14 em diante".
    await waitFor(() => expect(ultimoPedido()).toMatchObject({ p_de: d14.iso, p_ate: d14.iso }), ESPERA);

    fireEvent.click(d20.botao());
    await waitFor(() => expect(ultimoPedido()).toMatchObject({ p_de: d14.iso, p_ate: d20.iso }), ESPERA);
  });

  it('Limpar tira o período: a chamada volta a ser a de antes', async () => {
    abrir();
    await screen.findByText('Cliente 1', {}, ESPERA);
    abrirCalendario();
    fireEvent.click(await screen.findByRole('button', { name: 'Hoje' }, ESPERA));
    await waitFor(() => expect(ultimoPedido()).toHaveProperty('p_de'), ESPERA);

    fireEvent.click(screen.getByRole('button', { name: /Limpar/ }));
    await waitFor(() => expect(Object.keys(ultimoPedido()).sort()).toEqual(NOMES_DE_ANTES), ESPERA);
    expect(await screen.findByText('120 compras aprovadas', {}, ESPERA)).toBeInTheDocument();
  });

  it('período sem compra: a frase fala do período, e não da base inteira', async () => {
    comPeriodo = 0;
    abrir();
    await screen.findByText('Cliente 1', {}, ESPERA);
    abrirCalendario();
    fireEvent.click(await screen.findByRole('button', { name: 'Hoje' }, ESPERA));
    expect(await screen.findByText('Nenhuma compra aprovada neste período.', {}, ESPERA)).toBeInTheDocument();
    expect(screen.queryByText('Nenhuma compra aprovada ainda.')).toBeNull();
    // Sem compra no período, o contador some (não diz "0 compras aprovadas").
    expect(screen.queryByText(/compras? aprovadas?$/)).toBeNull();
  });

  it('período com outro filtro junto: "Ninguém com esse filtro."', async () => {
    comPeriodo = 0;
    abrir();
    await screen.findByText('Cliente 1', {}, ESPERA);
    fireEvent.change(screen.getByPlaceholderText(/Buscar por nome/), { target: { value: 'maria' } });
    abrirCalendario();
    fireEvent.click(await screen.findByRole('button', { name: 'Hoje' }, ESPERA));
    expect(await screen.findByText('Ninguém com esse filtro.', {}, ESPERA)).toBeInTheDocument();
    expect(ultimoPedido()).toMatchObject({ p_busca: 'maria', p_offset: 0 });
  });

  // O jsdom não calcula layout: o que se confere aqui são as classes da grade
  // que fazem a disposição do celular (`order`, `col-span`), não a medida.
  it('grade do celular: o período tem classes para a linha de baixo, inteira, e a primeira fica com busca, Origem e atualizar', async () => {
    celular = true;
    abrir();
    await screen.findByText('Cliente 1', {}, ESPERA);
    const periodo = screen.getByTitle('Filtrar por data da compra');
    // `order-1` leva o período para depois dos três da primeira linha;
    // `col-span-3` dá a ele a linha toda. Do sm para cima volta ao lugar.
    expect(periodo.className).toMatch(/(^|\s)order-1(\s|$)/);
    expect(periodo.className).toMatch(/(^|\s)col-span-3(\s|$)/);
    expect(periodo.className).toContain('sm:order-none');
    // Com o rótulo à vista: na linha dele cabe "Todas as datas" inteiro.
    expect(within(periodo).getByText('Todas as datas').className).not.toContain('hidden');
    // O contador desce depois do período.
    expect(screen.getByText('120 compras aprovadas').className).toMatch(/(^|\s)order-2(\s|$)/);
    // Os da primeira linha não ganham `order`: ficam no 0 e na frente.
    const barra = periodo.parentElement as HTMLElement;
    const primeiraLinha = [...barra.children].filter((el) => el !== periodo && !/aprovad/.test(el.textContent ?? ''));
    expect(primeiraLinha).toHaveLength(3);
    for (const el of primeiraLinha) expect(el.className).not.toMatch(/(^|\s)order-/);
  });
});

// As peças comuns do estoque no Regra+ (as de adm/estoque-comum.tsx e adm/tabela-de-ingredientes.tsx da origem que a
// Parte 3 não trouxe): textos e quantidades, selos, lançamentos (Entrada, Perda e Ajuste), a lista de movimentações e a
// tabela de ingredientes com o preço editável. O servidor de mentira devolve a forma real do repositório.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Movimentacao } from '@/encomendas/dominio/estoque';
import type { PreparoCalculado } from '@/encomendas/dominio/custos';

vi.setConfig({ testTimeout: 20_000 });

// quem entrou: o perfil do Regra+ (calendario.profiles.name) lido por useMeuPerfil; o metadata da sessão é só a reserva
const sessao = vi.hoisted(() => ({ perfil: null as string | null, metadata: '' }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }) } },
  cal: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: sessao.perfil === null ? null : { name: sessao.perfil, avatar_url: null }, error: null }) }) }) }) }),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', user_metadata: { nome: sessao.metadata } } }) }));

const regras = await import('@/encomendas/telas/estoque/estoque-regras');
const { BotoesDeLancamento, Dado, ListaDeMovimentacoes, PainelDeMovimentacao, SeloDoEstoque, SeloNaoUso } = await import('@/encomendas/telas/estoque/estoque-comum');
const { TabelaDeIngredientes } = await import('@/encomendas/telas/estoque/tabela-de-ingredientes');
const { chavesDasEncomendas } = await import('@/encomendas/dados/repositorio');

const fetchFalso = vi.fn();
let respostas: Record<string, unknown> = {};
let recusa: { chave: string; status: number; erro: string } | null = null;
const chamadas = () => fetchFalso.mock.calls.map(([, init]) => JSON.parse(init.body) as { grupo: string; metodo: string; args: unknown[] });
const chamadasDe = (grupo: string, metodo: string) => chamadas().filter((c) => c.grupo === grupo && c.metodo === metodo);

beforeEach(() => {
  respostas = {};
  recusa = null;
  sessao.perfil = null;
  sessao.metadata = '';
  fetchFalso.mockReset();
  fetchFalso.mockImplementation(async (_url: string, init: { body: string }) => {
    const { grupo, metodo } = JSON.parse(init.body);
    const chave = `${grupo}.${metodo}`;
    if (recusa?.chave === chave) return new Response(JSON.stringify({ erro: recusa.erro }), { status: recusa.status });
    return new Response(JSON.stringify({ resultado: respostas[chave] ?? [] }), { status: 200 });
  });
  vi.stubGlobal('fetch', fetchFalso);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function montar(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const resultado = render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
  return { qc, ...resultado };
}
const digitar = (campo: HTMLElement, texto: string) => fireEvent.change(campo, { target: { value: texto } });
const abrirMenu = (b: HTMLElement) => fireEvent.keyDown(b, { key: 'Enter' }); // o jsdom não tem PointerEvent de verdade
const escolherNoMenu = (nome: string) => fireEvent.click(screen.getAllByRole('menuitemcheckbox').find((o) => o.textContent === nome) as HTMLElement);

describe('textos e quantidades', () => {
  it('escreve a quantidade com a unidade e com o sinal', () => {
    expect(regras.quantidadeComUnidade(2.5, 'kg')).toBe('2,5 kg');
    expect(regras.quantidadeComUnidade(0.1234, 'kg')).toBe('0,123 kg');
    expect(regras.quantidadeComSinal(-2, 'kg')).toBe('−2 kg');
    expect(regras.quantidadeComSinal(2.5, 'kg')).toBe('+2,5 kg');
    expect(regras.quantidadeComSinal(0, 'kg')).toBe('0 kg');
  });

  it('dá nome aos tipos, às ações e às origens', () => {
    expect(regras.ROTULO_DO_TIPO).toEqual({ compra: 'Entrada (compra)', producao: 'Produção', consumo: 'Consumo', perda: 'Perda', ajuste: 'Ajuste' });
    expect(regras.ROTULO_DA_ACAO).toEqual({ compra: 'Entrada', producao: 'Produção', consumo: 'Consumo', perda: 'Perda', ajuste: 'Ajuste' });
    expect(regras.LANCAMENTOS_MANUAIS).toEqual(['compra', 'perda', 'ajuste']);
    expect(regras.rotuloDaOrigem('manual')).toBe('Manual');
    expect(regras.rotuloDaOrigem('compra:farinha')).toBe('Lista de compras');
    expect(regras.rotuloDaOrigem('receita:r1')).toBe('Receita');
    expect(regras.rotuloDaOrigem('tarefa:t1')).toBe('Tarefa de produção');
    expect(regras.rotuloDaOrigem('producao-do-preparo:p1')).toBe('Produção do preparo');
    expect(regras.rotuloDaOrigem('importacao')).toBe('Importação de planilha');
    expect(regras.rotuloDaOrigem('inventario')).toBe('Inventário');
    expect(regras.rotuloDaOrigem('outra coisa')).toBe('outra coisa');
  });

  it('escreve a data e a hora em português e tira o acento das buscas', () => {
    expect(regras.dataEHora('2026-10-05T13:30:00')).toMatch(/^05\/10\/2026,? 13:30$/);
    expect(regras.semAcento('Açúcar Refinado')).toBe('acucar refinado');
  });

  it('a mensagem de uma regra recusada vem do servidor; o resto fica com a padrão', async () => {
    const { ErroDasEncomendas } = await import('@/encomendas/dados/api');
    expect(regras.mensagemDoErro(new ErroDasEncomendas('saldo insuficiente.', 409), 'Padrão.')).toBe('Saldo insuficiente.');
    expect(regras.mensagemDoErro(new Error('x'), 'Padrão.')).toBe('Padrão.');
  });
});

describe('selos e dados', () => {
  it('mostra a situação do estoque e o "Não uso"', () => {
    render(
      <>
        <SeloDoEstoque situacao="Baixo" />
        <SeloDoEstoque situacao="Zerado" />
        <SeloNaoUso />
      </>,
    );
    expect(screen.getByText('Baixo')).toBeInTheDocument();
    expect(screen.getByText('Zerado')).toBeInTheDocument();
    expect(screen.getByText('Não uso')).toBeInTheDocument();
  });

  it('põe o rótulo pequeno em cima do valor', () => {
    render(
      <dl>
        <Dado rotulo="Saldo">2 kg</Dado>
      </dl>,
    );
    expect(screen.getByText('Saldo').tagName).toBe('DT');
    expect(screen.getByText('2 kg').tagName).toBe('DD');
  });
});

describe('BotoesDeLancamento', () => {
  it('oferece Entrada, Perda e Ajuste, marca o aberto e fecha ao clicar de novo', () => {
    const aoEscolher = vi.fn();
    const { rerender } = render(<BotoesDeLancamento aberto={null} aoEscolher={aoEscolher} />);
    const grupo = screen.getByRole('group', { name: 'Lançar no estoque' });
    expect(within(grupo).getAllByRole('button').map((b) => b.textContent)).toEqual(['EntradaSoma ao saldo', 'PerdaTira do saldo', 'AjusteCorrige pela contagem']);
    fireEvent.click(within(grupo).getByRole('button', { name: /Perda/ }));
    expect(aoEscolher).toHaveBeenLastCalledWith('perda');
    rerender(<BotoesDeLancamento aberto="perda" aoEscolher={aoEscolher} />);
    expect(screen.getByRole('button', { name: /Perda/ })).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByRole('button', { name: /Perda/ }));
    expect(aoEscolher).toHaveBeenLastCalledWith(null);
  });

  it('o preparo pronto não tem Entrada (tipos escolhidos)', () => {
    render(<BotoesDeLancamento aberto={null} aoEscolher={() => undefined} tipos={['perda', 'ajuste']} />);
    expect(screen.queryByRole('button', { name: /Entrada/ })).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(2);
  });
});

const ITEM = { id: 'i1', nome: 'Farinha de trigo', unidade: 'kg' as const, saldo: 2 };
const MOVIMENTACAO_DEVOLVIDA = { id: 'm1', alvo: 'insumo', alvoId: 'i1', tipo: 'compra', quantidade: 2.5, unidade: 'kg', saldoDepois: 4.5, unidadeDoSaldo: 'kg' };

/** Põe no cache as consultas que um lançamento tem de refazer, para ver quais foram marcadas como velhas. */
function semearConsultas(qc: QueryClient) {
  const c = chavesDasEncomendas;
  for (const chave of [c.insumos, c.preparos, c.movimentacoes, c.listaDeCompras, c.precos, c.receitas, c.produtos, c.pedidos]) qc.setQueryData(chave, []);
}
const velha = (qc: QueryClient, chave: readonly unknown[]) => qc.getQueryState(chave)?.isInvalidated === true;
const painel = (tipo: 'compra' | 'perda' | 'ajuste', extra: { aoLancar?: () => void; aoFechar?: () => void } = {}) => (
  <PainelDeMovimentacao alvo="insumo" item={ITEM} tipo={tipo} aoFechar={extra.aoFechar ?? (() => undefined)} aoLancar={extra.aoLancar ?? (() => undefined)} />
);

/** Monta o painel e espera o perfil chegar: o campo "Responsável" não pisca enquanto ele é lido. */
async function montarPainel(...args: Parameters<typeof painel>) {
  const montado = montar(painel(...args));
  await screen.findByText(/Responsável/);
  return montado;
}

describe('PainelDeMovimentacao', () => {
  it('Entrada: grava estoque.lancar com os argumentos de origem, invalida o estoque e avisa a tela', async () => {
    respostas = { 'estoque.lancar': MOVIMENTACAO_DEVOLVIDA };
    const aoLancar = vi.fn();
    const { qc } = await montarPainel('compra', { aoLancar });
    semearConsultas(qc);
    expect(screen.getByText('Novo saldo').parentElement).toHaveTextContent('Sem valor');
    digitar(screen.getByLabelText('Quantidade recebida'), '2,5');
    expect(screen.getByText('Novo saldo').parentElement).toHaveTextContent('4,5 kg');
    expect(screen.getByText('Novo saldo').parentElement).toHaveTextContent('+2,5 kg');
    digitar(screen.getByLabelText('Responsável (opcional)'), 'Maria');
    digitar(screen.getByLabelText('Observação (opcional)'), 'Nota 12');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar entrada' }));
    await waitFor(() => expect(aoLancar).toHaveBeenCalledWith(MOVIMENTACAO_DEVOLVIDA));
    const feitas = chamadasDe('estoque', 'lancar');
    expect(feitas).toHaveLength(1);
    const [nova] = feitas[0].args as [Record<string, unknown>];
    expect(nova).toMatchObject({ alvo: 'insumo', alvoId: 'i1', tipo: 'compra', quantidade: 2.5, unidade: 'kg', responsavel: 'Maria', observacao: 'Nota 12' });
    expect(typeof nova.chaveDaOperacao).toBe('string');
    expect(nova).not.toHaveProperty('motivo');
    const c = chavesDasEncomendas;
    for (const chave of [c.insumos, c.preparos, c.movimentacoes, c.listaDeCompras, c.precos, c.receitas, c.produtos]) expect(velha(qc, chave)).toBe(true);
    expect(velha(qc, c.pedidos)).toBe(false);
  });

  it('Entrada: a quantidade pode ser dada em outra unidade da mesma medida', async () => {
    respostas = { 'estoque.lancar': MOVIMENTACAO_DEVOLVIDA };
    const aoLancar = vi.fn();
    await montarPainel('compra', { aoLancar });
    abrirMenu(within(screen.getByRole('group', { name: 'Unidade' })).getByRole('button'));
    expect(screen.getAllByRole('menuitemcheckbox').map((o) => o.textContent)).toEqual(['g', 'kg']);
    escolherNoMenu('g');
    digitar(screen.getByLabelText('Quantidade recebida'), '500');
    expect(screen.getByText('Novo saldo').parentElement).toHaveTextContent('2,5 kg');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar entrada' }));
    await waitFor(() => expect(aoLancar).toHaveBeenCalled());
    expect(chamadasDe('estoque', 'lancar')[0].args[0]).toMatchObject({ quantidade: 500, unidade: 'g' });
  });

  it('Perda: o motivo é escolhido na lista e vai junto com o detalhe', async () => {
    respostas = { 'estoque.lancar': { ...MOVIMENTACAO_DEVOLVIDA, tipo: 'perda', quantidade: -1 } };
    const aoLancar = vi.fn();
    await montarPainel('perda', { aoLancar });
    digitar(screen.getByLabelText('Quantidade perdida'), '1');
    abrirMenu(within(screen.getByRole('group', { name: 'Motivo da perda' })).getByRole('button'));
    escolherNoMenu('Vencimento');
    digitar(screen.getByLabelText('Detalhe do motivo (opcional)'), 'lote de 10/10');
    digitar(screen.getByLabelText('Responsável'), 'Ana');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar perda' }));
    await waitFor(() => expect(aoLancar).toHaveBeenCalled());
    expect(chamadasDe('estoque', 'lancar')[0].args[0]).toMatchObject({ tipo: 'perda', quantidade: 1, motivo: 'Vencimento: lote de 10/10', responsavel: 'Ana' });
  });

  it('Perda: em "Outro Motivo" o campo passa a pedir qual motivo', async () => {
    await montarPainel('perda');
    abrirMenu(within(screen.getByRole('group', { name: 'Motivo da perda' })).getByRole('button'));
    escolherNoMenu('Outro motivo');
    expect(screen.getByLabelText('Qual motivo')).toBeInTheDocument();
  });

  it('Perda maior que o saldo: a prévia recusa e o saldo novo fica sem valor', async () => {
    await montarPainel('perda');
    digitar(screen.getByLabelText('Quantidade perdida'), '5');
    expect(screen.getByText('Novo saldo').parentElement).toHaveTextContent('Sem valor');
    expect(screen.getByText('Novo saldo').parentElement?.parentElement).toHaveTextContent(/2 kg/);
  });

  it('Ajuste: manda o saldo contado (o servidor lança a diferença) e o motivo', async () => {
    respostas = { 'estoque.lancar': { ...MOVIMENTACAO_DEVOLVIDA, tipo: 'ajuste', quantidade: 3 } };
    const aoLancar = vi.fn();
    await montarPainel('ajuste', { aoLancar });
    digitar(screen.getByLabelText('Quantidade contada (final)'), '5');
    digitar(screen.getByLabelText('Motivo do ajuste'), 'contagem do estoque');
    digitar(screen.getByLabelText('Responsável'), 'Ana');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar ajuste' }));
    await waitFor(() => expect(aoLancar).toHaveBeenCalled());
    expect(chamadasDe('estoque', 'lancar')[0].args[0]).toMatchObject({ tipo: 'ajuste', quantidade: 5, saldoContado: 5, unidade: 'kg', motivo: 'contagem do estoque', responsavel: 'Ana' });
  });

  it('Ajuste igual ao saldo: recusa antes de chamar o servidor', async () => {
    await montarPainel('ajuste');
    digitar(screen.getByLabelText('Quantidade contada (final)'), '2');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar ajuste' }));
    expect(screen.getByRole('alert')).toHaveTextContent('O saldo contado é igual ao saldo atual.');
    expect(chamadasDe('estoque', 'lancar')).toHaveLength(0);
  });

  it('Ajuste sem a quantidade: pede a quantidade contada', async () => {
    await montarPainel('ajuste');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar ajuste' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Informe a quantidade contada.');
    expect(chamadasDe('estoque', 'lancar')).toHaveLength(0);
  });

  it('a regra recusada pelo servidor aparece, nada é invalidado e a tela não é avisada', async () => {
    recusa = { chave: 'estoque.lancar', status: 409, erro: 'saldo insuficiente.' };
    const aoLancar = vi.fn();
    const { qc } = await montarPainel('compra', { aoLancar });
    semearConsultas(qc);
    digitar(screen.getByLabelText('Quantidade recebida'), '1');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar entrada' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Saldo insuficiente.');
    expect(aoLancar).not.toHaveBeenCalled();
    expect(velha(qc, chavesDasEncomendas.insumos)).toBe(false);
  });

  it('uma falha qualquer fica com o texto de sempre', async () => {
    recusa = { chave: 'estoque.lancar', status: 500, erro: 'x' };
    await montarPainel('compra');
    digitar(screen.getByLabelText('Quantidade recebida'), '1');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar entrada' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível lançar a movimentação.');
  });

  it('tentar de novo depois da falha usa a mesma chave da operação (nunca lança duas vezes)', async () => {
    recusa = { chave: 'estoque.lancar', status: 500, erro: 'x' };
    await montarPainel('compra');
    digitar(screen.getByLabelText('Quantidade recebida'), '1');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar entrada' }));
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar entrada' }));
    await waitFor(() => expect(chamadasDe('estoque', 'lancar')).toHaveLength(2));
    const [a, b] = chamadasDe('estoque', 'lancar').map((c) => (c.args[0] as { chaveDaOperacao: string }).chaveDaOperacao);
    expect(a).toBe(b);
  });

  it('Cancelar fecha sem gravar', async () => {
    const aoFechar = vi.fn();
    await montarPainel('compra', { aoFechar });
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(aoFechar).toHaveBeenCalled();
    expect(chamadas()).toEqual([]);
  });
});

describe('PainelDeMovimentacao: quem entrou', () => {
  it('mostra o nome de quem entrou e não pede o responsável', async () => {
    sessao.perfil = 'Dona Regra';
    await montarPainel('compra');
    expect(screen.getByText('Dona Regra')).toBeInTheDocument();
    expect(screen.getByText(/Responsável:/)).toHaveTextContent('Responsável: Dona Regra (quem entrou).');
    expect(screen.queryByLabelText(/^Responsável/)).toBeNull();
  });

  it('Perda e Ajuste gravam sem digitar o responsável, com o nome da sessão', async () => {
    sessao.perfil = 'Dona Regra';
    respostas = { 'estoque.lancar': MOVIMENTACAO_DEVOLVIDA };
    const aoLancar = vi.fn();
    const { unmount } = await montarPainel('perda', { aoLancar });
    digitar(screen.getByLabelText('Quantidade perdida'), '1');
    abrirMenu(within(screen.getByRole('group', { name: 'Motivo da perda' })).getByRole('button'));
    escolherNoMenu('Descarte');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar perda' }));
    await waitFor(() => expect(aoLancar).toHaveBeenCalledTimes(1));
    expect(chamadasDe('estoque', 'lancar')[0].args[0]).toMatchObject({ tipo: 'perda', responsavel: 'Dona Regra' });
    unmount();
    await montarPainel('ajuste', { aoLancar });
    digitar(screen.getByLabelText('Quantidade contada (final)'), '5');
    digitar(screen.getByLabelText('Motivo do ajuste'), 'contagem do estoque');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar ajuste' }));
    await waitFor(() => expect(aoLancar).toHaveBeenCalledTimes(2));
    expect(chamadasDe('estoque', 'lancar')[1].args[0]).toMatchObject({ tipo: 'ajuste', saldoContado: 5, responsavel: 'Dona Regra' });
  });

  it('o nome do perfil vale mais que o digitado; o do metadata cobre o perfil sem nome', async () => {
    sessao.perfil = '';
    sessao.metadata = 'Nome do metadata';
    respostas = { 'estoque.lancar': MOVIMENTACAO_DEVOLVIDA };
    const aoLancar = vi.fn();
    await montarPainel('compra', { aoLancar });
    expect(screen.getByText(/Responsável:/)).toHaveTextContent('Nome do metadata');
    digitar(screen.getByLabelText('Quantidade recebida'), '1');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar entrada' }));
    await waitFor(() => expect(aoLancar).toHaveBeenCalled());
    expect(chamadasDe('estoque', 'lancar')[0].args[0]).toMatchObject({ responsavel: 'Nome do metadata' });
  });

  it('sem nome nenhum, o campo aparece como antes (só depois de o perfil ser lido)', async () => {
    montar(painel('perda'));
    expect(screen.queryByLabelText('Responsável')).toBeNull();
    expect(await screen.findByLabelText('Responsável')).toBeInTheDocument();
    expect(screen.queryByText(/quem entrou/)).toBeNull();
  });
});

describe('ListaDeMovimentacoes', () => {
  const M = (extra: Partial<Movimentacao>): Movimentacao =>
    ({
      id: 'm1',
      alvo: 'insumo',
      alvoId: 'i1',
      tipo: 'perda',
      quantidade: -1,
      unidade: 'kg',
      data: '2026-10-05T13:30:00',
      origem: 'manual',
      chaveDaOperacao: 'k1',
      responsavel: 'Ana',
      custoUnitario: 0,
      saldoDepois: 1,
      unidadeDoSaldo: 'kg',
      ...extra,
    }) as Movimentacao;

  it('mostra tipo, origem, motivo, responsável, observação, quantidade com sinal e saldo depois', () => {
    render(
      <ListaDeMovimentacoes
        movimentacoes={[M({ motivo: 'Vencimento', observacao: 'lote velho' }), M({ id: 'm2', tipo: 'compra', quantidade: 2, origem: 'compra:farinha', saldoDepois: 3, responsavel: '' })]}
        nomeDoAlvo={() => 'Farinha de trigo'}
      />,
    );
    const itens = within(screen.getByRole('list', { name: 'Movimentações' })).getAllByRole('listitem');
    expect(itens).toHaveLength(2);
    expect(itens[0]).toHaveTextContent('Farinha de trigo');
    expect(itens[0]).toHaveTextContent('Perda');
    expect(itens[0]).toHaveTextContent('Origem: Manual');
    expect(itens[0]).toHaveTextContent('Motivo: Vencimento');
    expect(itens[0]).toHaveTextContent('Responsável: Ana');
    expect(itens[0]).toHaveTextContent('Observação: lote velho');
    expect(itens[0]).toHaveTextContent('−1 kg');
    expect(itens[0]).toHaveTextContent('Saldo depois: 1 kg');
    expect(itens[1]).toHaveTextContent('Entrada (compra)');
    expect(itens[1]).toHaveTextContent('Origem: Lista de compras');
    expect(itens[1]).toHaveTextContent('+2 kg');
    expect(itens[1]).not.toHaveTextContent('Responsável');
  });
});

const PREPARO: PreparoCalculado = {
  nome: 'Molho',
  linhas: [
    { nome: 'Tomate', qtdLiquida: 400, unidade: 'g', fc: 1.25, qtdBruta: 500, precoKg: 8, custo: 4, preparo: null },
    { nome: 'Base', qtdLiquida: null, unidade: 'g', fc: 1, qtdBruta: 100, precoKg: 20, custo: 2, preparo: 0 },
  ],
  total: 6,
  peso: 600,
  custoPorKg: 10,
};
const INSUMOS = [
  { id: 'i1', nome: 'Tomate', categoria: '', unidade: 'kg', precoPorEmbalagem: 8, quantidadeNaEmbalagem: 1, naoUso: true },
  { id: 'i2', nome: 'Base', categoria: '', unidade: 'kg', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1 },
];
const tabela = (escala = 1, aoSalvar: () => void = () => undefined) => <TabelaDeIngredientes preparo={PREPARO} nomesDosPreparos={['Base de tomate']} escala={escala} aoSalvar={aoSalvar} />;

describe('TabelaDeIngredientes', () => {
  it('mostra as linhas, o total e o aviso do insumo marcado como "Não uso"', async () => {
    respostas = { 'insumos.listar': INSUMOS };
    montar(tabela());
    expect(screen.getByText('Do preparo Base de tomate')).toBeInTheDocument();
    const aviso = 'Este insumo está marcado como "Não uso" e não entra na lista de compras.';
    expect(await screen.findByText(aviso)).toBeInTheDocument();
    expect(screen.getAllByText(aviso)).toHaveLength(1);
    expect(screen.getByText('Custo por kg').nextElementSibling).toHaveTextContent('R$ 10,00');
    expect(screen.getByText('Total do preparo').nextElementSibling).toHaveTextContent('R$ 6,00');
  });

  it('só as linhas próprias na escala 1× têm o preço editável', () => {
    const { unmount } = montar(tabela());
    expect(screen.getByLabelText('Preço/kg de Tomate')).toBeInTheDocument();
    expect(screen.getByLabelText('Custo de Tomate')).toBeInTheDocument();
    expect(screen.queryByLabelText('Preço/kg de Base')).toBeNull();
    unmount();
    montar(tabela(2));
    expect(screen.queryByLabelText('Preço/kg de Tomate')).toBeNull();
  });

  it('o preço editado grava precos.definir, invalida custos e estoque e avisa a tela', async () => {
    const aoSalvar = vi.fn();
    const { qc } = montar(tabela(1, aoSalvar));
    semearConsultas(qc);
    const campo = screen.getByLabelText('Preço/kg de Tomate');
    expect(campo).toHaveValue('8,00');
    digitar(campo, '9,5');
    fireEvent.blur(campo);
    await waitFor(() => expect(aoSalvar).toHaveBeenCalled());
    expect(chamadasDe('precos', 'definir')).toEqual([{ grupo: 'precos', metodo: 'definir', args: ['Tomate', 9.5] }]);
    const c = chavesDasEncomendas;
    for (const chave of [c.precos, c.receitas, c.produtos, c.preparos, c.movimentacoes, c.listaDeCompras]) expect(velha(qc, chave)).toBe(true);
    // os insumos estão na tela (o aviso do "Não uso"): a leitura é refeita na hora
    await waitFor(() => expect(chamadasDe('insumos', 'listar').length).toBeGreaterThan(1));
  });

  it('o custo editado vira o preço por kg pela quantidade bruta', async () => {
    const aoSalvar = vi.fn();
    montar(tabela(1, aoSalvar));
    const campo = screen.getByLabelText('Custo de Tomate');
    digitar(campo, '10');
    fireEvent.blur(campo);
    await waitFor(() => expect(aoSalvar).toHaveBeenCalled());
    expect(chamadasDe('precos', 'definir')[0].args).toEqual(['Tomate', 20]);
  });

  it('não grava: valor igual, vazio ou negativo', () => {
    montar(tabela());
    const campo = screen.getByLabelText('Preço/kg de Tomate');
    fireEvent.blur(campo);
    digitar(campo, '8');
    fireEvent.blur(campo);
    expect(chamadasDe('precos', 'definir')).toHaveLength(0);
    digitar(campo, '-3');
    fireEvent.blur(campo);
    expect(campo).toHaveAttribute('aria-invalid', 'true');
    digitar(campo, 'abc');
    fireEvent.blur(campo);
    expect(campo).toHaveAttribute('aria-invalid', 'true');
    expect(chamadasDe('precos', 'definir')).toHaveLength(0);
  });

  it('a falha ao salvar mostra o aviso', async () => {
    recusa = { chave: 'precos.definir', status: 500, erro: 'x' };
    montar(tabela());
    const campo = screen.getByLabelText('Preço/kg de Tomate');
    digitar(campo, '9');
    fireEvent.blur(campo);
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível salvar.');
  });
});

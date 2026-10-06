// Vencimento por oferta: Configurações, Grupos de acesso, Ofertas.
//
// Pedido do dono em 15/09/2026: a data de vencimento de cada oferta CORTA O
// ACESSO de todo mundo que comprou. Um dia errado aqui é cliente pagante sem
// acesso (ou com acesso de graça), então as contas de dia são testadas no limite
// do fuso, e a tela é testada no ponto que protege o cliente: nada grava sem a
// prévia do banco, e o que tira acesso de quem tem hoje só grava depois da
// confirmação. O resto grava na hora (pedido do dono em 16/09/2026). A gravação
// que devolve venda parada para a fila chama o processador na sequência, porque
// não há rotina periódica. A falha dele não desfaz a gravação.
import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { format } from 'date-fns';
import { FunctionsFetchError, FunctionsHttpError, FunctionsRelayError } from '@supabase/supabase-js';
import type { OfertaDoCatalogo, PreviaDaOferta, ResultadoDoProcessamento } from '@/lib/guru-admin';
import type { GrupoAcesso } from '@/lib/permissoes';

// O cliente de mentira só responde o que as funções de verdade de guru-admin
// usam nos testes delas: a Edge Function e a RPC de gravar a oferta.
const banco = vi.hoisted(() => ({
  invoke: vi.fn<(nome: string, opcoes: unknown) => Promise<{ data: unknown; error: unknown }>>(),
  rpc: vi.fn<(nome: string, args: unknown) => Promise<{ data: unknown; error: unknown }>>(),
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke: (nome: string, opcoes: unknown) => banco.invoke(nome, opcoes) } },
  cal: () => ({ rpc: (nome: string, args: unknown) => banco.rpc(nome, args) }),
}));

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

const grupo: GrupoAcesso = {
  id: 'd11300e6-1da6-4850-9fb3-c9ce5919d3d6', slug: 'organizacao-2026', name: 'Organização 2026',
  description: '', features: ['eventos'], is_system: false, is_default: false, sort_order: 1,
};

const base: OfertaDoCatalogo = {
  oferta_id: 'a2b2cbfa', nome: 'Mesas & Receitas  (teste)', produto_id: 'a29ce9f5', produto_nome: 'Mesas & Receitas',
  vendas: 1, ultima_venda: '2026-09-08T17:23:35+00:00', group_id: null, vendas_pagas: 1, origem: 'guru',
  primeira_venda_paga: '2026-09-08T17:26:04+00:00', ultima_venda_paga: '2026-09-08T17:26:04+00:00',
  data_vencimento: null,
};
const vencida: OfertaDoCatalogo = {
  ...base, oferta_id: 'o-escalada', nome: 'A Escalada pré-venda 01', produto_nome: 'A Escalada', vendas: 23, vendas_pagas: 23,
  primeira_venda_paga: '2026-08-25T13:00:00+00:00', ultima_venda_paga: '2026-09-02T13:00:00+00:00',
  data_vencimento: '2026-08-31', group_id: grupo.id,
};

let catalogo: OfertaDoCatalogo[] = [base, vencida];
const salvarOferta = vi.fn<(id: string, campos: unknown, simular?: boolean) => Promise<PreviaDaOferta>>();
const processarVendasParadas = vi.fn<() => Promise<ResultadoDoProcessamento>>();

vi.mock('@/lib/guru-admin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/guru-admin')>()),
  listarOfertasDoCatalogo: vi.fn(async () => catalogo),
  salvarOferta: (id: string, campos: unknown, simular?: boolean) => salvarOferta(id, campos, simular),
  processarVendasParadas: () => processarVendasParadas(),
}));
vi.mock('@/lib/permissoes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/permissoes')>()),
  listarGrupos: vi.fn(async () => [grupo]),
}));

const {
  hojeEmSP, situacaoDaOferta, diasParaVencer, vendeuDepoisDoVencimento, diaNaTela, pedeConfirmacao, ordenarOfertas,
} = await import('@/lib/ofertas');
const { diasDeCalendarioAte } = await import('@/lib/permissoes');
const { default: OfertasDosGrupos } = await import('@/components/admin/OfertasDosGrupos');
const guruAdmin = await import('@/lib/guru-admin');
// As versões de verdade, para os testes delas: o módulo acima troca as duas
// por dublês para a tabela.
const guruAdminReal = await vi.importActual<typeof import('@/lib/guru-admin')>('@/lib/guru-admin');

const ESPERA = { timeout: 8000 };

/** As chaves que a tela mandou reler, em JSON para comparar arrays. */
const chavesRelidas = (espiao: { mock: { calls: unknown[][] } }) =>
  espiao.mock.calls.map(([filtro]) => JSON.stringify((filtro as { queryKey?: unknown } | undefined)?.queryKey));

const previaPadrao: PreviaDaOferta = {
  oferta_id: base.oferta_id, nome: 'Mesas & Receitas (teste)', produto_nome: 'Mesas & Receitas',
  group_id: grupo.id, data_vencimento: null, vence_em: null,
  ja_vencida: false, muda_vencimento: false, muda_grupo: true, muda_acesso: true,
  contas_encurtam: 0, primeiro_corte_em: null, contas_voltam: 0, compradores: 1,
  compradores_sem_acesso_pela_data: 0, vendas_depois_do_vencimento: 0,
  contas_com_acesso_hoje: 0, contas_perdem_agora: 0, simulado: true, resultado: null,
};

beforeAll(() => {
  // O seletor de grupo usa o cmdk, que precisa destes dois no jsdom.
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
});

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <MemoryRouter>
      <QueryClientProvider client={qc}><OfertasDosGrupos /></QueryClientProvider>
    </MemoryRouter>,
  );
}

describe('as contas de dia do vencimento', () => {
  it('hoje em Brasília: 02:30 UTC de 01/10 ainda é 30/09', () => {
    expect(hojeEmSP(new Date('2026-10-01T02:30:00Z'))).toBe('2026-09-30');
    expect(hojeEmSP(new Date('2026-10-01T03:00:00Z'))).toBe('2026-10-01');
  });

  it('ordenar: lançadas por último pela primeira venda paga, vendidas por último e vencimento', () => {
    const a = { nome: 'A', primeira_venda_paga: '2024-01-10T12:00:00Z', ultima_venda_paga: '2026-09-10T12:00:00Z', data_vencimento: '2026-12-31' };
    const b = { nome: 'B', primeira_venda_paga: '2026-08-25T12:00:00Z', ultima_venda_paga: '2026-08-26T12:00:00Z', data_vencimento: '2026-10-01' };
    const c = { nome: 'C', primeira_venda_paga: null, ultima_venda_paga: null, ultima_venda: '2026-09-14T12:00:00Z', data_vencimento: null };
    const d = { nome: 'D', primeira_venda_paga: null, ultima_venda_paga: null, ultima_venda: null, data_vencimento: null };
    const nomes = (l: Array<{ nome: string }>) => l.map((x) => x.nome).join('');
    // Sem venda paga, cai para a última venda qualquer; sem nada, vai para o fim.
    expect(nomes(ordenarOfertas([a, b, c, d], 'lancamento'))).toBe('CBAD');
    expect(nomes(ordenarOfertas([a, b, c, d], 'ultima_venda'))).toBe('CABD');
    expect(nomes(ordenarOfertas([a, b, c, d], 'vencimento', '2026-09-15'))).toBe('BACD');
    // Vencidas vão depois das que ainda valem, a mais recente primeiro.
    const velha = { nome: 'V', primeira_venda_paga: null, ultima_venda_paga: null, data_vencimento: '2025-01-10' };
    const recente = { nome: 'R', primeira_venda_paga: null, ultima_venda_paga: null, data_vencimento: '2026-09-01' };
    const hojeMesmo = { nome: 'H', primeira_venda_paga: null, ultima_venda_paga: null, data_vencimento: '2026-09-15' };
    expect(nomes(ordenarOfertas([velha, d, recente, a, hojeMesmo, b], 'vencimento', '2026-09-15'))).toBe('HBARVD');
    // Invertida: o mais distante primeiro, e sem vencimento continua no fim.
    expect(nomes(ordenarOfertas([velha, d, recente, a, hojeMesmo, b], 'vencimento', '2026-09-15', { invertida: true }))).toBe('ABHRVD');
    // Lançadas primeiro (invertida): a mais antiga no topo, sem venda no fim.
    expect(nomes(ordenarOfertas([a, b, c, d], 'lancamento', '2026-09-15', { invertida: true }))).toBe('ABCD');
    // Nome e grupo: de A a Z, e o contrário; sem grupo sempre no fim.
    const g1 = { ...a, nome: 'Um', group_id: 'g-b' };
    const g2 = { ...a, nome: 'Dois', group_id: 'g-a' };
    const g3 = { ...a, nome: 'Tres', group_id: null };
    const nomeDoGrupo = (id: string) => ({ 'g-a': 'Anual', 'g-b': 'Básico' } as Record<string, string>)[id];
    expect(nomes(ordenarOfertas([g1, g3, g2], 'grupo', '2026-09-15', { nomeDoGrupo }))).toBe('DoisUmTres');
    expect(nomes(ordenarOfertas([g1, g3, g2], 'grupo', '2026-09-15', { nomeDoGrupo, invertida: true }))).toBe('UmDoisTres');
    expect(nomes(ordenarOfertas([g1, g3, g2], 'nome'))).toBe('DoisTresUm');
    expect(nomes(ordenarOfertas([g1, g3, g2], 'nome', undefined, { invertida: true }))).toBe('UmTresDois');
    // Não mexe na lista original.
    const original = [a, b];
    ordenarOfertas(original, 'lancamento');
    expect(nomes(original)).toBe('AB');
  });

  it('no próprio dia do vencimento a oferta ainda vale; no dia seguinte, venceu', () => {
    expect(situacaoDaOferta('2026-09-30', '2026-09-30')).toBe('vence_em_breve');
    expect(situacaoDaOferta('2026-09-30', '2026-10-01')).toBe('vencida');
    expect(situacaoDaOferta('2026-12-31', '2026-09-30')).toBe('vigente');
    expect(situacaoDaOferta('2026-10-30', '2026-09-30')).toBe('vence_em_breve');
    expect(situacaoDaOferta(null, '2026-09-30')).toBe('sem_vencimento');
    expect(diasParaVencer('2026-09-30', '2026-09-30')).toBe(0);
  });

  it('venda depois do vencimento: vale o fim do dia em Brasília', () => {
    // 23:59 de 30/09 em Brasília ainda é dentro do prazo.
    expect(vendeuDepoisDoVencimento('2026-09-30', '2026-10-01T02:59:00Z')).toBe(false);
    // 00:00:01 de 01/10 em Brasília já é depois.
    expect(vendeuDepoisDoVencimento('2026-09-30', '2026-10-01T03:00:01Z')).toBe(true);
    expect(vendeuDepoisDoVencimento(null, '2026-10-01T03:00:01Z')).toBe(false);
  });

  it('dias até o vencimento de um vínculo, em dia de calendário: no último dia é 0', () => {
    const fim = '2026-09-30T23:59:59.999-03:00';
    expect(diasDeCalendarioAte(fim, new Date('2026-09-30T13:00:00Z'))).toBe(0);
    expect(diasDeCalendarioAte(fim, new Date('2026-09-30T03:01:00Z'))).toBe(0);
    expect(diasDeCalendarioAte(fim, new Date('2026-09-29T23:00:00Z'))).toBe(1);
    expect(diasDeCalendarioAte(fim, new Date('2026-09-23T15:00:00Z'))).toBe(7);
  });

  it('pede confirmação quando alguém com acesso hoje perde ou encurta, ou quando a data já passou', () => {
    const p = { ...previaPadrao };
    expect(pedeConfirmacao(p)).toBe(false);
    expect(pedeConfirmacao({ ...p, contas_perdem_agora: 1 })).toBe(true);
    expect(pedeConfirmacao({ ...p, contas_encurtam: 1 })).toBe(true);
    // Vencimento novo e perto, mas ninguém com acesso hoje: grava direto.
    expect(pedeConfirmacao({ ...p, muda_vencimento: true, data_vencimento: '2026-09-18', compradores: 5 })).toBe(false);
    // Oferta vencida que volta a valer: só amplia.
    expect(pedeConfirmacao({ ...p, contas_voltam: 3 })).toBe(false);
    // Data que já passou, com compradores: pede, mesmo sem conta nenhuma.
    expect(pedeConfirmacao({ ...p, muda_vencimento: true, ja_vencida: true, compradores_sem_acesso_pela_data: 3 })).toBe(true);
    // Já estava vencida e a data não mudou (só o grupo): não é esta mudança que corta.
    expect(pedeConfirmacao({ ...p, muda_vencimento: false, ja_vencida: true, compradores_sem_acesso_pela_data: 3 })).toBe(false);
  });

  it('o dia na tela não passa por Date', () => {
    expect(diaNaTela('2026-09-30')).toBe('30/09/2026');
    expect(diaNaTela(null)).toBe('');
  });
});

describe('venda parada de volta à fila: as funções de guru-admin', () => {
  const { processarVendasParadas: processarDeVerdade, salvarOferta: salvarDeVerdade } = guruAdminReal;

  beforeEach(() => {
    banco.invoke.mockReset();
    banco.rpc.mockReset();
  });

  it('chama o processador no modo processar e devolve ok', async () => {
    banco.invoke.mockResolvedValue({ data: { ok: true, processados: 2 }, error: null });
    await expect(processarDeVerdade()).resolves.toEqual({ ok: true });
    expect(banco.invoke).toHaveBeenCalledTimes(1);
    expect(banco.invoke).toHaveBeenCalledWith('guru-processador', { body: { modo: 'processar' } });
  });

  it('resposta com quantas vendas ficaram na fila: continua ok e chama uma vez só', async () => {
    // O processador repete os lotes sozinho; o número que sobrou não muda a tela.
    for (const corpo of [
      { ok: true, pegos: 40, processados: 38, restantes: 5 },
      { ok: true, pegos: 20, na_fila: 3, lotes: 2 },
      { ok: true, restantes: null },
    ]) {
      banco.invoke.mockReset();
      banco.invoke.mockResolvedValue({ data: corpo, error: null });
      await expect(processarDeVerdade(), JSON.stringify(corpo)).resolves.toEqual({ ok: true });
      expect(banco.invoke).toHaveBeenCalledTimes(1);
    }
  });

  it('nunca lança: cada falha vira ok false com uma frase para o admin', async () => {
    const casos: Array<[string, () => void, string]> = [
      ['404', () => banco.invoke.mockResolvedValue({ data: null, error: new FunctionsHttpError({ status: 404 }) }),
        'O processador de vendas ainda não está publicado.'],
      ['rede', () => banco.invoke.mockResolvedValue({ data: null, error: new FunctionsFetchError(new TypeError('Failed to fetch')) }),
        'Sem conexão com o processador de vendas.'],
      ['relay', () => banco.invoke.mockResolvedValue({ data: null, error: new FunctionsRelayError({ status: 502 }) }),
        'Sem conexão com o processador de vendas.'],
      ['401', () => banco.invoke.mockResolvedValue({ data: null, error: new FunctionsHttpError({ status: 401 }) }),
        'O processador de vendas não aceitou o pedido desta tela.'],
      ['500', () => banco.invoke.mockResolvedValue({ data: null, error: new FunctionsHttpError({ status: 500 }) }),
        'O processador de vendas respondeu com erro (500).'],
      ['fetch que lança', () => banco.invoke.mockRejectedValue(new TypeError('Failed to fetch')),
        'Sem conexão com o processador de vendas.'],
      ['erro qualquer que lança', () => banco.invoke.mockRejectedValue(new Error('boom')),
        'Não foi possível chamar o processador de vendas.'],
      ['resposta sem ok', () => banco.invoke.mockResolvedValue({ data: { erro: 'erro interno' }, error: null }),
        'O processador de vendas não confirmou o processamento.'],
      ['resposta em texto', () => banco.invoke.mockResolvedValue({ data: 'ok', error: null }),
        'O processador de vendas não confirmou o processamento.'],
    ];
    for (const [caso, preparar, frase] of casos) {
      banco.invoke.mockReset();
      preparar();
      await expect(processarDeVerdade(), caso).resolves.toEqual({ ok: false, erro: frase });
    }
  });

  it('a gravação da oferta traz quantas vendas voltaram para a fila e 0 com o banco anterior', async () => {
    banco.rpc.mockResolvedValueOnce({ data: { ...previaPadrao, simulado: false, reenfileiradas: '3' }, error: null });
    await expect(salvarDeVerdade(base.oferta_id, { group_id: grupo.id, data_vencimento: null }, false))
      .resolves.toMatchObject({ reenfileiradas: 3, simulado: false });
    expect(banco.rpc).toHaveBeenCalledWith('guru_oferta_salvar', expect.objectContaining({ p_simular: false }));
    // A prévia padrão não tem a chave: é a resposta do banco anterior.
    expect('reenfileiradas' in previaPadrao).toBe(false);
    banco.rpc.mockResolvedValueOnce({ data: { ...previaPadrao, simulado: false }, error: null });
    await expect(salvarDeVerdade(base.oferta_id, { group_id: grupo.id, data_vencimento: null }, false))
      .resolves.toMatchObject({ reenfileiradas: 0 });
  });
});

describe('tabela de ofertas', { timeout: 20_000 }, () => {
  beforeEach(() => {
    catalogo = [base, vencida];
    salvarOferta.mockReset();
    processarVendasParadas.mockReset();
    processarVendasParadas.mockResolvedValue({ ok: true });
    toast.success.mockReset();
    toast.error.mockReset();
    toast.warning.mockReset();
    toast.info.mockReset();
  });

  /** O que o banco faz ao gravar: a lista relida depois já vem com o novo. */
  const gravarNoCatalogo = (id: string, campos: unknown) => {
    catalogo = catalogo.map((o) => (o.oferta_id === id ? { ...o, ...(campos as Partial<OfertaDoCatalogo>) } : o));
  };

  /**
   * Como o banco responde: o que muda é comparado com o que está gravado AGORA
   * (a lista do teste faz as vezes do banco). A gravação traz o resultado.
   */
  const comoOBanco = async (id: string, campos: unknown, simular: boolean | undefined, previa: PreviaDaOferta) => {
    const c = campos as { group_id: string | null; data_vencimento: string | null };
    const atual = catalogo.find((o) => o.oferta_id === id)!;
    const resposta: PreviaDaOferta = {
      ...previa,
      muda_grupo: c.group_id !== (atual.group_id ?? null),
      muda_vencimento: c.data_vencimento !== (atual.data_vencimento ?? null),
      simulado: simular !== false,
      resultado: simular === false ? { direitos_alterados: 0, contas_sincronizadas: 0 } : null,
      // Só a gravação devolve venda para a fila; a simulação responde 0.
      reenfileiradas: simular === false ? (previa.reenfileiradas ?? 0) : 0,
    };
    if (simular === false) gravarNoCatalogo(id, campos);
    return resposta;
  };
  const responder = (previa: PreviaDaOferta) =>
    salvarOferta.mockImplementation((id, campos, simular) => comoOBanco(id, campos, simular, previa));

  const escolherGrupo = async (oferta: string, opcao: string) => {
    fireEvent.click(await screen.findByRole('combobox', { name: `Grupo de acesso de ${oferta}` }, ESPERA));
    fireEvent.click(await screen.findByRole('option', { name: opcao }, ESPERA));
  };
  const abrirCalendario = async (oferta: string) =>
    fireEvent.click(await screen.findByTitle(new RegExp(`^Vencimento de ${oferta.replace(/[()]/g, '\\$&')}`), {}, ESPERA));
  /** O dia do mês aberto no calendário (sem os dias de fora, em cinza). */
  const clicarDia = async (dia: number) => {
    const dias = await screen.findAllByRole('gridcell', { name: String(dia) }, ESPERA);
    const doMes = dias.find((d) => !/outside/.test(d.className)) ?? dias[0];
    fireEvent.click(doMes);
  };
  const hojeLocal = () => format(new Date(), 'yyyy-MM-dd');
  const acaoDoAviso = (n: number) =>
    (toast.success.mock.calls[n] as [string, { action: { label: string; onClick: () => void } }])[1].action;

  it('mostra as ofertas, a vencida com o recado e os dias', async () => {
    abrir();
    expect(await screen.findByText('Mesas & Receitas (teste)', {}, ESPERA)).toBeInTheDocument();
    expect(screen.getByText('A Escalada pré-venda 01')).toBeInTheDocument();
    // Os recados são só ícones ao lado do nome (16/09/2026): a frase é o nome do
    // botão e aparece inteira no clique. Nada escrito embaixo da linha.
    const vencidaIcone = screen.getByRole('button', { name: 'Vencida em 31/08/2026: quem comprou esta oferta não tem acesso por ela.' });
    expect(screen.getByRole('button', { name: 'Vendeu depois do vencimento: quem pagou depois de 31/08/2026 não tem acesso.' }))
      .toBeInTheDocument();
    expect(screen.queryByText(/quem comprou esta oferta não tem acesso por ela/)).not.toBeInTheDocument();
    // O ícone fica à esquerda do nome, no mesmo bloco.
    const nomeDaEscalada = screen.getByText('A Escalada pré-venda 01', { selector: 'p' });
    expect(nomeDaEscalada.parentElement!.parentElement!.contains(vencidaIcone)).toBe(true);
    fireEvent.click(vencidaIcone);
    expect(await screen.findByText('Vencida em 31/08/2026: quem comprou esta oferta não tem acesso por ela.', {}, ESPERA))
      .toBeInTheDocument();
    // Lançadas por último: a de teste (primeira venda em 08/09) vem antes da Escalada (25/08).
    const nomes = screen.getAllByText(/Mesas & Receitas \(teste\)|A Escalada pré-venda 01/).map((e) => e.textContent);
    expect(nomes[0]).toBe('Mesas & Receitas (teste)');
    expect(screen.queryByText(/Data inicial/)).not.toBeInTheDocument();
    expect(screen.getByText('2 de 2 ofertas')).toBeInTheDocument();
    // Sem botão de salvar: a linha grava sozinha (16/09/2026).
    expect(screen.queryByRole('button', { name: /^Salvar/ })).not.toBeInTheDocument();
  });

  it('trocar o grupo grava na hora, depois da prévia, sem confirmação e sem nada entre os filtros e a tabela', async () => {
    let soltarGravacao: () => void = () => {};
    salvarOferta.mockImplementation((id, campos, simular) => (simular === false
      ? new Promise((ok) => { soltarGravacao = () => { void comoOBanco(id, campos, simular, previaPadrao).then(ok); }; })
      : comoOBanco(id, campos, simular, previaPadrao)));
    abrir();
    await escolherGrupo('Mesas & Receitas (teste)', 'Organização 2026');
    await waitFor(() => expect(salvarOferta).toHaveBeenCalledTimes(2), ESPERA);
    expect(salvarOferta.mock.calls.map((c) => c[2])).toEqual([true, false]);

    // Enquanto grava: nada nasceu entre a barra de filtros e a tabela.
    const tabela = screen.getByTitle('Ordenar pela oferta').closest('.rounded-xl')!;
    const barra = screen.getByPlaceholderText('Buscar oferta ou produto...').closest('.grid')!;
    expect(tabela.previousElementSibling).toBe(barra);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    soltarGravacao();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Grupo salvo: Organização 2026.',
      expect.objectContaining({ description: 'Mesas & Receitas (teste)' })), ESPERA);
    expect(salvarOferta).toHaveBeenCalledWith(base.oferta_id, { group_id: grupo.id, data_vencimento: null }, false);
    expect(tabela.previousElementSibling).toBe(barra);
    expect(screen.getByRole('combobox', { name: 'Grupo de acesso de Mesas & Receitas (teste)' }))
      .toHaveTextContent('Organização 2026');
  });

  it('escolher a data grava só a data, com o grupo gravado agora, e fecha o calendário', async () => {
    catalogo = [{ ...base, group_id: grupo.id }, vencida];
    responder(previaPadrao);
    abrir();
    await abrirCalendario('Mesas & Receitas (teste)');
    fireEvent.click(await screen.findByRole('button', { name: /Hoje/ }, ESPERA));

    await waitFor(() => expect(salvarOferta).toHaveBeenCalledWith(base.oferta_id,
      { group_id: grupo.id, data_vencimento: hojeLocal() }, false), ESPERA);
    // O calendário fecha ao escolher: não sobra aberto para um segundo clique.
    expect(screen.queryByRole('button', { name: /Limpar/ })).not.toBeInTheDocument();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(`Vencimento salvo: ${diaNaTela(hojeLocal())}.`,
      expect.anything()), ESPERA);
    expect(acaoDoAviso(0).label).toBe('Desfazer');
  });

  it('clicar no dia que já está marcado não apaga o vencimento', async () => {
    responder(previaPadrao);
    abrir();
    await abrirCalendario('A Escalada pré-venda 01');
    await clicarDia(31);
    // Fecha e não grava nada: o dia continua o mesmo.
    await waitFor(() => expect(screen.queryByRole('button', { name: /Limpar/ })).not.toBeInTheDocument(), ESPERA);
    expect(salvarOferta).not.toHaveBeenCalled();
    expect(screen.getByTitle(/^Vencimento de A Escalada pré-venda 01/)).toHaveTextContent('31/08/2026');
  });

  it('o Desfazer volta só o campo daquela mudança e não apaga o que veio depois', async () => {
    responder(previaPadrao);
    abrir();
    // 1) põe a data de hoje; 2) põe o grupo.
    await abrirCalendario('Mesas & Receitas (teste)');
    fireEvent.click(await screen.findByRole('button', { name: /Hoje/ }, ESPERA));
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1), ESPERA);
    await escolherGrupo('Mesas & Receitas (teste)', 'Organização 2026');
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(2), ESPERA);

    // Desfazer a DATA mantém o grupo novo.
    salvarOferta.mockClear();
    acaoDoAviso(0).onClick();
    await waitFor(() => expect(salvarOferta).toHaveBeenCalledWith(base.oferta_id,
      { group_id: grupo.id, data_vencimento: null }, false), ESPERA);

    // O aviso da data de novo: ela já mudou depois dele, não há o que desfazer.
    salvarOferta.mockClear();
    acaoDoAviso(0).onClick();
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith('Nada para desfazer: a oferta mudou de novo depois disso.',
      expect.objectContaining({ description: 'Mesas & Receitas (teste)' })), ESPERA);
    expect(salvarOferta).not.toHaveBeenCalled();
  });

  it('data que já passou pede confirmação em vermelho, mesmo sem ninguém com conta', async () => {
    responder({
      ...previaPadrao, oferta_id: vencida.oferta_id, nome: vencida.nome!, group_id: grupo.id,
      data_vencimento: '2026-08-30', vence_em: '2026-08-31T02:59:59.999Z', ja_vencida: true,
      compradores: 23, compradores_sem_acesso_pela_data: 23, vendas_depois_do_vencimento: 4,
      contas_com_acesso_hoje: 0, contas_perdem_agora: 0,
    });
    abrir();
    await abrirCalendario('A Escalada pré-venda 01');
    await clicarDia(30);

    const dialogo = await screen.findByRole('dialog', {}, ESPERA);
    const alerta = within(dialogo).getByRole('alert');
    expect(alerta).toHaveTextContent('O vencimento já passou');
    expect(alerta).toHaveTextContent('23 pessoas que compraram esta oferta ficam sem acesso por ela.');
    expect(within(dialogo).getByText('Vencimento: 31/08/2026 para 30/08/2026.')).toBeInTheDocument();
    expect(within(dialogo).getByText(/4 vendas pagas foram feitas depois do vencimento/)).toBeInTheDocument();
    expect(within(dialogo).getByText('Hoje nenhuma conta tem acesso por esta oferta. A regra vale para quem for liberado depois.')).toBeInTheDocument();
    expect(salvarOferta).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), false);

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(salvarOferta).toHaveBeenCalledWith(vencida.oferta_id,
      { group_id: grupo.id, data_vencimento: '2026-08-30' }, false), ESPERA);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), ESPERA);
  });

  it('mudança que tira o acesso de quem tem hoje: pede confirmação e trava a linha até decidir', async () => {
    responder({ ...previaPadrao, group_id: null, contas_com_acesso_hoje: 2, contas_perdem_agora: 2 });
    abrir();
    await escolherGrupo('A Escalada pré-venda 01', 'Sem grupo');

    const dialogo = await screen.findByRole('dialog', {}, ESPERA);
    expect(within(dialogo).getByText('Grupo de acesso: Organização 2026 para sem grupo.')).toBeInTheDocument();
    expect(within(dialogo).getByText('2 contas perdem agora o grupo que esta oferta dava.')).toBeInTheDocument();
    expect(within(dialogo).getByText('2 contas têm acesso por esta oferta hoje e terão o prazo recalculado.')).toBeInTheDocument();
    expect(salvarOferta).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), false);
    // Com a confirmação aberta, o resto da tela fica escondido para leitor de
    // tela, daí o `hidden`. A linha não aceita outra mudança.
    expect(screen.getByRole('combobox', { name: 'Grupo de acesso de A Escalada pré-venda 01', hidden: true })).toBeDisabled();

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(salvarOferta).toHaveBeenCalledWith(vencida.oferta_id,
      { group_id: null, data_vencimento: '2026-08-31' }, false), ESPERA);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), ESPERA);
  });

  it('cancelar a confirmação não grava e a linha volta ao que estava', async () => {
    responder({ ...previaPadrao, contas_com_acesso_hoje: 3, contas_encurtam: 2, primeiro_corte_em: '2026-12-01T02:59:59.999Z', contas_voltam: 1 });
    abrir();
    await escolherGrupo('Mesas & Receitas (teste)', 'Organização 2026');
    const dialogo = await screen.findByRole('dialog', {}, ESPERA);
    // Encurta e volta: diz as duas coisas.
    expect(within(dialogo).getByText('2 contas passam a ter o acesso encerrado mais cedo, a primeira em 30/11/2026.')).toBeInTheDocument();
    expect(within(dialogo).getByText('1 conta volta a ter acesso por esta oferta.')).toBeInTheDocument();
    const combo = screen.getByRole('combobox', { name: 'Grupo de acesso de Mesas & Receitas (teste)', hidden: true });
    expect(combo).toHaveTextContent('Organização 2026');

    fireEvent.click(within(dialogo).getByRole('button', { name: /Cancelar/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), ESPERA);
    expect(combo).toHaveTextContent('Sem grupo');
    expect(combo).not.toBeDisabled();
    expect(salvarOferta).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), false);
  });

  it('duas prévias que pedem confirmação quase juntas: a segunda não toma o lugar da primeira nem trava a linha', async () => {
    let soltarPreviaA: () => void = () => {};
    const corta = { ...previaPadrao, contas_com_acesso_hoje: 1, contas_perdem_agora: 1 };
    salvarOferta.mockImplementation((id, campos, simular) => (id === base.oferta_id && simular !== false
      ? new Promise((ok) => { soltarPreviaA = () => { void comoOBanco(id, campos, simular, corta).then(ok); }; })
      : comoOBanco(id, campos, simular, corta)));
    abrir();
    await escolherGrupo('Mesas & Receitas (teste)', 'Organização 2026');
    await escolherGrupo('A Escalada pré-venda 01', 'Sem grupo');
    const dialogo = await screen.findByRole('dialog', {}, ESPERA);
    expect(within(dialogo).getByText('A Escalada pré-venda 01')).toBeInTheDocument();

    soltarPreviaA();
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(
      'Outra mudança está esperando confirmação. Termine aquela e faça esta de novo.',
      expect.objectContaining({ description: 'Mesas & Receitas (teste)' })), ESPERA);
    // A confirmação aberta continua a da Escalada, e a outra linha ficou livre.
    expect(within(screen.getByRole('dialog')).getByText('A Escalada pré-venda 01')).toBeInTheDocument();
    const comboA = screen.getByRole('combobox', { name: 'Grupo de acesso de Mesas & Receitas (teste)', hidden: true });
    await waitFor(() => expect(comboA).not.toBeDisabled(), ESPERA);
    expect(comboA).toHaveTextContent('Sem grupo');
    expect(salvarOferta).not.toHaveBeenCalledWith(base.oferta_id, expect.anything(), false);
  });

  it('linha velha (outra tela gravou a oferta): não grava por cima e relê a lista', async () => {
    // Na tela a oferta está sem data, mas no banco já tem vencimento: a prévia
    // de uma troca só de grupo vê a data mudando também.
    salvarOferta.mockResolvedValue({ ...previaPadrao, muda_grupo: true, muda_vencimento: true });
    abrir();
    await escolherGrupo('Mesas & Receitas (teste)', 'Organização 2026');
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(
      'Esta oferta tinha mudado em outra tela. A lista foi atualizada: confira e faça a mudança de novo.',
      expect.anything()), ESPERA);
    expect(salvarOferta).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Grupo de acesso de Mesas & Receitas (teste)' }))
      .not.toBeDisabled(), ESPERA);
  });

  it('oferta que já estava vencida e só muda o grupo, sem ninguém com acesso hoje: grava direto', async () => {
    responder({
      ...previaPadrao, oferta_id: vencida.oferta_id, nome: vencida.nome!, group_id: null,
      data_vencimento: '2026-08-31', vence_em: '2026-09-01T02:59:59.999Z', ja_vencida: true,
      compradores: 23, compradores_sem_acesso_pela_data: 23, contas_com_acesso_hoje: 0, contas_perdem_agora: 0,
    });
    abrir();
    await escolherGrupo('A Escalada pré-venda 01', 'Sem grupo');
    await waitFor(() => expect(salvarOferta).toHaveBeenCalledWith(vencida.oferta_id,
      { group_id: null, data_vencimento: '2026-08-31' }, false), ESPERA);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Grupo removido.', expect.anything()), ESPERA);
  });

  it('prévia indisponível (banco sem a migração): nada grava, avisa e a linha volta', async () => {
    salvarOferta.mockRejectedValue({ code: 'PGRST202', message: 'Could not find the function' });
    abrir();
    await escolherGrupo('Mesas & Receitas (teste)', 'Organização 2026');
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(
      'A gravação de ofertas ainda não está disponível: falta aplicar no banco a atualização das ofertas.',
      expect.objectContaining({ description: 'Mesas & Receitas (teste)' })), ESPERA);
    expect(salvarOferta).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Grupo de acesso de Mesas & Receitas (teste)' }))
      .toHaveTextContent('Sem grupo'), ESPERA);
  });

  it('enquanto grava, a linha mostra o novo valor e trava os campos dela', async () => {
    let soltarGravacao: (p: PreviaDaOferta) => void = () => {};
    salvarOferta.mockImplementation((id, campos, simular) => (simular === false
      ? new Promise((ok) => { soltarGravacao = (p) => { gravarNoCatalogo(id, campos); ok(p); }; })
      : comoOBanco(id, campos, simular, previaPadrao)));
    abrir();
    await escolherGrupo('Mesas & Receitas (teste)', 'Organização 2026');
    const combo = screen.getByRole('combobox', { name: 'Grupo de acesso de Mesas & Receitas (teste)' });
    await waitFor(() => expect(salvarOferta).toHaveBeenCalledTimes(2), ESPERA);
    expect(combo).toBeDisabled();
    expect(combo).toHaveTextContent('Organização 2026');
    expect(screen.getByTitle(/^Vencimento de Mesas & Receitas \(teste\)/)).toBeDisabled();
    expect(screen.getAllByLabelText('Gravando Mesas & Receitas (teste)').length).toBeGreaterThan(0);

    soltarGravacao({ ...previaPadrao, simulado: false, resultado: { direitos_alterados: 1, contas_sincronizadas: 2 } });
    await waitFor(() => expect(combo).not.toBeDisabled(), ESPERA);
    expect(combo).toHaveTextContent('Organização 2026');
    expect(toast.success).toHaveBeenCalledWith('Grupo salvo: Organização 2026. 2 contas tiveram o acesso recalculado.',
      expect.anything());
  });

  it('vendas paradas de volta à fila: o salvo conta quantas e o processador roda depois, sem travar a linha', async () => {
    let soltarProcessador: (p: ResultadoDoProcessamento) => void = () => {};
    processarVendasParadas.mockImplementation(() => new Promise((ok) => { soltarProcessador = ok; }));
    responder({ ...previaPadrao, reenfileiradas: 2 });
    abrir();
    await screen.findByText('Mesas & Receitas (teste)', {}, ESPERA);
    const leituras = vi.mocked(guruAdmin.listarOfertasDoCatalogo).mock.calls.length;
    await escolherGrupo('Mesas & Receitas (teste)', 'Organização 2026');
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(
      'Grupo salvo: Organização 2026. 2 vendas paradas voltaram para a fila.',
      expect.objectContaining({ description: 'Mesas & Receitas (teste)' })), ESPERA);
    expect(acaoDoAviso(0).label).toBe('Desfazer');
    expect(processarVendasParadas).toHaveBeenCalledTimes(1);
    // Depois da gravação de verdade, nunca na prévia.
    expect(salvarOferta.mock.calls.map((c) => c[2])).toEqual([true, false]);
    expect(processarVendasParadas.mock.invocationCallOrder[0])
      .toBeGreaterThan(salvarOferta.mock.invocationCallOrder[1]);

    // O processador ainda não respondeu e a linha já está livre.
    const combo = screen.getByRole('combobox', { name: 'Grupo de acesso de Mesas & Receitas (teste)' });
    await waitFor(() => expect(combo).not.toBeDisabled(), ESPERA);
    expect(combo).toHaveTextContent('Organização 2026');
    expect(screen.queryAllByLabelText('Gravando Mesas & Receitas (teste)')).toHaveLength(0);
    // A gravação terminou (a lista foi relida) sem esperar o lote.
    await waitFor(() => expect(vi.mocked(guruAdmin.listarOfertasDoCatalogo).mock.calls.length)
      .toBeGreaterThan(leituras), ESPERA);

    // A lista de Configurações, Usuários só relê depois que o lote rodou.
    const releituras = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    try {
      soltarProcessador({ ok: true });
      await waitFor(() => expect(chavesRelidas(releituras)).toEqual(expect.arrayContaining([
        '["user-access-groups"]', '["guru-clientes-ofertas"]', '["admin-owners"]', '["admin-all-members"]',
      ])), ESPERA);
    } finally {
      releituras.mockRestore();
    }
    expect(toast.warning).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    expect(processarVendasParadas).toHaveBeenCalledTimes(1);
  });

  it('com confirmação: a caixa fecha sem esperar o processador', async () => {
    processarVendasParadas.mockImplementation(() => new Promise(() => {}));
    responder({
      ...previaPadrao, contas_com_acesso_hoje: 3, contas_encurtam: 2,
      primeiro_corte_em: '2026-12-01T02:59:59.999Z', reenfileiradas: 2,
    });
    abrir();
    await escolherGrupo('Mesas & Receitas (teste)', 'Organização 2026');
    const dialogo = await screen.findByRole('dialog', {}, ESPERA);
    // A prévia não devolve nada para a fila: nada a processar ainda.
    expect(processarVendasParadas).not.toHaveBeenCalled();

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), ESPERA);
    expect(processarVendasParadas).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith(
      'Grupo salvo: Organização 2026. 2 vendas paradas voltaram para a fila.', expect.anything());
  });

  it('uma venda parada de volta: a frase vai no singular', async () => {
    responder({ ...previaPadrao, reenfileiradas: 1 });
    abrir();
    await escolherGrupo('Mesas & Receitas (teste)', 'Organização 2026');
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(
      'Grupo salvo: Organização 2026. 1 venda parada voltou para a fila.', expect.anything()), ESPERA);
    expect(processarVendasParadas).toHaveBeenCalledTimes(1);
  });

  it('nenhuma venda de volta à fila: não chama o processador nem fala em fila', async () => {
    responder({ ...previaPadrao, reenfileiradas: 0 });
    abrir();
    await escolherGrupo('Mesas & Receitas (teste)', 'Organização 2026');
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Grupo salvo: Organização 2026.', expect.anything()), ESPERA);
    await new Promise((ok) => setTimeout(ok, 0));
    expect(processarVendasParadas).not.toHaveBeenCalled();
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it('processador fora do ar: a gravação vale, o salvo sai igual e o aviso diz quando a venda anda', async () => {
    processarVendasParadas.mockResolvedValue({ ok: false, erro: 'O processador de vendas ainda não está publicado.' });
    responder({ ...previaPadrao, reenfileiradas: 2 });
    abrir();
    await escolherGrupo('Mesas & Receitas (teste)', 'Organização 2026');
    // Não promete liberar: a venda só volta a ser conferida.
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(
      'Não foi possível processar agora: as vendas desta oferta serão conferidas de novo quando chegar a próxima venda.',
      { description: 'O processador de vendas ainda não está publicado.' }), ESPERA);
    expect(String(vi.mocked(toast.warning).mock.calls[0][0])).not.toMatch(/liberad/);
    expect(toast.success).toHaveBeenCalledWith(
      'Grupo salvo: Organização 2026. 2 vendas paradas voltaram para a fila.', expect.anything());
    expect(toast.error).not.toHaveBeenCalled();
    // Nada foi desfeito nem gravado de novo: a oferta fica com o grupo novo.
    expect(salvarOferta).toHaveBeenCalledTimes(2);
    expect(catalogo.find((o) => o.oferta_id === base.oferta_id)?.group_id).toBe(grupo.id);
    const combo = screen.getByRole('combobox', { name: 'Grupo de acesso de Mesas & Receitas (teste)' });
    await waitFor(() => expect(combo).not.toBeDisabled(), ESPERA);
    expect(combo).toHaveTextContent('Organização 2026');
    expect(toast.warning).toHaveBeenCalledTimes(1);
  });

  it('processador fora do ar com uma venda de volta: o aviso vai no singular e a lista de usuários não relê', async () => {
    processarVendasParadas.mockResolvedValue({ ok: false, erro: 'Sem conexão com o processador de vendas.' });
    responder({ ...previaPadrao, reenfileiradas: 1 });
    const releituras = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    try {
      abrir();
      await escolherGrupo('Mesas & Receitas (teste)', 'Organização 2026');
      await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(
        'Não foi possível processar agora: a venda desta oferta será conferida de novo quando chegar a próxima venda.',
        { description: 'Sem conexão com o processador de vendas.' }), ESPERA);
      expect(chavesRelidas(releituras)).not.toContain('["admin-owners"]');
      expect(chavesRelidas(releituras)).not.toContain('["admin-all-members"]');
    } finally {
      releituras.mockRestore();
    }
  });

  it('com filtro, a linha gravada não some da tela até mexer no filtro de novo', async () => {
    responder(previaPadrao);
    abrir();
    await screen.findByText('Mesas & Receitas (teste)', {}, ESPERA);
    const situacao = screen.getByTitle('Filtrar pelo vencimento, pelo grupo e pelas vendas');
    fireEvent.keyDown(situacao, { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Sem vencimento' }, ESPERA));
    fireEvent.keyDown(situacao, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByText('A Escalada pré-venda 01')).not.toBeInTheDocument(), ESPERA);

    await abrirCalendario('Mesas & Receitas (teste)');
    fireEvent.click(await screen.findByRole('button', { name: /Hoje/ }, ESPERA));
    await waitFor(() => expect(toast.success).toHaveBeenCalled(), ESPERA);
    // Já não é "sem vencimento", mas continua na tela para não pular.
    expect(screen.getByText('Mesas & Receitas (teste)')).toBeInTheDocument();

    // Trocar o filtro para "Vencida" solta a lista: a oferta, que agora vence
    // hoje, sai, e a Escalada entra.
    fireEvent.keyDown(screen.getByTitle('Filtrar pelo vencimento, pelo grupo e pelas vendas'), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Sem vencimento' }, ESPERA));
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Vencida' }, ESPERA));
    await waitFor(() => expect(screen.queryByText('Mesas & Receitas (teste)')).not.toBeInTheDocument(), ESPERA);
    expect(screen.getByText('A Escalada pré-venda 01')).toBeInTheDocument();
  });

  it('releitura que falha depois de gravar: avisa por cima e não empurra a tabela', async () => {
    responder(previaPadrao);
    abrir();
    await screen.findByText('Mesas & Receitas (teste)', {}, ESPERA);
    vi.mocked(guruAdmin.listarOfertasDoCatalogo).mockRejectedValueOnce(new Error('rede caiu'));
    await escolherGrupo('Mesas & Receitas (teste)', 'Organização 2026');
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Não foi possível atualizar a lista de ofertas.'), ESPERA);
    expect(screen.queryByText('rede caiu')).not.toBeInTheDocument();
    const tabela = screen.getByTitle('Ordenar pela oferta').closest('.rounded-xl')!;
    expect(tabela.previousElementSibling).toBe(screen.getByPlaceholderText('Buscar oferta ou produto...').closest('.grid'));
  });

  it('ordenar pelo título: vencimento no clique, o segundo clique inverte, e a oferta tem menu', async () => {
    catalogo = [
      base, vencida,
      { ...base, oferta_id: 'o-zeta', nome: 'Zeta longe', data_vencimento: '2028-01-10', primeira_venda_paga: '2026-07-01T12:00:00Z' },
      { ...base, oferta_id: 'o-alfa', nome: 'Alfa perto', data_vencimento: '2027-01-10', primeira_venda_paga: '2026-06-01T12:00:00Z' },
    ];
    abrir();
    await screen.findByText('Zeta longe', {}, ESPERA);
    const ordemNaTela = () => screen.getAllByText(/^(Mesas & Receitas \(teste\)|A Escalada pré-venda 01|Zeta longe|Alfa perto)$/, { selector: 'p[title]' })
      .map((e) => e.textContent!.split(' ')[0]);
    // Lançadas por último: pela primeira venda paga.
    expect(ordemNaTela()).toEqual(['Mesas', 'A', 'Zeta', 'Alfa']);

    fireEvent.click(screen.getByTitle('Ordenar pelo vencimento'));
    expect(ordemNaTela()).toEqual(['Alfa', 'Zeta', 'A', 'Mesas']);
    // A coluna dos dias ordena pela mesma data; clicar de novo inverte.
    fireEvent.click(screen.getByTitle('Ordenar pelos dias até vencer'));
    expect(ordemNaTela()).toEqual(['Zeta', 'Alfa', 'A', 'Mesas']);

    fireEvent.keyDown(screen.getByTitle('Ordenar pela oferta'), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Nome de A a Z' }, ESPERA));
    expect(ordemNaTela()).toEqual(['A', 'Alfa', 'Mesas', 'Zeta']);
    // O seletor de ordem é só do celular: no computador quem ordena é o título.
    expect(screen.getByTitle('Ordenar as ofertas').className).toContain('lg:hidden');
  });

  it('a linha mostra o produto numa linha própria e o detalhe na ordem plataforma, vendas e período', async () => {
    abrir();
    await screen.findByText('Mesas & Receitas (teste)', {}, ESPERA);
    expect(screen.getByText('Mesas & Receitas', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText('Guru · 1 venda paga · vendeu em 08/09/26')).toBeInTheDocument();
    expect(screen.getByText('Guru · 23 vendas pagas · vendeu de 25/08/26 a 02/09/26')).toBeInTheDocument();
  });

  it('dias até vencer: número de dias, "Hoje" no último dia e vazio depois de vencida', async () => {
    const hoje = hojeEmSP();
    const [a, m, d] = hoje.split('-').map(Number);
    const emDias = (n: number) => {
      const dt = new Date(Date.UTC(a, m - 1, d + n, 12));
      return dt.toISOString().slice(0, 10);
    };
    catalogo = [
      { ...base, oferta_id: 'o-hoje', nome: 'Vence hoje', data_vencimento: hoje },
      { ...base, oferta_id: 'o-10', nome: 'Vence em dez', data_vencimento: emDias(10) },
      { ...base, oferta_id: 'o-vencida', nome: 'Já venceu', data_vencimento: emDias(-3) },
    ];
    abrir();
    expect(await screen.findByText('Hoje', {}, ESPERA)).toBeInTheDocument();
    expect(screen.getByText('10')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Vence hoje, no fim do dia.' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Vence em 10 dias.' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Vencida em .*: quem comprou esta oferta não tem acesso por ela\.$/ })).toBeInTheDocument();
  });

  it('filtro de situação: só as vencidas', async () => {
    abrir();
    await screen.findByText('Mesas & Receitas (teste)', {}, ESPERA);
    fireEvent.keyDown(screen.getByTitle('Filtrar pelo vencimento, pelo grupo e pelas vendas'), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Vencida' }, ESPERA));
    await waitFor(() => expect(screen.queryByText('Mesas & Receitas (teste)')).not.toBeInTheDocument(), ESPERA);
    expect(screen.getByText('A Escalada pré-venda 01')).toBeInTheDocument();
  });
});

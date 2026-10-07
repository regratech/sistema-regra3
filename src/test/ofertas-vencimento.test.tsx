// Validade das ofertas em dias: Configurações, Grupos de acesso, Ofertas.
//
// Pedido 9 do dono (06/10/2026): a oferta tem VALIDADE EM DIAS contada da
// compra de cada pessoa, e o dia da compra é o primeiro. Com 30 dias, quem
// comprou em 01/10 (a qualquer hora, inclusive 23:50) tem acesso até o fim do
// dia 30/10 e quem comprou em 02/10, até 31/10. A data fixa da oferta, que de
// 15/09 a 06/10/2026 cortava o acesso de todo mundo no mesmo dia, saiu da tela.
//
// Um dia errado aqui é cliente pagante sem acesso (ou com acesso de graça),
// então as contas de dia são testadas no limite do fuso, e a tela é testada no
// ponto que protege o cliente: nada grava sem a prévia do banco, e o que tira
// acesso de quem tem hoje (ou de quem comprou e ainda não tem conta) só grava
// depois da confirmação. O resto grava na hora (pedido do dono em 16/09/2026).
// A gravação que devolve venda parada para a fila chama o processador na
// sequência, porque não há rotina periódica. A falha dele não desfaz a gravação.
import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FunctionsFetchError, FunctionsHttpError, FunctionsRelayError } from '@supabase/supabase-js';
import type { CompradorDaPrevia, OfertaDoCatalogo, PreviaDaOferta, ResultadoDoProcessamento } from '@/lib/guru-admin';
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
/** O grupo que não libera tela nenhuma, como o "Nenhum" do banco. */
const grupoNenhum: GrupoAcesso = {
  id: 'a82a7854-6782-4d91-971f-5f224eb6ef00', slug: 'nenhum', name: 'Nenhum',
  description: '', features: [], is_system: false, is_default: false, sort_order: 2,
};
/** O que `listarGrupos` devolve; cada teste começa só com a Organização 2026. */
let gruposDaLista: GrupoAcesso[] = [grupo];

const base: OfertaDoCatalogo = {
  oferta_id: 'a2b2cbfa', nome: 'Mesas & Receitas  (teste)', produto_id: 'a29ce9f5', produto_nome: 'Mesas & Receitas',
  vendas: 1, ultima_venda: '2026-09-08T17:23:35+00:00', group_id: null, vendas_pagas: 1, origem: 'guru',
  primeira_venda_paga: '2026-09-08T17:26:04+00:00', ultima_venda_paga: '2026-09-08T17:26:04+00:00',
  duracao_dias: null,
};
const comPrazo: OfertaDoCatalogo = {
  ...base, oferta_id: 'o-escalada', nome: 'A Escalada pré-venda 01', produto_nome: 'A Escalada', vendas: 23, vendas_pagas: 23,
  primeira_venda_paga: '2026-08-25T13:00:00+00:00', ultima_venda_paga: '2026-09-02T13:00:00+00:00',
  duracao_dias: 30, group_id: grupo.id,
};
// Oferta com grupo precisa de prazo (07/10/2026): quem testa a troca de grupo
// começa com a Mesas já com prazo, e o pedido do prazo tem os testes dele.
const mesasComPrazo: OfertaDoCatalogo = { ...base, duracao_dias: 60 };
const MESAS = 'Mesas & Receitas (teste)';
const ESCALADA = 'A Escalada pré-venda 01';

let catalogo: OfertaDoCatalogo[] = [base, comPrazo];
const salvarOferta = vi.fn<(id: string, campos: unknown, simular?: boolean) => Promise<PreviaDaOferta>>();
const processarVendasParadas = vi.fn<() => Promise<ResultadoDoProcessamento>>();
/** A lista de quem comprou na confirmação (guru_oferta_compradores_previa). */
const listarCompradoresDaPrevia = vi.fn<(id: string, dias: number | null) => Promise<CompradorDaPrevia[]>>();

vi.mock('@/lib/guru-admin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/guru-admin')>()),
  listarOfertasDoCatalogo: vi.fn(async () => catalogo),
  salvarOferta: (id: string, campos: unknown, simular?: boolean) => salvarOferta(id, campos, simular),
  processarVendasParadas: () => processarVendasParadas(),
  listarCompradoresDaPrevia: (id: string, dias: number | null) => listarCompradoresDaPrevia(id, dias),
}));
vi.mock('@/lib/permissoes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/permissoes')>()),
  listarGrupos: vi.fn(async () => gruposDaLista),
}));

const {
  hojeEmSP, diaNaTela, pedeConfirmacao, cortaQuemComprou, compradoresCortados, ordenarOfertas, ultimoDiaDeAcesso,
  fimDoAcessoDaCompra, lerDiasDeValidade, textoDosDias, validadeEncurta, MAX_DIAS_DE_VALIDADE, grupoSemPrazo, grupoLiberaAlgo,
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
  oferta_id: base.oferta_id, nome: MESAS, produto_nome: 'Mesas & Receitas',
  group_id: grupo.id, duracao_dias: null,
  muda_validade: false, muda_grupo: true, muda_acesso: true,
  contas_encurtam: 0, primeiro_corte_em: null, contas_voltam: 0, compradores: 1,
  compradores_prazo_acabado: 0, contas_com_acesso_hoje: 0, contas_perdem_agora: 0, simulado: true, resultado: null,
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

describe('a validade em dias: as contas', () => {
  it('hoje em Brasília: 02:30 UTC de 01/10 ainda é 30/09', () => {
    expect(hojeEmSP(new Date('2026-10-01T02:30:00Z'))).toBe('2026-09-30');
    expect(hojeEmSP(new Date('2026-10-01T03:00:00Z'))).toBe('2026-10-01');
  });

  it('os exemplos do pedido do dono: o dia da compra é o primeiro e vale o dia de Brasília', () => {
    // 30 dias, compra em 01/10 a qualquer hora: até 30/10.
    expect(ultimoDiaDeAcesso('2026-10-01T03:00:00Z', 30)).toBe('2026-10-30'); // 00:00 de 01/10
    expect(ultimoDiaDeAcesso('2026-10-01T13:00:00Z', 30)).toBe('2026-10-30'); // 10:00 de 01/10
    expect(ultimoDiaDeAcesso('2026-10-02T02:50:00Z', 30)).toBe('2026-10-30'); // 23:50 de 01/10
    // Compra em 02/10: até 31/10.
    expect(ultimoDiaDeAcesso('2026-10-02T15:00:00Z', 30)).toBe('2026-10-31');
    // 1 dia: só o dia da compra. 23:30 de 30/10 em Brasília já é 31/10 em UTC e conta como 30/10.
    expect(ultimoDiaDeAcesso('2026-10-31T02:30:00Z', 1)).toBe('2026-10-30');
    expect(ultimoDiaDeAcesso('2026-10-01T15:00:00Z', 1)).toBe('2026-10-01');
    // A conta antiga (horário da compra + dias) dava 31/10 e 01/11 nesses casos.
    expect(ultimoDiaDeAcesso('2026-10-01T13:00:00Z', 30)).not.toBe('2026-10-31');
  });

  it('o fim do acesso é 23:59:59.999 de Brasília do último dia; sem validade, não vence', () => {
    expect(fimDoAcessoDaCompra('2026-10-01T13:00:00Z', 30)).toBe('2026-10-30T23:59:59.999-03:00');
    expect(new Date(fimDoAcessoDaCompra('2026-10-02T02:50:00Z', 30)!).toISOString()).toBe('2026-10-31T02:59:59.999Z');
    expect(new Date(fimDoAcessoDaCompra(new Date('2026-10-31T02:30:00Z'), 1)!).toISOString()).toBe('2026-10-31T02:59:59.999Z');
    expect(fimDoAcessoDaCompra('2026-10-01T13:00:00Z', null)).toBeNull();
    expect(fimDoAcessoDaCompra('2026-10-01T13:00:00Z', undefined)).toBeNull();
  });

  it('virada de mês, de ano e ano bissexto; um dia sozinho vale como ele mesmo', () => {
    expect(ultimoDiaDeAcesso('2026-12-15', 30)).toBe('2027-01-13');
    expect(ultimoDiaDeAcesso('2028-02-28', 2)).toBe('2028-02-29');
    expect(ultimoDiaDeAcesso('2027-02-28', 2)).toBe('2027-03-01');
    expect(ultimoDiaDeAcesso(new Date('2026-10-01T15:00:00Z'), 365)).toBe('2027-09-30');
    // O teto da tela: 3.650 dias a partir de 01/10/2026 (com os 3 dias 29/02 do caminho).
    expect(ultimoDiaDeAcesso('2026-10-01', MAX_DIAS_DE_VALIDADE)).toBe('2036-09-27');
  });

  it('o campo da validade: vazio é sem prazo; só inteiro de 1 a 3.650', () => {
    expect(lerDiasDeValidade('')).toEqual({ dias: null, erro: null });
    expect(lerDiasDeValidade('  ')).toEqual({ dias: null, erro: null });
    expect(lerDiasDeValidade(' 30 ')).toEqual({ dias: 30, erro: null });
    expect(lerDiasDeValidade('030')).toEqual({ dias: 30, erro: null });
    expect(lerDiasDeValidade('1')).toEqual({ dias: 1, erro: null });
    expect(lerDiasDeValidade('3650')).toEqual({ dias: 3650, erro: null });
    const erro = 'A validade é um número de dias de 1 a 3.650. Deixe vazio para o acesso não vencer.';
    for (const ruim of ['0', '00', '3651', '1,5', '1.5', '-3', 'abc', '30 dias']) {
      expect(lerDiasDeValidade(ruim), ruim).toEqual({ dias: null, erro });
    }
  });

  it('oferta com grupo precisa de prazo; sem grupo, o prazo é livre', () => {
    expect(grupoSemPrazo({ group_id: 'g', duracao_dias: null })).toBe(true);
    expect(grupoSemPrazo({ group_id: 'g', duracao_dias: 30 })).toBe(false);
    expect(grupoSemPrazo({ group_id: null, duracao_dias: null })).toBe(false);
    expect(grupoSemPrazo({ group_id: null, duracao_dias: 30 })).toBe(false);
  });

  it('o grupo que não libera tela nenhuma (o "Nenhum") não pede prazo', () => {
    const grupos = [
      { id: 'nenhum', features: [] as string[] },
      { id: 'org', features: ['eventos', 'meus_dados'] },
    ];
    const libera = (id: string) => grupoLiberaAlgo(grupos, id);
    expect(grupoSemPrazo({ group_id: 'nenhum', duracao_dias: null }, libera)).toBe(false);
    expect(grupoSemPrazo({ group_id: 'org', duracao_dias: null }, libera)).toBe(true);
    // Grupo que ainda não chegou na lista: pede o prazo, o lado seguro.
    expect(grupoSemPrazo({ group_id: 'outro', duracao_dias: null }, libera)).toBe(true);
    expect(grupoLiberaAlgo([{ id: 'x', features: null }], 'x')).toBe(false);
  });

  it('o texto dos dias e quando a validade nova encurta', () => {
    expect(textoDosDias(null)).toBe('sem prazo');
    expect(textoDosDias(1)).toBe('1 dia');
    expect(textoDosDias(30)).toBe('30 dias');
    expect(textoDosDias(1000)).toBe('1.000 dias');
    expect(validadeEncurta(null, 30)).toBe(true); // a primeira validade
    expect(validadeEncurta(30, 20)).toBe(true);
    expect(validadeEncurta(30, 60)).toBe(false);
    expect(validadeEncurta(30, 30)).toBe(false);
    expect(validadeEncurta(30, null)).toBe(false); // tirar o prazo só amplia
    expect(validadeEncurta(null, null)).toBe(false);
  });

  it('ordenar: lançadas por último pela primeira venda paga, vendidas por último e validade', () => {
    const a = { nome: 'A', primeira_venda_paga: '2024-01-10T12:00:00Z', ultima_venda_paga: '2026-09-10T12:00:00Z', duracao_dias: 365 };
    const b = { nome: 'B', primeira_venda_paga: '2026-08-25T12:00:00Z', ultima_venda_paga: '2026-08-26T12:00:00Z', duracao_dias: 30 };
    const c = { nome: 'C', primeira_venda_paga: null, ultima_venda_paga: null, ultima_venda: '2026-09-14T12:00:00Z', duracao_dias: null };
    const d = { nome: 'D', primeira_venda_paga: null, ultima_venda_paga: null, ultima_venda: null, duracao_dias: null };
    const nomes = (l: Array<{ nome: string }>) => l.map((x) => x.nome).join('');
    // Sem venda paga, cai para a última venda qualquer; sem nada, vai para o fim.
    expect(nomes(ordenarOfertas([a, b, c, d], 'lancamento'))).toBe('CBAD');
    expect(nomes(ordenarOfertas([a, b, c, d], 'ultima_venda'))).toBe('CABD');
    // Validade: a mais curta primeiro; sem prazo no fim, pelo nome.
    expect(nomes(ordenarOfertas([a, d, b, c], 'vencimento', '2026-09-15'))).toBe('BACD');
    const um = { nome: 'U', duracao_dias: 1 };
    const empate = { nome: 'E', duracao_dias: 30 };
    expect(nomes(ordenarOfertas([a, d, b, um, empate, c], 'vencimento', '2026-09-15'))).toBe('UBEACD');
    // Invertida: a mais longa primeiro, e sem prazo continua no fim.
    expect(nomes(ordenarOfertas([a, d, b, um, empate, c], 'vencimento', '2026-09-15', { invertida: true }))).toBe('ABEUCD');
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

  it('dias até o vencimento de um vínculo, em dia de calendário: no último dia é 0', () => {
    const fim = '2026-09-30T23:59:59.999-03:00';
    expect(diasDeCalendarioAte(fim, new Date('2026-09-30T13:00:00Z'))).toBe(0);
    expect(diasDeCalendarioAte(fim, new Date('2026-09-30T03:01:00Z'))).toBe(0);
    expect(diasDeCalendarioAte(fim, new Date('2026-09-29T23:00:00Z'))).toBe(1);
    expect(diasDeCalendarioAte(fim, new Date('2026-09-23T15:00:00Z'))).toBe(7);
  });

  it('pede confirmação quando alguém com acesso hoje perde ou encurta, ou quando a validade nova corta quem comprou', () => {
    const p = { ...previaPadrao };
    expect(pedeConfirmacao(p, null)).toBe(false);
    expect(pedeConfirmacao({ ...p, contas_perdem_agora: 1 }, null)).toBe(true);
    expect(pedeConfirmacao({ ...p, contas_encurtam: 1 }, 30)).toBe(true);
    // A primeira validade, sem ninguém com o prazo acabado: grava direto.
    expect(pedeConfirmacao({ ...p, muda_validade: true, duracao_dias: 30, compradores: 5 }, null)).toBe(false);
    // Oferta que volta a valer: só amplia.
    expect(pedeConfirmacao({ ...p, contas_voltam: 3 }, 30)).toBe(false);
    // A primeira validade deixa 3 compradores com o prazo acabado: pede, mesmo sem conta nenhuma.
    expect(pedeConfirmacao({ ...p, muda_validade: true, duracao_dias: 30, compradores_prazo_acabado: 3 }, null)).toBe(true);
    // Diminuir os dias com compradores de prazo acabado: pede.
    expect(pedeConfirmacao({ ...p, muda_validade: true, duracao_dias: 7, compradores_prazo_acabado: 3 }, 30)).toBe(true);
    // Aumentar os dias: os que ainda ficam de fora já estavam. Grava direto.
    expect(pedeConfirmacao({ ...p, muda_validade: true, duracao_dias: 60, compradores_prazo_acabado: 3 }, 30)).toBe(false);
    // Tirar o prazo: só amplia.
    expect(pedeConfirmacao({ ...p, muda_validade: true, duracao_dias: null, compradores_prazo_acabado: 0 }, 30)).toBe(false);
    // A validade não mudou (só o grupo): não é esta mudança que corta.
    expect(pedeConfirmacao({ ...p, muda_validade: false, duracao_dias: 30, compradores_prazo_acabado: 3 }, 30)).toBe(false);
    // A conta que está sem o grupo apesar da compra (tirado à mão) e volta: pede.
    expect(pedeConfirmacao({ ...p, contas_voltam: 1, contas_voltam_sem_vinculo: 1 }, 30)).toBe(true);
    expect(pedeConfirmacao({ ...p, contas_voltam: 1, contas_voltam_sem_vinculo: 0 }, 30)).toBe(false);
  });

  it('só corta quem ESTA mudança deixa de fora: os que já estavam pela validade de antes não contam', () => {
    const p = { ...previaPadrao, muda_validade: true, duracao_dias: 7, duracao_dias_antes: 30 };
    // De 30 para 7 dias: os 23 já estavam de fora pelos 30. Nada novo, grava direto.
    expect(compradoresCortados({ ...p, compradores_prazo_acabado: 23, compradores_prazo_acabado_antes: 23 })).toBe(0);
    expect(cortaQuemComprou({ ...p, compradores_prazo_acabado: 23, compradores_prazo_acabado_antes: 23 }, 30)).toBe(false);
    expect(pedeConfirmacao({ ...p, compradores_prazo_acabado: 23, compradores_prazo_acabado_antes: 23 }, 30)).toBe(false);
    // 3 já estavam e 10 ficam: 7 cortados agora.
    expect(compradoresCortados({ ...p, compradores_prazo_acabado: 10, compradores_prazo_acabado_antes: 3 })).toBe(7);
    expect(pedeConfirmacao({ ...p, compradores_prazo_acabado: 10, compradores_prazo_acabado_antes: 3 }, 30)).toBe(true);
    // Sem a chave (banco que não manda), todos os de depois contam.
    expect(compradoresCortados({ ...p, compradores_prazo_acabado: 10 })).toBe(10);
  });

  it('a validade gravada que o banco informa ganha da que a tela mostra', () => {
    const p = { ...previaPadrao, muda_validade: true, duracao_dias: 40, compradores_prazo_acabado: 2 };
    // Pela tela (30 para 40) aumenta; pelo banco (45 para 40) diminui: vale o banco.
    expect(cortaQuemComprou({ ...p, duracao_dias_antes: 45 }, 30)).toBe(true);
    expect(pedeConfirmacao({ ...p, duracao_dias_antes: 45 }, 30)).toBe(true);
    // null do banco é "sem prazo", não "não informou".
    expect(cortaQuemComprou({ ...p, duracao_dias_antes: null }, 60)).toBe(true);
    // Sem a chave, vale a da tela.
    expect(cortaQuemComprou(p, 30)).toBe(false);
    expect(cortaQuemComprou(p, 60)).toBe(true);
  });

  it('o dia na tela não passa por Date', () => {
    expect(diaNaTela('2026-09-30')).toBe('30/09/2026');
    expect(diaNaTela(null)).toBe('');
  });
});

describe('a gravação da oferta e a venda parada de volta à fila: as funções de guru-admin', () => {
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

  it('a gravação manda os dias (nunca a data) e traz quantas vendas voltaram para a fila, 0 com o banco anterior', async () => {
    banco.rpc.mockResolvedValueOnce({
      data: { ...previaPadrao, duracao_dias: 30, duracao_dias_antes: null, muda_validade: true, simulado: false, reenfileiradas: '3' },
      error: null,
    });
    await expect(salvarDeVerdade(base.oferta_id, { group_id: grupo.id, duracao_dias: 30 }, false))
      .resolves.toMatchObject({ reenfileiradas: 3, simulado: false, duracao_dias: 30, duracao_dias_antes: null, muda_validade: true });
    // Os argumentos exatos da RPC: o banco de antes (p_data_vencimento) responde PGRST202.
    expect(banco.rpc).toHaveBeenCalledWith('guru_oferta_salvar', {
      p_oferta_id: base.oferta_id, p_group_id: grupo.id, p_duracao_dias: 30, p_simular: false,
    });
    // A prévia padrão não tem a chave: é a resposta do banco que não devolve vendas para a fila.
    expect('reenfileiradas' in previaPadrao).toBe(false);
    banco.rpc.mockResolvedValueOnce({ data: { ...previaPadrao, simulado: false }, error: null });
    await expect(salvarDeVerdade(base.oferta_id, { group_id: grupo.id, duracao_dias: null }, false))
      .resolves.toMatchObject({ reenfileiradas: 0 });
    expect(banco.rpc).toHaveBeenLastCalledWith('guru_oferta_salvar', expect.objectContaining({ p_duracao_dias: null }));
    expect(JSON.stringify(banco.rpc.mock.calls)).not.toMatch(/data_vencimento/);
  });

  it('a resposta com os nomes de antes também serve, e os dias em texto viram número', async () => {
    banco.rpc.mockResolvedValueOnce({
      data: {
        oferta_id: comPrazo.oferta_id, muda_vencimento: true, muda_grupo: false, duracao_dias: '30',
        compradores: '7', compradores_sem_acesso_pela_data: '4', contas_com_acesso_hoje: 2,
      },
      error: null,
    });
    const comNomesDeAntes = await salvarDeVerdade(comPrazo.oferta_id, { group_id: grupo.id, duracao_dias: 30 });
    expect(comNomesDeAntes).toMatchObject({
      duracao_dias: 30, muda_validade: true, muda_acesso: true, compradores: 7, compradores_prazo_acabado: 4,
      contas_com_acesso_hoje: 2, simulado: true,
    });
    // Sem a validade de antes na resposta: fica indefinida (a tela usa a dela).
    expect(comNomesDeAntes.duracao_dias_antes).toBeUndefined();
    // Os nomes novos ganham dos de antes.
    banco.rpc.mockResolvedValueOnce({
      data: { muda_validade: false, muda_vencimento: true, compradores_prazo_acabado: 1, compradores_sem_acesso_pela_data: 9, duracao_dias: null },
      error: null,
    });
    await expect(salvarDeVerdade(comPrazo.oferta_id, { group_id: grupo.id, duracao_dias: null }))
      .resolves.toMatchObject({ muda_validade: false, compradores_prazo_acabado: 1, duracao_dias: null });
    // Sem a chave dos dias na resposta, vale a pedida.
    banco.rpc.mockResolvedValueOnce({ data: { muda_validade: true }, error: null });
    const semChaves = await salvarDeVerdade(comPrazo.oferta_id, { group_id: null, duracao_dias: 45 });
    expect(semChaves).toMatchObject({ duracao_dias: 45, contas_voltam_sem_vinculo: 0 });
    // Sem os de antes na resposta: indefinido (a tela conta todos os de depois).
    expect(semChaves.compradores_prazo_acabado_antes).toBeUndefined();
    // As chaves da revisão de 06/10/2026, em texto ou número.
    banco.rpc.mockResolvedValueOnce({
      data: { muda_validade: true, compradores_prazo_acabado: 10, compradores_prazo_acabado_antes: '3', contas_voltam_sem_vinculo: '1' },
      error: null,
    });
    await expect(salvarDeVerdade(comPrazo.oferta_id, { group_id: grupo.id, duracao_dias: 7 }))
      .resolves.toMatchObject({ compradores_prazo_acabado: 10, compradores_prazo_acabado_antes: 3, contas_voltam_sem_vinculo: 1 });
  });

  it('o catálogo traz a validade como número, e null sem ela (banco anterior)', async () => {
    banco.rpc.mockResolvedValueOnce({
      data: [{ ...base, duracao_dias: '30' }, { ...base, oferta_id: 'x', duracao_dias: undefined }, { ...base, oferta_id: 'y', duracao_dias: 0 }],
      error: null,
    });
    const lista = await guruAdminReal.listarOfertasDoCatalogo();
    expect(lista.map((o) => o.duracao_dias)).toEqual([30, null, null]);
  });
});

describe('tabela de ofertas', { timeout: 20_000 }, () => {
  beforeEach(() => {
    catalogo = [base, comPrazo];
    gruposDaLista = [grupo];
    salvarOferta.mockReset();
    processarVendasParadas.mockReset();
    processarVendasParadas.mockResolvedValue({ ok: true });
    listarCompradoresDaPrevia.mockReset();
    listarCompradoresDaPrevia.mockResolvedValue([]);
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
    const c = campos as { group_id: string | null; duracao_dias: number | null };
    const atual = catalogo.find((o) => o.oferta_id === id)!;
    const resposta: PreviaDaOferta = {
      ...previa,
      duracao_dias: c.duracao_dias,
      duracao_dias_antes: atual.duracao_dias ?? null,
      muda_grupo: c.group_id !== (atual.group_id ?? null),
      muda_validade: c.duracao_dias !== (atual.duracao_dias ?? null),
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
  const campoDias = (oferta: string, hidden = false) =>
    screen.getByRole('textbox', { name: `Validade em dias de ${oferta}`, hidden }) as HTMLInputElement;
  /** Digita a validade e sai do campo (ou aperta Enter), como a pessoa faz. */
  const digitarDias = async (oferta: string, valor: string, como: 'sair' | 'Enter' = 'sair') => {
    const campo = await screen.findByRole('textbox', { name: `Validade em dias de ${oferta}` }, ESPERA) as HTMLInputElement;
    act(() => { campo.focus(); });
    fireEvent.change(campo, { target: { value: valor } });
    if (como === 'Enter') fireEvent.keyDown(campo, { key: 'Enter' });
    else act(() => { campo.blur(); });
    return campo;
  };
  const acaoDoAviso = (n: number) =>
    (toast.success.mock.calls[n] as [string, { action: { label: string; onClick: () => void } }])[1].action;
  const ateHoje = (dias: number) => diaNaTela(ultimoDiaDeAcesso(hojeEmSP(), dias));

  it('mostra as ofertas com a validade de cada uma, sem os recados da data', async () => {
    abrir();
    expect(await screen.findByText(MESAS, {}, ESPERA)).toBeInTheDocument();
    expect(screen.getByText(ESCALADA)).toBeInTheDocument();
    // Sem prazo: o campo vazio diz isso. Com prazo: o número e "dias".
    expect(campoDias(MESAS)).toHaveValue('');
    expect(campoDias(MESAS)).toHaveAttribute('placeholder', 'Sem prazo');
    expect(campoDias(ESCALADA)).toHaveValue('30');
    expect(campoDias(ESCALADA).parentElement).toHaveTextContent('dias');
    expect(campoDias(ESCALADA)).toHaveAttribute('inputMode', 'numeric');
    // A data e os recados dela saíram (06/10/2026).
    expect(screen.queryByTitle(/^Vencimento de/)).not.toBeInTheDocument();
    expect(screen.queryByText('Dias até vencer')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Ordenar pelo vencimento')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Vencida|Vence em|Vence hoje|Vendeu depois/ })).not.toBeInTheDocument();
    // O título da coluna ordena e tem o "i" curto.
    expect(screen.getByTitle('Ordenar pela validade')).toHaveTextContent('Validade (dias)');
    fireEvent.click(screen.getByRole('button', { name: 'O que é a validade' }));
    expect(await screen.findByText(
      'Quantos dias o acesso vale, contados a partir da compra de cada pessoa. O dia da compra é o primeiro: com 30 dias, quem comprou em 01/10 tem acesso até o fim do dia 30/10. Vazio é sem prazo.',
      {}, ESPERA)).toBeInTheDocument();
    // Vendidas por último (o padrão): a de teste (vendeu em 08/09) vem antes da Escalada (última venda em 02/09).
    const nomes = screen.getAllByText(/Mesas & Receitas \(teste\)|A Escalada pré-venda 01/, { selector: 'p[title]' }).map((e) => e.textContent);
    expect(nomes[0]).toBe(MESAS);
    expect(screen.getByText('2 de 2 ofertas')).toBeInTheDocument();
    // Sem botão de salvar: a linha grava sozinha (16/09/2026).
    expect(screen.queryByRole('button', { name: /^Salvar/ })).not.toBeInTheDocument();
  });

  it('trocar o grupo grava na hora, depois da prévia, sem confirmação e sem nada entre os filtros e a tabela', async () => {
    catalogo = [mesasComPrazo, comPrazo];
    let soltarGravacao: () => void = () => {};
    salvarOferta.mockImplementation((id, campos, simular) => (simular === false
      ? new Promise((ok) => { soltarGravacao = () => { void comoOBanco(id, campos, simular, previaPadrao).then(ok); }; })
      : comoOBanco(id, campos, simular, previaPadrao)));
    abrir();
    await escolherGrupo(MESAS, 'Organização 2026');
    await waitFor(() => expect(salvarOferta).toHaveBeenCalledTimes(2), ESPERA);
    expect(salvarOferta.mock.calls.map((c) => c[2])).toEqual([true, false]);

    // Enquanto grava: nada nasceu entre a barra de filtros e a tabela.
    const tabela = screen.getByTitle('Ordenar pela oferta').closest('.rounded-xl')!;
    const barra = screen.getByPlaceholderText('Buscar oferta ou produto...').closest('.grid')!;
    expect(tabela.previousElementSibling).toBe(barra);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    soltarGravacao();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Grupo salvo: Organização 2026.',
      expect.objectContaining({ description: MESAS })), ESPERA);
    expect(salvarOferta).toHaveBeenCalledWith(base.oferta_id, { group_id: grupo.id, duracao_dias: 60 }, false);
    expect(tabela.previousElementSibling).toBe(barra);
    expect(screen.getByRole('combobox', { name: `Grupo de acesso de ${MESAS}` })).toHaveTextContent('Organização 2026');
  });

  it('digitar a validade e sair do campo grava só os dias, com o grupo gravado agora, e diz até quando vale', async () => {
    catalogo = [{ ...base, group_id: grupo.id }, comPrazo];
    responder(previaPadrao);
    abrir();
    await digitarDias(MESAS, '30');

    await waitFor(() => expect(salvarOferta).toHaveBeenCalledWith(base.oferta_id,
      { group_id: grupo.id, duracao_dias: 30 }, false), ESPERA);
    // A prévia antes, sempre.
    expect(salvarOferta.mock.calls.map((c) => c[2])).toEqual([true, false]);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(
      `Validade salva: 30 dias. Quem comprar hoje tem acesso até ${ateHoje(30)}.`,
      expect.objectContaining({ description: MESAS })), ESPERA);
    expect(acaoDoAviso(0).label).toBe('Desfazer');
    expect(campoDias(MESAS)).toHaveValue('30');
  });

  it('Enter grava; Esc desfaz o que foi digitado; o mesmo número e letra não gravam nada', async () => {
    responder(previaPadrao);
    abrir();
    await screen.findByText(ESCALADA, {}, ESPERA);

    // Esc: o campo volta ao gravado e nada grava.
    const campo = campoDias(ESCALADA);
    act(() => { campo.focus(); });
    fireEvent.change(campo, { target: { value: '99' } });
    expect(campo).toHaveValue('99');
    fireEvent.keyDown(campo, { key: 'Escape' });
    expect(campo).toHaveValue('30');
    // O mesmo número (com ou sem zero à esquerda): nada a gravar.
    await digitarDias(ESCALADA, '30');
    await digitarDias(ESCALADA, '030');
    // Letra sozinha não apaga o que estava.
    await digitarDias(ESCALADA, 'abc');
    expect(campoDias(ESCALADA)).toHaveValue('30');
    await new Promise((ok) => setTimeout(ok, 0));
    expect(salvarOferta).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();

    await digitarDias(ESCALADA, '45', 'Enter');
    await waitFor(() => expect(salvarOferta).toHaveBeenCalledWith(comPrazo.oferta_id,
      { group_id: grupo.id, duracao_dias: 45 }, false), ESPERA);
  });

  it('colar um número com ponto: os dígitos todos entram, sem corte antes do filtro', async () => {
    responder(previaPadrao);
    abrir();
    const campo = await digitarDias(ESCALADA, '1.000');
    expect(campo).not.toHaveAttribute('maxlength');
    await waitFor(() => expect(salvarOferta).toHaveBeenCalledWith(comPrazo.oferta_id,
      { group_id: grupo.id, duracao_dias: 1000 }, false), ESPERA);
    // Acima do teto: avisa e não grava (nada de cortar para caber).
    salvarOferta.mockClear();
    await digitarDias(MESAS, '99999');
    expect(toast.error).toHaveBeenCalledWith(
      'A validade é um número de dias de 1 a 3.650. Deixe vazio para o acesso não vencer.', { description: MESAS });
    expect(salvarOferta).not.toHaveBeenCalled();
  });

  it('apagar a validade de uma oferta sem grupo tira o prazo', async () => {
    catalogo = [base, { ...comPrazo, group_id: null }];
    responder({ ...previaPadrao, oferta_id: comPrazo.oferta_id, group_id: null });
    abrir();
    await digitarDias(ESCALADA, '');
    await waitFor(() => expect(salvarOferta).toHaveBeenCalledWith(comPrazo.oferta_id,
      { group_id: null, duracao_dias: null }, false), ESPERA);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Validade removida: o acesso por esta oferta não vence.',
      expect.anything()), ESPERA);
    expect(campoDias(ESCALADA)).toHaveValue('');
  });

  it('oferta com grupo precisa de prazo: apagar a validade avisa, não grava e o campo volta', async () => {
    responder({ ...previaPadrao, oferta_id: comPrazo.oferta_id });
    abrir();
    await digitarDias(ESCALADA, '');
    expect(toast.error).toHaveBeenCalledWith(
      'Oferta com grupo precisa de prazo. Para deixar sem prazo, tire o grupo antes.', { description: ESCALADA });
    expect(salvarOferta).not.toHaveBeenCalled();
    expect(campoDias(ESCALADA)).toHaveValue('30');
  });

  it('escolher grupo numa oferta sem prazo pede o prazo, e grupo e prazo gravam juntos', async () => {
    responder(previaPadrao);
    abrir();
    await escolherGrupo(MESAS, 'Organização 2026');
    const dialogo = await screen.findByRole('dialog', {}, ESPERA);
    expect(within(dialogo).getByText('Prazo para o grupo Organização 2026')).toBeInTheDocument();
    expect(within(dialogo).getByText(MESAS)).toBeInTheDocument();
    // Nada grava antes do prazo, e sem prazo o botão fica desligado.
    expect(salvarOferta).not.toHaveBeenCalled();
    const salvar = within(dialogo).getByRole('button', { name: 'Salvar grupo e prazo' });
    expect(salvar).toBeDisabled();
    const campo = within(dialogo).getByRole('textbox', { name: 'Validade em dias' });
    await waitFor(() => expect(campo).toHaveFocus(), ESPERA);

    // Zero não serve: avisa no próprio diálogo.
    fireEvent.change(campo, { target: { value: '0' } });
    expect(within(dialogo).getByText(/A validade é um número de dias de 1 a 3\.650/)).toBeInTheDocument();
    expect(salvar).toBeDisabled();

    fireEvent.change(campo, { target: { value: '30' } });
    expect(within(dialogo).getByText(`Quem comprar hoje tem acesso até ${ateHoje(30)}.`)).toBeInTheDocument();
    fireEvent.keyDown(campo, { key: 'Enter' });
    await waitFor(() => expect(salvarOferta).toHaveBeenCalledWith(base.oferta_id,
      { group_id: grupo.id, duracao_dias: 30 }, false), ESPERA);
    expect(salvarOferta.mock.calls.map((c) => c[2])).toEqual([true, false]);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(
      `Validade salva: 30 dias. Quem comprar hoje tem acesso até ${ateHoje(30)}. Grupo salvo: Organização 2026.`,
      expect.objectContaining({ description: MESAS })), ESPERA);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('o grupo "Nenhum" (sem telas) numa oferta sem prazo grava direto, sem pedir prazo nem marcar em vermelho', async () => {
    gruposDaLista = [grupo, grupoNenhum];
    responder(previaPadrao);
    abrir();
    await escolherGrupo(MESAS, 'Nenhum');
    await waitFor(() => expect(salvarOferta).toHaveBeenCalledWith(base.oferta_id,
      { group_id: grupoNenhum.id, duracao_dias: null }, false), ESPERA);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Grupo salvo: Nenhum.',
      expect.objectContaining({ description: MESAS })), ESPERA);
    // Sem prazo e sem o vermelho do "Falta o prazo".
    await waitFor(() => expect(campoDias(MESAS)).toHaveAttribute('placeholder', 'Sem prazo'), ESPERA);
    expect(campoDias(MESAS)).not.toHaveAttribute('aria-invalid');
  });

  it('cancelar o pedido do prazo não grava nada e a oferta continua sem grupo', async () => {
    responder(previaPadrao);
    abrir();
    await escolherGrupo(MESAS, 'Organização 2026');
    const dialogo = await screen.findByRole('dialog', {}, ESPERA);
    fireEvent.change(within(dialogo).getByRole('textbox', { name: 'Validade em dias' }), { target: { value: '30' } });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), ESPERA);
    expect(salvarOferta).not.toHaveBeenCalled();
    expect(screen.getByRole('combobox', { name: `Grupo de acesso de ${MESAS}` })).toHaveTextContent('Sem grupo');
    expect(campoDias(MESAS)).toHaveValue('');
  });

  it('oferta antiga com grupo e sem prazo: o campo pede o prazo em vermelho, e o Desfazer não volta a ficar sem', async () => {
    catalogo = [{ ...base, group_id: grupo.id }, comPrazo];
    responder(previaPadrao);
    abrir();
    await screen.findByText(MESAS, {}, ESPERA);
    expect(campoDias(MESAS)).toHaveAttribute('placeholder', 'Falta o prazo');
    expect(campoDias(MESAS)).toHaveAttribute('aria-invalid', 'true');
    expect(campoDias(ESCALADA)).not.toHaveAttribute('aria-invalid');

    await digitarDias(MESAS, '30');
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1), ESPERA);
    await waitFor(() => expect(campoDias(MESAS)).not.toHaveAttribute('aria-invalid'), ESPERA);

    // Desfazer deixaria a oferta com grupo e sem prazo: avisa e não grava.
    salvarOferta.mockClear();
    acaoDoAviso(0).onClick();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(
      'Oferta com grupo precisa de prazo. Para deixar sem prazo, tire o grupo antes.',
      expect.objectContaining({ description: MESAS })), ESPERA);
    expect(salvarOferta).not.toHaveBeenCalled();
    expect(campoDias(MESAS)).toHaveValue('30');
  });

  it('zero ou acima de 3.650 dias: avisa, não grava e o campo volta ao gravado', async () => {
    responder(previaPadrao);
    abrir();
    for (const ruim of ['0', '3651']) {
      await digitarDias(ESCALADA, ruim);
      expect(campoDias(ESCALADA)).toHaveValue('30');
    }
    expect(toast.error).toHaveBeenCalledTimes(2);
    expect(toast.error).toHaveBeenCalledWith(
      'A validade é um número de dias de 1 a 3.650. Deixe vazio para o acesso não vencer.', { description: ESCALADA });
    expect(salvarOferta).not.toHaveBeenCalled();
  });

  it('o Desfazer volta só o campo daquela mudança e não apaga o que veio depois', async () => {
    catalogo = [mesasComPrazo, comPrazo];
    responder(previaPadrao);
    abrir();
    // 1) troca a validade (60 para 30); 2) põe o grupo.
    await digitarDias(MESAS, '30');
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1), ESPERA);
    await escolherGrupo(MESAS, 'Organização 2026');
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(2), ESPERA);

    // Desfazer a VALIDADE mantém o grupo novo.
    salvarOferta.mockClear();
    acaoDoAviso(0).onClick();
    await waitFor(() => expect(salvarOferta).toHaveBeenCalledWith(base.oferta_id,
      { group_id: grupo.id, duracao_dias: 60 }, false), ESPERA);
    await waitFor(() => expect(campoDias(MESAS)).toHaveValue('60'), ESPERA);

    // O aviso da validade de novo: ela já mudou depois dele, não há o que desfazer.
    salvarOferta.mockClear();
    acaoDoAviso(0).onClick();
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith('Nada para desfazer: a oferta mudou de novo depois disso.',
      expect.objectContaining({ description: MESAS })), ESPERA);
    expect(salvarOferta).not.toHaveBeenCalled();
  });

  it('validade mais curta sem ninguém novo de prazo acabado (os 23 já estavam de fora pelos 30 dias): grava direto', async () => {
    // A Escalada vendeu de 25/08 a 02/09: com 30 dias, em 06/10 os 23 já
    // estavam de fora. Ir para 7 dias não corta ninguém novo.
    responder({
      ...previaPadrao, oferta_id: comPrazo.oferta_id, nome: ESCALADA, group_id: grupo.id,
      compradores: 23, compradores_prazo_acabado: 23, compradores_prazo_acabado_antes: 23,
      contas_com_acesso_hoje: 0, contas_perdem_agora: 0,
    });
    abrir();
    await digitarDias(ESCALADA, '7');
    await waitFor(() => expect(salvarOferta).toHaveBeenCalledWith(comPrazo.oferta_id,
      { group_id: grupo.id, duracao_dias: 7 }, false), ESPERA);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('validade mais curta que deixa compradores sem acesso pede confirmação em vermelho, mesmo sem ninguém com conta', async () => {
    responder({
      ...previaPadrao, oferta_id: comPrazo.oferta_id, nome: ESCALADA, group_id: grupo.id,
      compradores: 23, compradores_prazo_acabado: 10, compradores_prazo_acabado_antes: 3,
      contas_com_acesso_hoje: 0, contas_perdem_agora: 0,
    });
    // Ana comprou em 05/10 (7 dias: até 11/10). Bia comprou em 15/09: pelos 30
    // dias de agora ainda vale, pelos 7 não (ESTA mudança a corta). Caio já
    // estava de fora pelos 30. Os dois últimos ficam em branco.
    listarCompradoresDaPrevia.mockResolvedValue([
      { chave: 'ana@exemplo.com', nome: 'Ana Souza', email: 'ana@exemplo.com', compra_em: '2026-10-05T15:00:00Z', fim: '2026-10-12T02:59:59.999Z', vale: true, vale_antes: true },
      { chave: 'bia@exemplo.com', nome: null, email: 'bia@exemplo.com', compra_em: '2026-09-15T12:00:00Z', fim: '2026-09-22T02:59:59.999Z', vale: false, vale_antes: true },
      { chave: 'caio@exemplo.com', nome: 'Caio', email: 'caio@exemplo.com', compra_em: '2026-08-01T12:00:00Z', fim: '2026-08-08T02:59:59.999Z', vale: false, vale_antes: false },
    ]);
    abrir();
    await digitarDias(ESCALADA, '7');

    const dialogo = await screen.findByRole('dialog', {}, ESPERA);
    expect(within(dialogo).getByText('Validade: 30 dias para 7 dias')).toBeInTheDocument();
    // A lista pedida ao banco com a validade nova, em vez do texto de antes.
    expect(listarCompradoresDaPrevia).toHaveBeenCalledWith(comPrazo.oferta_id, 7);
    const tabela = await within(dialogo).findByRole('table', { name: 'Quem comprou e até quando tem acesso' }, ESPERA);
    const celulas = within(tabela).getAllByRole('row').slice(1).map((l) => within(l).getAllByRole('cell').map((c) => c.textContent));
    expect(celulas).toEqual([
      ['Ana Souzaana@exemplo.com', '05/10/2026', '11/10/2026'],
      ['bia@exemplo.com', '15/09/2026', ''],
      ['Caiocaio@exemplo.com', '01/08/2026', ''],
    ]);
    // No vermelho só quem ESTA mudança corta, contado pela lista (a Bia); o
    // Caio já estava de fora. Sem a lista seria o número do banco (10 - 3).
    expect(within(dialogo).getByText('1 pessoa fica sem acesso: o prazo já acabou.')).toHaveClass('text-destructive');
    expect(within(dialogo).queryByText(/contando o dia da compra|Nenhum e-mail|nenhuma conta tem acesso/)).not.toBeInTheDocument();
    expect(salvarOferta).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), false);
    // Enquanto espera a decisão, o campo mostra o novo e fica travado.
    expect(campoDias(ESCALADA, true)).toHaveValue('7');
    expect(campoDias(ESCALADA, true)).toBeDisabled();

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(salvarOferta).toHaveBeenCalledWith(comPrazo.oferta_id,
      { group_id: grupo.id, duracao_dias: 7 }, false), ESPERA);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), ESPERA);
  });

  it('a primeira validade numa oferta antiga com grupo e sem prazo também pede confirmação quando corta quem comprou', async () => {
    catalogo = [{ ...base, group_id: grupo.id }, comPrazo];
    responder({ ...previaPadrao, compradores: 4, compradores_prazo_acabado: 1, contas_perdem_agora: 1, contas_com_acesso_hoje: 1 });
    abrir();
    await digitarDias(MESAS, '30');
    const dialogo = await screen.findByRole('dialog', {}, ESPERA);
    expect(within(dialogo).getByText('1 pessoa fica sem acesso: o prazo já acabou.')).toHaveClass('text-destructive');
    expect(within(dialogo).getByText('1 conta perde o acesso agora.')).toHaveClass('text-destructive');
    expect(within(dialogo).getByText('Validade: sem prazo para 30 dias')).toBeInTheDocument();
  });

  it('sem grupo ninguém tem acesso: a coluna fica em branco e uma linha curta diz por quê', async () => {
    catalogo = [mesasComPrazo, comPrazo];
    responder({ ...previaPadrao, group_id: null, contas_com_acesso_hoje: 1, contas_perdem_agora: 1, compradores: 1 });
    listarCompradoresDaPrevia.mockResolvedValue([
      { chave: 'ana@exemplo.com', nome: 'Ana Souza', email: null, compra_em: '2026-10-05T15:00:00Z', fim: '2026-12-03T02:59:59.999Z', vale: true, vale_antes: true },
    ]);
    abrir();
    await digitarDias(MESAS, '30');
    const dialogo = await screen.findByRole('dialog', {}, ESPERA);
    const tabela = await within(dialogo).findByRole('table', {}, ESPERA);
    expect(within(within(tabela).getAllByRole('row')[1]).getAllByRole('cell').map((c) => c.textContent))
      .toEqual(['Ana Souza', '05/10/2026', '']);
    expect(within(dialogo).getByText('Sem grupo, ninguém tem acesso por esta oferta.')).toBeInTheDocument();
    // Sem grupo não há prazo a cortar: nada de "fica sem acesso pelo prazo".
    expect(within(dialogo).queryByText(/sem acesso: o prazo já acabou/)).not.toBeInTheDocument();
    expect(within(dialogo).getByText('1 conta perde o acesso agora.')).toHaveClass('text-destructive');
  });

  it('trocar de um grupo para outro: quem tinha acesso sai do grupo de antes, em âmbar, e a coluna mostra as datas', async () => {
    const outro: GrupoAcesso = { ...grupo, id: 'g-outro', slug: 'outro', name: 'Calendário teste', sort_order: 3 };
    gruposDaLista = [grupo, outro];
    responder({ ...previaPadrao, oferta_id: comPrazo.oferta_id, nome: ESCALADA, group_id: outro.id, contas_com_acesso_hoje: 1, contas_perdem_agora: 1 });
    listarCompradoresDaPrevia.mockResolvedValue([
      { chave: 'ana@exemplo.com', nome: 'Ana Souza', email: null, compra_em: '2026-10-05T15:00:00Z', fim: '2026-11-04T02:59:59.999Z', vale: true, vale_antes: true },
    ]);
    abrir();
    await escolherGrupo(ESCALADA, 'Calendário teste');
    const dialogo = await screen.findByRole('dialog', {}, ESPERA);
    expect(within(dialogo).getByText('Grupo: Organização 2026 para Calendário teste')).toBeInTheDocument();
    expect(within(dialogo).getByText('1 conta sai do grupo Organização 2026 agora.')).toHaveClass('text-warning');
    expect(within(dialogo).queryByText(/perde o acesso agora/)).not.toBeInTheDocument();
    const tabela = await within(dialogo).findByRole('table', {}, ESPERA);
    expect(within(within(tabela).getAllByRole('row')[1]).getAllByRole('cell').map((c) => c.textContent))
      .toEqual(['Ana Souza', '05/10/2026', '03/11/2026']);
  });

  it('o Confirmar espera a lista carregar; leitura que falha fica no número e libera; ninguém comprou', async () => {
    catalogo = [mesasComPrazo, comPrazo];
    responder({ ...previaPadrao, contas_com_acesso_hoje: 1, contas_perdem_agora: 1, compradores: 2 });
    let soltar: (l: CompradorDaPrevia[]) => void = () => {};
    listarCompradoresDaPrevia.mockImplementation(() => new Promise((ok) => { soltar = ok; }));
    abrir();
    await digitarDias(MESAS, '');
    let dialogo = await screen.findByRole('dialog', {}, ESPERA);
    expect(listarCompradoresDaPrevia).toHaveBeenCalledWith(base.oferta_id, null);
    expect(within(dialogo).getByText('Carregando quem comprou…')).toBeInTheDocument();
    expect(within(dialogo).getByRole('button', { name: 'Confirmar' })).toBeDisabled();
    act(() => { soltar([{ chave: 'ana@exemplo.com', nome: 'Ana Souza', email: null, compra_em: '2026-10-05T15:00:00Z', fim: null, vale: true, vale_antes: true }]); });
    await within(dialogo).findByRole('table', {}, ESPERA);
    expect(within(dialogo).getByRole('button', { name: 'Confirmar' })).not.toBeDisabled();
    fireEvent.click(within(dialogo).getByRole('button', { name: /Cancelar/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), ESPERA);

    listarCompradoresDaPrevia.mockRejectedValue(new Error('rede'));
    await digitarDias(MESAS, '');
    dialogo = await screen.findByRole('dialog', {}, ESPERA);
    expect(await within(dialogo).findByText('2 pessoas compraram esta oferta.', {}, ESPERA)).toBeInTheDocument();
    fireEvent.click(within(dialogo).getByRole('button', { name: /Cancelar/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), ESPERA);

    listarCompradoresDaPrevia.mockClear();
    responder({ ...previaPadrao, contas_com_acesso_hoje: 1, contas_perdem_agora: 1, compradores: 0 });
    await digitarDias(MESAS, '');
    dialogo = await screen.findByRole('dialog', {}, ESPERA);
    expect(within(dialogo).getByText('Ninguém comprou esta oferta ainda.')).toBeInTheDocument();
    expect(listarCompradoresDaPrevia).not.toHaveBeenCalled();
  });

  it('aumentar a validade não pede confirmação, mesmo com compradores que continuam de fora', async () => {
    responder({
      ...previaPadrao, oferta_id: comPrazo.oferta_id, nome: ESCALADA,
      compradores: 23, compradores_prazo_acabado: 5, contas_com_acesso_hoje: 0, contas_voltam: 0,
    });
    abrir();
    await digitarDias(ESCALADA, '60');
    await waitFor(() => expect(salvarOferta).toHaveBeenCalledWith(comPrazo.oferta_id,
      { group_id: grupo.id, duracao_dias: 60 }, false), ESPERA);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(
      `Validade salva: 60 dias. Quem comprar hoje tem acesso até ${ateHoje(60)}.`, expect.anything()), ESPERA);
  });

  it('mudança que tira o acesso de quem tem hoje: pede confirmação e trava a linha até decidir', async () => {
    responder({ ...previaPadrao, group_id: null, contas_com_acesso_hoje: 2, contas_perdem_agora: 2 });
    abrir();
    await escolherGrupo(ESCALADA, 'Sem grupo');

    const dialogo = await screen.findByRole('dialog', {}, ESPERA);
    expect(within(dialogo).getByText('Grupo: Organização 2026 para sem grupo')).toBeInTheDocument();
    expect(within(dialogo).getByText('2 contas perdem o acesso agora.')).toBeInTheDocument();
    // A validade não muda: ninguém fica de fora pelo prazo.
    expect(within(dialogo).queryByText(/sem acesso: o prazo já acabou/)).not.toBeInTheDocument();
    expect(salvarOferta).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), false);
    // Com a confirmação aberta, o resto da tela fica escondido para leitor de
    // tela, daí o `hidden`. A linha não aceita outra mudança.
    expect(screen.getByRole('combobox', { name: `Grupo de acesso de ${ESCALADA}`, hidden: true })).toBeDisabled();
    expect(campoDias(ESCALADA, true)).toBeDisabled();

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(salvarOferta).toHaveBeenCalledWith(comPrazo.oferta_id,
      { group_id: null, duracao_dias: 30 }, false), ESPERA);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), ESPERA);
  });

  it('mudança que devolve o grupo a uma conta que está sem ele apesar da compra: pede confirmação e diz por quê', async () => {
    responder({
      ...previaPadrao, oferta_id: comPrazo.oferta_id, nome: ESCALADA, group_id: grupo.id,
      contas_com_acesso_hoje: 1, contas_voltam: 1, contas_voltam_sem_vinculo: 1,
    });
    abrir();
    await digitarDias(ESCALADA, '60');
    const dialogo = await screen.findByRole('dialog', {}, ESPERA);
    // A conta sem vínculo também está em contas_voltam: aparece uma vez só, no
    // aviso dela, e não de novo no verde.
    expect(within(dialogo).queryByText('1 conta volta a ter acesso.')).not.toBeInTheDocument();
    expect(within(dialogo).getByText('1 conta sem o grupo hoje volta a ter acesso.')).toHaveClass('text-warning');
    expect(within(dialogo).queryByText(/sem acesso: o prazo já acabou/)).not.toBeInTheDocument();
    expect(salvarOferta).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), false);
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(salvarOferta).toHaveBeenCalledWith(comPrazo.oferta_id,
      { group_id: grupo.id, duracao_dias: 60 }, false), ESPERA);
  });

  it('contas que voltam com e sem vínculo: o verde conta só as que tinham vínculo', async () => {
    responder({
      ...previaPadrao, oferta_id: comPrazo.oferta_id, nome: ESCALADA, group_id: grupo.id,
      contas_com_acesso_hoje: 1, contas_voltam: 3, contas_voltam_sem_vinculo: 1,
    });
    abrir();
    await digitarDias(ESCALADA, '60');
    const dialogo = await screen.findByRole('dialog', {}, ESPERA);
    expect(within(dialogo).getByText('2 contas voltam a ter acesso.')).toHaveClass('text-success');
    expect(within(dialogo).getByText('1 conta sem o grupo hoje volta a ter acesso.')).toBeInTheDocument();
  });

  it('cancelar a confirmação não grava e a linha volta ao que estava', async () => {
    catalogo = [mesasComPrazo, comPrazo];
    responder({ ...previaPadrao, contas_com_acesso_hoje: 3, contas_encurtam: 2, primeiro_corte_em: '2026-12-01T02:59:59.999Z', contas_voltam: 1 });
    abrir();
    await escolherGrupo(MESAS, 'Organização 2026');
    const dialogo = await screen.findByRole('dialog', {}, ESPERA);
    // Encurta e volta: diz as duas coisas.
    expect(within(dialogo).getByText('2 contas passam a vencer mais cedo.')).toHaveClass('text-warning');
    expect(within(dialogo).getByText('1 conta volta a ter acesso.')).toBeInTheDocument();
    const combo = screen.getByRole('combobox', { name: `Grupo de acesso de ${MESAS}`, hidden: true });
    expect(combo).toHaveTextContent('Organização 2026');

    fireEvent.click(within(dialogo).getByRole('button', { name: /Cancelar/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), ESPERA);
    expect(combo).toHaveTextContent('Sem grupo');
    expect(combo).not.toBeDisabled();
    expect(salvarOferta).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), false);
  });

  it('cancelar a confirmação de uma validade: o campo volta ao gravado', async () => {
    responder({ ...previaPadrao, oferta_id: comPrazo.oferta_id, contas_com_acesso_hoje: 3, contas_encurtam: 3 });
    abrir();
    await digitarDias(ESCALADA, '10');
    const dialogo = await screen.findByRole('dialog', {}, ESPERA);
    expect(within(dialogo).getByText('3 contas passam a vencer mais cedo.')).toBeInTheDocument();
    fireEvent.click(within(dialogo).getByRole('button', { name: /Cancelar/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), ESPERA);
    expect(campoDias(ESCALADA)).toHaveValue('30');
    expect(campoDias(ESCALADA)).not.toBeDisabled();
    expect(salvarOferta).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), false);
  });

  it('duas prévias que pedem confirmação quase juntas: a segunda não toma o lugar da primeira nem trava a linha', async () => {
    catalogo = [mesasComPrazo, comPrazo];
    let soltarPreviaA: () => void = () => {};
    const corta = { ...previaPadrao, contas_com_acesso_hoje: 1, contas_perdem_agora: 1 };
    salvarOferta.mockImplementation((id, campos, simular) => (id === base.oferta_id && simular !== false
      ? new Promise((ok) => { soltarPreviaA = () => { void comoOBanco(id, campos, simular, corta).then(ok); }; })
      : comoOBanco(id, campos, simular, corta)));
    abrir();
    await escolherGrupo(MESAS, 'Organização 2026');
    await escolherGrupo(ESCALADA, 'Sem grupo');
    const dialogo = await screen.findByRole('dialog', {}, ESPERA);
    expect(within(dialogo).getByText(ESCALADA)).toBeInTheDocument();

    soltarPreviaA();
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(
      'Outra mudança está esperando confirmação. Termine aquela e faça esta de novo.',
      expect.objectContaining({ description: MESAS })), ESPERA);
    // A confirmação aberta continua a da Escalada, e a outra linha ficou livre.
    expect(within(screen.getByRole('dialog')).getByText(ESCALADA)).toBeInTheDocument();
    const comboA = screen.getByRole('combobox', { name: `Grupo de acesso de ${MESAS}`, hidden: true });
    await waitFor(() => expect(comboA).not.toBeDisabled(), ESPERA);
    expect(comboA).toHaveTextContent('Sem grupo');
    expect(salvarOferta).not.toHaveBeenCalledWith(base.oferta_id, expect.anything(), false);
  });

  it('linha velha (outra tela gravou a oferta): não grava por cima e relê a lista', async () => {
    catalogo = [mesasComPrazo, comPrazo];
    // Na tela a oferta está sem prazo, mas no banco já tem validade: a prévia de
    // uma troca só de grupo vê os dias mudando também.
    salvarOferta.mockResolvedValue({ ...previaPadrao, muda_grupo: true, muda_validade: true });
    abrir();
    await escolherGrupo(MESAS, 'Organização 2026');
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(
      'Esta oferta tinha mudado em outra tela. A lista foi atualizada: confira e faça a mudança de novo.',
      expect.anything()), ESPERA);
    expect(salvarOferta).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('combobox', { name: `Grupo de acesso de ${MESAS}` }))
      .not.toBeDisabled(), ESPERA);
  });

  it('linha velha pela validade: o banco já tem outros dias e a tela não grava por cima', async () => {
    // A tela mostra 30 dias; outra tela gravou 45. Digitar 40 muda a validade
    // nos dois casos, mas o banco diz que a de agora é 45.
    salvarOferta.mockResolvedValue({
      ...previaPadrao, oferta_id: comPrazo.oferta_id, muda_grupo: false, muda_validade: true,
      duracao_dias: 40, duracao_dias_antes: 45,
    });
    abrir();
    await digitarDias(ESCALADA, '40');
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(
      'Esta oferta tinha mudado em outra tela. A lista foi atualizada: confira e faça a mudança de novo.',
      expect.objectContaining({ description: ESCALADA })), ESPERA);
    expect(salvarOferta).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(campoDias(ESCALADA)).not.toBeDisabled(), ESPERA);
  });

  it('oferta com compradores de prazo acabado que só muda o grupo, sem ninguém com acesso hoje: grava direto', async () => {
    responder({
      ...previaPadrao, oferta_id: comPrazo.oferta_id, nome: ESCALADA, group_id: null,
      compradores: 23, compradores_prazo_acabado: 23, contas_com_acesso_hoje: 0, contas_perdem_agora: 0,
    });
    abrir();
    await escolherGrupo(ESCALADA, 'Sem grupo');
    await waitFor(() => expect(salvarOferta).toHaveBeenCalledWith(comPrazo.oferta_id,
      { group_id: null, duracao_dias: 30 }, false), ESPERA);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Grupo removido.', expect.anything()), ESPERA);
  });

  it('na confirmação de outra mudança, os compradores de prazo acabado aparecem sem vermelho', async () => {
    responder({
      ...previaPadrao, oferta_id: comPrazo.oferta_id, nome: ESCALADA, group_id: null,
      compradores: 23, compradores_prazo_acabado: 20, contas_com_acesso_hoje: 3, contas_perdem_agora: 3,
    });
    abrir();
    await escolherGrupo(ESCALADA, 'Sem grupo');
    const dialogo = await screen.findByRole('dialog', {}, ESPERA);
    // Os 20 de prazo acabado já estavam de fora: nada em vermelho por eles.
    expect(within(dialogo).queryByText(/sem acesso: o prazo já acabou/)).not.toBeInTheDocument();
    expect(within(dialogo).getByText('3 contas perdem o acesso agora.')).toBeInTheDocument();
    // A lista vazia (dublê) cai no número de compradores.
    expect(within(dialogo).getByText('23 pessoas compraram esta oferta.')).toBeInTheDocument();
  });

  it('prévia indisponível (banco sem a migração): nada grava, avisa e a linha volta', async () => {
    salvarOferta.mockRejectedValue({ code: 'PGRST202', message: 'Could not find the function' });
    abrir();
    await digitarDias(MESAS, '30');
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(
      'A gravação de ofertas ainda não está disponível: falta aplicar no banco a atualização das ofertas.',
      expect.objectContaining({ description: MESAS })), ESPERA);
    expect(salvarOferta).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(campoDias(MESAS)).toHaveValue(''), ESPERA);
    expect(campoDias(MESAS)).not.toBeDisabled();
  });

  it('enquanto grava, a linha mostra o novo valor e trava os campos dela', async () => {
    catalogo = [mesasComPrazo, comPrazo];
    let soltarGravacao: (p: PreviaDaOferta) => void = () => {};
    salvarOferta.mockImplementation((id, campos, simular) => (simular === false
      ? new Promise((ok) => { soltarGravacao = (p) => { gravarNoCatalogo(id, campos); ok(p); }; })
      : comoOBanco(id, campos, simular, previaPadrao)));
    abrir();
    await escolherGrupo(MESAS, 'Organização 2026');
    const combo = screen.getByRole('combobox', { name: `Grupo de acesso de ${MESAS}` });
    await waitFor(() => expect(salvarOferta).toHaveBeenCalledTimes(2), ESPERA);
    expect(combo).toBeDisabled();
    expect(combo).toHaveTextContent('Organização 2026');
    expect(campoDias(MESAS)).toBeDisabled();
    expect(screen.getAllByLabelText(`Gravando ${MESAS}`).length).toBeGreaterThan(0);

    soltarGravacao({ ...previaPadrao, simulado: false, resultado: { direitos_alterados: 1, contas_sincronizadas: 2 } });
    await waitFor(() => expect(combo).not.toBeDisabled(), ESPERA);
    expect(combo).toHaveTextContent('Organização 2026');
    expect(toast.success).toHaveBeenCalledWith('Grupo salvo: Organização 2026. 2 contas tiveram o acesso recalculado.',
      expect.anything());
  });

  it('vendas paradas de volta à fila: o salvo conta quantas e o processador roda depois, sem travar a linha', async () => {
    catalogo = [mesasComPrazo, comPrazo];
    let soltarProcessador: (p: ResultadoDoProcessamento) => void = () => {};
    processarVendasParadas.mockImplementation(() => new Promise((ok) => { soltarProcessador = ok; }));
    responder({ ...previaPadrao, reenfileiradas: 2 });
    abrir();
    await screen.findByText(MESAS, {}, ESPERA);
    const leituras = vi.mocked(guruAdmin.listarOfertasDoCatalogo).mock.calls.length;
    await escolherGrupo(MESAS, 'Organização 2026');
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(
      'Grupo salvo: Organização 2026. 2 vendas paradas voltaram para a fila.',
      expect.objectContaining({ description: MESAS })), ESPERA);
    expect(acaoDoAviso(0).label).toBe('Desfazer');
    expect(processarVendasParadas).toHaveBeenCalledTimes(1);
    // Depois da gravação de verdade, nunca na prévia.
    expect(salvarOferta.mock.calls.map((c) => c[2])).toEqual([true, false]);
    expect(processarVendasParadas.mock.invocationCallOrder[0])
      .toBeGreaterThan(salvarOferta.mock.invocationCallOrder[1]);

    // O processador ainda não respondeu e a linha já está livre.
    const combo = screen.getByRole('combobox', { name: `Grupo de acesso de ${MESAS}` });
    await waitFor(() => expect(combo).not.toBeDisabled(), ESPERA);
    expect(combo).toHaveTextContent('Organização 2026');
    expect(screen.queryAllByLabelText(`Gravando ${MESAS}`)).toHaveLength(0);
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
    catalogo = [mesasComPrazo, comPrazo];
    processarVendasParadas.mockImplementation(() => new Promise(() => {}));
    responder({
      ...previaPadrao, contas_com_acesso_hoje: 3, contas_encurtam: 2,
      primeiro_corte_em: '2026-12-01T02:59:59.999Z', reenfileiradas: 2,
    });
    abrir();
    await escolherGrupo(MESAS, 'Organização 2026');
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
    catalogo = [mesasComPrazo, comPrazo];
    responder({ ...previaPadrao, reenfileiradas: 1 });
    abrir();
    await escolherGrupo(MESAS, 'Organização 2026');
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(
      'Grupo salvo: Organização 2026. 1 venda parada voltou para a fila.', expect.anything()), ESPERA);
    expect(processarVendasParadas).toHaveBeenCalledTimes(1);
  });

  it('nenhuma venda de volta à fila: não chama o processador nem fala em fila', async () => {
    catalogo = [mesasComPrazo, comPrazo];
    responder({ ...previaPadrao, reenfileiradas: 0 });
    abrir();
    await escolherGrupo(MESAS, 'Organização 2026');
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Grupo salvo: Organização 2026.', expect.anything()), ESPERA);
    await new Promise((ok) => setTimeout(ok, 0));
    expect(processarVendasParadas).not.toHaveBeenCalled();
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it('processador fora do ar: a gravação vale, o salvo sai igual e o aviso diz quando a venda anda', async () => {
    catalogo = [mesasComPrazo, comPrazo];
    processarVendasParadas.mockResolvedValue({ ok: false, erro: 'O processador de vendas ainda não está publicado.' });
    responder({ ...previaPadrao, reenfileiradas: 2 });
    abrir();
    await escolherGrupo(MESAS, 'Organização 2026');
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
    const combo = screen.getByRole('combobox', { name: `Grupo de acesso de ${MESAS}` });
    await waitFor(() => expect(combo).not.toBeDisabled(), ESPERA);
    expect(combo).toHaveTextContent('Organização 2026');
    expect(toast.warning).toHaveBeenCalledTimes(1);
  });

  it('processador fora do ar com uma venda de volta: o aviso vai no singular e a lista de usuários não relê', async () => {
    catalogo = [mesasComPrazo, comPrazo];
    processarVendasParadas.mockResolvedValue({ ok: false, erro: 'Sem conexão com o processador de vendas.' });
    responder({ ...previaPadrao, reenfileiradas: 1 });
    const releituras = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    try {
      abrir();
      await escolherGrupo(MESAS, 'Organização 2026');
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
    await screen.findByText(MESAS, {}, ESPERA);
    const situacao = screen.getByTitle('Filtrar pela validade, pelo grupo e pelas vendas');
    fireEvent.keyDown(situacao, { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Sem prazo' }, ESPERA));
    fireEvent.keyDown(situacao, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByText(ESCALADA)).not.toBeInTheDocument(), ESPERA);

    await digitarDias(MESAS, '45');
    await waitFor(() => expect(toast.success).toHaveBeenCalled(), ESPERA);
    // Já não é "sem prazo", mas continua na tela para não pular.
    expect(screen.getByText(MESAS)).toBeInTheDocument();

    // Trocar o filtro para "Com prazo" solta a lista: a Escalada, que não
    // estava na lista parada, entra, e a oferta gravada continua.
    fireEvent.keyDown(screen.getByTitle('Filtrar pela validade, pelo grupo e pelas vendas'), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Sem prazo' }, ESPERA));
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Com prazo' }, ESPERA));
    await waitFor(() => expect(screen.getByText(ESCALADA)).toBeInTheDocument(), ESPERA);
    expect(screen.getByText(MESAS)).toBeInTheDocument();
    expect(campoDias(MESAS, true)).toHaveValue('45');
  });

  it('releitura que falha depois de gravar: avisa por cima e não empurra a tabela', async () => {
    catalogo = [mesasComPrazo, comPrazo];
    responder(previaPadrao);
    abrir();
    await screen.findByText(MESAS, {}, ESPERA);
    vi.mocked(guruAdmin.listarOfertasDoCatalogo).mockRejectedValueOnce(new Error('rede caiu'));
    await escolherGrupo(MESAS, 'Organização 2026');
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Não foi possível atualizar a lista de ofertas.'), ESPERA);
    expect(screen.queryByText('rede caiu')).not.toBeInTheDocument();
    const tabela = screen.getByTitle('Ordenar pela oferta').closest('.rounded-xl')!;
    expect(tabela.previousElementSibling).toBe(screen.getByPlaceholderText('Buscar oferta ou produto...').closest('.grid'));
  });

  it('ordenar pelo título: validade no clique (sem prazo no fim), o segundo clique inverte, e a oferta tem menu', async () => {
    catalogo = [
      base, comPrazo,
      { ...base, oferta_id: 'o-zeta', nome: 'Zeta longa', duracao_dias: 365, primeira_venda_paga: '2026-07-01T12:00:00Z' },
      { ...base, oferta_id: 'o-alfa', nome: 'Alfa curta', duracao_dias: 7, primeira_venda_paga: '2026-06-01T12:00:00Z' },
    ];
    abrir();
    await screen.findByText('Zeta longa', {}, ESPERA);
    const ordemNaTela = () => screen.getAllByText(/^(Mesas & Receitas \(teste\)|A Escalada pré-venda 01|Zeta longa|Alfa curta)$/, { selector: 'p[title]' })
      .map((e) => e.textContent!.split(' ')[0]);
    // A lista abre em Vendidas por último (07/10/2026): pela última venda paga.
    expect(ordemNaTela()).toEqual(['Alfa', 'Mesas', 'Zeta', 'A']);

    fireEvent.click(screen.getByTitle('Ordenar pela validade'));
    expect(ordemNaTela()).toEqual(['Alfa', 'A', 'Zeta', 'Mesas']);
    fireEvent.click(screen.getByTitle('Ordenar pela validade'));
    expect(ordemNaTela()).toEqual(['Zeta', 'A', 'Alfa', 'Mesas']);

    fireEvent.keyDown(screen.getByTitle('Ordenar pela oferta'), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Nome de A a Z' }, ESPERA));
    expect(ordemNaTela()).toEqual(['A', 'Alfa', 'Mesas', 'Zeta']);
    // O seletor de ordem é só do celular: no computador quem ordena é o título.
    expect(screen.getByTitle('Ordenar as ofertas').className).toContain('lg:hidden');
  });

  it('a linha mostra o produto numa linha própria e o detalhe na ordem plataforma, vendas e período', async () => {
    abrir();
    await screen.findByText(MESAS, {}, ESPERA);
    expect(screen.getByText('Mesas & Receitas', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText('Guru · 1 venda paga · vendeu em 08/09/26')).toBeInTheDocument();
    expect(screen.getByText('Guru · 23 vendas pagas · vendeu de 25/08/26 a 02/09/26')).toBeInTheDocument();
  });

  it('filtro de situação: com prazo e sem prazo', async () => {
    abrir();
    await screen.findByText(MESAS, {}, ESPERA);
    const filtro = screen.getByTitle('Filtrar pela validade, pelo grupo e pelas vendas');
    fireEvent.keyDown(filtro, { key: 'Enter' });
    // A data e os recados dela não viram filtro.
    expect(screen.queryByRole('menuitemcheckbox', { name: /Vencida|Vence em|Vendeu depois|Sem vencimento/ })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Com prazo' }, ESPERA));
    await waitFor(() => expect(screen.queryByText(MESAS)).not.toBeInTheDocument(), ESPERA);
    expect(screen.getByText(ESCALADA)).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Com prazo' }, ESPERA));
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Sem prazo' }, ESPERA));
    await waitFor(() => expect(screen.queryByText(ESCALADA)).not.toBeInTheDocument(), ESPERA);
    expect(screen.getByText(MESAS)).toBeInTheDocument();
  });
});

describe('"Ver quem tem acesso" na linha da oferta', { timeout: 20_000 }, () => {
  beforeEach(() => {
    catalogo = [base, comPrazo];
    gruposDaLista = [grupo];
    listarCompradoresDaPrevia.mockReset();
    listarCompradoresDaPrevia.mockResolvedValue([
      { chave: 'ana@exemplo.com', nome: 'Ana Souza', email: 'ana@exemplo.com', compra_em: '2026-10-05T15:00:00Z', fim: '2026-11-04T02:59:59.999Z', vale: true, vale_antes: true },
      { chave: 'bia@exemplo.com', nome: null, email: 'bia@exemplo.com', compra_em: '2026-08-01T12:00:00Z', fim: '2026-08-31T02:59:59.999Z', vale: false, vale_antes: false },
    ]);
  });

  const celulas = (tabela: HTMLElement) =>
    within(tabela).getAllByRole('row').slice(1).map((l) => within(l).getAllByRole('cell').map((c) => c.textContent));

  it('abre a lista com a validade e o grupo gravados: quem tem acesso e até quando, em branco para quem passou', async () => {
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: `Ver quem tem acesso por ${ESCALADA}` }, ESPERA));
    const dialogo = await screen.findByRole('dialog', {}, ESPERA);
    expect(listarCompradoresDaPrevia).toHaveBeenCalledWith(comPrazo.oferta_id, 30);
    expect(within(dialogo).getByText('Quem tem acesso')).toBeInTheDocument();
    expect(within(dialogo).getByText(ESCALADA)).toBeInTheDocument();
    expect(within(dialogo).getByText('Organização 2026, 30 dias contados da compra')).toBeInTheDocument();
    expect(await within(dialogo).findByText('1 pessoa com acesso hoje, 1 sem acesso.', {}, ESPERA)).toBeInTheDocument();
    expect(celulas(within(dialogo).getByRole('table'))).toEqual([
      ['Ana Souzaana@exemplo.com', '05/10/2026', '03/11/2026'],
      ['bia@exemplo.com', '01/08/2026', ''],
    ]);
    // Só lê: nada é gravado.
    expect(salvarOferta).not.toHaveBeenCalled();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), ESPERA);
  });

  it('oferta sem grupo: ninguém tem acesso e a coluna fica em branco para todos', async () => {
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: `Ver quem tem acesso por ${MESAS}` }, ESPERA));
    const dialogo = await screen.findByRole('dialog', {}, ESPERA);
    expect(listarCompradoresDaPrevia).toHaveBeenCalledWith(base.oferta_id, null);
    expect(within(dialogo).queryByText(/sem prazo/)).not.toBeInTheDocument();
    expect(await within(dialogo).findByText('Sem grupo, ninguém tem acesso por esta oferta.', {}, ESPERA)).toBeInTheDocument();
    expect(celulas(within(dialogo).getByRole('table')).map((l) => l[2])).toEqual(['', '']);
  });

  it('oferta sem venda paga não tem o botão; leitura que falha avisa', async () => {
    catalogo = [{ ...base, vendas: 0, vendas_pagas: 0 }, comPrazo];
    listarCompradoresDaPrevia.mockRejectedValue(new Error('rede'));
    abrir();
    await screen.findByText(ESCALADA, {}, ESPERA);
    expect(screen.queryByRole('button', { name: `Ver quem tem acesso por ${MESAS}` })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: `Ver quem tem acesso por ${ESCALADA}` }));
    const dialogo = await screen.findByRole('dialog', {}, ESPERA);
    expect(await within(dialogo).findByText('Não foi possível carregar a lista. Tente de novo.', {}, ESPERA)).toBeInTheDocument();
  });
});

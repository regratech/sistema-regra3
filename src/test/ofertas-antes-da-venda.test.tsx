// Ofertas antes da primeira venda: Configurações, Grupos de acesso, Ofertas.
//
// Pedido do dono em 05/10/2026: oferta nova do Guru e do Kirvano aparece na
// lista ANTES da primeira venda, para ele marcar o grupo e o vencimento antes de
// abrir as vendas. O que este teste guarda, do lado da tela:
//   1. o catálogo novo (vendas e cadastradas sem venda) vira a lista certa e o
//      catálogo antigo, sem os campos novos, continua funcionando como antes;
//   2. a oferta sem venda criada há até 30 dias (dia de Brasília) ganha o selo
//      "Nova" e vai para o topo; a vendida só como order bump NÃO é "sem
//      vendas" (o bump kirvano:50db6f54 tinha 2 compradores parados);
//   3. o botão "Atualizar ofertas" chama a guru-ofertas, diz quantas novas e
//      nunca quebra (função não publicada, rede, Guru recusando);
//   4. o diálogo do Kirvano lê o link, grava a oferta e os order bumps com os
//      argumentos exatos da RPC e não grava sem produto;
//   5. só a oferta do Kirvano adicionada pelo link e sem venda pode sair.
import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';
import type { GrupoAcesso } from '@/lib/permissoes';

type Resposta = { data: unknown; error: unknown };

// O cliente de mentira: a Edge Function, as RPCs e as leituras de tabela. As
// leituras anotam cada passo (select, like, order) para o teste conferir o filtro.
const banco = vi.hoisted(() => ({
  invoke: vi.fn<(nome: string, opcoes: unknown) => Promise<Resposta>>(),
  rpc: vi.fn<(nome: string, args?: unknown) => Promise<Resposta>>(),
  tabela: vi.fn<(nome: string, passos: string[]) => Resposta>(),
}));
vi.mock('@/integrations/supabase/client', () => {
  const consulta = (nome: string) => {
    const passos: string[] = [];
    const responder = () => Promise.resolve(banco.tabela(nome, passos));
    const q: Record<string, unknown> = {};
    for (const metodo of ['select', 'like', 'order', 'eq']) {
      q[metodo] = (...args: unknown[]) => { passos.push(`${metodo}(${JSON.stringify(args)})`); return q; };
    }
    q.maybeSingle = () => responder();
    q.then = (ok: (r: Resposta) => unknown, falha: (e: unknown) => unknown) => responder().then(ok, falha);
    return q;
  };
  return {
    supabase: { functions: { invoke: (nome: string, opcoes: unknown) => banco.invoke(nome, opcoes) } },
    cal: () => ({ rpc: (nome: string, args?: unknown) => banco.rpc(nome, args), from: (nome: string) => consulta(nome) }),
  };
});

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn(), loading: vi.fn() }));
/** O id do aviso do botão Atualizar ofertas: o "Buscando..." vira o resultado no lugar. */
const AVISO = { id: 'guru-ofertas-atualizar' };
vi.mock('sonner', () => ({ toast }));

const grupo: GrupoAcesso = {
  id: 'd11300e6-1da6-4850-9fb3-c9ce5919d3d6', slug: 'mesas-e-receitas', name: 'Mesas & Receitas',
  description: '', features: ['eventos'], is_system: false, is_default: false, sort_order: 1,
};
vi.mock('@/lib/permissoes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/permissoes')>()),
  listarGrupos: vi.fn(async () => [grupo]),
}));

const {
  listarOfertasDoCatalogo, atualizarOfertas, avisoDasOfertas, lerOfertaKirvano, lerEstadoDasOfertas,
  adicionarOfertaKirvano, erroDaOfertaKirvano,
} = await import('@/lib/guru-admin');
const { dataDaOferta, ehOfertaNova, ordenarOfertas, semNenhumaVenda, hojeEmSP } = await import('@/lib/ofertas');
const { default: OfertasDosGrupos } = await import('@/components/admin/OfertasDosGrupos');

const ESPERA = { timeout: 8000 };
const AGORA = new Date('2026-10-05T15:00:00Z');

// ── As linhas como o banco devolve (numeric e bigint podem vir como texto) ──
const VENDIDA = {
  oferta_id: 'a2b2cbfa-d8a0-481e-b122-642a20eb2f10', nome: 'Mesas & Receitas (teste)', produto_id: 'a29ce9f5',
  produto_nome: 'Mesas & Receitas', vendas: '1', ultima_venda: '2026-09-08T17:23:35+00:00', group_id: null,
  vendas_pagas: '1', origem: 'guru', primeira_venda_paga: '2026-09-08T17:26:04+00:00',
  ultima_venda_paga: '2026-09-08T17:26:04+00:00', data_vencimento: null,
  fonte: 'venda', sem_vendas: false, ativa: true, criada_na_plataforma: null, adicionada_em: null,
  valor: null, checkout_url: null,
};
const NOVA_DO_GURU = {
  oferta_id: '0b1e2c3d-0000-4000-8000-0000000000b1', nome: 'Escola PRO lote 2', produto_id: 'p-escola',
  produto_nome: 'Escola PRO', vendas: '0', ultima_venda: null, group_id: null, vendas_pagas: '0', origem: 'guru',
  primeira_venda_paga: null, ultima_venda_paga: null, data_vencimento: null,
  fonte: 'api', sem_vendas: true, ativa: true, criada_na_plataforma: '2026-10-04T15:00:00Z',
  adicionada_em: '2026-10-05T12:10:00Z', valor: '99.90', checkout_url: 'https://pay.guru.com/escola-lote-2',
};
// O bug vivo: o bump está em guru_ofertas, sem linha em guru_vendas e foi
// vendido 2 vezes como item de outra compra. O banco o devolve no ramo das
// cadastradas com sem_vendas false e a contagem em vendas_como_item.
const BUMP_VENDIDO_COMO_ITEM = {
  oferta_id: 'kirvano:50db6f54-ca34-4e08-a7e3-ec711236620d', nome: null,
  produto_id: 'kirvano:dac882c5-43ed-4bcd-9db3-290c55dee409', produto_nome: 'Mesas & Receitas',
  vendas: '0', ultima_venda: null, group_id: null, vendas_pagas: '0', origem: 'kirvano',
  primeira_venda_paga: null, ultima_venda_paga: null, data_vencimento: null,
  fonte: 'venda', sem_vendas: false, vendas_como_item: '2', ativa: true, criada_na_plataforma: null,
  adicionada_em: '2026-09-18T12:00:00Z', valor: null, checkout_url: null, alterada_na_plataforma: null,
};
const MANUAL_DO_KIRVANO = {
  oferta_id: 'kirvano:8adf42e9-bb2b-48a1-9053-99cb8a3b77eb', nome: null,
  produto_id: 'kirvano:5ddcf525-5533-4d89-8f33-92c410556f20', produto_nome: 'Vendendo encomendas de final do ano',
  vendas: '0', ultima_venda: null, group_id: null, vendas_pagas: '0', origem: 'kirvano',
  primeira_venda_paga: null, ultima_venda_paga: null, data_vencimento: null,
  fonte: 'manual', sem_vendas: true, ativa: true, criada_na_plataforma: null,
  adicionada_em: '2026-10-05T12:00:00Z', valor: 197, checkout_url: 'https://pay.kirvano.com/8adf42e9-bb2b-48a1-9053-99cb8a3b77eb',
};
// A linha do catálogo de antes da migração: só as 12 colunas.
const ANTIGA = {
  oferta_id: 'o-escalada', nome: 'A Escalada pré-venda 01', produto_id: 'p-escalada', produto_nome: 'A Escalada',
  vendas: 23, ultima_venda: '2026-09-02T13:00:00+00:00', group_id: null, vendas_pagas: 23, origem: 'guru',
  primeira_venda_paga: '2026-08-25T13:00:00+00:00', ultima_venda_paga: '2026-09-02T13:00:00+00:00',
  data_vencimento: null,
};

let catalogoDoBanco: Array<Record<string, unknown>> = [];
let estadoDoBanco: Resposta = { data: null, error: null };
let produtosDoKirvano: Resposta = { data: [], error: null };
const respostasDasRpcs: Record<string, (args: unknown) => Resposta> = {};

const leiturasDoCatalogo = () => banco.rpc.mock.calls.filter(([nome]) => nome === 'guru_ofertas_do_catalogo').length;
const chamadasDe = (nome: string) => banco.rpc.mock.calls.filter(([n]) => n === nome).map(([, args]) => args);

beforeAll(() => {
  // Só o relógio de data: os temporizadores continuam de verdade para o React
  // Query e o Radix.
  vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
  vi.setSystemTime(AGORA);
});
afterAll(() => { vi.useRealTimers(); });

beforeEach(() => {
  catalogoDoBanco = [VENDIDA, NOVA_DO_GURU, BUMP_VENDIDO_COMO_ITEM, MANUAL_DO_KIRVANO];
  estadoDoBanco = { data: null, error: null };
  produtosDoKirvano = { data: [], error: null };
  for (const k of Object.keys(respostasDasRpcs)) delete respostasDasRpcs[k];
  banco.invoke.mockReset();
  banco.rpc.mockReset();
  banco.tabela.mockReset();
  banco.rpc.mockImplementation(async (nome, args) => {
    if (nome === 'guru_ofertas_do_catalogo') return { data: catalogoDoBanco, error: null };
    const r = respostasDasRpcs[nome];
    return r ? r(args) : { data: null, error: { code: 'PGRST202', message: `sem ${nome}` } };
  });
  banco.tabela.mockImplementation((nome) => {
    if (nome === 'guru_ofertas_sincronizacao') return estadoDoBanco;
    if (nome === 'guru_produtos') return produtosDoKirvano;
    return { data: null, error: { message: `tabela ${nome}` } };
  });
  Object.values(toast).forEach((f) => f.mockReset());
});

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <MemoryRouter>
      <QueryClientProvider client={qc}><OfertasDosGrupos /></QueryClientProvider>
    </MemoryRouter>,
  );
}

/** Os nomes da lista, na ordem da tela (o `p[title]` tem SÓ o nome). */
const nomesNaTela = () => screen.getAllByText(/./, { selector: 'p[title]' }).map((p) => p.textContent);
/** O selo "Nova" é o irmão logo depois do nome. */
const temSelo = (nome: HTMLElement) => nome.nextElementSibling?.textContent === 'Nova';

describe('o catálogo e as contas da oferta sem venda', () => {
  it('banco novo: mapeia sem_vendas, ativa, valor e a venda como item; banco antigo fica como antes', async () => {
    catalogoDoBanco = [NOVA_DO_GURU, BUMP_VENDIDO_COMO_ITEM, ANTIGA];
    const [nova, bump, antiga] = await listarOfertasDoCatalogo();
    expect(nova).toMatchObject({ sem_vendas: true, ativa: true, valor: 99.9, vendas: 0, vendas_pagas: 0, fonte: 'api' });
    expect(bump).toMatchObject({ sem_vendas: false, vendas_como_item: 2, vendas: 0 });
    // Sem os campos novos: não é "sem vendas", está ativa e sem valor.
    expect(antiga).toMatchObject({ sem_vendas: false, ativa: true, valor: null, vendas_como_item: 0, vendas: 23 });
    expect(semNenhumaVenda(nova)).toBe(true);
    expect(semNenhumaVenda(bump)).toBe(false);
    expect(semNenhumaVenda(antiga)).toBe(false);
    // Mesmo que um banco marque "sem vendas", a venda como item manda.
    expect(semNenhumaVenda({ sem_vendas: true, vendas_como_item: 1 })).toBe(false);
  });

  it('"Nova": até 30 dias contados em dia de Brasília, só sem nenhuma venda', () => {
    const hoje = '2026-10-05';
    // 02:30 UTC de 05/09 ainda é 04/09 em Brasília: 31 dias, não é nova. Pelo
    // dia em UTC seriam 30 e ela entraria.
    expect(ehOfertaNova({ sem_vendas: true, criada_na_plataforma: '2026-09-05T02:30:00Z' }, hoje)).toBe(false);
    // 02:30 UTC de 06/09 é 23:30 de 05/09 em Brasília: 30 dias, ainda é nova.
    expect(ehOfertaNova({ sem_vendas: true, criada_na_plataforma: '2026-09-06T02:30:00Z' }, hoje)).toBe(true);
    // Criada no futuro (relógio da plataforma adiantado) também é nova.
    expect(ehOfertaNova({ sem_vendas: true, criada_na_plataforma: '2026-10-06T12:00:00Z' }, hoje)).toBe(true);
    expect(ehOfertaNova({ sem_vendas: true }, hoje)).toBe(false);
    expect(ehOfertaNova({ sem_vendas: false, criada_na_plataforma: '2026-10-04T12:00:00Z' }, hoje)).toBe(false);
    // Vendida como order bump: tem comprador, não é nova.
    expect(ehOfertaNova({ sem_vendas: true, vendas_como_item: 2, adicionada_em: '2026-10-01T12:00:00Z' }, hoje)).toBe(false);
    // Kirvano não tem data da plataforma: vale a entrada aqui.
    expect(ehOfertaNova({ sem_vendas: true, fonte: 'manual', adicionada_em: '2026-10-01T12:00:00Z' }, hoje)).toBe(true);
    // Da busca no Guru sem a data da plataforma: a entrada aqui NÃO vale, senão
    // a primeira busca marcaria como nova toda oferta antiga.
    expect(ehOfertaNova({ sem_vendas: true, fonte: 'api', adicionada_em: '2026-10-05T12:00:00Z' }, hoje)).toBe(false);
    // Decisão do dono de 06/10/2026: só a criação conta. A alteração no Guru
    // não faz oferta antiga virar nova (o Guru mexeu em todas em outubro), como
    // no banco (guru_oferta_nova), que é quem anuncia no aviso.
    expect(ehOfertaNova({ sem_vendas: true, fonte: 'api', criada_na_plataforma: '2025-01-10T12:00:00Z', alterada_na_plataforma: '2026-09-28T12:00:00Z' }, hoje)).toBe(false);
    expect(ehOfertaNova({ sem_vendas: true, fonte: 'api', alterada_na_plataforma: '2026-10-01T12:00:00Z' }, hoje)).toBe(false);
    expect(ehOfertaNova({ sem_vendas: true, fonte: 'api', criada_na_plataforma: '2026-09-28T12:00:00Z', alterada_na_plataforma: '2026-10-04T12:00:00Z' }, hoje)).toBe(true);
    // Desativada no Guru (só fica na lista com grupo ou vencimento) não é nova.
    expect(ehOfertaNova({ sem_vendas: true, ativa: false, criada_na_plataforma: '2026-10-04T12:00:00Z' }, hoje)).toBe(false);
  });

  it('a data da oferta sem venda: a criação na plataforma; sem ela, a de entrada, menos na busca do Guru', () => {
    expect(dataDaOferta({ criada_na_plataforma: '2025-01-10T12:00:00Z', alterada_na_plataforma: '2026-09-28T12:00:00Z' })).toBe('2025-01-10T12:00:00Z');
    expect(dataDaOferta({ fonte: 'api', alterada_na_plataforma: '2026-09-28T12:00:00Z' })).toBeNull();
    expect(dataDaOferta({ criada_na_plataforma: '2026-09-28T12:00:00Z', alterada_na_plataforma: null })).toBe('2026-09-28T12:00:00Z');
    expect(dataDaOferta({ fonte: 'manual', adicionada_em: '2026-10-01T12:00:00Z' })).toBe('2026-10-01T12:00:00Z');
    expect(dataDaOferta({ fonte: 'api', adicionada_em: '2026-10-01T12:00:00Z' })).toBeNull();
  });

  it('lançadas por último: as novas no topo, a sem venda antiga pela data de criação', () => {
    const vendida = { nome: 'Vendida', primeira_venda_paga: '2026-10-01T12:00:00Z', ultima_venda: '2026-10-02T12:00:00Z', ultima_venda_paga: '2026-10-02T12:00:00Z' };
    const nova = { nome: 'Nova', sem_vendas: true, fonte: 'api', criada_na_plataforma: '2026-09-20T12:00:00Z' };
    const novaRecente = { nome: 'NovaRecente', sem_vendas: true, fonte: 'api', criada_na_plataforma: '2026-10-03T12:00:00Z' };
    const antiga = { nome: 'Antiga', sem_vendas: true, fonte: 'api', criada_na_plataforma: '2026-06-15T12:00:00Z' };
    const velha = { nome: 'Velha', primeira_venda_paga: '2026-05-01T12:00:00Z', ultima_venda_paga: '2026-05-02T12:00:00Z' };
    const bump = { nome: 'Bump', sem_vendas: true, vendas_como_item: 2, fonte: 'venda', adicionada_em: '2026-09-18T12:00:00Z' };
    const lista = [velha, antiga, vendida, bump, nova, novaRecente];
    const nomes = (l: Array<{ nome: string }>) => l.map((x) => x.nome).join(',');
    expect(nomes(ordenarOfertas(lista, 'lancamento', '2026-10-05')))
      .toBe('NovaRecente,Nova,Vendida,Bump,Antiga,Velha');
    // Invertida: só a data, sem lugar reservado para as novas.
    expect(nomes(ordenarOfertas(lista, 'lancamento', '2026-10-05', { invertida: true })))
      .toBe('Velha,Antiga,Bump,Nova,Vendida,NovaRecente');
    // Vendidas por último: quem não vendeu vai para o fim, pelo nome.
    expect(nomes(ordenarOfertas(lista, 'ultima_venda', '2026-10-05')))
      .toBe('Vendida,Velha,Antiga,Bump,Nova,NovaRecente');
  });

  it('lançadas por último: a alterada no Guru fica pela data de criação e a da busca sem data não sobe pela entrada', () => {
    const vendida = { nome: 'Vendida', primeira_venda_paga: '2026-10-01T12:00:00Z', ultima_venda: '2026-10-02T12:00:00Z' };
    // Criada em 2025 e alterada no Guru há pouco: a alteração não a põe no topo
    // (decisão do dono de 06/10/2026).
    const relancada = { nome: 'Relançada', sem_vendas: true, fonte: 'api', criada_na_plataforma: '2025-01-10T12:00:00Z', alterada_na_plataforma: '2026-10-03T12:00:00Z' };
    // Apareceu por ter grupo, sem data da plataforma: a data da primeira busca
    // (hoje) não a põe acima das vendidas.
    const semData = { nome: 'Sem data', sem_vendas: true, fonte: 'api', group_id: 'g', adicionada_em: '2026-10-05T12:00:00Z' };
    const velha = { nome: 'Velha', primeira_venda_paga: '2026-05-01T12:00:00Z' };
    const nomes = (l: Array<{ nome: string }>) => l.map((x) => x.nome).join(',');
    expect(nomes(ordenarOfertas([semData, velha, vendida, relancada], 'lancamento', '2026-10-05')))
      .toBe('Vendida,Velha,Relançada,Sem data');
  });

  it('nome de A a Z: vale o nome que a tela mostra (o do produto ou o código quando a oferta não tem nome)', () => {
    const lista = [
      { oferta_id: 'kirvano:b', nome: null, produto_nome: 'Mesas & Receitas' },
      { oferta_id: 'o-z', nome: 'Zebra' },
      { oferta_id: 'o-a', nome: 'Aula' },
      { oferta_id: 'c-sem-nada', nome: null, produto_nome: null },
    ];
    expect(ordenarOfertas(lista, 'nome', '2026-10-05').map((o) => o.oferta_id))
      .toEqual(['o-a', 'c-sem-nada', 'kirvano:b', 'o-z']);
  });
});

describe('o botão Atualizar ofertas: as funções de guru-admin', () => {
  it('o aviso: nenhuma, uma e várias novas, busca parcial, ocupado e erro', () => {
    expect(avisoDasOfertas({ ok: true, completa: true, ofertas_novas: 0, novas: [] }))
      .toEqual({ tipo: 'success', titulo: 'Guru: nenhuma oferta nova.' });
    expect(avisoDasOfertas({ ok: true, completa: true, ofertas_novas: 1, novas: [{ oferta_id: 'o1', nome: null, produto_nome: 'Escola PRO' }] }))
      .toEqual({ tipo: 'success', titulo: 'Guru: 1 oferta nova.', descricao: 'Escola PRO' });
    const cinco = ['A', 'B', 'C', 'D', 'E'].map((n) => ({ oferta_id: `o-${n}`, nome: `Lote ${n}`, produto_nome: null }));
    expect(avisoDasOfertas({ ok: true, completa: true, ofertas_novas: 5, novas: cinco }))
      .toEqual({ tipo: 'success', titulo: 'Guru: 5 ofertas novas.', descricao: 'Lote A; Lote B; Lote C e mais 2' });
    // Parou pelo tempo: amarelo e diz que continua sozinha.
    expect(avisoDasOfertas({ ok: true, completa: false, ofertas_novas: 0, novas: [] })).toEqual({
      tipo: 'warning',
      titulo: 'Guru: nenhuma oferta nova. A busca parou antes do fim e continua sozinha em alguns minutos.',
    });
    expect(avisoDasOfertas({ ok: true, completa: false, parou_pelo_tempo: true, produtos_recusados: 1, produtos_com_falha: 4, ofertas_novas: 0 }).tipo)
      .toBe('warning');
    expect(avisoDasOfertas({ ok: false, codigo: 'ocupado', erro: 'qualquer' })).toEqual({
      tipo: 'info', titulo: 'As ofertas do Guru já estão sendo atualizadas. Tente de novo em 1 minuto.',
    });
    expect(avisoDasOfertas({ ok: false, codigo: 'guru_recusou', erro: 'O Guru recusou o token da API.' }))
      .toEqual({ tipo: 'error', titulo: 'O Guru recusou o token da API.' });
    expect(avisoDasOfertas({ ok: false })).toEqual({ tipo: 'error', titulo: 'Não foi possível atualizar as ofertas.' });
  });

  it('produto que o Guru recusa não vira "a busca parou": ele recusa sempre e o aviso ficaria para sempre', () => {
    // A guru-ofertas deixa o recusado fora do `completa` (só o passageiro conta).
    const a = avisoDasOfertas({
      ok: true, completa: true, parou_pelo_tempo: false, produtos_recusados: 1, produtos_com_falha: 0,
      ofertas_novas: 1, novas: [{ oferta_id: 'o1', nome: 'Lote 1', produto_nome: null }],
    });
    expect(a).toEqual({
      tipo: 'success', titulo: 'Guru: 1 oferta nova.',
      descricao: 'Lote 1. O Guru não deixou ler as ofertas de 1 produto.',
    });
    // Recusado mais uma falha passageira: a próxima rodada pega a que falhou.
    expect(avisoDasOfertas({ ok: true, completa: false, parou_pelo_tempo: false, produtos_recusados: 2, produtos_com_falha: 1, ofertas_novas: 0 }))
      .toEqual({
        tipo: 'warning',
        titulo: 'Guru: nenhuma oferta nova. A busca parou antes do fim e continua sozinha em alguns minutos.',
        descricao: 'O Guru não deixou ler as ofertas de 2 produtos.',
      });
  });

  it('chama a guru-ofertas no modo sincronizar e devolve os números', async () => {
    banco.invoke.mockResolvedValue({
      data: {
        ok: true, completa: true, ofertas_novas: '2', ofertas_desativadas: 1, produtos_lidos: 138, ofertas_lidas: 410,
        novas: [{ oferta_id: 'o1', nome: 'Lote 1', produto_nome: 'Escola PRO' }, { nome: 'sem id' }],
      },
      error: null,
    });
    await expect(atualizarOfertas()).resolves.toEqual({
      ok: true, completa: true, parou_pelo_tempo: undefined, produtos_recusados: undefined, produtos_com_falha: undefined,
      ofertas_novas: 2, novas: [{ oferta_id: 'o1', nome: 'Lote 1', produto_nome: 'Escola PRO' }],
      ofertas_desativadas: 1, produtos_lidos: 138, ofertas_lidas: 410,
    });
    expect(banco.invoke).toHaveBeenCalledWith('guru-ofertas', { body: { modo: 'sincronizar' } });
  });

  it('nunca lança: cada falha vira ok false com o código e uma frase', async () => {
    const corpoDeErro = new FunctionsHttpError({ status: 500, json: async () => ({ erro: 'Erro interno.' }) });
    const casos: Array<[string, () => void, Record<string, unknown>]> = [
      ['404', () => banco.invoke.mockResolvedValue({ data: null, error: new FunctionsHttpError({ status: 404 }) }),
        { codigo: 'nao_publicada', erro: 'A atualização das ofertas ainda não está publicada.' }],
      ['rede', () => banco.invoke.mockResolvedValue({ data: null, error: new FunctionsFetchError(new TypeError('Failed to fetch')) }),
        { codigo: 'sem_conexao', erro: 'Sem conexão com a atualização das ofertas.' }],
      ['401', () => banco.invoke.mockResolvedValue({ data: null, error: new FunctionsHttpError({ status: 401 }) }),
        { codigo: 'recusado', erro: 'A atualização das ofertas não aceitou o pedido desta tela.' }],
      ['500 com a frase no corpo', () => banco.invoke.mockResolvedValue({ data: null, error: corpoDeErro }),
        { codigo: 'erro', erro: 'Erro interno.' }],
      ['500 sem corpo', () => banco.invoke.mockResolvedValue({ data: null, error: new FunctionsHttpError({ status: 500 }) }),
        { codigo: 'erro', erro: 'A atualização das ofertas respondeu com erro (500).' }],
      ['fetch que lança', () => banco.invoke.mockRejectedValue(new TypeError('Failed to fetch')),
        { codigo: 'sem_conexao', erro: 'Sem conexão com a atualização das ofertas.' }],
      ['a função recusou', () => banco.invoke.mockResolvedValue({ data: { ok: false, codigo: 'guru_recusou', erro: 'O Guru recusou o token da API.' }, error: null }),
        { codigo: 'guru_recusou', erro: 'O Guru recusou o token da API.' }],
      ['ocupado', () => banco.invoke.mockResolvedValue({ data: { ok: false, codigo: 'ocupado', erro: 'As ofertas do Guru já estão sendo atualizadas.' }, error: null }),
        { codigo: 'ocupado' }],
      ['corpo estranho', () => banco.invoke.mockResolvedValue({ data: 'ok', error: null }),
        { codigo: 'erro', erro: 'A atualização das ofertas não confirmou o resultado.' }],
      ['ok em texto', () => banco.invoke.mockResolvedValue({ data: { ok: 'true' }, error: null }),
        { codigo: 'erro', erro: 'A atualização das ofertas não confirmou o resultado.' }],
    ];
    for (const [caso, preparar, esperado] of casos) {
      banco.invoke.mockReset();
      preparar();
      await expect(atualizarOfertas(), caso).resolves.toMatchObject({ ok: false, ...esperado });
    }
  });

  it('o estado da busca: a linha da tabela e null com o banco antigo', async () => {
    estadoDoBanco = {
      data: { ultima_em: '2026-10-05T12:00:00Z', ultima_completa: true, ultimo_erro: null, ultimo_erro_em: null, rodando_desde: null },
      error: null,
    };
    await expect(lerEstadoDasOfertas()).resolves.toEqual({
      ultima_em: '2026-10-05T12:00:00Z', ultima_completa: true, ultimo_erro: null, ultimo_erro_em: null, rodando_desde: null,
    });
    estadoDoBanco = { data: null, error: { code: '42P01', message: 'relation does not exist' } };
    await expect(lerEstadoDasOfertas()).resolves.toBeNull();
  });
});

describe('o link do Kirvano: as funções de guru-admin', () => {
  it('lê o link e mapeia a oferta e os order bumps', async () => {
    banco.invoke.mockResolvedValue({
      data: {
        ok: true, lida: true, motivo: null,
        oferta: {
          oferta_uuid: 'd3fd8939-3151-493c-a95b-18031153232a', oferta_id: 'kirvano:d3fd8939-3151-493c-a95b-18031153232a',
          produto_id: 'kirvano:67611187-0000-4000-8000-000000000001', produto_nome: 'Criação e montagem de mesa',
          valor: '359', checkout_url: 'https://pay.kirvano.com/d3fd8939-3151-493c-a95b-18031153232a',
          ja_existe: false, tem_vendas: false,
        },
        order_bumps: [{ oferta_uuid: '50db6f54-ca34-4e08-a7e3-ec711236620d', oferta_id: 'kirvano:50db6f54-ca34-4e08-a7e3-ec711236620d',
          nome: 'Aproveite e compre junto', produto_id: 'kirvano:dac882c5-43ed-4bcd-9db3-290c55dee409',
          produto_nome: 'Mesas & Receitas', valor: 239, ja_existe: true }, { lixo: true }],
      },
      error: null,
    });
    const r = await lerOfertaKirvano(' https://pay.kirvano.com/d3fd8939-3151-493c-a95b-18031153232a ');
    expect(banco.invoke).toHaveBeenCalledWith('guru-ofertas', {
      body: { modo: 'kirvano_ler', link: ' https://pay.kirvano.com/d3fd8939-3151-493c-a95b-18031153232a ' },
    });
    expect(r).toMatchObject({ ok: true, lida: true, motivo: null });
    expect(r.oferta).toMatchObject({ valor: 359, produto_id: 'kirvano:67611187-0000-4000-8000-000000000001' });
    expect(r.order_bumps).toHaveLength(1);
    expect(r.order_bumps![0]).toMatchObject({ produto_nome: 'Mesas & Receitas', valor: 239, ja_existe: true });
  });

  it('nunca lança: função não publicada, link inválido e corpo sem oferta', async () => {
    banco.invoke.mockResolvedValue({ data: null, error: new FunctionsHttpError({ status: 404 }) });
    await expect(lerOfertaKirvano('x')).resolves.toEqual({
      ok: false, codigo: 'nao_publicada', erro: 'A leitura do link do Kirvano ainda não está publicada.',
    });
    banco.invoke.mockResolvedValue({ data: null, error: new FunctionsFetchError(new TypeError('Failed to fetch')) });
    await expect(lerOfertaKirvano('x')).resolves.toMatchObject({ codigo: 'sem_conexao', erro: 'Sem conexão com a leitura do link do Kirvano.' });
    banco.invoke.mockResolvedValue({ data: { ok: false, codigo: 'link_invalido', erro: 'Cole o link do checkout do Kirvano, como https://pay.kirvano.com/...' }, error: null });
    await expect(lerOfertaKirvano('x')).resolves.toEqual({
      ok: false, codigo: 'link_invalido', erro: 'Cole o link do checkout do Kirvano, como https://pay.kirvano.com/...',
    });
    banco.invoke.mockResolvedValue({ data: { ok: true, lida: true, oferta: { produto_id: 'kirvano:x' } }, error: null });
    await expect(lerOfertaKirvano('x')).resolves.toEqual({
      ok: false, codigo: 'erro', erro: 'A leitura do link do Kirvano não confirmou o resultado.',
    });
  });

  it('grava pela RPC com null no que falta e a frase do erro do banco', async () => {
    respostasDasRpcs.guru_oferta_kirvano_adicionar = () => ({
      data: { oferta_id: 'kirvano:abc', produto_id: 'kirvano:p', nome: '', produto_nome: 'P', ja_existia: false, tem_vendas: false },
      error: null,
    });
    await expect(adicionarOfertaKirvano({ oferta: 'abc', produto_id: 'kirvano:p' }))
      .resolves.toEqual({ oferta_id: 'kirvano:abc', produto_id: 'kirvano:p', nome: '', produto_nome: 'P', ja_existia: false, tem_vendas: false });
    expect(chamadasDe('guru_oferta_kirvano_adicionar')).toEqual([
      { p_oferta: 'abc', p_produto_id: 'kirvano:p', p_produto_nome: null, p_nome: null, p_valor: null },
    ]);
    expect(erroDaOfertaKirvano({ code: 'PGRST202', message: 'x' }, 'adicionar'))
      .toBe('A adição de ofertas do Kirvano ainda não está disponível: falta aplicar no banco a atualização das ofertas.');
    expect(erroDaOfertaKirvano({ code: 'PGRST202', message: 'x' }, 'remover'))
      .toBe('A remoção de ofertas do Kirvano ainda não está disponível: falta aplicar no banco a atualização das ofertas.');
    expect(erroDaOfertaKirvano({ code: '22023', message: 'Escolha o produto do Kirvano desta oferta' }, 'adicionar'))
      .toBe('Não foi possível adicionar a oferta: Escolha o produto do Kirvano desta oferta.');
  });
});

describe('a tabela com as ofertas sem venda', { timeout: 30_000 }, () => {
  it('a sem venda nova vai para o topo com o selo Nova FORA do nome, o detalhe e o link do checkout', async () => {
    expect(hojeEmSP()).toBe('2026-10-05');
    abrir();
    const nomeDaNova = await screen.findByText('Escola PRO lote 2', { selector: 'p[title]' }, ESPERA);
    // O p[title] continua só com o nome; o selo é o irmão logo depois.
    expect(nomeDaNova.textContent).toBe('Escola PRO lote 2');
    const selo = nomeDaNova.nextElementSibling!;
    expect(selo.textContent).toBe('Nova');
    expect(selo).toHaveAttribute('title', 'Oferta sem vendas criada nos últimos 30 dias');
    expect(nomeDaNova.contains(selo)).toBe(false);
    expect(screen.getByText('Guru · sem vendas · criada em 04/10/26 · R$ 99,90')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Abrir o checkout de Escola PRO lote 2' });
    expect(link).toHaveAttribute('href', 'https://pay.guru.com/escola-lote-2');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link.getAttribute('rel')).toContain('noopener');

    // As novas no topo (a do Kirvano entrou hoje, a do Guru foi criada ontem);
    // o bump, que entrou em 18/09, antes da vendida em 08/09.
    expect(nomesNaTela()).toEqual([
      'Vendendo encomendas de final do ano', 'Escola PRO lote 2', 'Mesas & Receitas', 'Mesas & Receitas (teste)',
    ]);
    // A vendida continua igual.
    expect(screen.getByText('Guru · 1 venda paga · vendeu em 08/09/26')).toBeInTheDocument();
    expect(screen.getByText('4 de 4 ofertas')).toBeInTheDocument();
  });

  it('o bump vendido só como item: sem selo, "vendida como order bump", fora do filtro Sem vendas e sem lixeira', async () => {
    abrir();
    const nomeDoBump = await screen.findByText('Mesas & Receitas', { selector: 'p[title]' }, ESPERA);
    expect(temSelo(nomeDoBump)).toBe(false);
    expect(screen.getByText('Kirvano · vendida como order bump · adicionada em 18/09/26')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remover Mesas & Receitas' })).not.toBeInTheDocument();

    fireEvent.keyDown(screen.getByTitle('Filtrar pelo vencimento, pelo grupo e pelas vendas'), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Sem vendas' }, ESPERA));
    await waitFor(() => expect(nomesNaTela()).toEqual(['Vendendo encomendas de final do ano', 'Escola PRO lote 2']), ESPERA);
    expect(screen.getByText('2 de 4 ofertas')).toBeInTheDocument();
  });

  it('com compra de outro jeito (venda parada, direito) e sem item: não é sem vendas', async () => {
    catalogoDoBanco = [{ ...BUMP_VENDIDO_COMO_ITEM, vendas_como_item: '0' }];
    abrir();
    expect(await screen.findByText('Kirvano · com compra recebida · adicionada em 18/09/26', {}, ESPERA)).toBeInTheDocument();
    expect(temSelo(screen.getByText('Mesas & Receitas', { selector: 'p[title]' }))).toBe(false);
  });

  it('duas dicas: de onde vêm as ofertas (junto dos botões) e o vencimento (no contador)', async () => {
    abrir();
    // A de onde vêm: a busca, o selo e o corte das antigas.
    fireEvent.click(await screen.findByRole('button', { name: 'Como as ofertas entram na lista' }, ESPERA));
    const deOnde = await screen.findByText(/o sistema busca as novas a cada 10 minutos e o botão Atualizar ofertas busca na hora/, {}, ESPERA);
    expect(deOnde).toHaveTextContent(/Oferta sem vendas criada nos últimos 30 dias fica no topo com o selo Nova/);
    expect(deOnde).toHaveTextContent(/ou criada no Guru há mais de 60 dias, sai da lista/);
    expect(deOnde).not.toHaveTextContent(/alterada/);
    // O vencimento não mora mais nela.
    expect(deOnde).not.toHaveTextContent(/As plataformas não informam o vencimento/);

    fireEvent.click(screen.getByRole('button', { name: 'Como funciona o vencimento das ofertas' }));
    const vencimento = await screen.findByText(/As plataformas não informam o vencimento da oferta/, {}, ESPERA);
    expect(vencimento).toHaveTextContent(/Na oferta sem vendas vale a data de criação ou da última alteração no Guru \(no Kirvano, a data em que ela foi adicionada\)\./);
    expect(vencimento).not.toHaveTextContent(/a cada 10 minutos/);
  });

  it('desativada no Guru com grupo: continua na lista e diz que foi desativada', async () => {
    catalogoDoBanco = [{ ...NOVA_DO_GURU, ativa: false, group_id: grupo.id, criada_na_plataforma: '2026-03-01T15:00:00Z', valor: null, checkout_url: null }];
    abrir();
    expect(await screen.findByText('Guru · sem vendas · criada em 01/03/26 · desativada no Guru', {}, ESPERA)).toBeInTheDocument();
    // Antiga: sem selo.
    expect(temSelo(screen.getByText('Escola PRO lote 2', { selector: 'p[title]' }))).toBe(false);
    expect(screen.queryByRole('link', { name: /Abrir o checkout/ })).not.toBeInTheDocument();
  });

  it('catálogo antigo (sem os campos novos): a tela de sempre, sem selo, sem link e sem lixeira', async () => {
    catalogoDoBanco = [ANTIGA];
    abrir();
    expect(await screen.findByText('Guru · 23 vendas pagas · vendeu de 25/08/26 a 02/09/26', {}, ESPERA)).toBeInTheDocument();
    expect(screen.queryByText('Nova')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Abrir o checkout/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Remover/ })).not.toBeInTheDocument();
    // O filtro Sem vendas existe e não acha nada.
    fireEvent.keyDown(screen.getByTitle('Filtrar pelo vencimento, pelo grupo e pelas vendas'), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Sem vendas' }, ESPERA));
    expect(await screen.findByText('Nenhuma oferta com esse filtro.', {}, ESPERA)).toBeInTheDocument();
    // Sem a tabela de estado (banco antigo), o aviso de falha não aparece.
    expect(screen.queryByRole('button', { name: 'A última atualização das ofertas falhou' })).not.toBeInTheDocument();
  });

  it('lista vazia: "Nenhuma oferta ainda."', async () => {
    catalogoDoBanco = [];
    abrir();
    expect(await screen.findByText('Nenhuma oferta ainda.', {}, ESPERA)).toBeInTheDocument();
  });

  it('remover: só na do Kirvano adicionada pelo link; confirma e chama a RPC com o id', async () => {
    respostasDasRpcs.guru_oferta_kirvano_remover = () => ({ data: { oferta_id: MANUAL_DO_KIRVANO.oferta_id, removida: true }, error: null });
    abrir();
    await screen.findByText('Escola PRO lote 2', { selector: 'p[title]' }, ESPERA);
    // Só a manual tem lixeira (uma no celular e outra no computador).
    expect(screen.getAllByRole('button', { name: /^Remover / }).map((b) => b.getAttribute('aria-label')))
      .toEqual(['Remover Vendendo encomendas de final do ano', 'Remover Vendendo encomendas de final do ano']);

    fireEvent.click(screen.getAllByRole('button', { name: 'Remover Vendendo encomendas de final do ano' })[0]);
    const dialogo = await screen.findByRole('dialog', {}, ESPERA);
    expect(within(dialogo).getByText('Remover oferta do Kirvano')).toBeInTheDocument();
    expect(within(dialogo).getByText(/A oferta sai da lista e o grupo e o vencimento escolhidos para ela são apagados/)).toBeInTheDocument();
    expect(chamadasDe('guru_oferta_kirvano_remover')).toEqual([]);

    catalogoDoBanco = [VENDIDA, NOVA_DO_GURU, BUMP_VENDIDO_COMO_ITEM];
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Remover' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Oferta removida.',
      { description: 'Vendendo encomendas de final do ano' }), ESPERA);
    expect(chamadasDe('guru_oferta_kirvano_remover')).toEqual([{ p_oferta_id: MANUAL_DO_KIRVANO.oferta_id }]);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), ESPERA);
    await waitFor(() => expect(screen.queryByText('Vendendo encomendas de final do ano', { selector: 'p[title]' }))
      .not.toBeInTheDocument(), ESPERA);
  });

  it('remover recusado pelo banco: avisa a frase dele e a caixa continua aberta', async () => {
    respostasDasRpcs.guru_oferta_kirvano_remover = () => ({
      data: null,
      error: { code: '22023', message: 'Só dá para remover a oferta do Kirvano adicionada pelo link e ainda sem vendas.' },
    });
    abrir();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Remover Vendendo encomendas de final do ano' }, ESPERA))[0]);
    const dialogo = await screen.findByRole('dialog', {}, ESPERA);
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Remover' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(
      'Não foi possível remover a oferta: Só dá para remover a oferta do Kirvano adicionada pelo link e ainda sem vendas.',
      { description: 'Vendendo encomendas de final do ano' }), ESPERA);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe('o botão Atualizar ofertas na tela', { timeout: 30_000 }, () => {
  const clicar = async () =>
    fireEvent.click(await screen.findByRole('button', { name: 'Atualizar ofertas' }, ESPERA));

  it('busca, avisa quantas novas com os nomes e relê a lista', async () => {
    banco.invoke.mockResolvedValue({
      data: { ok: true, completa: true, ofertas_novas: 1, novas: [{ oferta_id: 'o-3', nome: 'Escola PRO lote 3', produto_nome: 'Escola PRO' }] },
      error: null,
    });
    abrir();
    await screen.findByText('Escola PRO lote 2', { selector: 'p[title]' }, ESPERA);
    const leituras = leiturasDoCatalogo();
    await clicar();
    // O aviso de espera sai na hora (a busca leva perto de 1 minuto) e o
    // resultado entra no lugar dele, pelo mesmo id.
    expect(toast.loading).toHaveBeenCalledWith('Buscando as ofertas no Guru. Pode levar até 2 minutos.', AVISO);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Guru: 1 oferta nova.', { ...AVISO, description: 'Escola PRO lote 3' }), ESPERA);
    expect(banco.invoke).toHaveBeenCalledWith('guru-ofertas', { body: { modo: 'sincronizar' } });
    await waitFor(() => expect(leiturasDoCatalogo()).toBeGreaterThan(leituras), ESPERA);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Atualizar ofertas' })).not.toBeDisabled(), ESPERA);
  });

  it('enquanto busca: "Atualizando…" e travado; nenhuma nova no fim', async () => {
    let soltar: (r: Resposta) => void = () => {};
    banco.invoke.mockImplementation(() => new Promise((ok) => { soltar = ok; }));
    abrir();
    await clicar();
    const botao = await screen.findByRole('button', { name: 'Atualizando ofertas' }, ESPERA);
    expect(botao).toBeDisabled();
    expect(botao).toHaveTextContent('Atualizando…');
    soltar({ data: { ok: true, completa: true, ofertas_novas: 0, novas: [] }, error: null });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Guru: nenhuma oferta nova.', AVISO), ESPERA);
  });

  it('função não publicada: erro com a frase e a lista não relê', async () => {
    banco.invoke.mockResolvedValue({ data: null, error: new FunctionsHttpError({ status: 404 }) });
    abrir();
    await screen.findByText('Escola PRO lote 2', { selector: 'p[title]' }, ESPERA);
    const leituras = leiturasDoCatalogo();
    await clicar();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('A atualização das ofertas ainda não está publicada.', AVISO), ESPERA);
    await new Promise((ok) => setTimeout(ok, 0));
    expect(leiturasDoCatalogo()).toBe(leituras);
  });

  it('outra busca em curso: aviso azul, sem erro', async () => {
    banco.invoke.mockResolvedValue({ data: { ok: false, codigo: 'ocupado', erro: 'As ofertas do Guru já estão sendo atualizadas. Tente de novo em 1 minuto.' }, error: null });
    abrir();
    await clicar();
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith(
      'As ofertas do Guru já estão sendo atualizadas. Tente de novo em 1 minuto.', AVISO), ESPERA);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('a busca do agendador falhou depois da última que deu certo: o triângulo mostra quando e por quê', async () => {
    estadoDoBanco = {
      data: {
        ultima_em: '2026-10-05T10:00:00Z', ultima_completa: true, rodando_desde: null,
        ultimo_erro: 'O Guru recusou o token da API. Gere outro token no Guru e troque o segredo GURU_API_TOKEN',
        ultimo_erro_em: '2026-10-05T12:00:00Z',
      },
      error: null,
    };
    abrir();
    const aviso = await screen.findByRole('button', { name: 'A última atualização das ofertas falhou' }, ESPERA);
    fireEvent.click(aviso);
    expect(await screen.findByText(
      /^A última atualização das ofertas do Guru falhou em 05\/10\/2026 às \d\d:\d\d: O Guru recusou o token da API\. Gere outro token no Guru e troque o segredo GURU_API_TOKEN\.$/,
      {}, ESPERA)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Atualizar ofertas' }).getAttribute('title'))
      .toMatch(/O Kirvano não tem essa busca: adicione a oferta dele pelo link\. Última atualização: 05\/10 às \d\d:\d\d\.$/);
  });

  it('a falha é mais velha que a última busca boa: sem triângulo', async () => {
    estadoDoBanco = {
      data: { ultima_em: '2026-10-05T12:00:00Z', ultima_completa: true, ultimo_erro: 'Erro interno.', ultimo_erro_em: '2026-10-05T10:00:00Z', rodando_desde: null },
      error: null,
    };
    abrir();
    await screen.findByText('Escola PRO lote 2', { selector: 'p[title]' }, ESPERA);
    await waitFor(() => expect(banco.tabela).toHaveBeenCalledWith('guru_ofertas_sincronizacao', expect.anything()), ESPERA);
    expect(screen.queryByRole('button', { name: 'A última atualização das ofertas falhou' })).not.toBeInTheDocument();
  });
});

// A lista fica PARADA enquanto se edita (a linha gravada não pula). Mas a
// oferta que acabou de chegar pelo botão ou pelo link precisa aparecer: o
// aviso diz o nome dela (revisão final de 05/10/2026).
describe('a lista parada solta quando chega oferta nova', { timeout: 30_000 }, () => {
  const PRINCIPAL = {
    oferta_uuid: 'd3fd8939-3151-493c-a95b-18031153232a', oferta_id: 'kirvano:d3fd8939-3151-493c-a95b-18031153232a',
    produto_id: 'kirvano:67611187-0000-4000-8000-000000000001', produto_nome: 'Criação e montagem de mesa',
    valor: 359, checkout_url: 'https://pay.kirvano.com/d3fd8939-3151-493c-a95b-18031153232a', ja_existe: false, tem_vendas: false,
  };
  const DO_LINK = {
    ...MANUAL_DO_KIRVANO, oferta_id: PRINCIPAL.oferta_id, produto_id: PRINCIPAL.produto_id,
    produto_nome: 'Criação e montagem de mesa', checkout_url: PRINCIPAL.checkout_url,
  };
  const NOVA_DA_BUSCA = { ...NOVA_DO_GURU, oferta_id: '0b1e2c3d-0000-4000-8000-0000000000b3', nome: 'Escola PRO lote 3' };

  /** O banco de mentira do Salvar: a prévia diz que só o grupo muda e a gravação vale. */
  const gravarGrupoPeloBanco = () => {
    respostasDasRpcs.guru_oferta_salvar = (args) => {
      const a = args as { p_oferta_id: string; p_group_id: string | null; p_simular: boolean };
      if (!a.p_simular) {
        catalogoDoBanco = catalogoDoBanco.map((o) => (o.oferta_id === a.p_oferta_id ? { ...o, group_id: a.p_group_id } : o));
      }
      return {
        data: { oferta_id: a.p_oferta_id, muda_grupo: true, muda_vencimento: false, simulado: a.p_simular, resultado: a.p_simular ? null : { direitos_alterados: 0, contas_sincronizadas: 0 } },
        error: null,
      };
    };
  };

  /** Dá o grupo à oferta sem venda: a lista fica parada. */
  const darGrupo = async () => {
    fireEvent.click(await screen.findByRole('combobox', { name: 'Grupo de acesso de Escola PRO lote 2' }, ESPERA));
    fireEvent.click(await screen.findByRole('option', { name: grupo.name }, ESPERA));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Grupo salvo: Mesas & Receitas.', expect.anything()), ESPERA);
  };

  it('a oferta do Kirvano adicionada pelo link aparece mesmo com a lista parada', async () => {
    catalogoDoBanco = [VENDIDA, NOVA_DO_GURU];
    gravarGrupoPeloBanco();
    respostasDasRpcs.guru_oferta_kirvano_adicionar = () => {
      catalogoDoBanco = [...catalogoDoBanco, DO_LINK];
      return { data: { oferta_id: PRINCIPAL.oferta_id, produto_id: PRINCIPAL.produto_id, nome: '', produto_nome: null, ja_existia: false, tem_vendas: false }, error: null };
    };
    banco.invoke.mockResolvedValue({ data: { ok: true, lida: true, motivo: null, oferta: PRINCIPAL, order_bumps: [] }, error: null });
    abrir();
    await darGrupo();

    fireEvent.click(screen.getByRole('button', { name: 'Adicionar oferta do Kirvano' }));
    const dialogo = await screen.findByRole('dialog', {}, ESPERA);
    fireEvent.change(within(dialogo).getByLabelText('Link do checkout'), { target: { value: PRINCIPAL.checkout_url } });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Ler link' }));
    await within(dialogo).findByText('Criação e montagem de mesa · R$ 359,00', {}, ESPERA);
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Adicionar' }));

    await waitFor(() => expect(nomesNaTela()).toContain('Criação e montagem de mesa'), ESPERA);
    // A nova vai para o topo (entrou hoje) e o contador bate com a lista.
    expect(nomesNaTela()[0]).toBe('Criação e montagem de mesa');
    expect(screen.getByText('3 de 3 ofertas')).toBeInTheDocument();
  });

  it('a oferta que a busca no Guru trouxe aparece mesmo com a lista parada', async () => {
    catalogoDoBanco = [VENDIDA, NOVA_DO_GURU];
    gravarGrupoPeloBanco();
    banco.invoke.mockImplementation(async () => {
      catalogoDoBanco = [...catalogoDoBanco, NOVA_DA_BUSCA];
      return { data: { ok: true, completa: true, ofertas_novas: 1, novas: [{ oferta_id: NOVA_DA_BUSCA.oferta_id, nome: 'Escola PRO lote 3', produto_nome: 'Escola PRO' }] }, error: null };
    });
    abrir();
    await darGrupo();

    fireEvent.click(screen.getByRole('button', { name: 'Atualizar ofertas' }));
    await waitFor(() => expect(nomesNaTela()).toContain('Escola PRO lote 3'), ESPERA);
    expect(screen.getByText('3 de 3 ofertas')).toBeInTheDocument();
  });
});

describe('o diálogo Adicionar oferta do Kirvano', { timeout: 30_000 }, () => {
  const PRINCIPAL = {
    oferta_uuid: 'd3fd8939-3151-493c-a95b-18031153232a', oferta_id: 'kirvano:d3fd8939-3151-493c-a95b-18031153232a',
    produto_id: 'kirvano:67611187-0000-4000-8000-000000000001', produto_nome: 'Criação e montagem de mesa',
    valor: 359, checkout_url: 'https://pay.kirvano.com/d3fd8939-3151-493c-a95b-18031153232a', ja_existe: false, tem_vendas: false,
  };
  const BUMP = {
    oferta_uuid: '50db6f54-ca34-4e08-a7e3-ec711236620d', oferta_id: 'kirvano:50db6f54-ca34-4e08-a7e3-ec711236620d',
    nome: 'Aproveite e compre junto', produto_id: 'kirvano:dac882c5-43ed-4bcd-9db3-290c55dee409',
    produto_nome: 'Mesas & Receitas', valor: 239, ja_existe: false,
  };
  const LINK = 'https://pay.kirvano.com/d3fd8939-3151-493c-a95b-18031153232a';

  const adicionadaPeloBanco = (args: unknown) => {
    const a = args as { p_oferta: string; p_produto_id: string; p_nome: string | null };
    return {
      data: { oferta_id: `kirvano:${a.p_oferta}`, produto_id: a.p_produto_id, nome: a.p_nome ?? '', produto_nome: null, ja_existia: false, tem_vendas: false },
      error: null,
    };
  };

  /** Abre a tela, o diálogo, cola o link e lê. */
  const lerLink = async (link = LINK) => {
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Adicionar oferta do Kirvano' }, ESPERA));
    const dialogo = await screen.findByRole('dialog', {}, ESPERA);
    const campo = within(dialogo).getByLabelText('Link do checkout');
    expect(campo).toHaveAttribute('placeholder', 'https://pay.kirvano.com/...');
    expect(within(dialogo).getByRole('button', { name: 'Ler link' })).toBeDisabled();
    fireEvent.change(campo, { target: { value: link } });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Ler link' }));
    return dialogo;
  };

  it('link lido com 1 order bump: Adicionar grava a oferta e o bump com os argumentos exatos', async () => {
    banco.invoke.mockResolvedValue({ data: { ok: true, lida: true, motivo: null, oferta: PRINCIPAL, order_bumps: [BUMP] }, error: null });
    respostasDasRpcs.guru_oferta_kirvano_adicionar = adicionadaPeloBanco;
    const dialogo = await lerLink();
    expect(await within(dialogo).findByText('Criação e montagem de mesa · R$ 359,00', {}, ESPERA)).toBeInTheDocument();
    expect(banco.invoke).toHaveBeenCalledWith('guru-ofertas', { body: { modo: 'kirvano_ler', link: LINK } });
    // O toLocaleString põe espaço não separável depois do "R$": por isso \s.
    const caixaDoBump = within(dialogo).getByRole('checkbox', { name: /^Mesas & Receitas · R\$\s239,00$/ });
    expect(caixaDoBump).toBeChecked();
    const nome = within(dialogo).getByLabelText('Nome da oferta');
    expect(nome).toHaveAttribute('placeholder', 'Criação e montagem de mesa');
    expect(nome).toHaveAttribute('maxLength', '200');
    fireEvent.change(nome, { target: { value: '  Mesa completa   lote 1 ' } });
    const leituras = leiturasDoCatalogo();

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Adicionar' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Oferta do Kirvano adicionada com 1 order bump.',
      { description: 'Mesa completa lote 1' }), ESPERA);
    expect(chamadasDe('guru_oferta_kirvano_adicionar')).toEqual([
      {
        p_oferta: 'd3fd8939-3151-493c-a95b-18031153232a', p_produto_id: 'kirvano:67611187-0000-4000-8000-000000000001',
        p_produto_nome: 'Criação e montagem de mesa', p_nome: 'Mesa completa lote 1', p_valor: 359,
      },
      {
        p_oferta: '50db6f54-ca34-4e08-a7e3-ec711236620d', p_produto_id: 'kirvano:dac882c5-43ed-4bcd-9db3-290c55dee409',
        p_produto_nome: 'Mesas & Receitas', p_nome: 'Mesas & Receitas (order bump)', p_valor: 239,
      },
    ]);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), ESPERA);
    await waitFor(() => expect(leiturasDoCatalogo()).toBeGreaterThan(leituras), ESPERA);
  });

  it('bump desmarcado não vai e bump já na lista vem travado', async () => {
    banco.invoke.mockResolvedValue({
      data: { ok: true, lida: true, motivo: null, oferta: PRINCIPAL, order_bumps: [BUMP, { ...BUMP, oferta_uuid: 'b2', oferta_id: 'kirvano:b2', produto_nome: 'Outro', ja_existe: true }] },
      error: null,
    });
    respostasDasRpcs.guru_oferta_kirvano_adicionar = adicionadaPeloBanco;
    const dialogo = await lerLink();
    const outro = await within(dialogo).findByRole('checkbox', { name: /^Outro · R\$\s239,00 \(já está na lista\)$/ }, ESPERA);
    expect(outro).not.toBeChecked();
    expect(outro).toBeDisabled();
    fireEvent.click(within(dialogo).getByRole('checkbox', { name: /^Mesas & Receitas · R\$\s239,00$/ }));
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Adicionar' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Oferta do Kirvano adicionada.',
      { description: 'Criação e montagem de mesa' }), ESPERA);
    expect(chamadasDe('guru_oferta_kirvano_adicionar')).toEqual([expect.objectContaining({ p_oferta: PRINCIPAL.oferta_uuid, p_nome: null })]);
  });

  it('a oferta já está na lista: não regrava a principal, só o bump', async () => {
    banco.invoke.mockResolvedValue({
      data: { ok: true, lida: true, motivo: null, oferta: { ...PRINCIPAL, ja_existe: true, tem_vendas: true }, order_bumps: [BUMP] },
      error: null,
    });
    respostasDasRpcs.guru_oferta_kirvano_adicionar = adicionadaPeloBanco;
    const dialogo = await lerLink();
    expect(await within(dialogo).findByText('Esta oferta já está na lista.', {}, ESPERA)).toBeInTheDocument();
    expect(within(dialogo).queryByLabelText('Nome da oferta')).not.toBeInTheDocument();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Adicionar' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('1 order bump do Kirvano adicionado.',
      { description: 'Criação e montagem de mesa' }), ESPERA);
    expect(chamadasDe('guru_oferta_kirvano_adicionar')).toEqual([expect.objectContaining({ p_oferta: BUMP.oferta_uuid })]);
  });

  it('a oferta já está na lista e não tem bump: nada para gravar', async () => {
    banco.invoke.mockResolvedValue({
      data: { ok: true, lida: true, motivo: null, oferta: { ...PRINCIPAL, ja_existe: true }, order_bumps: [] },
      error: null,
    });
    const dialogo = await lerLink();
    expect(await within(dialogo).findByText('Esta oferta já está na lista.', {}, ESPERA)).toBeInTheDocument();
    expect(within(dialogo).getByRole('button', { name: 'Adicionar' })).toBeDisabled();
  });

  it('leitura da página falhou: escolhe o produto do Kirvano na lista e só então grava', async () => {
    banco.invoke.mockResolvedValue({
      data: {
        ok: true, lida: false, motivo: 'Não foi possível ler a página do Kirvano. Escolha o produto desta oferta.',
        oferta: { ...PRINCIPAL, produto_id: null, produto_nome: null, valor: null }, order_bumps: [],
      },
      error: null,
    });
    produtosDoKirvano = {
      data: [
        { produto_id: 'kirvano:dac882c5-43ed-4bcd-9db3-290c55dee409', nome: 'Mesas & Receitas' },
        { produto_id: 'kirvano:5ddcf525-5533-4d89-8f33-92c410556f20', nome: 'Vendendo encomendas de final do ano' },
      ],
      error: null,
    };
    respostasDasRpcs.guru_oferta_kirvano_adicionar = adicionadaPeloBanco;
    const dialogo = await lerLink();
    expect(await within(dialogo).findByText('Não foi possível ler a página do Kirvano. Escolha o produto desta oferta.', {}, ESPERA))
      .toHaveClass('text-warning');
    const seletor = await within(dialogo).findByTitle('O produto do Kirvano desta oferta', {}, ESPERA);
    expect(seletor).toHaveTextContent('Escolha o produto');
    expect(within(dialogo).getByRole('button', { name: 'Adicionar' })).toBeDisabled();
    // Só os produtos do Kirvano, por nome.
    const passos = banco.tabela.mock.calls.find(([nome]) => nome === 'guru_produtos')![1];
    expect(passos).toEqual(['select(["produto_id, nome"])', 'like(["produto_id","kirvano:%"])', 'order(["nome"])']);

    fireEvent.keyDown(seletor, { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Mesas & Receitas' }, ESPERA));
    await waitFor(() => expect(within(dialogo).getByRole('button', { name: 'Adicionar' })).not.toBeDisabled(), ESPERA);
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Adicionar' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Oferta do Kirvano adicionada.',
      { description: 'Mesas & Receitas' }), ESPERA);
    expect(chamadasDe('guru_oferta_kirvano_adicionar')).toEqual([{
      p_oferta: PRINCIPAL.oferta_uuid, p_produto_id: 'kirvano:dac882c5-43ed-4bcd-9db3-290c55dee409',
      p_produto_nome: null, p_nome: null, p_valor: null,
    }]);
  });

  it('leitura falhou e o sistema não conhece produto do Kirvano: não dá para gravar', async () => {
    banco.invoke.mockResolvedValue({
      data: { ok: true, lida: false, motivo: null, oferta: { ...PRINCIPAL, produto_id: null, produto_nome: null }, order_bumps: [] },
      error: null,
    });
    const dialogo = await lerLink();
    expect(await within(dialogo).findByText('Nenhum produto do Kirvano no sistema ainda. Tente ler o link de novo mais tarde.', {}, ESPERA))
      .toBeInTheDocument();
    expect(within(dialogo).getByRole('button', { name: 'Adicionar' })).toBeDisabled();
  });

  it('o Kirvano não achou a oferta: mostra a frase e não grava nada', async () => {
    banco.invoke.mockResolvedValue({
      data: { ok: false, codigo: 'nao_encontrada', erro: 'O Kirvano não encontrou esta oferta. Confira o link do checkout.' },
      error: null,
    });
    const dialogo = await lerLink();
    expect(await within(dialogo).findByRole('alert', {}, ESPERA))
      .toHaveTextContent('O Kirvano não encontrou esta oferta. Confira o link do checkout.');
    expect(within(dialogo).getByRole('button', { name: 'Adicionar' })).toBeDisabled();
    expect(chamadasDe('guru_oferta_kirvano_adicionar')).toEqual([]);
  });

  it('link que não é do Kirvano: a frase da função embaixo do campo', async () => {
    banco.invoke.mockResolvedValue({
      data: { ok: false, codigo: 'link_invalido', erro: 'Cole o link do checkout do Kirvano, como https://pay.kirvano.com/...' },
      error: null,
    });
    const dialogo = await lerLink('https://evil.com/d3fd8939-3151-493c-a95b-18031153232a');
    expect(await within(dialogo).findByRole('alert', {}, ESPERA))
      .toHaveTextContent('Cole o link do checkout do Kirvano, como https://pay.kirvano.com/...');
  });

  it('mudar o link depois de ler descarta a leitura', async () => {
    banco.invoke.mockResolvedValue({ data: { ok: true, lida: true, motivo: null, oferta: PRINCIPAL, order_bumps: [] }, error: null });
    const dialogo = await lerLink();
    await within(dialogo).findByText('Criação e montagem de mesa · R$ 359,00', {}, ESPERA);
    fireEvent.change(within(dialogo).getByLabelText('Link do checkout'), { target: { value: `${LINK}x` } });
    expect(within(dialogo).queryByText('Criação e montagem de mesa · R$ 359,00')).not.toBeInTheDocument();
    expect(within(dialogo).getByRole('button', { name: 'Adicionar' })).toBeDisabled();
  });

  it('o banco recusa: avisa a frase, o diálogo continua aberto', async () => {
    banco.invoke.mockResolvedValue({ data: { ok: true, lida: true, motivo: null, oferta: PRINCIPAL, order_bumps: [] }, error: null });
    // Sem resposta cadastrada, a RPC responde PGRST202 (banco sem a migração).
    const dialogo = await lerLink();
    await within(dialogo).findByText('Criação e montagem de mesa · R$ 359,00', {}, ESPERA);
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Adicionar' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(
      'A adição de ofertas do Kirvano ainda não está disponível: falta aplicar no banco a atualização das ofertas.'), ESPERA);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await waitFor(() => expect(within(dialogo).getByRole('button', { name: 'Adicionar' })).not.toBeDisabled(), ESPERA);
  });

  it('a RPC diz que a oferta já estava: aviso azul em vez de "adicionada"', async () => {
    banco.invoke.mockResolvedValue({ data: { ok: true, lida: true, motivo: null, oferta: PRINCIPAL, order_bumps: [] }, error: null });
    respostasDasRpcs.guru_oferta_kirvano_adicionar = (args) => ({
      ...adicionadaPeloBanco(args), data: { ...(adicionadaPeloBanco(args).data), ja_existia: true },
    });
    const dialogo = await lerLink();
    await within(dialogo).findByText('Criação e montagem de mesa · R$ 359,00', {}, ESPERA);
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Adicionar' }));
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith('Esta oferta do Kirvano já estava na lista.'), ESPERA);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('a leitura não está publicada: a frase embaixo do campo', async () => {
    banco.invoke.mockResolvedValue({ data: null, error: new FunctionsHttpError({ status: 404 }) });
    const dialogo = await lerLink();
    expect(await within(dialogo).findByRole('alert', {}, ESPERA))
      .toHaveTextContent('A leitura do link do Kirvano ainda não está publicada.');
  });

  it('leitura falhou: mostra o código que vai ser gravado; numa oferta que já está na lista, não manda escolher nada', async () => {
    const falhou = {
      ok: true, lida: false, motivo: 'Não foi possível ler a página do Kirvano. Escolha o produto desta oferta.',
      oferta: { ...PRINCIPAL, produto_id: null, produto_nome: null, valor: null }, order_bumps: [],
    };
    banco.invoke.mockResolvedValue({ data: falhou, error: null });
    let dialogo = await lerLink();
    expect(await within(dialogo).findByText(PRINCIPAL.oferta_id, {}, ESPERA)).toBeInTheDocument();
    expect(within(dialogo).getByText(/^Código da oferta:/)).toBeInTheDocument();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), ESPERA);

    banco.invoke.mockResolvedValue({ data: { ...falhou, oferta: { ...falhou.oferta, ja_existe: true } }, error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar oferta do Kirvano' }));
    dialogo = await screen.findByRole('dialog', {}, ESPERA);
    fireEvent.change(within(dialogo).getByLabelText('Link do checkout'), { target: { value: LINK } });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Ler link' }));
    expect(await within(dialogo).findByText('Esta oferta já está na lista.', {}, ESPERA)).toBeInTheDocument();
    expect(within(dialogo).queryByText(/Escolha o produto desta oferta/)).not.toBeInTheDocument();
    expect(within(dialogo).queryByTitle('O produto do Kirvano desta oferta')).not.toBeInTheDocument();
    expect(within(dialogo).getByRole('button', { name: 'Adicionar' })).toBeDisabled();
  });

  it('lida mas sem o nome do produto: o dono escolhe o produto (o banco recusaria produto novo sem nome)', async () => {
    banco.invoke.mockResolvedValue({
      data: { ok: true, lida: true, motivo: null, oferta: { ...PRINCIPAL, produto_nome: null }, order_bumps: [] },
      error: null,
    });
    produtosDoKirvano = { data: [{ produto_id: 'kirvano:dac882c5-43ed-4bcd-9db3-290c55dee409', nome: 'Mesas & Receitas' }], error: null };
    const dialogo = await lerLink();
    expect(await within(dialogo).findByTitle('O produto do Kirvano desta oferta', {}, ESPERA)).toBeInTheDocument();
    expect(within(dialogo).getByRole('button', { name: 'Adicionar' })).toBeDisabled();
  });

  it('a principal grava e o bump falha: a nova tentativa manda só o bump, sem dizer que a principal "já estava"', async () => {
    banco.invoke.mockResolvedValue({ data: { ok: true, lida: true, motivo: null, oferta: PRINCIPAL, order_bumps: [BUMP] }, error: null });
    let falharBump = true;
    respostasDasRpcs.guru_oferta_kirvano_adicionar = (args) => {
      const a = args as { p_oferta: string };
      if (a.p_oferta === BUMP.oferta_uuid && falharBump) {
        return { data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } };
      }
      return adicionadaPeloBanco(args);
    };
    const dialogo = await lerLink();
    await within(dialogo).findByText('Criação e montagem de mesa · R$ 359,00', {}, ESPERA);
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Adicionar' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Não foi possível adicionar a oferta: canceling statement due to statement timeout.'), ESPERA);
    // A principal entrou: o diálogo passa a dizer isso e o campo do nome some.
    expect(await within(dialogo).findByText('Esta oferta já está na lista.', {}, ESPERA)).toBeInTheDocument();
    expect(within(dialogo).queryByLabelText('Nome da oferta')).not.toBeInTheDocument();

    falharBump = false;
    await waitFor(() => expect(within(dialogo).getByRole('button', { name: 'Adicionar' })).not.toBeDisabled(), ESPERA);
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Adicionar' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('1 order bump do Kirvano adicionado.',
      { description: 'Criação e montagem de mesa' }), ESPERA);
    expect(toast.info).not.toHaveBeenCalled();
    // Principal, bump (falhou) e bump de novo: a principal não foi regravada.
    expect(chamadasDe('guru_oferta_kirvano_adicionar').map((a) => (a as { p_oferta: string }).p_oferta))
      .toEqual([PRINCIPAL.oferta_uuid, BUMP.oferta_uuid, BUMP.oferta_uuid]);
  });

  it('o resultado da leitura é anunciado ao leitor de tela', async () => {
    banco.invoke.mockResolvedValue({ data: { ok: true, lida: true, motivo: null, oferta: PRINCIPAL, order_bumps: [] }, error: null });
    const dialogo = await lerLink();
    const produto = await within(dialogo).findByText('Criação e montagem de mesa · R$ 359,00', {}, ESPERA);
    expect(produto.closest('[aria-live="polite"]')).not.toBeNull();
  });
});

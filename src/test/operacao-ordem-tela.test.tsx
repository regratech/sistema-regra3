// A tela da operação: quem ordena as ações de uma etapa, o que fica gravado e
// como se volta à ordem do admin.
//
// O PEDIDO (06/10/2026): ordenação em todas as tabelas, para o admin e para os
// usuários. A ordem que o admin monta no modelo desce para as operações que já
// existem, menos nas etapas que o buffet ordenou do jeito dele; e cada etapa
// assim tem um botão para voltar à ordem do admin.
//
// O que se prova aqui:
//   - o dono, o admin da equipe e o admin do Regra 3 ordenam pelo cabeçalho a
//     etapa INTEIRA (ações do método e ocultas inclusive), e a tela grava pela
//     RPC com coluna e direção, sem tirar a etapa do lugar;
//   - membro leitura e editor não ordenam: sem clique, sem "Ordenar", sem voltar;
//     e enquanto o vínculo carrega ninguém ordena;
//   - a seta e o botão de voltar vêm da marca do banco (sobrevivem ao F5); a
//     marca de uma coluna que saiu da etapa mantém o voltar, mas não a seta;
//   - voltar à ordem do admin chama o banco e relê a lista;
//   - no celular o botão "Ordenar" oferece as mesmas colunas da tabela;
//   - se o banco recusa, a tela avisa e relê, e a marca otimista volta ao que
//     era mesmo quando a releitura também cai;
//   - a ação nova entra SEMPRE pelo prazo (parte 4, 06/10/2026: "por padrão
//     deixa sempre na ordem do mais recente para o mais distante"), inclusive
//     na etapa fora da ordem de entrega: 45, 45, 50, 20 recebe a de 30 depois
//     da de 50. Ela ganha um número entre as vizinhas sem tirar a etapa do
//     lugar, e a etapa nova vai para o fim;
//   - a única exceção é a etapa ordenada por OUTRA coluna (a marca do banco ou
//     o último clique, Dias e Entrega ao contrário inclusive): a nova vai para
//     o fim. "Dias" e "Entrega" crescentes não são exceção, mesmo com o id da
//     coluna ('sys-dias') diferente da chave ('dias'); marca sem coluna e marca
//     de coluna que saiu da etapa também não;
//   - o prazo da nova é perguntado ANTES de criar (é dele que sai o lugar), a
//     vaga é aberta antes da criação e, se cair no meio, a tela avisa e relê;
//     mudar o prazo ou a data depois, na linha, não move a linha (nem na
//     releitura); e o "Adicionar ação" espera a marca das etapas e as colunas
//     chegarem;
//   - a ação que só tem a data de entrega (criada sem prazo, com a data posta
//     depois) conta pela data, como no evento e no banco: a nova não passa por
//     cima dela;
//   - "Aplicar ações padrão" só aparece para quem ordena a etapa (abrir a vaga
//     muda o número de ações dos outros) e, se cair no meio, a tela relê.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ColunaPersonalizada } from '@/lib/colunas-store';
import type { Operacao, OperacaoAcao, OperacaoTipo } from '@/lib/operacoes-store';
import type { MarcaDeOrdemPropria } from '@/lib/ordem-propria';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({}), db: () => ({}) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/acoes-ao-vivo', () => ({ marcarDigitacao: vi.fn() }));

let admin = false;
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: admin, loading: false }) }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'dono', email: 'buffet@teste.com', user_metadata: { nome: 'Dona' } } }),
}));

// Quem está olhando: o dono (null) ou um membro da equipe com o papel dado.
// `carregando` imita o vínculo ainda chegando: o hook real devolve
// `isMember: false` nesse instante, igual ao dono.
type Papel = 'leitura' | 'editor' | 'admin_equipe';
let papel: Papel | null = null;
let carregando = false;
vi.mock('@/hooks/use-membership', () => ({
  useMembership: () => ({
    isMember: papel !== null,
    ownerId: papel ? 'dono' : null,
    name: papel ? 'Carla' : 'Dona',
    role: papel,
    canEdit: papel === 'editor' || papel === 'admin_equipe',
    isEditor: papel === 'editor',
    isTeamAdmin: papel === 'admin_equipe',
    loading: carregando,
  }),
}));
vi.mock('@/hooks/use-acesso', () => ({ useAcesso: () => ({ pode: () => true }) }));
vi.mock('@/components/ColunasPersonalizadasDialog', () => ({ default: () => null }));
vi.mock('@/components/financeiro/FinanceiroDaOperacao', () => ({ default: () => null }));
vi.mock('@/components/operacoes/OperacaoFormDialog', () => ({ default: () => null }));

// ── Dados ─────────────────────────────────────────────────────────────────

const TIPOS: OperacaoTipo[] = [
  { key: 'social', label: 'Social', color: '#C8912E', sort_order: 10, active: true, pacote_categoria: null, pacote_subcategoria: null },
];

const OPERACAO: Operacao = {
  id: 'op1', user_id: 'dono', name: 'Casamento Ana e Pedro', event_date: '2026-11-20', tipo_key: 'social',
  cliente_id: null, cliente_nome: '', lead_id: null, titulo_negocio: '', convidados: null, valor_proposta: null,
  local_evento: '', responsavel_usuario_id: null, responsible: '', notes: '',
  created_at: '2026-09-28T12:00:00Z', updated_at: '2026-09-28T12:00:00Z',
};

const PRE = 'Pré-produção';
const DIA = 'Dia do evento';

const acao = (over: Partial<OperacaoAcao>): OperacaoAcao => ({
  id: 'x', operacao_id: 'op1', user_id: 'dono', bloco: PRE, what_to_do: '', days_to_delivery: 10,
  delivery_date: '2026-11-10', status: 'Pendente', responsavel_usuario_id: null, responsible: '',
  campos_extras: {}, notes: '', sort_order: 10, is_user_created: false, editable: false, hideable: false,
  hidden: false, ...over,
});

// Como o banco devolve (por sort_order): a etapa "Dia do evento" tem um número
// no MEIO dos da pré-produção (20). A pré-produção aparece primeiro porque tem
// o menor número, e é esse lugar que a ordenação não pode mudar. O "Dia do
// evento" tem duas ações fora da ordem do alfabeto: se alguém mexesse nela, a
// tela mostraria. Os prazos da pré-produção (2, 15, 30) estão fora da ordem de
// entrega de propósito: o clique em "Dias" tem que mudar a ordem gravada para
// provar alguma coisa.
const montarAcoes = (): OperacaoAcao[] => [
  acao({ id: 'p1', what_to_do: 'Contratar garçons', sort_order: 10, days_to_delivery: 2, campos_extras: { 'col-aprov': 'Aprovado' } }),
  acao({ id: 'd1', bloco: DIA, what_to_do: 'Montar o salão', sort_order: 20, days_to_delivery: 0 }),
  acao({ id: 'p2', what_to_do: 'Alugar louças', sort_order: 30, days_to_delivery: 15, campos_extras: { 'col-aprov': 'A fazer' } }),
  // Da casa e oculta: entra na ordem igual às outras.
  acao({
    id: 'p3', what_to_do: 'Fazer faxina', sort_order: 40, days_to_delivery: 30,
    is_user_created: true, editable: true, hideable: true, hidden: true,
    campos_extras: { 'col-aprov': 'Em aprovação' },
  }),
  acao({ id: 'd2', bloco: DIA, what_to_do: 'Acender as velas', sort_order: 50, days_to_delivery: 0 }),
];
let acoes: OperacaoAcao[] = [];

const getAcoesDaOperacao = vi.fn(async (_id: string) => acoes);
// O banco das ações, em miniatura: gravar muda `acoes`, que volta na ordem da
// consulta (`sort_order`, depois a criação). A releitura da tela mostra então
// onde a ação nova e as que abriram a vaga foram parar de verdade.
const naOrdemDoBanco = (lista: OperacaoAcao[]) => lista
  .map((a, i) => ({ a, i }))
  .sort((x, y) => x.a.sort_order - y.a.sort_order || x.i - y.i)
  .map((x) => x.a);
const gravarNoBanco = async (idDaAcao: string, patch: Partial<OperacaoAcao>) => {
  acoes = naOrdemDoBanco(acoes.map((a) => (a.id === idDaAcao ? { ...a, ...patch } : a)));
};
const addAcao = vi.fn(async (a: Partial<OperacaoAcao>) => {
  const nova = { ...acao(a), id: 'nova' };
  acoes = naOrdemDoBanco([...acoes, nova]);
  return nova;
});
const updateAcao = vi.fn(gravarNoBanco);
// A conta de onde cada ação padrão entra tem teste próprio
// (acoes-em-lote-pelo-prazo.test.ts): aqui só importa quem vê o botão.
const aplicarPadraoDoTipo = vi.fn(async (_id: string) => 2);
vi.mock('@/lib/operacoes-store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/operacoes-store')>()),
  getTipos: vi.fn(async () => TIPOS),
  getOperacao: vi.fn(async () => OPERACAO),
  getAcoesDaOperacao: (id: string) => getAcoesDaOperacao(id),
  addAcao: (a: Partial<OperacaoAcao>) => addAcao(a),
  updateAcao: (id: string, patch: Partial<OperacaoAcao>) => updateAcao(id, patch),
  aplicarPadraoDoTipo: (id: string) => aplicarPadraoDoTipo(id),
  empresaDoDono: vi.fn(async () => 'emp'),
  getEquipeDoBuffet: vi.fn(async () => []),
  meuUsuarioId: vi.fn(async () => 'u-carla'),
  degustacaoDaOperacao: vi.fn(async () => null),
}));

const nativa = (chave: string, label: string): ColunaPersonalizada => ({
  id: `sys-${chave}`, label, tipo: 'sistema', opcoes: [], escopo: 'ambos', etapas: [],
  sort_order: 0, active: true, sistema: true, chave: chave as ColunaPersonalizada['chave'],
  suggested_event_id: null, operacao_tipo_key: null, pacote_categoria: null,
  pacote_subcategoria: null, evento_id: null, todas_etapas: false,
});
// Uma coluna de lista só da pré-produção: ordena pela ordem das OPÇÕES (a do
// trabalho), não pelo alfabeto. A regra mora em acoes-ordem.ts; aqui se prova
// que a tela da operação entrega a coluna inteira para ela.
const APROVACAO: ColunaPersonalizada = {
  ...nativa('x', 'Aprovação'), id: 'col-aprov', tipo: 'dropdown', sistema: false, chave: null,
  escopo: 'operacao', etapas: [PRE], opcoes: ['A fazer', 'Em aprovação', 'Aprovado'],
};
const COLUNAS = [
  nativa('what_to_do', 'O que fazer'), nativa('responsavel', 'Responsável'), nativa('dias', 'Dias'),
  nativa('data', 'Entrega'), nativa('status', 'Status'), APROVACAO,
];
vi.mock('@/lib/colunas-store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/colunas-store')>()),
  listarColunas: vi.fn(async () => COLUNAS),
}));

// O banco da ordem, em miniatura: ordenar grava a marca, voltar apaga.
let marcas = new Map<string, MarcaDeOrdemPropria>();
const listarBlocosComOrdemPropria = vi.fn(async (_alvo: unknown) => new Map(marcas));
const ordenarBlocoOperacao = vi.fn(async (
  _op: string, bloco: string, _ids: readonly string[], coluna?: string | null, direcao?: 'asc' | 'desc' | null,
) => { marcas.set(bloco, { coluna: coluna ?? null, direcao: direcao ?? null }); });
const voltarOrdemPadraoOperacao = vi.fn(async (_op: string, bloco: string) => { marcas.delete(bloco); });
vi.mock('@/lib/ordem-propria', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/ordem-propria')>()),
  listarBlocosComOrdemPropria: (alvo: unknown) => listarBlocosComOrdemPropria(alvo),
  ordenarBlocoOperacao: (
    op: string, bloco: string, ids: readonly string[], coluna?: string | null, direcao?: 'asc' | 'desc' | null,
  ) => ordenarBlocoOperacao(op, bloco, ids, coluna, direcao),
  voltarOrdemPadraoOperacao: (op: string, bloco: string) => voltarOrdemPadraoOperacao(op, bloco),
}));

import { toast } from 'sonner';
import { FALTA_ATUALIZAR_O_BANCO } from '@/lib/ordem-propria';
import { SEM_PERMISSAO_PARA_ABRIR_A_VAGA } from '@/lib/operacoes-store';
import { estaNaOrdemDeEntrega, posicaoPelaEntrega } from '@/lib/acoes-ordem';
import { listarColunas } from '@/lib/colunas-store';
import OperacaoDetalhePage, { lugarDaAcaoNova, type LugarDaAcaoNova } from '@/pages/OperacaoDetalhePage';

const abrir = async () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/operacoes/op1']}>
        <Routes><Route path="/operacoes/:id" element={<OperacaoDetalhePage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findAllByText(PRE);
  // As marcas chegam numa consulta à parte: espera a primeira leitura.
  await waitFor(() => expect(listarBlocosComOrdemPropria).toHaveBeenCalled());
  return qc;
};

/** Os `sort_order` que ficaram no cache da operação, por id da ação. */
const numerosNoCache = (qc: QueryClient) => Object.fromEntries(
  (qc.getQueryData<OperacaoAcao[]>(['operacao-acoes', 'op1']) ?? []).map((a) => [a.id, a.sort_order]),
);

/** A tabela da etapa (só a versão desktop; a do celular é a mesma lista). */
const tabelaDa = (bloco: string) => screen.getAllByText(bloco)[0].closest('div.glass')!.querySelector('table')!;

/** O cartão da etapa no desktop (cabeçalho + tabela). */
const cartaoDa = (bloco: string) => screen.getAllByText(bloco)[0].closest('div.glass') as HTMLElement;

/** Os textos de "O que fazer", na ordem em que a tela mostra. */
const ordemNaTela = (bloco: string) =>
  Array.from(tabelaDa(bloco).querySelectorAll('tbody tr'))
    .map((tr) => (tr.querySelector('input[type="text"]') as HTMLInputElement | null)?.value
      ?? tr.querySelector('td span.relative')?.textContent?.trim() ?? '');

/** As etapas do desktop, na ordem em que aparecem. */
const etapasNaTela = () =>
  Array.from(document.querySelectorAll('div.hidden.md\\:block > div.glass h3'))
    .map((h) => h.textContent?.replace('(oculto)', '').trim());

const cabecalho = (bloco: string, label: string) =>
  within(tabelaDa(bloco)).getByRole('columnheader', { name: new RegExp(label) });

beforeEach(() => {
  vi.clearAllMocks();
  admin = false;
  papel = null;
  carregando = false;
  acoes = montarAcoes();
  marcas = new Map();
});

describe('quem pode ordenar', { timeout: 20_000 }, () => {
  it('o dono ordena a etapa inteira pelo cabeçalho, ações do método e ocultas inclusive', async () => {
    const qc = await abrir();
    expect(ordemNaTela(PRE)).toEqual(['Contratar garçons', 'Alugar louças', 'Fazer faxina']);

    fireEvent.click(cabecalho(PRE, 'O que fazer'));

    // Grava pela RPC com TODAS as ações da etapa, na ordem nova, e a coluna.
    await waitFor(() => expect(ordenarBlocoOperacao).toHaveBeenCalledWith(
      'op1', PRE, ['p2', 'p1', 'p3'], 'sys-what_to_do', 'asc',
    ));
    expect(ordemNaTela(PRE)).toEqual(['Alugar louças', 'Contratar garçons', 'Fazer faxina']);
    expect(cabecalho(PRE, 'O que fazer')).toHaveAttribute('aria-sort', 'ascending');
    // A etapa não sai do lugar: ela reaproveita os PRÓPRIOS números (10, 30,
    // 40), como o banco faz. Renumerar 10, 20, 30 a intercalaria com o 20 do
    // "Dia do evento", e a tela não mostraria (agrupa pela ordem da lista);
    // por isso a prova é o número no cache. A outra etapa fica intocada.
    await waitFor(() => expect(numerosNoCache(qc)).toEqual({ p2: 10, d1: 20, p1: 30, p3: 40, d2: 50 }));
    expect(etapasNaTela()).toEqual([PRE, DIA]);
    expect(ordemNaTela(DIA)).toEqual(['Montar o salão', 'Acender as velas']);

    // O segundo clique na mesma coluna inverte, nos mesmos números.
    fireEvent.click(cabecalho(PRE, 'O que fazer'));
    await waitFor(() => expect(ordenarBlocoOperacao).toHaveBeenLastCalledWith(
      'op1', PRE, ['p3', 'p1', 'p2'], 'sys-what_to_do', 'desc',
    ));
    expect(ordemNaTela(PRE)).toEqual(['Fazer faxina', 'Contratar garçons', 'Alugar louças']);
    await waitFor(() => expect(numerosNoCache(qc)).toEqual({ p3: 10, d1: 20, p1: 30, p2: 40, d2: 50 }));
    expect(etapasNaTela()).toEqual([PRE, DIA]);
    expect(ordemNaTela(DIA)).toEqual(['Montar o salão', 'Acender as velas']);
  });

  it('coluna de lista ordena pela ordem das opções, não pelo alfabeto', async () => {
    await abrir();
    fireEvent.click(cabecalho(PRE, 'Aprovação'));
    // A fazer, Em aprovação, Aprovado (o alfabeto poria "Aprovado" em segundo).
    await waitFor(() => expect(ordenarBlocoOperacao).toHaveBeenCalledWith(
      'op1', PRE, ['p2', 'p3', 'p1'], 'col-aprov', 'asc',
    ));
  });

  it('o admin da equipe também ordena', async () => {
    papel = 'admin_equipe';
    await abrir();
    fireEvent.click(cabecalho(PRE, 'Dias'));
    // Crescente é o que vence antes primeiro: 30, 15, 2.
    await waitFor(() => expect(ordenarBlocoOperacao).toHaveBeenCalledWith(
      'op1', PRE, ['p3', 'p2', 'p1'], 'sys-dias', 'asc',
    ));
  });

  it('o admin do Regra 3 ordena e continua arrastando as colunas', async () => {
    admin = true;
    await abrir();
    const th = cabecalho(PRE, 'O que fazer');
    expect(th).toHaveAttribute('draggable', 'true');
    fireEvent.click(th);
    await waitFor(() => expect(ordenarBlocoOperacao).toHaveBeenCalledWith(
      'op1', PRE, ['p2', 'p1', 'p3'], 'sys-what_to_do', 'asc',
    ));
  });

  it.each(['leitura', 'editor'] as const)('membro %s não ordena: sem clique, sem "Ordenar", sem voltar', async (p) => {
    papel = p;
    marcas = new Map([[PRE, { coluna: 'sys-dias', direcao: 'desc' }]]);
    await abrir();
    const th = cabecalho(PRE, 'O que fazer');
    expect(th).not.toHaveAttribute('tabindex');
    expect(th).not.toHaveAttribute('aria-sort');
    fireEvent.click(th);
    expect(ordenarBlocoOperacao).not.toHaveBeenCalled();
    expect(ordemNaTela(PRE)).toEqual(['Contratar garçons', 'Alugar louças', 'Fazer faxina']);
    expect(screen.queryByTitle('Ordenar')).toBeNull();
    expect(screen.queryByTitle('Voltar à ordem do admin')).toBeNull();
  });

  it('enquanto o vínculo carrega, ninguém ordena', async () => {
    // Nesse instante o hook ainda não sabe que é um membro (isMember falso,
    // como o dono). Sem a trava, o membro leitura via o cabeçalho clicável.
    carregando = true;
    marcas = new Map([[PRE, { coluna: 'sys-dias', direcao: 'desc' }]]);
    await abrir();
    const th = cabecalho(PRE, 'O que fazer');
    expect(th).not.toHaveAttribute('tabindex');
    expect(th).not.toHaveAttribute('aria-sort');
    expect(cabecalho(PRE, 'Dias')).not.toHaveAttribute('aria-sort');
    fireEvent.click(th);
    expect(ordenarBlocoOperacao).not.toHaveBeenCalled();
    expect(ordemNaTela(PRE)).toEqual(['Contratar garçons', 'Alugar louças', 'Fazer faxina']);
    expect(screen.queryByTitle('Ordenar')).toBeNull();
    expect(screen.queryByTitle('Voltar à ordem do admin')).toBeNull();
  });
});

describe('a marca e o voltar à ordem do admin', { timeout: 20_000 }, () => {
  it('sem marca, nenhuma etapa mostra o botão de voltar', async () => {
    await abrir();
    expect(screen.queryByTitle('Voltar à ordem do admin')).toBeNull();
  });

  it('a seta e o botão vêm da marca do banco, só na etapa marcada', async () => {
    marcas = new Map([[PRE, { coluna: 'sys-dias', direcao: 'desc' }]]);
    await abrir();
    await waitFor(() => expect(cabecalho(PRE, 'Dias')).toHaveAttribute('aria-sort', 'descending'));
    expect(within(cartaoDa(PRE)).getByTitle('Voltar à ordem do admin')).toBeInTheDocument();
    expect(within(cartaoDa(DIA)).queryByTitle('Voltar à ordem do admin')).toBeNull();
    expect(cabecalho(DIA, 'Dias')).toHaveAttribute('aria-sort', 'none');
    // O "Ordenar" do celular acende só na etapa que tem coluna mandando.
    expect(within(cartaoDa(PRE)).getByTitle('Ordenar')).toHaveClass('text-primary');
    expect(within(cartaoDa(DIA)).getByTitle('Ordenar')).not.toHaveClass('text-primary');

    // O próximo clique parte da marca: estava decrescente, agora sobe.
    fireEvent.click(cabecalho(PRE, 'Dias'));
    await waitFor(() => expect(ordenarBlocoOperacao).toHaveBeenCalledWith(
      'op1', PRE, ['p3', 'p2', 'p1'], 'sys-dias', 'asc',
    ));
  });

  it('marca sem coluna (veio do arrastar ou do diálogo) mostra o voltar, sem seta', async () => {
    marcas = new Map([[PRE, { coluna: null, direcao: null }]]);
    await abrir();
    expect(await within(cartaoDa(PRE)).findByTitle('Voltar à ordem do admin')).toBeInTheDocument();
    for (const label of ['O que fazer', 'Dias', 'Entrega', 'Status']) {
      expect(cabecalho(PRE, label)).toHaveAttribute('aria-sort', 'none');
    }
  });

  it('marca de uma coluna que saiu da etapa mostra o voltar, sem seta e sem acender o "Ordenar"', async () => {
    // Pré-produção: a coluna foi excluída. Dia do evento: a coluna existe, mas
    // o admin a deixou só na pré-produção.
    marcas = new Map([
      [PRE, { coluna: 'col-sumida', direcao: 'desc' }],
      [DIA, { coluna: 'col-aprov', direcao: 'asc' }],
    ]);
    await abrir();
    for (const bloco of [PRE, DIA]) {
      expect(await within(cartaoDa(bloco)).findByTitle('Voltar à ordem do admin')).toBeInTheDocument();
      expect(within(cartaoDa(bloco)).getByTitle('Ordenar')).not.toHaveClass('text-primary');
      for (const label of ['O que fazer', 'Dias', 'Entrega', 'Status']) {
        expect(cabecalho(bloco, label)).toHaveAttribute('aria-sort', 'none');
      }
    }

    // O menu abre sem nenhuma coluna marcada como a ativa.
    fireEvent.keyDown(within(cartaoDa(PRE)).getByTitle('Ordenar'), { key: 'Enter' });
    const itens = await screen.findAllByRole('menuitem');
    expect(itens.filter((i) => i.getAttribute('aria-current'))).toHaveLength(0);
  });

  it('ordenar faz o botão de voltar aparecer na hora', async () => {
    await abrir();
    fireEvent.click(cabecalho(PRE, 'Entrega'));
    expect(await within(cartaoDa(PRE)).findByTitle('Voltar à ordem do admin')).toBeInTheDocument();
    expect(within(cartaoDa(DIA)).queryByTitle('Voltar à ordem do admin')).toBeNull();
  });

  it('voltar à ordem do admin chama o banco, relê a lista e o botão some', async () => {
    marcas = new Map([[PRE, { coluna: 'sys-dias', direcao: 'desc' }]]);
    await abrir();
    const botao = await within(cartaoDa(PRE)).findByTitle('Voltar à ordem do admin');
    const leiturasAntes = getAcoesDaOperacao.mock.calls.length;
    // O banco reaplica o modelo: na volta, a lista chega na ordem do admin.
    acoes = montarAcoes();

    fireEvent.click(botao);

    await waitFor(() => expect(voltarOrdemPadraoOperacao).toHaveBeenCalledWith('op1', PRE));
    await waitFor(() => expect(getAcoesDaOperacao.mock.calls.length).toBeGreaterThan(leiturasAntes));
    await waitFor(() => expect(screen.queryByTitle('Voltar à ordem do admin')).toBeNull());
    expect(cabecalho(PRE, 'Dias')).toHaveAttribute('aria-sort', 'none');
    expect(toast.success).toHaveBeenCalled();
  });

  it('ordenar e depois voltar: a etapa volta para a ordem que o banco devolve', async () => {
    await abrir();
    fireEvent.click(cabecalho(PRE, 'O que fazer'));
    await waitFor(() => expect(ordenarBlocoOperacao).toHaveBeenCalled());
    expect(ordemNaTela(PRE)).toEqual(['Alugar louças', 'Contratar garçons', 'Fazer faxina']);

    // O banco reaplica o modelo do tipo: a lista volta na ordem de antes.
    acoes = montarAcoes();
    fireEvent.click(await within(cartaoDa(PRE)).findByTitle('Voltar à ordem do admin'));

    await waitFor(() => expect(voltarOrdemPadraoOperacao).toHaveBeenCalledWith('op1', PRE));
    await waitFor(() => expect(ordemNaTela(PRE)).toEqual(['Contratar garçons', 'Alugar louças', 'Fazer faxina']));
    await waitFor(() => expect(cabecalho(PRE, 'O que fazer')).toHaveAttribute('aria-sort', 'none'));
    expect(screen.queryByTitle('Voltar à ordem do admin')).toBeNull();
  });
});

describe('celular', { timeout: 20_000 }, () => {
  it('o botão "Ordenar" de cada etapa oferece as mesmas colunas da tabela e grava igual', async () => {
    await abrir();
    // O cabeçalho da etapa aparece no desktop e no celular: um "Ordenar" por cópia.
    const botoes = screen.getAllByTitle('Ordenar');
    expect(botoes).toHaveLength(4);
    fireEvent.keyDown(within(cartaoDa(PRE)).getByTitle('Ordenar'), { key: 'Enter' });

    const itens = (await screen.findAllByRole('menuitem')).map((i) => i.textContent?.trim());
    expect(itens).toEqual(['O que fazer', 'Responsável', 'Dias', 'Entrega', 'Status', 'Aprovação']);

    fireEvent.click(screen.getByRole('menuitem', { name: /Dias/ }));
    await waitFor(() => expect(ordenarBlocoOperacao).toHaveBeenCalledWith(
      'op1', PRE, ['p3', 'p2', 'p1'], 'sys-dias', 'asc',
    ));
  });
});

describe('quando o banco recusa', { timeout: 20_000 }, () => {
  it('avisa com a mensagem do banco e relê a lista', async () => {
    ordenarBlocoOperacao.mockRejectedValueOnce(new Error('Sem permissão para ordenar esta operação'));
    await abrir();
    const leiturasAntes = getAcoesDaOperacao.mock.calls.length;
    fireEvent.click(cabecalho(PRE, 'O que fazer'));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Sem permissão para ordenar esta operação'));
    await waitFor(() => expect(getAcoesDaOperacao.mock.calls.length).toBeGreaterThan(leiturasAntes));
    // A lista relida é a do banco, e a seta otimista sai junto.
    await waitFor(() => expect(ordemNaTela(PRE)).toEqual(['Contratar garçons', 'Alugar louças', 'Fazer faxina']));
    await waitFor(() => expect(cabecalho(PRE, 'O que fazer')).toHaveAttribute('aria-sort', 'none'));
    expect(screen.queryByTitle('Voltar à ordem do admin')).toBeNull();
  });

  it('se a releitura das marcas também cai, a marca otimista sai do mesmo jeito', async () => {
    const qc = await abrir();
    // Celular sem sinal: a gravação e a releitura do `finally` caem juntas, e o
    // React Query guardaria o último dado, que é a marca otimista.
    ordenarBlocoOperacao.mockRejectedValueOnce(new Error('Sem conexão'));
    listarBlocosComOrdemPropria.mockRejectedValueOnce(new Error('Sem conexão'));

    fireEvent.click(cabecalho(PRE, 'O que fazer'));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Sem conexão'));
    await waitFor(() => expect(qc.getQueryState(['ordem-propria', 'operacao', 'op1'])?.status).toBe('error'));
    expect(cabecalho(PRE, 'O que fazer')).toHaveAttribute('aria-sort', 'none');
    expect(screen.queryByTitle('Voltar à ordem do admin')).toBeNull();
    expect(within(cartaoDa(PRE)).getByTitle('Ordenar')).not.toHaveClass('text-primary');
    await waitFor(() => expect(ordemNaTela(PRE)).toEqual(['Contratar garçons', 'Alugar louças', 'Fazer faxina']));
  });

  it('se a gravação cai numa etapa já marcada, a marca de antes volta', async () => {
    marcas = new Map([[PRE, { coluna: 'sys-dias', direcao: 'desc' }]]);
    await abrir();
    await waitFor(() => expect(cabecalho(PRE, 'Dias')).toHaveAttribute('aria-sort', 'descending'));
    ordenarBlocoOperacao.mockRejectedValueOnce(new Error('Sem conexão'));
    listarBlocosComOrdemPropria.mockRejectedValueOnce(new Error('Sem conexão'));

    fireEvent.click(cabecalho(PRE, 'O que fazer'));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Sem conexão'));
    await waitFor(() => expect(cabecalho(PRE, 'Dias')).toHaveAttribute('aria-sort', 'descending'));
    expect(cabecalho(PRE, 'O que fazer')).toHaveAttribute('aria-sort', 'none');
    expect(within(cartaoDa(PRE)).getByTitle('Voltar à ordem do admin')).toBeInTheDocument();
  });

  it('no banco sem a atualização, a frase de tela é a da fundação', async () => {
    ordenarBlocoOperacao.mockRejectedValueOnce(new Error(FALTA_ATUALIZAR_O_BANCO));
    await abrir();
    fireEvent.click(cabecalho(PRE, 'Status'));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(FALTA_ATUALIZAR_O_BANCO));
  });
});

describe('a ação nova entra pelo prazo', () => {
  // Uma operação como as que vêm do modelo: numerada 1, 2, 3... sem buraco. A
  // etapa Comercial é a do dono depois da renumeração (50, 45, 45, 20) e fica
  // entre outras duas, para provar que ela não sai do lugar.
  const COM = 'Comercial';
  const linha = (id: string, bloco: string, sort_order: number, dias: number | null) =>
    acao({ id, bloco, sort_order, days_to_delivery: dias });
  const operacaoDoModelo = (): OperacaoAcao[] => [
    linha('a1', 'Abertura', 1, 60),
    linha('c1', COM, 2, 50),
    linha('c2', COM, 3, 45),
    linha('c3', COM, 4, 45),
    linha('c4', COM, 5, 20),
    linha('f1', 'Fechamento', 6, 0),
  ];
  // A mesma etapa com buraco de 10 em 10 entre as ações.
  const operacaoComBuraco = (): OperacaoAcao[] => [
    linha('a1', 'Abertura', 5, 60),
    linha('c1', COM, 10, 50),
    linha('c2', COM, 20, 45),
    linha('c3', COM, 30, 45),
    linha('c4', COM, 40, 20),
    linha('f1', 'Fechamento', 50, 0),
  ];

  /**
   * Grava o lugar como o banco faria e devolve a operação na ordem da
   * consulta (`sort_order`, depois `created_at`: a nova é a mais recente).
   */
  const gravar = (lista: OperacaoAcao[], bloco: string, dias: number | null, outraColuna = false) => {
    const lugar = lugarDaAcaoNova(lista, bloco, dias, true, outraColuna);
    const novos = new Map(lugar.renumerar.map((r) => [r.id, r.sort_order]));
    const depois = lista.map((a) => ({ ...a, sort_order: novos.get(a.id) ?? a.sort_order }));
    depois.push(linha('nova', bloco, lugar.numero, dias));
    return depois
      .map((a, i) => ({ a, i }))
      .sort((x, y) => x.a.sort_order - y.a.sort_order || x.i - y.i)
      .map((x) => x.a);
  };
  const etapas = (lista: OperacaoAcao[]) => [...new Set(lista.map((a) => a.bloco))];
  const prazosDa = (lista: OperacaoAcao[], bloco: string) =>
    lista.filter((a) => a.bloco === bloco).map((a) => a.days_to_delivery);
  // Números repetidos na etapa (5, 5) e números distantes (50, 51, 100): o caso
  // em que numerar de um em um a partir do menor mandava ação para baixo.
  const operacaoRepetida = (): OperacaoAcao[] => [
    linha('a1', 'Abertura', 1, 60),
    linha('c1', COM, 5, 50),
    linha('c2', COM, 5, 40),
    linha('c3', COM, 50, 30),
    linha('c4', COM, 51, 20),
    linha('c5', COM, 100, 10),
    linha('f1', 'Fechamento', 101, 0),
  ];

  // A etapa Comercial como o dono a viu em 06/10/2026: 45, 45, 50, 20. Ela não
  // está em ordem de entrega (a de 50 está abaixo das de 45). Sem buraco, como
  // vem do modelo; com buraco; e com número repetido, prazo vazio no meio e
  // números distantes.
  const foraDeOrdem = (): OperacaoAcao[] => [
    linha('a1', 'Abertura', 1, 60),
    linha('c2', COM, 2, 45),
    linha('c3', COM, 3, 45),
    linha('c1', COM, 4, 50),
    linha('c4', COM, 5, 20),
    linha('f1', 'Fechamento', 6, 0),
  ];
  const foraDeOrdemComBuraco = (): OperacaoAcao[] => [
    linha('a1', 'Abertura', 5, 60),
    linha('c2', COM, 10, 45),
    linha('c3', COM, 20, 45),
    linha('c1', COM, 30, 50),
    linha('c4', COM, 40, 20),
    linha('f1', 'Fechamento', 50, 0),
  ];
  const foraDeOrdemRepetida = (): OperacaoAcao[] => [
    linha('a1', 'Abertura', 1, 60),
    linha('c1', COM, 5, 20),
    linha('c2', COM, 5, null),
    linha('c3', COM, 50, 50),
    linha('c4', COM, 51, 10),
    linha('c5', COM, 100, 45),
    linha('f1', 'Fechamento', 101, 0),
  ];

  /**
   * A ordem da etapa depois de CADA gravação de `renumerar`, como o banco a
   * devolveria (número, depois a criação). É o que alguém veria se a gravação
   * caísse naquele ponto.
   */
  const ordensNoCaminho = (lista: OperacaoAcao[], bloco: string, renumerar: LugarDaAcaoNova['renumerar']) => {
    const numero = new Map(lista.map((a) => [a.id, a.sort_order]));
    const ordem = () => lista
      .map((a, i) => ({ a, i }))
      .filter((x) => x.a.bloco === bloco)
      .sort((x, y) => numero.get(x.a.id)! - numero.get(y.a.id)! || x.i - y.i)
      .map((x) => x.a.id);
    const ordens = [ordem()];
    for (const r of renumerar) {
      numero.set(r.id, r.sort_order);
      ordens.push(ordem());
    }
    return ordens;
  };

  it('com buraco, a nova ganha o número do meio e ninguém muda de número', () => {
    // 30 vence depois dos dois 45 e antes do 20.
    expect(lugarDaAcaoNova(operacaoComBuraco(), COM, 30, true, false)).toEqual({ numero: 35, renumerar: [] });
    // Empate: a nova fica depois das que já estavam.
    expect(lugarDaAcaoNova(operacaoComBuraco(), COM, 45, true, false)).toEqual({ numero: 35, renumerar: [] });
    expect(lugarDaAcaoNova(operacaoComBuraco(), COM, 50, true, false)).toEqual({ numero: 15, renumerar: [] });
  });

  it('sem buraco, a etapa anda uma casa a partir da vaga, gravando de trás para frente', () => {
    // O caso do dono: a de 30 entra entre os 45 e o 20.
    expect(lugarDaAcaoNova(operacaoDoModelo(), COM, 30, true, false)).toEqual({
      numero: 5, renumerar: [{ id: 'c4', sort_order: 15 }],
    });
    // Mais para cima: cada uma vai para o número que a seguinte deixou.
    expect(lugarDaAcaoNova(operacaoDoModelo(), COM, 46, true, false)).toEqual({
      numero: 3,
      renumerar: [{ id: 'c4', sort_order: 15 }, { id: 'c3', sort_order: 5 }, { id: 'c2', sort_order: 4 }],
    });
  });

  it('no topo, a etapa é renumerada em vez de descer abaixo do menor número dela', () => {
    // Há buraco até a etapa de cima (5 e 10), mas um número como 7 tiraria a
    // etapa do intervalo dela. A nova fica com o 10 e as outras andam.
    expect(lugarDaAcaoNova(operacaoComBuraco(), COM, 70, true, false)).toEqual({
      numero: 10,
      renumerar: [
        { id: 'c4', sort_order: 50 }, { id: 'c3', sort_order: 40 },
        { id: 'c2', sort_order: 30 }, { id: 'c1', sort_order: 20 },
      ],
    });
  });

  it('vai para o fim: prazo que vence depois de todas ou sem prazo', () => {
    const noFim = { numero: 15, renumerar: [] };
    expect(lugarDaAcaoNova(operacaoDoModelo(), COM, 10, true, false)).toEqual(noFim);
    expect(lugarDaAcaoNova(operacaoDoModelo(), COM, 20, true, false)).toEqual(noFim);
    expect(lugarDaAcaoNova(operacaoDoModelo(), COM, null, true, false)).toEqual(noFim);
  });

  it('etapa fora da ordem de entrega: a nova entra pelo prazo mesmo assim (o caso do dono)', () => {
    // 45, 45, 50, 20 recebe a de 30 depois da de 50, e não no fim como até a
    // parte 3. Sem buraco, a de 20 anda para depois do maior número.
    expect(lugarDaAcaoNova(foraDeOrdem(), COM, 30, true, false)).toEqual({
      numero: 5, renumerar: [{ id: 'c4', sort_order: 15 }],
    });
    expect(prazosDa(gravar(foraDeOrdem(), COM, 30), COM)).toEqual([45, 45, 50, 30, 20]);
    // Com buraco, o número do meio e ninguém muda.
    expect(lugarDaAcaoNova(foraDeOrdemComBuraco(), COM, 30, true, false)).toEqual({ numero: 35, renumerar: [] });
    // Depois da ÚLTIMA que vence antes ou junto: a de 50 está abaixo das de 45.
    expect(prazosDa(gravar(foraDeOrdem(), COM, 48), COM)).toEqual([45, 45, 50, 48, 20]);
    expect(prazosDa(gravar(foraDeOrdem(), COM, 45), COM)).toEqual([45, 45, 50, 45, 20]);
    // Vence antes de todas: o topo, sem a etapa sair do lugar.
    expect(prazosDa(gravar(foraDeOrdem(), COM, 60), COM)).toEqual([60, 45, 45, 50, 20]);
    expect(etapas(gravar(foraDeOrdem(), COM, 60))).toEqual(['Abertura', COM, 'Fechamento']);
    // Vence depois de todas ou sem prazo: o fim.
    expect(prazosDa(gravar(foraDeOrdem(), COM, 10), COM)).toEqual([45, 45, 50, 20, 10]);
    expect(prazosDa(gravar(foraDeOrdem(), COM, null), COM)).toEqual([45, 45, 50, 20, null]);
  });

  it('etapa ordenada por outra coluna: a nova vai para o fim, sem renumerar ninguém', () => {
    for (const dias of [70, 46, 30, 20, null]) {
      expect(lugarDaAcaoNova(operacaoDoModelo(), COM, dias, true, true)).toEqual({ numero: 15, renumerar: [] });
      expect(lugarDaAcaoNova(foraDeOrdem(), COM, dias, true, true)).toEqual({ numero: 15, renumerar: [] });
      expect(lugarDaAcaoNova(operacaoComBuraco(), COM, dias, true, true)).toEqual({ numero: 50, renumerar: [] });
    }
    expect(prazosDa(gravar(foraDeOrdem(), COM, 30, true), COM)).toEqual([45, 45, 50, 20, 30]);
    // Etapa nova continua no fim da operação.
    expect(lugarDaAcaoNova(operacaoDoModelo(), 'Pós-evento', 30, true, true)).toEqual({ numero: 16, renumerar: [] });
  });

  it('a etapa nova vai para o fim da operação, não para o número 10', () => {
    expect(lugarDaAcaoNova(operacaoDoModelo(), 'Pós-evento', null, true, false)).toEqual({ numero: 16, renumerar: [] });
    expect(lugarDaAcaoNova([], 'Primeira etapa', null, true, false)).toEqual({ numero: 10, renumerar: [] });
  });

  it('sem poder mexer nas ações dos outros não há renumeração: sem buraco, a nova vai para o fim', () => {
    // Hoje a tela não chega aqui: o editor nem cria ação (em operacao_acoes ele
    // só tem o UPDATE das ações em que é o responsável, nenhum INSERT) e nada se
    // cria enquanto o vínculo carrega. A regra fica para o dia em que o editor
    // puder criar sem poder regravar as ações dos outros.
    expect(lugarDaAcaoNova(operacaoDoModelo(), COM, 30, false, false)).toEqual({ numero: 15, renumerar: [] });
    expect(lugarDaAcaoNova(foraDeOrdem(), COM, 30, false, false)).toEqual({ numero: 15, renumerar: [] });
    // Com buraco não há o que renumerar: ela entra no lugar mesmo assim.
    expect(lugarDaAcaoNova(operacaoComBuraco(), COM, 30, false, false)).toEqual({ numero: 35, renumerar: [] });
    expect(lugarDaAcaoNova(foraDeOrdemComBuraco(), COM, 30, false, false)).toEqual({ numero: 35, renumerar: [] });
  });

  it('a ação que só tem a data conta pela data, contada a partir do evento', () => {
    // Evento em 20/11/2026. A ação criada "Sem prazo" e com a data posta
    // depois na coluna Entrega só tem a data (o campo grava só ela). Contar só
    // os dias a deixava sem prazo, e a nova passava por cima dela.
    const EVENTO = '2026-11-20';
    const soData = (id: string, sort_order: number, data: string) =>
      acao({ id, bloco: COM, sort_order, days_to_delivery: null, delivery_date: data });
    // A de 30 dias (21/10) e a com data 26/10 (25 dias antes): a de 20 vence
    // depois das duas e vai para o fim.
    const comDataNoFim = [linha('a', COM, 10, 30), soData('b', 20, '2026-10-26')];
    expect(lugarDaAcaoNova(comDataNoFim, COM, 20, true, false, EVENTO)).toEqual({ numero: 30, renumerar: [] });
    // A com data 11/10 (40 dias antes) no topo: a de 35 vence depois dela e
    // entra entre as duas, não acima.
    const comDataNoTopo = [soData('b', 10, '2026-10-11'), linha('a', COM, 20, 30)];
    expect(lugarDaAcaoNova(comDataNoTopo, COM, 35, true, false, EVENTO)).toEqual({ numero: 15, renumerar: [] });
    // Com os dias preenchidos, mandam os dias (a mesma conta do evento e do
    // banco: coalesce(days_to_delivery, event_date - delivery_date)).
    const diasEData = [
      linha('a', COM, 10, 30),
      acao({ id: 'b', bloco: COM, sort_order: 20, days_to_delivery: 10, delivery_date: '2026-10-11' }),
    ];
    expect(lugarDaAcaoNova(diasEData, COM, 20, true, false, EVENTO)).toEqual({ numero: 15, renumerar: [] });
  });

  it('números repetidos: cada ação ganha um número distinto, sem descer', () => {
    const lista = [linha('r1', COM, 5, 10), linha('r2', COM, 5, 8), linha('r3', COM, 6, 3)];
    expect(lugarDaAcaoNova(lista, COM, 9, true, false)).toEqual({
      numero: 6, renumerar: [{ id: 'r3', sort_order: 8 }, { id: 'r2', sort_order: 7 }],
    });
  });

  it('números repetidos e distantes: ninguém desce, e a ordem vale a cada gravação', () => {
    // 25 entra entre o 30 (número 50) e o 20 (número 51): sem buraco. Numerar
    // de um em um a partir do menor (5 a 10) mandava a de 100 para 10, à frente
    // das de 50 e 51 que ainda esperavam a vez.
    const antes = operacaoRepetida();
    const lugar = lugarDaAcaoNova(antes, COM, 25, true, false);
    expect(lugar).toEqual({
      numero: 51, renumerar: [{ id: 'c4', sort_order: 52 }, { id: 'c2', sort_order: 6 }],
    });
    const atual = antes.filter((a) => a.bloco === COM).map((a) => a.id);
    for (const ordem of ordensNoCaminho(antes, COM, lugar.renumerar)) expect(ordem).toEqual(atual);
  });

  /**
   * O que vale para qualquer etapa e qualquer prazo: a nova fica no índice
   * que posicaoPelaEntrega dá (ou no fim, com outra coluna), as outras ações
   * da etapa não trocam de lugar entre si, a ordem vale a cada gravação (se
   * cair no meio, a etapa está como antes), ninguém desce de número e
   * nenhuma etapa sai do lugar.
   */
  const conferirOLugar = (antes: OperacaoAcao[], dias: number | null, outraColuna: boolean) => {
    const lugar = lugarDaAcaoNova(antes, COM, dias, true, outraColuna);
    const atual = antes.filter((a) => a.bloco === COM).map((a) => a.id);
    for (const ordem of ordensNoCaminho(antes, COM, lugar.renumerar)) expect(ordem).toEqual(atual);
    const numeroDe = new Map(antes.map((a) => [a.id, a.sort_order]));
    for (const r of lugar.renumerar) expect(r.sort_order).toBeGreaterThan(numeroDe.get(r.id)!);

    const depois = gravar(antes, COM, dias, outraColuna);
    const daEtapa = depois.filter((a) => a.bloco === COM).map((a) => a.id);
    expect(daEtapa.indexOf('nova'))
      .toBe(outraColuna ? atual.length : posicaoPelaEntrega(prazosDa(antes, COM), dias));
    expect(daEtapa.filter((x) => x !== 'nova')).toEqual(atual);
    expect(etapas(depois)).toEqual(etapas(antes));
    // As outras etapas não mudam de número.
    expect(depois.filter((a) => a.bloco !== COM)).toEqual(antes.filter((a) => a.bloco !== COM));
    return depois;
  };
  const PRAZOS = [70, 50, 48, 46, 45, 30, 25, 20, 10, 0, -1, null];

  it('etapa em ordem de entrega, qualquer prazo: continua em ordem de entrega', () => {
    for (const montar of [operacaoDoModelo, operacaoComBuraco, operacaoRepetida]) {
      for (const dias of PRAZOS) {
        const depois = conferirOLugar(montar(), dias, false);
        expect(estaNaOrdemDeEntrega(prazosDa(depois, COM))).toBe(true);
      }
    }
  });

  it('etapa fora de ordem, qualquer prazo: a nova fica no lugar do prazo e as outras não se mexem', () => {
    for (const montar of [foraDeOrdem, foraDeOrdemComBuraco, foraDeOrdemRepetida]) {
      expect(estaNaOrdemDeEntrega(prazosDa(montar(), COM))).toBe(false);
      for (const dias of PRAZOS) conferirOLugar(montar(), dias, false);
    }
  });

  it('etapa ordenada por outra coluna, qualquer prazo: a nova fica no fim', () => {
    for (const montar of [operacaoDoModelo, operacaoComBuraco, foraDeOrdem, foraDeOrdemRepetida]) {
      for (const dias of PRAZOS) conferirOLugar(montar(), dias, true);
    }
  });

  describe('na tela', { timeout: 20_000 }, () => {
    // A pré-produção em ordem de entrega (30, 15, 2), com buraco: 10, 30, 40.
    const comBuraco = () => montarAcoes().map((a) =>
      a.id === 'p1' ? { ...a, days_to_delivery: 30 } : a.id === 'p3' ? { ...a, days_to_delivery: 2 } : a);
    // Como as operações que vêm do modelo: numeradas 1, 2, 3... sem buraco.
    const numerada = (): OperacaoAcao[] => [
      acao({ id: 'n1', what_to_do: 'Fechar o cardápio', sort_order: 1, days_to_delivery: 45 }),
      acao({ id: 'n2', what_to_do: 'Contratar garçons', sort_order: 2, days_to_delivery: 30 }),
      acao({ id: 'n3', what_to_do: 'Alugar louças', sort_order: 3, days_to_delivery: 15 }),
      acao({ id: 'n4', what_to_do: 'Confirmar a equipe', sort_order: 4, days_to_delivery: 2 }),
      acao({ id: 'n5', bloco: DIA, what_to_do: 'Montar o salão', sort_order: 5, days_to_delivery: 0 }),
    ];

    /**
     * Clica em "Adicionar ação" na etapa e devolve o campo do prazo. Espera o
     * botão soltar: ele aguarda a marca das etapas e as colunas chegarem.
     */
    const pedirAcaoNova = async (bloco = PRE) => {
      const botao = within(cartaoDa(bloco)).getByText('Adicionar ação').closest('button')!;
      await waitFor(() => expect(botao).toBeEnabled());
      fireEvent.click(botao);
      return (await screen.findByLabelText('Dias antes do evento')) as HTMLInputElement;
    };
    /** Pede a ação nova com este prazo e espera a criação. */
    const criarComPrazo = async (dias: string, bloco = PRE) => {
      fireEvent.change(await pedirAcaoNova(bloco), { target: { value: dias } });
      confirmar();
      await waitFor(() => expect(addAcao).toHaveBeenCalled());
    };
    const confirmar = () => fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }));

    /** Os prazos da etapa, na ordem da tela. */
    const prazosNaTela = (bloco: string) =>
      Array.from(tabelaDa(bloco).querySelectorAll('tbody tr input[type="number"]'))
        .map((i) => (i as HTMLInputElement).value);

    it('o campo vem com o prazo da última e, sem mudar, a nova entra no fim da etapa', async () => {
      acoes = comBuraco();
      await abrir();
      const campo = await pedirAcaoNova();
      // Nada foi criado ainda: o prazo vem antes.
      expect(addAcao).not.toHaveBeenCalled();
      expect(campo).toHaveValue(2);
      confirmar();
      await waitFor(() => expect(addAcao).toHaveBeenCalledWith(expect.objectContaining({
        bloco: PRE, days_to_delivery: 2, delivery_date: '2026-11-18', sort_order: 50, is_user_created: true,
      })));
      expect(updateAcao).not.toHaveBeenCalled();
      expect(ordenarBlocoOperacao).not.toHaveBeenCalled();
    });

    it('prazo no meio, com buraco: a nova ganha o número do meio e ninguém muda de número', async () => {
      acoes = comBuraco();
      await abrir();
      fireEvent.change(await pedirAcaoNova(), { target: { value: '10' } });
      confirmar();
      // 10 vence depois do 30 e do 15 e antes do 2: entre os números 30 e 40.
      await waitFor(() => expect(addAcao).toHaveBeenCalledWith(expect.objectContaining({
        bloco: PRE, days_to_delivery: 10, delivery_date: '2026-11-10', sort_order: 35,
      })));
      expect(updateAcao).not.toHaveBeenCalled();
      expect(ordenarBlocoOperacao).not.toHaveBeenCalled();
      await waitFor(() => expect(ordemNaTela(PRE)).toEqual(['Contratar garçons', 'Alugar louças', '', 'Fazer faxina']));
      expect(prazosNaTela(PRE)).toEqual(['30', '15', '10', '2']);
      expect(etapasNaTela()).toEqual([PRE, DIA]);
    });

    it('prazo no meio, sem buraco: abre a vaga de trás para frente e só depois cria', async () => {
      acoes = numerada();
      await abrir();
      expect(await pedirAcaoNova()).toHaveValue(2);
      fireEvent.change(screen.getByLabelText('Dias antes do evento'), { target: { value: '20' } });
      confirmar();
      await waitFor(() => expect(addAcao).toHaveBeenCalledWith(expect.objectContaining({
        bloco: PRE, days_to_delivery: 20, delivery_date: '2026-10-31', sort_order: 3,
      })));
      // A de 2 dias vai para depois do maior número (4 + 10) e a de 15 para o 4
      // que ela deixou. As duas gravações vêm antes da criação.
      expect(updateAcao.mock.calls).toEqual([['n4', { sort_order: 14 }], ['n3', { sort_order: 4 }]]);
      expect(Math.max(...updateAcao.mock.invocationCallOrder)).toBeLessThan(addAcao.mock.invocationCallOrder[0]);
      expect(ordenarBlocoOperacao).not.toHaveBeenCalled();
      // Na releitura a etapa segue em ordem de entrega e no mesmo lugar.
      await waitFor(() => expect(ordemNaTela(PRE)).toEqual(
        ['Fechar o cardápio', 'Contratar garçons', '', 'Alugar louças', 'Confirmar a equipe']));
      expect(prazosNaTela(PRE)).toEqual(['45', '30', '20', '15', '2']);
      expect(etapasNaTela()).toEqual([PRE, DIA]);
    });

    it('se abrir a vaga cai no meio, avisa, não cria e relê a etapa na mesma ordem', async () => {
      acoes = numerada();
      updateAcao.mockImplementationOnce(gravarNoBanco).mockRejectedValueOnce(new Error('Sem conexão'));
      await abrir();
      const leiturasAntes = getAcoesDaOperacao.mock.calls.length;
      fireEvent.change(await pedirAcaoNova(), { target: { value: '20' } });
      confirmar();
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Sem conexão'));
      expect(updateAcao).toHaveBeenCalledTimes(2);
      expect(addAcao).not.toHaveBeenCalled();
      await waitFor(() => expect(getAcoesDaOperacao.mock.calls.length).toBeGreaterThan(leiturasAntes));
      // A primeira gravação ficou (a de 2 dias foi para o 14), e a ordem é a mesma.
      expect(acoes.find((a) => a.id === 'n4')?.sort_order).toBe(14);
      await waitFor(() => expect(ordemNaTela(PRE)).toEqual(
        ['Fechar o cardápio', 'Contratar garçons', 'Alugar louças', 'Confirmar a equipe']));
      expect(etapasNaTela()).toEqual([PRE, DIA]);
    });

    it('campo vazio: sem prazo, a nova vai para o fim da etapa', async () => {
      acoes = numerada();
      await abrir();
      fireEvent.change(await pedirAcaoNova(), { target: { value: '' } });
      confirmar();
      await waitFor(() => expect(addAcao).toHaveBeenCalledWith(expect.objectContaining({
        bloco: PRE, days_to_delivery: null, delivery_date: null, sort_order: 14,
      })));
      expect(updateAcao).not.toHaveBeenCalled();
    });

    it('cancelar não cria nada', async () => {
      await abrir();
      await pedirAcaoNova();
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
      await waitFor(() => expect(screen.queryByLabelText('Dias antes do evento')).toBeNull());
      expect(addAcao).not.toHaveBeenCalled();
      expect(updateAcao).not.toHaveBeenCalled();
    });

    /** As datas de entrega da etapa, na ordem da tela. */
    const datasNaTela = (bloco: string) =>
      Array.from(tabelaDa(bloco).querySelectorAll('tbody tr input[type="date"]'))
        .map((i) => (i as HTMLInputElement).value);

    // A faxina (da casa, editável) passa a vencer antes de todas: pelo prazo
    // (40 dias) ou pela data (01/10, 50 dias antes; sem os dias, é a data que
    // conta). Nas duas a linha fica onde está (caso de 15/09/2026). A prova
    // não para na tela: uma só gravação, só do campo, e a releitura do banco
    // volta na mesma ordem.
    it.each([
      ['o prazo', {
        seletor: 'input[type="number"]', valor: '40', diasDaFaxina: 2, prazoDepois: '40',
        gravado: { days_to_delivery: 40, delivery_date: '2026-10-11' },
      }],
      ['a data', {
        seletor: 'input[type="date"]', valor: '2026-10-01', diasDaFaxina: null, prazoDepois: '',
        gravado: { delivery_date: '2026-10-01' },
      }],
    ])('mudar %s na linha depois não move a linha', async (_campo, caso) => {
      const { seletor, valor, diasDaFaxina, prazoDepois, gravado } = caso;
      acoes = comBuraco().map((a) => (a.id === 'p3'
        ? { ...a, days_to_delivery: diasDaFaxina, delivery_date: '2026-11-18' } : a));
      const qc = await abrir();
      const linhas = tabelaDa(PRE).querySelectorAll('tbody tr');
      fireEvent.change(linhas[2].querySelector(seletor)!, { target: { value: valor } });
      await waitFor(() => expect(updateAcao).toHaveBeenCalledWith('p3', gravado), { timeout: 3000 });
      // Nenhuma gravação de `sort_order` nem de ordem da etapa.
      expect(updateAcao).toHaveBeenCalledTimes(1);
      expect(ordenarBlocoOperacao).not.toHaveBeenCalled();
      expect(addAcao).not.toHaveBeenCalled();

      const leiturasAntes = getAcoesDaOperacao.mock.calls.length;
      await qc.invalidateQueries({ queryKey: ['operacao-acoes', 'op1'] });
      expect(getAcoesDaOperacao.mock.calls.length).toBeGreaterThan(leiturasAntes);
      await waitFor(() => expect(datasNaTela(PRE)[2]).toBe(gravado.delivery_date));
      expect(ordemNaTela(PRE)).toEqual(['Contratar garçons', 'Alugar louças', 'Fazer faxina']);
      expect(prazosNaTela(PRE)).toEqual(['30', '15', prazoDepois]);
      expect(etapasNaTela()).toEqual([PRE, DIA]);
    });

    it('enquanto o vínculo carrega, não se cria ação nem etapa', async () => {
      // O membro parece o dono nesse instante: a vaga sairia com a permissão errada.
      carregando = true;
      await abrir();
      const botao = within(cartaoDa(PRE)).getByText('Adicionar ação').closest('button')!;
      expect(botao).toBeDisabled();
      fireEvent.click(botao);
      expect(screen.queryByLabelText('Dias antes do evento')).toBeNull();
      expect(screen.getByTitle('Novo bloco')).toBeDisabled();
      expect(addAcao).not.toHaveBeenCalled();
    });

    it('"Novo bloco" põe a etapa nova no fim da operação', async () => {
      await abrir();
      fireEvent.click(screen.getByTitle('Novo bloco'));
      fireEvent.change(await screen.findByPlaceholderText(/Comercial/), { target: { value: 'Pós-evento' } });
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
      // O maior número da operação é 50 (Dia do evento): a etapa nova vem depois.
      await waitFor(() => expect(addAcao).toHaveBeenCalledWith(expect.objectContaining({
        bloco: 'Pós-evento', days_to_delivery: null, sort_order: 60,
      })));
      expect(updateAcao).not.toHaveBeenCalled();
    });

    // O caso do dono na tela: a etapa como ele a viu (45, 45, 50, 20), fora da
    // ordem de entrega e sem buraco, como vem do modelo.
    const foraDeOrdemNaTela = (): OperacaoAcao[] => [
      acao({ id: 'f1', what_to_do: 'Ligar para o cliente', sort_order: 1, days_to_delivery: 45 }),
      acao({ id: 'f2', what_to_do: 'Mandar a proposta', sort_order: 2, days_to_delivery: 45 }),
      acao({ id: 'f3', what_to_do: 'Fechar o contrato', sort_order: 3, days_to_delivery: 50 }),
      acao({ id: 'f4', what_to_do: 'Teste 2 ação', sort_order: 4, days_to_delivery: 20 }),
      acao({ id: 'f5', bloco: DIA, what_to_do: 'Montar o salão', sort_order: 5, days_to_delivery: 0 }),
    ];

    it('etapa fora da ordem de entrega: a de 30 entra depois da de 50, não no fim', async () => {
      acoes = foraDeOrdemNaTela();
      await abrir();
      await criarComPrazo('30');
      expect(addAcao).toHaveBeenCalledWith(expect.objectContaining({
        bloco: PRE, days_to_delivery: 30, sort_order: 4,
      }));
      // Sem buraco: a de 20 anda para depois do maior número, antes da criação.
      expect(updateAcao.mock.calls).toEqual([['f4', { sort_order: 14 }]]);
      expect(ordenarBlocoOperacao).not.toHaveBeenCalled();
      await waitFor(() => expect(prazosNaTela(PRE)).toEqual(['45', '45', '50', '30', '20']));
      expect(etapasNaTela()).toEqual([PRE, DIA]);
    });

    it('a ação que só tem a data conta pela data: a de 20 dias vai para o fim, não por cima dela', async () => {
      // Evento em 20/11/2026. A faxina foi criada "Sem prazo" e ganhou a data
      // 26/10 na coluna Entrega (25 dias antes): só a data ficou gravada.
      acoes = [
        acao({ id: 's1', what_to_do: 'Fechar o cardápio', sort_order: 10, days_to_delivery: 30, delivery_date: '2026-10-21' }),
        acao({
          id: 's2', what_to_do: 'Fazer faxina', sort_order: 20, days_to_delivery: null, delivery_date: '2026-10-26',
          is_user_created: true, editable: true, hideable: true,
        }),
        acao({ id: 'd1', bloco: DIA, what_to_do: 'Montar o salão', sort_order: 50, days_to_delivery: 0 }),
      ];
      await abrir();
      // O campo sugere o prazo da última, contado pela data dela.
      expect(await pedirAcaoNova()).toHaveValue(25);
      fireEvent.change(screen.getByLabelText('Dias antes do evento'), { target: { value: '20' } });
      confirmar();
      await waitFor(() => expect(addAcao).toHaveBeenCalledWith(expect.objectContaining({
        bloco: PRE, days_to_delivery: 20, delivery_date: '2026-10-31', sort_order: 30,
      })));
      expect(updateAcao).not.toHaveBeenCalled();
      // Na releitura, a etapa fica na ordem de entrega: 21/10, 26/10, 31/10.
      await waitFor(() => expect(ordemNaTela(PRE)).toEqual(['Fechar o cardápio', 'Fazer faxina', '']));
      expect(datasNaTela(PRE)).toEqual(['2026-10-21', '2026-10-26', '2026-10-31']);
    });

    // Daqui para baixo, a pré-produção com buraco e em ordem de entrega (30,
    // 15, 2 nos números 10, 30, 40): pelo prazo, a de 10 dias ganha o 35; no
    // fim da etapa, o 50.
    it.each([
      ['O que fazer', 'sys-what_to_do', 'asc'],
      ['Status ao contrário', 'sys-status', 'desc'],
      ['a coluna personalizada Aprovação', 'col-aprov', 'asc'],
      ['Dias ao contrário', 'sys-dias', 'desc'],
      ['Entrega ao contrário', 'sys-data', 'desc'],
    ] as const)('etapa marcada por outra coluna (%s): a nova vai para o fim', async (_nome, coluna, direcao) => {
      acoes = comBuraco();
      marcas = new Map<string, MarcaDeOrdemPropria>([[PRE, { coluna, direcao }]]);
      await abrir();
      await criarComPrazo('10');
      expect(addAcao).toHaveBeenCalledWith(expect.objectContaining({
        bloco: PRE, days_to_delivery: 10, sort_order: 50,
      }));
      expect(updateAcao).not.toHaveBeenCalled();
      expect(ordenarBlocoOperacao).not.toHaveBeenCalled();
    });

    it.each([
      // A armadilha: a marca guarda o id ('sys-dias'), não a chave ('dias').
      ['Dias crescente', { coluna: 'sys-dias', direcao: 'asc' }],
      ['Entrega crescente', { coluna: 'sys-data', direcao: 'asc' }],
      ['Dias sem direção gravada', { coluna: 'sys-dias', direcao: null }],
      ['marca sem coluna, do arrastar ou do diálogo', { coluna: null, direcao: null }],
      ['marca de uma coluna que saiu da etapa', { coluna: 'col-sumida', direcao: 'desc' }],
    ] as const)('%s não é exceção: a nova entra pelo prazo', async (_nome, marca) => {
      acoes = comBuraco();
      marcas = new Map<string, MarcaDeOrdemPropria>([[PRE, marca]]);
      await abrir();
      await criarComPrazo('10');
      expect(addAcao).toHaveBeenCalledWith(expect.objectContaining({
        bloco: PRE, days_to_delivery: 10, sort_order: 35,
      }));
      expect(updateAcao).not.toHaveBeenCalled();
      expect(ordenarBlocoOperacao).not.toHaveBeenCalled();
    });

    it('a marca de outra etapa não pesa: a nova entra pelo prazo', async () => {
      acoes = comBuraco();
      marcas = new Map<string, MarcaDeOrdemPropria>([[DIA, { coluna: 'sys-what_to_do', direcao: 'asc' }]]);
      await abrir();
      await criarComPrazo('10');
      expect(addAcao).toHaveBeenCalledWith(expect.objectContaining({ bloco: PRE, sort_order: 35 }));
    });

    it('ordenar pelo cabeçalho de outra coluna e já criar: a nova vai para o fim', async () => {
      acoes = comBuraco();
      await abrir();
      // O clique desta sessão vale na hora, antes de a marca voltar do banco.
      fireEvent.click(cabecalho(PRE, 'O que fazer'));
      await waitFor(() => expect(ordenarBlocoOperacao).toHaveBeenCalledWith(
        'op1', PRE, ['p2', 'p1', 'p3'], 'sys-what_to_do', 'asc',
      ));
      await criarComPrazo('10');
      expect(addAcao).toHaveBeenCalledWith(expect.objectContaining({
        bloco: PRE, days_to_delivery: 10, sort_order: 50,
      }));
      expect(updateAcao).not.toHaveBeenCalled();
      await waitFor(() => expect(ordemNaTela(PRE)).toHaveLength(4));
      expect(ordemNaTela(PRE)[3]).toBe('');
    });

    it('ordenar por "Entrega" crescente e criar: a nova entra pelo prazo', async () => {
      const datas: Record<string, string> = { p1: '2026-10-21', p2: '2026-11-05', p3: '2026-11-18' };
      acoes = comBuraco().map((a) => ({ ...a, delivery_date: datas[a.id] ?? a.delivery_date }));
      await abrir();
      fireEvent.click(cabecalho(PRE, 'Entrega'));
      await waitFor(() => expect(ordenarBlocoOperacao).toHaveBeenCalledWith(
        'op1', PRE, ['p1', 'p2', 'p3'], 'sys-data', 'asc',
      ));
      await criarComPrazo('10');
      expect(addAcao).toHaveBeenCalledWith(expect.objectContaining({
        bloco: PRE, days_to_delivery: 10, sort_order: 35,
      }));
    });

    it('depois de voltar à ordem do admin, a nova volta a entrar pelo prazo', async () => {
      acoes = comBuraco();
      marcas = new Map<string, MarcaDeOrdemPropria>([[PRE, { coluna: 'sys-what_to_do', direcao: 'asc' }]]);
      await abrir();
      fireEvent.click(await within(cartaoDa(PRE)).findByTitle('Voltar à ordem do admin'));
      await waitFor(() => expect(screen.queryByTitle('Voltar à ordem do admin')).toBeNull());
      await criarComPrazo('10');
      expect(addAcao).toHaveBeenCalledWith(expect.objectContaining({ bloco: PRE, sort_order: 35 }));
    });

    // As duas leituras decidem a exceção. Sem a marca, a etapa ordenada por "O
    // que fazer" pareceria sem ordem; sem as colunas, a marca não acharia a
    // coluna dela (colunasDoBloco vazio) e daria no mesmo. Nos dois casos a
    // nova entraria pelo prazo.
    it.each([
      ['a marca das etapas chegar', (pronto: (entregar: () => void) => void) => {
        listarBlocosComOrdemPropria.mockImplementationOnce(() => new Promise<Map<string, MarcaDeOrdemPropria>>(
          (ok) => pronto(() => ok(new Map(marcas))),
        ));
      }],
      ['as colunas chegarem', (pronto: (entregar: () => void) => void) => {
        vi.mocked(listarColunas).mockImplementationOnce(() => new Promise<ColunaPersonalizada[]>(
          (ok) => pronto(() => ok(COLUNAS)),
        ));
      }],
    ])('o "Adicionar ação" espera %s', async (_leitura, atrasar) => {
      acoes = comBuraco();
      marcas = new Map<string, MarcaDeOrdemPropria>([[PRE, { coluna: 'sys-what_to_do', direcao: 'asc' }]]);
      let entregar = () => {};
      atrasar((e) => { entregar = e; });
      await abrir();
      expect(within(cartaoDa(PRE)).getByText('Adicionar ação').closest('button')).toBeDisabled();
      // A etapa nova não depende da marca nem das colunas.
      expect(screen.getByTitle('Novo bloco')).toBeEnabled();

      entregar();
      await criarComPrazo('10');
      expect(addAcao).toHaveBeenCalledWith(expect.objectContaining({ bloco: PRE, sort_order: 50 }));
    });
  });
});

describe('"Aplicar ações padrão"', { timeout: 20_000 }, () => {
  // Cada ação padrão entra na etapa dela pelo prazo, e abrir a vaga muda o
  // número de ações dos outros: o botão é de quem ordena a etapa. O editor
  // clicava e recebia o aviso de sem permissão.
  const botaoAplicar = () => screen.queryByTitle('Aplicar ações padrão');

  it.each([
    ['o dono', () => {}],
    ['o admin da equipe', () => { papel = 'admin_equipe'; }],
    ['o admin do Regra 3', () => { admin = true; }],
  ] as const)('%s vê o botão', async (_quem, preparar) => {
    preparar();
    await abrir();
    expect(botaoAplicar()).toBeInTheDocument();
  });

  it.each(['leitura', 'editor'] as const)('membro %s não vê o botão', async (p) => {
    papel = p;
    await abrir();
    expect(botaoAplicar()).toBeNull();
  });

  it('o editor continua com o resto da barra', async () => {
    papel = 'editor';
    await abrir();
    expect(screen.getByTitle('Novo bloco')).toBeInTheDocument();
    expect(botaoAplicar()).toBeNull();
  });

  it('enquanto o vínculo carrega, o botão não aparece', async () => {
    carregando = true;
    await abrir();
    expect(botaoAplicar()).toBeNull();
  });

  it('aplica, avisa quantas entraram e relê a lista, sem marcar a etapa', async () => {
    await abrir();
    const leiturasAntes = getAcoesDaOperacao.mock.calls.length;
    fireEvent.click(botaoAplicar()!);
    await waitFor(() => expect(aplicarPadraoDoTipo).toHaveBeenCalledWith('op1'));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('2 ação(ões) adicionada(s) do padrão do tipo.'));
    await waitFor(() => expect(getAcoesDaOperacao.mock.calls.length).toBeGreaterThan(leiturasAntes));
    expect(ordenarBlocoOperacao).not.toHaveBeenCalled();
  });

  it('se a vaga para no meio, avisa e relê a lista com os números novos', async () => {
    // Parte da etapa pode ter mudado de número antes do erro: a próxima ação
    // nova faria a conta com os números velhos.
    aplicarPadraoDoTipo.mockRejectedValueOnce(new Error(SEM_PERMISSAO_PARA_ABRIR_A_VAGA));
    await abrir();
    const leiturasAntes = getAcoesDaOperacao.mock.calls.length;
    fireEvent.click(botaoAplicar()!);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(SEM_PERMISSAO_PARA_ABRIR_A_VAGA));
    await waitFor(() => expect(getAcoesDaOperacao.mock.calls.length).toBeGreaterThan(leiturasAntes));
    expect(screen.getByTitle('Aplicar ações padrão')).toBeEnabled();
  });
});

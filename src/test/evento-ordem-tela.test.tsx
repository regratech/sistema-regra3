// A tela do evento: quem manda na ordem, e quem não manda.
//
// O CASO (15/09/2026): mudar a data de uma ação fazia ela — e às vezes o bloco
// inteiro — pular de lugar. A ordem vinha de `days_to_delivery`, o mesmo número
// que a data recalcula. Quem montava o cronograma via a linha fugir enquanto
// digitava.
//
// O que se testa aqui é a regra: a ordem é gravada (`category_order` e
// `sort_order`), o bloco só o administrador remaneja, e a ação nova nasce por
// um popup, completa.
//
// E a regra de 06/10/2026 ("o que o adm faz serve para todos, mas só muda se o
// usuário ainda não mexeu no dele"): o buffet AGORA ordena a etapa pelo
// cabeçalho; ordenar no calendário de um buffet marca a etapa (ela deixa de
// seguir o admin, com um botão para voltar); o admin no calendário dele não
// marca nada, publica. Quem decide isso é o banco (ordenar_bloco_evento); aqui
// o banco é de mentira, e o que se confere é o que a tela pede a ele e o que
// ela mostra enquanto ele responde.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { toast } from 'sonner';
import { format, parseISO, subDays } from 'date-fns';
import type { ColunaPersonalizada } from '@/lib/colunas-store';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({}) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/acoes-ao-vivo', () => ({ marcarDigitacao: vi.fn() }));
vi.mock('@/hooks/use-event-categories', () => ({ useEventCategories: () => ({}) }));

let admin = false;
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: admin, loading: false }) }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'dono', email: 'buffet@teste.com', user_metadata: { nome: 'Dona' } } }),
}));

// Quem está logado é o dono do buffet (não é membro de ninguém), salvo nos
// testes que o trocam por um membro da equipe.
const DONO = {
  isMember: false, ownerId: null, name: null, role: null,
  canEdit: false, isEditor: false, isTeamAdmin: false, loading: false,
};
let membro: Record<string, unknown> = { ...DONO };
const membroDaEquipe = (role: 'leitura' | 'editor' | 'admin_equipe') => ({
  ...DONO, isMember: true, ownerId: 'patroa', name: 'Bia', role,
  canEdit: role !== 'leitura', isEditor: role === 'editor', isTeamAdmin: role === 'admin_equipe',
});
vi.mock('@/hooks/use-membership', () => ({ useMembership: () => membro }));

// As funções antigas continuam no store (outras telas e o rollback). Ordenar
// não as usa mais: a ordem das ações vai pela RPC nova. `salvarOrdemDasAcoes`
// só volta na ação nova que entra pelo prazo sem buraco: renumerar a etapa
// para encaixá-la não é personalizar, e a RPC marcaria a etapa.
const salvarOrdemDasAcoes = vi.fn(async (_o: Array<{ id: string; ordem: number }>) => {});
const salvarOrdemDosBlocos = vi.fn(async (_e: string, _o: unknown[]) => {});
const propagateOrdemDasAcoes = vi.fn(async (..._a: unknown[]) => {});
const propagateOrdemDosBlocos = vi.fn(async (..._a: unknown[]) => {});
// Devolve a linha gravada com id, como o insert com select do banco.
const saveAcao = vi.fn(async (a: Record<string, unknown>) => ({ ...a, id: 'nova' }));
const propagateNewAction = vi.fn(async (..._a: unknown[]) => {});
const getAcoesByEvento = vi.fn(async () => acoes);
const updateAcao = vi.fn(async (..._a: unknown[]) => null);

// `user_id: 'dono'` = o mesmo id do usuário logado nos mocks. Trocar este campo
// é o que separa "o admin está no calendário DELE (o modelo)" de "o admin está
// atendendo um buffet" — e é disso que depende publicar ou marcar.
const EVENTO_BASE = {
  id: 'ev1', user_id: 'dono', name: 'Dia das Mães', event_date: '2026-05-10',
  sales_potential: 'Alto', suggestion: '', has_actions: true, hidden: false,
  event_category: null, event_subcategory: null, is_user_created: false,
};
let evento = { ...EVENTO_BASE };

// Duas do método (travadas) e uma da casa, no bloco do cardápio; e um segundo
// bloco, para haver o que reordenar.
const acaoBase = {
  event_id: 'ev1', user_id: 'dono', status: 'Pendente', responsible: '', notes: '',
  hidden: false, campos_extras: {}, created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};
let acoes: Array<Record<string, unknown>> = [];
const montarAcoes = () => [
  { ...acaoBase, id: 'a1', category_key: 'Criação de cardápio exclusivo', category_order: 1, sort_order: 10, what_to_do: 'Precificação do cardápio', days_to_delivery: 40, delivery_date: '2026-03-31', editable: false, hideable: false, is_user_created: false },
  { ...acaoBase, id: 'a2', category_key: 'Criação de cardápio exclusivo', category_order: 1, sort_order: 20, what_to_do: 'Cardápio pronto', days_to_delivery: 20, delivery_date: '2026-04-20', editable: false, hideable: false, is_user_created: false },
  { ...acaoBase, id: 'a3', category_key: 'Criação de cardápio exclusivo', category_order: 1, sort_order: 30, what_to_do: 'Fazer faxina', days_to_delivery: 90, delivery_date: '2026-02-09', editable: true, hideable: true, is_user_created: true },
  { ...acaoBase, id: 'b1', category_key: 'Criação da ativação de venda', category_order: 2, sort_order: 10, what_to_do: 'Montar a oferta', days_to_delivery: 30, delivery_date: '2026-04-10', editable: false, hideable: false, is_user_created: false },
];

vi.mock('@/lib/supabase-store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase-store')>()),
  getEvento: vi.fn(async () => evento),
  getAcoesByEvento: () => getAcoesByEvento(),
  getMyMembers: vi.fn(async () => []),
  getResponsibleWorkload: vi.fn(async () => ({})),
  updateAcao: (...a: unknown[]) => updateAcao(...a),
  updateEvento: vi.fn(async () => null),
  saveAcao: (a: Record<string, unknown>) => saveAcao(a),
  salvarOrdemDasAcoes: (o: Array<{ id: string; ordem: number }>) => salvarOrdemDasAcoes(o),
  salvarOrdemDosBlocos: (e: string, o: unknown[]) => salvarOrdemDosBlocos(e, o),
  propagateOrdemDasAcoes: (...a: unknown[]) => propagateOrdemDasAcoes(...a),
  propagateOrdemDosBlocos: (...a: unknown[]) => propagateOrdemDosBlocos(...a),
  propagateNewAction: (...a: unknown[]) => propagateNewAction(...a),
}));

// ── O banco da ordenação, de mentira ──────────────────────────────────────
//
// Faz o que a migração 20261006120000 promete, no mínimo necessário: o admin
// no calendário DELE publica (não marca); qualquer outro (o buffet, a equipe,
// o admin atendendo) marca a etapa. "Voltar" tira a marca.
type Marca = { coluna: string | null; direcao: 'asc' | 'desc' | null };
let marcasNoBanco = new Map<string, Marca>();
const ordenarBlocoEvento = vi.fn(async (
  _eventId: string, bloco: string, ids: string[], coluna?: string | null, direcao?: 'asc' | 'desc' | null,
) => {
  const publicando = admin && evento.user_id === 'dono';
  if (!publicando) marcasNoBanco.set(bloco, { coluna: coluna ?? null, direcao: direcao ?? null });
  // Grava a posição como o banco: as pedidas na ordem pedida, o resto da
  // etapa depois. Assim a próxima busca já vem na ordem gravada.
  const resto = acoes
    .filter((a) => a.category_key === bloco && !ids.includes(a.id as string))
    .sort((x, y) => (x.sort_order as number) - (y.sort_order as number))
    .map((a) => a.id as string);
  const sequencia = [...ids, ...resto];
  acoes = acoes.map((a) => {
    const i = sequencia.indexOf(a.id as string);
    return i < 0 ? a : { ...a, sort_order: (i + 1) * 10 };
  });
});
const voltarOrdemPadraoEvento = vi.fn(async (_eventId: string, bloco: string) => {
  marcasNoBanco.delete(bloco);
});
const listarBlocosComOrdemPropria = vi.fn(async (_alvo: unknown) => new Map(marcasNoBanco));

vi.mock('@/lib/ordem-propria', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/ordem-propria')>()),
  listarBlocosComOrdemPropria: (alvo: unknown) => listarBlocosComOrdemPropria(alvo),
  ordenarBlocoEvento: (...a: Parameters<typeof ordenarBlocoEvento>) => ordenarBlocoEvento(...a),
  voltarOrdemPadraoEvento: (...a: Parameters<typeof voltarOrdemPadraoEvento>) => voltarOrdemPadraoEvento(...a),
}));

// As cinco colunas nativas, na ordem da tabela.
const nativa = (chave: string, label: string): ColunaPersonalizada => ({
  id: `sys-${chave}`, label, tipo: 'sistema', opcoes: [], escopo: 'ambos', etapas: [],
  sort_order: 0, active: true, sistema: true, chave: chave as ColunaPersonalizada['chave'],
  suggested_event_id: null, operacao_tipo_key: null, pacote_categoria: null,
  pacote_subcategoria: null, evento_id: null, todas_etapas: false,
});
// Colunas que o admin criou, para a lixeira do cabeçalho (vazia por padrão).
let colunasExtras: ColunaPersonalizada[] = [];
const excluirColuna = vi.fn(async (_id: string) => {});
vi.mock('@/lib/colunas-store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/colunas-store')>()),
  listarColunas: vi.fn(async () => [
    nativa('what_to_do', 'O que fazer'), nativa('dias', 'Dias'),
    nativa('data', 'Entrega'), nativa('status', 'Status'),
    nativa('responsavel', 'Responsável'),
    ...colunasExtras,
  ]),
  excluirColuna: (id: string) => excluirColuna(id),
}));

import EventoDetalhePage from '@/pages/EventoDetalhePage';
import { FALTA_ATUALIZAR_O_BANCO } from '@/lib/ordem-propria';

const CARDAPIO = 'Criação de cardápio exclusivo';
const ATIVACAO = 'Criação da ativação de venda';
const VOLTAR = 'Voltar à ordem do admin';

const abrir = async () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/eventos/ev1']}>
        <Routes><Route path="/eventos/:id" element={<EventoDetalhePage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  // O título do bloco serve aos dois papéis: para o buffet a ação do método
  // vira texto travado, não campo, então não há `displayValue` para esperar.
  await screen.findAllByText(CARDAPIO);
  return qc;
};

/** A tabela do bloco (só a versão desktop; a do celular é a mesma lista). */
const tabelaDo = (bloco: string) => {
  const titulo = screen.getAllByText(bloco)[0];
  return titulo.closest('div.glass')!.querySelector('table')!;
};

/** O cartão inteiro do bloco no desktop (cabeçalho com os botões + tabela). */
const blocoDo = (bloco: string) => tabelaDo(bloco).closest('div.glass') as HTMLElement;

/** O cabeçalho de uma coluna na tabela do bloco. */
const thDe = (bloco: string, coluna: string) =>
  within(tabelaDo(bloco)).getByText(coluna).closest('th') as HTMLElement;

/** Os textos de "O que fazer", na ordem em que a tabela mostra. */
const textosDa = (tabela: HTMLTableElement) =>
  Array.from(tabela.querySelectorAll('tbody tr'))
    .map((tr) => (tr.querySelector('input[type="text"]') as HTMLInputElement | null)?.value
      ?? tr.querySelector('td span.relative')?.textContent?.trim() ?? '');

const ordemNaTela = (bloco: string) => textosDa(tabelaDo(bloco));

beforeEach(() => {
  vi.clearAllMocks();
  colunasExtras = [];
  admin = false;
  membro = { ...DONO };
  evento = { ...EVENTO_BASE };
  acoes = montarAcoes();
  marcasNoBanco = new Map();
});

describe('a ordem é a gravada, não a da data', () => {
  it('mostra na ordem do sort_order, mesmo com os prazos fora de ordem', async () => {
    await abrir();
    // Pela data, "Fazer faxina" (90 dias / 09/02) viria primeiro. Ela é a
    // última porque é a última posição gravada — que é o ponto.
    expect(ordemNaTela(CARDAPIO)).toEqual([
      'Precificação do cardápio', 'Cardápio pronto', 'Fazer faxina',
    ]);
  });

  it('não existe mais o botão "Ordenar por data"', async () => {
    admin = true;
    await abrir();
    expect(screen.queryByText('Ordenar por data')).toBeNull();
    expect(screen.queryByText('Ordem do cronograma')).toBeNull();
  });

  it('o bloco sem número gravado vai para o FIM, não para o topo', async () => {
    acoes = montarAcoes().map((a) => (
      a.category_key === ATIVACAO ? { ...a, category_order: null } : a
    ));
    await abrir();
    const blocos = Array.from(document.querySelectorAll('.hidden.md\\:block h3'))
      .map((h) => h.textContent?.trim());
    expect(blocos).toEqual([CARDAPIO, ATIVACAO]);
  });
});

describe('quem pode remanejar', () => {
  it('o buffet só tem alça na ação que ele criou', async () => {
    await abrir();
    const linhas = Array.from(tabelaDo(CARDAPIO).querySelectorAll('tbody tr'));
    const temAlca = linhas.map((tr) => !!tr.querySelector('td:first-child span[title]'));
    // Precificação e Cardápio pronto são do método; Fazer faxina é da casa.
    expect(temAlca).toEqual([false, false, true]);
  });

  it('o administrador tem alça em todas', async () => {
    admin = true;
    await abrir();
    const linhas = Array.from(tabelaDo(CARDAPIO).querySelectorAll('tbody tr'));
    expect(linhas.every((tr) => !!tr.querySelector('td:first-child span[title]'))).toBe(true);
  });

  it('o buffet não reordena BLOCO: sem alça no título e sem o botão de ordenar blocos', async () => {
    await abrir();
    expect(screen.queryByTitle('Ordenar os blocos: escolher qual etapa fica em cada posição')).toBeNull();
    expect(screen.queryByTitle('Arraste para mudar a posição deste bloco')).toBeNull();
  });

  it('o administrador reordena bloco — e a ordem desce para todos os buffets', async () => {
    admin = true;
    await abrir();
    fireEvent.click(screen.getByTitle('Ordenar os blocos: escolher qual etapa fica em cada posição'));
    const dialogo = await screen.findByRole('dialog');
    fireEvent.click(within(dialogo).getByLabelText(`Subir ${ATIVACAO}`));
    fireEvent.click(within(dialogo).getByText('Salvar ordem'));

    await waitFor(() => expect(salvarOrdemDosBlocos).toHaveBeenCalled());
    expect(salvarOrdemDosBlocos.mock.calls[0][1]).toEqual([
      { category_key: ATIVACAO, ordem: 1 },
      { category_key: CARDAPIO, ordem: 2 },
    ]);
    expect(propagateOrdemDosBlocos).toHaveBeenCalledWith(
      'Dia das Mães', '2026-05-10', [ATIVACAO, CARDAPIO],
    );
  });
});

// ── Quem pode ordenar as ações (cabeçalho, alça, diálogo, "Ordenar") ─────
describe('quem pode ordenar as ações', () => {
  it.each(['leitura', 'editor'] as const)(
    'membro %s: sem clique no cabeçalho, sem alça, sem diálogo e sem botão de voltar',
    async (papel) => {
      membro = membroDaEquipe(papel);
      evento = { ...EVENTO_BASE, user_id: 'patroa' };
      // Mesmo com a etapa marcada: voltar também é ordenar, e o banco recusaria.
      marcasNoBanco.set(CARDAPIO, { coluna: null, direcao: null });
      await abrir();
      await waitFor(() => expect(listarBlocosComOrdemPropria).toHaveBeenCalled());

      const linhas = Array.from(tabelaDo(CARDAPIO).querySelectorAll('tbody tr'));
      expect(linhas.some((tr) => !!tr.querySelector('td:first-child span[title]'))).toBe(false);
      expect(screen.queryAllByTitle('Ordenar as ações deste bloco')).toHaveLength(0);
      expect(screen.queryAllByTitle('Ordenar')).toHaveLength(0);
      expect(screen.queryAllByTitle(VOLTAR)).toHaveLength(0);

      // O cabeçalho é só um rótulo: nem seta, nem clique que grave.
      const th = thDe(CARDAPIO, 'Entrega');
      expect(th).not.toHaveAttribute('aria-sort');
      fireEvent.click(th);
      expect(ordenarBlocoEvento).not.toHaveBeenCalled();
    },
  );

  it('admin da equipe ordena como o dono: o cabeçalho grava e a etapa ganha a marca', async () => {
    membro = membroDaEquipe('admin_equipe');
    evento = { ...EVENTO_BASE, user_id: 'patroa' };
    await abrir();

    // A alça segue a regra do buffet: só na ação da casa.
    const linhas = Array.from(tabelaDo(CARDAPIO).querySelectorAll('tbody tr'));
    expect(linhas.map((tr) => !!tr.querySelector('td:first-child span[title]'))).toEqual([false, false, true]);

    fireEvent.click(thDe(CARDAPIO, 'Entrega'));
    await waitFor(() => expect(ordenarBlocoEvento).toHaveBeenCalledWith(
      'ev1', CARDAPIO, ['a3', 'a1', 'a2'], 'sys-data', 'asc',
    ));
    expect(within(blocoDo(CARDAPIO)).getByTitle(VOLTAR)).toBeTruthy();
  });

  it('campanha inativa: nem o administrador ordena', async () => {
    admin = true;
    evento = { ...EVENTO_BASE, has_actions: false };
    await abrir();
    fireEvent.click(thDe(CARDAPIO, 'Entrega'));
    expect(ordenarBlocoEvento).not.toHaveBeenCalled();
    expect(screen.queryAllByTitle('Ordenar as ações deste bloco')).toHaveLength(0);
  });
});

describe('o diálogo de ordenar as ações', () => {
  it('trava as ações do método para o buffet — mas deixa a dele passar entre elas', async () => {
    await abrir();
    fireEvent.click(screen.getAllByTitle('Ordenar as ações deste bloco')[0]);
    const dialogo = await screen.findByRole('dialog');

    // As duas do método não sobem nem descem.
    expect(within(dialogo).getByLabelText('Subir Precificação do cardápio')).toBeDisabled();
    expect(within(dialogo).getByLabelText('Descer Cardápio pronto')).toBeDisabled();

    // A da casa sobe — e ultrapassa a do método, que desce uma posição.
    fireEvent.click(within(dialogo).getByLabelText('Subir Fazer faxina'));
    fireEvent.click(within(dialogo).getByText('Salvar ordem'));

    // Vai pela RPC nova, sem coluna (não veio do cabeçalho).
    await waitFor(() => expect(ordenarBlocoEvento).toHaveBeenCalledWith(
      'ev1', CARDAPIO, ['a1', 'a3', 'a2'], null, null,
    ));
    expect(salvarOrdemDasAcoes).not.toHaveBeenCalled();
    expect(propagateOrdemDasAcoes).not.toHaveBeenCalled();
    // No calendário do buffet, ordenar marca a etapa: aparece o botão de voltar.
    expect(await within(blocoDo(CARDAPIO)).findByTitle(VOLTAR)).toBeTruthy();
  });

  it('a nova ordem aparece na tela na hora, sem recarregar', async () => {
    admin = true;
    await abrir();
    fireEvent.click(screen.getAllByTitle('Ordenar as ações deste bloco')[0]);
    const dialogo = await screen.findByRole('dialog');
    fireEvent.click(within(dialogo).getByLabelText('Subir Fazer faxina'));
    fireEvent.click(within(dialogo).getByText('Salvar ordem'));

    await waitFor(() => expect(ordemNaTela(CARDAPIO)).toEqual([
      'Precificação do cardápio', 'Fazer faxina', 'Cardápio pronto',
    ]));
  });

  // A dica olhava `isAdmin`: o admin atendendo um buffet lia que a ordem
  // descia para todos, e ela parava ali.
  it('a dica fala de publicar só no calendário do admin', async () => {
    admin = true;
    await abrir();
    fireEvent.click(screen.getAllByTitle('Ordenar as ações deste bloco')[0]);
    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByText(/desce para o mesmo evento/)).toBeTruthy();
  });

  it('o admin atendendo um buffet lê que vale só para ele', async () => {
    admin = true;
    evento = { ...EVENTO_BASE, user_id: 'outro-buffet' };
    await abrir();
    fireEvent.click(screen.getAllByTitle('Ordenar as ações deste bloco')[0]);
    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByText(/Vale só para este buffet/)).toBeTruthy();
    expect(within(dialogo).queryByText(/desce para/)).toBeNull();
  });

  it('o buffet lê que a etapa deixa de seguir o admin', async () => {
    await abrir();
    fireEvent.click(screen.getAllByTitle('Ordenar as ações deste bloco')[0]);
    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByText(/deixa de acompanhar a ordem do admin/)).toBeTruthy();
  });
});

describe('o cabeçalho ordena a etapa — e grava', () => {
  it('o buffet AGORA ordena pelo cabeçalho, ações do método inclusive, e a etapa ganha a marca', async () => {
    await abrir();
    fireEvent.click(thDe(CARDAPIO, 'Entrega'));

    // 09/02 (faxina) → 31/03 (precificação) → 20/04 (cardápio pronto): as do
    // método também mudam de lugar, que é o que "ordenar por data" pede.
    await waitFor(() => expect(ordenarBlocoEvento).toHaveBeenCalledWith(
      'ev1', CARDAPIO, ['a3', 'a1', 'a2'], 'sys-data', 'asc',
    ));
    expect(ordemNaTela(CARDAPIO)).toEqual(['Fazer faxina', 'Precificação do cardápio', 'Cardápio pronto']);
    expect(salvarOrdemDasAcoes).not.toHaveBeenCalled();
    expect(thDe(CARDAPIO, 'Entrega')).toHaveAttribute('aria-sort', 'ascending');

    // A marca é da etapa: só o bloco ordenado ganha o botão de voltar.
    expect(within(blocoDo(CARDAPIO)).getByTitle(VOLTAR)).toBeTruthy();
    expect(within(blocoDo(ATIVACAO)).queryByTitle(VOLTAR)).toBeNull();
  });

  it('a marca aparece na hora, antes de o banco responder', async () => {
    ordenarBlocoEvento.mockImplementationOnce(() => new Promise(() => {}));
    await abrir();
    fireEvent.click(thDe(CARDAPIO, 'Entrega'));
    expect(await within(blocoDo(CARDAPIO)).findByTitle(VOLTAR)).toBeTruthy();
  });

  // A marca em "crescente" e não em "decrescente": sem marca nenhuma o
  // primeiro clique também daria crescente, e o teste não provaria nada. Só
  // quem parte da marca chega a "decrescente" no primeiro clique.
  it('a seta vem da marca gravada (sobrevive ao F5), e o próximo clique parte dela', async () => {
    marcasNoBanco.set(CARDAPIO, { coluna: 'sys-data', direcao: 'asc' });
    await abrir();
    await waitFor(() => expect(thDe(CARDAPIO, 'Entrega')).toHaveAttribute('aria-sort', 'ascending'));
    expect(thDe(ATIVACAO, 'Entrega')).toHaveAttribute('aria-sort', 'none');

    fireEvent.click(thDe(CARDAPIO, 'Entrega'));
    await waitFor(() => expect(ordenarBlocoEvento).toHaveBeenCalledWith(
      'ev1', CARDAPIO, ['a2', 'a1', 'a3'], 'sys-data', 'desc',
    ));
  });

  it('o admin no calendário DELE publica: grava pela RPC e a etapa não ganha marca', async () => {
    admin = true;
    await abrir();
    fireEvent.click(thDe(CARDAPIO, 'Entrega'));

    await waitFor(() => expect(ordenarBlocoEvento).toHaveBeenCalledWith(
      'ev1', CARDAPIO, ['a3', 'a1', 'a2'], 'sys-data', 'asc',
    ));
    // Quem desce para os buffets é o banco, não a tela.
    expect(propagateOrdemDasAcoes).not.toHaveBeenCalled();
    expect(salvarOrdemDasAcoes).not.toHaveBeenCalled();
    expect(screen.queryAllByTitle(VOLTAR)).toHaveLength(0);
    // A seta fica na tela dele mesmo sem marca.
    expect(thDe(CARDAPIO, 'Entrega').querySelector('.lucide-arrow-up')).toBeTruthy();
  });

  it('vale só para o bloco clicado: o vizinho fica como estava', async () => {
    admin = true;
    await abrir();
    fireEvent.click(thDe(CARDAPIO, 'Entrega'));
    await waitFor(() => expect(ordenarBlocoEvento).toHaveBeenCalledTimes(1));
    expect(ordenarBlocoEvento.mock.calls[0][2]).not.toContain('b1');
  });

  it('o segundo clique na mesma coluna inverte', async () => {
    admin = true;
    await abrir();
    fireEvent.click(thDe(CARDAPIO, 'Entrega'));
    await waitFor(() => expect(ordenarBlocoEvento).toHaveBeenCalledTimes(1));
    fireEvent.click(thDe(CARDAPIO, 'Entrega'));
    await waitFor(() => expect(ordenarBlocoEvento).toHaveBeenCalledTimes(2));
    expect(ordenarBlocoEvento.mock.calls[1].slice(2)).toEqual([['a2', 'a1', 'a3'], 'sys-data', 'desc']);
  });

  it('a ação oculta não vai na lista: o banco a põe depois das visíveis', async () => {
    acoes = montarAcoes().map((a) => (a.id === 'a2' ? { ...a, hidden: true } : a));
    await abrir();
    fireEvent.click(thDe(CARDAPIO, 'Entrega'));
    await waitFor(() => expect(ordenarBlocoEvento).toHaveBeenCalledWith(
      'ev1', CARDAPIO, ['a3', 'a1'], 'sys-data', 'asc',
    ));
  });

  // Conferir só a recarga não bastava: ela traz do banco o mesmo que o cache
  // já tinha, o React Query devolve o mesmo objeto e a tela seguia com a
  // ordem recusada, a seta acesa e o botão de voltar. Tudo isso tem de voltar.
  it('banco sem a migração: a frase diz o que falta, a ordem, a seta e a marca voltam, e a tela recarrega', async () => {
    ordenarBlocoEvento.mockRejectedValueOnce(new Error(FALTA_ATUALIZAR_O_BANCO));
    await abrir();
    expect(getAcoesByEvento).toHaveBeenCalledTimes(1);
    fireEvent.click(thDe(CARDAPIO, 'Entrega'));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(FALTA_ATUALIZAR_O_BANCO));
    await waitFor(() => expect(getAcoesByEvento).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(ordemNaTela(CARDAPIO)).toEqual([
      'Precificação do cardápio', 'Cardápio pronto', 'Fazer faxina',
    ]));
    expect(thDe(CARDAPIO, 'Entrega')).toHaveAttribute('aria-sort', 'none');
    expect(within(blocoDo(CARDAPIO)).queryByTitle(VOLTAR)).toBeNull();
  });

  it('outro erro vira a frase genérica, e a ordem também volta', async () => {
    ordenarBlocoEvento.mockRejectedValueOnce({ code: '42501', message: 'Sem permissão para ordenar este calendário' });
    await abrir();
    fireEvent.click(thDe(CARDAPIO, 'Entrega'));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Não foi possível salvar a ordem das ações.'));
    await waitFor(() => expect(ordemNaTela(CARDAPIO)).toEqual([
      'Precificação do cardápio', 'Cardápio pronto', 'Fazer faxina',
    ]));
    expect(thDe(CARDAPIO, 'Entrega')).toHaveAttribute('aria-sort', 'none');
  });

  it('falhou com a etapa já marcada: a marca antiga e a seta dela voltam', async () => {
    marcasNoBanco.set(CARDAPIO, { coluna: 'sys-dias', direcao: 'desc' });
    ordenarBlocoEvento.mockRejectedValueOnce(new Error('rede'));
    await abrir();
    await waitFor(() => expect(thDe(CARDAPIO, 'Dias')).toHaveAttribute('aria-sort', 'descending'));
    fireEvent.click(thDe(CARDAPIO, 'Entrega'));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    await waitFor(() => expect(thDe(CARDAPIO, 'Dias')).toHaveAttribute('aria-sort', 'descending'));
    expect(thDe(CARDAPIO, 'Entrega')).toHaveAttribute('aria-sort', 'none');
    expect(within(blocoDo(CARDAPIO)).getByTitle(VOLTAR)).toBeTruthy();
  });

  // O caminho contrário: o diálogo apaga a seta antes de gravar. Se o banco
  // recusar, a ordem por coluna continua valendo, e a seta tem de voltar.
  // O admin no calendário dele: sem marca, a seta vive só no estado da tela,
  // e é ele que tem de voltar. (O cabeçalho do admin arrasta coluna e não
  // tem aria-sort; a seta é o ícone.)
  it('o diálogo falhou: a seta que ele apagou volta', async () => {
    admin = true;
    await abrir();
    const setaAcesa = () => thDe(CARDAPIO, 'Entrega').querySelector('.lucide-arrow-up');
    fireEvent.click(thDe(CARDAPIO, 'Entrega'));
    await waitFor(() => expect(setaAcesa()).toBeTruthy());

    ordenarBlocoEvento.mockRejectedValueOnce(new Error('rede'));
    fireEvent.click(screen.getAllByTitle('Ordenar as ações deste bloco')[0]);
    const dialogo = await screen.findByRole('dialog');
    fireEvent.click(within(dialogo).getByLabelText('Subir Precificação do cardápio'));
    fireEvent.click(within(dialogo).getByText('Salvar ordem'));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Não foi possível salvar a ordem das ações.'));
    await waitFor(() => expect(setaAcesa()).toBeTruthy());
    expect(ordemNaTela(CARDAPIO)).toEqual(['Fazer faxina', 'Precificação do cardápio', 'Cardápio pronto']);
  });
});

// Outra pessoa ordenou (ou voltou) a etapa: o tempo real manda o evento buscar
// de novo, e as marcas têm de vir junto, senão a seta e o botão de voltar
// ficam velhos até reabrir a tela.
describe('as marcas acompanham a busca do evento', () => {
  it('o evento buscado de novo (o aviso do tempo real) relê as marcas', async () => {
    const qc = await abrir();
    expect(within(blocoDo(CARDAPIO)).queryByTitle(VOLTAR)).toBeNull();

    marcasNoBanco.set(CARDAPIO, { coluna: 'sys-data', direcao: 'asc' });
    // É o que invalidarAcoesDeCampanha faz com o aviso do Realtime.
    await qc.invalidateQueries({ queryKey: ['evento'], refetchType: 'active' });

    expect(await within(blocoDo(CARDAPIO)).findByTitle(VOLTAR)).toBeTruthy();
    await waitFor(() => expect(thDe(CARDAPIO, 'Entrega')).toHaveAttribute('aria-sort', 'ascending'));
  });

  it('gravar um campo (só o cache muda, sem buscar) não relê as marcas', async () => {
    const qc = await abrir();
    await waitFor(() => expect(listarBlocosComOrdemPropria).toHaveBeenCalledTimes(1));

    // É o que handleAcaoUpdate faz depois de gravar um campo.
    qc.setQueryData<{ evento: unknown; acoes: Array<Record<string, unknown>> }>(['evento', 'ev1'], (antigo) => (
      antigo ? { ...antigo, acoes: antigo.acoes.map((a) => (a.id === 'a3' ? { ...a, notes: 'nova' } : a)) } : antigo
    ));
    await new Promise((r) => setTimeout(r, 20));
    expect(listarBlocosComOrdemPropria).toHaveBeenCalledTimes(1);
  });
});

describe('celular: "Ordenar" no cabeçalho da etapa', () => {
  it('escolher a coluna é o mesmo que clicar no cabeçalho', async () => {
    await abrir();
    // Só o cartão do celular tem o botão (o desktop tem o cabeçalho).
    const botoes = screen.getAllByTitle('Ordenar');
    expect(botoes).toHaveLength(1); // a etapa da ativação tem uma ação só
    // Pelo teclado: o jsdom não tem PointerEvent, que é por onde o Radix abre.
    fireEvent.keyDown(botoes[0], { key: 'Enter' });
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent))
      .toEqual(['O que fazer', 'Dias', 'Entrega', 'Status', 'Responsável']);
    fireEvent.click(screen.getByRole('menuitem', { name: /Entrega/ }));

    await waitFor(() => expect(ordenarBlocoEvento).toHaveBeenCalledWith(
      'ev1', CARDAPIO, ['a3', 'a1', 'a2'], 'sys-data', 'asc',
    ));
  });
});

describe('voltar à ordem do admin', () => {
  it('a etapa marcada mostra o botão só nela; o clique tira a marca e recarrega', async () => {
    marcasNoBanco.set(CARDAPIO, { coluna: null, direcao: null });
    await abrir();
    const botao = await within(blocoDo(CARDAPIO)).findByTitle(VOLTAR);
    expect(within(blocoDo(ATIVACAO)).queryByTitle(VOLTAR)).toBeNull();
    expect(getAcoesByEvento).toHaveBeenCalledTimes(1);

    fireEvent.click(botao);
    await waitFor(() => expect(voltarOrdemPadraoEvento).toHaveBeenCalledWith('ev1', CARDAPIO));
    await waitFor(() => expect(screen.queryAllByTitle(VOLTAR)).toHaveLength(0));
    // A ordem nova é a do modelo, e quem a calcula é o banco: a tela busca.
    await waitFor(() => expect(getAcoesByEvento).toHaveBeenCalledTimes(2));
    expect(toast.success).toHaveBeenCalledWith('A etapa voltou à ordem do admin');
  });

  it('voltar apaga também a seta que a marca desenhava', async () => {
    marcasNoBanco.set(CARDAPIO, { coluna: 'sys-data', direcao: 'asc' });
    await abrir();
    await waitFor(() => expect(thDe(CARDAPIO, 'Entrega')).toHaveAttribute('aria-sort', 'ascending'));
    fireEvent.click(within(blocoDo(CARDAPIO)).getByTitle(VOLTAR));
    await waitFor(() => expect(thDe(CARDAPIO, 'Entrega')).toHaveAttribute('aria-sort', 'none'));
  });

  it('falhou: avisa e a marca continua', async () => {
    marcasNoBanco.set(CARDAPIO, { coluna: null, direcao: null });
    voltarOrdemPadraoEvento.mockRejectedValueOnce(new Error('rede'));
    await abrir();
    fireEvent.click(await within(blocoDo(CARDAPIO)).findByTitle(VOLTAR));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Não foi possível voltar à ordem do admin.'));
    expect(within(blocoDo(CARDAPIO)).getByTitle(VOLTAR)).toBeTruthy();
  });
});

// ── Publicar ≠ ser admin ──────────────────────────────────────────────────
//
// O admin nunca olha "o sistema": ele entra sempre pelo calendário de alguém.
// Enquanto a propagação olhava só `isAdmin`, arrumar uma coisa para um cliente
// reescrevia o mesmo evento nos outros 1.900 — e não havia como atender um
// buffet sozinho.
describe('admin ATENDENDO um buffet: vale só para ele', () => {
  beforeEach(() => {
    admin = true;
    evento = { ...EVENTO_BASE, user_id: 'outro-buffet' };
  });

  it('reordenar bloco grava aqui e não desce para ninguém', async () => {
    await abrir();
    fireEvent.click(screen.getByTitle('Ordenar os blocos: escolher qual etapa fica em cada posição'));
    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByText(/Vale só para este buffet/)).toBeTruthy();
    fireEvent.click(within(dialogo).getByLabelText(`Subir ${ATIVACAO}`));
    fireEvent.click(within(dialogo).getByText('Salvar ordem'));

    await waitFor(() => expect(salvarOrdemDosBlocos).toHaveBeenCalled());
    expect(propagateOrdemDosBlocos).not.toHaveBeenCalled();
  });

  it('ordenar pelo cabeçalho marca a etapa DESTE buffet (e ela para de seguir o admin)', async () => {
    await abrir();
    fireEvent.click(thDe(CARDAPIO, 'Entrega'));

    await waitFor(() => expect(ordenarBlocoEvento).toHaveBeenCalledWith(
      'ev1', CARDAPIO, ['a3', 'a1', 'a2'], 'sys-data', 'asc',
    ));
    expect(propagateOrdemDasAcoes).not.toHaveBeenCalled();
    expect(await within(blocoDo(CARDAPIO)).findByTitle(VOLTAR)).toBeTruthy();
  });

  it('e é ele quem pode devolver a etapa à ordem do admin', async () => {
    marcasNoBanco.set(CARDAPIO, { coluna: null, direcao: null });
    await abrir();
    fireEvent.click(await within(blocoDo(CARDAPIO)).findByTitle(VOLTAR));
    await waitFor(() => expect(voltarOrdemPadraoEvento).toHaveBeenCalledWith('ev1', CARDAPIO));
  });
});

describe('ações ocultas: ordem só de tela', () => {
  it('o cabeçalho das ocultas ordena a tabela delas, sem gravar e sem marcar', async () => {
    acoes = montarAcoes().map((a) => (a.id === 'a1' || a.id === 'a3' ? { ...a, hidden: true } : a));
    await abrir();
    const tabela = screen.getByText(/Ações ocultas/).closest('div.mt-8')!.querySelector('table')!;
    // Como vieram do banco: precificação (31/03) e faxina (09/02).
    expect(textosDa(tabela)).toEqual(['Precificação do cardápio', 'Fazer faxina']);

    fireEvent.click(within(tabela).getByText('Entrega'));
    expect(textosDa(tabela)).toEqual(['Fazer faxina', 'Precificação do cardápio']);
    fireEvent.click(within(tabela).getByText('Entrega'));
    expect(textosDa(tabela)).toEqual(['Precificação do cardápio', 'Fazer faxina']);

    expect(ordenarBlocoEvento).not.toHaveBeenCalled();
    expect(screen.queryAllByTitle(VOLTAR)).toHaveLength(0);
  });
});

describe('nova ação: popup com tudo obrigatório', () => {
  it('não grava nada ao abrir, e Cancelar não deixa rastro', async () => {
    await abrir();
    fireEvent.click(screen.getAllByText('Adicionar ação')[0]);
    const dialogo = await screen.findByRole('dialog');
    expect(saveAcao).not.toHaveBeenCalled();
    fireEvent.click(within(dialogo).getByText('Cancelar'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(saveAcao).not.toHaveBeenCalled();
  });

  it('o responsável é opcional: com texto e prazo a ação já pode nascer sem dono', async () => {
    await abrir();
    fireEvent.click(screen.getAllByText('Adicionar ação')[0]);
    const dialogo = await screen.findByRole('dialog');
    const adicionar = within(dialogo).getByText('Adicionar');
    expect(adicionar).toBeDisabled();
    // O rótulo avisa, como nas outras colunas que podem ficar vazias.
    expect(within(dialogo).getByText('Responsável').parentElement).toHaveTextContent('(opcional)');

    fireEvent.change(within(dialogo).getByPlaceholderText('Ex.: Fotografar o cardápio finalizado'), {
      target: { value: 'Conferir o estoque' },
    });
    expect(adicionar).toBeDisabled(); // ainda falta o prazo

    fireEvent.change(within(dialogo).getByPlaceholderText('30'), { target: { value: '15' } });
    await waitFor(() => expect(adicionar).toBeEnabled());
    expect(within(dialogo).queryByText(/Falta preencher/)).toBeNull();
    fireEvent.click(adicionar);

    await waitFor(() => expect(saveAcao).toHaveBeenCalled());
    expect(saveAcao.mock.calls[0][0]).toMatchObject({ what_to_do: 'Conferir o estoque', responsible: '' });
  });

  it('com o responsável escolhido, a ação nasce com ele', async () => {
    await abrir();
    fireEvent.click(screen.getAllByText('Adicionar ação')[0]);
    const dialogo = await screen.findByRole('dialog');
    const adicionar = within(dialogo).getByText('Adicionar');

    fireEvent.change(within(dialogo).getByPlaceholderText('Ex.: Fotografar o cardápio finalizado'), {
      target: { value: 'Conferir o estoque' },
    });
    fireEvent.change(within(dialogo).getByPlaceholderText('30'), { target: { value: '15' } });

    // O seletor de responsável abre num portal, fora do diálogo.
    fireEvent.click(within(dialogo).getByText('Atribuir'));
    fireEvent.click(await screen.findByText('Dona'));

    await waitFor(() => expect(adicionar).toBeEnabled());
    fireEvent.click(adicionar);

    await waitFor(() => expect(saveAcao).toHaveBeenCalled());
    const gravada = saveAcao.mock.calls[0][0];
    expect(gravada).toMatchObject({
      category_key: CARDAPIO,
      what_to_do: 'Conferir o estoque',
      responsible: 'Dona',
      days_to_delivery: 15,
      delivery_date: '2026-04-25', // 10/05 menos 15 dias
      is_user_created: true,
      category_order: 1,
      // Pelo prazo: a etapa é 40, 20, 90 dias e a de 15 vence depois da
      // última que vence antes dela (a de 90), que é o fim do bloco (a última
      // gravada era 30).
      sort_order: 40,
    });
  });
});

// ── A ação nova e a ordem de entrega ──────────────────────────────────────
//
// O CASO (06/10/2026): na etapa Comercial o dono tinha 45 e 45 dias, criou
// uma de 50 e outra de 20, as duas foram para o fim, e ele perguntou "por que
// ainda não arrumou". Depois: "por padrão deixa sempre na ordem do mais
// recente para o mais distante as ações, mesmo quando ele cria um ou quando um
// adm cria". A regra: a ação nova entra SEMPRE no lugar do prazo, mesmo numa
// etapa que não está toda em ordem de entrega. A única exceção é a etapa
// ordenada de propósito por OUTRA coluna (a seta em outra coluna, ou em
// Entrega/Dias decrescente): aí a nova vai para o fim.
describe('ação nova: entra sempre pelo prazo', () => {
  /** Uma ação da etapa do cardápio com o prazo e o número dados. */
  const daEtapa = (id: string, dias: number | null, sort: number | null, extra: Record<string, unknown> = {}) => ({
    ...acaoBase, id, category_key: CARDAPIO, category_order: 1, sort_order: sort,
    what_to_do: `Ação ${id}`, days_to_delivery: dias,
    delivery_date: dias === null ? null : format(subDays(parseISO(EVENTO_BASE.event_date), dias), 'yyyy-MM-dd'),
    editable: true, hideable: true, is_user_created: true, ...extra,
  });
  const ativacao = () => montarAcoes().filter((a) => a.category_key === ATIVACAO);
  /** A etapa Comercial do dono depois da renumeração da migration: 50, 45, 45, 20. */
  const comercial = () => [
    daEtapa('c1', 50, 10), daEtapa('c2', 45, 20), daEtapa('c3', 45, 30), daEtapa('c4', 20, 40), ...ativacao(),
  ];

  /** Cria a ação pelo popup do bloco e devolve o que foi para o banco. */
  const adicionarPeloPopup = async (texto: string, dias: string) => {
    fireEvent.click(within(blocoDo(CARDAPIO)).getByText('Adicionar ação'));
    const dialogo = await screen.findByRole('dialog');
    fireEvent.change(within(dialogo).getByPlaceholderText('Ex.: Fotografar o cardápio finalizado'), {
      target: { value: texto },
    });
    fireEvent.change(within(dialogo).getByPlaceholderText('30'), { target: { value: dias } });
    fireEvent.click(within(dialogo).getByText('Atribuir'));
    fireEvent.click(await screen.findByText('Dona'));
    const adicionar = within(dialogo).getByText('Adicionar');
    await waitFor(() => expect(adicionar).toBeEnabled());
    fireEvent.click(adicionar);
    await waitFor(() => expect(saveAcao).toHaveBeenCalled());
    return saveAcao.mock.calls[0][0];
  };

  it('entra no buraco do prazo dela, sem renumerar e sem marcar a etapa', async () => {
    acoes = comercial();
    await abrir();
    const gravada = await adicionarPeloPopup('Revisar o contrato', '30');
    // Depois das de 45 (30), antes da de 20 (40).
    expect(gravada).toMatchObject({ category_key: CARDAPIO, days_to_delivery: 30, sort_order: 35, category_order: 1 });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Ação adicionada'));
    expect(salvarOrdemDasAcoes).not.toHaveBeenCalled();
    expect(ordenarBlocoEvento).not.toHaveBeenCalled();
    // Evento com todas as etapas numeradas: a posição delas não é regravada.
    expect(salvarOrdemDosBlocos).not.toHaveBeenCalled();
    expect(within(blocoDo(CARDAPIO)).queryByTitle(VOLTAR)).toBeNull();
  });

  it.each([
    ['vence antes de todas: vai para o topo', '60', 5],
    ['empate: fica depois das que já estavam', '45', 35],
    ['empata com a última: vai para o fim', '20', 50],
    ['depois do evento (negativo): vai para o fim', '-3', 50],
  ])('%s', async (_caso, dias, sortOrder) => {
    acoes = comercial();
    await abrir();
    const gravada = await adicionarPeloPopup('Nova', dias);
    expect(gravada).toMatchObject({ days_to_delivery: Number(dias), sort_order: sortOrder });
    expect(salvarOrdemDasAcoes).not.toHaveBeenCalled();
  });

  // Até a parte 3 a etapa fora de ordem recebia a nova no fim. Agora não: sem
  // seta em outra coluna, a nova entra pelo prazo do mesmo jeito.
  it('a etapa fora de ordem sem seta: a nova que vence antes de todas vai para o topo', async () => {
    // 40, 20, 90: a faxina de 90 dias está por último.
    await abrir();
    const gravada = await adicionarPeloPopup('Nova', '100');
    expect(gravada).toMatchObject({ sort_order: 5 });
    expect(salvarOrdemDasAcoes).not.toHaveBeenCalled();
    expect(ordenarBlocoEvento).not.toHaveBeenCalled();
  });

  // O caso do dono: a etapa ficou gravada assim antes da migration. A nova de
  // 30 dias entra logo depois da última que vence antes dela (a de 50), e não
  // no fim. A etapa não é arrumada inteira: só a nova procura o lugar.
  it('o caso do dono (45, 45, 50, 20): a de 30 entra logo depois da de 50', async () => {
    acoes = [daEtapa('c1', 45, 10), daEtapa('c2', 45, 20), daEtapa('c3', 50, 30), daEtapa('c4', 20, 40), ...ativacao()];
    await abrir();
    const gravada = await adicionarPeloPopup('Nova', '30');
    expect(gravada).toMatchObject({ days_to_delivery: 30, sort_order: 35 });
    expect(salvarOrdemDasAcoes).not.toHaveBeenCalled();
    expect(ordenarBlocoEvento).not.toHaveBeenCalled();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Ação adicionada'));
  });

  it('o caso do dono sem buraco: a etapa é renumerada com a nova depois da de 50, e ninguém mais sai do lugar', async () => {
    acoes = [daEtapa('c1', 45, 10), daEtapa('c2', 45, 20), daEtapa('c3', 50, 30), daEtapa('c4', 20, 31), ...ativacao()];
    await abrir();
    const gravada = await adicionarPeloPopup('Nova', '30');
    expect(gravada).toMatchObject({ sort_order: 41 });
    await waitFor(() => expect(salvarOrdemDasAcoes).toHaveBeenCalledWith([
      { id: 'nova', ordem: 40 }, { id: 'c4', ordem: 50 },
    ]));
    expect(ordenarBlocoEvento).not.toHaveBeenCalled();
  });

  it('as ocultas não contam para o lugar, e o número não repete o delas', async () => {
    // Pela tela a etapa é 50, 20. A oculta de 90 dias no meio dela não conta:
    // a nova de 30 entra entre a de 50 e a de 20, sem pegar o 15 da oculta.
    acoes = [daEtapa('c1', 50, 10), daEtapa('h1', 90, 15, { hidden: true }), daEtapa('c2', 20, 20), ...ativacao()];
    await abrir();
    const gravada = await adicionarPeloPopup('Nova', '30');
    // O meio entre 10 e 20 é o 15 da oculta: fica com o vizinho de baixo, 14.
    // Se a oculta contasse, a nova iria depois dela e ganharia 17 (entre 15 e 20).
    expect(gravada.sort_order).toBe(14);
    expect(salvarOrdemDasAcoes).not.toHaveBeenCalled();
  });

  it('a oculta embaixo da etapa não puxa a nova para o fim', async () => {
    // Pela tela a etapa é 50, 20; a oculta de 90 dias está por último. A nova
    // de 30 entra entre as duas visíveis (15). Se a oculta contasse, a de 30
    // iria depois dela, que é o fim (40).
    acoes = [daEtapa('c1', 50, 10), daEtapa('c2', 20, 20), daEtapa('h1', 90, 30, { hidden: true }), ...ativacao()];
    await abrir();
    const gravada = await adicionarPeloPopup('Nova', '30');
    expect(gravada.sort_order).toBe(15);
    expect(salvarOrdemDasAcoes).not.toHaveBeenCalled();
  });

  it('sem buraco entre as vizinhas: grava no fim e renumera a etapa por update direto, sem mexer na marca', async () => {
    // O buffet ordenou a etapa por "Entrega" crescente, que é a própria ordem
    // de entrega (não é a exceção). Entrar pelo prazo não é personalizar: a
    // marca fica como está.
    marcasNoBanco.set(CARDAPIO, { coluna: 'sys-data', direcao: 'asc' });
    acoes = [daEtapa('c1', 50, 10), daEtapa('c2', 45, 11), daEtapa('c3', 20, 20), ...ativacao()];
    await abrir();
    const gravada = await adicionarPeloPopup('Nova', '47');

    // Entre 10 e 11 não cabe: a nova nasce no fim e a etapa é renumerada já com
    // o id dela. A de 50 dias continua com 10 e não vai ao banco.
    expect(gravada).toMatchObject({ sort_order: 30 });
    await waitFor(() => expect(salvarOrdemDasAcoes).toHaveBeenCalledWith([
      { id: 'nova', ordem: 20 }, { id: 'c2', ordem: 30 }, { id: 'c3', ordem: 40 },
    ]));
    expect(saveAcao.mock.invocationCallOrder[0]).toBeLessThan(salvarOrdemDasAcoes.mock.invocationCallOrder[0]);
    expect(ordenarBlocoEvento).not.toHaveBeenCalled();
    expect(voltarOrdemPadraoEvento).not.toHaveBeenCalled();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Ação adicionada'));
    expect(within(blocoDo(CARDAPIO)).getByTitle(VOLTAR)).toBeTruthy();
  });

  // A renumeração são updates em paralelo: uma falha no meio deixa parte da
  // etapa renumerada. O aviso não promete lugar nenhum.
  const NAO_ENCAIXOU = 'Ação adicionada, mas não deu para encaixá-la pelo prazo.';

  it('a renumeração falhou: a ação fica com o número com que nasceu e o aviso diz que não entrou pelo prazo', async () => {
    salvarOrdemDasAcoes.mockRejectedValueOnce(new Error('rede'));
    acoes = [daEtapa('c1', 50, 10), daEtapa('c2', 45, 11), daEtapa('c3', 20, 20), ...ativacao()];
    await abrir();
    const gravada = await adicionarPeloPopup('Nova', '47');
    expect(gravada).toMatchObject({ sort_order: 30 });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(NAO_ENCAIXOU));
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('sem buraco com uma oculta na etapa: a oculta fica na vaga dela, não vai para o fim', async () => {
    // Pela tela a etapa é 50, 45, 20 (em ordem). Entre 10 e 11 não cabe a de 47.
    // Mandar a oculta de 90 dias para o fim (como a RPC de ordenar faz) a
    // deixaria com 50: no dia em que voltasse a aparecer, viria por último e a
    // etapa sairia da ordem de entrega. Na vaga dela, continua no topo.
    acoes = [
      daEtapa('h1', 90, 5, { hidden: true }),
      daEtapa('c1', 50, 10), daEtapa('c2', 45, 11), daEtapa('c3', 20, 20), ...ativacao(),
    ];
    await abrir();
    const gravada = await adicionarPeloPopup('Nova', '47');
    expect(gravada).toMatchObject({ sort_order: 30 });
    await waitFor(() => expect(salvarOrdemDasAcoes).toHaveBeenCalled());
    const mudou = new Map(salvarOrdemDasAcoes.mock.calls[0][0].map((o) => [o.id, o.ordem] as const));
    // A nova já nasceu com 30, que é o número dela na etapa renumerada.
    expect(mudou.has('nova')).toBe(false);
    expect(Object.fromEntries(mudou)).toEqual({ h1: 10, c1: 20, c2: 40, c3: 50 });
    expect(mudou.get('h1')).toBeLessThan(gravada.sort_order as number);
  });

  // Dado antigo: sem número a ação vai para o fim da etapa. Com o "fim" de
  // número (o maior da etapa mais 10, que aqui é 10) a nova subiria acima de
  // todas. Sem número ela nasce depois de todas, que é o fim de verdade.
  it('etapa sem número gravado: a nova nasce sem número e a etapa é renumerada com ela no lugar', async () => {
    acoes = [daEtapa('c1', 50, null), daEtapa('c2', 20, null), ...ativacao()];
    await abrir();
    const gravada = await adicionarPeloPopup('Nova', '30');
    expect(gravada.sort_order).toBeNull();
    await waitFor(() => expect(salvarOrdemDasAcoes).toHaveBeenCalledWith([
      { id: 'c1', ordem: 10 }, { id: 'nova', ordem: 20 }, { id: 'c2', ordem: 30 },
    ]));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Ação adicionada'));
  });

  it('etapa sem número e a renumeração falhou: a nova fica no fim, não no topo', async () => {
    salvarOrdemDasAcoes.mockRejectedValueOnce(new Error('rede'));
    acoes = [daEtapa('c1', 50, null), daEtapa('c2', 20, null), ...ativacao()];
    // O banco de mentira guarda a nova como o insert guardaria (sem número, a
    // mais recente), para a tela recarregada mostrar onde ela ficou.
    saveAcao.mockImplementationOnce(async (a: Record<string, unknown>) => {
      const nova = { ...acaoBase, ...a, id: 'nova', created_at: '2026-10-06T12:00:00Z' };
      acoes = [...acoes, nova];
      return nova;
    });
    await abrir();
    const gravada = await adicionarPeloPopup('Nova', '30');
    expect(gravada.sort_order).toBeNull();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(NAO_ENCAIXOU));
    await waitFor(() => expect(ordemNaTela(CARDAPIO)).toEqual(['Ação c1', 'Ação c2', 'Nova']));
  });

  it('etapa sem número e a nova vence depois de todas: sem número ela já está no fim, nada é renumerado', async () => {
    acoes = [daEtapa('c1', 50, null), daEtapa('c2', 20, null), ...ativacao()];
    await abrir();
    const gravada = await adicionarPeloPopup('Nova', '10');
    expect(gravada.sort_order).toBeNull();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Ação adicionada'));
    expect(salvarOrdemDasAcoes).not.toHaveBeenCalled();
  });

  // Sem `days_to_delivery` (o buffet apagou o campo Dias e a data ficou), o
  // prazo sai da data de entrega, a mesma conta da tabela.
  it('ação sem dias e com data de entrega: o prazo sai da data e a etapa segue em ordem', async () => {
    acoes = [
      daEtapa('c1', 50, 10),
      daEtapa('c2', 45, 20, { days_to_delivery: null }), // entrega 45 dias antes do evento
      daEtapa('c3', 20, 30), ...ativacao(),
    ];
    await abrir();
    const gravada = await adicionarPeloPopup('Nova', '47');
    // Sem a conta pela data a etapa seria 50, sem prazo, 20 (fora de ordem) e a
    // nova iria para o fim (40).
    expect(gravada).toMatchObject({ sort_order: 15 });
    expect(salvarOrdemDasAcoes).not.toHaveBeenCalled();
  });

  it('ação sem dias com a data fora de ordem: o prazo sai da data e a nova entra depois dela', async () => {
    acoes = [
      daEtapa('c1', 50, 10),
      // Entrega 60 dias antes do evento: vence antes da de 50 e está embaixo dela.
      daEtapa('c2', 60, 20, { days_to_delivery: null }), ...ativacao(),
    ];
    await abrir();
    const gravada = await adicionarPeloPopup('Nova', '55');
    // A de 55 vence depois da de 60 (pela data), que é a última: vai para o
    // fim. Sem a conta pela data a de 60 seria "sem prazo" e a nova subiria
    // para o topo (5).
    expect(gravada).toMatchObject({ sort_order: 30 });
    expect(salvarOrdemDasAcoes).not.toHaveBeenCalled();
  });

  it('o admin no calendário dele: entra pelo prazo aqui e desce para os outros pela propagação de sempre', async () => {
    admin = true;
    acoes = comercial();
    await abrir();
    const gravada = await adicionarPeloPopup('Revisar o contrato', '30');
    expect(gravada).toMatchObject({ sort_order: 35 });
    // Na etapa de cada buffet quem acha o lugar é a propagate_new_action, no
    // banco (migration 20261006210000).
    await waitFor(() => expect(propagateNewAction).toHaveBeenCalledWith(
      'Dia das Mães', '2026-05-10', CARDAPIO, 'Revisar o contrato', 30,
    ));
    expect(ordenarBlocoEvento).not.toHaveBeenCalled();
  });
});

// ── A exceção: a etapa ordenada de propósito por OUTRA coluna ─────────────
//
// A etapa Comercial já arrumada (50, 45, 45, 20). A nova de 60 dias vence
// antes de todas: pelo prazo ela vai para o topo (5); na exceção, para o fim
// (50, a última gravada é 40).
describe('ação nova: a exceção da seta em outra coluna', () => {
  const daEtapa = (id: string, dias: number, sort: number) => ({
    ...acaoBase, id, category_key: CARDAPIO, category_order: 1, sort_order: sort,
    what_to_do: `Ação ${id}`, days_to_delivery: dias,
    delivery_date: format(subDays(parseISO(EVENTO_BASE.event_date), dias), 'yyyy-MM-dd'),
    editable: true, hideable: true, is_user_created: true,
  });
  const comercial = () => [
    daEtapa('c1', 50, 10), daEtapa('c2', 45, 20), daEtapa('c3', 45, 30), daEtapa('c4', 20, 40),
    ...montarAcoes().filter((a) => a.category_key === ATIVACAO),
  ];
  const TOPO = 5;
  const FIM = 50;

  /**
   * Coluna que o admin criou, valendo na etapa do cardápio. Não obrigatória,
   * para o popup de "Adicionar ação" não exigir o valor dela.
   */
  const colunaDoAdmin = (extra: Partial<ColunaPersonalizada> = {}): ColunaPersonalizada => ({
    ...nativa('x', 'Fornecedor'), id: 'col-fornecedor', tipo: 'texto', sistema: false, chave: null,
    escopo: 'campanha', etapas: [CARDAPIO], sort_order: 10, obrigatoria: false, ...extra,
  });

  const adicionarNoCardapio = async (dias: string) => {
    fireEvent.click(within(blocoDo(CARDAPIO)).getByText('Adicionar ação'));
    const dialogo = await screen.findByRole('dialog');
    fireEvent.change(within(dialogo).getByPlaceholderText('Ex.: Fotografar o cardápio finalizado'), {
      target: { value: 'Nova' },
    });
    fireEvent.change(within(dialogo).getByPlaceholderText('30'), { target: { value: dias } });
    fireEvent.click(within(dialogo).getByText('Atribuir'));
    fireEvent.click(await screen.findByText('Dona'));
    const adicionar = within(dialogo).getByText('Adicionar');
    await waitFor(() => expect(adicionar).toBeEnabled());
    fireEvent.click(adicionar);
    await waitFor(() => expect(saveAcao).toHaveBeenCalled());
    return saveAcao.mock.calls[saveAcao.mock.calls.length - 1][0];
  };

  /** Abre com a marca gravada e espera a tela lê-la (a seta e o botão de voltar dependem dela). */
  const abrirComMarca = async (marca: Marca) => {
    marcasNoBanco.set(CARDAPIO, marca);
    acoes = comercial();
    await abrir();
    await within(blocoDo(CARDAPIO)).findByTitle(VOLTAR);
  };

  it.each([
    ['"O que fazer"', 'sys-what_to_do', 'asc'],
    ['"Status"', 'sys-status', 'asc'],
    ['"Entrega" decrescente', 'sys-data', 'desc'],
    ['"Dias" decrescente', 'sys-dias', 'desc'],
  ] as const)('marca em %s: a nova vai para o fim, mesmo vencendo antes de todas', async (_caso, coluna, direcao) => {
    await abrirComMarca({ coluna, direcao });
    const gravada = await adicionarNoCardapio('60');
    expect(gravada).toMatchObject({ days_to_delivery: 60, sort_order: FIM });
    expect(salvarOrdemDasAcoes).not.toHaveBeenCalled();
    expect(ordenarBlocoEvento).not.toHaveBeenCalled();
    // A escolha do buffet fica: a marca não é tocada.
    expect(voltarOrdemPadraoEvento).not.toHaveBeenCalled();
    expect(marcasNoBanco.get(CARDAPIO)).toEqual({ coluna, direcao });
  });

  it.each([
    ['"Entrega" crescente (a própria ordem de entrega)', 'sys-data', 'asc'],
    ['"Dias" crescente (a própria ordem de entrega)', 'sys-dias', 'asc'],
    ['sem coluna (arrastar ou diálogo)', null, null],
  ] as const)('marca em %s: não é a exceção, a nova entra pelo prazo', async (_caso, coluna, direcao) => {
    await abrirComMarca({ coluna, direcao });
    const gravada = await adicionarNoCardapio('60');
    expect(gravada).toMatchObject({ sort_order: TOPO });
    expect(ordenarBlocoEvento).not.toHaveBeenCalled();
  });

  it('coluna criada pelo admin (sem chave) é outra coluna: a nova vai para o fim', async () => {
    colunasExtras = [colunaDoAdmin()];
    await abrirComMarca({ coluna: 'col-fornecedor', direcao: 'asc' });
    const gravada = await adicionarNoCardapio('60');
    expect(gravada).toMatchObject({ sort_order: FIM });
  });

  // A marca aponta para uma coluna que não é a de entrega, mesmo que ela não
  // apareça mais na etapa: é a conta da propagate_new_action (20261006210000),
  // que procura a coluna pelo id sem olhar se está ligada nem em que etapa
  // vale. Assim a ação que o buffet cria e a que o admin publica caem no mesmo
  // lugar da mesma etapa.
  it.each([
    ['excluída', () => []],
    ['desativada', () => [colunaDoAdmin({ active: false })]],
    ['tirada da etapa', () => [colunaDoAdmin({ etapas: [ATIVACAO] })]],
  ])('marca numa coluna %s: continua sendo outra coluna, a nova vai para o fim', async (_caso, colunas) => {
    colunasExtras = colunas();
    await abrirComMarca({ coluna: 'col-fornecedor', direcao: 'asc' });
    const gravada = await adicionarNoCardapio('60');
    expect(gravada).toMatchObject({ sort_order: FIM });
    expect(voltarOrdemPadraoEvento).not.toHaveBeenCalled();
  });

  it('a exceção vale para a etapa da marca: a vizinha sem marca recebe pelo prazo', async () => {
    marcasNoBanco.set(ATIVACAO, { coluna: 'sys-what_to_do', direcao: 'asc' });
    acoes = comercial();
    await abrir();
    await within(blocoDo(ATIVACAO)).findByTitle(VOLTAR);
    const gravada = await adicionarNoCardapio('60');
    expect(gravada).toMatchObject({ sort_order: TOPO });
  });

  // O admin no calendário dele não grava marca: a seta vive na tela.
  it('seta da tela (admin publicando) em "O que fazer": a nova vai para o fim', async () => {
    admin = true;
    acoes = comercial();
    await abrir();
    fireEvent.click(thDe(CARDAPIO, 'O que fazer'));
    await waitFor(() => expect(ordenarBlocoEvento).toHaveBeenCalledWith(
      'ev1', CARDAPIO, ['c1', 'c2', 'c3', 'c4'], 'sys-what_to_do', 'asc',
    ));
    expect(marcasNoBanco.size).toBe(0);
    const gravada = await adicionarNoCardapio('60');
    expect(gravada).toMatchObject({ sort_order: FIM });
  });

  it('seta da tela (admin publicando) em "Entrega" crescente: a nova entra pelo prazo', async () => {
    admin = true;
    acoes = comercial();
    await abrir();
    fireEvent.click(thDe(CARDAPIO, 'Entrega'));
    await waitFor(() => expect(ordenarBlocoEvento).toHaveBeenCalledWith(
      'ev1', CARDAPIO, ['c1', 'c2', 'c3', 'c4'], 'sys-data', 'asc',
    ));
    const gravada = await adicionarNoCardapio('60');
    expect(gravada).toMatchObject({ sort_order: TOPO });
  });

  // O buffet clicou em "O que fazer" e depois arrumou no diálogo: a seta apaga
  // (o diálogo não diz por qual coluna) e a marca fica sem coluna. Daí em
  // diante a nova volta a entrar pelo prazo.
  it('cabeçalho em outra coluna e depois o diálogo: a seta apaga e a nova entra pelo prazo', async () => {
    acoes = comercial();
    await abrir();
    fireEvent.click(thDe(CARDAPIO, 'O que fazer'));
    await waitFor(() => expect(marcasNoBanco.get(CARDAPIO)).toEqual({ coluna: 'sys-what_to_do', direcao: 'asc' }));

    fireEvent.click(within(blocoDo(CARDAPIO)).getByTitle('Ordenar as ações deste bloco'));
    const dialogo = await screen.findByRole('dialog');
    fireEvent.click(within(dialogo).getByLabelText('Descer Ação c1'));
    fireEvent.click(within(dialogo).getByText('Salvar ordem'));
    await waitFor(() => expect(marcasNoBanco.get(CARDAPIO)).toEqual({ coluna: null, direcao: null }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(thDe(CARDAPIO, 'O que fazer')).toHaveAttribute('aria-sort', 'none'));

    // A etapa agora é 45, 50, 45, 20 (c2, c1, c3, c4). A de 47 entra logo
    // depois da de 50, que é a última que vence antes dela.
    const gravada = await adicionarNoCardapio('47');
    expect(gravada).toMatchObject({ sort_order: 25 });
  });
});

// ── Evento antigo: etapa sem número gravado ───────────────────────────────
//
// Em 06/10/2026, 4 dos 16 eventos com ações tinham etapa sem category_order.
// Sem número a etapa vai para o fim da consulta e a ordem entre elas sai do
// desempate (a ação de menor sort_order do evento inteiro). A ação nova não
// pode tirar a etapa do lugar: nem pelo número da etapa (o max + 1 de antes
// dava 1 num evento todo sem número, e a etapa subia para o topo) nem pelo
// sort_order dela (a de 5, no topo da etapa pelo prazo, ganhava o desempate).
describe('ação nova num evento com etapa sem número', () => {
  const FOTOS = 'Produção de fotos';
  const POSTS = 'Posts';
  const NAO_GRAVOU_ETAPAS = 'Ação adicionada, mas não deu para gravar a posição das etapas.';

  const semNumero = (id: string, bloco: string, dias: number, sort: number, extra: Record<string, unknown> = {}) => ({
    ...acaoBase, id, category_key: bloco, category_order: null, sort_order: sort,
    what_to_do: `Ação ${id}`, days_to_delivery: dias,
    delivery_date: format(subDays(parseISO(EVENTO_BASE.event_date), dias), 'yyyy-MM-dd'),
    editable: true, hideable: true, is_user_created: true, ...extra,
  });
  /** Três etapas sem número, numeradas 10, 20 por dentro e criadas juntas (como os eventos antigos). */
  const eventoAntigo = () => [
    semNumero('c1', CARDAPIO, 50, 10), semNumero('c2', CARDAPIO, 20, 20),
    semNumero('b1', ATIVACAO, 30, 10),
    semNumero('f1', FOTOS, 40, 10), semNumero('f2', FOTOS, 10, 20),
  ];

  // O banco de mentira faz o que o de verdade faz: a consulta ordena como
  // getAcoesByEvento (category_order e sort_order sem número no fim, depois
  // created_at) e as gravações ficam nele, para a tela recarregada mostrar
  // onde cada etapa ficou.
  const numero = (v: unknown) => (typeof v === 'number' ? v : Number.POSITIVE_INFINITY);
  const comoAConsulta = (x: Record<string, unknown>, y: Record<string, unknown>) => {
    const porNumero = (a: number, b: number) => (a === b ? 0 : a < b ? -1 : 1);
    return porNumero(numero(x.category_order), numero(y.category_order))
      || porNumero(numero(x.sort_order), numero(y.sort_order))
      || String(x.created_at).localeCompare(String(y.created_at));
  };
  beforeEach(() => {
    getAcoesByEvento.mockImplementation(async () => [...acoes].sort(comoAConsulta));
    saveAcao.mockImplementation(async (a: Record<string, unknown>) => {
      const nova = { ...acaoBase, ...a, id: 'nova', created_at: '2026-10-06T12:00:00Z' };
      acoes = [...acoes, nova];
      return nova;
    });
    salvarOrdemDosBlocos.mockImplementation(async (_e: string, ordens: unknown[]) => {
      const mapa = new Map((ordens as Array<{ category_key: string; ordem: number }>).map((o) => [o.category_key, o.ordem]));
      acoes = acoes.map((a) => (mapa.has(a.category_key as string) ? { ...a, category_order: mapa.get(a.category_key as string) } : a));
    });
    salvarOrdemDasAcoes.mockImplementation(async (ordens: Array<{ id: string; ordem: number }>) => {
      const mapa = new Map(ordens.map((o) => [o.id, o.ordem]));
      acoes = acoes.map((a) => (mapa.has(a.id as string) ? { ...a, sort_order: mapa.get(a.id as string) } : a));
    });
  });
  afterEach(() => {
    getAcoesByEvento.mockReset();
    saveAcao.mockReset();
    salvarOrdemDosBlocos.mockReset();
    salvarOrdemDasAcoes.mockReset();
  });

  /** Os títulos das etapas, na ordem da tela (versão desktop). */
  const etapasNaTela = () => Array.from(document.querySelectorAll('.hidden.md\\:block h3'))
    .map((h) => h.textContent?.trim());

  /** Preenche e confirma o popup que já está aberto. */
  const preencherPopup = async (dias: string) => {
    const dialogo = await screen.findByRole('dialog');
    fireEvent.change(within(dialogo).getByPlaceholderText('Ex.: Fotografar o cardápio finalizado'), {
      target: { value: 'Nova' },
    });
    fireEvent.change(within(dialogo).getByPlaceholderText('30'), { target: { value: dias } });
    const adicionar = within(dialogo).getByText('Adicionar');
    await waitFor(() => expect(adicionar).toBeEnabled());
    fireEvent.click(adicionar);
    await waitFor(() => expect(saveAcao).toHaveBeenCalled());
    return saveAcao.mock.calls[0][0];
  };

  it('nova no topo da 3ª etapa: a etapa não leva o número 1 e não sai do lugar depois de recarregar', async () => {
    acoes = eventoAntigo();
    await abrir();
    expect(etapasNaTela()).toEqual([CARDAPIO, ATIVACAO, FOTOS]);

    fireEvent.click(within(blocoDo(FOTOS)).getByText('Adicionar ação'));
    const gravada = await preencherPopup('60');
    // O número da etapa (nulo), não o max + 1, e o topo da etapa pelo prazo.
    expect(gravada).toMatchObject({ category_key: FOTOS, category_order: null, sort_order: 5 });
    // As etapas ganham número na ordem da tela, por update direto: sem marca e
    // sem propagar (a ordem delas não mudou, só passou a estar gravada).
    await waitFor(() => expect(salvarOrdemDosBlocos).toHaveBeenCalledWith('ev1', [
      { category_key: CARDAPIO, ordem: 1 }, { category_key: ATIVACAO, ordem: 2 }, { category_key: FOTOS, ordem: 3 },
    ]));
    expect(saveAcao.mock.invocationCallOrder[0]).toBeLessThan(salvarOrdemDosBlocos.mock.invocationCallOrder[0]);
    expect(ordenarBlocoEvento).not.toHaveBeenCalled();
    expect(propagateOrdemDosBlocos).not.toHaveBeenCalled();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Ação adicionada'));

    // Recarregada, a tela vem do banco de mentira: a etapa ficou onde estava, e a
    // nova está no topo dela.
    await waitFor(() => expect(ordemNaTela(FOTOS)).toEqual(['Nova', 'Ação f1', 'Ação f2']));
    expect(etapasNaTela()).toEqual([CARDAPIO, ATIVACAO, FOTOS]);
  });

  it('etapa nova (admin): nasce sem número e fica por último, depois das que não tinham', async () => {
    admin = true;
    acoes = eventoAntigo();
    await abrir();
    fireEvent.click(screen.getByTitle('Nova ação de venda'));
    fireEvent.click(screen.getByText(POSTS));
    const gravada = await preencherPopup('15');
    expect(gravada).toMatchObject({ category_key: POSTS, category_order: null });
    await waitFor(() => expect(salvarOrdemDosBlocos).toHaveBeenCalledWith('ev1', [
      { category_key: CARDAPIO, ordem: 1 }, { category_key: ATIVACAO, ordem: 2 },
      { category_key: FOTOS, ordem: 3 }, { category_key: POSTS, ordem: 4 },
    ]));
    await waitFor(() => expect(etapasNaTela()).toEqual([CARDAPIO, ATIVACAO, FOTOS, POSTS]));
  });

  it('a etapa só de ocultas recebe número depois das da tela, sem repetir nenhum', async () => {
    // A etapa de e-mail tem só ações ocultas, com o número 2 de antes: não
    // aparece na tabela e não pode ficar com o mesmo número da ativação.
    acoes = [...eventoAntigo(), semNumero('e1', 'E-mail MKT', 30, 10, { category_order: 2, hidden: true })];
    await abrir();
    fireEvent.click(within(blocoDo(CARDAPIO)).getByText('Adicionar ação'));
    await preencherPopup('30');
    await waitFor(() => expect(salvarOrdemDosBlocos).toHaveBeenCalledWith('ev1', [
      { category_key: CARDAPIO, ordem: 1 }, { category_key: ATIVACAO, ordem: 2 },
      { category_key: FOTOS, ordem: 3 }, { category_key: 'E-mail MKT', ordem: 4 },
    ]));
  });

  it('só a etapa cujo número muda vai ao banco', async () => {
    // A primeira já tem o 1 que a tela dá a ela.
    acoes = eventoAntigo().map((a) => (a.category_key === CARDAPIO ? { ...a, category_order: 1 } : a));
    await abrir();
    fireEvent.click(within(blocoDo(FOTOS)).getByText('Adicionar ação'));
    await preencherPopup('60');
    await waitFor(() => expect(salvarOrdemDosBlocos).toHaveBeenCalledWith('ev1', [
      { category_key: ATIVACAO, ordem: 2 }, { category_key: FOTOS, ordem: 3 },
    ]));
  });

  it('a numeração das etapas falhou: a ação fica gravada e o aviso diz o que faltou', async () => {
    acoes = eventoAntigo();
    await abrir();
    salvarOrdemDosBlocos.mockRejectedValueOnce(new Error('rede'));
    fireEvent.click(within(blocoDo(FOTOS)).getByText('Adicionar ação'));
    const gravada = await preencherPopup('60');
    expect(gravada).toMatchObject({ category_order: null });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(NAO_GRAVOU_ETAPAS));
    expect(toast.success).not.toHaveBeenCalled();
  });
});

// ── Mudar o prazo de uma ação existente ───────────────────────────────────
//
// Decisão do dono de 15/09/2026: na tela do evento a linha não foge enquanto o
// buffet monta o cronograma. Só a ação NOVA entra pelo prazo; nas telas de
// modelo o prazo mudado leva a linha ao lugar, aqui não.
describe('mudar o prazo de uma ação não a tira do lugar', () => {
  it.each([
    ['o campo Dias', '90', '100'],
    ['a data de entrega', '2026-02-09', '2026-01-30'],
  ])('trocar %s da faxina para 100 dias: ela continua por último', async (_campo, de, para) => {
    // 40, 20, 90: com 100 dias a faxina seria a primeira pela entrega.
    await abrir();
    fireEvent.change(within(tabelaDo(CARDAPIO)).getByDisplayValue(de), { target: { value: para } });
    // Só o prazo vai ao banco: nada de sort_order.
    await waitFor(() => expect(updateAcao).toHaveBeenCalledWith('a3', {
      days_to_delivery: 100, delivery_date: '2026-01-30',
    }));
    expect(ordemNaTela(CARDAPIO)).toEqual(['Precificação do cardápio', 'Cardápio pronto', 'Fazer faxina']);
    expect(within(tabelaDo(CARDAPIO)).getByDisplayValue('100')).toBeTruthy();
    expect(salvarOrdemDasAcoes).not.toHaveBeenCalled();
    expect(salvarOrdemDosBlocos).not.toHaveBeenCalled();
    expect(ordenarBlocoEvento).not.toHaveBeenCalled();
  });
});

describe('a lixeira da coluna no cabeçalho', () => {
  // Coluna que o admin criou, valendo no bloco do cardápio para todo mundo.
  const COLUNA_DO_ADMIN: ColunaPersonalizada = {
    ...nativa('x', 'Teste colun'), id: 'col-teste', tipo: 'texto', sistema: false, chave: null,
    escopo: 'ambos', etapas: [CARDAPIO],
  };

  it('o admin vê a lixeira só nas colunas que ele criou e exclui com o aviso do alcance', async () => {
    admin = true;
    colunasExtras = [COLUNA_DO_ADMIN];
    await abrir();
    const tabela = tabelaDo(CARDAPIO);
    await waitFor(() => expect(within(tabela).getByText('Teste colun')).toBeTruthy());
    // Uma lixeira só: as cinco nativas não são excluíveis.
    const lixeiras = within(tabela).getAllByLabelText('Excluir esta coluna');
    expect(lixeiras).toHaveLength(1);
    expect(lixeiras[0].closest('th')).toHaveTextContent('Teste colun');

    fireEvent.click(lixeiras[0]);
    // O clique na lixeira não ordena a etapa.
    expect(ordenarBlocoEvento).not.toHaveBeenCalled();
    const dialogo = await screen.findByRole('dialog');
    expect(dialogo).toHaveTextContent('"Teste colun" some das tabelas de todos os buffets');
    fireEvent.click(within(dialogo).getByText('Excluir'));
    await waitFor(() => expect(excluirColuna).toHaveBeenCalledWith('col-teste'));
  });

  it('o buffet não tem lixeira, nem nas colunas do admin', async () => {
    colunasExtras = [COLUNA_DO_ADMIN];
    await abrir();
    const tabela = tabelaDo(CARDAPIO);
    await waitFor(() => expect(within(tabela).getByText('Teste colun')).toBeTruthy());
    expect(within(tabela).queryByLabelText('Excluir esta coluna')).toBeNull();
  });
});

describe('coluna só para este buffet', () => {
  it('o botão "Nova coluna" do bloco é do administrador', async () => {
    await abrir();
    expect(screen.queryByTitle('Nova coluna só para este buffet, neste evento')).toBeNull();
  });

  it('o admin abre o formulário já preso ao evento e ao bloco', async () => {
    admin = true;
    await abrir();
    fireEvent.click(screen.getAllByTitle('Nova coluna só para este buffet, neste evento')[0]);

    const dialogo = await screen.findByRole('dialog');
    // Título diz de quem é; o bloco clicado já vem marcado.
    expect(within(dialogo).getByText('Nova coluna em Dia das Mães')).toBeTruthy();
    expect(within(dialogo).getByText(CARDAPIO)).toBeTruthy();
  });
});

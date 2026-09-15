// A tela do evento: quem manda na ordem, e quem não manda.
//
// O CASO (15/09/2026): mudar a data de uma ação fazia ela — e às vezes o bloco
// inteiro — pular de lugar. A ordem vinha de `days_to_delivery`, o mesmo número
// que a data recalcula. Quem montava o cronograma via a linha fugir enquanto
// digitava.
//
// O que se testa aqui é a regra nova: a ordem é gravada (`category_order` e
// `sort_order`), o bloco só o administrador remaneja, e a ação o buffet só
// remaneja se foi ele quem criou. E a ação nova nasce por um popup, completa.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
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

const salvarOrdemDasAcoes = vi.fn(async (_o: Array<{ id: string; ordem: number }>) => {});
const salvarOrdemDosBlocos = vi.fn(async (_e: string, _o: unknown[]) => {});
const propagateOrdemDasAcoes = vi.fn(async (..._a: unknown[]) => {});
const propagateOrdemDosBlocos = vi.fn(async (..._a: unknown[]) => {});
const saveAcao = vi.fn(async (a: Record<string, unknown>) => a);

// `user_id: 'dono'` = o mesmo id do usuário logado nos mocks. Trocar este campo
// é o que separa "o admin está no calendário DELE (o modelo)" de "o admin está
// atendendo um buffet" — e é disso que depende propagar ou não.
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
  getAcoesByEvento: vi.fn(async () => acoes),
  getMyMembers: vi.fn(async () => []),
  getResponsibleWorkload: vi.fn(async () => ({})),
  updateAcao: vi.fn(async () => null),
  updateEvento: vi.fn(async () => null),
  saveAcao: (a: Record<string, unknown>) => saveAcao(a),
  salvarOrdemDasAcoes: (o: Array<{ id: string; ordem: number }>) => salvarOrdemDasAcoes(o),
  salvarOrdemDosBlocos: (e: string, o: unknown[]) => salvarOrdemDosBlocos(e, o),
  propagateOrdemDasAcoes: (...a: unknown[]) => propagateOrdemDasAcoes(...a),
  propagateOrdemDosBlocos: (...a: unknown[]) => propagateOrdemDosBlocos(...a),
  propagateNewAction: vi.fn(async () => {}),
}));

// As cinco colunas nativas, na ordem da tabela.
const nativa = (chave: string, label: string): ColunaPersonalizada => ({
  id: `sys-${chave}`, label, tipo: 'sistema', opcoes: [], escopo: 'ambos', etapas: [],
  sort_order: 0, active: true, sistema: true, chave: chave as ColunaPersonalizada['chave'],
  suggested_event_id: null, operacao_tipo_key: null, pacote_categoria: null,
  pacote_subcategoria: null, evento_id: null, todas_etapas: false,
});
vi.mock('@/lib/colunas-store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/colunas-store')>()),
  listarColunas: vi.fn(async () => [
    nativa('what_to_do', 'O que fazer'), nativa('dias', 'Dias'),
    nativa('data', 'Entrega'), nativa('status', 'Status'),
    nativa('responsavel', 'Responsável'),
  ]),
}));

import EventoDetalhePage from '@/pages/EventoDetalhePage';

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
  await screen.findAllByText('Criação de cardápio exclusivo');
};

/** A tabela do bloco (só a versão desktop; a do celular é a mesma lista). */
const tabelaDo = (bloco: string) => {
  const titulo = screen.getAllByText(bloco)[0];
  return titulo.closest('div.glass')!.querySelector('table')!;
};

/** Os textos de "O que fazer", na ordem em que a tela mostra. */
const ordemNaTela = (bloco: string) =>
  Array.from(tabelaDo(bloco).querySelectorAll('tbody tr'))
    .map((tr) => (tr.querySelector('input[type="text"]') as HTMLInputElement | null)?.value
      ?? tr.querySelector('td span.relative')?.textContent?.trim() ?? '');

beforeEach(() => {
  vi.clearAllMocks();
  admin = false;
  evento = { ...EVENTO_BASE };
  acoes = montarAcoes();
});

describe('a ordem é a gravada, não a da data', () => {
  it('mostra na ordem do sort_order, mesmo com os prazos fora de ordem', async () => {
    await abrir();
    // Pela data, "Fazer faxina" (90 dias / 09/02) viria primeiro. Ela é a
    // última porque é a última posição gravada — que é o ponto.
    expect(ordemNaTela('Criação de cardápio exclusivo')).toEqual([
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
      a.category_key === 'Criação da ativação de venda' ? { ...a, category_order: null } : a
    ));
    await abrir();
    const blocos = Array.from(document.querySelectorAll('.hidden.md\\:block h3'))
      .map((h) => h.textContent?.trim());
    expect(blocos).toEqual(['Criação de cardápio exclusivo', 'Criação da ativação de venda']);
  });
});

describe('quem pode remanejar', () => {
  it('o buffet só tem alça na ação que ele criou', async () => {
    await abrir();
    const linhas = Array.from(tabelaDo('Criação de cardápio exclusivo').querySelectorAll('tbody tr'));
    const temAlca = linhas.map((tr) => !!tr.querySelector('td:first-child span[title]'));
    // Precificação e Cardápio pronto são do método; Fazer faxina é da casa.
    expect(temAlca).toEqual([false, false, true]);
  });

  it('o administrador tem alça em todas', async () => {
    admin = true;
    await abrir();
    const linhas = Array.from(tabelaDo('Criação de cardápio exclusivo').querySelectorAll('tbody tr'));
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
    fireEvent.click(within(dialogo).getByLabelText('Subir Criação da ativação de venda'));
    fireEvent.click(within(dialogo).getByText('Salvar ordem'));

    await waitFor(() => expect(salvarOrdemDosBlocos).toHaveBeenCalled());
    expect(salvarOrdemDosBlocos.mock.calls[0][1]).toEqual([
      { category_key: 'Criação da ativação de venda', ordem: 1 },
      { category_key: 'Criação de cardápio exclusivo', ordem: 2 },
    ]);
    expect(propagateOrdemDosBlocos).toHaveBeenCalledWith(
      'Dia das Mães', '2026-05-10',
      ['Criação da ativação de venda', 'Criação de cardápio exclusivo'],
    );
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

    await waitFor(() => expect(salvarOrdemDasAcoes).toHaveBeenCalled());
    expect(salvarOrdemDasAcoes.mock.calls[0][0]).toEqual([
      { id: 'a1', ordem: 10 }, { id: 'a3', ordem: 20 }, { id: 'a2', ordem: 30 },
    ]);
    // Não é admin: a ordem dele vale no calendário dele e para por aí.
    expect(propagateOrdemDasAcoes).not.toHaveBeenCalled();
  });

  it('a nova ordem aparece na tela na hora, sem recarregar', async () => {
    admin = true;
    await abrir();
    fireEvent.click(screen.getAllByTitle('Ordenar as ações deste bloco')[0]);
    const dialogo = await screen.findByRole('dialog');
    fireEvent.click(within(dialogo).getByLabelText('Subir Fazer faxina'));
    fireEvent.click(within(dialogo).getByText('Salvar ordem'));

    await waitFor(() => expect(ordemNaTela('Criação de cardápio exclusivo')).toEqual([
      'Precificação do cardápio', 'Fazer faxina', 'Cardápio pronto',
    ]));
  });
});

describe('o cabeçalho ordena o bloco — e grava', () => {
  it('só o administrador ordena pelo cabeçalho', async () => {
    await abrir();
    const th = within(tabelaDo('Criação de cardápio exclusivo')).getByText('Entrega');
    fireEvent.click(th);
    expect(salvarOrdemDasAcoes).not.toHaveBeenCalled();
  });

  it('clicar em "Entrega" grava a ordem por data e a manda para todos', async () => {
    admin = true;
    await abrir();
    fireEvent.click(within(tabelaDo('Criação de cardápio exclusivo')).getByText('Entrega'));

    await waitFor(() => expect(salvarOrdemDasAcoes).toHaveBeenCalled());
    // 09/02 (faxina) → 31/03 (precificação) → 20/04 (cardápio pronto)
    expect(salvarOrdemDasAcoes.mock.calls[0][0]).toEqual([
      { id: 'a3', ordem: 10 }, { id: 'a1', ordem: 20 }, { id: 'a2', ordem: 30 },
    ]);
    expect(propagateOrdemDasAcoes).toHaveBeenCalledWith(
      'Dia das Mães', '2026-05-10', 'Criação de cardápio exclusivo',
      ['Fazer faxina', 'Precificação do cardápio', 'Cardápio pronto'],
    );
  });

  it('vale só para o bloco clicado: o vizinho fica como estava', async () => {
    admin = true;
    await abrir();
    fireEvent.click(within(tabelaDo('Criação de cardápio exclusivo')).getByText('Entrega'));
    await waitFor(() => expect(salvarOrdemDasAcoes).toHaveBeenCalledTimes(1));
    expect(salvarOrdemDasAcoes.mock.calls[0][0].map((o) => o.id)).not.toContain('b1');
  });

  it('o segundo clique na mesma coluna inverte', async () => {
    admin = true;
    await abrir();
    const entrega = () => within(tabelaDo('Criação de cardápio exclusivo')).getByText('Entrega');
    fireEvent.click(entrega());
    await waitFor(() => expect(salvarOrdemDasAcoes).toHaveBeenCalledTimes(1));
    fireEvent.click(entrega());
    await waitFor(() => expect(salvarOrdemDasAcoes).toHaveBeenCalledTimes(2));
    expect(salvarOrdemDasAcoes.mock.calls[1][0]).toEqual([
      { id: 'a2', ordem: 10 }, { id: 'a1', ordem: 20 }, { id: 'a3', ordem: 30 },
    ]);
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

  it('o botão Adicionar só liga com todos os campos preenchidos', async () => {
    await abrir();
    fireEvent.click(screen.getAllByText('Adicionar ação')[0]);
    const dialogo = await screen.findByRole('dialog');
    const adicionar = within(dialogo).getByText('Adicionar');
    expect(adicionar).toBeDisabled();

    fireEvent.change(within(dialogo).getByPlaceholderText('Ex.: Fotografar o cardápio finalizado'), {
      target: { value: 'Conferir o estoque' },
    });
    expect(adicionar).toBeDisabled(); // ainda faltam prazo e responsável

    fireEvent.change(within(dialogo).getByPlaceholderText('30'), { target: { value: '15' } });
    expect(adicionar).toBeDisabled(); // falta o responsável

    // O seletor de responsável abre num portal, fora do diálogo.
    fireEvent.click(within(dialogo).getByText('Atribuir'));
    fireEvent.click(await screen.findByText('Dona'));

    await waitFor(() => expect(adicionar).toBeEnabled());
    fireEvent.click(adicionar);

    await waitFor(() => expect(saveAcao).toHaveBeenCalled());
    const gravada = saveAcao.mock.calls[0][0];
    expect(gravada).toMatchObject({
      category_key: 'Criação de cardápio exclusivo',
      what_to_do: 'Conferir o estoque',
      days_to_delivery: 15,
      delivery_date: '2026-04-25', // 10/05 menos 15 dias
      is_user_created: true,
      category_order: 1,
      sort_order: 40, // entra no FIM do bloco (a última gravada era 30)
    });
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
    fireEvent.click(within(dialogo).getByLabelText('Subir Criação da ativação de venda'));
    fireEvent.click(within(dialogo).getByText('Salvar ordem'));

    await waitFor(() => expect(salvarOrdemDosBlocos).toHaveBeenCalled());
    expect(propagateOrdemDosBlocos).not.toHaveBeenCalled();
  });

  it('ordenar pelo cabeçalho grava aqui e não desce para ninguém', async () => {
    await abrir();
    fireEvent.click(within(tabelaDo('Criação de cardápio exclusivo')).getByText('Entrega'));

    await waitFor(() => expect(salvarOrdemDasAcoes).toHaveBeenCalled());
    expect(propagateOrdemDasAcoes).not.toHaveBeenCalled();
  });

  it('no calendário DELE, a mesma ação continua descendo para todos', async () => {
    evento = { ...EVENTO_BASE };
    await abrir();
    fireEvent.click(within(tabelaDo('Criação de cardápio exclusivo')).getByText('Entrega'));

    await waitFor(() => expect(propagateOrdemDasAcoes).toHaveBeenCalled());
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
    expect(within(dialogo).getByText('Criação de cardápio exclusivo')).toBeTruthy();
  });
});
